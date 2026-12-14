"use client";

import Link from "next/link";
import { useMemo, useState, useSyncExternalStore } from "react";
import { PolicyLinks } from "@/components/policy-links";
import { track } from "@/lib/analytics";
import { matchCity, requestCity, type City } from "@/lib/cities/cities";
import { readRecent, recentSnapshot } from "@/lib/recent";
import { becomePartnerUrl, helpUrl, LANDING_URL } from "@/lib/site-links";
import { ACCENT, AppHeader, Chevron, FOREST, LINE, MUTED, PASTEL, Pill, Screen, Stage, Tick } from "./look";

/** City stickers, in order; the website's own illustrations. */
const CITY_ART = ["/partners/st-iso.webp", "/partners/st-cake.webp", "/partners/st-topgift.webp", "/partners/st-ribbon.webp"];
const CITY_TINT = [PASTEL.butter, PASTEL.blue, PASTEL.lilac, PASTEL.peach];

/**
 * "Where are they?" — asked before any gift is shown.
 *
 * One tap, and it earns its place: every gift on the next screen can
 * actually reach that city, so nobody pays for an Akure spa day for
 * someone in Lagos.
 *
 * Same Paper (14 Dec 2026): one headline, one line that says what
 * SendEbun is, the cities as white cards, and the website's stickers for
 * colour. From lg (1024px) up the question and the art sit beside the
 * choices, so a laptop doesn't get a 440px strip floating in space.
 *
 * It is also the app's front door ("/" redirects here), so it carries
 * the Personal / For business switch, events and team gifting under
 * "More ways", and "Continue" for things started on this phone.
 */
export function CityScreen({
  cities,
  failed = false,
  hasNationwide = false,
  companiesOpen,
  eventsOpen = false,
  partnersOpen = false,
  recordings = false,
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
  /** Voice and video messages are on (MEDIA_MESSAGES): the one-line pitch may promise them. */
  recordings?: boolean;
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
    <Screen>
      {/* The front door's way out is the main site, as the launcher's was. */}
      <div className="mx-auto w-full max-w-[1240px] px-5 pt-4 lg:px-10 lg:pt-6">
        <AppHeader companiesOpen={companiesOpen} logoHref={LANDING_URL} showSwitch />
      </div>

      <div className="mx-auto grid w-full max-w-[1240px] grow lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-center lg:gap-16 lg:px-10">
        <div className="flex flex-col px-5 pt-8 lg:px-0 lg:pt-0">
          <h1 id="city-heading" className="font-display text-[46px] leading-[1.02] lg:text-[84px]">
            Where are <em>they?</em>
          </h1>
          <p className="max-w-[460px] pt-3 text-[16px] leading-[1.45] lg:pt-5 lg:text-[20px]" style={{ color: "#2E5A47" }}>
            Pick a real gift from a checked partner near them,{" "}
            {recordings ? "personalize it by voice or video" : "add a message from you"}, and they open it on WhatsApp.
          </p>
          <StickerArt />
        </div>

        <Stage labelledBy="city-heading" className="pt-6 lg:px-0 lg:pt-0" innerClassName="max-w-[460px] lg:max-w-[520px]">
          {failed ? (
            <div className="flex flex-col items-start gap-4 rounded-[22px] p-5" style={{ background: "#FFFFFF", boxShadow: `0 0 0 1.5px ${LINE}` }}>
              <p className="text-[15px] leading-relaxed" style={{ color: "#2E5A47" }}>
                We couldn&rsquo;t load our cities just now. Check your connection, then try again.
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
            <>
              <p className="pb-3 text-[15px] font-bold">Choose their city</p>
              <ul className="flex flex-col gap-3">
                {cities.map((city, i) => (
                  <li key={city.slug}>
                    <CityButton
                      art={CITY_ART[i % CITY_ART.length]}
                      tint={CITY_TINT[i % CITY_TINT.length]}
                      title={city.name}
                      subtitle={city.state}
                      last={city.slug === lastCity}
                      onClick={() => onChoose(city)}
                    />
                  </li>
                ))}
                <li>
                  <CityButton
                    art="/send/st-door.webp"
                    tint={PASTEL.pink}
                    title="Somewhere else"
                    subtitle={hasNationwide ? "Airtime, data and power reach anyone in Nigeria" : "Tell us where they are"}
                    onClick={onElsewhere}
                  />
                </li>
              </ul>
            </>
          )}

          <ul className="flex flex-wrap gap-x-5 gap-y-2.5 pt-5 text-[13.5px] font-semibold" style={{ color: "#2E5A47" }}>
            <li className="flex items-center gap-2">
              <Tick />
              Checked partners
            </li>
            <li className="flex items-center gap-2">
              <Tick />
              Their own one-time code
            </li>
            <li className="flex items-center gap-2">
              <Tick />
              Opens on WhatsApp
            </li>
          </ul>

          {/* Pushed to the foot on a tall phone, so the choice above is
              all the first glance takes in. */}
          <div className="mt-auto pt-10">
            <ContinueList />
            <MoreWays companiesOpen={companiesOpen} eventsOpen={eventsOpen} partnersOpen={partnersOpen} />
            <PolicyLinks className="pt-8" />
          </div>
        </Stage>
      </div>
    </Screen>
  );
}

