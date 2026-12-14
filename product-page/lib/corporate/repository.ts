import type { CorporateRequest, LogoDescriptor } from './types';
import type { CorporateDestination } from './notifications';

export type CorporateStatus = 'draft' | 'pending' | 'sending_message' | 'message_failed' | 'message_sent' | 'sending_document' | 'document_failed' | 'delivered' | 'uncertain' | 'rejected';
export interface CorporateRow {
  id: string;
  capability_hash: string;
  fingerprint: string;
  input: CorporateRequest;
  logo: (LogoDescriptor & { path: string; validatedType?: string }) | null;
  destination: CorporateDestination;
  received_at: string;
  status: CorporateStatus;
  message_id: number | null;
  document_message_id: number | null;
  lease_token: string | null;
  locked_until: string | null;
  attempts: number;
}
export type Reservation = { kind: 'created' | 'existing'; row: CorporateRow } | { kind: 'duplicate'; delivered: boolean } | { kind: 'rate_limited' } | { kind: 'conflict' };
export interface CorporateRepository {
  reserve(row: Omit<CorporateRow, 'received_at' | 'status' | 'message_id' | 'document_message_id' | 'lease_token' | 'locked_until' | 'attempts'>, ipHash: string): Promise<Reservation>;
  find(id: string, capabilityHash: string): Promise<CorporateRow | null>;
  activate(row: CorporateRow, validatedType?: string): Promise<CorporateRow>;
  reject(row: CorporateRow): Promise<void>;
  claim(id?: string): Promise<CorporateRow | null>;
  save(row: CorporateRow, patch: Partial<Pick<CorporateRow, 'status' | 'message_id' | 'document_message_id'>>, errorCode?: string): Promise<CorporateRow>;
}
export interface CorporateStorage {
  assertPrivate(): Promise<void>;
  signUpload(path: string): Promise<string>;
  download(path: string): Promise<Uint8Array>;
  remove(path: string): Promise<void>;
}
