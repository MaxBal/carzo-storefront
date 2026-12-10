'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import ManagedProductImage from './ManagedProductImage';
import { Play } from 'lucide-react';
import { VideoModal } from './LazyModals';

export default function CaseAssemblyVideo({ posterSrc, videoSrc }: { posterSrc: string; videoSrc: string }) {
  const [isOpen, setIsOpen] = useState(false);
  const playButton = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDivElement>(null);
  const closeVideo = useCallback(() => {
    setIsOpen(false);
    playButton.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    if (isOpen) dialog.current?.querySelector<HTMLButtonElement>('button')?.focus();
  }, [isOpen]);

  return (
    <>
      <button ref={playButton} type="button" className="videocase-video" onClick={() => setIsOpen(true)}
        aria-label="Переглянути відеоінструкцію зі збірки автокейсу">
        <ManagedProductImage src={posterSrc} fallbackSrc="/placeholder.svg" alt="Збірка автокейсу Carzo" width={1670} height={941}
          priority sizes="(max-width: 767px) 100vw, 1180px" />
        <span className="videocase-play" aria-hidden="true"><Play fill="currentColor" /></span>
      </button>
      {isOpen && (
        <div ref={dialog} className="videocase-video-dialog" role="dialog" aria-modal="true" aria-label="Відеоінструкція зі збірки автокейсу Carzo">
          <VideoModal src={videoSrc} isOpen onClose={closeVideo} />
        </div>
      )}
    </>
  );
}
