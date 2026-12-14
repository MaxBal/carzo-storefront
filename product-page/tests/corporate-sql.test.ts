import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';

describe('corporate proposal in a disposable local PostgreSQL instance only', () => {
  it('protects private intake, deduplicates, rate limits and quarantines expired sends', async () => {
    const db = new PGlite();
    try {
      await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
        create schema storage; create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
        create table public.orders(id uuid primary key);`);
      const sql = await readFile(new URL('../../docs/corporate/proposed-infrastructure.sql', import.meta.url), 'utf8');
      await db.exec(sql);
      assert.deepEqual((await db.query('select public,file_size_limit from storage.buckets')).rows, [{ public: false, file_size_limit: 10485760 }]);
      await db.exec('set role anon');
      await assert.rejects(db.query('select * from public.corporate_requests'));
      await assert.rejects(db.query("select public.claim_corporate_request(null)"));
      await assert.rejects(db.query('select * from public.collect_corporate_cleanup()'));
      await db.exec('reset role');
      const id = randomUUID();
      const record = { id, capability_hash: 'a'.repeat(64), fingerprint: 'b'.repeat(64), input: { customerName: 'Test' }, logo: null, destination: { chatId: '-123' } };
      const reserve = async (value = record, ip = 'c'.repeat(64)) => (await db.query<{ result: { kind: string; row: { id: string }; delivered?: boolean } }>('select public.reserve_corporate_request($1::jsonb,$2) as result', [JSON.stringify(value), ip])).rows[0].result;
      assert.equal((await reserve()).kind, 'created'); assert.equal((await reserve()).kind, 'existing');
      assert.equal((await reserve({ ...record, capability_hash: 'd'.repeat(64) })).kind, 'conflict');
      await db.query("update public.corporate_requests set status='pending' where id=$1", [id]);
      assert.equal((await reserve({ ...record, id: randomUUID() })).kind, 'duplicate');
      const claim = async () => (await db.query<{ result: { id: string; status: string; lease_token: string } | null }>('select public.claim_corporate_request($1) as result', [id])).rows[0].result;
      assert.equal((await claim())?.id, id); assert.equal(await claim(), null);
      await db.query("update public.corporate_requests set status='sending_message',locked_until=now()-interval '1 second' where id=$1", [id]);
      assert.equal(await claim(), null);
      assert.equal((await db.query<{ status: string }>('select status from public.corporate_requests where id=$1',[id])).rows[0].status, 'uncertain');
      for (let i = 0; i < 9; i++) assert.equal((await reserve({ ...record, id: randomUUID(), fingerprint: String(i).padStart(64, 'e') })).kind, 'created');
      assert.equal((await reserve({ ...record, id: randomUUID(), fingerprint: 'f'.repeat(64) })).kind, 'rate_limited');
      const abandoned = randomUUID(), delivered = randomUUID(), pending = randomUUID();
      for (const newId of [abandoned, delivered, pending]) await reserve({ ...record, id: newId, fingerprint: newId.replace(/-/g, '').padEnd(64, 'a') }, '1'.repeat(64));
      await db.query("update public.corporate_requests set received_at=now()-interval '31 days' where id in ($1,$2,$3)", [abandoned, delivered, pending]);
      await db.query("update public.corporate_requests set status='delivered',message_id=123 where id=$1", [delivered]);
      await db.query("update public.corporate_requests set status='pending' where id=$1", [pending]);
      await db.exec('set role service_role');
      const cleanup = await db.query<{ request_id: string }>('select * from public.collect_corporate_cleanup()');
      assert.deepEqual(cleanup.rows.map(row => row.request_id).sort(), [abandoned, delivered].sort());
      assert.equal((await db.query<{ status: string }>('select status from public.corporate_requests where id=$1', [pending])).rows[0].status, 'pending');
      await db.exec('reset role');
      assert.equal((await db.query<{ count: number }>('select count(*)::int as count from public.orders')).rows[0].count, 0);
      const functions = await db.query<{ prosecdef: boolean }>("select prosecdef from pg_proc where proname in ('reserve_corporate_request','claim_corporate_request','collect_corporate_cleanup')");
      assert(functions.rows.every(row => row.prosecdef === false));
    } finally { await db.close(); }
  });
});
