import './globals.css';
import './form-controls.css';
import type { Metadata } from 'next';
import Script from 'next/script';
import { Inter } from 'next/font/google';
import CartProvider from '@/components/cart/CartProvider';
import ModalProvider from '@/components/ModalProvider';
import Footer from '@/components/Footer';
import { absoluteSiteUrl, siteOrigin } from '@/lib/seo';
import { getBenefitModals } from '@/lib/content/global-modals';
import { getSiteFlag } from '@/lib/content/site-flag';
import MetaTrackingProvider from '@/components/MetaTrackingProvider';
import { getMetaPublicConfig } from '@/lib/meta/config';
import { isVercelProduction } from '@/lib/production-integrations';

const inter = Inter({ subsets: ['latin', 'cyrillic'], fallback: ['Arial', 'sans-serif'] });

export const metadata: Metadata = {
  metadataBase: new URL(siteOrigin()),
  title: {
    default: 'CARZO — автомобільні органайзери',
    template: '%s | CARZO',
  },
  description: 'Преміальні автомобільні органайзери з магнітною системою та німецькою еко-шкірою.',
  openGraph: {
    title: 'CARZO — преміальні органайзери для автомобіля',
    description: 'Автокейси CARZO допомагають підтримувати порядок у багажнику та доповнюють інтер\'єр автомобіля.',
    url: absoluteSiteUrl('/'),
    siteName: 'CARZO',
    locale: 'uk_UA',
    type: 'website',
    images: [
      {
        url: '/og-cover.png',
        width: 1200,
        height: 630,
        alt: 'CARZO — автомобільні органайзери',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'CARZO — преміальні органайзери для автомобіля',
    description: 'Автокейси CARZO допомагають підтримувати порядок у багажнику та доповнюють інтер\'єр автомобіля.',
    images: ['/og-cover.png'],
  },
};

const organizationSchema = {
  '@context': 'https://schema.org',
  '@type': 'Organization',
  name: 'CARZO',
  url: absoluteSiteUrl('/'),
  logo: absoluteSiteUrl('/carzo-logo-tight.svg'),
  contactPoint: {
    '@type': 'ContactPoint',
    telephone: '+380661031094',
    contactType: 'customer service',
    availableLanguage: 'Ukrainian',
    hoursAvailable: 'Mo-Su 10:00-20:00',
  },
  sameAs: [
    'https://www.instagram.com/carzo.ua',
    'https://t.me/carzo_ua',
    'https://www.facebook.com/share/1F9iCULp4s/',
    'https://www.tiktok.com/@carzo_ua',
    'https://www.youtube.com/@carzoua9083',
  ],
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const benefitModals = await getBenefitModals();
  const siteFlag = await getSiteFlag();

  return (
    <html lang="uk">
      <head>
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
        {isVercelProduction() && (
          <Script id="microsoft-clarity" strategy="afterInteractive">
            {`(function(c,l,a,r,i,t,y){
              c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};
              t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;
              y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);
            })(window, document, "clarity", "script", "znc098akif");`}
          </Script>
        )}
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(organizationSchema) }}
        />
      </head>
      <body className={inter.className}>
        <MetaTrackingProvider config={getMetaPublicConfig()}>
          <CartProvider>
            <ModalProvider benefitModals={benefitModals}>
              {children}
              <Footer siteFlag={siteFlag} />
            </ModalProvider>
          </CartProvider>
        </MetaTrackingProvider>
      </body>
    </html>
  );
}
