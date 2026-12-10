import assert from 'node:assert/strict';
import { it } from 'node:test';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { canResizePublicImage, productImageVariant } from '../lib/content/image-variants';
import manifest from '../lib/content/protector-image-variants.json';

it('resizes only public R2 content and matches local assets only for the approved version', () => {
  assert.equal(canResizePublicImage('https://media.carzo.com.ua/content/pages/home/case.webp'), true);
  for (const url of ['http://media.carzo.com.ua/content/a.webp', 'https://media.carzo.com.ua.evil.test/content/a.webp',
    'https://user:password@media.carzo.com.ua/content/a.webp', 'https://media.carzo.com.ua/private/a.webp', '/api/directus-assets/private']) {
    assert.equal(canResizePublicImage(url), false);
  }
  for (const source of Object.keys(manifest)) {
    assert.equal(productImageVariant(source.replace('20261210-compressed', 'new-upload')), null);
    assert.equal(productImageVariant(source.split('?')[0]), null);
    assert.ok(productImageVariant(source)?.srcSet?.includes(source));
  }
});

it('ships real, content-hashed thumbnails and responsive images with the original aspect ratios', async () => {
  let thumbnailBytes = 0;
  for (const image of Object.values(manifest)) {
    for (const variant of [{ src: image.thumbnail, width: 160 }, ...image.variants]) {
      const bytes = await readFile(`public${variant.src}`);
      assert.ok(variant.src.includes(createHash('sha256').update(bytes).digest('hex').slice(0, 12)));
      const info = await sharp(bytes).metadata();
      assert.equal(info.width, variant.width);
      assert.ok(Math.abs(info.height! / info.width! - image.height / image.width) < 0.005);
      if (variant.width === 160) thumbnailBytes += bytes.length;
    }
  }
  assert.ok(thumbnailBytes < 100_000, 'all eight thumbnail files together must remain below 100 KB');
});
