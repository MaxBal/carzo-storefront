import 'server-only';
import { getNotificationSettingsRepository, resolveNotificationSettingsBackend } from '@/lib/data/notifications';
import { resolveTelegramRecipients } from '@/lib/data/notifications/recipients';
import { contactMethodLabel } from '@/lib/cart/contact-method';
import type { NotificationSettings, TelegramCredentials, NotificationSettingsBackend } from '@/lib/data/notifications';
import { CORPORATE_DESIGNS, CORPORATE_SIZES, type CorporateRequest } from './types';

export interface CorporateDestination { chatId: string; threadId?: number }
export interface CorporateNotification { id: string; receivedAt: string; input: CorporateRequest; hasLogo: boolean }
export interface CorporateTelegram {
  sendMessage(destination: CorporateDestination, text: string): Promise<number>;
  sendDocument(destination: CorporateDestination, bytes: Uint8Array, file: { name: string; type: string }, caption: string, replyTo: number): Promise<number>;
}
export class CorporateTelegramError extends Error {
  constructor(readonly ambiguous: boolean) { super(ambiguous ? 'TELEGRAM_UNCONFIRMED' : 'TELEGRAM_REJECTED'); }
}
export function escapeCorporateHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
export function formatCorporateNotification(request: CorporateNotification): string {
  const { input } = request;
  const date = new Intl.DateTimeFormat('uk-UA', { timeZone: 'Europe/Kyiv', dateStyle: 'short', timeStyle: 'short' }).format(new Date(request.receivedAt));
  const sizes = input.sizes.length === 4 ? 'Усі розміри (S, M, L, XL)' : CORPORATE_SIZES.filter(item => input.sizes.includes(item.value)).map(item => `• ${item.label}`).join('\n') || 'Не вказано';
  const designs = CORPORATE_DESIGNS.filter(item => input.designs.includes(item.value)).map(item => item.short).join('\n• ');
  return [
    '━━━━━━━━━━━━━━━━━━━━', '🏢 <b>КОРПОРАТИВНЕ ЗАМОВЛЕННЯ</b>', '',
    `👤 Ім’я: ${escapeCorporateHtml(input.customerName)}`, `📞 Телефон: ${escapeCorporateHtml(input.customerPhone)}`,
    `🏢 Компанія: ${escapeCorporateHtml(input.company || 'Не вказано')}`, `💬 Спосіб зв’язку: ${contactMethodLabel(input.contactMethod)}`,
    '', '━━━━━━━━━━━━━━━━━━━━', '', `📦 Орієнтовна кількість: ${input.quantity ? `${input.quantity} шт.` : 'Не вказано'}`,
    '', '📐 Розміри:', sizes, '', '🎨 Дизайни:', !designs || input.designs.includes('undecided') ? 'Ще не визначився' : `• ${designs}`,
    '', '📅 Бажана дата отримання:', input.desiredDate ? input.desiredDate.split('-').reverse().join('.') : 'Не вказано',
    '', '🖼 Логотип компанії:', request.hasLogo ? 'Файл прикріплено' : 'Логотип не додано',
    '', '📝 Коментар:', escapeCorporateHtml(input.comment || 'Без коментаря'), '', '━━━━━━━━━━━━━━━━━━━━',
    'Джерело: корпоративна сторінка CARZO', `🕒 Отримано: ${date}`, `ID заявки: ${request.id}`,
  ].join('\n');
}
export function corporateDocumentCaption(request: CorporateNotification): string {
  return `🖼 Логотип компанії\nID заявки: ${request.id}${request.input.company ? `\n${escapeCorporateHtml(request.input.company)}` : ''}`;
}

