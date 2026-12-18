import { randomUUID } from 'node:crypto';
import type { WholesaleRepository, WholesaleRow, WholesaleStatus } from '../../lib/wholesale/repository';

/** Test-only adapter. Runtime never falls back to in-memory persistence. */
export class MemoryWholesaleRepository implements WholesaleRepository {
  rows = new Map<string, WholesaleRow>(); failAck = false;
  async reserve(value: Parameters<WholesaleRepository['reserve']>[0]) {
    const old = this.rows.get(value.id);
    if (old) return old.capability_hash === value.capability_hash && old.fingerprint === value.fingerprint
      ? { kind: 'existing' as const, row: structuredClone(old) } : { kind: 'conflict' as const };
    const duplicate = Array.from(this.rows.values()).find(row => row.fingerprint === value.fingerprint);
    if (duplicate) return { kind: 'duplicate' as const, delivered: duplicate.status === 'delivered' };
    const row: WholesaleRow = { ...value, received_at: '2026-12-18T12:00:00Z', status: 'pending', message_id: null,
      lease_token: null, locked_until: null, attempts: 0 };
    this.rows.set(row.id, structuredClone(row)); return { kind: 'created' as const, row };
  }
  async find(id: string, hash: string) { const row = this.rows.get(id); return row?.capability_hash === hash ? structuredClone(row) : null; }
  async claim(id?: string) {
    const row = id ? this.rows.get(id) : Array.from(this.rows.values()).find(item => ['pending', 'message_failed'].includes(item.status));
    if (!row || row.lease_token || !['pending', 'message_failed'].includes(row.status)) return null;
    row.lease_token = randomUUID(); row.locked_until = '2099-01-01T00:00:00Z'; row.attempts++; return structuredClone(row);
  }
  async save(row: WholesaleRow, status: WholesaleStatus, messageId?: number) {
    if (this.failAck && messageId) { this.failAck = false; throw new Error('ACK_FAILURE'); }
    const current = this.rows.get(row.id)!;
    if (!row.lease_token || current.lease_token !== row.lease_token) throw new Error('LEASE_LOST');
    current.status = status; if (messageId) current.message_id = messageId;
    if (status !== 'sending_message') { current.lease_token = null; current.locked_until = null; }
    return structuredClone(current);
  }
}
