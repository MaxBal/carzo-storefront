'use client';

import '@/app/homepage.css';
import type { HomepageData } from '@/lib/content/homepage';
import DeferredLoopVideo from './DeferredLoopVideo';
import ManagedProductImage from './ManagedProductImage';

const Arrow = () => <svg viewBox="0 0 24 24"><path d="M5 12h13M13 6l6 6-6 6"/></svg>;

interface HomePageContentProps {
  data: HomepageData;
  siteFlag?: string;
}

export default function HomePageContent({ data, siteFlag = '/flag-ua.svg' }: HomePageContentProps) {
  return (
    <div className="hp-root">
      <section className="hp-hero" id="catalog">
        <div className="hp-intro">
          <p className="hp-eyebrow hp-hero-kicker">
            <img src={siteFlag} alt="" width="16" height="12" className="inline-block align-middle" aria-hidden="true" />
            <span>{data.hero.eyebrow}</span>
          </p>
          <h1>{data.hero.title}</h1>
          <div className="hp-material-copy">
            <p className="hp-lead">{data.hero.lead}</p>
            <p className="hp-material-details"><span>{data.hero.materialTag}</span></p>
          </div>
        </div>
        <div className="hp-products">
          {data.hero.products.map((product, index) => (
            <a
              key={product.href}
              className={`hp-product ${index === 0 ? 'hp-product-case' : 'hp-product-mats'}`}
              href={product.href}
            >
              <ManagedProductImage src={product.image} fallbackSrc="/placeholder.svg" alt={product.alt}
                width={1080} height={index === 0 ? 1080 : 1297} priority={index === 0}
                sizes="(max-width: 767px) 100vw, (max-width: 1199px) 50vw, 34vw" />
              <i/><small>{product.tag}</small><strong>{product.title}</strong><b><Arrow/></b>
            </a>
          ))}
        </div>
      </section>

      <section className="hp-badges" id="badges">
        <div className="hp-title hp-light"><p className="hp-eyebrow">{data.badges.eyebrow}</p><h2>{data.badges.title}</h2><p>{data.badges.description}</p></div>
        <div className="hp-badge-scene">
          <DeferredLoopVideo src={data.badges.videoUrl} className="hp-badge-video" label="Металеві автомобільні шильди Carzo" />
          <span className="hp-video-gradient"/>
          <em>{data.badges.sizeLabel}</em>
        </div>
        <div className="hp-features">
          {data.badges.features.map(feature => (
            <article key={feature.number}><span>{feature.number}</span><h3>{feature.title}</h3><p>{feature.description}</p></article>
          ))}
        </div>
      </section>

      <section className="hp-quality" id="quality">
        <div className="hp-title"><p className="hp-eyebrow">{data.quality.eyebrow}</p><h2>{data.quality.title}</h2></div>
        <div className="hp-stats">
          {data.quality.stats.map((stat, index) => (
            <article key={index}><strong>{stat.value}<sup>{stat.suffix}</sup></strong><p>{stat.description}</p></article>
          ))}
        </div>
      </section>
    </div>
  );
}
