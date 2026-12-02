"use client";

import { useEffect, useRef, useState } from "react";
import { formatNaira } from "@/lib/format-money";
import type { GiftCatalogItem } from "@/lib/gifts/types";
import { GiftArt, kindLabel, makerLabel } from "./gift-picker";
import { AMBER, CARD, CARD_INK, CARD_MUTED, FOREST, MINT, TILE } from "./look";

/*
 * Phones: the gifts as a springy stack of big cards instead of a grid of
 * small ones. One gift fills the screen at a time, with its photo large
 * enough to want; swipe left for the next, right to go back, tap to pick.
 * The two cards behind peek out, so there's always a sense of "more".
 * Chosen on 2 Dec 2026 from Framer's Elastic Card Stack (the idea,
 * rebuilt here; no Framer code).
 *
 * Swiping isn't liking or disliking: it only moves through the list, so
 * nothing is lost by swiping past. Arrow buttons do the same for anyone
 * who doesn't swipe, and "See all" switches to the grid.
 */

const SWIPE_DISTANCE = 80;
const FLING_MS = 220;

export function GiftStack({
  items,
  city,
  selectedId,
  onSelect,
}: {
  items: GiftCatalogItem[];
  city: string | null;
  selectedId: string | null;
  onSelect: (gift: GiftCatalogItem) => void;
}) {
  const [index, setIndex] = useState(0);
  const topRef = useRef<HTMLDivElement | null>(null);
  const drag = useRef<{ x: number; y: number; dx: number; moved: boolean; id: number } | null>(null);
  const busy = useRef(false);
  /** Set by a swipe that just ended, so the click that follows it isn't a pick. */
  const swiped = useRef(false);
  const count = items.length;

  const reduced = () =>
    typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const setTop = (dx: number, animate: boolean) => {
    const el = topRef.current;
    if (!el) return;
    el.style.transition = animate ? `transform ${FLING_MS}ms cubic-bezier(.2,.8,.2,1)` : "none";
    el.style.transform = `translateX(${dx}px) rotate(${dx / 18}deg)`;
  };

  // A new top card always starts centred.
  useEffect(() => {
    const el = topRef.current;
    if (!el) return;
    el.style.transition = "none";
    el.style.transform = "translateX(0px) rotate(0deg)";
  }, [index]);

  const go = (dir: 1 | -1) => {
    if (busy.current || count < 2) return;
    if (reduced()) {
      setIndex((i) => (i + dir + count) % count);
      return;
    }
    busy.current = true;
    setTop(dir === 1 ? -window.innerWidth : window.innerWidth, true);
    window.setTimeout(() => {
      setIndex((i) => (i + dir + count) % count);
      busy.current = false;
    }, FLING_MS);
  };

  if (count === 0) return null;
  const visible = [0, 1, 2].filter((k) => k < count).map((k) => items[(index + k) % count]);

  return (
    <div className="flex flex-col items-center gap-4">
      {/* The top card sits in the flow and sets the height; the two behind
          are absolute under it, so there's no dead space on any phone width. */}
      <div className="relative w-full max-w-[360px] pb-8" role="group" aria-roledescription="carousel" aria-label="Gifts">
        {visible
          .map((item, k) => ({ item, k }))
          .reverse()
          .map(({ item, k }) => {
            const selected = item.id === selectedId;
            const isTop = k === 0;
            return (
              <div
                key={`${item.id}-${k}`}
                ref={isTop ? topRef : undefined}
                aria-hidden={!isTop}
                className={isTop ? "relative touch-pan-y" : "pointer-events-none absolute inset-x-0 top-0"}
                style={{
                  // The cards behind sit lower, smaller and slightly turned.
                  transform: isTop ? undefined : `translateY(${k * 16}px) scale(${1 - k * 0.06}) rotate(${k % 2 ? 3 : -3}deg)`,
                  transition: isTop ? undefined : "transform 260ms cubic-bezier(.2,.8,.2,1)",
                  zIndex: 10 - k,
                }}
                onPointerDown={
                  isTop
                    ? (e) => {
                        drag.current = { x: e.clientX, y: e.clientY, dx: 0, moved: false, id: e.pointerId };
                      }
                    : undefined
                }
                onPointerMove={
                  isTop
                    ? (e) => {
                        const d = drag.current;
                        if (!d || busy.current) return;
                        const dx = e.clientX - d.x;
                        // Only take over once the drag is clearly sideways, so vertical scrolling still works.
                        if (!d.moved && Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(e.clientY - d.y)) {
                          d.moved = true;
                          e.currentTarget.setPointerCapture(d.id);
                        }
                        if (d.moved) {
                          d.dx = dx;
                          setTop(dx, false);
                        }
                      }
                    : undefined
                }
                onPointerUp={
                  isTop
                    ? () => {
                        const d = drag.current;
                        drag.current = null;
                        if (!d || !d.moved) return; // a tap: the button inside handles it
                        swiped.current = true;
                        window.setTimeout(() => (swiped.current = false), 0);
                        if (d.dx <= -SWIPE_DISTANCE) go(1);
                        else if (d.dx >= SWIPE_DISTANCE) go(-1);
                        else setTop(0, true); // springs back
                      }
                    : undefined
                }
                onPointerCancel={
                  isTop
                    ? () => {
                        drag.current = null;
                        setTop(0, true);
                      }
                    : undefined
                }
              >
                <button
                  type="button"
                  tabIndex={isTop ? 0 : -1}
                  onClick={(e) => {
                    // A swipe that ends over the card isn't a tap.
                    if (swiped.current) e.preventDefault();
                    else onSelect(item);
                  }}
                  aria-pressed={selected}
                  className="flex w-full flex-col overflow-hidden rounded-[30px] p-3 text-left"
                  style={{
                    background: selected ? FOREST : CARD,
                    color: selected ? "#FFFFFF" : CARD_INK,
                    boxShadow: selected
                      ? `0 0 0 4px ${AMBER}, 0 22px 40px rgba(0,0,0,0.4)`
                      : "0 18px 36px rgba(0,0,0,0.35)",
                  }}
                >
                  <GiftArt item={item} className="aspect-[4/3] w-full rounded-[22px]" large />
                  <span className="flex flex-col gap-1 px-2 pt-3 pb-1">
                    <span className="text-xs font-bold" style={{ color: selected ? MINT : CARD_MUTED }}>
                      {makerLabel(item, city)} · {kindLabel(item)}
                    </span>
                    <span className="font-display line-clamp-2 text-[28px] leading-[1.02]">{item.name}</span>
                    <span className="flex items-baseline justify-between pt-1">
                      <span className="font-display text-[26px]" style={{ color: selected ? AMBER : CARD_INK }}>
                        {formatNaira(item.totalPrice)}
                      </span>
                      <span
                        className="rounded-full px-3 py-1.5 text-sm font-bold"
                        style={{ background: selected ? AMBER : TILE, color: selected ? FOREST : "#FFFFFF" }}
                      >
                        {selected ? "Picked" : "Tap to pick"}
                      </span>
                    </span>
                  </span>
                </button>
              </div>
            );
          })}
      </div>

      {count > 1 && (
        <div className="flex items-center gap-5">
          <ArrowButton label="Previous gift" onClick={() => go(-1)} flip />
          <span className="min-w-14 text-center text-sm font-bold" style={{ color: MINT }} aria-live="polite">
            {index + 1} / {count}
          </span>
          <ArrowButton label="Next gift" onClick={() => go(1)} />
        </div>
      )}
    </div>
  );
}

function ArrowButton({ label, onClick, flip = false }: { label: string; onClick: () => void; flip?: boolean }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="flex size-12 items-center justify-center rounded-full transition-transform active:scale-90"
      style={{ background: TILE }}
    >
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ transform: flip ? "scaleX(-1)" : undefined }}>
        <path d="M9 6l6 6-6 6" />
      </svg>
    </button>
  );
}
