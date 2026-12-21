import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { it } from 'node:test';
import { allocateDiscount, buildMetaPurchaseDrafts } from '../lib/meta/purchase';
import { sendMetaEvent } from '../lib/meta/delivery';
import { metaContext, metaDestinations, metaOrder } from './fixtures/meta';

it('splits a mixed purchase and quantity discount between owners without sharing other items or free text', () => {
  const events = buildMetaPurchaseDrafts(metaOrder(), metaContext, metaDestinations);
  assert.deepEqual(events.map(item => item.custom_data.value), [2880, 1920]);
  assert.deepEqual(events[0].custom_data.content_ids, ['case:4-0:l']);
  assert.deepEqual(events[1].custom_data.content_ids, ['SYNTHETIC-PILLOW']);
  const payload = JSON.stringify(events);
  assert.equal(payload.includes('PRIVATE'), false);
  assert.equal(payload.includes('+380000000000'), false);
  assert.equal(events[0].user_data.ph?.[0], createHash('sha256').update('380000000000').digest('hex'));
  assert.notEqual(events[0].user_data.ph?.[0], createHash('sha256').update('380000000001').digest('hex'));
  assert.equal(events[0].user_data.fbc, metaContext.fbc);
  assert.equal(events[0].custom_data.currency, 'UAH');
});

it('allocates loyalty after quantity savings and keeps the exact saved total with deterministic rounding', () => {
  const order = metaOrder();
  order.loyalty.discountAmount = 240; order.total = 4560;
  assert.deepEqual(buildMetaPurchaseDrafts(order, metaContext, metaDestinations).map(item => item.custom_data.value), [2736, 1824]);
  assert.deepEqual(allocateDiscount(2, [1, 1, 1]), [1, 1, 0]);
  order.items[1].quantityDiscountEligible = false;
  assert.deepEqual(buildMetaPurchaseDrafts(order, metaContext, metaDestinations).map(item => item.custom_data.value), [2660, 1900]);
  order.total = 1;
  assert.throws(() => buildMetaPurchaseDrafts(order, metaContext, metaDestinations));
});

it('keeps a consented visitor external ID stable across purchases and scoped to its dataset', () => {
  const first = buildMetaPurchaseDrafts(metaOrder(), metaContext, metaDestinations);
  const repeat = buildMetaPurchaseDrafts({ ...metaOrder(), customerName: 'Another recipient', customerPhone: '+380000000002' }, metaContext, metaDestinations);
  const expected = createHash('sha256').update(`carzo:meta:external:v1:111111111111111:${metaContext.consentId}`).digest('hex');
  assert.deepEqual(first[0].user_data.external_id, [expected]);
  assert.deepEqual(repeat[0].user_data.external_id, first[0].user_data.external_id);
  assert.notDeepEqual(first[0].user_data.external_id, first[1].user_data.external_id, 'Independent datasets must not share an external cookie ID');
  assert.equal(JSON.stringify(first).includes(metaContext.consentId), false, 'Never send the raw revocation capability');
  assert.notDeepEqual(first[0].user_data.external_id, first[0].user_data.ph, 'This is a cookie identity, not a renamed phone hash');
});

it('rotates the external ID with a new marketing session and omits invalid or absent identities', () => {
  const context = { ...metaContext, consentId: 'abcdef12-3456-4567-89ab-123456789abc' };
  const get = (consentId: string) => buildMetaPurchaseDrafts(metaOrder(), { ...context, consentId }, metaDestinations)[0];
  assert.deepEqual(get(context.consentId.toUpperCase()), get(context.consentId), 'UUID spelling does not create another identity');
  assert.notDeepEqual(get(context.consentId).user_data.external_id, get(metaContext.consentId).user_data.external_id);
  for (const invalid of ['', 'not-a-uuid', 'name@example.test', '00000000-0000-0000-0000-000000000000']) {
    const event = get(invalid);
    assert.equal('external_id' in event.user_data, false);
    assert.deepEqual(event.custom_data, get(context.consentId).custom_data);
    assert.equal(event.user_data.fbc, metaContext.fbc);
    assert.ok(event.user_data.ph?.length);
  }
});

it('does not invent a destination for unknown product types or send the deposit as order value', () => {
  const order = metaOrder();
  const events = buildMetaPurchaseDrafts(order, metaContext, [metaDestinations[0]]);
  assert.equal(events.length, 1);
  assert.equal(events[0].custom_data.value, 2880);
  assert.notEqual(events[0].custom_data.value, 200);
  assert.deepEqual(buildMetaPurchaseDrafts(order, metaContext, []), []);
});

