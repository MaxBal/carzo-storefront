'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Play } from 'lucide-react';
import type { GalleryImage, ResolvedProductContent } from '@/lib/content/types';
import { buildProductGallery, type GalleryVideo, type ProductGalleryMedia } from '@/lib/content/gallery';
import ManagedProductImage from '@/components/ManagedProductImage';
import VideoModal from '@/components/VideoModal';

interface ProductGalleryProps {
  images: GalleryImage[];
  richContent?: ResolvedProductContent['richContent'];
  selectionKey: string;
}

/** Defer offscreen main slides until interaction to preserve initial mobile loading. */
export function shouldRenderMobileSlideImage(index: number, activeIndex: number, hasInteracted: boolean): boolean {
  return index === 0 || index === activeIndex || hasInteracted;
}

function mediaLabel(item: ProductGalleryMedia, index: number): string {
  return item.kind === 'video' ? `Показати відео: ${item.title}` : `Показати фото ${index + 1}`;
}

function GalleryMedia({ item, priority, onPlay, interactive = true }: { item: ProductGalleryMedia; priority: boolean; onPlay: (video: GalleryVideo) => void; interactive?: boolean }) {
  if (item.kind === 'photo') return <ManagedProductImage
    src={item.src} fallbackSrc={item.fallbackSrc} isPlaceholder={item.isPlaceholder} alt={item.alt}
    fill priority={priority} loading={priority ? undefined : 'lazy'} decoding="async" sizes="(max-width: 767px) 100vw, 650px"
  />;
  return <div className="absolute inset-0 grid grid-rows-[minmax(0,1fr)_auto] bg-white px-3 pb-4 pt-10 sm:px-4 sm:pb-5 sm:pt-12" data-gallery-video={item.key}>
    {/* Equal gaps around the poster center it between the counters and caption. */}
    <div className="relative my-3 min-h-0 sm:my-4" data-gallery-poster>
      <ManagedProductImage src={item.src} fallbackSrc={item.fallbackSrc} isPlaceholder={item.isPlaceholder}
        alt={item.alt} fill loading="lazy" decoding="async" sizes="(max-width: 767px) 100vw, 650px" style={{ objectFit: 'contain' }} />
      <button type="button" onClick={() => onPlay(item)} tabIndex={interactive ? 0 : -1} aria-label={`Відтворити відео: ${item.title}`}
        className="absolute left-1/2 top-1/2 flex h-14 w-14 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-white/60 bg-black/65 text-white shadow-lg transition-colors hover:bg-black/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5ce4ab] sm:h-16 sm:w-16">
        <Play className="ml-1 h-6 w-6 fill-current sm:h-7 sm:w-7" aria-hidden="true" />
      </button>
    </div>
    <div className="px-1 text-[#111111]" data-gallery-caption>
      <h3 className="mb-2 text-[22px] font-semibold leading-[1.1] tracking-[-0.045em] sm:text-[26px]">{item.title}</h3>
      <div className="inline-flex max-w-full items-center rounded-full border border-[#333333] bg-[#0a0a0a] px-3 py-1 text-[10px] font-extralight uppercase leading-4 tracking-[0.12em] text-[#5ce4ab] sm:text-[11px]">{item.subtitle}</div>
    </div>
  </div>;
}

function Thumbnail({ item, active, index, onClick }: { item: ProductGalleryMedia; active: boolean; index: number; onClick: () => void }) {
  return <button type="button" onClick={onClick} aria-label={mediaLabel(item, index)} aria-pressed={active}
    data-gallery-thumbnail={item.kind}
    className={`relative h-[60px] w-[60px] flex-shrink-0 overflow-hidden rounded-[10px] border-[1.5px] bg-gray-100 transition-[border-color,background-color] motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#777777] focus-visible:ring-offset-2 md:h-20 md:w-20 ${active ? 'border-[#1A1A1A]' : 'border-[#E5E7EB]'}`}>
    <ManagedProductImage src={item.src} fallbackSrc={item.fallbackSrc} isPlaceholder={item.isPlaceholder}
      alt={item.kind === 'video' ? `Обкладинка відео: ${item.title}` : item.alt} fill loading="lazy" decoding="async" sizes="80px" />
    {item.kind === 'video' && <span className="absolute inset-0 flex items-center justify-center bg-black/20 text-white" aria-hidden="true"><Play className="h-5 w-5 fill-current drop-shadow-md md:h-6 md:w-6" /></span>}
  </button>;
}

