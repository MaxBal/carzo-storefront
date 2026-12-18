import type { CorporateDestination } from '@/lib/corporate/notifications';
import type { WholesaleRequest } from './types';

export type WholesaleStatus = 'pending' | 'sending_message' | 'message_failed' | 'delivered' | 'uncertain';
export interface WholesaleRow {
  id: string; capability_hash: string; fingerprint: string; input: WholesaleRequest; destination: CorporateDestination;
  received_at: string; status: WholesaleStatus; message_id: number | null;
  lease_token: string | null; locked_until: string | null; attempts: number;
}
export type WholesaleReservation = { kind: 'created' | 'existing'; row: WholesaleRow } |
  { kind: 'duplicate'; delivered: boolean } | { kind: 'rate_limited' } | { kind: 'conflict' };
export interface WholesaleRepository {
  reserve(row: Pick<WholesaleRow, 'id' | 'capability_hash' | 'fingerprint' | 'input' | 'destination'>, ipHash: string): Promise<WholesaleReservation>;
  find(id: string, capability: string): Promise<WholesaleRow | null>;
  claim(id?: string): Promise<WholesaleRow | null>;
  save(row: WholesaleRow, status: WholesaleStatus, messageId?: number, errorCode?: string): Promise<WholesaleRow>;
}
