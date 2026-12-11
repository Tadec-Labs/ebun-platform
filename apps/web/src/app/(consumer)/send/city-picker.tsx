"use client";

import Link from "next/link";
import { useMemo, useState, useSyncExternalStore } from "react";
import { OtherWays } from "@/components/other-ways";
import { PolicyLinks } from "@/components/policy-links";
import { track } from "@/lib/analytics";
import { matchCity, requestCity, type City } from "@/lib/cities/cities";
import { readRecent, recentSnapshot } from "@/lib/recent";
import { LANDING_URL } from "@/lib/site-links";
import { AMBER, Arrow, Band, BandHeader, BandPill, FOREST, GiftBox, MINT, PartyScreen, Sparkle, Stage, SUN, TILE } from "./look";

/**
 * "Where are they?" — asked before any gift is shown.
 *
 * One tap, and it earns its place: every gift on the next screen can
 * actually reach that city, so nobody pays for an Akure spa day for
 * someone in Lagos.
 *
 * The amber band and the night below it (see ./look): the question and
 * an open gift box first, then the cities as big amber buttons. From lg
 * (1024px) up the two halves sit side by side, so a laptop doesn't get
 * a 440px strip floating in empty space.
 *
 * It is also the app's front door ("/" redirects here), so it carries
 * what the old "Who's it for?" launcher did: events and team gifting
 * under "More ways", and "Continue" for things started on this phone.
 */
export function CityScreen({
  cities,
  failed = false,
  hasNationwide = false,
  companiesOpen,
  eventsOpen = false,
  partnersOpen = false,
  lastCity = null,
  onChoose,
  onElsewhere,
}: {
  cities: City[];
  /** The city list didn't load: say so, rather than offering only "Anywhere else". */
  failed?: boolean;
  /** Airtime, data or power are on sale: they reach anyone, so say so up front. */
  hasNationwide?: boolean;
  /** /company/start is open (CORPORATE_SELF_SERVE). */
  companiesOpen: boolean;
  /** /events/new is open (EVENTS). */
  eventsOpen?: boolean;
  partnersOpen?: boolean;
  /**
   * The city picked last time on this phone. Marked, never pre-selected:
   * the city belongs to whoever receives the gift, and that changes
   * from one gift to the next.
   */
  lastCity?: string | null;
  onChoose: (city: City) => void;
  onElsewhere: () => void;
}) {
  return (
    <PartyScreen>
      {/* The front door's way out is the main site, as the launcher's was. */}
      <Band className="px-5 pt-4 pb-1 lg:px-12">
        <div className="mx-auto w-full max-w-[1328px]">
          <BandHeader companiesOpen={companiesOpen} logoHref={LANDING_URL} />
        </div>
      </Band>

      <div className="mx-auto grid w-full max-w-[1328px] grow lg:grid-cols-2 lg:items-center lg:gap-16 lg:px-12">
        <div className="flex flex-col px-5 lg:px-0">
          <p className="pt-2 text-[15px] font-bold" style={{ color: SUN }}>
            Gift like you&rsquo;re there
          </p>
          <h1 id="city-heading" className="font-display pt-1 text-[60px] leading-[0.9] lg:text-[96px]">
            Where are <em>they?</em>
          </h1>
          <BurstArt />
        </div>

        <Stage labelledBy="city-heading" className="lg:px-0" innerClassName="max-w-[440px] lg:max-w-[480px]">
          {failed ? (
            <div className="flex flex-col items-start gap-4 py-2">
              <p className="text-[15px] leading-relaxed" style={{ color: MINT }}>
                We couldn&rsquo;t load the cities we deliver to. Check your connection and try again.
              </p>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="min-h-12 px-6 text-base"
                style={{ background: "var(--action)", color: "var(--ink)" }}
              >
                Try again
              </button>
            </div>
          ) : (
            <ul className="flex flex-col gap-3">
              {cities.map((city) => (
                <li key={city.slug}>
                  <button
                    type="button"
                    onClick={() => onChoose(city)}
                    className="flex min-h-[72px] w-full items-center gap-3 rounded-full px-6 text-left transition-transform hover:-translate-y-px active:scale-[0.99]"
                    style={{ background: AMBER, color: FOREST }}
                  >
                    <span className="flex min-w-0 grow items-baseline gap-2.5">
                      <span className="font-display text-[32px] leading-none">{city.name}</span>
                      {city.state && <span className="text-sm font-bold">{city.state}</span>}
                      {city.slug === lastCity && (
                        <span className="rounded-full px-2 py-0.5 text-[11px] font-bold" style={{ background: FOREST, color: "#FFFFFF" }}>
                          Last time
                        </span>
                      )}
                    </span>
                    <Arrow color={FOREST} />
                  </button>
                </li>
              ))}
              <li>
                <button
                  type="button"
                  onClick={onElsewhere}
                  className="flex min-h-14 w-full flex-col items-center justify-center rounded-full border-2 px-6 text-center transition-colors hover:bg-white/5"
                  style={{ borderColor: MINT, color: "#FFFFFF" }}
                >
                  <span className="text-base font-bold">Somewhere else in Nigeria</span>
                  {hasNationwide && (
                    <span className="text-xs" style={{ color: MINT }}>
                      Airtime, data and power reach anyone
                    </span>
                  )}
                </button>
              </li>
            </ul>
          )}

          <ul className="flex flex-wrap gap-x-5 gap-y-2 pt-6 text-[13px] font-bold" style={{ color: MINT }}>
            <li className="flex items-center gap-1.5">
              <Tick />
              Delivery included
            </li>
            <li className="flex items-center gap-1.5">
              <Tick />
              They open it on WhatsApp
            </li>
          </ul>

          {/* Pushed to the foot on a tall phone, so the choice above is
              all the first glance takes in. */}
          <div className="mt-auto pt-8">
            <ContinueList />
            <OtherWays companiesOpen={companiesOpen} eventsOpen={eventsOpen} partnersOpen={partnersOpen} />
            <PolicyLinks className="pt-6" />
          </div>
        </Stage>
      </div>
    </PartyScreen>
  );
}

