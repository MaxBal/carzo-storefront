import 'server-only';
import { createHash, createHmac, randomUUID } from 'node:crypto';
import { z } from 'zod';
import { corporateSchema, credentialSchema, logoDescriptorSchema } from './validation';
import { CORPORATE_DESIGNS, CORPORATE_SIZES, type CorporateResponse, type RequestCredential } from './types';
import { InvalidCorporateLogo, validateCorporateLogo } from './logo';
import { CorporateTelegramError, corporateDocumentCaption, formatCorporateNotification, type CorporateDestination, type CorporateTelegram } from './notifications';
import type { CorporateRepository, CorporateRow, CorporateStorage } from './repository';

export const CORPORATE_UNAVAILABLE = 'Наразі не вдалося надіслати заявку. Спробуйте пізніше.';
const SENDING_ERROR = 'Дані заявки збережено. Не вдалося завершити надсилання. Спробуйте ще раз трохи пізніше.';
const UNCERTAIN = 'Дані заявки збережено, але підтвердження доставки ще немає. Ми перевіримо надсилання; повторна заявка не потрібна.';
export function capabilityHash(credential: RequestCredential): string {
  return createHash('sha256').update(`${credential.id}:${credential.secret}`).digest('hex');
}
export interface CorporateServiceDeps {
  repository: CorporateRepository;
  storage: CorporateStorage;
  telegram: CorporateTelegram;
  destination: CorporateDestination;
  hashingSecret: string;
  now?: () => Date;
}

export class CorporateService {
  private now: () => Date;
  constructor(private readonly deps: CorporateServiceDeps) { this.now = deps.now ?? (() => new Date()); }

