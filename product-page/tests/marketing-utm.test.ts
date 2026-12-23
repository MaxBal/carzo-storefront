import assert from 'node:assert/strict';
import { it } from 'node:test';
import { encodeUtmCookie, normalizeUtm, readUtmCookie, UTM_COOKIE, UTM_MAX_AGE_SECONDS, utmFromSearch } from '../lib/marketing/utm';
import { readMarketingUtm } from '../lib/marketing/utm-context';
import { captureMetaClick, clearMarketingIdentifiers, configureMetaBrowser } from '../lib/meta/browser';
import { metaDestinations, metaEnv } from './fixtures/meta';

const campaign = { utm_source: 'fb', utm_medium: 'paid_social', utm_campaign: 'Зимова кампанія', utm_term: '120002', utm_content: '120003', utm_id: '120001', ad_id: '120003', placement: 'Instagram_Stories' };

it('captures the five native UTM labels and owner ad IDs/placement, retaining Unicode and rejecting malformed/macros/oversized values', () => {
  assert.deepEqual(utmFromSearch(`?${new URLSearchParams(campaign)}&fbclid=private&email=private&extra=ignored`), campaign);
  assert.equal(utmFromSearch('?fbclid=private'), null);
  assert.equal(utmFromSearch('?utm_source=one&utm_source=two'), null);
  assert.equal(normalizeUtm({ utm_source: '{{site_source_name}}', utm_campaign: '<script>', utm_term: '\u0001', utm_medium: 'x'.repeat(256) }), null);
  assert.equal(normalizeUtm({ utm_source: '\ud800', utm_medium: 'bad\u0085value' }), null);
  assert.deepEqual(normalizeUtm({ utm_source: ' fb ', ignored: 'private' }), { utm_source: 'fb' });
  assert.equal(encodeUtmCookie(Object.fromEntries(['utm_source','utm_medium','utm_campaign','utm_term','utm_content'].map(key => [key,'я'.repeat(255)]))), null, 'cookie budget is bounded');
});

it('validates the cookie version, age, size and encoding rather than trusting an arbitrary cookie', () => {
  const now = Date.now(), encoded = encodeUtmCookie(campaign, now)!;
  assert.deepEqual(readUtmCookie(`${UTM_COOKIE}=${encoded}`, now), campaign);
  assert.deepEqual(readUtmCookie(`${UTM_COOKIE}=${encoded}`, now - 1000), campaign, 'small client/server clock skew');
  assert.equal(readUtmCookie(`${UTM_COOKIE}=${encoded}`, now + UTM_MAX_AGE_SECONDS * 1000), null);
  assert.equal(readUtmCookie(`${UTM_COOKIE}=%invalid`), null);
  assert.equal(readUtmCookie(`${UTM_COOKIE}=${'x'.repeat(3501)}`), null);
  assert.equal(readUtmCookie(`${UTM_COOKIE}=${encodeURIComponent(JSON.stringify({v:2,capturedAt:now,utm:campaign}))}`), null);
});

it('browser retains the last tagged visit across internal navigation and clears attribution on opt-out', () => {
  const names = ['window','document','location','navigator'] as const;
  const saved = names.map(name => Object.getOwnPropertyDescriptor(globalThis,name));
  const jar = new Map<string,string>([['carzo_marketing_v1','enabled']]);
  const writes: string[] = [];
  const doc = { get cookie() { return Array.from(jar).map(([key,value]) => `${key}=${value}`).join('; '); },
    set cookie(value: string) { writes.push(value); const [name,raw] = value.split(';')[0].split('='); if (value.includes('Max-Age=0')) jar.delete(name); else jar.set(name,raw); } };
  const location = new URL(`https://carzo.test/?${new URLSearchParams(campaign)}&fbclid=SyntheticClick`);
  const navigator = { doNotTrack: '0', globalPrivacyControl: false };
  const globals = { document: doc, window: {}, location, navigator };
  names.forEach(name => Object.defineProperty(globalThis,name,{configurable:true,value:globals[name]}));
  try {
    configureMetaBrowser({ allowedHosts: ['carzo.test'], destinations: metaDestinations });
    captureMetaClick();
    assert.deepEqual(readUtmCookie(doc.cookie), campaign);
    assert.ok(writes.find(value => value.startsWith(UTM_COOKIE))?.includes('Max-Age=2592000; SameSite=Lax; Secure'));
    location.href = 'https://carzo.test/case/design/l/4-0'; captureMetaClick();
    assert.deepEqual(readUtmCookie(doc.cookie), campaign, 'untagged page does not erase the campaign');
    location.search = '?utm_source=ig&utm_campaign=second'; captureMetaClick();
    assert.deepEqual(readUtmCookie(doc.cookie), {utm_source:'ig',utm_campaign:'second'}, 'do not mix fields from two campaigns');
    jar.set('carzo_marketing_v1','denied'); location.search = '?utm_source=fb'; captureMetaClick();
    assert.deepEqual(readUtmCookie(doc.cookie), {utm_source:'ig',utm_campaign:'second'}, 'no new capture after denial');
    clearMarketingIdentifiers(); assert.equal(readUtmCookie(doc.cookie), null);
    jar.set('carzo_marketing_v1','enabled'); navigator.globalPrivacyControl=true; captureMetaClick();
    assert.equal(readUtmCookie(doc.cookie),null);
    navigator.globalPrivacyControl=false; navigator.doNotTrack='1'; captureMetaClick();
    assert.equal(readUtmCookie(doc.cookie),null);
  } finally {
    configureMetaBrowser(null);
    names.forEach((name,index) => { const descriptor=saved[index]; if (descriptor) Object.defineProperty(globalThis,name,descriptor); else Reflect.deleteProperty(globalThis,name); });
  }
});

it('server honors marketing preference, DNT/GPC and same-origin production hosts', () => {
  const env=metaEnv(), previous=Object.fromEntries(Object.keys(env).map(key => [key,process.env[key]]));
  Object.assign(process.env,env);
  try {
    const cookie=`carzo_marketing_v1=enabled; ${UTM_COOKIE}=${encodeUtmCookie(campaign)}`;
    const headers=new Headers({ origin:'https://carzo.test', referer:'https://carzo.test/case/design/l/4-0', cookie });
    assert.deepEqual(readMarketingUtm(headers),campaign);
    for (const [key,value] of [['dnt','1'],['sec-gpc','1'],['origin','https://other.test'],['referer','https://other.test/'],['cookie',cookie.replace('enabled','denied')],['cookie',cookie.replace('enabled','unknown')]]) {
      const blocked=new Headers(headers); blocked.set(key,value); assert.equal(readMarketingUtm(blocked),null,key);
    }
    delete process.env.VERCEL_ENV; assert.equal(readMarketingUtm(headers),null);
  } finally { for (const [key,value] of Object.entries(previous)) { if (value===undefined) delete process.env[key]; else process.env[key]=value; } }
});
