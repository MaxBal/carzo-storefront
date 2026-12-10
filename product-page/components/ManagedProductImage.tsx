'use client';

import Image, { type ImageProps } from 'next/image';
import { useState } from 'react';
import { canResizePublicImage, productImageVariant } from '@/lib/content/image-variants';

type ManagedProductImageProps = Omit<ImageProps, 'src' | 'onError' | 'placeholder'> & {
  src: string;
  fallbackSrc: string;
  isPlaceholder?: boolean;
  imageFit?: 'cover' | 'contain';
  thumbnail?: boolean;
};

export default function ManagedProductImage({
  src,
  fallbackSrc,
  isPlaceholder = false,
  imageFit = 'cover',
  thumbnail = false,
  className,
  ...props
}: ManagedProductImageProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const [failedVariant, setFailedVariant] = useState<string | null>(null);
  const showingPlaceholder = isPlaceholder || !src || failedSrc === src;
  const currentSrc = showingPlaceholder ? fallbackSrc : src;
  const imageClassName = `${className ?? ''} ${showingPlaceholder ? 'object-contain p-6' : imageFit === 'contain' ? 'object-contain' : 'object-cover'}`;
  const variant = !showingPlaceholder && failedVariant !== src ? productImageVariant(src, thumbnail) : null;
  const canResize = !showingPlaceholder && failedVariant !== src && canResizePublicImage(src);

  if (variant) {
    const { fill, priority, ...imageProps } = props;
    return <>
      {priority && <link rel="preload" as="image" imageSrcSet={variant.srcSet} imageSizes={props.sizes} />}
      <img {...imageProps} src={variant.src} srcSet={variant.srcSet}
        alt={props.alt} className={imageClassName}
        loading={priority ? 'eager' : props.loading ?? 'lazy'}
        {...(priority ? { fetchPriority: 'high' } : {})}
        style={fill ? { position: 'absolute', inset: 0, width: '100%', height: '100%', ...props.style } : props.style}
        onError={() => setFailedVariant(src)} />
    </>;
  }

  return (
    <Image
      {...props}
      src={currentSrc}
      alt={props.alt}
      quality={props.quality ?? 85}
      className={imageClassName}
      unoptimized={!canResize}
      onError={() => {
        // A resize service failure must still display the original artwork.
        if (canResize) setFailedVariant(src);
        else if (!showingPlaceholder) setFailedSrc(src);
      }}
    />
  );
}
