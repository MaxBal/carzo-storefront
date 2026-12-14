import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { CorporateService } from '../lib/corporate/service';
import { CorporateTelegramError, formatCorporateNotification, createCorporateTelegram } from '../lib/corporate/notifications';
import type { CorporateTelegram } from '../lib/corporate/notifications';
import { MemoryCorporateRepository, MemoryCorporateStorage } from './helpers/corporate-memory';
import { corporateSchema } from '../lib/corporate/validation';
import { validateCorporateLogo } from '../lib/corporate/logo';
import sharp from 'sharp';

const now = new Date('2026-12-15T12:00:00Z');
const input = { customerName: 'Олександр', customerPhone: '671234567', company: '', contactMethod: 'whatsapp', quantity: '', sizes: [], designs: ['undecided'], desiredDate: '', comment: '' };
function setup() {
  const repository = new MemoryCorporateRepository(), storage = new MemoryCorporateStorage();
  const messages: unknown[][] = [], documents: unknown[][] = [];
  const telegram: CorporateTelegram = { async sendMessage(...args) { messages.push(args); return 101; }, async sendDocument(...args) { documents.push(args); return 102; } };
  const service = new CorporateService({ repository, storage, telegram, destination: { chatId: '-5209208543' }, hashingSecret: 'test-only-secret', now: () => now });
  const credential = { id: randomUUID(), secret: 'a'.repeat(64) };
  const body = { credential, input, logo: null as null | { name: string; size: number; type: string; sha256: string }, website: '', startedAt: now.getTime() - 3000 };
  return { repository, storage, telegram, messages, documents, service, credential, body };
}
function descriptor(bytes: Uint8Array, name = 'logo.svg', type = 'image/svg+xml') { return { name, size: bytes.length, type, sha256: createHash('sha256').update(bytes).digest('hex') }; }
const svg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><path d="M0 0h10v10z"/></svg>');

