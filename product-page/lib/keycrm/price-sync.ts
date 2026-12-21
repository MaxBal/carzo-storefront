import 'server-only';
import { buildPricePlan, priceChanges, PriceSyncError, type PriceSource, type PriceChange } from './price-plan';
import { readCrmPrices, writeCrmPrices } from './price-client';
import { getSupabaseAdminClient } from '@/lib/supabase/server';

export interface SyncSummary { code: string; total?: number; changed?: number; changes?: PriceChange[] }
export interface PriceSyncStore {
  snapshot(): Promise<PriceSource>;
  claim(force: boolean): Promise<{ lease_id: string } | null>;
  current(lease: string, revision: number): Promise<boolean>;
  finish(lease: string, revision: number, success: boolean, summary: SyncSummary): Promise<void>;
}
export function priceSyncStore(): PriceSyncStore {
  const client = getSupabaseAdminClient();
  const rpc = async (name: string, args = {}) => {
    const { data, error } = await client.rpc(name, args);
    if (error) throw new PriceSyncError('DATABASE');
    return data;
  };
  return {
    snapshot: () => rpc('keycrm_price_snapshot'),
    claim: force => rpc('claim_keycrm_price_sync', { p_force: force }),
    current: (lease, revision) => rpc('keycrm_price_sync_current', { p_lease: lease, p_revision: revision }),
    finish: (lease, revision, success, summary) => rpc('finish_keycrm_price_sync', { p_lease: lease, p_revision: revision, p_success: success,
      p_summary: { ...summary, ...(summary.changes ? { changes: summary.changes.slice(0, 100) } : {}) } }),
  };
}

/** Transport injection allows complete dry-run/failure tests without live CRM writes. */
export async function syncCatalogPrices(action: 'preview' | 'sync' | 'force', store = priceSyncStore(),
  transport = { read: readCrmPrices, write: writeCrmPrices }): Promise<SyncSummary> {
  const lease = action === 'preview' ? null : await store.claim(action === 'force');
  if (action !== 'preview' && !lease) return { code: 'IDLE' };
  let revision = 0;
  try {
    const source = await store.snapshot(); revision = source.revision;
    const plan = buildPricePlan(source);
    const changes = priceChanges(plan, await transport.read(plan.map(row => row.sku)));
    if (action === 'preview') return { code: 'PREVIEW', total: plan.length, changed: changes.length, changes };
    if (!await store.current(lease!.lease_id, revision)) throw new PriceSyncError('STALE_SOURCE');
    if (changes.length) {
      await transport.write(changes);
      if (priceChanges(plan, await transport.read(plan.map(row => row.sku))).length) throw new PriceSyncError('VERIFY_PENDING');
    }
    const result = { code: 'VERIFIED', total: plan.length, changed: changes.length, changes };
    await store.finish(lease!.lease_id, revision, true, result);
    return result;
  } catch (error) {
    const result = { code: error instanceof PriceSyncError ? error.code : 'UNAVAILABLE' };
    if (lease) await store.finish(lease.lease_id, revision, false, result);
    return result;
  }
}
