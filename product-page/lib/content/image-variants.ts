import manifest from './protector-image-variants.json';

/** Exact, versioned source keys: other CMS images always keep their original URL. */
export function productImageVariant(src: string, thumbnail = false) {
  const image = (manifest as Record<string, typeof manifest[keyof typeof manifest]>)[src];
  if (!image) return null;
  if (thumbnail) return { src: image.thumbnail, srcSet: undefined };
  return {
    src: image.src,
    srcSet: [...image.variants, { src, width: image.width }].map(variant => `${variant.src} ${variant.width}w`).join(', '),
  };
}

/** Only public R2 content enters the resize endpoint, never private CMS/API URLs. */
export function canResizePublicImage(src: string) {
  try {
    const url = new URL(src);
    return url.protocol === 'https:' && !url.username && !url.password && !url.port && url.hostname === 'media.carzo.com.ua'
      && url.pathname.startsWith('/content/') && !url.pathname.endsWith('.svg');
  } catch { return false; }
}
