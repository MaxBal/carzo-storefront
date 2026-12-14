import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { NotificationSettings } from '../lib/data/notifications';
import { selectCorporateDestination } from '../lib/corporate/notifications';
import { createCorporateStorage } from '../lib/corporate/supabase';
import { MAX_LOGO_BYTES } from '../lib/corporate/types';
import { corporateSameOrigin, handleCorporateRequest } from '../lib/corporate/http';
import { corporateWorkerAuthorized } from '../lib/corporate/worker';

describe('corporate isolation and external boundaries', () => {
  it('uses case order routing and requires separate test recipients outside production', () => {
    const settings: NotificationSettings = { channel: 'telegram', directusUserIds: [], telegramChatIds: ['-5209208543'], subjectTemplate: '', messageTemplate: '' };
    const credentials = { token: '', chatIds: ['-5209208543'] };
    const production: NodeJS.ProcessEnv = { NODE_ENV: 'test', VERCEL_ENV: 'production', TELEGRAM_BOT_TOKEN: 'case-token', TELEGRAM_CARMAT_BOT_TOKEN: 'different-token', TELEGRAM_CASE_MESSAGE_THREAD_ID: '7' };
    assert.deepEqual(selectCorporateDestination(settings, credentials, production, 'supabase'), { destination: { chatId: '-5209208543', threadId: 7 }, token: 'case-token' });
    assert.throws(() => selectCorporateDestination(settings, credentials, { ...production, VERCEL_ENV: 'preview' }, 'supabase'));
    assert.throws(() => selectCorporateDestination(settings, credentials, { ...production, VERCEL_ENV: 'preview', TELEGRAM_TEST_CHAT_IDS: '-5209208543' }, 'supabase'));
    assert.deepEqual(selectCorporateDestination(settings, credentials, { ...production, VERCEL_ENV: 'preview', TELEGRAM_TEST_CHAT_IDS: '-999' }, 'supabase').destination, { chatId: '-999', threadId: 7 });
    assert.throws(() => selectCorporateDestination(settings, credentials, { ...production, TELEGRAM_BOT_TOKEN: '' }, 'supabase'));
    assert.throws(() => selectCorporateDestination({ ...settings, telegramChatIds: ['-1','-2'] }, credentials, production, 'supabase'));
    assert.throws(() => selectCorporateDestination(settings, credentials, { ...production, TELEGRAM_CASE_MESSAGE_THREAD_ID: '-1' }, 'supabase'));
  });
  it('refuses public or incorrectly limited buckets and oversized downloaded blobs', async () => {
    for (const config of [{ public: true, file_size_limit: MAX_LOGO_BYTES }, { public: false, file_size_limit: 1 }, { public: false, file_size_limit: MAX_LOGO_BYTES }]) {
      const client = { storage: { from: () => ({ download: async () => ({ data: new Blob([new Uint8Array(MAX_LOGO_BYTES + 1)]), error: null }) }), getBucket: async () => ({ data: config, error: null }) } } as unknown as SupabaseClient;
      const storage = createCorporateStorage(client);
      if (config.public || config.file_size_limit !== MAX_LOGO_BYTES) await assert.rejects(storage.assertPrivate()); else await storage.assertPrivate();
      await assert.rejects(storage.download('test/logo.png'));
    }
  });
  it('fails closed when disabled, rejects cross-origin and oversized requests', async () => {
    const previous = process.env.CORPORATE_REQUESTS_ENABLED;
    process.env.CORPORATE_REQUESTS_ENABLED = 'false';
    try {
      const request = (body = '{}', origin = 'https://carzo.test') => new Request('https://carzo.test/api/corporate/prepare', { method: 'POST', headers: { origin, 'content-type': 'application/json', 'x-forwarded-for': '127.0.0.22' }, body });
      assert.equal((await handleCorporateRequest(request('{}','https://other.test'), 'prepare')).status, 403);
      assert.equal((await handleCorporateRequest(request('x'.repeat(16_385)), 'prepare')).status, 400);
      const result = await handleCorporateRequest(request(), 'prepare');
      assert.equal(result.status, 503); assert.equal(result.headers.get('cache-control'), 'no-store');
      assert.deepEqual(await result.json(), { ok: false, message: 'Наразі не вдалося надіслати заявку. Спробуйте пізніше.' });
    } finally { if (previous === undefined) delete process.env.CORPORATE_REQUESTS_ENABLED; else process.env.CORPORATE_REQUESTS_ENABLED = previous; }
  });
  it('checks the browser-facing Host even when Next uses an internal request URL', () => {
    const request = (origin: string, host = 'carzo.com.ua') => new Request('http://localhost:3000/api/corporate/prepare', { headers: { host, origin } });
    assert(corporateSameOrigin(request('https://carzo.com.ua')));
    assert(corporateSameOrigin(request('http://127.0.0.1:3399', '127.0.0.1:3399')));
    for (const origin of ['https://other.test', 'null', 'https://carzo.com.ua/path', 'file:///carzo.com.ua']) assert(!corporateSameOrigin(request(origin)));
  });
  it('requires a strong worker secret, exact bearer token and no public query key', () => {
    const previous = process.env.CORPORATE_DELIVERY_SECRET;
    try {
      process.env.CORPORATE_DELIVERY_SECRET = 'x'.repeat(40);
      assert(corporateWorkerAuthorized(new Request('https://carzo.test/api/corporate/deliver', { headers: { authorization: `Bearer ${'x'.repeat(40)}` } })));
      assert(!corporateWorkerAuthorized(new Request(`https://carzo.test/api/corporate/deliver?secret=${'x'.repeat(40)}`)));
      assert(!corporateWorkerAuthorized(new Request('https://carzo.test/api/corporate/deliver', { headers: { authorization: `Bearer ${'y'.repeat(40)}` } })));
      process.env.CORPORATE_DELIVERY_SECRET = 'short';
      assert(!corporateWorkerAuthorized(new Request('https://carzo.test', { headers: { authorization: 'Bearer short' } })));
    } finally { if (previous === undefined) delete process.env.CORPORATE_DELIVERY_SECRET; else process.env.CORPORATE_DELIVERY_SECRET = previous; }
  });
});
