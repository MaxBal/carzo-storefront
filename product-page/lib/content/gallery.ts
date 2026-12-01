import type { GalleryImage, ResolvedProductContent } from './types';

interface GalleryMediaBase {
  key: string;
  src: string;
  alt: string;
  fallbackSrc: string;
  isPlaceholder: boolean;
}

export interface GalleryPhoto extends GalleryMediaBase { kind: 'photo' }
export interface GalleryVideo extends GalleryMediaBase {
  kind: 'video';
  videoSrc: string;
  title: string;
  subtitle: string;
}
export type ProductGalleryMedia = GalleryPhoto | GalleryVideo;

/** Reuse resolved Rich media, including its exact design/size magnetic cover. */
export function buildProductGallery(photos: GalleryImage[], rich?: ResolvedProductContent['richContent']): ProductGalleryMedia[] {
  const images: GalleryPhoto[] = photos.map(image => ({ ...image, kind: 'photo' }));
  if (!rich) return images;
  const video = (key: string): GalleryVideo | undefined => {
    const section = rich.sections.find(item => item.key === key);
    if (!section) return;
    const magnetic = key === 'rich-magnets';
    const videoSrc = magnetic ? rich.magneticSystemMedia.video : rich.richContentVideos[key];
    if (!videoSrc?.trim()) return;
    return {
      kind: 'video', key: `gallery-video:${key}`, videoSrc,
      title: section.title, subtitle: section.subtitle,
      src: magnetic ? rich.magneticSystemMedia.poster : section.image,
      alt: section.imageAlt,
      fallbackSrc: magnetic ? rich.magneticSystemMedia.fallbackPoster : section.fallbackSrc,
      isPlaceholder: magnetic ? rich.magneticSystemMedia.isPosterPlaceholder : section.isPlaceholder,
    };
  };
  const magnetic = video('rich-magnets');
  const details = [video('rich-materials'), video('rich-edging')].filter((item): item is GalleryVideo => Boolean(item));
  return [...images.slice(0, 1), ...(magnetic ? [magnetic] : []), ...images.slice(1), ...details];
}
