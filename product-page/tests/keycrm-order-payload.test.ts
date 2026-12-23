import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  buildCompositionComment,
  buildKeyCrmOrder,
} from '../lib/keycrm/order-payload';
import type { KeyCrmOrderInput, KeyCrmSourceLine } from '../lib/keycrm/types';

const CONFIG = {
  sourceId: 6,
  deliveryServiceId: 1,
  contactMethodFieldUuid: 'OR_1007',
};

function line(overrides: Partial<KeyCrmSourceLine> = {}): KeyCrmSourceLine {
  return {
    sizeCode: 'M',
    designSlug: '4-0',
    brandSlug: 'none',
    brandName: 'Без логотипа',
    fixationKey: 'none',
    fixationLabel: 'без фіксації',
    quantity: 1,
    unitPrice: 2249,
    basePrice: 2249,
    logoExtra: 0,
    fixationExtra: 0,
    ...overrides,
  };
}

function input(overrides: Partial<KeyCrmOrderInput> = {}): KeyCrmOrderInput {
  const lines = overrides.lines ?? [line()];
  const subtotal = overrides.subtotal
    ?? lines.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
  const quantityDiscount = overrides.quantityDiscount ?? 0;
  const loyaltyDiscountAmount = overrides.loyaltyDiscountAmount ?? 0;
  const total = overrides.total ?? subtotal - quantityDiscount - loyaltyDiscountAmount;
  return {
    orderNumber: 'CZ-20261106-ABC123',
    customerName: 'Приклад Імʼя',
    customerPhone: '+380931234567',
    customerComment: null,
    contactMethod: 'telegram',
    deliveryMethod: 'BRANCH',
    deliveryCityName: 'Київ',
    deliveryPointRef: '00000000-0000-0000-0000-000000000001',
    deliveryPointNumber: '123',
    deliveryPointName: 'Відділення №123',
    deliveryPointAddress: 'вул. Хрещатик, 1',
    quantityDiscount,
    loyaltyDiscountAmount,
    ...overrides,
    lines,
    subtotal,
    total,
  };
}

