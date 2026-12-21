import { badgeSku, caseSku, paidFixationSku } from './sku';

export class PriceSyncError extends Error {
  constructor(readonly code: string) { super(code); }
}
export interface PriceSource {
  revision: number;
  cases: { size: string; design: string; price: number }[];
  brands: { slug: string; price: number }[];
  fixations: { size: string; key: string; price: number }[];
  products: { sku: string; price: number }[];
  choices: { sku: string | null; price: number }[];
}
export interface CatalogPrice { sku: string; price: number; kind: 'base' | 'extra' }
export interface CrmPrice { id: number; sku: string; price: number }
export interface PriceChange { id: number; sku: string; from: number; to: number }

export function buildPricePlan(source: PriceSource): CatalogPrice[] {
  if (!Number.isSafeInteger(source.revision) || source.revision < 1) throw new PriceSyncError('INVALID_SOURCE');
  const prices = new Map<string, CatalogPrice>();
  const add = (sku: string | null, price: number, kind: CatalogPrice['kind']) => {
    if (!sku || sku !== sku.trim() || sku.length > 120 || /[\s,\x00-\x1f\x7f]/.test(sku)) throw new PriceSyncError('UNKNOWN_SKU');
    if (!Number.isSafeInteger(price) || price < 0 || price > 2_147_483_647) throw new PriceSyncError('INVALID_PRICE');
    const previous = prices.get(sku);
    if (previous && (previous.price !== price || previous.kind !== kind)) throw new PriceSyncError('CONFLICTING_PRICE');
    prices.set(sku, { sku, price, kind });
  };
  for (const row of source.cases) add(caseSku(row.size, row.design), row.price, 'base');
  for (const row of source.brands) {
    if (row.slug === 'none') { if (row.price !== 0) throw new PriceSyncError('INVALID_PRICE'); continue; }
    add(badgeSku(row.slug), row.price, 'extra');
  }
  for (const row of source.fixations) {
    if (row.key === 'both' || row.price > 0) add(paidFixationSku(row.key, row.size), row.price, 'extra');
  }
  for (const row of source.products) add(row.sku, row.price, 'base');
  for (const row of source.choices) if (row.sku) add(row.sku, row.price, 'extra');
  if (!prices.size || prices.size > 500) throw new PriceSyncError('INVALID_SOURCE');
  return Array.from(prices.values()).sort((a, b) => a.sku.localeCompare(b.sku, 'en'));
}

export function priceChanges(plan: CatalogPrice[], offers: CrmPrice[]): PriceChange[] {
  const found = new Map<string, CrmPrice>();
  const ids = new Set<number>();
  const expected = new Set(plan.map(row => row.sku));
  for (const offer of offers) {
    if (!expected.has(offer.sku) || !Number.isSafeInteger(offer.id) || offer.id < 1
      || !Number.isFinite(offer.price) || offer.price < 0) throw new PriceSyncError('INVALID_CRM_RESPONSE');
    if (found.has(offer.sku) || ids.has(offer.id)) throw new PriceSyncError('DUPLICATE_CRM_SKU');
    found.set(offer.sku, offer); ids.add(offer.id);
  }
  return plan.flatMap(row => {
    const offer = found.get(row.sku);
    if (!offer) throw new PriceSyncError('MISSING_CRM_SKU');
    return offer.price === row.price ? [] : [{ id: offer.id, sku: row.sku, from: offer.price, to: row.price }];
  });
}
