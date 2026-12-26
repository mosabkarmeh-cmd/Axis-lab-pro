import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';

type TooltipPlacement = 'top' | 'bottom';
type TooltipAccent = 'default' | 'copper' | 'danger' | 'sky';

interface TooltipPayload {
  text: string;
  shortcut?: string;
  accent: TooltipAccent;
  preferredPos?: TooltipPlacement;
  triggerRect: DOMRect;
  triggerEl: HTMLElement;
}

interface ComputedCoords {
  left: number;
  top: number;
  placement: TooltipPlacement;
  arrowLeft: number;
}

const TOOLTIP_ID = 'cad-workshop-active-tooltip';
const SAFE_EDGE_PX = 10;
const OFFSET_FROM_TRIGGER_PX = 10;
const OPEN_DELAY_MS = 85;
const WARM_GRACE_MS = 280;
const EXIT_DURATION_MS = 105;

function parseAccent(value: string | null): TooltipAccent {
  if (value === 'copper' || value === 'danger' || value === 'sky') return value;
  return 'default';
}

function parsePreferredPos(value: string | null): TooltipPlacement | undefined {
  if (value === 'top' || value === 'bottom') return value;
  return undefined;
}

function resolveTooltipEl(target: EventTarget | null): HTMLElement | null {
  if (!(target instanceof Element)) return null;
  const el = target.closest('[data-cad-tooltip]');
  if (!(el instanceof HTMLElement)) return null;
  const text = el.getAttribute('data-cad-tooltip')?.trim();
  if (!text) return null;
  return el;
}

function computeTooltipCoords(
  triggerRect: DOMRect,
  tipWidth: number,
  tipHeight: number,
  preferredPos?: TooltipPlacement
): ComputedCoords {
  const vw = window.innerWidth;
  const vh = window.innerHeight;

  const spaceAbove = triggerRect.top - SAFE_EDGE_PX - OFFSET_FROM_TRIGGER_PX;
  const spaceBelow = vh - triggerRect.bottom - SAFE_EDGE_PX - OFFSET_FROM_TRIGGER_PX;

  let placement: TooltipPlacement;
  if (preferredPos === 'top') {
    placement = spaceAbove >= tipHeight || spaceAbove >= spaceBelow ? 'top' : 'bottom';
  } else if (preferredPos === 'bottom') {
    placement = spaceBelow >= tipHeight || spaceBelow >= spaceAbove ? 'bottom' : 'top';
  } else {
    placement = triggerRect.top > vh * 0.45 ? 'top' : 'bottom';
    if (placement === 'top' && spaceAbove < tipHeight && spaceBelow > spaceAbove) {
      placement = 'bottom';
    } else if (placement === 'bottom' && spaceBelow < tipHeight && spaceAbove > spaceBelow) {
      placement = 'top';
    }
  }

  const triggerCenterX = triggerRect.left + triggerRect.width / 2;
  const rawLeft = triggerCenterX - tipWidth / 2;
  const left = Math.max(SAFE_EDGE_PX, Math.min(vw - tipWidth - SAFE_EDGE_PX, rawLeft));

  const rawTop =
    placement === 'top'
      ? triggerRect.top - tipHeight - OFFSET_FROM_TRIGGER_PX
      : triggerRect.bottom + OFFSET_FROM_TRIGGER_PX;
  const top = Math.max(SAFE_EDGE_PX, Math.min(vh - tipHeight - SAFE_EDGE_PX, rawTop));

  const rawArrowLeft = triggerCenterX - left;
  const arrowLeft = Math.max(14, Math.min(Math.max(14, tipWidth - 14), rawArrowLeft));

  return { left: Math.round(left), top: Math.round(top), placement, arrowLeft: Math.round(arrowLeft) };
}

