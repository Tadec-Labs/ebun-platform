"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/*
 * Peel to reveal: the gift sits under an amber sticker whose corner is
 * already lifting. The recipient drags (from anywhere on it) and the
 * sticker peels back along a real fold line, showing its paler back;
 * let go past a third and it peels off on its own, short of that it
 * settles back. Chosen on 2 Dec 2026 over the scratch card, as a fresher
 * and more tactile "unwrapping".
 *
 * Same contract as ScratchPanel: `children` render underneath, the
 * sticker is a visual flourish rather than an access gate, and an
 * always-visible button opens it without the gesture (there's no
 * keyboard equivalent of a drag).
 *
 * The geometry, all in the panel's own pixels:
 *   C = the bottom-right corner, P = where the corner has been dragged to.
 *   The fold is the perpendicular bisector of C→P. The part of the sticker
 *   on C's side of the fold is cut away (clip-path on the sticker) and
 *   drawn again mirrored across the fold (the flap, i.e. the back of the
 *   sticker). Pointer moves write clip-paths straight to the DOM, so a
 *   drag doesn't re-render React at 60fps.
 */

type Pt = { x: number; y: number };

interface PeelPanelProps {
  className?: string;
  /** Share of the sticker (0..1) that must be peeled before letting go finishes it. */
  revealThreshold?: number;
  onRevealed: () => void;
  children: React.ReactNode;
  fallbackLabel?: string;
}

const AMBER = "#F9A602";
const FOREST = "#03432A";
/** Where the corner rests before anyone touches it: a small, inviting curl. */
const REST_CURL = 34;

function clipToHalfPlane(poly: Pt[], m: Pt, n: Pt, keepPeeled: boolean): Pt[] {
  // Sutherland–Hodgman against one edge: (X − M)·n ≤ 0 is still stuck down.
  const side = (p: Pt) => (p.x - m.x) * n.x + (p.y - m.y) * n.y;
  const inside = (p: Pt) => (keepPeeled ? side(p) > 0 : side(p) <= 0);
  const out: Pt[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const ia = inside(a);
    const ib = inside(b);
    if (ia) out.push(a);
    if (ia !== ib) {
      const sa = side(a);
      const t = sa / (sa - side(b));
      out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    }
  }
  return out;
}

function area(poly: Pt[]): number {
  let s = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    s += a.x * b.y - b.x * a.y;
  }
  return Math.abs(s) / 2;
}

const toClip = (poly: Pt[]) =>
  poly.length < 3 ? "polygon(0 0, 0 0, 0 0)" : `polygon(${poly.map((p) => `${p.x}px ${p.y}px`).join(", ")})`;

