import { z } from 'zod';
import { normalizeCorporatePhone } from '@/lib/corporate/validation';
import { CONTACT_METHOD_VALUES } from '@/lib/cart/contact-method';
import { activeWholesaleFields, ONLINE_CHANNELS, SALES_TYPES, type WholesaleRequest } from './types';

const line = (max: number) => z.string().trim().max(max, `Не більше ${max} символів.`)
  .refine(value => !/[\u0000-\u001f\u007f]/.test(value), 'Приберіть службові символи.');
function parseLinks(value: string | string[]): string[] {
  const parts = typeof value === 'string' ? value.trim().split(/[\s;]+/).filter(Boolean) : value;
  return Array.from(new Set(parts.map(part => {
    try {
      const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(part) ? part : `https://${part}`);
      return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password ? url.href : '';
    } catch { return ''; }
  })));
}
const links = z.union([z.string().max(1000, 'Посилання мають містити не більше 1000 символів.'),
  z.array(z.string()).max(5, 'Додайте не більше 5 посилань.')]).transform(parseLinks)
  .refine(values => values.length <= 5 && values.every(Boolean) && values.join('\n').length <= 1000,
    'Вкажіть до 5 коректних посилань на сайт або соціальні мережі.');

export const wholesaleSchema = z.preprocess(activeWholesaleFields, z.object({
  customerName: line(120).refine(Boolean, 'Вкажіть ваше ім’я.'),
  customerPhone: z.string().max(24).transform(normalizeCorporatePhone)
    .refine((value): value is string => value !== null, 'Вкажіть коректний український номер телефону.'),
  company: line(160).refine(Boolean, 'Вкажіть назву компанії або магазину.'),
  contactMethod: z.enum(CONTACT_METHOD_VALUES, { errorMap: () => ({ message: 'Оберіть спосіб зв’язку.' }) }),
  salesTypes: z.array(z.enum(['online', 'offline'])).min(1, 'Оберіть онлайн- або офлайн-продажі.').max(2),
  onlineChannels: z.array(z.enum(['website', 'instagram', 'tiktok', 'marketplaces', 'other'])).max(5).optional(),
  onlineLinks: links.optional(), offlineStoreName: line(160).optional(), offlineLocation: line(240).optional(),
  market: z.enum(['ukraine', 'abroad', 'both'], { errorMap: () => ({ message: 'Оберіть ринок продажів.' }) }),
  countries: line(240).optional(),
  monthlySales: z.union([z.string().max(16).regex(/^\d*$/, 'Вкажіть додатне ціле число.'), z.number()]).optional()
    .transform(value => value === '' || value === undefined ? undefined : Number(value))
    .refine(value => value === undefined || Number.isSafeInteger(value) && value > 0, 'Вкажіть додатне ціле число.'),
  undecided: z.boolean(),
  comment: z.string().trim().max(1000, 'Не більше 1000 символів.')
    .refine(value => !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value), 'Приберіть службові символи.'),
}).strict().superRefine((value, ctx) => {
  const required = (field: string, valid: unknown, message: string) => {
    if (!valid) ctx.addIssue({ code: z.ZodIssueCode.custom, path: [field], message });
  };
  if (value.salesTypes.includes('online')) required('onlineChannels', value.onlineChannels?.length, 'Оберіть хоча б один канал продажів.');
  if (value.salesTypes.includes('offline')) {
    required('offlineStoreName', value.offlineStoreName, 'Вкажіть назву магазину.');
    required('offlineLocation', value.offlineLocation, 'Вкажіть місто та адресу магазину.');
  }
  if (value.market !== 'ukraine') required('countries', value.countries, 'Вкажіть країни, у яких працюєте.');
  if (!value.undecided) required('monthlySales', value.monthlySales, 'Вкажіть кількість або оберіть «Поки не визначились».');
}).transform(value => ({ ...value, customerPhone: value.customerPhone!,
  salesTypes: SALES_TYPES.filter(item => value.salesTypes.includes(item.value)).map(item => item.value),
  ...(value.salesTypes.includes('online') ? {
    onlineChannels: ONLINE_CHANNELS.filter(item => value.onlineChannels?.includes(item.value)).map(item => item.value),
    onlineLinks: value.onlineLinks ?? [],
  } : {}),
}) as WholesaleRequest));
