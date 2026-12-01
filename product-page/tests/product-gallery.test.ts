import assert from 'node:assert/strict';
import { it } from 'node:test';
import { buildProductGallery, type GalleryVideo } from '../lib/content/gallery';
import { resolveProductContent } from '../lib/content/resolver';
import { DEFAULT_CONTENT_SOURCE } from '../lib/content/default-source';
import type { ContentSource, SizeId } from '../lib/content/types';

it('keeps photos in order, inserts magnetic video second and reuses exact Rich covers for all designs/sizes', () => {
  const source: ContentSource = structuredClone(DEFAULT_CONTENT_SOURCE);
  source.richContentVideos = { 'rich-materials': '/materials.mp4', 'rich-edging': '/edging.mp4' };
  source.magneticSystemMedia.video = '/magnets.mp4';
  for (const design of source.designs) for (const size of source.sizes) {
    source.magneticSystemMedia.posters[`${design.slug}:${size.id}`] = `/magnet-${design.slug}-${size.id}.webp`;
  }
  for (const design of source.designs) for (const size of source.sizes) {
    const content = resolveProductContent({ designSlug: design.slug, size: size.id as SizeId, brandId: 'none' }, source);
    const before = JSON.stringify(content);
    const media = buildProductGallery(content.gallery, content.richContent);
    assert.equal(media.length, content.gallery.length + 3);
    assert.equal(media[0].key, content.gallery[0].key);
    assert.equal(media[1].kind, 'video');
    assert.equal(media[1].src, content.richContent.magneticSystemMedia.poster);
    assert.equal(media[1].src, `/magnet-${design.slug}-${size.id}.webp`);
    assert.deepEqual(media.filter(item => item.kind === 'photo').map(item => item.key), content.gallery.map(item => item.key));
    const videoItems = media.filter((item): item is GalleryVideo => item.kind === 'video');
    assert.deepEqual(videoItems.map(item => item.title), ['Магнітна система', 'Основні матеріали', 'Якісна окантовка']);
    for (const [index, key] of [[1, 'rich-materials'], [2, 'rich-edging']] as const) {
      const rich = content.richContent.sections.find(item => item.key === key)!;
      assert.equal(videoItems[index].src, rich.image);
      assert.equal(videoItems[index].subtitle, rich.subtitle);
    }
    assert.equal(JSON.stringify(content), before, 'gallery construction must not mutate Rich content');
  }
});

it('omits unavailable videos without losing photos or inventing a source', () => {
  const content = resolveProductContent({ designSlug: '2-0', size: 'L', brandId: 'none' });
  const photos = buildProductGallery(content.gallery, content.richContent);
  assert.equal(photos.length, content.gallery.length);
  assert(photos.every(item => item.kind === 'photo'));
  assert.deepEqual(buildProductGallery([], undefined), []);
  assert.equal(buildProductGallery(content.gallery)[0].key, content.gallery[0].key);
});