export const CadWorkshopTooltipLayer: React.FC = () => {
  const [payload, setPayload] = useState<TooltipPayload | null>(null);
  const [coords, setCoords] = useState<ComputedCoords | null>(null);
  const [phase, setPhase] = useState<'idle' | 'entering' | 'visible' | 'exiting'>('idle');
  const [isGliding, setIsGliding] = useState(false);

  const tooltipRef = useRef<HTMLDivElement | null>(null);
  const activeTriggerRef = useRef<HTMLElement | null>(null);
  const phaseRef = useRef<'idle' | 'entering' | 'visible' | 'exiting'>('idle');
  const openTimerRef = useRef<number | null>(null);
  const exitTimerRef = useRef<number | null>(null);
  const lastHideTimeRef = useRef<number>(0);

  const setPhaseSynced = (next: 'idle' | 'entering' | 'visible' | 'exiting') => {
    phaseRef.current = next;
    setPhase(next);
  };

  const clearTimers = () => {
    if (openTimerRef.current !== null) {
      window.clearTimeout(openTimerRef.current);
      openTimerRef.current = null;
    }
    if (exitTimerRef.current !== null) {
      window.clearTimeout(exitTimerRef.current);
      exitTimerRef.current = null;
    }
  };

  const detachAria = (el: HTMLElement | null) => {
    if (el && el.getAttribute('aria-describedby') === TOOLTIP_ID) {
      el.removeAttribute('aria-describedby');
    }
  };

  useEffect(() => {
    const showFor = (el: HTMLElement, immediate = false) => {
      const text = el.getAttribute('data-cad-tooltip')?.trim();
      if (!text) return;

      if (activeTriggerRef.current === el && exitTimerRef.current === null && phaseRef.current !== 'idle') {
        return;
      }

      clearTimers();
      detachAria(activeTriggerRef.current);
      activeTriggerRef.current = el;

      const currentPhase = phaseRef.current;
      const now = performance.now();
      const warm =
        immediate ||
        currentPhase === 'entering' ||
        currentPhase === 'visible' ||
        now - lastHideTimeRef.current < WARM_GRACE_MS;

      const commitShow = () => {
        if (activeTriggerRef.current !== el || !el.isConnected) return;
        const rect = el.getBoundingClientRect();
        if (rect.width === 0 && rect.height === 0) return;

        el.setAttribute('aria-describedby', TOOLTIP_ID);
        const alreadyShowing = phaseRef.current === 'entering' || phaseRef.current === 'visible';
        setIsGliding(warm && alreadyShowing);
        setPayload({
          text,
          shortcut: el.getAttribute('data-cad-shortcut')?.trim() || undefined,
          accent: parseAccent(el.getAttribute('data-cad-tooltip-accent')),
          preferredPos: parsePreferredPos(el.getAttribute('data-cad-tooltip-pos')),
          triggerRect: rect,
          triggerEl: el,
        });
        setPhaseSynced(warm && alreadyShowing ? 'visible' : 'entering');
      };

      if (warm) {
        commitShow();
      } else {
        openTimerRef.current = window.setTimeout(() => {
          openTimerRef.current = null;
          commitShow();
        }, OPEN_DELAY_MS);
      }
    };

    const hideNow = (immediate = false) => {
      if (openTimerRef.current !== null) {
        window.clearTimeout(openTimerRef.current);
        openTimerRef.current = null;
      }
      detachAria(activeTriggerRef.current);
      activeTriggerRef.current = null;

      if (immediate) {
        if (exitTimerRef.current !== null) {
          window.clearTimeout(exitTimerRef.current);
          exitTimerRef.current = null;
        }
        lastHideTimeRef.current = performance.now();
        setPhaseSynced('idle');
        setPayload(null);
        setCoords(null);
        setIsGliding(false);
        return;
      }

      if (phaseRef.current === 'idle') return;
      if (exitTimerRef.current !== null) window.clearTimeout(exitTimerRef.current);
      lastHideTimeRef.current = performance.now();
      setPhaseSynced('exiting');
      exitTimerRef.current = window.setTimeout(() => {
        exitTimerRef.current = null;
        setPhaseSynced('idle');
        setPayload(null);
        setCoords(null);
        setIsGliding(false);
      }, EXIT_DURATION_MS);
    };

    const handlePointerOver = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      const el = resolveTooltipEl(e.target);
      if (el) {
        showFor(el);
      }
    };

    const handlePointerOut = (e: PointerEvent) => {
      const current = resolveTooltipEl(e.target);
      if (!current) return;
      const next = resolveTooltipEl(e.relatedTarget);
      if (next === current) return;
      if (next) {
        showFor(next, true);
      } else {
        hideNow(false);
      }
    };

    const handleFocusIn = (e: FocusEvent) => {
      const el = resolveTooltipEl(e.target);
      if (el) showFor(el, true);
    };

    const handleFocusOut = (e: FocusEvent) => {
      const next = resolveTooltipEl(e.relatedTarget);
      if (next) {
        showFor(next, true);
      } else {
        hideNow(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        hideNow(true);
      }
    };

    const handleDismissInstant = () => {
      hideNow(true);
    };

    const handleResize = () => {
      const el = activeTriggerRef.current;
      if (!el || !el.isConnected) {
        hideNow(true);
        return;
      }
      const rect = el.getBoundingClientRect();
      setPayload((prev) => (prev ? { ...prev, triggerRect: rect } : null));
    };

    document.addEventListener('pointerover', handlePointerOver, true);
    document.addEventListener('pointerout', handlePointerOut, true);
    document.addEventListener('focusin', handleFocusIn, true);
    document.addEventListener('focusout', handleFocusOut, true);
    document.addEventListener('keydown', handleKeyDown, true);
    document.addEventListener('pointerdown', handleDismissInstant, true);
    window.addEventListener('scroll', handleDismissInstant, true);
    window.addEventListener('resize', handleResize);

    return () => {
      clearTimers();
      detachAria(activeTriggerRef.current);
      document.removeEventListener('pointerover', handlePointerOver, true);
      document.removeEventListener('pointerout', handlePointerOut, true);
      document.removeEventListener('focusin', handleFocusIn, true);
      document.removeEventListener('focusout', handleFocusOut, true);
      document.removeEventListener('keydown', handleKeyDown, true);
      document.removeEventListener('pointerdown', handleDismissInstant, true);
      window.removeEventListener('scroll', handleDismissInstant, true);
      window.removeEventListener('resize', handleResize);
    };
  }, []);

  useLayoutEffect(() => {
    if (!payload || !tooltipRef.current) return;
    const tipRect = tooltipRef.current.getBoundingClientRect();
    const next = computeTooltipCoords(
      payload.triggerRect,
      tipRect.width || 160,
      tipRect.height || 34,
      payload.preferredPos
    );
    setCoords(next);
  }, [payload]);

  if (phase === 'idle' || !payload) return null;

  const placement: TooltipPlacement = coords?.placement ?? payload.preferredPos ?? 'top';
  const accentClass =
    payload.accent === 'copper'
      ? 'cad-tooltip-accent-copper'
      : payload.accent === 'danger'
      ? 'cad-tooltip-accent-danger'
      : payload.accent === 'sky'
      ? 'cad-tooltip-accent-sky'
      : '';

  const animClass =
    phase === 'exiting'
      ? 'cad-workshop-tooltip-exit'
      : isGliding
      ? 'cad-workshop-tooltip-glide'
      : placement === 'top'
      ? 'cad-workshop-tooltip-enter-top'
      : 'cad-workshop-tooltip-enter-bottom';

  return (
    <div
      ref={tooltipRef}
      id={TOOLTIP_ID}
      role="tooltip"
      dir="rtl"
      data-placement={placement}
      style={{
        left: coords ? `${coords.left}px` : '-9999px',
        top: coords ? `${coords.top}px` : '-9999px',
        visibility: coords ? 'visible' : 'hidden',
      }}
      className={`cad-elevated-overlay cad-workshop-tooltip ${accentClass} ${animClass}`}
    >
      <span className="cad-workshop-tooltip-text">{payload.text}</span>
      {payload.shortcut && (
        <kbd dir="ltr" className="cad-workshop-kbd">
          {payload.shortcut}
        </kbd>
      )}
      <span
        aria-hidden="true"
        style={{ left: coords ? `${coords.arrowLeft}px` : '50%' }}
        className="cad-workshop-tooltip-arrow"
      />
    </div>
  );
};
