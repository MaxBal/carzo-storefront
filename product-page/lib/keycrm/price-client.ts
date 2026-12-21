import 'server-only';
import { readKeyCrmConfig } from './config';
import { isVercelProduction } from '@/lib/production-integrations';
import { PriceSyncError, type CrmPrice, type PriceChange } from './price-plan';

type Options = { env?: Record<string, string | undefined>; fetcher?: typeof fetch; apiKey?: string; deadline?: number };
async function request(path: string, method: 'GET' | 'PUT', body: unknown, options: Options): Promise<any> {
  const key = options.apiKey ?? readKeyCrmConfig().apiKey;
  if (!key) throw new PriceSyncError('CRM_CONFIG');
  try {
    const response = await (options.fetcher ?? fetch)(`https://openapi.keycrm.app/v1${path}`, {
      method, headers: { Authorization: `Bearer ${key}`, Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}), cache: 'no-store', redirect: 'error',
      signal: AbortSignal.timeout(Math.max(1, Math.min(8000, (options.deadline ?? Date.now() + 8000) - Date.now()))),
    });
    if (!response.ok) throw new PriceSyncError(response.status === 429 ? 'CRM_RATE_LIMIT' : response.status === 401 || response.status === 403 ? 'CRM_AUTH' : 'CRM_HTTP');
    return await response.json();
  } catch (error) {
    if (error instanceof PriceSyncError) throw error;
    throw new PriceSyncError('CRM_TRANSPORT');
  }
}

/** At most 25 exact SKU matches per request; truncated/ambiguous responses fail closed. */
export async function readCrmPrices(skus: string[], options: Options = {}): Promise<CrmPrice[]> {
  const offers: CrmPrice[] = [];
  const bounded = { ...options, deadline: Math.min(options.deadline ?? Infinity, Date.now() + 25000) };
  for (let i = 0; i < skus.length; i += 25) {
    if (Date.now() >= bounded.deadline) throw new PriceSyncError('CRM_TIMEOUT');
    const batch = skus.slice(i, i + 25);
    const result = await request(`/offers?filter[sku]=${batch.map(encodeURIComponent).join(',')}&limit=50&page=1`, 'GET', null, bounded);
    if (!Array.isArray(result?.data) || result.data.length > 50 || result.next_page_url
      || Number(result.last_page ?? 1) > 1) throw new PriceSyncError('INVALID_CRM_RESPONSE');
    for (const row of result.data) {
      if (!batch.includes(row.sku) || row.price === null || row.price === '' || !['number', 'string'].includes(typeof row.price)) throw new PriceSyncError('INVALID_CRM_RESPONSE');
      offers.push({ id: row.id, sku: row.sku, price: Number(row.price) });
    }
  }
  return offers;
}

/** Official PUT /offers: only IDs resolved by SKU and the retail price are sent. */
export async function writeCrmPrices(changes: PriceChange[], options: Options = {}): Promise<void> {
  if (!isVercelProduction(options.env)) throw new PriceSyncError('DISABLED');
  if (!changes.length || changes.length > 500 || changes.some(row => !Number.isSafeInteger(row.id) || row.id < 1
    || !Number.isSafeInteger(row.to) || row.to < 0)) throw new PriceSyncError('INVALID_PRICE');
  const result = await request('/offers', 'PUT', { offers: changes.map(row => ({ id: row.id, price: row.to })) }, options);
  // 202 means accepted, not yet applied. The worker must verify via GET.
  if (result?.status !== true) throw new PriceSyncError('INVALID_CRM_RESPONSE');
}
