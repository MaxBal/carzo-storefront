import type { ContactMethod } from '@/lib/cart/contact-method';

export const CORPORATE_SIZES = [
  { value: 's', label: 'S — 40 × 30 × 30 см', short: 'S' },
  { value: 'm', label: 'M — 50 × 30 × 30 см', short: 'M' },
  { value: 'l', label: 'L — 60 × 30 × 30 см', short: 'L' },
  { value: 'xl', label: 'XL — 80 × 30 × 30 см', short: 'XL' },
] as const;
export const CORPORATE_DESIGNS = [
  { value: '2-0', label: 'Carzo 2.0 (подовжений ромб)', short: 'Carzo 2.0' },
  { value: '3-0', label: 'Carzo 3.0 (Сота)', short: 'Carzo 3.0' },
  { value: '4-0', label: 'Carzo 4.0 (Urus)', short: 'Carzo 4.0' },
  { value: 'undecided', label: 'Ще не визначився', short: 'Ще не визначився' },
] as const;
export const CORPORATE_CONTACT_METHODS: ReadonlyArray<{ value: ContactMethod; label: string }> = [
  { value: 'whatsapp', label: 'Написати в WhatsApp' },
  { value: 'telegram', label: 'Написати в Telegram' },
  { value: 'viber', label: 'Написати у Viber' },
  { value: 'phone', label: 'Зателефонувати' },
];
export type CorporateSize = typeof CORPORATE_SIZES[number]['value'];
export type CorporateDesign = typeof CORPORATE_DESIGNS[number]['value'];
export interface CorporateFormInput {
  customerName: string;
  customerPhone: string;
  company: string;
  contactMethod: ContactMethod;
  quantity: string;
  sizes: CorporateSize[];
  designs: CorporateDesign[];
  desiredDate: string;
  comment: string;
}
export interface CorporateRequest extends Omit<CorporateFormInput, 'quantity'> {
  quantity?: number;
}
export const MAX_LOGO_BYTES = 10 * 1024 * 1024;
export const LOGO_ACCEPT = '.png,.jpg,.jpeg,.svg,.pdf';
export interface LogoDescriptor {
  name: string;
  size: number;
  type: string;
  sha256: string;
}
export interface RequestCredential { id: string; secret: string }
export type CorporateResponse =
  | { ok: true; stage: 'upload' | 'complete' | 'delivered'; uploadUrl?: string }
  | { ok: false; message: string; fieldErrors?: Partial<Record<keyof CorporateFormInput | 'logo', string>>; saved?: boolean; retryable?: boolean };

export function toggleCorporateSize(current: CorporateSize[], value: CorporateSize | 'all'): CorporateSize[] {
  const all = CORPORATE_SIZES.map(item => item.value);
  if (value === 'all') return current.length === all.length ? [] : all;
  return all.filter(size => size === value ? !current.includes(size) : current.includes(size));
}
export function toggleCorporateDesign(current: CorporateDesign[], value: CorporateDesign): CorporateDesign[] {
  if (value === 'undecided') return current.includes(value) ? [] : [value];
  return CORPORATE_DESIGNS.map(item => item.value)
    .filter(design => design !== 'undecided' && (design === value ? !current.includes(design) : current.includes(design)));
}
