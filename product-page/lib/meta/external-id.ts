import 'server-only';
import { createHash } from 'node:crypto';
import { UUID } from './context';

/** An external cookie ID, scoped to one dataset; never a customer/account ID. */
export function metaExternalId(consentId: string, pixelId: string): string[] | undefined {
  if (!UUID.test(consentId) || !/^\d{5,20}$/.test(pixelId)) return undefined;
  // Reuse the existing first-party marketing session. Do not expose its raw
  // revocation capability or derive an identity from a phone/order number.
  return [createHash('sha256').update(`carzo:meta:external:v1:${pixelId}:${consentId.toLowerCase()}`, 'utf8').digest('hex')];
}
