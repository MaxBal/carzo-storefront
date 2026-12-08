'use client';

import { createContext, useContext, useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { ChevronRight, Info, type LucideIcon } from 'lucide-react';

type InfoKind = 'design' | 'size' | 'fixation' | 'logo';
type PulseBudget = { used: number; nextAt: number; dismissed: boolean; listeners: Set<() => void> };
const PulseContext = createContext<Record<InfoKind, PulseBudget> | null>(null);
const newBudget = (): PulseBudget => ({ used: 0, nextAt: 0, dismissed: false, listeners: new Set() });
const START_DELAY: Record<InfoKind, number> = { design: 500, size: 1400, fixation: 2300, logo: 3200 };

/** Share the three-pulse limit between the desktop and mobile configurators. */
export function ConfiguratorInfoProvider({ children }: { children: ReactNode }) {
  const [budgets] = useState(() => ({ design: newBudget(), size: newBudget(), fixation: newBudget(), logo: newBudget() }));
  return <PulseContext.Provider value={budgets}>{children}</PulseContext.Provider>;
}

function useIconPulse(kind: InfoKind, iconRef: RefObject<HTMLElement>, visibilityRef: RefObject<HTMLElement>, subtle = false) {
  const shared = useContext(PulseContext);
  const [localBudget] = useState(newBudget);
  const budget = shared?.[kind] ?? localBudget;

  useEffect(() => {
    const anchor = visibilityRef.current;
    const icon = iconRef.current;
    if (!anchor || !icon || !window.IntersectionObserver || !icon.animate) return;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let inView = false;
    let running = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let animation: Animation | null = null;

    const cancel = () => {
      clearTimeout(timer);
      animation?.cancel();
      animation = null;
    };
    const canPulse = () => inView && !motion.matches && document.visibilityState === 'visible'
      && !budget.dismissed && budget.used < 3;
    const schedule = (delay: number) => {
      if (!canPulse()) return;
      timer = setTimeout(() => {
        if (!canPulse()) return;
        if (performance.now() < budget.nextAt) { schedule(budget.nextAt - performance.now()); return; }
        budget.used += 1;
        budget.nextAt = performance.now() + 4800;
        const pulse = icon.animate([
          { transform: 'scale(1)', filter: 'drop-shadow(0 0 0 rgba(92, 228, 171, 0))' },
          { transform: subtle ? 'scale(1.12)' : 'scale(1.22)', filter: subtle
            ? 'drop-shadow(0 0 2px rgba(92, 228, 171, 0.35))'
            : 'drop-shadow(0 0 4px rgba(92, 228, 171, 0.6))' },
          { transform: 'scale(1)', filter: 'drop-shadow(0 0 0 rgba(92, 228, 171, 0))' },
        ], { duration: 1000, easing: 'ease-in-out' });
        animation = pulse;
        pulse.finished.then(() => {
          if (animation !== pulse) return;
          animation = null;
          schedule(3800); // 4.8 seconds between pulse starts, including the animation.
        }).catch(() => { /* Leaving the viewport or interacting cancels this pulse. */ });
      }, Math.max(delay, budget.nextAt - performance.now()));
    };
    const update = () => {
      const visible = canPulse();
      if (visible === running) return;
      running = visible;
      cancel();
      if (visible) schedule(START_DELAY[kind]);
    };
    const observer = new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting && entry.intersectionRatio >= 0.5;
      update();
    }, { threshold: 0.5 });

    budget.listeners.add(cancel);
    observer.observe(anchor);
    motion.addEventListener('change', update);
    document.addEventListener('visibilitychange', update);
    return () => {
      cancel();
      observer.disconnect();
      budget.listeners.delete(cancel);
      motion.removeEventListener('change', update);
      document.removeEventListener('visibilitychange', update);
    };
  }, [budget, kind, iconRef, visibilityRef, subtle]);

  return () => {
    budget.dismissed = true;
    budget.listeners.forEach(cancel => cancel());
  };
}

export function ConfiguratorLogoInfoIcon() {
  const circleRef = useRef<HTMLSpanElement>(null);
  const iconRef = useRef<HTMLSpanElement>(null);
  useIconPulse('logo', iconRef, circleRef, true);

  return (
    <span ref={circleRef} className="configurator-logo-info" aria-hidden="true">
      <span ref={iconRef} className="overview-btn__icon">
        <Info size={13} strokeWidth={1.5} />
      </span>
    </span>
  );
}

export default function ConfiguratorInfoButton({ kind, icon: Icon, children, onClick }: {
  kind: Exclude<InfoKind, 'logo'>;
  icon?: LucideIcon;
  children: ReactNode;
  onClick: () => void;
}) {
  const buttonRef = useRef<HTMLButtonElement>(null);
  const iconRef = useRef<HTMLSpanElement>(null);
  const dismiss = useIconPulse(kind, iconRef, buttonRef);

  return (
    <button ref={buttonRef} type="button" className="overview-btn" data-configurator-info={kind}
      onFocus={dismiss} onClick={() => { dismiss(); onClick(); }}>
      {Icon ? <span ref={iconRef} className="overview-btn__icon" aria-hidden="true">
        <Icon size={13} strokeWidth={1.7} fill="#303030" />
      </span> : null}
      {children}
      <ChevronRight size={13} strokeWidth={1.7} className="shrink-0 text-[#303030]" aria-hidden="true" />
    </button>
  );
}
