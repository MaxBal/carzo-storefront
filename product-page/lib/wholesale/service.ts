import 'server-only';
import { createHmac } from 'node:crypto';
import { z } from 'zod';
import { credentialSchema } from '@/lib/corporate/validation';
import { capabilityHash } from '@/lib/corporate/service';
import { CorporateTelegramError, type CorporateDestination, type CorporateTelegram } from '@/lib/corporate/notifications';
import { wholesaleSchema } from './validation';
import { formatWholesaleNotification } from './notifications';
import type { WholesaleRepository, WholesaleRow } from './repository';
import type { WholesaleFieldErrors, WholesaleResponse } from './types';

export const WHOLESALE_UNAVAILABLE = 'Наразі не вдалося надіслати заявку. Ваші дані збережені у формі. Спробуйте ще раз.';
const WAITING = 'Вашу заявку збережено. Надсилання ще триває — повторіть перевірку трохи пізніше.';
const UNCERTAIN = 'Заявку збережено, але підтвердження доставки ще немає. Ми перевіримо надсилання; повторна заявка не потрібна.';
export interface WholesaleServiceDeps {
  repository: WholesaleRepository; telegram: Pick<CorporateTelegram, 'sendMessage'>;
  destination: CorporateDestination; hashingSecret: string; now?: () => Date;
}
export class WholesaleService {
  private now: () => Date;
  constructor(private readonly deps: WholesaleServiceDeps) { this.now = deps.now ?? (() => new Date()); }

  async submit(raw: unknown, ip: string): Promise<WholesaleResponse> {
    const envelope = z.object({ credential: credentialSchema, input: z.unknown(), website: z.string().max(200), startedAt: z.number().finite() }).strict().safeParse(raw);
    if (!envelope.success) return { ok: false, message: 'Перевірте дані заявки.' };
    const value = envelope.data, elapsed = this.now().getTime() - value.startedAt;
    if (value.website || elapsed < 1200 || elapsed > 86_400_000) return { ok: false, message: 'Не вдалося надіслати заявку. Спробуйте трохи пізніше.' };
    const parsed = wholesaleSchema.safeParse(value.input);
    if (!parsed.success) {
      const fieldErrors: WholesaleFieldErrors = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0] as keyof WholesaleFieldErrors;
        if (key && !fieldErrors[key]) fieldErrors[key] = /^[А-ЯІЇЄҐа-яіїєґ]/u.test(issue.message) ? issue.message : 'Перевірте значення поля.';
      }
      return { ok: false, message: 'Перевірте, чи правильно заповнені поля.', fieldErrors };
    }
    const hmac = (text: string) => createHmac('sha256', this.deps.hashingSecret).update(text).digest('hex');
    const hash = capabilityHash(value.credential);
    const reserved = await this.deps.repository.reserve({ id: value.credential.id, capability_hash: hash,
      fingerprint: hmac(JSON.stringify(parsed.data)), input: parsed.data, destination: this.deps.destination },
    hmac(`${this.now().toISOString().slice(0, 10)}:${ip}`));
    if (reserved.kind === 'rate_limited') return { ok: false, message: 'Забагато спроб. Спробуйте надіслати заявку пізніше.' };
    if (reserved.kind === 'conflict') return { ok: false, saved: true, retryable: false, message: 'Ця заявка вже опрацьовується. Не створюйте її повторно.' };
    if (reserved.kind === 'duplicate') return reserved.delivered ? { ok: true, stage: 'delivered' } : { ok: false, saved: true, message: WAITING };
    if (reserved.row.status === 'delivered') return { ok: true, stage: 'delivered' };
    if (reserved.row.status === 'uncertain') return { ok: false, saved: true, message: UNCERTAIN };
    const claimed = await this.deps.repository.claim(reserved.row.id);
    if (!claimed) {
      const current = await this.deps.repository.find(value.credential.id, hash);
      if (current?.status === 'delivered') return { ok: true, stage: 'delivered' };
      return { ok: false, saved: true, message: current?.status === 'uncertain' ? UNCERTAIN : WAITING };
    }
    return this.deliver(claimed);
  }

  async deliver(row: WholesaleRow): Promise<WholesaleResponse> {
    let current = row, posting = false;
    try {
      current = await this.deps.repository.save(current, 'sending_message');
      posting = true;
      const id = await this.deps.telegram.sendMessage(current.destination, formatWholesaleNotification(current.input));
      // A lost acknowledgement must never trigger a blind second Telegram post.
      await this.deps.repository.save(current, 'delivered', id);
      return { ok: true, stage: 'delivered' };
    } catch (error) {
      const ambiguous = posting && (!(error instanceof CorporateTelegramError) || error.ambiguous);
      try { current = await this.deps.repository.save(current, ambiguous ? 'uncertain' : 'message_failed', undefined,
        ambiguous ? 'delivery_unconfirmed' : 'delivery_failed'); }
      catch { return { ok: false, saved: true, message: UNCERTAIN }; }
      return { ok: false, saved: true, message: current.status === 'uncertain' ? UNCERTAIN : WAITING };
    }
  }
  async deliverNext(): Promise<boolean> {
    const row = await this.deps.repository.claim();
    if (!row) return false;
    await this.deliver(row); return true;
  }
}
