"use client";

import Link from "next/link";
import { useId, type ReactNode } from "react";
import { BrandLogo } from "@/components/brand-logo";

/*
 * The send flow's look, "Party after dark" in the logo's colours: an
 * amber band across the top that drips into a deep forest night, white
 * gift cards that break out of their frames, and chunky rounded
 * headings (Baloo 2, see the consumer layout).
 *
 * Literal hex here for the pieces that sit on amber or on white cards,
 * where the theme's night roles don't apply. Every text pairing is WCAG
 * AA or better: forest on amber 5.7:1, ink on white 15:1, muted on
 * white 5.9:1, mint on night 12:1.
 */
export const NIGHT = "#022A1B";
export const TILE = "#0B5A3A";
export const AMBER = "#F9A602";
export const SUN = "#FFD36B";
export const FOREST = "#03432A";
export const MINT = "#DCF0E3";
export const CARD = "#FFFFFF";
export const CARD_INK = "#14281D";
export const CARD_MUTED = "#4A6B58";
export const LINE = "rgba(220, 240, 227, 0.18)";

/**
 * Full-bleed night page. The theme wrapper pads for the notch and home
 * bar; this bleeds through that padding so the amber runs to the top
 * edge on phones.
 */
export function PartyScreen({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={`flex min-h-dvh flex-col ${className}`}
      style={{
        background: NIGHT,
        color: "#FFFFFF",
        marginTop: "calc(-1 * env(safe-area-inset-top, 0px))",
        paddingTop: "env(safe-area-inset-top, 0px)",
        marginBottom: "calc(-1 * env(safe-area-inset-bottom, 0px))",
      }}
    >
      {children}
    </div>
  );
}

/**
 * The amber band. Its bottom edge drips (an SVG pattern, so it tiles at
 * any width without stretching the drips into ovals).
 */
export function Band({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div className="relative" style={{ color: FOREST }}>
      <div className={className} style={{ background: AMBER, paddingTop: "env(safe-area-inset-top, 0px)" }}>
        {children}
      </div>
      <Drips />
    </div>
  );
}

function Drips() {
  // useId gives ":r1:"-style ids; colons break url(#…) references.
  const id = `drips-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  return (
    <svg aria-hidden="true" className="pointer-events-none block h-9 w-full" preserveAspectRatio="none">
      <defs>
        <pattern id={id} width="138" height="36" patternUnits="userSpaceOnUse">
          <rect width="138" height="10" fill={AMBER} />
          <path d="M14 9 V22 A9 9 0 0 0 32 22 V9 Z" fill={AMBER} />
          <path d="M60 9 V14 A7 7 0 0 0 74 14 V9 Z" fill={AMBER} />
          <path d="M102 9 V27 A8 8 0 0 0 118 27 V9 Z" fill={AMBER} />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#${id})`} />
    </svg>
  );
}

/** Logo, "For companies" and the step, in forest green on the amber band. */
export function BandHeader({
  companiesOpen,
  logoHref = "/",
  middle,
  step = 1,
  confirmLeave = false,
}: {
  companiesOpen: boolean;
  logoHref?: string;
  /** Laptops only: something for the middle of the row (the gift list puts the city here). */
  middle?: ReactNode;
  /** Which of the three steps this is: gift, message, pay. */
  step?: 1 | 2 | 3;
  /** Past step 1 the logo asks first, so a stray tap can't throw away a draft. */
  confirmLeave?: boolean;
}) {
  return (
    <header className="flex items-center justify-between gap-3">
      <span
        onClickCapture={
          confirmLeave
            ? (e) => {
                if (!window.confirm("Leave this gift? What you've written won't be saved.")) e.preventDefault();
              }
            : undefined
        }
      >
        <BrandLogo size="sm" href={logoHref} onAmber />
      </span>
      {middle && <div className="hidden lg:block">{middle}</div>}
      <div className="flex items-center gap-3 text-sm font-bold whitespace-nowrap" style={{ color: FOREST }}>
        {companiesOpen && (
          <Link href="/company/start" className="underline-offset-4 hover:underline">
            For companies
          </Link>
        )}
        <StepDots step={step} />
      </div>
    </header>
  );
}

/** Three short bars: pick a gift, the message, then pay. */
export function StepDots({ step }: { step: 1 | 2 | 3 }) {
  return (
    <span role="img" aria-label={`Step ${step} of 3`} className="flex w-20 gap-1.5">
      {[1, 2, 3].map((n) => (
        <span
          key={n}
          className="h-1.5 flex-1 rounded-full"
          style={{ background: n <= step ? FOREST : "rgba(3, 67, 42, 0.25)" }}
        />
      ))}
    </span>
  );
}

/** The night area under the band, where the choices and forms live. */
export function Stage({
  children,
  labelledBy,
  className = "",
  innerClassName = "max-w-[440px]",
}: {
  children: ReactNode;
  labelledBy?: string;
  className?: string;
  innerClassName?: string;
}) {
  return (
    <section
      aria-labelledby={labelledBy}
      className={`flex grow flex-col px-5 pt-4 ${className}`}
      style={{ paddingBottom: "calc(2rem + env(safe-area-inset-bottom, 0px))" }}
    >
      <div className={`mx-auto flex w-full grow flex-col ${innerClassName}`}>{children}</div>
    </section>
  );
}

/** A forest pill on the band: "Akure · Change". */
export function BandPill({ children }: { children: ReactNode }) {
  return (
    <span
      className="inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-bold"
      style={{ background: FOREST, color: "#FFFFFF" }}
    >
      {children}
    </span>
  );
}

/**
 * The open gift box with the lid flaps up, drawn rather than
 * photographed. Pure SVG: no image request, sharp at any size.
 */
export function GiftBox({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 300 190" aria-hidden="true" className={className}>
      <path d="M30 70 L270 70 L254 186 L46 186 Z" fill={AMBER} />
      <path d="M30 70 L270 70 L265 84 L35 84 Z" fill="#C98500" />
      <path d="M139 70 L161 70 L159 186 L141 186 Z" fill={FOREST} />
      <path d="M30 70 L4 34 L128 50 L150 70 Z" fill={SUN} />
      <path d="M270 70 L296 34 L172 50 L150 70 Z" fill={SUN} />
    </svg>
  );
}

/** A four-point sparkle for the confetti around the box. */
export function Sparkle({ className = "", color = SUN }: { className?: string; color?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className}>
      <path d="M12 1 L14.6 9.4 L23 12 L14.6 14.6 L12 23 L9.4 14.6 L1 12 L9.4 9.4 Z" fill={color} />
    </svg>
  );
}

export function Arrow({ color }: { color: string }) {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth="2.2"
      strokeLinecap="round"
      aria-hidden="true"
      className="shrink-0"
    >
      <path d="M5 12h14M13 6l6 6-6 6" />
    </svg>
  );
}