/** Read-only reuse of the CASE order settings. Never uses car-mat credentials. */
export async function resolveCorporateDestination(env: NodeJS.ProcessEnv = process.env): Promise<{ destination: CorporateDestination; token: string }> {
  const repository = getNotificationSettingsRepository();
  const [settings, credentials] = await Promise.all([repository.readSettings(), repository.readTelegramCredentials()]);
  return selectCorporateDestination(settings, credentials, env, resolveNotificationSettingsBackend(env));
}
export function selectCorporateDestination(settings: NotificationSettings, credentials: TelegramCredentials,
  env: NodeJS.ProcessEnv, backend: NotificationSettingsBackend): { destination: CorporateDestination; token: string } {
  if (!['telegram', 'both'].includes(settings.channel)) throw new Error('CORPORATE_TELEGRAM_DISABLED');
  const legacy = backend === 'directus';
  const decision = resolveTelegramRecipients({ vercelEnv: env.VERCEL_ENV, testChatIdsRaw: env.TELEGRAM_TEST_CHAT_IDS,
    settingsChatIds: legacy && credentials.chatIds.length ? credentials.chatIds : settings.telegramChatIds, credentialsChatIds: credentials.chatIds });
  const groups = decision.ok ? decision.chatIds.filter(id => /^-\d+$/.test(id)) : [];
  if (groups.length !== 1) throw new Error('CORPORATE_GROUP_UNAVAILABLE');
  if (env.VERCEL_ENV !== 'production' && settings.telegramChatIds.includes(groups[0])) throw new Error('CORPORATE_WORK_GROUP_BLOCKED');
  const token = legacy ? credentials.token || env.TELEGRAM_BOT_TOKEN?.trim() : env.TELEGRAM_BOT_TOKEN?.trim() || credentials.token;
  if (!token) throw new Error('CORPORATE_TOKEN_UNAVAILABLE');
  const thread = env.TELEGRAM_CASE_MESSAGE_THREAD_ID;
  if (thread && (!/^[1-9]\d*$/.test(thread) || !Number.isSafeInteger(Number(thread)))) throw new Error('CORPORATE_THREAD_INVALID');
  return { destination: { chatId: groups[0], ...(thread ? { threadId: Number(thread) } : {}) }, token };
}

export function createCorporateTelegram(token: string, fetcher: typeof fetch = fetch): CorporateTelegram {
  async function send(method: 'sendMessage' | 'sendDocument', body: BodyInit, json: boolean): Promise<number> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), method === 'sendDocument' ? 25_000 : 8_000);
    try {
      const response = await fetcher(`https://api.telegram.org/bot${token}/${method}`, { method: 'POST',
        ...(json ? { headers: { 'Content-Type': 'application/json' } } : {}), body, cache: 'no-store', signal: controller.signal });
      const result = await response.json() as { ok?: boolean; result?: { message_id?: number } };
      if (result.ok === false) throw new CorporateTelegramError(false);
      const id = result.result?.message_id;
      if (!response.ok || result.ok !== true || !Number.isSafeInteger(id) || id! <= 0) throw new CorporateTelegramError(true);
      return id!;
    } catch (error) {
      if (error instanceof CorporateTelegramError) throw error;
      // Do not expose URL-bearing fetch errors: the URL contains a bot token.
      throw new CorporateTelegramError(true);
    } finally { clearTimeout(timeout); }
  }
  return {
    sendMessage(destination, text) {
      return send('sendMessage', JSON.stringify({ chat_id: destination.chatId, text, parse_mode: 'HTML', disable_web_page_preview: true,
        ...(destination.threadId ? { message_thread_id: destination.threadId } : {}) }), true);
    },
    sendDocument(destination, bytes, file, caption, replyTo) {
      const body = new FormData(); body.set('chat_id', destination.chatId); body.set('caption', caption); body.set('parse_mode', 'HTML');
      body.set('disable_content_type_detection', 'true');
      body.set('reply_parameters', JSON.stringify({ message_id: replyTo, allow_sending_without_reply: false }));
      if (destination.threadId) body.set('message_thread_id', String(destination.threadId));
      body.set('document', new Blob([new Uint8Array(bytes).buffer], { type: file.type }), file.name);
      return send('sendDocument', body, false);
    },
  };
}
