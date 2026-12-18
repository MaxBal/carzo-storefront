import type { Metadata } from 'next';
import { getImageProps } from 'next/image';
import { Box, Factory, RefreshCw } from 'lucide-react';
import Header from '@/components/Header';
import WholesaleSampleDetails from '@/components/WholesaleSampleDetails';
import WholesalePartnerTrigger from '@/components/WholesalePartnerTrigger';
import { getSiteFlag } from '@/lib/content/site-flag';
import { absoluteSiteUrl } from '@/lib/seo';
import '@/app/carmat.css';
import '@/app/corporate/corporate.css';
import './wholesale.css';

const PAGE_TITLE = 'Гурт для партнерів | CARZO';
const PAGE_DESCRIPTION = 'Гуртова співпраця з CARZO. Гуртові ціни при першому замовленні від 5 одиниць, замовлення тестового зразка та прямі поставки від виробника.';
const DESKTOP_IMAGE = 'https://media.carzo.com.ua/content/wholesale/web.webp';
const MOBILE_IMAGE = 'https://media.carzo.com.ua/content/wholesale/mobile.webp';
const IMAGE_ALT = 'Автокейс CARZO на столі у виробничому приміщенні';

export const metadata: Metadata = {
  title: { absolute: PAGE_TITLE },
  description: PAGE_DESCRIPTION,
  alternates: { canonical: '/wholesale' },
  openGraph: {
    title: PAGE_TITLE,
    description: PAGE_DESCRIPTION,
    url: absoluteSiteUrl('/wholesale'),
    siteName: 'CARZO',
    locale: 'uk_UA',
    type: 'website',
    images: [{ url: DESKTOP_IMAGE, width: 1672, height: 941, alt: IMAGE_ALT }],
  },
  twitter: {
    card: 'summary_large_image',
    title: PAGE_TITLE,
    description: PAGE_DESCRIPTION,
    images: [DESKTOP_IMAGE],
  },
};

export default async function WholesalePage() {
  const siteFlag = await getSiteFlag();
  const sharedImageProps = {
    alt: IMAGE_ALT,
    sizes: '100vw',
    quality: 85,
    loading: 'eager' as const,
    fetchPriority: 'high' as const,
  };
  const { props: desktopImage } = getImageProps({
    ...sharedImageProps, src: DESKTOP_IMAGE, width: 1672, height: 941,
  });
  const { props: mobileImage } = getImageProps({
    ...sharedImageProps, src: MOBILE_IMAGE, width: 1254, height: 1254,
  });

  return (
    <>
      <Header siteFlag={siteFlag} />
      <main>
        <section className="cm-hero corporate-hero wholesale-hero" aria-labelledby="wholesale-title">
          <div className="cm-cover">
            <picture>
              <source media="(min-width: 901px)" srcSet={desktopImage.srcSet} sizes={desktopImage.sizes} />
              {/* One picture downloads only the artwork selected for this viewport. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img {...mobileImage} alt={IMAGE_ALT} className="cm-cover-img" draggable={false} />
            </picture>
            <span className="cm-cover-gradient" aria-hidden="true" />
          </div>
          <div className="cm-content">
            <div className="cm-badges">
              <span className="cm-badge"><span className="cm-badge-dot" aria-hidden="true" />PREMIUM АВТОКЕЙСИ</span>
            </div>
            <h1 id="wholesale-title" className="cm-h1">Гуртова співпраця</h1>
            <p className="corporate-description">Гуртові ціни від 5 одиниць.</p>
            <ul className="cm-features">
              <li><RefreshCw className="cm-feat-svg" aria-hidden="true" /><span>Повторні замовлення без обмежень</span></li>
              <li><Box className="cm-feat-svg" aria-hidden="true" /><span>Замовлення зразка{' '}<WholesaleSampleDetails /></span></li>
              <li className="wholesale-manufacturer-feature"><Factory className="cm-feat-svg" aria-hidden="true" /><span>Прямі поставки від виробника</span></li>
            </ul>
            <WholesalePartnerTrigger />
          </div>
        </section>
      </main>
    </>
  );
}