function CityButton({
  art,
  tint,
  title,
  subtitle,
  last = false,
  onClick,
}: {
  art: string;
  tint: string;
  title: string;
  subtitle?: string | null;
  last?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-[76px] w-full items-center gap-3.5 rounded-[22px] py-3 pr-4 pl-3 text-left transition-transform hover:-translate-y-px active:scale-[0.99]"
      style={{ background: "#FFFFFF", color: FOREST, boxShadow: `0 0 0 1.5px ${LINE}, 0 6px 18px rgba(3, 30, 20, 0.06)` }}
    >
      <span className="flex size-[52px] shrink-0 items-center justify-center rounded-2xl" style={{ background: tint }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- small static sticker, decorative */}
        <img src={art} alt="" width={42} height={42} className="size-[42px] object-contain" />
      </span>
      <span className="flex min-w-0 grow flex-col">
        <span className="flex items-center gap-2">
          <span className="font-display text-[21px] leading-[1.15]">{title}</span>
          {last && (
            <span className="rounded-full px-2 py-0.5 text-[11px] font-extrabold" style={{ background: ACCENT, color: FOREST }}>
              Last time
            </span>
          )}
        </span>
        {subtitle && (
          <span className="text-[13.5px] leading-snug font-medium" style={{ color: "#2E5A47" }}>
            {subtitle}
          </span>
        )}
      </span>
      <Chevron />
    </button>
  );
}

/**
 * The website's stickers, tumbling out: colour and warmth without a
 * photo of a gift that may not be sold in their city. Decorative.
 */
function StickerArt() {
  return (
    <div aria-hidden="true" className="relative mt-6 hidden h-[340px] w-full max-w-[520px] lg:block">
      <span className="absolute top-6 left-4 h-[230px] w-[250px] -rotate-6 rounded-[36px]" style={{ background: PASTEL.pink }} />
      <span className="absolute top-20 right-6 h-[220px] w-[220px] rotate-6 rounded-[36px]" style={{ background: PASTEL.mint }} />
      {/* eslint-disable-next-line @next/next/no-img-element -- decorative sticker */}
      <img src="/partners/st-iso.webp" alt="" className="absolute top-0 left-14 h-[260px] w-auto -rotate-3" />
      {/* eslint-disable-next-line @next/next/no-img-element -- decorative sticker */}
      <img src="/partners/cut-basket.webp" alt="" className="absolute top-24 right-14 h-[200px] w-auto rotate-6" />
      {/* eslint-disable-next-line @next/next/no-img-element -- decorative sticker */}
      <img src="/send/st-voice-gifts.webp" alt="" className="absolute bottom-0 left-[38%] h-[120px] w-auto" />
    </div>
  );
}

/**
 * "More ways": events, company gifts, partners and help, as the
 * website's pastel tiles. Only what is switched on is shown.
 */
