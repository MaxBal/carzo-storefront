import { randomUUID } from 'node:crypto';
import type { CorporateRepository, CorporateRow, CorporateStorage } from '../../lib/corporate/repository';

/** Tests only. Production has no in-memory persistence fallback. */
export class MemoryCorporateRepository implements CorporateRepository {
  rows = new Map<string, CorporateRow>();
  failMessageAck = false;
  async reserve(value: Parameters<CorporateRepository['reserve']>[0]) {
    const old = this.rows.get(value.id);
    if (old) return old.capability_hash === value.capability_hash && old.fingerprint === value.fingerprint
      ? { kind: 'existing' as const, row: structuredClone(old) } : { kind: 'conflict' as const };
    const duplicate = Array.from(this.rows.values()).find(row => row.fingerprint === value.fingerprint && !['draft', 'rejected'].includes(row.status));
    if (duplicate) return { kind: 'duplicate' as const, delivered: duplicate.status === 'delivered' };
    const row: CorporateRow = { ...value, received_at: '2026-12-15T12:00:00Z', status: 'draft', message_id: null,
      document_message_id: null, lease_token: null, locked_until: null, attempts: 0 };
    this.rows.set(row.id, structuredClone(row)); return { kind: 'created' as const, row };
  }
  async find(id: string, capability: string) { const row = this.rows.get(id); return row?.capability_hash === capability ? structuredClone(row) : null; }
  async activate(row: CorporateRow, validatedType?: string) {
    const current = this.rows.get(row.id)!;
    if (current.status === 'draft') { current.status = 'pending'; if (current.logo) current.logo.validatedType = validatedType; }
    return structuredClone(current);
  }
  async reject(row: CorporateRow) { this.rows.get(row.id)!.status = 'rejected'; }
  async claim(id?: string) {
    const row = id ? this.rows.get(id) : Array.from(this.rows.values()).find(item => ['pending', 'message_failed', 'message_sent', 'document_failed'].includes(item.status));
    if (!row || row.lease_token || !['pending', 'message_failed', 'message_sent', 'document_failed'].includes(row.status)) return null;
    row.lease_token = randomUUID(); row.locked_until = '2099-01-01T00:00:00Z'; row.attempts++;
    return structuredClone(row);
  }
  async save(row: CorporateRow, patch: Parameters<CorporateRepository['save']>[1]) {
    if (this.failMessageAck && patch.message_id) { this.failMessageAck = false; throw new Error('SIMULATED_ACK_FAILURE'); }
    const current = this.rows.get(row.id)!;
    if (current.lease_token !== row.lease_token) throw new Error('LEASE_LOST');
    Object.assign(current, patch);
    if (['delivered', 'uncertain', 'message_failed', 'document_failed'].includes(current.status)) { current.lease_token = null; current.locked_until = null; }
    return structuredClone(current);
  }
}
export class MemoryCorporateStorage implements CorporateStorage {
  files = new Map<string, Uint8Array>();
  async assertPrivate() {}
  async signUpload(path: string) { return `https://uploads.invalid/${path}`; }
  async download(path: string) { const bytes = this.files.get(path); if (!bytes) throw new Error('MISSING_FILE'); return bytes; }
  async remove(path: string) { this.files.delete(path); }
}
