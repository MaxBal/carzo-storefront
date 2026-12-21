import assert from 'node:assert/strict';
import { it } from 'node:test';
import { readFile, readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { buildPricePlan } from '../lib/keycrm/price-plan';
import preview from '../lib/data/products/seat-back-protector-preview.json';

it('snapshots all 53 current SKUs, propagates shared logo edits, gates access and keeps leases/revisions/backoff durable', { timeout: 60000 }, async () => {
  const db = new PGlite();
  try {
    await db.exec('create role anon; create role authenticated; create role service_role bypassrls;');
    const dir = resolve('../supabase/migrations');
    for (const f of (await readdir(dir)).filter(f => f.endsWith('.sql') && f <= '20261119143401_multi_product_commerce_foundation.sql').sort()) await db.exec(await readFile(resolve(dir, f), 'utf8'));
    for (const slug of ['2-0','3-0','4-0']) await db.query('insert into designs(slug,label,version) values($1,$1,$1)', [slug]);
    for (const [i,code] of Array.from(['S','M','L','XL'].entries())) {
      await db.query('insert into sizes(code,slug,label) values($1,$2,$1)', [code,code.toLowerCase()]);
      await db.query("insert into variants(key,design_id,size_id,price) select d.slug || ':' || s.code,d.id,s.id,$1 from designs d cross join sizes s where s.code=$2", [[1849,2349,2649,3090][i],code]);
    }
    await db.exec("insert into fixations(key,label,extra) values ('none','none',0),('bottom','bottom',0),('wall','wall',0),('both','both',80)");
    await db.exec("insert into fixation_size_extras(fixation_id,size_id,extra) select f.id,s.id,case s.code when 'S' then 60 when 'M' then 80 when 'L' then 100 else 120 end from fixations f cross join sizes s where f.key='both'");
    for (const b of preview.content.brands) await db.query('insert into brands(slug,name,flag,logo_extra,logo_image_url,sort) values($1,$2,$3,$4,$5,$6)', [b.id,b.name,b.flag,b.price,b.logoImage,b.sort]);
    await db.exec(await readFile(resolve('../supabase/operations/seat-back-protector-catalog.sql'), 'utf8'));
    await db.exec(await readFile(resolve('../supabase/operations/new-brand-logos-2026-12-21.sql'), 'utf8'));
    const migration = (await readdir(dir)).find(f => f.endsWith('_keycrm_catalog_price_sync.sql'))!;
    await db.exec(await readFile(resolve(dir,migration),'utf8'));
    const rpc = async (sql: string, args: any[] = []) => (await db.query<{ value: any }>(`select ${sql} as value`,args)).rows[0].value;
    for (const role of ['anon','authenticated']) {
      await db.exec(`set role ${role}`);
      await assert.rejects(db.query('select * from keycrm_price_sync_state'));
      await assert.rejects(db.query('select keycrm_price_snapshot()'));
      await assert.rejects(db.query("select request_keycrm_price_sync('preview')"));
      await db.exec('reset role');
    }
    await db.exec('set role service_role');
    let snapshot = await rpc('keycrm_price_snapshot()'); const plan = buildPricePlan(snapshot);
    assert.equal(plan.length,53); assert.equal(snapshot.revision,1);
    assert.equal(plan.find(p=>p.sku==='FIX-S-DW')?.price,60);
    assert.equal(plan.find(p=>p.sku==='ST-Infiniti')?.price,290);
    assert.equal(await rpc('claim_keycrm_price_sync(true)'),null,'dormant by default');
    await db.exec('update keycrm_price_sync_state set enabled=true');
    const first = await rpc('claim_keycrm_price_sync(false)'); assert.ok(first.lease_id);
    assert.equal(await rpc('claim_keycrm_price_sync(true)'),null,'force cannot bypass a lease');
    assert.equal(await rpc('keycrm_price_sync_current($1,$2)',[first.lease_id,1]),true);
    await db.exec("update brands set logo_extra=299 where slug='infiniti'");
    const extras = (await db.query<{price_extra:number}>("select c.price_extra from product_option_choices c join brands b on b.id=c.brand_id where b.slug='infiniti'")).rows;
    assert.equal(extras.length,3); assert.ok(extras.every(row=>row.price_extra===299));
    snapshot=await rpc('keycrm_price_snapshot()'); assert.ok(snapshot.revision>1);
    assert.equal(buildPricePlan(snapshot).find(row=>row.sku==='ST-Infiniti')?.price,299);
    assert.equal(await rpc('keycrm_price_sync_current($1,$2)',[first.lease_id,1]),false);
    await rpc("finish_keycrm_price_sync($1,1,false,'{\"code\":\"STALE_SOURCE\"}')",[first.lease_id]);
    assert.equal(await rpc('claim_keycrm_price_sync(false)'),null,'bounded retry delay');
    const second=await rpc('claim_keycrm_price_sync(true)');
    await rpc("finish_keycrm_price_sync($1,$2,true,'{\"code\":\"VERIFIED\"}')",[second.lease_id,snapshot.revision]);
    assert.equal(await rpc('claim_keycrm_price_sync(false)'),null,'no needless full audit before 15 minutes');
    await db.exec("update keycrm_price_sync_state set last_success_at=now()-interval '16 minutes'");
    const audit=await rpc('claim_keycrm_price_sync(false)'); assert.ok(audit);
    await db.exec("update keycrm_price_sync_state set locked_until=now()-interval '1 second'");
    const recovered=await rpc('claim_keycrm_price_sync(true)'); assert.notEqual(recovered.lease_id,audit.lease_id);
    await rpc("finish_keycrm_price_sync($1,0,false,'{\"code\":\"UNAVAILABLE\"}')",[audit.lease_id]);
    assert.equal((await db.query<{lease_id:string}>('select lease_id from keycrm_price_sync_state')).rows[0].lease_id,recovered.lease_id,'stale acknowledgement cannot release a new worker');
    await db.exec('reset role');
    await db.exec(`create schema vault;create schema net;create schema cron;
      create table vault.decrypted_secrets(name text,decrypted_secret text);
      create table net.calls(url text,headers jsonb,body jsonb);
      create function net.http_post(url text,headers jsonb,body jsonb,timeout_milliseconds int) returns bigint language sql as 'insert into net.calls values($1,$2,$3);select 42::bigint';
      create table cron.jobs(name text,schedule text,command text);
      create function cron.schedule(text,text,text) returns bigint language sql as 'insert into cron.jobs values($1,$2,$3);select 1::bigint';`);
    await db.exec(await readFile(resolve('../supabase/operations/keycrm-price-sync-scheduler.sql'),'utf8'));
    assert.equal((await db.query<{schedule:string}>('select schedule from cron.jobs')).rows[0].schedule,'* * * * *');
    assert.equal(await rpc("request_keycrm_price_sync('preview')"),null,'no credential, no HTTP call');
    await db.exec("insert into vault.decrypted_secrets values('carzo_keycrm_prices_worker_secret',repeat('a',64));update keycrm_price_sync_state set enabled=false");
    assert.equal(await rpc("request_keycrm_price_sync('sync')"),null,'disabled sync never calls worker');
    assert.equal(await rpc("request_keycrm_price_sync('preview')"),42);
    const call=(await db.query<{url:string;body:unknown}>('select url,body from net.calls')).rows[0];
    assert.equal(call.url,'https://carzo.com.ua/api/keycrm/prices/sync');assert.deepEqual(call.body,{action:'preview'});
  } finally { await db.close(); }
});
