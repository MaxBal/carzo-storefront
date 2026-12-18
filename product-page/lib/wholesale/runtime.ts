import 'server-only';
import { getSupabaseAdminClient } from '@/lib/supabase/server';
import { isSharedSupabasePreview } from '@/lib/supabase/environment';
import { createCorporateTelegram, resolveCorporateDestination } from '@/lib/corporate/notifications';
import { createWholesaleRepository } from './supabase';
import { WholesaleService } from './service';

function wholesaleClient() {
  // Reuse the provisioned B2B server secrets and Production-only delivery guard.
  if (process.env.CORPORATE_REQUESTS_ENABLED !== 'true' || isSharedSupabasePreview()) throw new Error('WHOLESALE_INTAKE_DISABLED');
  const secret = process.env.CORPORATE_REQUEST_SECRET?.trim();
  if (!secret || secret.length < 32) throw new Error('WHOLESALE_SECRET_UNAVAILABLE');
  return { client: getSupabaseAdminClient(), secret };
}
export async function getWholesaleService(): Promise<WholesaleService> {
  const { client, secret } = wholesaleClient();
  const { destination, token } = await resolveCorporateDestination();
  return new WholesaleService({ repository: createWholesaleRepository(client),
    telegram: createCorporateTelegram(token), destination, hashingSecret: secret });
}
export async function cleanupWholesaleRequests(): Promise<number> {
  const { client } = wholesaleClient();
  const { data, error } = await client.rpc('cleanup_wholesale_requests');
  if (error) throw new Error('WHOLESALE_CLEANUP_UNAVAILABLE');
  return Number(data);
}
