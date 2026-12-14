import type { Metadata } from 'next';
import { getImageProps } from 'next/image';
import { Factory, Handshake, Stamp } from 'lucide-react';
import Header from '@/components/Header';
import CorporateQuoteTrigger from '@/components/CorporateQuoteTrigger';
import { getSiteFlag } from '@/lib/content/site-flag';
import { absoluteSiteUrl } from '@/lib/seo';
import '@/app/carmat.css';
import './corporate.css';

const PAGE_TITLE = 'Корпоративні замовлення автомобільних кейсів | CARZO';
const PAGE_DESCRIPTION = 'Автомобільні кейси CARZO з логотипом вашої компанії для клієнтів, партнерів або команди. Власне виробництво та індивідуальні умови для бізнесу.';
const DESKTOP_IMAGE = 'https://media.carzo.com.ua/content/corporate/golovna-web.webp';
const MOBILE_IMAGE = 'https://media.carzo.com.ua/content/corporate/golovna-mob.webp';
const IMAGE_ALT = 'Автомобільний кейс CARZO на столі під час ділових переговорів';

export const metadata: Metadata = {
  title: { absolute: PAGE_TITLE },
  description: PAGE_DESCRIPTION,
  alternates: { canonical: '/corporate' },
  openGraph: {
    title: PAGE_TITLE,
    description: PAGE_DESCRIPTION,
    url: absoluteSiteUrl('/corporate'),
    siteName: 'CARZO',
    locale: 'uk_UA',
    type: 'website',
    images: [{ url: DESKTOP_IMAGE, width: 2720, height: 1530, alt: IMAGE_ALT }],
  },
  twitter: {
    card: 'summary_large_image',
    title: PAGE_TITLE,
    description: PAGE_DESCRIPTION,
    images: [DESKTOP_IMAGE],
  },
};

export default async function CorporatePage() {
  const siteFlag = await getSiteFlag();
  const sharedImageProps = {
    alt: IMAGE_ALT,
    sizes: '100vw',
    quality: 85,
    loading: 'eager' as const,
    fetchPriority: 'high' as const,
  };
  const { props: desktopImage } = getImageProps({
    ...sharedImageProps, src: DESKTOP_IMAGE, width: 2720, height: 1530,
  });
  const { props: mobileImage } = getImageProps({
    ...sharedImageProps, src: MOBILE_IMAGE, width: 2000, height: 2000,
  });

  return (
    <>
      <Header siteFlag={siteFlag} />
      <main>
        <section className="cm-hero corporate-hero" aria-labelledby="corporate-title">
          <div className="cm-cover">
            <picture>
              <source media="(min-width: 901px)" srcSet={desktopImage.srcSet} sizes={desktopImage.sizes} />
              {/* One picture lets the browser prioritize only the active artwork. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img {...mobileImage} alt={IMAGE_ALT} className="cm-cover-img" draggable={false} />
            </picture>
            <span className="cm-cover-gradient" aria-hidden="true" />
          </div>
          <div className="cm-content">
            <div className="cm-badges">
              <span className="cm-badge">
                <span className="cm-badge-dot" aria-hidden="true" />
                PREMIUM АВТОКЕЙСИ
              </span>
            </div>
            <h1 id="corporate-title" className="cm-h1">Корпоративні замовлення</h1>
            <p className="corporate-description">
              З вашим лого для ваших клієнтів, партнерів або команди.
            </p>
            <ul className="cm-features">
              <li><Stamp className="cm-feat-svg" aria-hidden="true" />Нанесення логотипу вашої компанії</li>
              <li><Factory className="cm-feat-svg" aria-hidden="true" />Власне виробництво</li>
              <li><Handshake className="cm-feat-svg" aria-hidden="true" />Індивідуальні умови для бізнесу</li>
            </ul>
            <CorporateQuoteTrigger />
          </div>
        </section>
      </main>
    </>
  );
}
