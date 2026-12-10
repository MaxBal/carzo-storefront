import 'server-only';
import type { ContentSource } from '@/lib/content/types';
import { getContentSource } from '@/lib/data/content';
import { loadCommerceProductBySlug } from './supabase';
import { PROTECTOR_DESIGNS, protectorOffer, type ProtectorOffer } from '@/lib/seat-back-protector';

export type ProtectorPageContent = Pick<ContentSource, 'brands' | 'logoSettings' | 'benefitModals' | 'discountTiers' | 'videoReviews'> & {
  siteFlag: string;
  designInfoText: string;
};

/** Preview is a public-content review, never an implicit grant to the working database. */
export async function loadSeatBackProtectorPage(slug: string, env: Record<string, string | undefined> = process.env) {
  const design = PROTECTOR_DESIGNS.find(candidate => candidate.productSlug === slug);
  if (!design) return null;
  if (env.VERCEL_ENV === 'preview') {
    const { default: snapshot } = await import('./seat-back-protector-preview.json');
    const offer = (snapshot.offers as Record<string, ProtectorOffer>)[design.slug];
    return { design, content: snapshot.content as ProtectorPageContent, offer, previewOnly: true };
  }
  const [source, product] = await Promise.all([getContentSource(), loadCommerceProductBySlug(slug)]);
  const offer = protectorOffer(product, design, source.brands);
  if (!offer) return null;
  const content: ProtectorPageContent = {
    brands: source.brands, logoSettings: source.logoSettings, benefitModals: source.benefitModals,
    discountTiers: source.discountTiers, videoReviews: source.videoReviews,
    siteFlag: source.siteSettings.siteFlag, designInfoText: source.siteSettings.designInfoText,
  };
  return { design, content, offer, previewOnly: false };
}
