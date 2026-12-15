import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { CorporateRepository, CorporateRow, CorporateStorage, Reservation } from './repository';
import { MAX_LOGO_BYTES } from './types';

export const CORPORATE_BUCKET = 'corporate-logos';
export function createCorporateRepository(client: SupabaseClient): CorporateRepository {
  const table = 'corporate_requests';
  const failed = () => new Error('CORPORATE_STORAGE_UNAVAILABLE');
  return {
    async reserve(row, ipHash) {
      const { data, error } = await client.rpc('reserve_corporate_request', { p_record: row, p_ip_hash: ipHash });
      if (error || !data) throw failed();
      return data as Reservation;
    },
    async find(id, hash) {
      const { data, error } = await client.from(table).select('*').eq('id', id).eq('capability_hash', hash).maybeSingle();
      if (error) throw failed();
      return data as CorporateRow | null;
    },
    async activate(row, validatedType) {
      const { data, error } = await client.from(table).update({ status: 'pending',
        logo: row.logo ? { ...row.logo, validatedType } : null, next_attempt_at: new Date().toISOString() })
        .eq('id', row.id).eq('capability_hash', row.capability_hash).eq('status', 'draft').select('*').maybeSingle();
      if (error) throw failed();
      if (data) return data as CorporateRow;
      const { data: existing, error: readError } = await client.from(table).select('*').eq('id', row.id).eq('capability_hash', row.capability_hash).single();
      if (readError) throw failed();
      return existing as CorporateRow;
    },
    async reject(row) {
      const { error } = await client.from(table).update({ status: 'rejected', last_error_code: 'logo_invalid' }).eq('id', row.id).eq('status', 'draft');
      if (error) throw failed();
    },
    async claim(id) {
      const { data, error } = await client.rpc('claim_corporate_request', { p_id: id ?? null });
      if (error) throw failed();
      return data as CorporateRow | null;
    },
    async save(row, patch, errorCode) {
      const release = ['delivered', 'uncertain', 'message_failed', 'document_failed'].includes(patch.status ?? '');
      const exhausted = ['message_failed', 'document_failed'].includes(patch.status ?? '') && row.attempts >= 8;
      const { data, error } = await client.from(table).update({ ...patch,
        ...(exhausted ? { status: 'uncertain' } : {}),
        last_error_code: exhausted ? 'retry_exhausted' : errorCode ?? null,
        ...(release ? { lease_token: null, locked_until: null,
          next_attempt_at: new Date(Date.now() + Math.min(900, 5 * 2 ** row.attempts) * 1000).toISOString() } : {}),
      }).eq('id', row.id).eq('lease_token', row.lease_token).gt('locked_until', new Date().toISOString()).select('*').single();
      if (error || !data) throw failed();
      return data as CorporateRow;
    },
  };
}
export function createCorporateStorage(client: SupabaseClient): CorporateStorage {
  const bucket = client.storage.from(CORPORATE_BUCKET);
  let checkedPrivate = false;
  return {
    async assertPrivate() {
      if (checkedPrivate) return;
      const { data, error } = await client.storage.getBucket(CORPORATE_BUCKET);
      if (error || !data || data.public || data.file_size_limit !== MAX_LOGO_BYTES) throw new Error('CORPORATE_PRIVATE_BUCKET_UNAVAILABLE');
      checkedPrivate = true;
    },
    async signUpload(path) {
      const { data, error } = await bucket.createSignedUploadUrl(path, { upsert: false });
      if (error || !data) throw new Error('CORPORATE_UPLOAD_UNAVAILABLE');
      return data.signedUrl;
    },
    async download(path) {
      const { data, error } = await bucket.download(path);
      if (error || !data || data.size > MAX_LOGO_BYTES) throw new Error('CORPORATE_LOGO_UNAVAILABLE');
      return new Uint8Array(await data.arrayBuffer());
    },
    async remove(path) { const { error } = await bucket.remove([path]); if (error) throw new Error('CORPORATE_REMOVE_UNAVAILABLE'); },
  };
}
