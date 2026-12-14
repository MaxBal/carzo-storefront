import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { corporateSchema, kyivToday, normalizeCorporatePhone, validDesiredDate, logoMetadataError } from '../lib/corporate/validation';
import { MAX_LOGO_BYTES, toggleCorporateSize, toggleCorporateDesign } from '../lib/corporate/types';

export const validCorporateInput = { customerName: 'Олександр', customerPhone: '671234567', company: '', contactMethod: 'whatsapp', quantity: '', sizes: [], designs: ['undecided'], desiredDate: '', comment: '' };
const now = new Date('2026-12-15T12:00:00Z');
describe('corporate validation and choices', () => {
  it('accepts only required fields with optional parameters empty', () => {
    const result = corporateSchema(now).parse(validCorporateInput);
    assert.equal(result.customerPhone, '+380671234567'); assert.equal(result.quantity, undefined);
    for (const method of ['whatsapp', 'telegram', 'viber', 'phone']) assert(corporateSchema(now).safeParse({ ...validCorporateInput, contactMethod: method }).success);
  });
  it('validates phones, positive whole quantities, enums and lengths', () => {
    for (const phone of ['+380 (67) 123-45-67', '0671234567', '671234567']) assert.equal(normalizeCorporatePhone(phone), '+380671234567');
    for (const customerPhone of ['+380', '000000000', 'abc671234567', '+48671234567']) assert(!corporateSchema(now).safeParse({ ...validCorporateInput, customerPhone }).success);
    for (const quantity of ['0', '-1', '1.5', '1e3', 'Infinity', '9007199254740992']) assert(!corporateSchema(now).safeParse({ ...validCorporateInput, quantity }).success);
    assert.equal(corporateSchema(now).parse({ ...validCorporateInput, quantity: '50' }).quantity, 50);
    for (const patch of [{ customerName: '' }, { company: 'x'.repeat(161) }, { sizes: ['unknown'] }, { sizes: ['s', 's'] }, { designs: ['undecided', '2-0'] }, { comment: 'x'.repeat(1001) }, { contactMethod: 'email' }]) assert(!corporateSchema(now).safeParse({ ...validCorporateInput, ...patch }).success);
  });
  it('uses the current Kyiv date and rejects past or nonexistent dates', () => {
    assert.equal(kyivToday(new Date('2026-12-15T22:30:00Z')), '2026-12-16');
    assert(validDesiredDate('2026-12-15', now)); assert(validDesiredDate('2027-01-25', now));
    for (const date of ['2026-12-14', '2027-02-30', '25.01.2027']) assert(!validDesiredDate(date, now));
  });
  it('keeps all sizes and undecided designs in sync', () => {
    let sizes = toggleCorporateSize([], 'all'); assert.deepEqual(sizes, ['s', 'm', 'l', 'xl']);
    sizes = toggleCorporateSize(sizes, 'm'); assert.equal(sizes.length, 3);
    sizes = toggleCorporateSize(sizes, 'm'); assert.equal(sizes.length, 4);
    assert.deepEqual(toggleCorporateSize(sizes, 'all'), []);
    let designs = toggleCorporateDesign(['undecided'], '2-0'); assert.deepEqual(designs, ['2-0']);
    designs = toggleCorporateDesign(designs, '3-0'); assert.deepEqual(designs, ['2-0', '3-0']);
    assert.deepEqual(toggleCorporateDesign(designs, 'undecided'), ['undecided']);
  });
  it('rejects unsupported, empty, oversize and mismatched file metadata', () => {
    for (const name of ['logo.png', 'logo.jpg', 'logo.jpeg', 'logo.svg', 'logo.pdf']) assert.equal(logoMetadataError({ name, size: 100, type: '' }), null);
    for (const file of [{ name: 'a.exe', size: 100, type: '' }, { name: 'a.svg', size: 100, type: 'text/html' }, { name: 'a.png', size: 0, type: '' }, { name: 'a.png', size: MAX_LOGO_BYTES + 1, type: '' }]) assert(logoMetadataError(file));
  });
});