function MoreWays({
  companiesOpen,
  eventsOpen,
  partnersOpen,
}: {
  companiesOpen: boolean;
  eventsOpen: boolean;
  partnersOpen: boolean;
}) {
  const tiles: { key: string; title: string; note: string; href: string; external?: boolean; art: string; tint: string }[] = [];
  if (eventsOpen)
    tiles.push({ key: "events", title: "Weddings and celebrations", note: "One link for gifts and a live wall", href: "/events/new", art: "/partners/st-ribbon.webp", tint: PASTEL.lilac });
  if (companiesOpen)
    tiles.push({ key: "team", title: "Gifts for your team", note: "One list, everyone chooses", href: "/company/start", art: "/partners/cut-basket.webp", tint: PASTEL.peach });
  tiles.push({
    key: "partner",
    title: "Become a partner",
    note: "Free to join",
    href: partnersOpen ? "/partners/join" : becomePartnerUrl(),
    external: !partnersOpen,
    art: "/partners/st-spa.webp",
    tint: PASTEL.mint,
  });
  tiles.push({ key: "help", title: "Help me choose", note: "Chat with us on WhatsApp", href: helpUrl(), external: true, art: "/send/st-phone.webp", tint: PASTEL.blue });

  return (
    <nav aria-label="More ways to use SendEbun" className="flex flex-col">
      <p className="font-display pb-3 text-[15px] tracking-[-0.01em]">More ways to use SendEbun</p>
      <ul className="grid grid-cols-2 gap-2.5">
        {tiles.map((t) => (
          <li key={t.key}>
            <a
              href={t.href}
              {...(t.external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
              className="relative flex min-h-[112px] flex-col gap-1 overflow-hidden rounded-[22px] p-3.5 transition-transform hover:-translate-y-px"
              style={{ background: t.tint, color: FOREST }}
            >
              <span className="font-display relative z-10 max-w-[118px] text-[15px] leading-[1.2] tracking-[-0.02em]">{t.title}</span>
              <span className="relative z-10 max-w-[104px] text-[12px] leading-snug font-medium" style={{ color: "#2E5A47" }}>
                {t.note}
              </span>
              {/* eslint-disable-next-line @next/next/no-img-element -- decorative sticker */}
              <img src={t.art} alt="" aria-hidden="true" className="absolute -right-1.5 -bottom-2 h-[64px] w-auto object-contain" />
            </a>
          </li>
        ))}
      </ul>
    </nav>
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
    <section aria-label="Continue" className="mb-8 flex flex-col gap-2.5">
      <p className="font-display text-[15px] tracking-[-0.01em]">Continue where you left off</p>
      {recent.map((r) => (
        <Link
          key={r.path}
          href={r.path}
          className="flex min-h-12 items-center justify-between gap-3 rounded-2xl px-4 py-3.5 text-sm font-bold"
          style={{ background: "#FFFFFF", color: FOREST, boxShadow: `0 0 0 1.5px ${LINE}` }}
        >
          <span className="truncate">{r.title}</span>
          <span className="text-[12px]" style={{ color: MUTED }}>
            {r.kind === "event" ? "Event" : "Group gift"}
          </span>
        </Link>
      ))}
    </section>
  );
}

/** The chosen city, small, with a way back. Sits under the header above the gifts. */
export function CityBar({ label, onChange }: { label: string; onChange: () => void }) {
  return (
    <Pill>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={FOREST} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21Z" />
        <circle cx="12" cy="9.5" r="2.5" />
      </svg>
      <span>{label}</span>
      <span aria-hidden="true" style={{ color: LINE }}>|</span>
      <button type="button" onClick={onChange} className="min-h-9 underline underline-offset-4" style={{ color: "#2E5A47" }}>
        Change
      </button>
    </Pill>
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
      <div className="mb-8 rounded-[22px] border p-5 text-sm leading-relaxed" style={{ borderColor: "var(--border)", background: "var(--panel)", color: "var(--cream-dim)" }}>
        Thank you. {contact.trim() ? "We'll let you know when we arrive in " : "We've noted "}
        <strong style={{ color: "var(--cream)", fontWeight: 500 }}>{city.trim()}</strong>
        {contact.trim() ? "." : " — it helps us decide where to open next."}
        {hasNationwide && " Meanwhile, the gifts below reach anyone, anywhere in Nigeria."}
      </div>
    );
  }

  return (
    <form
      className="mb-8 flex flex-col gap-3 rounded-[22px] border p-5"
      style={{ borderColor: "var(--border)", background: "var(--panel)" }}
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
      <label className="flex flex-col gap-1.5 text-[13px] font-bold" style={{ color: "var(--cream-dim)" }}>
        Their city
        <input
          value={city}
          onChange={(e) => setCity(e.target.value)}
          maxLength={80}
          required
          autoComplete="address-level2"
          placeholder="e.g. Ibadan"
          className="rounded-[14px] border-[1.5px] bg-white px-4 py-3 text-base outline-none focus:border-[#03432A]"
          style={{ borderColor: "var(--border-strong)", color: "var(--cream)" }}
        />
      </label>
      <label className="flex flex-col gap-1.5 text-[13px] font-bold" style={{ color: "var(--cream-dim)" }}>
        Your WhatsApp or email (optional)
        <input
          value={contact}
          onChange={(e) => setContact(e.target.value)}
          maxLength={254}
          className="rounded-[14px] border-[1.5px] bg-white px-4 py-3 text-base outline-none focus:border-[#03432A]"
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
