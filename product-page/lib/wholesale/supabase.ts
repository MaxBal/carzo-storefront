import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { WholesaleRepository, WholesaleReservation, WholesaleRow } from './repository';

export function createWholesaleRepository(client: SupabaseClient): WholesaleRepository {
  const unavailable = () => new Error('WHOLESALE_STORAGE_UNAVAILABLE');
  return {
    async reserve(row, ipHash) {
      const { data, error } = await client.rpc('reserve_wholesale_request', { p_record: row, p_ip_hash: ipHash });
      if (error || !data) throw unavailable();
      return data as WholesaleReservation;
    },
    async find(id, capability) {
      const { data, error } = await client.from('wholesale_requests').select('*').eq('id', id).eq('capability_hash', capability).maybeSingle();
      if (error) throw unavailable();
      return data as WholesaleRow | null;
    },
    async claim(id) {
      const { data, error } = await client.rpc('claim_wholesale_request', { p_id: id ?? null });
      if (error) throw unavailable();
      return data as WholesaleRow | null;
    },
    async save(row, status, messageId, errorCode) {
      const release = status !== 'sending_message';
      const exhausted = status === 'message_failed' && row.attempts >= 8;
      const { data, error } = await client.from('wholesale_requests').update({
        status: exhausted ? 'uncertain' : status, ...(messageId ? { message_id: messageId } : {}),
        last_error_code: exhausted ? 'retry_exhausted' : errorCode ?? null,
        ...(release ? { lease_token: null, locked_until: null,
          next_attempt_at: new Date(Date.now() + Math.min(900, 5 * 2 ** row.attempts) * 1000).toISOString() } : {}),
      }).eq('id', row.id).eq('lease_token', row.lease_token).gt('locked_until', new Date().toISOString()).select('*').single();
      if (error || !data) throw unavailable();
      return data as WholesaleRow;
    },
  };
}
