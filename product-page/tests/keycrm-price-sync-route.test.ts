import assert from 'node:assert/strict';
import { it } from 'node:test';
import { createHash } from 'node:crypto';

it('gates the private price worker by production/host/token and accepts only fixed actions', async () => {
  const Module = require('node:module'); const load = Module._load;
  const previous = process.env.VERCEL_ENV;
  const token = 'a'.repeat(64), hash = createHash('sha256').update(token).digest('hex');
  let reads = 0; const actions: string[] = [];
  Module._load = function (path: string, ...args: unknown[]) {
    if (path === '@/lib/supabase/server') return { getSupabaseAdminClient: () => ({ from: (table: string) => {
      assert.equal(table,'keycrm_price_sync_state');
      return { select: () => ({ eq: () => ({ single: async () => { reads++; return { data: { token_hash: hash }, error: null }; } }) }) };
    } }) };
    if (path === '@/lib/keycrm/price-sync') return { syncCatalogPrices: async (action: string) => { actions.push(action); return { code: 'PREVIEW' }; } };
    return load.call(this,path,...args);
  };
  try {
    const { POST } = require('../app/api/keycrm/prices/sync/route');
    const request = (auth = '', body = '{}', url = 'https://carzo.com.ua/api/keycrm/prices/sync') => new Request(url,{method:'POST',headers:{authorization:auth},body});
    process.env.VERCEL_ENV='preview'; assert.equal((await POST(request(`Bearer ${token}`))).status,503);
    process.env.VERCEL_ENV='production'; assert.equal((await POST(request(`Bearer ${token}`,'{}','https://technical.vercel.app/api/keycrm/prices/sync'))).status,503);
    assert.equal((await POST(request())).status,401); assert.equal(reads,0);
    assert.equal((await POST(request('Bearer '+ 'b'.repeat(64)))).status,401); assert.equal(actions.length,0);
    for (const body of ['bad-json','null',JSON.stringify({action:'write'}),'x'.repeat(1025)]) assert.equal((await POST(request(`Bearer ${token}`,body))).status,400);
    const ok=await POST(request(`Bearer ${token}`,JSON.stringify({action:'preview',offers:[{sku:'ignored',price:1}]})));
    assert.equal(ok.status,200); assert.equal(ok.headers.get('cache-control'),'no-store');assert.deepEqual(actions,['preview']);
  } finally { Module._load=load;if(previous===undefined)delete process.env.VERCEL_ENV;else process.env.VERCEL_ENV=previous; }
});