export function PeelPanel({
  className,
  revealThreshold = 0.33,
  onRevealed,
  children,
  fallbackLabel = "Open it without peeling",
}: PeelPanelProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const stickerRef = useRef<HTMLDivElement | null>(null);
  const flapRef = useRef<HTMLDivElement | null>(null);
  const size = useRef({ w: 0, h: 0 });
  const corner = useRef<Pt>({ x: 0, y: 0 });
  const current = useRef<Pt>({ x: 0, y: 0 });
  const dragStart = useRef<{ pointer: Pt; at: Pt } | null>(null);
  const anim = useRef<number | null>(null);
  const revealedRef = useRef(false);
  const touched = useRef(false);
  const [gone, setGone] = useState(false);

  const reducedMotion = () =>
    typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /** Draw the peel with the corner at p; returns the share peeled. */
  const draw = useCallback((p: Pt): number => {
    current.current = p;
    const { w, h } = size.current;
    const sticker = stickerRef.current;
    const flap = flapRef.current;
    if (!sticker || !flap || w === 0) return 0;
    const c = corner.current;
    const dx = c.x - p.x;
    const dy = c.y - p.y;
    const len = Math.hypot(dx, dy);
    const rect: Pt[] = [
      { x: 0, y: 0 },
      { x: w, y: 0 },
      { x: w, y: h },
      { x: 0, y: h },
    ];
    if (len < 1) {
      sticker.style.clipPath = toClip(rect);
      flap.style.clipPath = toClip([]);
      return 0;
    }
    const n = { x: dx / len, y: dy / len };
    const m = { x: (c.x + p.x) / 2, y: (c.y + p.y) / 2 };
    const stuck = clipToHalfPlane(rect, m, n, false);
    const peeled = clipToHalfPlane(rect, m, n, true);
    const mirrored = peeled.map((q) => {
      const d = (q.x - m.x) * n.x + (q.y - m.y) * n.y;
      return { x: q.x - 2 * d * n.x, y: q.y - 2 * d * n.y };
    });
    sticker.style.clipPath = toClip(stuck);
    flap.style.clipPath = toClip(mirrored);
    // The back of the sticker is lit along the fold, darker at its tip.
    const angle = (Math.atan2(n.y, n.x) * 180) / Math.PI + 90;
    flap.style.background = `linear-gradient(${angle}deg, #FFF6DD 0%, #FFE3A0 55%, #F2C25A 100%)`;
    return area(peeled) / (w * h);
  }, []);

  const animateTo = useCallback(
    (target: Pt, ms: number, done?: () => void) => {
      if (anim.current) cancelAnimationFrame(anim.current);
      const from = { ...current.current };
      if (reducedMotion() || ms === 0) {
        draw(target);
        done?.();
        return;
      }
      const start = performance.now();
      const step = (now: number) => {
        const t = Math.min(1, (now - start) / ms);
        const e = 1 - Math.pow(1 - t, 3); // ease-out
        draw({ x: from.x + (target.x - from.x) * e, y: from.y + (target.y - from.y) * e });
        if (t < 1) anim.current = requestAnimationFrame(step);
        else {
          anim.current = null;
          done?.();
        }
      };
      anim.current = requestAnimationFrame(step);
    },
    [draw],
  );

  const rest = useCallback((): Pt => {
    const c = corner.current;
    return { x: c.x - REST_CURL, y: c.y - REST_CURL };
  }, []);

  const finish = useCallback(() => {
    if (revealedRef.current) return;
    revealedRef.current = true;
    const { w, h } = size.current;
    // Peel it right off, past the top-left corner.
    animateTo({ x: -w * 0.9, y: -h * 0.9 }, 520, () => {
      setGone(true);
      onRevealed();
    });
  }, [animateTo, onRevealed]);

  // Measure, and keep the geometry right when the phone rotates.
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const measure = () => {
      const r = el.getBoundingClientRect();
      size.current = { w: r.width, h: r.height };
      corner.current = { x: r.width, y: r.height };
      if (!revealedRef.current && !dragStart.current) draw(rest());
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [draw, rest]);

  // A gentle "pick me" wobble of the curled corner until it's touched.
  useEffect(() => {
    if (reducedMotion()) return;
    let raf = 0;
    const t0 = performance.now();
    const tick = (now: number) => {
      if (touched.current || revealedRef.current) return;
      const k = REST_CURL + 10 * Math.max(0, Math.sin((now - t0) / 380)) * (Math.sin((now - t0) / 1900) > 0.3 ? 1 : 0);
      const c = corner.current;
      draw({ x: c.x - k, y: c.y - k });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [draw]);

  useEffect(() => () => {
    if (anim.current) cancelAnimationFrame(anim.current);
  }, []);

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (revealedRef.current) return;
    touched.current = true;
    if (anim.current) cancelAnimationFrame(anim.current);
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStart.current = { pointer: { x: e.clientX, y: e.clientY }, at: { ...current.current } };
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const s = dragStart.current;
    if (!s || revealedRef.current) return;
    // The corner follows the finger, from wherever the drag began.
    const p = {
      x: s.at.x + (e.clientX - s.pointer.x) * 1.15,
      y: s.at.y + (e.clientY - s.pointer.y) * 1.15,
    };
    const { w, h } = size.current;
    draw({ x: Math.min(p.x, w - 1), y: Math.min(p.y, h - 1) });
  };

  const onPointerUp = () => {
    if (!dragStart.current) return;
    dragStart.current = null;
    if (revealedRef.current) return;
    const { w, h } = size.current;
    const c = corner.current;
    const p = current.current;
    const m = { x: (c.x + p.x) / 2, y: (c.y + p.y) / 2 };
    const len = Math.hypot(c.x - p.x, c.y - p.y) || 1;
    const share = area(
      clipToHalfPlane(
        [
          { x: 0, y: 0 },
          { x: w, y: 0 },
          { x: w, y: h },
          { x: 0, y: h },
        ],
        m,
        { x: (c.x - p.x) / len, y: (c.y - p.y) / len },
        true,
      ),
    ) / (w * h);
    if (share >= revealThreshold) finish();
    else animateTo(rest(), 380); // settles back, still curled
  };

  return (
    <div ref={containerRef} className={`relative ${className ?? ""}`}>
      <div className="absolute inset-0">{children}</div>
      {!gone && (
        <>
          <div
            ref={stickerRef}
            aria-hidden="true"
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            className="absolute inset-0 flex cursor-grab touch-none flex-col items-center justify-center gap-3 select-none active:cursor-grabbing"
            style={{
              background: `radial-gradient(circle at 20% 20%, rgba(255,255,255,0.35) 0 2px, transparent 3px) 0 0 / 26px 26px, ${AMBER}`,
            }}
          >
            <span
              className="flex size-20 items-center justify-center rounded-full"
              style={{ background: FOREST, boxShadow: "0 10px 24px rgba(0,0,0,0.25)" }}
            >
              <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke={AMBER} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3.5" y="9" width="17" height="11.5" rx="2" />
                <path d="M2.5 9h19M12 9v11.5M12 9C9 9 6.5 7.5 7.5 5.5S11 5 12 9Zm0 0c3 0 5.5-1.5 4.5-3.5S13 5 12 9Z" />
              </svg>
            </span>
            <span className="font-display text-[30px] leading-none" style={{ color: FOREST }}>
              Peel to open
            </span>
          </div>
          {/* The flap: the sticker's back, drawn where the peeled part folds to. */}
          <div className="pointer-events-none absolute inset-0" style={{ filter: "drop-shadow(-6px 8px 10px rgba(0,0,0,0.28))" }}>
            <div ref={flapRef} className="absolute inset-0" />
          </div>
          <button
            type="button"
            onClick={finish}
            className="absolute bottom-4 left-1/2 z-10 -translate-x-1/2 rounded-full px-3 py-1.5 text-xs font-bold underline underline-offset-4"
            style={{ color: FOREST, background: "rgba(255,255,255,0.55)" }}
          >
            {fallbackLabel}
          </button>
        </>
      )}
    </div>
  );
}