describe('keyCRM order payload builder', () => {
  it('uses native marketing fields without changing money, products or source identity', () => {
    const baseline = buildKeyCrmOrder(input(), CONFIG);
    const marketing = { utm_source: 'fb', utm_medium: 'paid_social', utm_campaign: '120001', utm_term: '120002', utm_content: '120003' };
    const payload = buildKeyCrmOrder(input({ marketingUtm: marketing }), CONFIG);
    assert.deepEqual(payload, { ...baseline, marketing });
    assert.equal(buildKeyCrmOrder(input({ marketingUtm: {} }), CONFIG).marketing, undefined);
  });
  it('keeps extra ad labels in the CRM note and preserves an existing manager note', () => {
    const payload=buildKeyCrmOrder(input({managerNote:'Existing note',marketingUtm:{utm_source:'instagram',utm_campaign:'Named campaign',utm_id:'120001',ad_id:'120003',placement:'Instagram_Stories'}}),CONFIG);
    assert.deepEqual(payload.marketing,{utm_source:'instagram',utm_campaign:'Named campaign'});
    assert.equal(payload.manager_comment,'Existing note\n\nРекламні параметри:\nutm_id: 120001\nad_id: 120003\nplacement: Instagram_Stories');
    const extraOnly=buildKeyCrmOrder(input({marketingUtm:{placement:'Facebook_Mobile_Feed'}}),CONFIG);
    assert.equal(extraOnly.marketing,undefined); assert.match(extraOnly.manager_comment!,/Facebook_Mobile_Feed/);
  });
  it('sends a plain case as one position with the default composition comment', () => {
    const payload = buildKeyCrmOrder(input(), CONFIG);
    assert.equal(payload.source_id, 6);
    assert.equal(payload.source_uuid, 'CZ-20261106-ABC123');
    assert.equal(payload.products.length, 1);
    assert.equal(payload.products[0].sku, 'M4.0');
    assert.equal(payload.products[0].price, 2249);
    assert.equal(payload.products[0].quantity, 1);
    assert.equal(payload.products[0].comment, 'Комплектація: 1 шт. — Без логотипа, без фіксації.');
    assert.equal(payload.discount_amount, undefined);
    assert.equal(payload.custom_fields?.length, 3);
    assert.deepEqual(payload.custom_fields?.[0], { uuid: 'OR_1007', value: ['Telegram'] });
    assert.deepEqual(payload.custom_fields?.slice(1), [
      { uuid: 'OR_1008', value: 0 },
      { uuid: 'OR_1009', value: 0 },
    ]);
  });

  it('groups identical base SKUs and keeps free fixations in the comment', () => {
    const payload = buildKeyCrmOrder(input({
      lines: [
        line({ fixationKey: 'bottom', fixationLabel: 'фікс.на дні' }),
        line({ fixationKey: 'wall', fixationLabel: 'фікс.на стінці' }),
      ],
    }), CONFIG);
    assert.equal(payload.products.length, 1);
    assert.equal(payload.products[0].sku, 'M4.0');
    assert.equal(payload.products[0].quantity, 2);
    assert.equal(
      payload.products[0].comment,
      'Комплектація:\n- 1 шт. — Без логотипа, фікс.на дні.\n- 1 шт. — Без логотипа, фікс.на стінці.',
    );
  });

  it('keeps logo↔fixation pairing in the composition comment', () => {
    const payload = buildKeyCrmOrder(input({
      lines: [
        line({
          brandSlug: 'bmw', brandName: 'BMW', fixationKey: 'wall', fixationLabel: 'фікс.на стінці',
          logoExtra: 290, unitPrice: 2539, basePrice: 2249,
        }),
        line({
          brandSlug: 'toyota', brandName: 'Toyota', fixationKey: 'both', fixationLabel: 'фікс.дно+стінка',
          logoExtra: 290, fixationExtra: 80, unitPrice: 2619, basePrice: 2249,
        }),
      ],
    }), CONFIG);
    const bySku = Object.fromEntries(payload.products.map((item) => [item.sku, item]));
    const base = bySku['M4.0'];
    assert.ok(base);
    assert.equal(base.quantity, 2);
    assert.equal(
      base.comment,
      'Комплектація:\n- 1 шт. — BMW, фікс.на стінці.\n- 1 шт. — Toyota, фікс.дно+стінка.',
    );
    assert.equal(bySku['FIX-M-DW']?.quantity, 1);
    assert.equal(bySku['FIX-M-DW']?.price, 80);
    assert.equal(bySku['BMW-ST']?.quantity, 1);
    assert.equal(bySku['BMW-ST']?.price, 290);
    assert.equal(bySku['TOYOTA-ST']?.quantity, 1);
  });

  it('exports the nine verified new badges at 290 without changing their SKU case', () => {
    const badges = [
      ['amg', 'AMG', 'AMG-ST'],
      ['acura', 'Acura', 'ST-ACURA'],
      ['cadillac', 'Cadillac', 'ST-CADILLAC'],
      ['chevrolet', 'Chevrolet', 'ST-CHEVROLET'],
      ['citroen', 'Citroën', 'ST-CITROEN'],
      ['infiniti', 'Infiniti', 'ST-Infiniti'],
      ['li-auto', 'Li Auto', 'ST-LI'],
      ['opel', 'Opel', 'ST-OPEL'],
      ['zeekr', 'Zeekr', 'ST-ZEEKR'],
    ];
    for (const [brandSlug, brandName, sku] of badges) {
      const payload = buildKeyCrmOrder(input({ lines: [line({ brandSlug, brandName, logoExtra: 290, unitPrice: 2539 })] }), CONFIG);
      assert.equal(payload.products.length, 2);
      assert.equal(payload.products.find(item => item.sku === sku)?.price, 290);
      assert.equal(payload.products.find(item => item.sku === sku)?.quantity, 1);
      assert.equal(payload.products.reduce((sum, item) => sum + item.price * item.quantity, 0), 2539);
    }
  });

  it('aggregates paid fixations across different case SKUs of the same size', () => {
    const payload = buildKeyCrmOrder(input({
      lines: [
        line({ designSlug: '4-0', fixationKey: 'both', fixationLabel: 'фікс.дно+стінка', fixationExtra: 80, unitPrice: 2329, basePrice: 2249 }),
        line({ designSlug: '2-0', fixationKey: 'both', fixationLabel: 'фікс.дно+стінка', fixationExtra: 80, unitPrice: 2329, basePrice: 2249 }),
      ],
    }), CONFIG);
    const bySku = Object.fromEntries(payload.products.map((item) => [item.sku, item]));
    assert.equal(bySku['M4.0']?.quantity, 1);
    assert.equal(bySku['M2.0']?.quantity, 1);
    assert.equal(bySku['FIX-M-DW']?.quantity, 2);
  });

  it('never charges add-ons twice: positions sum equals subtotal', () => {
    const payload = buildKeyCrmOrder(input({
      lines: [
        line({ brandSlug: 'toyota', brandName: 'Toyota', fixationKey: 'both', fixationLabel: 'фікс.дно+стінка', logoExtra: 290, fixationExtra: 80, unitPrice: 2619, basePrice: 2249 }),
      ],
    }), CONFIG);
    const sum = payload.products.reduce((total, item) => total + item.price * item.quantity, 0);
    assert.equal(sum, 2619);
    assert.equal(payload.products.find((item) => item.sku === 'M4.0')?.price, 2249);
  });

  it('passes quantity + loyalty discounts as one order-level amount', () => {
    const payload = buildKeyCrmOrder(input({
      lines: [
        line({ quantity: 2, unitPrice: 2249, basePrice: 2249 }),
        line({ brandSlug: 'kia', brandName: 'Kia', fixationKey: 'both', fixationLabel: 'фікс.дно+стінка', logoExtra: 290, fixationExtra: 80, unitPrice: 2619, basePrice: 2249 }),
      ],
      subtotal: 7117,
      quantityDiscount: 200,
      discountTierKey: 'quantity-2',
      loyaltyDiscountAmount: 345,
      total: 6572,
    }), CONFIG);
    assert.equal(payload.discount_amount, 545);
    assert.equal(payload.manager_comment, undefined);
    const fields = Object.fromEntries((payload.custom_fields ?? []).map((f) => [f.uuid, f.value]));
    assert.equal(fields.OR_1008, 200);
    assert.equal(fields.OR_1009, 345);
  });

  it('rejects orders whose positions do not sum to subtotal', () => {
    assert.throws(
      () => buildKeyCrmOrder(input({
        lines: [line()],
        subtotal: 999,
      }), CONFIG),
      /POSITIONS_SUM_MISMATCH/,
    );
  });

  it('rejects a unit_price that does not match its parts', () => {
    assert.throws(
      () => buildKeyCrmOrder(input({
        lines: [line({ brandSlug: 'bmw', brandName: 'BMW', logoExtra: 290, unitPrice: 2249, basePrice: 2249 })],
      }), CONFIG),
      /UNIT_PRICE_SPLIT_MISMATCH/,
    );
  });

  it('rejects a total that does not follow subtotal minus discounts', () => {
    assert.throws(
      () => buildKeyCrmOrder(input({
        lines: [line()],
        subtotal: 2249,
        quantityDiscount: 200,
        total: 2249,
      }), CONFIG),
      /TOTAL_MISMATCH/,
    );
  });

  it('rejects unknown SKUs instead of sending a partial order', () => {
    assert.throws(() => buildKeyCrmOrder(input({ lines: [line({ sizeCode: '2XL' })] }), CONFIG), /UNKNOWN_CASE_SKU/);
    assert.throws(() => buildKeyCrmOrder(input({ lines: [line({ brandSlug: 'byd' })] }), CONFIG), /UNKNOWN_BADGE_SKU/);
  });

  it('passes a real buyer comment only and skips empty ones', () => {
    const withComment = buildKeyCrmOrder(input({ customerComment: 'Подарункове пакування' }), CONFIG);
    assert.equal(withComment.buyer_comment, 'Подарункове пакування');
    const withoutComment = buildKeyCrmOrder(input({ customerComment: '   ' }), CONFIG);
    assert.equal(withoutComment.buyer_comment, undefined);
  });

  it('maps branch, postomat and courier delivery to shipping fields', () => {
    const branch = buildKeyCrmOrder(input(), CONFIG);
    assert.equal(branch.shipping.delivery_service_id, 1);
    assert.equal(branch.shipping.warehouse_ref, '00000000-0000-0000-0000-000000000001');
    assert.equal(branch.shipping.shipping_address_city, 'Київ');
    assert.match(branch.shipping.shipping_receive_point ?? '', /^Відділення №123:/);

    const postomat = buildKeyCrmOrder(input({ deliveryMethod: 'POSTOMAT' }), CONFIG);
    assert.match(postomat.shipping.shipping_receive_point ?? '', /^Поштомат №123:/);

    const courier = buildKeyCrmOrder(input({
      deliveryMethod: 'COURIER',
      deliveryPointRef: null,
      deliveryPointNumber: null,
      deliveryPointName: null,
      deliveryPointAddress: null,
      deliveryStreetName: 'Хрещатик',
      deliveryStreetType: 'вул.',
      deliveryHouse: '10',
      deliveryApartment: '5',
    }), CONFIG);
    assert.equal(courier.shipping.warehouse_ref, undefined);
    assert.equal(courier.shipping.shipping_secondary_line, 'вул. Хрещатик, буд. 10, кв. 5');
    assert.equal(courier.shipping.shipping_receive_point, 'Курʼєрська доставка');
    assert.equal(courier.shipping.recipient_phone, '+380931234567');
  });

  it('builds a composition comment for every combo, including the default one', () => {
    assert.equal(buildCompositionComment([line()]), 'Комплектація: 1 шт. — Без логотипа, без фіксації.');
    assert.equal(buildCompositionComment([line(), line()]), 'Комплектація: 2 шт. — Без логотипа, без фіксації.');
    assert.equal(
      buildCompositionComment([line({ brandSlug: 'tesla', brandName: 'Tesla', fixationKey: 'wall', fixationLabel: 'фікс.на стінці', logoExtra: 290, unitPrice: 2539, basePrice: 2249 })]),
      'Комплектація: 1 шт. — Tesla, фікс.на стінці.',
    );
  });

  it('always sends the two discount fields; contact method joins them when configured', () => {
    const withoutContact = buildKeyCrmOrder(input(), { sourceId: 6, deliveryServiceId: 1 });
    const fields = (withoutContact.custom_fields ?? []).map((f) => f.uuid);
    assert.deepEqual(fields, ['OR_1008', 'OR_1009']);
    assert.deepEqual(withoutContact.custom_fields, [
      { uuid: 'OR_1008', value: 0 },
      { uuid: 'OR_1009', value: 0 },
    ]);

    const withContact = buildKeyCrmOrder(input(), CONFIG);
    assert.deepEqual((withContact.custom_fields ?? []).map((f) => f.uuid), ['OR_1007', 'OR_1008', 'OR_1009']);
    assert.deepEqual(withContact.custom_fields?.[0], { uuid: 'OR_1007', value: ['Telegram'] });
  });

  it('includes the email only when provided', () => {
    const payload = buildKeyCrmOrder(input({ customerEmail: 'test@example.com' }), CONFIG);
    assert.equal(payload.buyer.email, 'test@example.com');
    const payloadNoEmail = buildKeyCrmOrder(input(), CONFIG);
    assert.equal('email' in payloadNoEmail.buyer, false);
  });
});

