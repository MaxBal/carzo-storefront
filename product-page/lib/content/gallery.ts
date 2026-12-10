import type { GalleryImage } from './types';

interface GalleryMediaBase {
  key: string;
  src: string;
  alt: string;
  fallbackSrc: string;
  isPlaceholder: boolean;
  /** Optional intrinsic ratio for portrait galleries that must meet the mobile screen edges. */
  mobileAspectRatio?: string;
}

export interface GalleryPhoto extends GalleryMediaBase { kind: 'photo' }
export interface GalleryVideo extends GalleryMediaBase {
  kind: 'video';
  videoSrc: string;
  title: string;
}
export type ProductGalleryMedia = GalleryPhoto | GalleryVideo;

export interface CaseGalleryVideo {
  videoSrc: string;
  posterSrc: string;
  title: string;
}

/** One shared overview for every case design and size; Rich content is independent. */
export const CASE_GALLERY_VIDEO: CaseGalleryVideo = {
  videoSrc: 'https://media.carzo.com.ua/content/products/case/gallery/golovne.mp4',
  posterSrc: 'https://media.carzo.com.ua/content/products/case/gallery/cover-video.webp',
  title: 'Відеоогляд автокейсу CARZO',
};

export function buildProductGallery(photos: GalleryImage[], video: CaseGalleryVideo | null = CASE_GALLERY_VIDEO): ProductGalleryMedia[] {
  const images: GalleryPhoto[] = photos.map(image => ({ ...image, kind: 'photo' }));
  if (!images.length || !video?.videoSrc.trim() || !video.posterSrc.trim()) return images;
  const overview: GalleryVideo = {
    kind: 'video', key: 'gallery-video:case-overview', videoSrc: video.videoSrc,
    title: video.title, src: video.posterSrc, alt: video.title,
    fallbackSrc: images[0].fallbackSrc, isPlaceholder: false,
  };
  return [images[0], overview, ...images.slice(1)];
}