it('normalizes and hashes Ukrainian buyer names and the delivery city without sending free text', () => {
  const order = metaOrder();
  order.customerName = '  МАР’ЯНА\u00a0  ПЕТРЕНКО-КОВАЛЬ  ';
  order.deliveryCityName = '  Івано-Франківськ  ';
  const events = buildMetaPurchaseDrafts(order, metaContext, metaDestinations);
  const sha = (value: string) => createHash('sha256').update(value, 'utf8').digest('hex');
  for (const event of events) {
    assert.deepEqual(event.user_data.fn, [sha('маряна')]);
    assert.deepEqual(event.user_data.ln, [sha('петренкоковаль')]);
    assert.deepEqual(event.user_data.ct, [sha('іванофранківськ')]);
    assert.deepEqual(event.user_data.country, [sha('ua')]);
    assert.equal(event.user_data.client_ip_address, metaContext.ip);
    assert.equal(event.user_data.client_user_agent, metaContext.userAgent);
    assert.equal(event.user_data.fbp, metaContext.fbp);
    assert.equal(event.user_data.fbc, metaContext.fbc);
    assert.deepEqual(event.user_data.ph, [sha('380000000000')]);
  }
  const payload = JSON.stringify(events);
  for (const raw of ['МАР’ЯНА', 'маряна', 'ПЕТРЕНКО-КОВАЛЬ', 'петренкоковаль', 'Івано-Франківськ', 'іванофранківськ', 'PRIVATE']) {
    assert.equal(payload.includes(raw), false);
  }
  assert.equal(order.customerName, '  МАР’ЯНА\u00a0  ПЕТРЕНКО-КОВАЛЬ  ', 'Do not rewrite the order or CRM recipient');
});

it('matches Meta official UTF-8 test vectors and omits an unprovided surname or city', () => {
  for (const [name, digest] of [
    ['Mary', '6915771be1c5aa0c886870b6951b03d7eafc121fea0e80a5ea83beb7c449f4ec'],
    ['Valéry', '08e1996b5dd49e62a4b4c010d44e4345592a863bb9f8e3976219bac29417149c'],
    ['정', '8fa8cd9c440be61d0151429310034083132b35975c4bea67fdd74158eb51db14'],
  ]) {
    const order = { ...metaOrder(), customerName: name, deliveryCityName: null };
    const { user_data } = buildMetaPurchaseDrafts(order, metaContext, metaDestinations)[0];
    assert.deepEqual(user_data.fn, [digest]);
    for (const key of ['ln', 'ct', 'country', 'em']) assert.equal(key in user_data, false);
  }
});

it('keeps canonical Unicode, compound surnames and multiword cities deterministic', () => {
  const sha = (value: string) => createHash('sha256').update(value, 'utf8').digest('hex');
  const cases = [
    { customerName: 'Йосип Петренко'.normalize('NFD'), deliveryCityName: 'Біла Церква', fn: 'йосип', ln: 'петренко', ct: 'білацерква' },
    { customerName: 'Mary de la Cruz', deliveryCityName: 'New York', fn: 'mary', ln: 'de la cruz', ct: 'newyork' },
    { customerName: 'Марʼяна Лук’яненко', deliveryCityName: 'Камʼянець-Подільський', fn: 'маряна', ln: 'лукяненко', ct: 'камянецьподільський' },
  ];
  for (const value of cases) {
    const data = buildMetaPurchaseDrafts({ ...metaOrder(), ...value }, metaContext, metaDestinations)[0].user_data;
    assert.deepEqual(data.fn, [sha(value.fn)]); assert.deepEqual(data.ln, [sha(value.ln)]);
    assert.deepEqual(data.ct, [sha(value.ct)]);
  }
});

it('omits unusable matching text without losing the purchase or existing identifiers', () => {
  for (const value of ['', '   ', '123', 'Іван 123', '---', '\u0301', '<script>', '😀', 'name@example.test']) {
    const events = buildMetaPurchaseDrafts({ ...metaOrder(), customerName: value, deliveryCityName: value }, metaContext, metaDestinations);
    for (const { user_data, custom_data } of events) {
      for (const key of ['fn', 'ln', 'ct', 'country', 'em']) assert.equal(key in user_data, false);
      assert.equal(user_data.client_ip_address, metaContext.ip);
      assert.ok(user_data.ph?.length); assert.equal(custom_data.currency, 'UAH');
    }
    assert.equal(events.length, 2);
  }
});

it('delivers the enriched payload with a mocked transport and the same Purchase identity and commerce data', async () => {
  const draft = buildMetaPurchaseDrafts(metaOrder(), metaContext, metaDestinations)[0];
  const row = { id: 'synthetic', lease_id: 'lease', destination: draft.destination, pixel_id: draft.pixel_id,
    event_id: 'purchase:synthetic:carzo', attempts: 1,
    payload: { event_name: 'Purchase', event_id: 'purchase:synthetic:carzo', event_time: 1764000000,
      action_source: 'website', event_source_url: draft.event_source_url, user_data: draft.user_data, custom_data: draft.custom_data } };
  let calls = 0;
  const result = await sendMetaEvent(row, 'SYNTHETIC_TOKEN', async (_url, init) => {
    calls++;
    const sent = JSON.parse(String(init?.body)).data[0];
    assert.deepEqual(sent, row.payload);
    for (const key of ['fn', 'ln', 'ct', 'external_id'] as const) assert.match(sent.user_data[key]?.[0] ?? '', /^[0-9a-f]{64}$/);
    assert.deepEqual(sent.custom_data.content_ids, ['case:4-0:l']);
    assert.equal(sent.custom_data.value, 2880); assert.equal(sent.event_id, row.event_id);
    return Response.json({ events_received: 1 });
  });
  assert.equal(calls, 1); assert.deepEqual(result, { status: 'delivered', code: 'accepted' });
});
