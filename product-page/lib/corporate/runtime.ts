import 'server-only';
import { getSupabaseAdminClient } from '@/lib/supabase/server';
import { isSharedSupabasePreview } from '@/lib/supabase/environment';
import { CorporateService } from './service';
import { createCorporateRepository, createCorporateStorage } from './supabase';
import { createCorporateTelegram, resolveCorporateDestination } from './notifications';

/** Disabled until the owner approves and provisions the separate private intake. */
function corporateClient() {
  if (process.env.CORPORATE_REQUESTS_ENABLED !== 'true' || isSharedSupabasePreview()) throw new Error('CORPORATE_INTAKE_DISABLED');
  const secret = process.env.CORPORATE_REQUEST_SECRET?.trim();
  if (!secret || secret.length < 32) throw new Error('CORPORATE_SECRET_UNAVAILABLE');
  const client = getSupabaseAdminClient(); // Existing environment guard also requires an isolated Preview target.
  return { client, secret };
}
export async function getCorporateService(): Promise<CorporateService> {
  const { client, secret } = corporateClient();
  const storage = createCorporateStorage(client);
  await storage.assertPrivate();
  const { destination, token } = await resolveCorporateDestination();
  return new CorporateService({ repository: createCorporateRepository(client), storage,
    telegram: createCorporateTelegram(token), destination, hashingSecret: secret });
}
export async function cleanupCorporateRequests(): Promise<{ cleaned: number; failed: number }> {
  const { client } = corporateClient();
  const storage = createCorporateStorage(client);
  await storage.assertPrivate();
  const { data, error } = await client.rpc('collect_corporate_cleanup');
  if (error) throw new Error('CORPORATE_CLEANUP_UNAVAILABLE');
  let cleaned = 0, failed = 0;
  for (const row of (data ?? []) as Array<{ request_id: string; object_path: string | null }>) {
    try {
      if (row.object_path) await storage.remove(row.object_path);
      const result = await client.from('corporate_requests').delete().eq('id', row.request_id).eq('status', 'rejected').eq('last_error_code', 'expired');
      if (result.error) throw new Error('CORPORATE_CLEANUP_UNAVAILABLE');
      cleaned++;
    } catch { failed++; }
  }
  return { cleaned, failed };
}