describe('corporate delivery with mock Telegram only', () => {
  it('sends minimal input to the case group once and handles duplicate retries', async () => {
    const t = setup(); assert((await t.service.prepare(t.body, '127.0.0.1')).ok);
    assert.deepEqual(await t.service.submit({ credential: t.credential }), { ok: true, stage: 'delivered' });
    await t.service.submit({ credential: t.credential });
    assert.equal(t.messages.length, 1); assert.equal(t.documents.length, 0);
    assert.deepEqual(t.messages[0][0], { chatId: '-5209208543' });
    const text = String(t.messages[0][1]); assert.match(text, /Не вказано/); assert.match(text, /Логотип не додано/); assert.match(text, /Без коментаря/);
    const duplicate = await t.service.prepare({ ...t.body, credential: { ...t.credential, id: randomUUID() } }, '127.0.0.1');
    assert.deepEqual(duplicate, { ok: true, stage: 'delivered' }); assert.equal(t.repository.rows.size, 1);
  });
  it('links the original logo as a document reply, without compression', async () => {
    const t = setup(); t.body.logo = descriptor(svg);
    const prepared = await t.service.prepare(t.body, '127.0.0.1'); assert(prepared.ok && prepared.stage === 'upload');
    const row = t.repository.rows.get(t.credential.id)!; t.storage.files.set(row.logo!.path, svg);
    assert((await t.service.submit({ credential: t.credential })).ok);
    assert.equal(t.messages.length, 1); assert.equal(t.documents.length, 1);
    assert.deepEqual(t.documents[0][1], svg); assert.equal(t.documents[0][4], 101);
    assert.match(String(t.documents[0][3]), new RegExp(t.credential.id));
  });
  it('retries only the document after a confirmed document rejection', async () => {
    const t = setup(); t.body.logo = descriptor(svg); await t.service.prepare(t.body, '127.0.0.1');
    t.storage.files.set(t.repository.rows.get(t.credential.id)!.logo!.path, svg);
    t.telegram.sendDocument = async () => { throw new CorporateTelegramError(false); };
    const failed = await t.service.submit({ credential: t.credential }); assert(!failed.ok && failed.saved);
    assert.equal(t.repository.rows.get(t.credential.id)!.status, 'document_failed');
    t.telegram.sendDocument = async (...args) => { t.documents.push(args); return 102; };
    assert((await t.service.submit({ credential: t.credential })).ok);
    assert.equal(t.messages.length, 1); assert.equal(t.documents.length, 1);
  });
  it('retains a confirmed rejection for retry but quarantines ambiguous sends', async () => {
    const t = setup(); await t.service.prepare(t.body, '127.0.0.1');
    t.telegram.sendMessage = async () => { throw new CorporateTelegramError(false); };
    const rejected = await t.service.submit({ credential: t.credential }); assert(!rejected.ok && rejected.saved);
    assert.equal(t.repository.rows.get(t.credential.id)!.status, 'message_failed');
    t.telegram.sendMessage = async () => { t.messages.push([]); throw new CorporateTelegramError(true); };
    const uncertain = await t.service.submit({ credential: t.credential }); assert(!uncertain.ok && uncertain.retryable === false);
    await t.service.submit({ credential: t.credential }); assert.equal(t.messages.length, 1);
    assert.equal(t.repository.rows.get(t.credential.id)!.status, 'uncertain');
  });
  it('never duplicates a message when persisting its Telegram receipt fails', async () => {
    const t = setup(); await t.service.prepare(t.body, '127.0.0.1'); t.repository.failMessageAck = true;
    const result = await t.service.submit({ credential: t.credential }); assert(!result.ok && result.retryable === false);
    await t.service.submit({ credential: t.credential }); assert.equal(t.messages.length, 1);
  });
  it('handles concurrent submit clicks with one lease', async () => {
    const t = setup(); await t.service.prepare(t.body, '127.0.0.1');
    await Promise.all([t.service.submit({ credential: t.credential }), t.service.submit({ credential: t.credential })]);
    assert.equal(t.messages.length, 1);
  });
  it('resumes an already uploaded original when signing another upload fails', async () => {
    const t = setup(); t.body.logo = descriptor(svg); await t.service.prepare(t.body, '127.0.0.1');
    t.storage.files.set(t.repository.rows.get(t.credential.id)!.logo!.path, svg);
    t.storage.signUpload = async () => { throw new Error('OBJECT_ALREADY_EXISTS'); };
    assert.deepEqual(await t.service.prepare(t.body, '127.0.0.1'), { ok: true, stage: 'complete' });
    assert((await t.service.submit({ credential: t.credential })).ok); assert.equal(t.messages.length, 1);
  });
  it('rejects expired drafts and dates that became past before submission', async () => {
    for (const expired of [false, true]) {
      const t = setup(); await t.service.prepare(t.body, '127.0.0.1');
      const row = t.repository.rows.get(t.credential.id)!;
      if (expired) row.received_at = '2026-12-13T12:00:00Z'; else row.input.desiredDate = '2026-12-14';
      const result = await t.service.submit({ credential: t.credential });
      assert(!result.ok); assert.equal(t.messages.length, 0); assert.equal(row.status, 'rejected');
    }
  });
  it('fails before accepting input when durable storage is unavailable', async () => {
    const t = setup(); t.repository.reserve = async () => { throw new Error('DATABASE_DOWN'); };
    await assert.rejects(t.service.prepare(t.body, '127.0.0.1'));
    assert.equal(t.messages.length, 0); assert.equal(t.repository.rows.size, 0);
  });
  it('rejects invalid files before any Telegram message', async () => {
    const t = setup(); const bytes = new TextEncoder().encode('<html>not a logo</html>'); t.body.logo = descriptor(bytes);
    await t.service.prepare(t.body, '127.0.0.1'); t.storage.files.set(t.repository.rows.get(t.credential.id)!.logo!.path, bytes);
    const result = await t.service.submit({ credential: t.credential }); assert(!result.ok && result.fieldErrors?.logo);
    assert.equal(t.messages.length, 0); assert.equal(t.repository.rows.get(t.credential.id)!.status, 'rejected');
  });
  it('validates PNG, JPEG, SVG and PDF content and rejects active or spoofed SVG', async () => {
    const png = await sharp({ create: { width: 2, height: 2, channels: 3, background: 'white' } }).png().toBuffer();
    const jpg = await sharp(png).jpeg().toBuffer();
    const pdf = new TextEncoder().encode('%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n');
    for (const [bytes, name, type] of [[png, 'logo.png', 'image/png'], [jpg, 'logo.jpg', 'image/jpeg'], [svg, 'logo.svg', 'image/svg+xml'], [pdf, 'logo.pdf', 'application/pdf']] as const) assert.equal(await validateCorporateLogo(bytes, descriptor(bytes, name, type)), type);
    for (const text of ['<svg><script>alert(1)</script></svg>', '<!DOCTYPE svg [<!ENTITY x "x">]><svg/>', '<svg><path></svg>', '<svg onload="x"/>', '<svg><image href="https://example.com/x"/></svg>']) {
      const bytes = new TextEncoder().encode(text); await assert.rejects(validateCorporateLogo(bytes, descriptor(bytes)));
    }
    await assert.rejects(validateCorporateLogo(svg, { ...descriptor(svg), sha256: 'b'.repeat(64) }));
  });
  it('escapes user HTML and formats full selections and desired dates', () => {
    const data = corporateSchema(now).parse({ ...input, company: '<Company & Co>', customerName: '<b>Name</b>', quantity: '50', sizes: ['s','m','l','xl'], designs: ['2-0','3-0'], desiredDate: '2027-01-25', comment: '<script>comment</script>' });
    const text = formatCorporateNotification({ id: 'sample-id', receivedAt: now.toISOString(), input: { ...data, customerPhone: data.customerPhone! }, hasLogo: true });
    assert.match(text, /&lt;Company &amp; Co&gt;/); assert(!text.includes('<script>')); assert.match(text, /Усі розміри \(S, M, L, XL\)/); assert.match(text, /25.01.2027/);
  });
  it('uses sendDocument reply_parameters and suppresses token-bearing fetch failures', async () => {
    const calls: Array<{ url: string; body: BodyInit | null | undefined }> = [];
    const telegram = createCorporateTelegram('test-token', async (url, init) => { calls.push({ url: String(url), body: init?.body }); return Response.json({ ok: true, result: { message_id: 42 } }); });
    await telegram.sendDocument({ chatId: '-123', threadId: 7 }, svg, { name: 'logo.svg', type: 'image/svg+xml' }, 'caption', 10);
    const body = calls[0].body as FormData; assert.equal(body.get('reply_parameters'), '{"message_id":10,"allow_sending_without_reply":false}'); assert.equal(body.get('message_thread_id'), '7');
    const failing = createCorporateTelegram('test-token', async () => { throw new Error('https://api.telegram.org/bottest-token/sendMessage'); });
    await assert.rejects(failing.sendMessage({ chatId: '-123' }, 'x'), error => error instanceof CorporateTelegramError && !error.message.includes('test-token'));
  });
});
