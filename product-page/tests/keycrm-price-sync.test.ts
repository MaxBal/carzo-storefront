import assert from 'node:assert/strict';
import { it } from 'node:test';
import { buildPricePlan, priceChanges, PriceSyncError, type PriceSource, type CrmPrice } from '../lib/keycrm/price-plan';
import { readCrmPrices, writeCrmPrices } from '../lib/keycrm/price-client';
import { syncCatalogPrices, type PriceSyncStore } from '../lib/keycrm/price-sync';

const source = (): PriceSource => ({ revision: 2, cases: [{ size: 'M', design: '4-0', price: 2349 }],
  brands: [{ slug: 'none', price: 0 }, { slug: 'infiniti', price: 290 }],
  fixations: [{ size: 'M', key: 'both', price: 80 }, { size: 'M', key: 'bottom', price: 0 }],
  products: [{ sku: 'SP2.0', price: 849 }], choices: [{ sku: 'ST-Infiniti', price: 290 }] });
const crm = (): CrmPrice[] => buildPricePlan(source()).map((row, index) => ({ id: index + 1, sku: row.sku, price: row.price }));
function store(): PriceSyncStore & { finishes: unknown[] } {
  const finishes: unknown[] = [];
  return { finishes, snapshot: async () => source(), claim: async () => ({ lease_id: 'lease' }), current: async () => true,
    finish: async (...args) => { finishes.push(args); } };
}

