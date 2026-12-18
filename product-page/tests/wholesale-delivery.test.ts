import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { WholesaleService } from '../lib/wholesale/service';
import { CorporateTelegramError } from '../lib/corporate/notifications';
import { MemoryWholesaleRepository } from './helpers/wholesale-memory';
import { partnerInput } from './helpers/wholesale-input';

const now = new Date('2026-12-18T12:00:00Z');
function setup() {
  const repository = new MemoryWholesaleRepository(), messages: unknown[][] = [];
  const telegram = { async sendMessage(...args: unknown[]) { messages.push(args); return 501; } };
  const service = new WholesaleService({ repository, telegram, destination: { chatId: '-5209208543' }, hashingSecret: 'test-only-secret', now: () => now });
  const body = { credential: { id: randomUUID(), secret: 'a'.repeat(64) }, input: partnerInput, website: '', startedAt: now.getTime() - 3000 };
  return { repository, messages, telegram, service, body };
}
describe('wholesale delivery with mock Telegram only', () => {
  it('delivers once to the existing group across concurrent clicks, retries and duplicate requests', async () => {
    const t = setup(); await Promise.all([t.service.submit(t.body, '127.0.0.1'), t.service.submit(t.body, '127.0.0.1')]);
    assert((await t.service.submit(t.body, '127.0.0.1')).ok); assert.equal(t.messages.length, 1);
    assert.deepEqual(t.messages[0][0], { chatId: '-5209208543' });
    assert((await t.service.submit({ ...t.body, credential: { ...t.body.credential, id: randomUUID() } }, '127.0.0.1')).ok);
    assert.equal(t.repository.rows.size, 1); assert.equal(t.messages.length, 1);
  });
  it('saves known rejections for retry but never replays an ambiguous post or lost acknowledgement', async () => {
    for (const kind of ['rejected', 'ambiguous', 'ack'] as const) {
      const t = setup(); let calls = 0;
      t.telegram.sendMessage = async () => { calls++; if (kind !== 'ack') throw new CorporateTelegramError(kind === 'ambiguous'); return 501; };
      t.repository.failAck = kind === 'ack';
      const failed = await t.service.submit(t.body, '127.0.0.1'); assert(!failed.ok && failed.saved);
      const status = t.repository.rows.get(t.body.credential.id)!.status;
      assert.equal(status, kind === 'rejected' ? 'message_failed' : 'uncertain');
      t.telegram.sendMessage = async () => { calls++; return 502; };
      await t.service.submit(t.body, '127.0.0.1'); assert.equal(calls, kind === 'rejected' ? 2 : 1);
    }
  });
  it('validates before reservation and blocks honeypot, rapid submits and credential conflicts', async () => {
    const t = setup();
    for (const body of [{ ...t.body, website: 'bot' }, { ...t.body, startedAt: now.getTime() },
      { ...t.body, input: { ...partnerInput, company: '' } }]) assert(!(await t.service.submit(body, '127.0.0.1')).ok);
    assert.equal(t.repository.rows.size, 0); assert.equal(t.messages.length, 0);
    await t.service.submit(t.body, '127.0.0.1');
    assert(!(await t.service.submit({ ...t.body, credential: { ...t.body.credential, secret: 'b'.repeat(64) } }, '127.0.0.1')).ok);
    assert.equal(t.messages.length, 1);
  });
  it('omits stale inactive fields from durable storage and the notification', async () => {
    const t = setup();
    await t.service.submit({ ...t.body, input: { ...partnerInput, countries: 'SHOULD_NOT_SEND', offlineLocation: 'SHOULD_NOT_SEND', undecided: true, monthlySales: '999' } }, '127.0.0.1');
    assert(!JSON.stringify(t.repository.rows.get(t.body.credential.id)!.input).includes('SHOULD_NOT_SEND'));
    assert(!String(t.messages[0][1]).includes('SHOULD_NOT_SEND')); assert(!String(t.messages[0][1]).includes('999'));
  });
});