function Tick() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={AMBER} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  );
}

/**
 * Gifts bursting out of an open box: the brand's one illustration on
 * the front door. Drawn shapes, not photos, so it never shows a gift
 * that isn't sold in the city they're about to pick.
 */
function BurstArt() {
  return (
    <div aria-hidden="true" className="relative mx-auto my-2 h-[200px] w-[300px] lg:my-8 lg:h-[300px] lg:w-[440px]">
      <Sparkle className="absolute top-2 left-2 size-7" />
      <Sparkle className="absolute top-8 right-0 size-5" color={MINT} />
      <Sparkle className="absolute right-10 bottom-16 size-4" color="#FFFFFF" />
      <span className="absolute top-24 left-6 size-3 rounded-full" style={{ background: SUN }} />
      <span className="absolute top-16 right-14 size-2.5 rounded-full" style={{ background: "#FF8FA3" }} />
      {/* Cake, a ribboned present and a heart, popping out of the box. */}
      <svg viewBox="0 0 64 64" className="absolute top-0 left-[38%] w-[26%] -rotate-6">
        <circle cx="32" cy="32" r="31" fill="#FFFFFF" />
        <rect x="12" y="32" width="40" height="20" rx="5" fill="#FF8FA3" />
        <rect x="16" y="23" width="32" height="12" rx="4" fill="#FFD6E0" />
        <rect x="30" y="12" width="4" height="11" rx="2" fill={FOREST} />
        <path d="M32 6 C36 10 36 13 32 14 C28 13 28 10 32 6Z" fill={AMBER} />
      </svg>
      <svg viewBox="0 0 64 64" className="absolute top-[22%] left-[8%] w-[20%] -rotate-12">
        <circle cx="32" cy="32" r="31" fill="#FFFFFF" />
        <rect x="14" y="26" width="36" height="26" rx="5" fill={TILE} />
        <rect x="29" y="26" width="6" height="26" fill={SUN} />
        <rect x="11" y="20" width="42" height="9" rx="4" fill="#1C7A50" />
        <path d="M32 20 C24 8 14 12 20 18Z M32 20 C40 8 50 12 44 18Z" fill={SUN} />
      </svg>
      <svg viewBox="0 0 64 64" className="absolute top-[18%] right-[6%] w-[20%] rotate-12">
        <circle cx="32" cy="32" r="31" fill="#FFFFFF" />
        <path d="M32 50 C14 39 11 28 16 21 C21 15 29 17 32 23 C35 17 43 15 48 21 C53 28 50 39 32 50Z" fill="#FF8FA3" />
      </svg>
      <GiftBox className="absolute bottom-0 left-1/2 w-[70%] -translate-x-1/2" />
    </div>
  );
}

const noSubscription = () => () => undefined;

/**
 * "Pick up where you left off": events and group gifts opened on this
 * phone (see lib/recent). Moved here from the old launcher. Renders
 * nothing until the browser has read storage, and nothing at all for
 * most people, who have none.
 */
