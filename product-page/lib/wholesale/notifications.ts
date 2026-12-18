import 'server-only';
import { escapeCorporateHtml } from '@/lib/corporate/notifications';
import { ONLINE_CHANNELS, SALES_TYPES, WHOLESALE_CONTACT_METHODS, WHOLESALE_MARKETS, type WholesaleRequest } from './types';

export function formatWholesaleNotification(input: WholesaleRequest): string {
  const escape = escapeCorporateHtml;
  const lines = [
    '🤝 <b>НОВА ЗАЯВКА — ГУРТ ДЛЯ ПАРТНЕРІВ</b>', '',
    `Ім’я: ${escape(input.customerName)}`, `Телефон: ${escape(input.customerPhone)}`,
    `Назва компанії / магазину: ${escape(input.company)}`,
    `Спосіб зв’язку: ${WHOLESALE_CONTACT_METHODS.find(item => item.value === input.contactMethod)!.label}`, '',
    `Тип продажів: ${SALES_TYPES.filter(item => input.salesTypes.includes(item.value)).map(item => item.label).join(', ')}`,
  ];
  if (input.salesTypes.includes('online')) {
    lines.push(`Канали онлайн-продажів: ${ONLINE_CHANNELS.filter(item => input.onlineChannels?.includes(item.value)).map(item => item.label).join(', ')}`);
    if (input.onlineLinks?.length) lines.push(`Посилання:\n${input.onlineLinks.map(escape).join('\n')}`);
  }
  if (input.salesTypes.includes('offline')) lines.push('', `Назва офлайн-магазину: ${escape(input.offlineStoreName!)}`,
    `Місцезнаходження магазину: ${escape(input.offlineLocation!)}`);
  lines.push('', `Ринок продажів: ${WHOLESALE_MARKETS.find(item => item.value === input.market)!.label}`);
  if (input.market !== 'ukraine') lines.push(`Країни: ${escape(input.countries!)}`);
  lines.push(`Орієнтовна кількість продажів на місяць: ${input.undecided ? 'Поки не визначились' : input.monthlySales}`);
  if (input.comment) lines.push('', `Коментар: ${escape(input.comment)}`);
  lines.push('', 'Джерело: carzo.com.ua/wholesale');
  return lines.join('\n');
}
