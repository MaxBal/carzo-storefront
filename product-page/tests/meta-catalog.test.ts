import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { DEFAULT_CONTENT_SOURCE } from '../lib/content/default-source';
import type { ContentSource } from '../lib/content/types';
import { buildMetaCaseCatalog } from '../lib/meta/catalog';

function source(): ContentSource {
  const result = structuredClone(DEFAULT_CONTENT_SOURCE);
  result.galleryImages = result.variants.map((variant, index) => ({
    key: `photo-${index}`, designSlug: variant.designSlug, size: variant.size,
    src: `https://media.carzo.test/${variant.designSlug}/${variant.size}.webp`,
    alt: '', sort: 1, fallbackSrc: '', isPlaceholder: false,
  }));
  return result;
}

function item(feed: string, id: string): string {
  const match = feed.split('<item>').find(entry => entry.includes(`<g:id>${id}</g:id>`));
  assert.ok(match, `Missing catalog item ${id}`);
  return match.split('</item>')[0];
}

describe('Meta case catalog', () => {
  it('exports exactly one unbranded item per size/design with existing tracking IDs and canonical links', () => {
    const data = source();
    const feed = buildMetaCaseCatalog(data, 'https://carzo.test');
    assert.equal(feed.match(/<item>/g)?.length, data.variants.length);
    for (const variant of data.variants) {
      const row = item(feed, `case:${variant.designSlug}:${variant.size.toLowerCase()}`);
      assert.ok(row.includes(`<g:link>https://carzo.test/case/design/${variant.size.toLowerCase()}/${variant.designSlug}</g:link>`));
      assert.ok(row.includes('<g:brand>CARZO</g:brand>'));
    }
    assert.ok(!feed.includes('/bmw'));
    assert.ok(!feed.includes('car-mat'));
  });

  it('preserves live sale/regular prices and exports out-of-stock items instead of deleting them', () => {
    const data = source();
    data.variants[0] = { ...data.variants[0], price: 2349, oldPrice: 2700, inStock: false };
    data.variants[1] = { ...data.variants[1], price: 2649.5, oldPrice: 0, inStock: true };
    const feed = buildMetaCaseCatalog(data, 'https://carzo.test');
    const first = item(feed, `case:${data.variants[0].designSlug}:${data.variants[0].size.toLowerCase()}`);
    assert.ok(first.includes('<g:price>2700.00 UAH</g:price>'));
    assert.ok(first.includes('<g:sale_price>2349.00 UAH</g:sale_price>'));
    assert.ok(first.includes('<g:availability>out of stock</g:availability>'));
    const second = item(feed, `case:${data.variants[1].designSlug}:${data.variants[1].size.toLowerCase()}`);
    assert.ok(second.includes('<g:price>2649.50 UAH</g:price>'));
    assert.ok(!second.includes('<g:sale_price>'));
    assert.ok(second.includes('<g:availability>in stock</g:availability>'));
  });

  it('escapes XML text/URLs and uses the first real exact-size gallery image', () => {
    const data = source();
    data.designs[0].version = '2.0 & <test> "edition"';
    const first = data.galleryImages[0];
    first.src = 'https://media.carzo.test/first.webp?x=1&y=2';
    data.galleryImages.unshift({ ...first, key: 'placeholder', sort: -2, isPlaceholder: true, src: '/placeholder.webp' });
    data.galleryImages.push({ ...first, key: 'second', sort: 2, src: '/second.webp' });
    const feed = buildMetaCaseCatalog(data, 'https://carzo.test');
    assert.ok(feed.includes('2.0 &amp; &lt;test&gt; &quot;edition&quot;'));
    assert.ok(feed.includes('<g:image_link>https://media.carzo.test/first.webp?x=1&amp;y=2</g:image_link>'));
    assert.ok(feed.includes('<g:additional_image_link>https://carzo.test/second.webp</g:additional_image_link>'));
    assert.ok(!feed.includes('placeholder.webp'));
  });

  it('does not substitute fallback media or accept an empty/partial broken import', () => {
    const data = source();
    assert.throws(() => buildMetaCaseCatalog({ ...data, editorialFallbackUsed: true }, 'https://carzo.test'));
    assert.throws(() => buildMetaCaseCatalog({ ...data, variants: [] }, 'https://carzo.test'));
    assert.throws(() => buildMetaCaseCatalog({ ...data, galleryImages: data.galleryImages.slice(1) }, 'https://carzo.test'));
    assert.throws(() => buildMetaCaseCatalog({ ...data, variants: [...data.variants, data.variants[0]] }, 'https://carzo.test'));
    data.variants[0].price = NaN;
    assert.throws(() => buildMetaCaseCatalog(data, 'https://carzo.test'));
  });

  it('rejects non-HTTPS images rather than exporting an unusable media URL', () => {
    const data = source();
    data.galleryImages[0].src = 'javascript:alert(1)';
    assert.throws(() => buildMetaCaseCatalog(data, 'https://carzo.test'));
  });
});
