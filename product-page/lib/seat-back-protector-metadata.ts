import type { Metadata } from 'next';
import { absoluteSiteUrl } from '@/lib/seo';
import { protectorTitle, protectorUrl, type ProtectorDesign } from '@/lib/seat-back-protector';

/** Override both social formats so messengers cannot inherit the root case card. */
export function protectorMetadata(design: ProtectorDesign): Metadata {
  const title = protectorTitle(design);
  const description = 'Естетичний захист спинки сидіння та легкий догляд. Оберіть дизайн і логотип автомобіля.';
  const url = absoluteSiteUrl(protectorUrl(design));
  const image = {
    url: absoluteSiteUrl(`/social/seat-back-protector-${design.slug}.jpg`),
    width: design.slug === '2-0' ? 1145 : 1122,
    height: design.slug === '2-0' ? 1374 : 1402,
    alt: title,
  };
  return {
    title, description, alternates: { canonical: url },
    robots: process.env.VERCEL_ENV === 'preview' ? { index: false, follow: false } : undefined,
    openGraph: { type: 'website', siteName: 'CARZO', locale: 'uk_UA', url, title, description,
      images: [{ ...image, type: 'image/jpeg' }] },
    twitter: { card: 'summary_large_image', title, description, images: [image] },
  };
}
