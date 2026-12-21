import assert from 'node:assert/strict';
import { it } from 'node:test';
import { readFile, readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { PROTECTOR_DESIGNS, protectorGallery, protectorOffer, protectorUrl } from '../lib/seat-back-protector';
import { loadCommerceProductBySlug } from '../lib/data/products/supabase';
import { quoteCatalogItem } from '../lib/commerce/pricing';
import { calculateCartTotals } from '../lib/cart/pricing';
import { buildKeyCrmOrder } from '../lib/keycrm/order-payload';
import { badgeSku } from '../lib/keycrm/sku';
import { resetSupabaseAdminClientForTests } from '../lib/supabase/server';
import { DEFAULT_CONTENT_SOURCE } from '../lib/content/default-source';
import type { CatalogCartItem } from '../lib/commerce/types';

it('keeps each portrait gallery in photo / photo / shared sizes / shared video order', () => {
  for (const design of PROTECTOR_DESIGNS) {
    const media = protectorGallery(design);
    assert.deepEqual(media.map(item => item.kind), ['photo', 'photo', 'photo', 'video']);
    assert.ok(new URL(media[0].src).pathname.endsWith(`/design-${design.version}/01.webp`));
    assert.ok(new URL(media[1].src).pathname.endsWith(`/design-${design.version}/02.webp`));
    assert.ok(new URL(media[2].src).pathname.endsWith('/seat-back-protector/sizeuniversal.webp'));
    assert.ok(new URL(media[3].src).pathname.endsWith('/seat-back-protector/cover-video.webp'));
    assert.equal(design.thumbnailSrc, media[0].src, 'design control and gallery reuse the same image/cache key');
    assert.equal(media[3].kind === 'video' && media[3].videoSrc.endsWith('/global-video.mp4'), true);
    assert.equal(protectorUrl(design), `/products/seat-back-protector-${design.slug}`);
    assert.ok(protectorUrl(design, 'bmw-m').endsWith('?logo=bmw-m'));
  }
});

it('seeds the confirmed SKUs once, reads authoritative offers, and exports mixed discounts / logo extras without real orders', { timeout: 60000 }, async () => {
  const db = new PGlite();
  const oldFetch = globalThis.fetch;
  const keys = ['SUPABASE_URL', 'SUPABASE_SECRET_KEY', 'VERCEL', 'VERCEL_ENV'] as const;
  const saved = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  try {
    await db.exec('CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;');
    const dir = resolve('../supabase/migrations');
    // Only the catalog's migration prefix is needed; later B2B/Meta migrations
    // require Supabase platform schemas that a plain PGlite instance does not have.
    for (const file of (await readdir(dir)).filter(file => file.endsWith('.sql') && file <= '20261119143401_multi_product_commerce_foundation.sql').sort()) await db.exec(await readFile(resolve(dir, file), 'utf8'));
    for (const design of PROTECTOR_DESIGNS) await db.query('insert into designs(slug,label,version) values($1,$2,$3)', [design.slug, design.label, design.version]);
    for (const brand of DEFAULT_CONTENT_SOURCE.brands) await db.query('insert into brands(slug,name,logo_extra) values($1,$2,$3)', [brand.id, brand.name, brand.id === 'none' ? 0 : 290]);
    const before = (await db.query('select * from designs order by slug')).rows;
    const seed = await readFile(resolve('../supabase/operations/seat-back-protector-catalog.sql'), 'utf8');
    await db.exec(seed); await db.exec(seed);
    assert.deepEqual((await db.query('select * from designs order by slug')).rows, before);
    assert.equal((await db.query('select * from products')).rows.length, 3);
    assert.equal((await db.query('select * from product_variants')).rows.length, 3);
    const existingBrands = (await db.query('select * from brands order by slug')).rows;
    const additionalLogos = await readFile(resolve('../supabase/operations/new-brand-logos-2026-12-21.sql'), 'utf8');
    await db.exec(additionalLogos); await db.exec(additionalLogos);
    const storedBrands = (await db.query<{ slug: string; name: string | null; flag: string | null; logo_extra: number; logo_image_url: string | null; sort: number }>('select * from brands order by sort')).rows;
    assert.equal(storedBrands.length, existingBrands.length + 9);
    assert.deepEqual((await db.query("select * from brands where slug not in ('amg','acura','cadillac','chevrolet','citroen','infiniti','li-auto','opel','zeekr') order by slug")).rows, existingBrands);
    assert.equal((await db.query('select * from product_option_choices')).rows.length, (existingBrands.length - 1 + 9) * 3);
    const brands = storedBrands.map(brand => ({ id: brand.slug, name: brand.name, flag: brand.flag ?? '', price: brand.logo_extra, logoImage: brand.logo_image_url ?? '', sort: brand.sort }));
    process.env.SUPABASE_URL = 'http://127.0.0.1:5455'; process.env.SUPABASE_SECRET_KEY = 'local-only';
    delete process.env.VERCEL; delete process.env.VERCEL_ENV;
    resetSupabaseAdminClientForTests();
    const tables = ['products', 'product_variants', 'product_option_groups', 'product_option_choices'];
    let requests = 0;
    globalThis.fetch = async (input, init) => {
      requests++;
      const url = new URL(input instanceof Request ? input.url : String(input));
      assert.equal(url.origin, 'http://127.0.0.1:5455');
      assert.equal(init?.method ?? 'GET', 'GET', 'catalog reads cannot create orders');
      const table = url.pathname.split('/').pop()!; assert.ok(tables.includes(table));
      let rows = (await db.query<Record<string, unknown>>(`select * from ${table}`)).rows;
      if (table === 'products' && url.searchParams.get('select')?.includes('variants:product_variants')) {
        assert.equal(url.searchParams.get('variants.status'), 'eq.published');
        assert.equal(url.searchParams.get('groups.status'), 'eq.published');
        assert.equal(url.searchParams.get('groups.choices.status'), 'eq.published');
        assert.equal(init?.cache, 'no-store');
        rows = (await db.query<Record<string, unknown>>(`select p.*,
          coalesce((select json_agg(v) from product_variants v where v.product_id=p.id and v.status='published'), '[]') variants,
          coalesce((select json_agg(g) from (select g0.*,
            coalesce((select json_agg(c order by c.sort) from product_option_choices c where c.group_id=g0.id and c.status='published'), '[]') choices
            from product_option_groups g0 where g0.product_id=p.id and g0.status='published' order by g0.sort) g), '[]') groups
          from products p`)).rows;
      }
      url.searchParams.forEach((filter, column) => {
        if (column.includes('.')) return; // Embedded filters are represented by the SQL above.
        if (filter.startsWith('eq.')) rows = rows.filter(row => String(row[column]) === filter.slice(3));
        if (filter.startsWith('in.(')) rows = rows.filter(row => filter.slice(4, -1).split(',').includes(String(row[column])));
      });
      // PGlite returns numeric as strings; PostgREST serializes these columns as JSON numbers.
      if (table === 'product_variants') rows = rows.map(row => Object.fromEntries(Object.entries(row)
        .map(([key, value]) => [key, key.startsWith('shipping_') && value !== null ? Number(value) : value])));
      return Response.json(rows);
    };
    const tiers = [{ key: 'two', minQuantity: 2, amount: 200, sort: 1 }, { key: 'three', minQuantity: 3, amount: 500, sort: 2 }];
    for (const design of PROTECTOR_DESIGNS) {
      const beforeRead = requests;
      const product = await loadCommerceProductBySlug(design.productSlug); assert.ok(product);
      assert.equal(requests - beforeRead, 1, 'a complete published product is loaded in one live request');
      const offer = protectorOffer(product, design, brands)!;
      assert.equal(offer.price, 849); assert.equal(offer.sku, `SP${design.version}`); assert.equal(offer.canOrder, true);
      assert.deepEqual(product.variants[0].shippingProfile, { lengthCm: 45, widthCm: 10, heightCm: 10, weightKg: 1.5 });
      const item: CatalogCartItem = { productId: product.id, variantId: offer.variantId, quantity: 1, options: {}, personalization: {} };
      const base = quoteCatalogItem(item, product); assert.equal(base.unitPrice, 849);
      for (const [quantity, expected] of [[2, 1498], [3, 2047], [4, 2596]]) {
        assert.equal(calculateCartTotals([{ unitPrice: base.unitPrice, quantity, quantityDiscountEligible: true }], tiers).total, expected);
      }
      for (const brand of brands.filter(brand => brand.id !== 'none')) {
        const line = quoteCatalogItem({ ...item, options: { logo: brand.id } }, product);
        assert.equal(line.unitPrice, 1139);
        assert.equal(line.catalogItem!.selectedOptions[0].crmSku, badgeSku(brand.id));
        const logoPayload = buildKeyCrmOrder({ orderNumber: 'CZ-LOCAL-LOGO-ONLY', customerName: 'Synthetic buyer', customerPhone: '+380000000000', contactMethod: 'phone', deliveryMethod: 'BRANCH', subtotal: 1139, quantityDiscount: 0, loyaltyDiscountAmount: 0, total: 1139,
          lines: [{ sizeCode: '', designSlug: '', brandSlug: '', brandName: '', fixationKey: '', fixationLabel: '', quantity: 1, unitPrice: line.unitPrice, basePrice: line.basePrice, logoExtra: 0, fixationExtra: 0, catalogItem: line.catalogItem, title: line.title }] }, { sourceId: 1, deliveryServiceId: 1 });
        assert.equal(logoPayload.products.find(item => item.sku === badgeSku(brand.id))?.price, 290);
        assert.equal(logoPayload.products.reduce((sum, item) => sum + item.price * item.quantity, 0), 1139);
      }
      const branded = quoteCatalogItem({ ...item, options: { logo: 'bmw' } }, product);
      const mixed = calculateCartTotals([{ unitPrice: 2349, quantity: 1, quantityDiscountEligible: true }, { unitPrice: branded.unitPrice, quantity: 1, quantityDiscountEligible: true }], tiers);
      assert.equal(mixed.quantityDiscount, 200); assert.equal(mixed.total, 3288);
      const payload = buildKeyCrmOrder({ orderNumber: 'CZ-LOCAL-ONLY', customerName: 'Synthetic buyer', customerPhone: '+380000000000', contactMethod: 'phone', deliveryMethod: 'BRANCH', subtotal: mixed.subtotal, quantityDiscount: mixed.quantityDiscount, loyaltyDiscountAmount: 0, total: mixed.total,
        lines: [ { sizeCode: 'M', designSlug: '4-0', brandSlug: 'none', brandName: 'Без логотипа', fixationKey: 'bottom', fixationLabel: 'фікс.на дні', quantity: 1, unitPrice: 2349, basePrice: 2349, logoExtra: 0, fixationExtra: 0 },
          { sizeCode: '', designSlug: '', brandSlug: '', brandName: '', fixationKey: '', fixationLabel: '', quantity: 1, unitPrice: branded.unitPrice, basePrice: branded.basePrice, logoExtra: 0, fixationExtra: 0, catalogItem: branded.catalogItem, title: branded.title } ] }, { sourceId: 1, deliveryServiceId: 1 });
      assert.equal(payload.products.find(line => line.sku === offer.sku)?.price, 849);
      assert.equal(payload.products.find(line => line.sku === 'BMW-ST')?.price, 290);
      assert.equal(payload.discount_amount, 200);
      assert.equal(payload.products.reduce((sum, line) => sum + line.price * line.quantity, 0) - payload.discount_amount!, mixed.total);
      assert.throws(() => protectorOffer({ ...product, optionGroups: [] }, design, brands));
      assert.throws(() => quoteCatalogItem({ ...item, options: { logo: 'unknown' } }, product));
      await db.query("update product_option_choices set status='draft' where group_id=$1 and key='bmw'", [
        (await db.query<{id: string}>('select id from product_option_groups where product_id=$1', [product.id])).rows[0].id,
      ]);
      assert.ok(!(await loadCommerceProductBySlug(design.productSlug))!.optionGroups[0].choices.some(choice => choice.key === 'bmw'), 'draft nested choices must not leak');
      await db.query("update product_option_choices set status='published' where key='bmw'");
      await db.query("update product_variants set status='draft' where product_id=$1", [product.id]);
      assert.deepEqual((await loadCommerceProductBySlug(design.productSlug))!.variants, [], 'draft nested variants must not leak');
      await db.query("update product_variants set status='published' where product_id=$1", [product.id]);
      await db.query("update product_option_groups set status='draft' where product_id=$1", [product.id]);
      assert.deepEqual((await loadCommerceProductBySlug(design.productSlug))!.optionGroups, [], 'draft nested groups must not leak');
      await db.query("update product_option_groups set status='published' where product_id=$1", [product.id]);
      await db.query('update product_variants set price=899 where product_id=$1', [product.id]);
      const changed = await loadCommerceProductBySlug(design.productSlug); assert.equal(changed!.variants[0].price, 899);
      await db.exec(seed); assert.equal((await loadCommerceProductBySlug(design.productSlug))!.variants[0].price, 899, 'seed must never overwrite later commercial changes');
      await db.query("update products set status='draft' where id=$1", [product.id]);
      assert.equal(await loadCommerceProductBySlug(design.productSlug), null, 'draft products are unavailable');
    }
    assert.equal(await loadCommerceProductBySlug('missing-product'), null);
  } finally {
    globalThis.fetch = oldFetch; resetSupabaseAdminClientForTests();
    for (const key of keys) { if (saved[key] === undefined) delete process.env[key]; else process.env[key] = saved[key]; }
    await db.close();
  }
});
