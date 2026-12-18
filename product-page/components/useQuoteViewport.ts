'use client';

import { useEffect, type RefObject } from 'react';

export function quoteViewportFrame(
  viewport: Pick<VisualViewport, 'height' | 'offsetTop'> | null,
  fallbackHeight: number, currentTop: number, measuredTop: number,
) {
  const height = viewport && viewport.height > 0 ? viewport.height : fallbackHeight;
  const visibleTop = Math.max(0, viewport?.offsetTop ?? 0);
  return {
    height: Math.max(1, Math.round(height)),
    // Some mobile browsers already move fixed layers while panning to an input.
    // Correct their measured position instead of applying offsetTop a second time.
    top: Math.round(currentTop + visibleTop - measuredTop),
  };
}

function revealField(container: HTMLElement | null, target: Element | null) {
  if (!(target instanceof HTMLElement) || !container?.contains(target)
    || !target.matches('input:not([type="hidden"]):not([type="file"]), textarea, select, [contenteditable="true"]')) return;
  const bounds = container.getBoundingClientRect(), control = target.getBoundingClientRect();
  if (control.top < bounds.top + 12) container.scrollTop -= bounds.top + 12 - control.top;
  else if (control.bottom > bounds.bottom - 12) container.scrollTop += control.bottom - bounds.bottom + 12;
}

/** One viewport owner and scroll lock for both B2B drawers, including iOS WebViews. */
export function useQuoteViewport(
  open: boolean, overlay: RefObject<HTMLDivElement>, content: RefObject<HTMLDivElement>,
) {
  useEffect(() => {
    const node = overlay.current;
    if (!open || !node) return;
    const body = document.body, root = document.documentElement;
    const scrollX = window.scrollX, scrollY = window.scrollY;
    const previous = { overflow: body.style.overflow, position: body.style.position,
      top: body.style.top, left: body.style.left, right: body.style.right, width: body.style.width };
    const previousOverscroll = root.style.overscrollBehavior;
    Object.assign(body.style, { overflow: 'hidden', position: 'fixed', top: `${-scrollY}px`, left: '0', right: '0', width: '100%' });
    root.style.overscrollBehavior = 'none';

    const viewport = window.visualViewport;
    let frame = 0;
    const update = () => {
      frame = 0;
      const currentTop = Number.parseFloat(node.style.top) || 0;
      const bounds = quoteViewportFrame(viewport, window.innerHeight, currentTop, node.getBoundingClientRect().top);
      node.style.top = `${bounds.top}px`;
      node.style.height = `${bounds.height}px`;
      revealField(content.current, document.activeElement);
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(update); };
    update();
    viewport?.addEventListener('resize', schedule, { passive: true });
    viewport?.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule, { passive: true });
    window.addEventListener('orientationchange', schedule, { passive: true });
    node.addEventListener('focusin', schedule);
    node.addEventListener('focusout', schedule);
    return () => {
      cancelAnimationFrame(frame);
      viewport?.removeEventListener('resize', schedule);
      viewport?.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      window.removeEventListener('orientationchange', schedule);
      node.removeEventListener('focusin', schedule);
      node.removeEventListener('focusout', schedule);
      // Dismiss the keyboard before restoring the underlying page position.
      if (document.activeElement instanceof HTMLElement && node.contains(document.activeElement)) document.activeElement.blur();
      node.style.removeProperty('top'); node.style.removeProperty('height');
      Object.assign(body.style, previous); root.style.overscrollBehavior = previousOverscroll;
      const previousBehavior = root.style.scrollBehavior;
      root.style.scrollBehavior = 'auto'; window.scrollTo(scrollX, scrollY); root.style.scrollBehavior = previousBehavior;
    };
  }, [open, overlay, content]);
}
