import assert from 'node:assert/strict';
import { it } from 'node:test';
import { readFile } from 'node:fs/promises';
import { PROTECTOR_DESIGNS, protectorTitle } from '../lib/seat-back-protector';
import { protectorMetadata } from '../lib/seat-back-protector-metadata';

it('overrides root case cards in both Open Graph and Twitter with each protector design', async () => {
  const saved = { SITE_URL: process.env.SITE_URL, VERCEL_ENV: process.env.VERCEL_ENV };
  try {
    process.env.SITE_URL = 'https://carzo.com.ua'; process.env.VERCEL_ENV = 'production';
    for (const design of PROTECTOR_DESIGNS) {
      const metadata = protectorMetadata(design);
      const social = JSON.parse(JSON.stringify(metadata));
      const image = `https://carzo.com.ua/social/seat-back-protector-${design.slug}.jpg`;
      for (const key of ['openGraph', 'twitter']) {
        assert.equal(social[key].title, protectorTitle(design));
        assert.equal(social[key].description, metadata.description);
        assert.equal(social[key].images[0].url, image);
        assert.equal(social[key].images[0].alt, protectorTitle(design));
        assert.ok(!JSON.stringify(social[key]).includes('og-cover.png'));
        assert.ok(!JSON.stringify(social[key]).includes('Автокейс'));
      }
      assert.equal(social.openGraph.url, `https://carzo.com.ua/products/${design.productSlug}`);
      assert.equal(social.openGraph.url, social.alternates.canonical);
      assert.equal(social.openGraph.images[0].type, 'image/jpeg');
      assert.equal(social.twitter.card, 'summary_large_image');
      const bytes = await readFile(`public/social/seat-back-protector-${design.slug}.jpg`);
      assert.equal(bytes.readUInt16BE(0), 0xffd8, 'messenger image must be an actual JPEG');
      assert.equal(metadata.robots, undefined);
    }
    process.env.VERCEL_ENV = 'preview';
    assert.deepEqual(protectorMetadata(PROTECTOR_DESIGNS[0]).robots, { index: false, follow: false });
  } finally {
    for (const [key, value] of Object.entries(saved)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; }
  }
});
