import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { wholesaleSchema } from '../lib/wholesale/validation';
import { formatWholesaleNotification } from '../lib/wholesale/notifications';

import { partnerInput } from './helpers/wholesale-input';
describe('wholesale conditional validation and Telegram content', () => {
  it('requires identity, company, a sales type, channels and a quantity or undecided choice', () => {
    for (const patch of [{ customerName: '' }, { customerPhone: '123' }, { company: '' }, { salesTypes: [] },
      { onlineChannels: [] }, { monthlySales: '' }, { monthlySales: '0' }, { monthlySales: '1.2' }, { monthlySales: '-2' }, { monthlySales: '1e3' }]) {
      assert(!wholesaleSchema.safeParse({ ...partnerInput, ...patch }).success, JSON.stringify(patch));
    }
    assert(wholesaleSchema.safeParse({ ...partnerInput, monthlySales: '1' }).success);
  });
  it('discards inactive fields before checking them and never includes them in the message', () => {
    const value = wholesaleSchema.parse({ ...partnerInput, offlineStoreName: { invalid: true }, offlineLocation: 99,
      countries: ['invalid'], undecided: true, monthlySales: 'invalid' });
    for (const key of ['offlineStoreName', 'offlineLocation', 'countries', 'monthlySales']) assert(!(key in value), key);
    const text = formatWholesaleNotification(value);
    assert.match(text, /Поки не визначились/); assert(!text.includes('офлайн-магазину')); assert(!text.includes('Країни:'));
    assert(!text.includes('Посилання:')); assert(!text.includes('Коментар:'));
  });
  it('supports online and offline independently and multiple links and countries', () => {
    const both = { ...partnerInput, salesTypes: ['offline', 'online'], onlineChannels: ['tiktok', 'website'],
      onlineLinks: 'carzo.com.ua\nhttps://instagram.com/carzo.ua', offlineStoreName: 'Магазин', offlineLocation: 'Київ, адреса',
      market: 'both', countries: 'Україна, Польща, Німеччина' };
    assert(!wholesaleSchema.safeParse({ ...both, offlineLocation: '' }).success);
    assert(!wholesaleSchema.safeParse({ ...both, countries: '' }).success);
    const value = wholesaleSchema.parse(both); assert.equal(value.customerPhone, '+380990000001');
    assert.deepEqual(value.salesTypes, ['online', 'offline']); assert.deepEqual(value.onlineChannels, ['website', 'tiktok']);
    assert.deepEqual(value.onlineLinks, ['https://carzo.com.ua/', 'https://instagram.com/carzo.ua']);
    const text = formatWholesaleNotification(value);
    assert(text.indexOf('Канали онлайн') < text.indexOf('Назва офлайн'));
    assert.match(text, /Країни: Україна, Польща, Німеччина/); assert.match(text, /Джерело: carzo.com.ua\/wholesale/);
    const offline = wholesaleSchema.parse({ ...both, salesTypes: ['offline'], onlineChannels: 'invalid', onlineLinks: 'javascript:bad' });
    assert(!formatWholesaleNotification(offline).includes('Канали онлайн'));
  });
  it('rejects unsafe links and escapes user text without creating Telegram markup', () => {
    assert(!wholesaleSchema.safeParse({ ...partnerInput, onlineLinks: 'javascript:alert(1)' }).success);
    const value = wholesaleSchema.parse({ ...partnerInput, company: '<b>CARZO & Co</b>', comment: '<a href="bad">текст</a>' });
    const text = formatWholesaleNotification(value);
    assert.match(text, /&lt;b&gt;CARZO &amp; Co&lt;\/b&gt;/); assert(!text.includes('<a href='));
    assert.match(text, /🤝 <b>НОВА ЗАЯВКА — ГУРТ ДЛЯ ПАРТНЕРІВ<\/b>/);
  });
  it('keeps the maximum accepted notification within Telegram text limits', () => {
    const value = wholesaleSchema.parse({ ...partnerInput, customerName: '&'.repeat(120), company: '&'.repeat(160),
      salesTypes: ['online', 'offline'], onlineChannels: ['website', 'instagram', 'tiktok', 'marketplaces', 'other'],
      onlineLinks: `https://example.com/${'x'.repeat(970)}`, offlineStoreName: '&'.repeat(160), offlineLocation: '&'.repeat(240),
      market: 'both', countries: '&'.repeat(240), comment: '&'.repeat(1000) });
    const text = formatWholesaleNotification(value).replace(/<[^>]+>/g, '').replace(/&amp;|&lt;|&gt;/g, 'x');
    assert(text.length <= 4096, String(text.length));
  });
});
