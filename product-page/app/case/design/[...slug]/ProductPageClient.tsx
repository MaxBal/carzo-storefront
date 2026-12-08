import Header from '@/components/Header';
import ProductGallery from '@/components/ProductGallery';
import ProductOptions from '@/components/ProductOptions';
import { ConfiguratorInfoProvider } from '@/components/ConfiguratorInfoButton';
import ProductRichContent from '@/components/ProductRichContent';
import VideoReviewsSection from '@/components/VideoReviewsSection';
import type { ProductParams, ResolvedProductContent } from '@/lib/content/types';
import '@/app/video-reviews.css';
import '@/app/product-nav.css';
import '@/app/video-modal.css';

interface ProductPageClientProps {
  params: ProductParams;
  content: ResolvedProductContent;
  siteFlag?: string;
}

export default function ProductPageClient({ params, content, siteFlag }: ProductPageClientProps) {
  const gallerySelection = `${params.designSlug}:${params.size}`;

  return (
    <div className="min-h-screen bg-white">
      <Header siteFlag={siteFlag} />

      <ConfiguratorInfoProvider>
        <main className="has-msb">
          {/* Desktop: padded container with two columns */}
          <div className="hidden md:block max-w-[1280px] mx-auto px-4 pb-12 pt-6">
            <div className="flex gap-8">
              <div className="flex-[0_0_60%] max-w-[60%]">
                <ProductGallery
                  key={`desktop:${gallerySelection}`}
                  images={content.gallery}
                  selectionKey={gallerySelection}
                />
              </div>
              <div className="flex-1 min-w-0">
                <ProductOptions params={params} content={content} />
              </div>
            </div>
          </div>

          {/* Mobile: gallery → content, all in normal flow */}
          <div className="md:hidden pb-10">
            <ProductGallery
              key={`mobile:${gallerySelection}`}
              images={content.gallery}
              selectionKey={gallerySelection}
            />
            <div className="px-3 pt-4">
              <ProductOptions params={params} content={content} />
            </div>
          </div>

          <ProductRichContent data={content.richContent} />
          <VideoReviewsSection data={content.videoReviews} />
        </main>
      </ConfiguratorInfoProvider>
    </div>
  );
}
