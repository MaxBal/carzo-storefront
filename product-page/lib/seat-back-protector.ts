import type { BrandInfo } from '@/lib/content/types';
import type { CommerceProduct } from '@/lib/commerce/types';
import type { ProductGalleryMedia } from '@/lib/content/gallery';

export const PROTECTOR_TYPE = 'seat-back-protector';
export const PROTECTOR_OLD_PRICE = 1200;
const MEDIA = 'https://media.carzo.com.ua/content/products/seat-back-protector';
// Bump when image objects are replaced under the same R2 names, so browsers
// request the new bytes without disabling caching for the rest of the site.
const IMAGE_VERSION = '20261210-compressed';
const protectorImage = (path: string) => `${MEDIA}/${path}?v=${IMAGE_VERSION}`;

export const PROTECTOR_DESIGNS = ['2.0', '3.0', '4.0'].map(version => ({
  slug: version.replace('.', '-'), version, label: `Дизайн ${version}`,
  productSlug: `seat-back-protector-${version.replace('.', '-')}`,
  thumbnailSrc: protectorImage(`design-${version}/01.webp`),
}));
export type ProtectorDesign = typeof PROTECTOR_DESIGNS[number];

export interface ProtectorOffer {
  productId: string;
  variantId: string;
  sku: string;
  price: number;
  canOrder: boolean;
  quantityDiscountEligible: boolean;
}

export const protectorTitle = (design: ProtectorDesign) => `Накидка для спинки сидіння Carzo ${design.version}`;
export const protectorUrl = (design: ProtectorDesign, logo = 'none') =>
  `/products/${design.productSlug}${logo !== 'none' ? `?logo=${encodeURIComponent(logo)}` : ''}`;

/** Keep all original portrait artwork, followed by the shared size image and video. */
export function protectorGallery(design: ProtectorDesign): ProductGalleryMedia[] {
  // Source artwork has slightly different portrait dimensions. Match each mobile
  // frame to its original so it fills the width without cropping or side gutters.
  const firstPhotoRatio = design.slug === '2-0' ? '1145 / 1374' : '1122 / 1402';
  const photos = ['01', '02'].map((number, index): ProductGalleryMedia => ({
    kind: 'photo', key: `${design.slug}:${number}`, src: protectorImage(`design-${design.version}/${number}.webp`),
    alt: `${protectorTitle(design)} — фото ${index + 1}`, fallbackSrc: '/placeholder.svg', isPlaceholder: false,
    mobileAspectRatio: index === 0 ? firstPhotoRatio : '1143 / 1376',
  }));
  return [...photos,
    { kind: 'photo', key: 'protector:size', src: protectorImage('sizeuniversal.webp'), alt: 'Розміри накидки для спинки сидіння Carzo', fallbackSrc: '/placeholder.svg', isPlaceholder: false, mobileAspectRatio: '1080 / 1300' },
    { kind: 'video', key: 'protector:video', src: protectorImage('cover-video.webp'), videoSrc: `${MEDIA}/global-video.mp4`,
      title: 'Відеоогляд накидки для спинки сидіння CARZO', alt: 'Відеоогляд накидки для спинки сидіння CARZO', fallbackSrc: '/placeholder.svg', isPlaceholder: false, mobileAspectRatio: '1080 / 1300' },
  ];
}

/** Published commerce must match the page's sole design and shared case-logo choices. */
export function protectorOffer(product: CommerceProduct | null, design: ProtectorDesign, brands: BrandInfo[]): ProtectorOffer | null {
  if (!product) return null;
  const variant = product.variants[0];
  const logo = product.optionGroups.find(group => group.key === 'logo');
  if (product.slug !== design.productSlug || product.productType !== PROTECTOR_TYPE
    || product.layoutKey !== PROTECTOR_TYPE || product.variants.length !== 1 || !variant
    || variant.attributes.design !== design.slug || !Number.isSafeInteger(variant.price) || variant.price < 0
    || !variant.sku.trim() || Object.values(variant.shippingProfile).some(value => !Number.isFinite(value) || value <= 0)
    || !logo || logo.inputType !== 'choice' || logo.required || logo.priceExtra !== 0
    || product.optionGroups.length !== 1
    || brands.some(brand => brand.id !== 'none' && !logo.choices.some(choice => choice.key === brand.id && choice.priceExtra === brand.price && choice.crmSku))) {
    throw new Error('Seat-back protector commerce configuration is incomplete');
  }
  return { productId: product.id, variantId: variant.id, sku: variant.sku, price: variant.price,
    canOrder: variant.inStock, quantityDiscountEligible: product.quantityDiscountEligible };
}

