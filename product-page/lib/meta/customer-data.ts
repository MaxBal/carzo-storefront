import 'server-only';
import { createHash } from 'node:crypto';
import type { OrderSnapshot } from '@/lib/data/orders/types';
import type { MetaEventDraft } from './types';

// Meta accepts UTF-8 names/cities. Keep Ukrainian letters and accents rather
// than inventing a transliteration; hash only normalized, usable values.
function normalize(value: string | null | undefined): string | undefined {
  if (value?.includes('@')) return undefined;
  const text = value?.normalize('NFC').toLowerCase().replace(/[\p{P}\u02bc\u02bb]/gu, '').replace(/\s+/gu, ' ').trim();
  return text && /^\p{L}[\p{L}\p{M}]*(?: \p{L}[\p{L}\p{M}]*)*$/u.test(text) ? text : undefined;
}

function hash(value: string): string[] {
  return [createHash('sha256').update(value, 'utf8').digest('hex')];
}

/** Server-validated order data, used only inside the existing consented Purchase path. */
export function metaCustomerData(order: Pick<OrderSnapshot, 'customerName' | 'deliveryCityName'>):
  Pick<MetaEventDraft['user_data'], 'fn' | 'ln' | 'ct' | 'country'> {
  // The existing form explicitly asks for "Ім’я та прізвище" in this order.
  // A single name supplies no surname; preserve spaces in compound surnames.
  const [first, ...last] = normalize(order.customerName)?.split(' ') ?? [];
  const city = normalize(order.deliveryCityName)?.replace(/ /g, '');
  return {
    ...(first ? { fn: hash(first) } : {}),
    ...(last.length ? { ln: hash(last.join(' ')) } : {}),
    // All checkout delivery methods resolve Ukrainian Nova Poshta locations.
    ...(city ? { ct: hash(city), country: hash('ua') } : {}),
  };
}
