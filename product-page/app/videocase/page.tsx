import type { Metadata } from 'next';
import { Phone, Send } from 'lucide-react';
import Header from '@/components/Header';
import CaseAssemblyVideo from '@/components/CaseAssemblyVideo';
import { getSiteFlag } from '@/lib/content/site-flag';
import { CARZO_LINKS } from '@/lib/links';
import '@/app/videocase.css';
import '@/app/video-modal.css';

const TITLE = 'Як правильно зібрати автокейс Carzo';
const DESCRIPTION = 'Перегляньте покрокову відеоінструкцію зі збірки.';
const POSTER = 'https://media.carzo.com.ua/content/products/case/cover-zbirka.webp';
const VIDEO = 'https://media.carzo.com.ua/content/products/case/zbirka-video.mp4';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: '/videocase' },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: '/videocase',
    siteName: 'CARZO',
    locale: 'uk_UA',
    type: 'website',
    images: [{ url: POSTER, width: 1670, height: 941, alt: TITLE }],
  },
  twitter: { card: 'summary_large_image', title: TITLE, description: DESCRIPTION, images: [POSTER] },
};

export default async function CaseAssemblyPage() {
  const siteFlag = await getSiteFlag();

  return (
    <div className="videocase-page">
      <Header siteFlag={siteFlag} />
      <main className="videocase-container">
        <section className="videocase-hero" aria-labelledby="videocase-title">
          <p className="videocase-eyebrow">Інструкція</p>
          <h1 id="videocase-title">{TITLE}</h1>
          <p className="videocase-lead">{DESCRIPTION}</p>
          <CaseAssemblyVideo posterSrc={POSTER} videoSrc={VIDEO} />
          <noscript>
            <a className="videocase-fallback" href={VIDEO}>Переглянути відеоінструкцію</a>
          </noscript>
        </section>

        <section className="videocase-support" aria-labelledby="videocase-support-title">
          <div className="videocase-support-copy">
            <h2 id="videocase-support-title">Виникли питання?</h2>
            <p>Якщо у вас виникли труднощі під час збірки, зв’яжіться з нами — ми допоможемо.</p>
          </div>
          <div className="videocase-contact-actions">
            <a className="videocase-contact videocase-contact-primary" href={CARZO_LINKS.messengers.telegram} target="_blank" rel="noopener noreferrer">
              <Send size={18} aria-hidden="true" />
              Написати в Telegram
            </a>
            <a className="videocase-contact videocase-contact-secondary" href={CARZO_LINKS.phone}>
              <Phone size={18} aria-hidden="true" />
              Зателефонувати
            </a>
          </div>
        </section>
      </main>
    </div>
  );
}
