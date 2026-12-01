import assert from 'node:assert/strict';
import { it } from 'node:test';
import { buildProductGallery, CASE_GALLERY_VIDEO, type GalleryVideo } from '../lib/content/gallery';
import { resolveProductContent } from '../lib/content/resolver';
import { DEFAULT_CONTENT_SOURCE } from '../lib/content/default-source';
import type { ContentSource } from '../lib/content/types';

it('inserts the same single video second for every case, preserving all photos and Rich content', () => {
  const source: ContentSource = structuredClone(DEFAULT_CONTENT_SOURCE);
  // Existing Rich videos must stay in Rich content and never become gallery slides.
  source.richContentVideos = { 'rich-materials': '/materials.mp4', 'rich-edging': '/edging.mp4' };
  source.magneticSystemMedia.video = '/magnets.mp4';
  source.galleryImages = source.designs.flatMap(design => source.sizes.flatMap(size =>
    [1, 2, 3, 4].map(sort => ({
      key: `${design.slug}:${size.id}:${sort}`, designSlug: design.slug, size: size.id,
      src: `/photo-${design.slug}-${size.id}-${sort}.webp`, alt: `Фото ${sort}`,
      sort, fallbackSrc: '/placeholder.svg', isPlaceholder: false,
    })),
  ));
  for (const design of source.designs) for (const size of source.sizes) {
    const content = resolveProductContent({ designSlug: design.slug, size: size.id, brandId: 'none' }, source);
    const before = JSON.stringify(content);
    const media = buildProductGallery(content.gallery);
    assert.equal(media.length, content.gallery.length + 1);
    assert.equal(media[0].key, content.gallery[0].key);
    assert.equal(media[1].kind, 'video');
    const videos = media.filter((item): item is GalleryVideo => item.kind === 'video');
    assert.equal(videos.length, 1);
    assert.equal(videos[0].videoSrc, CASE_GALLERY_VIDEO.videoSrc);
    assert.equal(videos[0].src, CASE_GALLERY_VIDEO.posterSrc);
    assert.equal(videos[0].key, 'gallery-video:case-overview');
    assert.deepEqual(media.filter(item => item.kind === 'photo').map(item => item.key), content.gallery.map(item => item.key));
    assert.equal(JSON.stringify(content), before, 'gallery must not mutate the resolved product or Rich content');
  }
});

it('keeps photos when either video asset is missing and never inserts a video before the main photo', () => {
  const { gallery } = resolveProductContent({ designSlug: '2-0', size: 'L', brandId: 'none' });
  for (const video of [null, { ...CASE_GALLERY_VIDEO, videoSrc: '' }, { ...CASE_GALLERY_VIDEO, posterSrc: '' }]) {
    const media = buildProductGallery(gallery, video);
    assert.equal(media.length, gallery.length);
    assert(media.every(item => item.kind === 'photo'));
    assert.deepEqual(media.map(item => item.key), gallery.map(item => item.key));
  }
  assert.deepEqual(buildProductGallery([]), []);
});
