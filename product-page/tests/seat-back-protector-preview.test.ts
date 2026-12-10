import assert from 'node:assert/strict';
import { it } from 'node:test';
import { loadSeatBackProtectorPage } from '../lib/data/products/seat-back-protector-page';
import { PROTECTOR_DESIGNS } from '../lib/seat-back-protector';

it('renders review data in Preview without credentials or database/network access', async () => {
  const oldFetch = globalThis.fetch;
  const keys = ['SUPABASE_URL', 'SUPABASE_SECRET_KEY', 'VERCEL_ENV', 'CATALOG_STORE', 'CONTENT_STORE'] as const;
  const saved = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  let requests = 0;
  try {
    delete process.env.SUPABASE_URL; delete process.env.SUPABASE_SECRET_KEY;
    process.env.VERCEL_ENV = 'preview'; process.env.CATALOG_STORE = 'supabase'; process.env.CONTENT_STORE = 'supabase';
    globalThis.fetch = async () => { requests++; throw new Error('Network unavailable'); };
    for (const design of PROTECTOR_DESIGNS) {
      const page = await loadSeatBackProtectorPage(design.productSlug);
      assert.ok(page); assert.equal(page.previewOnly, true);
      assert.equal(page.offer.price, 849); assert.equal(page.offer.canOrder, false);
      assert.equal(page.offer.productId, ''); assert.equal(page.offer.variantId, '');
      assert.equal(page.content.brands.filter(brand => brand.id !== 'none').length, 25);
      assert.ok(page.content.brands.filter(brand => brand.id !== 'none').every(brand => brand.price === 290
        && (!brand.logoImage || brand.logoImage.startsWith('https://media.carzo.com.ua/'))));
    }
    assert.equal(await loadSeatBackProtectorPage('unrecognized-product'), null);
    assert.equal(requests, 0);
    for (const environment of ['production', 'development', undefined]) {
      await assert.rejects(loadSeatBackProtectorPage(PROTECTOR_DESIGNS[0].productSlug, { VERCEL_ENV: environment }), 'Live mode must fail closed instead of substituting review prices');
    }
  } finally {
    globalThis.fetch = oldFetch;
    for (const key of keys) { if (saved[key] === undefined) delete process.env[key]; else process.env[key] = saved[key]; }
  }
});
