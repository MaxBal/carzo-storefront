import assert from 'node:assert/strict';
import { it } from 'node:test';
import { readClientIp } from '../lib/network/client-ip';
import { GET } from '../app/api/network/ip-version/route';
import { readMetaContext } from '../lib/meta/context';
import { buildMetaPurchaseDrafts } from '../lib/meta/purchase';
import { metaEnv, metaContext, metaOrder, metaDestinations } from './fixtures/meta';

it('keeps the original native address from Vercel XFF rather than selecting a proxy with IPv6', () => {
  for (const [value, expected] of [
    ['192.0.2.1', '192.0.2.1'],
    ['2001:db8::1234', '2001:db8::1234'],
    [' 2001:db8::1234, 192.0.2.50', '2001:db8::1234'],
    ['192.0.2.1, 2001:db8::50', '192.0.2.1'],
    ['invalid, 2001:db8::50', undefined],
    ['999.1.1.1', undefined], ['192.0.2.1:443', undefined],
    ['[2001:db8::1]:443', undefined], ['', undefined],
  ] as const) assert.equal(readClientIp(new Headers({ 'x-forwarded-for': value })), expected);
  assert.equal(readClientIp(new Headers({ 'cf-connecting-ip': '2001:db8::1', 'x-real-ip': '2001:db8::2' })), undefined);
});

it('accepts Cloudflare original IPv4/IPv6 only behind a Vercel-attested Cloudflare peer', () => {
  for (const peer of ['173.245.48.1', '162.158.0.1', '2400:cb00::1']) {
    for (const original of ['2001:db8::1234', '192.0.2.1']) {
      const headers = new Headers({ 'x-forwarded-for': peer, 'x-vercel-forwarded-for': peer, 'cf-connecting-ip': original });
      assert.equal(readClientIp(headers, true), original);
      assert.equal(readClientIp(headers, false), peer, 'Other platforms cannot authenticate a Vercel header');
    }
  }
  for (const peer of ['192.0.2.50', '173.245.47.255', '173.245.64.0']) {
    const headers = new Headers({ 'x-forwarded-for': peer, 'x-vercel-forwarded-for': peer, 'cf-connecting-ip': '2001:db8::1234' });
    assert.equal(readClientIp(headers, true), peer, 'Untrusted source cannot supply the original-IP header');
  }
  for (const original of ['', 'invalid', '2001:db8::1, 192.0.2.50', 'fe80::1%eth0', '240.0.0.1']) {
    const headers = new Headers({ 'x-forwarded-for': '173.245.48.1', 'x-vercel-forwarded-for': '173.245.48.1', 'cf-connecting-ip': original });
    assert.equal(readClientIp(headers, true), undefined, 'Do not send the proxy or a synthetic IP');
  }
  assert.equal(readClientIp(new Headers({ 'x-forwarded-for': '173.245.48.1', 'cf-connecting-ip': '2001:db8::1' }), true), undefined);
});

it('reports only the address family, without an address, analytics, storage or cacheable responses', async () => {
  for (const [ip, ipVersion] of [['192.0.2.1', 4], ['2001:db8::1234', 6], ['invalid', null], ['', null]] as const) {
    const response = GET(new Request('https://carzo.test/api/network/ip-version', { headers: { 'x-forwarded-for': ip } }));
    assert.deepEqual(await response.json(), { ipVersion });
    assert.match(response.headers.get('cache-control')!, /no-store/);
    assert.equal(response.headers.get('cdn-cache-control'), 'no-store');
    assert.equal(response.headers.get('vercel-cdn-cache-control'), 'no-store');
    assert.equal(response.headers.get('x-robots-tag'), 'noindex, nofollow');
  }
});

it('uses the same original IPv6 in diagnostic and consented Purchase preparation', async () => {
  const env = { ...metaEnv(), VERCEL: '1' }, previous = Object.fromEntries(Object.keys(env).map(key => [key, process.env[key]]));
  Object.assign(process.env, env);
  try {
    const headers = new Headers({ origin: 'https://carzo.test', referer: metaContext.sourceUrl,
      'user-agent': metaContext.userAgent, 'x-forwarded-for': '173.245.48.1',
      'x-vercel-forwarded-for': '173.245.48.1', 'cf-connecting-ip': '2001:db8::1234',
      cookie: `carzo_marketing_v1=granted; carzo_marketing_id=${metaContext.consentId}` });
    const response = GET(new Request('https://carzo.test/api/network/ip-version', { headers }));
    assert.deepEqual(await response.json(), { ipVersion: 6 });
    const context = readMetaContext(headers)!;
    const events = buildMetaPurchaseDrafts(metaOrder(), context, metaDestinations);
    assert(events.every(event => event.user_data.client_ip_address === '2001:db8::1234'));
    headers.set('dnt', '1'); assert.equal(readMetaContext(headers), null);
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  }
});