export default function ProductGallery({ images, richContent, selectionKey }: ProductGalleryProps) {
  const items = useMemo(() => buildProductGallery(images, richContent), [images, richContent]);
  const [active, setActive] = useState(0);
  const [mobileInteracted, setMobileInteracted] = useState(false);
  const [playingVideo, setPlayingVideo] = useState<GalleryVideo | null>(null);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const mobileThumbnails = useRef<HTMLDivElement>(null);
  const desktopThumbnails = useRef<HTMLDivElement>(null);
  const safeActive = Math.min(active, Math.max(0, items.length - 1));

  useEffect(() => { setActive(0); setMobileInteracted(false); setPlayingVideo(null); }, [selectionKey]);
  useEffect(() => {
    if (!mobileInteracted) return;
    for (const [root, horizontal] of [[mobileThumbnails.current, true], [desktopThumbnails.current, false]] as const) {
      const button = root?.children[safeActive] as HTMLElement | undefined;
      if (!root || !button) continue;
      const behavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
      if (horizontal) root.scrollTo({ left: button.offsetLeft - root.clientWidth / 2 + button.clientWidth / 2, behavior });
      else root.scrollTo({ top: button.offsetTop - root.clientHeight / 2 + button.clientHeight / 2, behavior });
    }
  }, [safeActive, mobileInteracted]);

  if (!items.length) return null;
  const activeItem = items[safeActive];
  const videos = items.filter(item => item.kind === 'video').length;
  const summary = `${items.length - videos} фото${videos ? ` · ${videos} відео` : ''}`;
  const select = (index: number) => { setMobileInteracted(true); setActive(index); };
  const counters = <div className="pointer-events-none absolute inset-x-3 top-3 z-10 flex items-start justify-between gap-2 sm:inset-x-4 sm:top-4" data-gallery-counters>
    <span className="rounded-full bg-black/80 px-3 py-1.5 text-xs font-semibold text-white sm:text-sm">{summary}</span>
    <span className="shrink-0 rounded-full bg-black/80 px-3 py-1.5 text-xs font-semibold text-white sm:text-sm" aria-live="polite" aria-atomic="true">{safeActive + 1} / {items.length}</span>
  </div>;
  const keyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'ArrowRight') { event.preventDefault(); select(Math.min(safeActive + 1, items.length - 1)); }
    if (event.key === 'ArrowLeft') { event.preventDefault(); select(Math.max(safeActive - 1, 0)); }
  };

  return <>
    <div className="hidden min-w-0 grid-cols-[80px_minmax(0,1fr)] items-start gap-3 md:grid"
      data-product-gallery="desktop" data-gallery-selection={selectionKey} data-gallery-active-index={safeActive}>
      <div className="relative min-h-0 self-stretch">
        <div ref={desktopThumbnails} className="absolute inset-0 flex flex-col gap-2 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" aria-label="Мініатюри галереї">
          {items.map((item, i) => <Thumbnail key={item.key} item={item} active={i === safeActive} index={i} onClick={() => select(i)} />)}
        </div>
      </div>
      <div className="relative aspect-square overflow-hidden rounded-[16px] bg-gray-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5ce4ab]" tabIndex={0} role="region" aria-label="Галерея автокейсу" onKeyDown={keyDown}>
        <GalleryMedia item={activeItem} priority={safeActive === 0} onPlay={setPlayingVideo} />
        {counters}
      </div>
    </div>

    <div className="w-full md:hidden" data-product-gallery="mobile" data-gallery-selection={selectionKey} data-gallery-active-index={safeActive}>
      <div className="relative aspect-square overflow-hidden bg-gray-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5ce4ab]" tabIndex={0} role="region" aria-label="Галерея автокейсу" onKeyDown={keyDown}
        onTouchStart={event => { setMobileInteracted(true); touch.current = { x: event.touches[0].clientX, y: event.touches[0].clientY }; }}
        onTouchCancel={() => { touch.current = null; }}
        onTouchEnd={event => {
          if (!touch.current) return;
          const dx = event.changedTouches[0].clientX - touch.current.x, dy = event.changedTouches[0].clientY - touch.current.y;
          touch.current = null;
          if (Math.abs(dx) < 30 || Math.abs(dx) < Math.abs(dy)) return;
          select(Math.max(0, Math.min(safeActive + (dx < 0 ? 1 : -1), items.length - 1)));
        }}>
        <div className="flex h-full transition-transform duration-300 ease-out motion-reduce:transition-none" style={{ width: `${items.length * 100}%`, transform: `translateX(-${safeActive * (100 / items.length)}%)` }}>
          {items.map((item, i) => <div key={item.key} aria-hidden={i !== safeActive} className="relative h-full flex-shrink-0" style={{ width: `${100 / items.length}%` }}>
            {shouldRenderMobileSlideImage(i, safeActive, mobileInteracted) && <GalleryMedia item={item} priority={i === 0} interactive={i === safeActive} onPlay={setPlayingVideo} />}
          </div>)}
        </div>
        {counters}
        {activeItem.kind === 'photo' && <div className="absolute bottom-3 left-1/2 z-10 flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-white px-2.5 py-1.5 shadow-sm">
          {items.map((item, i) => <button key={item.key} type="button" onClick={() => select(i)} aria-label={mediaLabel(item, i)} aria-current={i === safeActive ? 'true' : undefined}
            className={`h-2 rounded-full transition-all motion-reduce:transition-none ${i === safeActive ? 'w-5 bg-[#858585]' : 'w-2 bg-[#d1d5db]'}`} />)}
        </div>}
      </div>
      <div ref={mobileThumbnails} className="relative flex gap-2 overflow-x-auto px-3 py-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" aria-label="Мініатюри галереї">
        {items.map((item, i) => <Thumbnail key={item.key} item={item} active={i === safeActive} index={i} onClick={() => select(i)} />)}
      </div>
    </div>
    <VideoModal src={playingVideo?.videoSrc ?? ''} isOpen={Boolean(playingVideo)} onClose={() => setPlayingVideo(null)} />
  </>;
}
