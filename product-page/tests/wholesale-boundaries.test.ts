import { it } from 'node:test';
import assert from 'node:assert/strict';
import { handleWholesaleRequest } from '../lib/wholesale/http';
import { POST as deliver } from '../app/api/wholesale/deliver/route';
import { POST as cleanup } from '../app/api/wholesale/cleanup/route';

it('wholesale rejects cross-origin/oversized input and fails closed without touching delivery when disabled', async () => {
  const previous = process.env.CORPORATE_REQUESTS_ENABLED; process.env.CORPORATE_REQUESTS_ENABLED = 'false';
  try {
    const request = (body = '{}', origin = 'https://carzo.test') => new Request('https://carzo.test/api/wholesale/submit',
      { method: 'POST', headers: { origin, 'content-type': 'application/json', 'x-forwarded-for': '127.0.0.55' }, body });
    assert.equal((await handleWholesaleRequest(request('{}', 'https://other.test'))).status, 403);
    assert.equal((await handleWholesaleRequest(request('x'.repeat(16_385)))).status, 400);
    const result = await handleWholesaleRequest(request()); assert.equal(result.status, 503);
    assert.equal(result.headers.get('cache-control'), 'no-store');
    assert.equal((await deliver(request())).status, 401); assert.equal((await cleanup(request())).status, 401);
  } finally { if (previous === undefined) delete process.env.CORPORATE_REQUESTS_ENABLED; else process.env.CORPORATE_REQUESTS_ENABLED = previous; }
});
