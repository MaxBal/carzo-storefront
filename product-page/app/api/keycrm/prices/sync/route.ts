import { createHash, timingSafeEqual } from 'node:crypto';
import { getSupabaseAdminClient } from '@/lib/supabase/server';
import { isVercelProduction } from '@/lib/production-integrations';
import { syncCatalogPrices } from '@/lib/keycrm/price-sync';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 120;

export async function POST(request: Request) {
  const reply = (data: unknown, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
  if (!isVercelProduction() || !['https://carzo.com.ua', 'https://www.carzo.com.ua'].includes(new URL(request.url).origin)) return reply({ code: 'DISABLED' }, 503);
  const token = request.headers.get('authorization')?.match(/^Bearer ([0-9a-f]{64})$/)?.[1];
  if (!token) return reply({ code: 'UNAUTHORIZED' }, 401);
  try {
    const { data, error } = await getSupabaseAdminClient().from('keycrm_price_sync_state').select('token_hash').eq('singleton', true).single();
    if (error || !/^[0-9a-f]{64}$/.test(data?.token_hash ?? '')) return reply({ code: 'UNAVAILABLE' }, 503);
    if (!timingSafeEqual(createHash('sha256').update(token).digest(), Buffer.from(data.token_hash, 'hex'))) return reply({ code: 'UNAUTHORIZED' }, 401);
    // Only fixed operations; the caller never provides prices, SKUs or an API URL.
    if (Number(request.headers.get('content-length') ?? 0) > 1024) return reply({ code: 'INVALID_REQUEST' }, 400);
    const text = await request.text();
    if (text.length > 1024) return reply({ code: 'INVALID_REQUEST' }, 400);
    let action: unknown;
    try { action = JSON.parse(text || '{}').action ?? 'sync'; }
    catch { return reply({ code: 'INVALID_REQUEST' }, 400); }
    if (typeof action !== 'string' || !['preview', 'sync', 'force'].includes(action)) return reply({ code: 'INVALID_REQUEST' }, 400);
    return reply(await syncCatalogPrices(action as 'preview' | 'sync' | 'force'));
  } catch { return reply({ code: 'UNAVAILABLE' }, 503); }
}