function ContinueList() {
  const raw = useSyncExternalStore(noSubscription, recentSnapshot, () => "");
  const recent = useMemo(() => readRecent(raw), [raw]);
  if (recent.length === 0) return null;
  return (
    <section aria-label="Continue" className="mt-10 flex flex-col gap-2.5">
      <p className="text-sm font-bold" style={{ color: SUN }}>
        Continue
      </p>
      {recent.map((r) => (
        <Link
          key={r.path}
          href={r.path}
          className="flex min-h-11 items-center justify-between gap-3 rounded-2xl px-4 py-3.5 text-sm font-bold"
          style={{ background: TILE, color: "#FFFFFF" }}
        >
          <span className="truncate">{r.title}</span>
          <span className="text-[11px]" style={{ color: MINT }}>
            {r.kind === "event" ? "Event" : "Group gift"}
          </span>
        </Link>
      ))}
    </section>
  );
}

/** The chosen city, small, with a way back. Sits on the amber band above the gifts. */
export function CityBar({ label, onChange }: { label: string; onChange: () => void }) {
  return (
    <BandPill>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21Z" />
        <circle cx="12" cy="9.5" r="2.5" />
      </svg>
      <span>{label}</span>
      <button type="button" onClick={onChange} className="min-h-7 underline underline-offset-4" style={{ color: SUN }}>
        Change
      </button>
    </BandPill>
  );
}

/**
 * Their city isn't open yet. Honest about it, asks where (that list
 * decides which city opens next), and offers what does work anywhere.
 */
export function ElsewhereNote({
  cities,
  hasNationwide,
  onServedCity,
}: {
  cities: City[];
  hasNationwide: boolean;
  /** They typed a city we do serve ("Akure"): take them straight to its gifts. */
  onServedCity: (slug: string) => void;
}) {
  const [city, setCity] = useState("");
  const [contact, setContact] = useState("");
  const [sent, setSent] = useState(false);
  const [sending, setSending] = useState(false);

  if (sent) {
    return (
      <div className="mb-8 rounded-3xl border p-5 text-sm leading-relaxed" style={{ borderColor: "var(--border)", color: "var(--cream-dim)" }}>
        Thank you. {contact.trim() ? "We'll let you know when we arrive in " : "We've noted "}
        <strong style={{ color: "var(--cream)", fontWeight: 500 }}>{city.trim()}</strong>
        {contact.trim() ? "." : " — it helps us decide where to open next."}
        {hasNationwide && " Meanwhile, the gifts below reach anyone, anywhere in Nigeria."}
      </div>
    );
  }

  return (
    <form
      className="mb-8 flex flex-col gap-3 rounded-3xl border p-5"
      style={{ borderColor: "var(--border)" }}
      onSubmit={async (e) => {
        e.preventDefault();
        if (city.trim().length < 2 || sending) return;
        const served = matchCity(cities, city);
        if (served) {
          onServedCity(served.slug);
          return;
        }
        setSending(true);
        await requestCity({ city: city.trim(), contact: contact.trim() || undefined });
        track("city_requested", {});
        setSent(true);
      }}
    >
      <p className="text-sm leading-relaxed" style={{ color: "var(--cream-dim)" }}>
        We&rsquo;re not delivering gifts there yet.
        {hasNationwide ? " The gifts below reach anyone in Nigeria. " : " "}
        Tell us where they are and we&rsquo;ll let you know when we arrive.
      </p>
      <label className="flex flex-col gap-1 text-xs" style={{ color: "var(--cream-faint)" }}>
        Their city
        <input
          value={city}
          onChange={(e) => setCity(e.target.value)}
          maxLength={80}
          required
          autoComplete="address-level2"
          placeholder="e.g. Ibadan"
          className="rounded-2xl border bg-transparent px-4 py-3 text-base"
          style={{ borderColor: "var(--border-strong)", color: "var(--cream)" }}
        />
      </label>
      <label className="flex flex-col gap-1 text-xs" style={{ color: "var(--cream-faint)" }}>
        Your WhatsApp or email (optional)
        <input
          value={contact}
          onChange={(e) => setContact(e.target.value)}
          maxLength={254}
          className="rounded-2xl border bg-transparent px-4 py-3 text-base"
          style={{ borderColor: "var(--border-strong)", color: "var(--cream)" }}
        />
      </label>
      <button
        type="submit"
        disabled={city.trim().length < 2 || sending}
        className="min-h-11 self-start px-5 text-sm disabled:opacity-50"
        style={{ background: "var(--action)", color: "var(--ink)" }}
      >
        {sending ? "Sending…" : "Let me know"}
      </button>
    </form>
  );
}