  async prepare(raw: unknown, ip: string): Promise<CorporateResponse> {
    const envelope = z.object({ credential: credentialSchema, input: z.unknown(), logo: logoDescriptorSchema.nullable(),
      website: z.string().max(200), startedAt: z.number().finite() }).strict().safeParse(raw);
    if (!envelope.success) return { ok: false, message: 'Перевірте поля заявки та файл логотипа.' };
    const value = envelope.data;
    const elapsed = this.now().getTime() - value.startedAt;
    if (value.website || elapsed < 1200 || elapsed > 86_400_000) return { ok: false, message: 'Не вдалося надіслати заявку. Спробуйте трохи пізніше.' };
    const parsed = corporateSchema(this.now()).safeParse(value.input);
    if (!parsed.success) {
      const fieldErrors: NonNullable<Extract<CorporateResponse, { ok: false }>['fieldErrors']> = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0] as keyof typeof fieldErrors;
        if (key) fieldErrors[key] = /^[А-ЯІЇЄҐа-яіїєґ]/u.test(issue.message) ? issue.message : 'Перевірте значення поля.';
      }
      return { ok: false, message: 'Перевірте, чи правильно заповнені поля.', fieldErrors };
    }
    const input = { ...parsed.data, customerPhone: parsed.data.customerPhone!,
      sizes: CORPORATE_SIZES.map(item => item.value).filter(size => parsed.data.sizes.includes(size)),
      designs: CORPORATE_DESIGNS.map(item => item.value).filter(design => parsed.data.designs.includes(design)) };
    await this.deps.storage.assertPrivate();
    const fingerprint = createHmac('sha256', this.deps.hashingSecret).update(JSON.stringify({ input, logo: value.logo && { sha256: value.logo.sha256, size: value.logo.size } })).digest('hex');
    const ipHash = createHmac('sha256', this.deps.hashingSecret).update(`${this.now().toISOString().slice(0, 10)}:${ip}`).digest('hex');
    const reservation = await this.deps.repository.reserve({ id: value.credential.id, capability_hash: capabilityHash(value.credential), fingerprint,
      input, destination: this.deps.destination, logo: value.logo ? { ...value.logo, path: `${value.credential.id}/${randomUUID()}.${value.logo.name.split('.').pop()!.toLowerCase()}` } : null }, ipHash);
    if (reservation.kind === 'rate_limited') return { ok: false, message: 'Забагато спроб. Спробуйте надіслати заявку пізніше.' };
    if (reservation.kind === 'conflict') return { ok: false, saved: true, retryable: false, message: 'Ця заявка вже опрацьовується. Не створюйте її повторно.' };
    if (reservation.kind === 'duplicate') return reservation.delivered ? { ok: true, stage: 'delivered' }
      : { ok: false, saved: true, message: 'Таку заявку вже збережено, надсилання триває. Спробуйте перевірити її трохи пізніше.' };
    const row = reservation.row;
    if (row.status === 'draft' && this.now().getTime() - Date.parse(row.received_at) > 86_400_000) {
      await this.deps.repository.reject(row);
      return { ok: false, message: 'Термін дії чернетки минув. Оновіть дані та надішліть заявку ще раз.' };
    }
    if (row.status === 'delivered') return { ok: true, stage: 'delivered' };
    if (row.status !== 'draft' || !row.logo) return { ok: true, stage: 'complete' };
    try { return { ok: true, stage: 'upload', uploadUrl: await this.deps.storage.signUpload(row.logo.path) }; }
    catch (error) {
      // A retried prepare may encounter an already uploaded, non-overwritable object.
      // Resume only after verifying the original bytes against the saved descriptor.
      try { await validateCorporateLogo(await this.deps.storage.download(row.logo.path), row.logo); }
      catch { throw error; }
      return { ok: true, stage: 'complete' };
    }
  }

  async submit(raw: unknown): Promise<CorporateResponse> {
    const parsed = z.object({ credential: credentialSchema }).strict().safeParse(raw);
    if (!parsed.success) return { ok: false, message: 'Не вдалося перевірити заявку.' };
    let row = await this.deps.repository.find(parsed.data.credential.id, capabilityHash(parsed.data.credential));
    if (!row) return { ok: false, message: 'Не вдалося перевірити заявку. Спробуйте ще раз.' };
    if (row.status === 'delivered') return { ok: true, stage: 'delivered' };
    if (row.status === 'uncertain') return { ok: false, saved: true, retryable: false, message: UNCERTAIN };
    if (row.status === 'rejected') return { ok: false, message: 'Оновіть дані заявки та спробуйте ще раз.' };
    if (row.status === 'draft') {
      const currentValidation = corporateSchema(this.now()).safeParse(row.input);
      if (!currentValidation.success || this.now().getTime() - Date.parse(row.received_at) > 86_400_000) {
        await this.deps.repository.reject(row);
        if (row.logo) await this.deps.storage.remove(row.logo.path).catch(() => undefined);
        return { ok: false, message: 'Оновіть бажану дату та надішліть заявку ще раз.', fieldErrors: { desiredDate: 'Оберіть сьогоднішню або майбутню дату.' } };
      }
      try {
        const type = row.logo ? await validateCorporateLogo(await this.deps.storage.download(row.logo.path), row.logo) : undefined;
        row = await this.deps.repository.activate(row, type);
        if (row.status === 'rejected') return { ok: false, message: 'Термін дії чернетки минув. Надішліть заявку ще раз.' };
      } catch (error) {
        if (error instanceof InvalidCorporateLogo) {
          await this.deps.repository.reject(row);
          if (row.logo) await this.deps.storage.remove(row.logo.path).catch(() => undefined);
          return { ok: false, message: error.message, fieldErrors: { logo: error.message } };
        }
        return { ok: false, message: 'Не вдалося перевірити логотип. Спробуйте додати файл ще раз.' };
      }
    }
    const claimed = await this.deps.repository.claim(row.id);
    if (!claimed) {
      const current = await this.deps.repository.find(row.id, row.capability_hash);
      if (current?.status === 'delivered') return { ok: true, stage: 'delivered' };
      if (current?.status === 'uncertain') return { ok: false, saved: true, retryable: false, message: UNCERTAIN };
      return { ok: false, saved: true, message: 'Заявка вже надсилається. Спробуйте перевірити її трохи пізніше.' };
    }
    return this.deliver(claimed);
  }

  async deliver(row: CorporateRow): Promise<CorporateResponse> {
    let current = row;
    let posting = false;
    try {
      const notification = { id: current.id, receivedAt: current.received_at, input: current.input, hasLogo: Boolean(current.logo) };
      if (!current.message_id) {
        current = await this.deps.repository.save(current, { status: 'sending_message' });
        posting = true;
        const id = await this.deps.telegram.sendMessage(current.destination, formatCorporateNotification(notification));
        // A persistence failure here is ambiguous. Never retry sendMessage blindly.
        current = await this.deps.repository.save(current, { status: 'message_sent', message_id: id });
        posting = false;
      }
      if (current.logo && !current.document_message_id) {
        const bytes = await this.deps.storage.download(current.logo.path);
        const type = await validateCorporateLogo(bytes, current.logo);
        current = await this.deps.repository.save(current, { status: 'sending_document' });
        posting = true;
        const id = await this.deps.telegram.sendDocument(current.destination, bytes, { name: current.logo!.name, type }, corporateDocumentCaption(notification), current.message_id!);
        current = await this.deps.repository.save(current, { status: 'delivered', document_message_id: id });
        posting = false;
      } else current = await this.deps.repository.save(current, { status: 'delivered' });
      return { ok: true, stage: 'delivered' };
    } catch (error) {
      const ambiguous = posting && (!(error instanceof CorporateTelegramError) || error.ambiguous);
      const status = ambiguous ? 'uncertain' : current.message_id ? 'document_failed' : 'message_failed';
      try { current = await this.deps.repository.save(current, { status }, ambiguous ? 'delivery_unconfirmed' : 'delivery_failed'); }
      catch { return { ok: false, saved: true, retryable: false, message: UNCERTAIN }; }
      return { ok: false, saved: true, retryable: current.status !== 'uncertain', message: current.status === 'uncertain' ? UNCERTAIN : SENDING_ERROR };
    }
  }
  async deliverNext(): Promise<boolean> {
    const row = await this.deps.repository.claim();
    if (!row) return false;
    await this.deliver(row); return true;
  }
}
