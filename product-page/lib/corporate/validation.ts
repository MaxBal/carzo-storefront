import { z } from 'zod';
import { CONTACT_METHOD_VALUES } from '@/lib/cart/contact-method';
import { MAX_LOGO_BYTES } from './types';

export function kyivToday(now = new Date()): string {
  const parts = new Intl.DateTimeFormat('en', { timeZone: 'Europe/Kyiv', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now);
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find(part => part.type === type)!.value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}
export function normalizeCorporatePhone(value: string): string | null {
  if (!/^[+\d\s()\-]+$/.test(value)) return null;
  const digits = value.replace(/\D/g, '');
  const subscriber = digits.length === 12 && digits.startsWith('380') ? digits.slice(3)
    : digits.length === 10 && digits.startsWith('0') ? digits.slice(1) : digits;
  return /^[1-9]\d{8}$/.test(subscriber) ? `+380${subscriber}` : null;
}
export function validDesiredDate(value: string, now = new Date()): boolean {
  if (!value) return true;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T12:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value && value >= kyivToday(now);
}
const singleLine = (max: number) => z.string().trim().max(max, `Не більше ${max} символів.`)
  .refine(value => !/[\u0000-\u001f\u007f]/.test(value), 'Приберіть службові символи.');

export function corporateSchema(now = new Date()) {
  return z.object({
    customerName: singleLine(120).refine(Boolean, 'Вкажіть ваше ім’я.'),
    customerPhone: z.string().max(24).transform(value => normalizeCorporatePhone(value))
      .refine((value): value is string => value !== null, 'Вкажіть коректний український номер телефону.'),
    company: singleLine(160).default(''),
    contactMethod: z.enum(CONTACT_METHOD_VALUES, { errorMap: () => ({ message: 'Оберіть спосіб зв’язку.' }) }),
    quantity: z.union([z.string().max(32).regex(/^\d*$/, 'Вкажіть додатне ціле число.'), z.number()]).optional().transform(value => value === '' || value === undefined ? undefined : Number(value))
      .refine(value => value === undefined || Number.isSafeInteger(value) && value > 0, 'Вкажіть додатне ціле число.'),
    sizes: z.array(z.enum(['s', 'm', 'l', 'xl'])).max(4).refine(values => new Set(values).size === values.length, 'Розміри не мають повторюватися.'),
    designs: z.array(z.enum(['2-0', '3-0', '4-0', 'undecided'])).max(4)
      .refine(values => new Set(values).size === values.length && !(values.includes('undecided') && values.length > 1), 'Оберіть дизайни або «Ще не визначився».'),
    desiredDate: z.string().refine(value => validDesiredDate(value, now), 'Оберіть сьогоднішню або майбутню дату.'),
    comment: z.string().trim().max(1000, 'Не більше 1000 символів.').refine(value => !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value), 'Приберіть службові символи.'),
  }).strict();
}
const MIME_BY_EXTENSION: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', svg: 'image/svg+xml', pdf: 'application/pdf' };
export function logoMetadataError(file: { name: string; size: number; type: string }): string | null {
  if (!file.size) return 'Файл порожній.';
  if (file.size > MAX_LOGO_BYTES) return 'Розмір логотипа має бути не більше 10 МБ.';
  const extension = file.name.split('.').pop()?.toLowerCase() || '';
  const expected = MIME_BY_EXTENSION[extension];
  if (!expected || file.type && file.type !== expected && file.type !== 'application/octet-stream') return 'Оберіть логотип у форматі PNG, JPG, SVG або PDF.';
  if (file.name.length > 180 || /[\u0000-\u001f\\/]/.test(file.name)) return 'Некоректна назва файлу.';
  return null;
}
export const credentialSchema = z.object({ id: z.string().uuid(), secret: z.string().regex(/^[a-f0-9]{64}$/) }).strict();
export const logoDescriptorSchema = z.object({
  name: z.string().max(180), size: z.number().int().positive().max(MAX_LOGO_BYTES), type: z.string().max(100), sha256: z.string().regex(/^[a-f0-9]{64}$/),
}).strict().refine(value => !logoMetadataError(value), { message: 'Перевірте тип і розмір логотипа.' });