describe('keyCRM discount custom fields (OR_1008 / OR_1009)', () => {
  function discountOrder(quantityDiscount: number, loyaltyDiscountAmount: number) {
    // 2539 + 2980 = 5519 (matches the Phase 6 example).
    return input({
      lines: [
        line({
          designSlug: '3-0', brandSlug: 'volvo', brandName: 'Volvo', fixationKey: 'none', fixationLabel: 'без фіксації',
          logoExtra: 290, unitPrice: 2539, basePrice: 2249,
        }),
        line({
          sizeCode: 'L', designSlug: '3-0', brandSlug: 'honda', brandName: 'Honda',
          fixationKey: 'both', fixationLabel: 'фікс.дно+стінка', logoExtra: 290, fixationExtra: 100,
          unitPrice: 2980, basePrice: 2590,
        }),
      ],
      subtotal: 5519,
      quantityDiscount,
      loyaltyDiscountAmount,
      total: 5519 - quantityDiscount - loyaltyDiscountAmount,
    });
  }

  function fields(payload: ReturnType<typeof buildKeyCrmOrder>) {
    return Object.fromEntries((payload.custom_fields ?? []).map((f) => [f.uuid, f.value]));
  }

  it('sends quantity discount 200 as OR_1008 number', () => {
    const f = fields(buildKeyCrmOrder(discountOrder(200, 0), CONFIG));
    assert.equal(f.OR_1008, 200);
    assert.equal(f.OR_1009, 0);
  });

  it('sends quantity discount 500 as OR_1008 number', () => {
    const f = fields(buildKeyCrmOrder(discountOrder(500, 0), CONFIG));
    assert.equal(f.OR_1008, 500);
  });

  it('sends loyalty 5% discount as OR_1009 number', () => {
    const f = fields(buildKeyCrmOrder(discountOrder(0, 265), CONFIG));
    assert.equal(f.OR_1008, 0);
    assert.equal(f.OR_1009, 265);
  });

  it('sends both discounts together (200 + 265)', () => {
    const payload = buildKeyCrmOrder(discountOrder(200, 265), CONFIG);
    const f = fields(payload);
    assert.equal(f.OR_1008, 200);
    assert.equal(f.OR_1009, 265);
    assert.equal(payload.discount_amount, 465);
    assert.equal(payload.manager_comment, undefined);
  });

  it('sends zeros when no discount applies', () => {
    const f = fields(buildKeyCrmOrder(discountOrder(0, 0), CONFIG));
    assert.equal(f.OR_1008, 0);
    assert.equal(f.OR_1009, 0);
  });

  it('passes all three custom fields simultaneously with correct types', () => {
    const payload = buildKeyCrmOrder(discountOrder(200, 265), CONFIG);
    const list = payload.custom_fields ?? [];
    assert.equal(list.length, 3);
    assert.deepEqual(list.map((x) => x.uuid), ['OR_1007', 'OR_1008', 'OR_1009']);
    assert.deepEqual(list[0].value, ['Telegram']);
    assert.equal(typeof list[1].value, 'number');
    assert.equal(typeof list[2].value, 'number');
    assert.equal(Array.isArray(list[1].value), false);
    assert.equal(Array.isArray(list[2].value), false);
  });

  it('keeps products_total - discount_amount = total and never double-charges', () => {
    const payload = buildKeyCrmOrder(discountOrder(200, 265), CONFIG);
    const productsTotal = payload.products.reduce((sum, p) => sum + p.price * p.quantity, 0);
    assert.equal(productsTotal, 5519);
    assert.equal(productsTotal - (payload.discount_amount ?? 0), 5054);
  });

  it('does not touch product composition comments or the buyer comment', () => {
    const payload = buildKeyCrmOrder({
      ...discountOrder(200, 265),
      customerComment: 'Подарункове пакування',
    }, CONFIG);
    const base = payload.products.find((p) => p.sku === 'M3.0');
    assert.equal(
      base?.comment,
      'Комплектація: 1 шт. — Volvo, без фіксації.',
    );
    const l = payload.products.find((p) => p.sku === 'L3.0');
    assert.equal(l?.comment, 'Комплектація: 1 шт. — Honda, фікс.дно+стінка.');
    assert.equal(payload.buyer_comment, 'Подарункове пакування');
  });

  it('passes a real manager note through without generating discount text', () => {
    const payload = buildKeyCrmOrder({
      ...discountOrder(200, 265),
      managerNote: 'Узгоджено з клієнтом',
    }, CONFIG);
    assert.equal(payload.manager_comment, 'Узгоджено з клієнтом');

    const withoutNote = buildKeyCrmOrder(discountOrder(200, 265), CONFIG);
    assert.equal(withoutNote.manager_comment, undefined);
  });
});
