import type { ContactMethod } from '@/lib/cart/contact-method';
import type { RequestCredential } from '@/lib/corporate/types';

export const WHOLESALE_CONTACT_METHODS: ReadonlyArray<{ value: ContactMethod; label: string }> = [
  { value: 'whatsapp', label: 'WhatsApp' }, { value: 'telegram', label: 'Telegram' },
  { value: 'viber', label: 'Viber' }, { value: 'phone', label: 'Зателефонувати' },
];
export const SALES_TYPES = [
  { value: 'online', label: 'Онлайн-продажі' }, { value: 'offline', label: 'Офлайн-продажі' },
] as const;
export const ONLINE_CHANNELS = [
  { value: 'website', label: 'Власний інтернет-магазин' }, { value: 'instagram', label: 'Instagram' },
  { value: 'tiktok', label: 'TikTok' }, { value: 'marketplaces', label: 'Маркетплейси' }, { value: 'other', label: 'Інше' },
] as const;
export const WHOLESALE_MARKETS = [
  { value: 'ukraine', label: 'Україна' }, { value: 'abroad', label: 'За кордоном' }, { value: 'both', label: 'Україна та за кордоном' },
] as const;
export type SalesType = typeof SALES_TYPES[number]['value'];
export type OnlineChannel = typeof ONLINE_CHANNELS[number]['value'];
export interface WholesaleFormInput {
  customerName: string; customerPhone: string; company: string; contactMethod: ContactMethod;
  salesTypes: SalesType[]; onlineChannels: OnlineChannel[]; onlineLinks: string;
  offlineStoreName: string; offlineLocation: string; market: typeof WHOLESALE_MARKETS[number]['value'];
  countries: string; monthlySales: string; undecided: boolean; comment: string;
}
export interface WholesaleRequest extends Omit<WholesaleFormInput,
  'onlineChannels' | 'onlineLinks' | 'offlineStoreName' | 'offlineLocation' | 'countries' | 'monthlySales'> {
  onlineChannels?: OnlineChannel[]; onlineLinks?: string[]; offlineStoreName?: string; offlineLocation?: string;
  countries?: string; monthlySales?: number;
}
export type WholesaleFieldErrors = Partial<Record<keyof WholesaleFormInput, string>>;
export type WholesaleResponse = { ok: true; stage: 'delivered' } |
  { ok: false; message: string; fieldErrors?: WholesaleFieldErrors; saved?: boolean; retryable?: boolean };
export interface WholesaleSubmission { credential: RequestCredential; input: WholesaleFormInput; website: string; startedAt: number }

/** Omit inactive controls before validation, persistence and notifications. */
export function activeWholesaleFields(raw: unknown): unknown {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return raw;
  const value = { ...raw } as Record<string, unknown>;
  const types = Array.isArray(value.salesTypes) ? value.salesTypes : [];
  if (!types.includes('online')) { delete value.onlineChannels; delete value.onlineLinks; }
  if (!types.includes('offline')) { delete value.offlineStoreName; delete value.offlineLocation; }
  if (value.market === 'ukraine') delete value.countries;
  if (value.undecided === true) delete value.monthlySales;
  return value;
}
