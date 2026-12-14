"use client";

import Link from "next/link";
import type { ReactNode } from "react";

/*
 * The send flow's look, "Same Paper" (chosen 14 Dec 2026): the website's
 * cream paper and deep forest type carried into the app, so the site,
 * the partner sign-up and the app read as one product. One headline and
 * one forest button per screen; colour comes from pastel tiles and the
 * gift stickers, never from big blocks.
 *
 * Contrast (all WCAG AA or better): forest on cream 10.1:1, forest on
 * white 10.6:1, MUTED on cream 4.9:1, white on forest 10.6:1, forest on
 * ACCENT (mint) 7.6:1.
 */
export const PAPER = "#FCFAF4";
export const FOREST = "#03432A";
export const FOREST_DARK = "#022E1D";
export const MUTED = "#5A7A6C";
export const LINE = "#DCE5DE";
export const CARD = "#FFFFFF";
export const CARD_INK = "#03432A";
/** Mint: selected states and ticks, always with forest on it. */
export const ACCENT = "#7EE3A0";
/** Light text on the forest (selected) card. */
export const ON_FOREST_MUTED = "#CDEBD8";
export const PASTEL = {
  pink: "#FBD9E1",
  lilac: "#E4DBFB",
  blue: "#D9EAFB",
  peach: "#FFE3C9",
  mint: "#DDF3E2",
  butter: "#FFF0C2",
} as const;
/** The website's amber: tiny accents only (the logo's "ebun"). */
export const AMBER = "#F9A602";

/**
 * The whole page. The send layout already runs the cream under the notch
 * and the home bar (see send/layout.tsx); this is the column inside it.
 */
export function Screen({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div className={`flex min-h-dvh flex-col ${className}`} style={{ background: PAPER, color: FOREST }}>
      {children}
    </div>
  );
}

/** The website's wordmark: "send" in white, "ebun" in amber, on a forest chip. */
export function Wordmark({ href = "/" }: { href?: string | null }) {
  const chip = (
    <span
      className="font-display inline-flex items-center rounded-[10px] px-[10px] pt-[6px] pb-[7px] text-[16px] leading-none tracking-[-0.04em]"
      style={{ background: FOREST, color: "#FFFFFF" }}
    >
      send<span style={{ color: AMBER }}>ebun</span>
    </span>
  );
  if (!href) return chip;
  return (
    <Link
      href={href}
      aria-label={href.startsWith("http") ? "SendEbun website" : "SendEbun home"}
      className="inline-flex min-h-11 items-center"
    >
      {chip}
    </Link>
  );
}

/**
 * The top row on every send screen: the wordmark, then either the
 * Personal / For business switch (the first screen) or the step.
 */
export function AppHeader({
  companiesOpen,
  logoHref = "/",
  middle,
  step = 1,
  showSwitch = false,
  confirmLeave = false,
}: {
  companiesOpen: boolean;
  logoHref?: string;
  /** Laptops only: something for the middle of the row (the gift list puts the city here). */
  middle?: ReactNode;
  /** Which of the three steps this is: gift, message, pay. */
  step?: 1 | 2 | 3;
  /** The front door shows Personal / For business instead of the step. */
  showSwitch?: boolean;
  /** Past step 1 the logo asks first, so a stray tap can't throw away a draft. */
  confirmLeave?: boolean;
}) {
  return (
    <header className="flex min-h-11 items-center justify-between gap-3">
      <span
        onClickCapture={
          confirmLeave
            ? (e) => {
                if (!window.confirm("Leave this gift? What you've written won't be saved.")) e.preventDefault();
              }
            : undefined
        }
      >
        <Wordmark href={logoHref} />
      </span>
      {middle && <div className="hidden lg:block">{middle}</div>}
      {showSwitch ? (
        companiesOpen ? <AudienceSwitch /> : null
      ) : (
        <StepDots step={step} />
      )}
    </header>
  );
}

/**
 * Personal / For business, as on the website. The current side is a
 * label; the other side is a link to it, styled as the other half of the
 * switch. Also used on the company front door, with "business" current.
 */
export function AudienceSwitch({ current = "personal" }: { current?: "personal" | "business" }) {
  const on = { background: FOREST, color: "#FFFFFF" };
  const off = { color: "#2E5A47" };
  const cls = "font-display inline-flex h-9 items-center rounded-full px-3.5 text-[13px] tracking-[-0.01em] whitespace-nowrap";
  return (
    <nav
      aria-label="Who are you sending for?"
      className="inline-flex gap-0.5 rounded-full p-1"
      style={{ background: CARD, boxShadow: `0 0 0 1.5px ${LINE}` }}
    >
      {current === "personal" ? (
        <span aria-current="page" className={cls} style={on}>
          Personal
        </span>
      ) : (
        <Link href="/send" className={`${cls} hover:underline`} style={off}>
          Personal
        </Link>
      )}
      {current === "business" ? (
        <span aria-current="page" className={cls} style={on}>
          For business
        </span>
      ) : (
        <Link href="/company/start" className={`${cls} hover:underline`} style={off}>
          For business
        </Link>
      )}
    </nav>
  );
}

/** Three short bars: pick a gift, the message, then pay. */
export function StepDots({ step }: { step: 1 | 2 | 3 }) {
  return (
    <span className="flex items-center gap-2.5">
      <span className="text-[13px] font-semibold" style={{ color: MUTED }}>
        Step {step} of 3
      </span>
      <span aria-hidden="true" className="flex w-16 gap-1">
        {[1, 2, 3].map((n) => (
          <span
            key={n}
            className="h-1.5 flex-1 rounded-full"
            style={{ background: n <= step ? FOREST : "rgba(3, 67, 42, 0.16)" }}
          />
        ))}
      </span>
    </span>
  );
}

/** The area under the header, where the choices and forms live. */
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

/** A white pill with a hairline: "Abuja · Change". */
export function Pill({ children }: { children: ReactNode }) {
  return (
    <span
      className="inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-sm font-bold"
      style={{ background: CARD, color: FOREST, boxShadow: `0 0 0 1.5px ${LINE}` }}
    >
      {children}
    </span>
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

export function Chevron({ color = FOREST }: { color?: string }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0">
      <path d="M9 6l6 6-6 6" />
    </svg>
  );
}

/** A mint tick, for the short promises under a choice. */
export function Tick() {
  return (
    <span aria-hidden="true" className="flex size-5 shrink-0 items-center justify-center rounded-full" style={{ background: ACCENT }}>
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke={FOREST} strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round">
        <path d="M5 12.5l4.5 4.5L19 7.5" />
      </svg>
    </span>
  );
}