it('uses exact checkout SKU mappings and base/add-on retail prices, deduplicating shared logos', () => {
  const plan = buildPricePlan(source());
  assert.equal(plan.length, 4);
  assert.equal(plan.find(p => p.sku === 'M4.0')?.price, 2349);
  assert.equal(plan.find(p => p.sku === 'SP2.0')?.price, 849);
  assert.equal(plan.find(p => p.sku === 'ST-Infiniti')?.price, 290);
  assert.equal(plan.find(p => p.sku === 'FIX-M-DW')?.price, 80);
  assert.deepEqual(priceChanges(plan, crm()), []);
});
it('rejects unknown mappings, conflicting shared prices, base/add-on SKU collisions and invalid prices', () => {
  for (const modify of [
    (s: PriceSource) => { s.cases[0].design = '5-0'; },
    (s: PriceSource) => { s.brands[1].slug = 'unknown'; },
    (s: PriceSource) => { s.choices[0].price = 291; },
    (s: PriceSource) => { s.products[0] = { sku: 'ST-Infiniti', price: 290 }; },
    ...[-1, 1.5, NaN, Infinity].map(price => (s: PriceSource) => { s.products[0].price = price; }),
  ]) { const s = source(); modify(s); assert.throws(() => buildPricePlan(s), PriceSyncError); }
});
it('blocks missing, duplicate, case-mismatched or malformed CRM identities before any update', () => {
  for (const offers of [crm().slice(1), [...crm(), crm()[0]], crm().map(row => ({ ...row, sku: row.sku.toLowerCase() })),
    crm().map(row => ({ ...row, id: 1 })), crm().map(row => ({ ...row, price: NaN }))]) {
    assert.throws(() => priceChanges(buildPricePlan(source()), offers), PriceSyncError);
  }
});
it('makes GET-only previews and no-op runs without writing matching prices', async () => {
  let writes = 0;
  const transport = { read: async () => crm(), write: async () => { writes++; } };
  const s = store();
  assert.equal((await syncCatalogPrices('preview', s, transport)).code, 'PREVIEW');
  assert.equal(s.finishes.length, 0);
  assert.equal((await syncCatalogPrices('sync', s, transport)).code, 'VERIFIED');
  assert.equal(s.finishes.length, 1); assert.equal(writes, 0);
});
it('updates only actual differences and verifies asynchronous acceptance through a second read', async () => {
  let prices = crm().map(row => ({ ...row, price: row.sku === 'M4.0' ? 2200 : row.price }));
  const s = store(); let writes = 0;
  const result = await syncCatalogPrices('sync', s, {
    read: async () => prices,
    write: async changes => { writes++; assert.deepEqual(changes.map(c => c.sku), ['M4.0']);
      prices = prices.map(row => ({ ...row, price: changes.find(c => c.id === row.id)?.to ?? row.price })); },
  });
  assert.equal(result.code, 'VERIFIED'); assert.equal(result.changed, 1); assert.equal(writes, 1);
  assert.equal((await syncCatalogPrices('sync', s, { read: async () => prices, write: async () => { writes++; } })).changed, 0);
  assert.equal(writes, 1, 'reruns do not repeat successful updates');
});
it('does not write under a concurrent lease or stale source, and retries unconfirmed/failed writes safely', async () => {
  let writes = 0;
  const transport = { read: async () => crm().map(row => ({ ...row, price: 1 })), write: async () => { writes++; } };
  let s = store(); s.claim = async () => null;
  assert.equal((await syncCatalogPrices('force', s, transport)).code, 'IDLE'); assert.equal(writes, 0);
  s = store(); s.current = async () => false;
  assert.equal((await syncCatalogPrices('sync', s, transport)).code, 'STALE_SOURCE'); assert.equal(writes, 0);
  s = store(); assert.equal((await syncCatalogPrices('sync', s, transport)).code, 'VERIFY_PENDING');
  assert.equal((s.finishes[0] as unknown[])[2], false);
  s = store();
  assert.equal((await syncCatalogPrices('sync', s, { ...transport, write: async () => { throw new PriceSyncError('CRM_RATE_LIMIT'); } })).code, 'CRM_RATE_LIMIT');
  assert.equal((s.finishes[0] as unknown[])[2], false);
});
it('uses the official fixed API and sends price-only PUTs by resolved offer ID, never stock/cost/order fields', async () => {
  const calls: { url: string; init?: RequestInit }[] = [];
  const fetcher: typeof fetch = async (url, init) => {
    calls.push({ url: String(url), init });
    return Response.json(init?.method === 'GET' ? { data: [{ id: 1, sku: 'ST-Infiniti', price: '290.00' }], last_page: 1 } : { status: true }, { status: init?.method === 'PUT' ? 202 : 200 });
  };
  assert.deepEqual(await readCrmPrices(['ST-Infiniti'], { fetcher, apiKey: 'synthetic' }), [{ id: 1, sku: 'ST-Infiniti', price: 290 }]);
  const changes = [{ id: 1, sku: 'ST-Infiniti', from: 290, to: 300 }];
  for (const env of [{ VERCEL_ENV: 'preview' }, { VERCEL_ENV: 'development' }, {}]) await assert.rejects(writeCrmPrices(changes, { env, fetcher, apiKey: 'synthetic' }), /DISABLED/);
  assert.equal(calls.length, 1);
  await writeCrmPrices(changes, { env: { VERCEL_ENV: 'production' }, fetcher, apiKey: 'synthetic' });
  assert.equal(calls[1].url, 'https://openapi.keycrm.app/v1/offers');
  assert.equal(calls[1].init?.method, 'PUT');
  assert.deepEqual(JSON.parse(String(calls[1].init?.body)), { offers: [{ id: 1, price: 300 }] });
  for (const call of calls) { assert.equal(call.init?.cache, 'no-store'); assert.equal(call.init?.redirect, 'error'); }
});
it('rejects truncated/foreign CRM reads and conceals provider error bodies', async () => {
  for (const body of [{ data: [], next_page_url: 'https://foreign.test' }, { data: [], last_page: 2 }, { data: [{ id: 1, sku: 'other', price: 1 }] }]) {
    await assert.rejects(readCrmPrices(['M4.0'], { apiKey: 'synthetic', fetcher: async () => Response.json(body) }), /INVALID_CRM_RESPONSE/);
  }
  for (const [status, code] of [[401, 'CRM_AUTH'], [429, 'CRM_RATE_LIMIT'], [500, 'CRM_HTTP']] as const) {
    await assert.rejects(readCrmPrices(['M4.0'], { apiKey: 'synthetic', fetcher: async () => new Response('PRIVATE', { status }) }), error => error instanceof PriceSyncError && error.code === code && !error.message.includes('PRIVATE'));
  }
});
