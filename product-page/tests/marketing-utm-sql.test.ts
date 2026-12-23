import assert from 'node:assert/strict';
import { it } from 'node:test';
import { readFile, readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { createSupabaseOrderRepository } from '../lib/data/orders/supabase';
import { resetSupabaseAdminClientForTests } from '../lib/supabase/server';
import { buildMetaPurchaseDrafts } from '../lib/meta/purchase';
import { metaContext, metaDestinations, metaOrder } from './fixtures/meta';

it('atomically persists UTM with orders and Meta events; replay keeps original campaign and public access stays closed', {timeout:60000}, async () => {
  const db=new PGlite(), oldFetch=globalThis.fetch;
  const env={SUPABASE_URL:process.env.SUPABASE_URL,SUPABASE_SECRET_KEY:process.env.SUPABASE_SECRET_KEY,VERCEL_ENV:process.env.VERCEL_ENV};
  try {
    await db.exec('CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;');
    const dir=resolve('../supabase/migrations'), files=(await readdir(dir)).sort();
    for (const file of files.filter(file => file.endsWith('.sql') && file <= '20261125185110_meta_recovery_extensions.sql')) await db.exec(await readFile(resolve(dir,file),'utf8'));
    await db.exec(await readFile(resolve(dir,files.find(file => file.endsWith('_order_marketing_attribution.sql'))!),'utf8'));
    for (const role of ['anon','authenticated']) {
      await db.exec(`SET ROLE ${role}`);
      await assert.rejects(db.query("select public.create_order_with_attribution('{}','{}')"), /permission denied/);
      await assert.rejects(db.query('select marketing_utm from public.orders'), /permission denied/);
      await db.exec('RESET ROLE');
    }
    const security=(await db.query<{prosecdef:boolean;proconfig:string[]}>("select prosecdef,proconfig from pg_proc where proname='create_order_with_attribution'")).rows[0];
    assert.equal(security.prosecdef,false); assert.ok(security.proconfig.includes('search_path=""'));
    await db.exec('SET ROLE service_role');
    process.env.SUPABASE_URL='http://127.0.0.1:54321'; process.env.SUPABASE_SECRET_KEY='synthetic'; delete process.env.VERCEL_ENV;
    resetSupabaseAdminClientForTests();
    let lastParams: Record<string,unknown>={};
    globalThis.fetch=async (input,init) => {
      const url=new URL(String(input)); assert.equal(url.origin,'http://127.0.0.1:54321');
      const rpc=url.pathname.split('/').pop()!; assert.ok(['create_order_with_attribution','create_order_with_items','create_order_with_meta'].includes(rpc));
      const params=JSON.parse(String(init?.body)); lastParams=params; const keys=Object.keys(params);
      try {
        const result=await db.query<{result:unknown}>(`select public.${rpc}(${keys.map((key,index) => `${key} => $${index+1}`).join(',')}) as result`,keys.map(key => typeof params[key]==='object' && params[key]!==null ? JSON.stringify(params[key]) : params[key]));
        return Response.json(result.rows[0].result);
      } catch(error) { return Response.json({message:error instanceof Error ? error.message : 'Synthetic SQL error'},{status:400}); }
    };
    const repo=createSupabaseOrderRepository(), order=metaOrder();
    order.marketingUtm={utm_source:'fb',utm_medium:'paid_social',utm_campaign:'original',utm_term:'group',utm_content:'ad',utm_id:'120001',ad_id:'120003',placement:'Instagram_Stories'};
    order.meta={consentId:metaContext.consentId,events:buildMetaPurchaseDrafts(order,metaContext,metaDestinations)};
    const created=await repo.createOrder(order);
    assert.equal(created.created,true); assert.equal(created.metaEvents?.length,2);
    assert.deepEqual((await db.query<{marketing_utm:unknown}>('select marketing_utm from public.orders where id=$1',[created.id])).rows[0].marketing_utm,order.marketingUtm);
    const replay=await repo.createOrder({...order,marketingUtm:{utm_source:'ig',utm_campaign:'later'}});
    assert.equal(replay.created,false); assert.deepEqual(replay.metaEvents,created.metaEvents);
    assert.equal((await db.query<{marketing_utm:{utm_campaign:string}}>('select marketing_utm from public.orders where id=$1',[created.id])).rows[0].marketing_utm.utm_campaign,'original');
    assert.equal((await db.query<{count:number}>('select count(*)::int as count from public.meta_event_outbox')).rows[0].count,2);
    const invalidOrder={...order,checkoutAttemptId:'80000000-0000-4000-8000-000000000002',meta:{...order.meta,events:[order.meta.events[0],order.meta.events[0]]}};
    await assert.rejects(repo.createOrder(invalidOrder));
    assert.equal((await db.query<{count:number}>('select count(*)::int as count from public.orders')).rows[0].count,1,'invalid outbox rolls back order and attribution');
    await assert.rejects(db.query('select public.create_order_with_attribution($1,$2)',[JSON.stringify(lastParams.p_order),'{"referrer":"private"}']),/INVALID_ORDER_ATTRIBUTION/);
    const withoutEvents=await repo.createOrder({...order,checkoutAttemptId:'80000000-0000-4000-8000-000000000003',meta:undefined});
    assert.equal(withoutEvents.created,true); assert.equal(withoutEvents.metaEvents,undefined,'UTM works independently of Purchase creation');
    const legacy=await repo.createOrder({...order,checkoutAttemptId:'80000000-0000-4000-8000-000000000004',marketingUtm:undefined,meta:undefined});
    assert.equal(legacy.created,true); assert.equal((await db.query<{marketing_utm:unknown}>('select marketing_utm from public.orders where id=$1',[legacy.id])).rows[0].marketing_utm,null);
  } finally {
    globalThis.fetch=oldFetch; resetSupabaseAdminClientForTests();
    for (const [key,value] of Object.entries(env)) { if (value===undefined) delete process.env[key]; else process.env[key]=value; }
    await db.close();
  }
});
