import { cache } from 'react';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import Header from '@/components/Header';
import ProductGallery from '@/components/ProductGallery';
import SeatBackProtectorOptions from '@/components/SeatBackProtectorOptions';
import { ConfiguratorInfoProvider } from '@/components/ConfiguratorInfoButton';
import VideoReviewsSection from '@/components/VideoReviewsSection';
import { getContentSource } from '@/lib/data/content';
import { loadCommerceProductBySlug } from '@/lib/data/products/supabase';
import { absoluteSiteUrl } from '@/lib/seo';
import { PROTECTOR_DESIGNS, protectorGallery, protectorTitle, protectorUrl, protectorOffer } from '@/lib/seat-back-protector';
import '@/app/video-reviews.css';
import '@/app/video-modal.css';
import '@/app/product-nav.css';

interface Props { params: { slug: string }; searchParams: { logo?: string } }

const loadPage = cache(async (slug: string) => {
  const design = PROTECTOR_DESIGNS.find(candidate => candidate.productSlug === slug);
  if (!design) notFound();
  const [source, product] = await Promise.all([getContentSource(), loadCommerceProductBySlug(slug)]);
  const offer = protectorOffer(product, design, source.brands);
  if (!offer) notFound();
  return { design, source, offer };
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { design } = await loadPage(params.slug);
  const title = protectorTitle(design);
  const description = 'Естетичний захист спинки сидіння та легкий догляд. Оберіть дизайн і логотип автомобіля.';
  return { title, description, alternates: { canonical: protectorUrl(design) },
    robots: process.env.VERCEL_ENV === 'preview' ? { index: false, follow: false } : undefined,
    openGraph: { title, description, images: [{ url: design.thumbnailSrc, alt: title }] } };
}

export default async function Page({ params, searchParams }: Props) {
  const { design, source, offer } = await loadPage(params.slug);
  const brandId = source.brands.some(brand => brand.id === searchParams.logo) ? searchParams.logo! : 'none';
  const media = protectorGallery(design);
  const schema = { '@context': 'https://schema.org', '@type': 'Product', name: protectorTitle(design),
    image: media.filter(item => item.kind === 'photo').map(item => item.src), brand: { '@type': 'Brand', name: 'CARZO' },
    sku: offer.sku, offers: { '@type': 'Offer', url: absoluteSiteUrl(protectorUrl(design)), priceCurrency: 'UAH',
      price: offer.price, availability: `https://schema.org/${offer.canOrder ? 'InStock' : 'OutOfStock'}`, itemCondition: 'https://schema.org/NewCondition' } };
  const options = <SeatBackProtectorOptions design={design} selectedBrandId={brandId} offer={offer}
    brands={source.brands} logoSettings={source.logoSettings} designInfoText={source.siteSettings.designInfoText}
    benefitModals={source.benefitModals} discountTiers={source.discountTiers} />;
  const gallery = <ProductGallery media={media} selectionKey={`protector:${design.slug}`}
    aspectRatio="1080 / 1300" imageFit="contain" label="Галерея накидки для спинки сидіння" />;
  return <div className="min-h-screen bg-white" data-seat-back-protector={design.slug}>
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(schema).replace(/</g, '\\u003c') }} />
    <Header siteFlag={source.siteSettings.siteFlag} />
    <ConfiguratorInfoProvider>
      <main className="has-msb">
        <div className="hidden md:block max-w-[1280px] mx-auto px-4 pb-12 pt-6">
          <div className="flex gap-8">
            <div className="flex-[0_0_60%] max-w-[60%]">{gallery}</div>
            <div className="flex-1 min-w-0">{options}</div>
          </div>
        </div>
        <div className="md:hidden pb-10">
          {gallery}
          <div className="px-3 pt-4">{options}</div>
        </div>
        <VideoReviewsSection data={source.videoReviews} />
      </main>
    </ConfiguratorInfoProvider>
  </div>;
}
