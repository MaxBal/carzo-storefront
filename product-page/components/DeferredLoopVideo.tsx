'use client';

import { useEffect, useRef, useState } from 'react';

/** Below-the-fold decoration: load near the viewport, pause offscreen/in hidden tabs. */
export default function DeferredLoopVideo({ src, className, label }: { src: string; className: string; label: string }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const near = useRef(false);
  const [loadedSrc, setLoadedSrc] = useState('');
  const poster = src === 'https://media.carzo.com.ua/content/pages/home/logo-video.mp4'
    ? '/media/home-badges-a7e02595c3a0.webp' : undefined;

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const playWhenVisible = () => {
      if (near.current && document.visibilityState !== 'hidden') {
        setLoadedSrc(src);
        void video.play().catch(() => {});
      } else video.pause();
    };
    let observer: IntersectionObserver | undefined;
    if ('IntersectionObserver' in window) {
      observer = new IntersectionObserver(([entry]) => {
        near.current = entry.isIntersecting;
        playWhenVisible();
      }, { rootMargin: '200px' });
      observer.observe(video);
    } else { near.current = true; playWhenVisible(); }
    document.addEventListener('visibilitychange', playWhenVisible);
    return () => { observer?.disconnect(); document.removeEventListener('visibilitychange', playWhenVisible); video.pause(); };
  }, [src]);

  return <video ref={videoRef} className={className} autoPlay muted loop playsInline preload="none"
    src={loadedSrc === src ? src : undefined} poster={poster} aria-label={label} />;
}
