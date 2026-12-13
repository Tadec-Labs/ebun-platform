"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { API_BASE_URL } from "@/lib/api-config";
import type { City } from "@/lib/cities/cities";
import { shrinkPhoto } from "@/lib/images/shrink-photo";

/*
 * Kept in this file: the two screens share one piece of state (the gift),
 * and nothing else in the app looks like this.
 */

const display = "[font-family:var(--font-jakarta)] font-extrabold tracking-[-0.04em]";
const input =
  "h-[52px] w-full rounded-[14px] border-[1.5px] border-[#DCE5DE] bg-white px-[15px] text-[17px] font-semibold text-[#03432A] outline-none transition-colors placeholder:font-medium placeholder:text-[#9DB3A7] focus:border-[#03432A] aria-invalid:border-[#B42318]";
const label = "flex flex-col gap-[7px] text-[13px] font-semibold text-[#4D6E60]";
const primary = `${display} flex h-14 w-full items-center justify-center gap-2 rounded-full bg-[#03432A] text-[17px] tracking-[-0.01em] text-white transition hover:bg-[#022E1D] disabled:opacity-50`;

/** What a business can sell, as the sign-up offers it. Ids are the API's categories. */
const CATEGORIES = [
  { id: "experiences", label: "Experiences", gift: "Paint and sip for two", art: "/partners/st-iso.webp", tint: "#D9EAFB" },
  { id: "pamper", label: "Pampering", gift: "Spa afternoon", art: "/partners/st-spa.webp", tint: "#E4DBFB" },
  { id: "hampers", label: "Gift packages", gift: "Self-care package", art: "/partners/cut-basket.webp", tint: "#F3E8D6" },
  { id: "flowers", label: "Flowers & keepsakes", gift: "Bouquet and card", art: "/partners/st-ribbon.webp", tint: "#DDF3E2" },
  { id: "treats", label: "Treats", gift: "Celebration treat box", art: "/partners/st-cake.webp", tint: "#FBD9E1" },
  { id: "dine", label: "Dining", gift: "Dinner for two", art: "/partners/st-topgift.webp", tint: "#FFE3C9" },
] as const;
type CategoryId = (typeof CATEGORIES)[number]["id"];

/**
 * A new partner keeps 90% (vendors.commission_rate defaults to 0.90). The
 * API works out the real share from the partner's own rate; this is only
 * the preview, and it matches every self-signed-up partner.
 */
const PARTNER_SHARE = 0.9;

/**
 * The API's reading of a Nigerian number (nigerianPhoneOrNull), checked
 * here first: each try counts toward the hourly sign-up limit, so a typo
 * should never cost one. Null = not a number we can use.
 */
function whatsappOrNull(raw: string): string | null {
  const c = raw.replace(/[\s()-]/g, "");
  if (/^0[789][01]\d{8}$/.test(c)) return `+234${c.slice(1)}`;
  if (/^[789][01]\d{8}$/.test(c)) return `+234${c}`;
  if (/^\+?234[789][01]\d{8}$/.test(c)) return `+${c.replace(/^\+/, "")}`;
  if (/^\+?2340[789][01]\d{8}$/.test(c)) return `+234${c.replace(/^\+?2340/, "")}`;
  // Abroad (diaspora-run shops): anything in international form.
  if (/^\+[1-9]\d{6,14}$/.test(c) && !c.startsWith("+234")) return c;
  return null;
}

/** The boxes a business owner fills in. */
type Field = "giftName" | "price" | "businessName" | "ownerName" | "whatsappNumber" | "citySlug";
type Problems = Partial<Record<Field, string>>;

/**
 * Everything the business owner reads when something needs fixing or goes
 * wrong. Written here, in plain words, never taken from the server's
 * replies: those are for us, not for them.
 */
const SAY = {
  giftName: "Give your gift a name.",
  price: "Add your price. It must be at least ₦100.",
  businessName: "Add your business name.",
  ownerName: "Add your name.",
  whatsappNumber: "Check your WhatsApp number. It should look like 0803 123 4567.",
  citySlug: "Choose your city.",
  photo: "We couldn't use that photo. Try another one, or skip it for now.",
  offline: "We couldn't reach SendEbun. Check your internet connection and try again.",
} as const;

const naira = (n: number) => `₦${Math.round(n).toLocaleString("en-NG")}`;

export function JoinFlow({ cities, fallbackUrl }: { cities: City[]; fallbackUrl: string }) {
  const [step, setStep] = useState<1 | 2>(1);
  const [category, setCategory] = useState<CategoryId>("experiences");
  const [names, setNames] = useState<Partial<Record<CategoryId, string>>>({});
  const [price, setPrice] = useState(0);
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  // Step 2's answers, kept if they go back to change the gift.
  const [who, setWho] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<React.ReactNode>(null);
  const [problems, setProblems] = useState<Problems>({});
  const top = useRef<HTMLDivElement>(null);

  const current = CATEGORIES.find((c) => c.id === category)!;
  const giftName = names[category] ?? current.gift;
  const preview = useMemo(() => (photo ? URL.createObjectURL(photo) : null), [photo]);
  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);

  /** Show what needs fixing under each box, and put the cursor in the first one. */
  function flag(found: Problems): boolean {
    setProblems(found);
    const first = Object.keys(found)[0];
    if (!first) return false;
    requestAnimationFrame(() => document.getElementsByName(first)[0]?.focus());
    return true;
  }

  /** Clears a box's note as soon as they start fixing it. */
  function fixing(field: Field) {
    if (!problems[field]) return;
    setProblems((p) => {
      const rest = { ...p };
      delete rest[field];
      return rest;
    });
  }

  function go(next: 1 | 2) {
    setError(null);
    setProblems({});
    setStep(next);
    top.current?.scrollIntoView({ block: "start" });
  }

  function checkGift(): boolean {
    const found: Problems = {};
    if (giftName.trim().length < 2) found.giftName = SAY.giftName;
    if (price < 100) found.price = SAY.price;
    return !flag(found);
  }

  async function pickPhoto(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setPhotoError(null);
    try {
      // A phone original is several MB; the API takes 1 MB. Shrink first.
      setPhoto(await shrinkPhoto(file));
    } catch (err) {
      void err;
      setPhotoError(SAY.photo);
    }
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const form = new FormData(event.currentTarget);
    const text = (key: string) => String(form.get(key) ?? "").trim();

    // Check everything here first. Each try counts toward the hourly limit,
    // so a missed box should never cost one.
    const whatsapp = whatsappOrNull(text("whatsappNumber"));
    const found: Problems = {};
    if (text("businessName").length < 2) found.businessName = SAY.businessName;
    if (text("ownerName").length < 2) found.ownerName = SAY.ownerName;
    if (!whatsapp) found.whatsappNumber = SAY.whatsappNumber;
    if (cities.length > 1 && !text("citySlug")) found.citySlug = SAY.citySlug;
    if (flag(found)) return;

    const fields: Record<string, string | number | boolean> = {
      businessName: text("businessName"),
      ownerName: text("ownerName"),
      whatsappNumber: whatsapp!,
      category,
      giftName: giftName.trim(),
      giftPrice: price * 100, // kobo
      // The terms are the line under the button they tap.
      agreeToTerms: true,
    };
    if (text("citySlug")) fields.citySlug = text("citySlug");
    if (text("website")) fields.website = text("website");

    // Straight from the browser, so the API's per-IP limit counts this
    // business's address rather than Vercel's.
    const send = (withPhoto: boolean) => {
      if (!withPhoto) {
        return fetch(`${API_BASE_URL}/partners/signup`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(fields),
        });
      }
      const body = new FormData();
      for (const [key, value] of Object.entries(fields)) body.set(key, String(value));
      body.set("photo", photo!, photo!.type === "image/webp" ? "gift.webp" : "gift.jpg");
      return fetch(`${API_BASE_URL}/partners/signup`, { method: "POST", body });
    };

    setBusy(true);
    try {
      let res = await send(Boolean(photo));
      // A photo is a nice extra, never a reason to lose the sign-up: if the
      // shop couldn't be opened with it, try once more without it. They can
      // add it on their partner page.
      if (photo && res.status === 400) res = await send(false);

      if (res.ok) {
        const answer = (await res.json().catch(() => ({}))) as { portalToken?: string | null };
        if (answer.portalToken) {
          // A full page load on purpose: /vendor/<token> is a route handler
          // that remembers the partner on this phone, then opens their page.
          // eslint-disable-next-line @next/next/no-location-assign-relative-destination
          window.location.assign(`/vendor/${encodeURIComponent(answer.portalToken)}`);
          return; // keep busy: the page is leaving
        }
        setError("Thanks! We'll be in touch on WhatsApp.");
      } else if (res.status === 409) {
        setError(
          <>
            This WhatsApp number already has a SendEbun partner account.{" "}
            <WhatsAppLink href={fallbackUrl}>Message us on WhatsApp</WhatsAppLink> and we&rsquo;ll help you get back
            in.
          </>,
        );
      } else if (res.status === 429) {
        setError(
          <>
            You&rsquo;ve tried a few times, so please wait a little before trying again. Or{" "}
            <WhatsAppLink href={fallbackUrl}>message us on WhatsApp</WhatsAppLink> and we&rsquo;ll finish it with you.
          </>,
        );
      } else if (res.status === 404) {
        setError(
          <>
            Online sign-up isn&rsquo;t open yet. <WhatsAppLink href={fallbackUrl}>Message us on WhatsApp</WhatsAppLink>{" "}
            and we&rsquo;ll sign you up there.
          </>,
        );
      } else {
        // Everything they typed passed our own checks, so this is on our
        // side. Never show the server's reply: one calm line and a way out.
        setError(
          <>
            We couldn&rsquo;t open your shop just now. Please try again in a moment, or{" "}
            <WhatsAppLink href={fallbackUrl}>message us on WhatsApp</WhatsAppLink> and we&rsquo;ll finish it with you.
          </>,
        );
      }
    } catch {
      setError(SAY.offline);
    }
    setBusy(false);
  }

  return (
    <div ref={top} className="flex flex-1 flex-col gap-5">
      <header className="flex h-8 items-center justify-between">
        {step === 1 ? (
          <span className={`${display} rounded-[9px] bg-[#03432A] px-[9px] pt-[5px] pb-[6px] text-[14px] leading-none text-white`}>
            send<span className="text-[#F9A602]">ebun</span>
          </span>
        ) : (
          <button
            type="button"
            onClick={() => go(1)}
            className="-ml-2 flex h-11 items-center px-2 text-[14px] font-semibold text-[#5A7A6C] hover:text-[#03432A]"
          >
            &larr; Back
          </button>
        )}
        <span className="text-[13px] font-semibold text-[#5A7A6C]">Step {step} of 2</span>
      </header>

      {step === 1 ? (
        <form
          key="gift"
          className="flex flex-1 flex-col gap-5"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            if (checkGift()) go(2);
          }}
        >
          <div className="flex flex-col gap-2 pt-1">
            <h1 className={`${display} m-0 text-[30px] leading-[1.08]`}>What would you sell as a gift?</h1>
            <p className="m-0 text-[16px] leading-[1.45] font-medium text-[#4D6E60]">Start with one. Add more any time.</p>
          </div>

          <div role="radiogroup" aria-label="What you sell" className="flex flex-wrap gap-2">
            {CATEGORIES.map((c) => {
              const on = c.id === category;
              return (
                <button
                  key={c.id}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => setCategory(c.id)}
                  className={`h-[38px] rounded-full border-[1.5px] px-[15px] text-[14px] font-bold transition ${
                    on
                      ? "border-[#03432A] bg-[#03432A] text-white"
                      : "border-[#DCE5DE] bg-white text-[#03432A] hover:border-[#9DBBA8]"
                  }`}
                >
                  {c.label}
                </button>
              );
            })}
          </div>

          <div
            className="relative h-[158px] overflow-hidden rounded-[22px] transition-colors duration-300"
            style={{ background: current.tint }}
          >
            {preview ? (
              // eslint-disable-next-line @next/next/no-img-element -- a local blob preview, not a served image
              <img src={preview} alt="Your gift photo" className="absolute inset-0 h-full w-full object-cover" />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element -- a small illustration that changes with the choice
              <img
                src={current.art}
                alt=""
                className="absolute top-1/2 right-5 h-[120px] w-auto -translate-y-1/2 drop-shadow-[0_8px_12px_rgba(3,30,20,0.18)]"
              />
            )}
            <label className="absolute bottom-3 left-3 inline-flex h-9 cursor-pointer items-center gap-[7px] rounded-full bg-white/95 px-[14px] text-[14px] font-bold text-[#03432A] focus-within:outline focus-within:outline-[3px] focus-within:outline-[#2556BE]">
              <CameraIcon />
              {photo ? "Change photo" : "Add a photo (optional)"}
              <input type="file" accept="image/*" onChange={pickPhoto} className="sr-only" />
            </label>
          </div>
          {photoError && (
            <p role="alert" className="-mt-2 text-[14px] font-semibold text-[#B42318]">
              {photoError}
            </p>
          )}

          <label className={label}>
            Gift name
            <input
              name="giftName"
              value={giftName}
              onChange={(e) => {
                fixing("giftName");
                setNames((n) => ({ ...n, [category]: e.target.value }));
              }}
              maxLength={80}
              required
              aria-invalid={Boolean(problems.giftName)}
              aria-describedby={problems.giftName ? "giftName-note" : undefined}
              className={input}
            />
            <Note id="giftName-note" text={problems.giftName} />
          </label>

          <label className={label}>
            Your normal price
            <span className="flex h-[52px] items-center overflow-hidden rounded-[14px] border-[1.5px] border-[#DCE5DE] bg-white focus-within:border-[#03432A] has-[[aria-invalid=true]]:border-[#B42318]">
              <span className="flex h-full items-center border-r-[1.5px] border-[#EEF2EE] pr-3 pl-[15px] text-[17px] font-semibold text-[#5A7A6C]">
                ₦
              </span>
              <input
                name="price"
                inputMode="numeric"
                placeholder="20,000"
                value={price ? price.toLocaleString("en-NG") : ""}
                onChange={(e) => {
                  const n = parseInt(e.target.value.replace(/\D/g, ""), 10);
                  fixing("price");
                  setPrice(Number.isNaN(n) ? 0 : Math.min(n, 500_000));
                }}
                aria-invalid={Boolean(problems.price)}
                aria-describedby={problems.price ? "price-note" : undefined}
                aria-label="Your normal price in naira"
                className="h-full min-w-0 flex-1 bg-transparent px-[14px] text-[17px] font-semibold text-[#03432A] outline-none placeholder:font-medium placeholder:text-[#9DB3A7]"
              />
            </span>
            <Note id="price-note" text={problems.price} />
          </label>

          <div className="flex items-baseline justify-between px-0.5" aria-live="polite">
            <span className="text-[13px] font-medium text-[#5A7A6C]">You get per gift</span>
            <span className={`${display} text-[22px] leading-none tracking-[-0.03em]`}>
              {price ? naira(price * PARTNER_SHARE) : "—"}
            </span>
          </div>

          <div className="flex-1" />
          <button type="submit" className={primary}>
            Continue <ArrowIcon />
          </button>
        </form>
      ) : (
        <form
          key="shop"
          className="relative flex flex-1 flex-col gap-5"
          noValidate
          onSubmit={submit}
          onChange={(event) => {
            const field = event.target as unknown as HTMLInputElement;
            if (!field.name) return;
            setWho((w) => ({ ...w, [field.name]: field.value }));
            fixing(field.name as Field);
          }}
        >
          <div className="flex items-center gap-3 rounded-[18px] border-[1.5px] border-[#EEF2EE] bg-white p-2.5">
            <div className="relative h-12 w-12 flex-none overflow-hidden rounded-xl" style={{ background: current.tint }}>
              {/* eslint-disable-next-line @next/next/no-img-element -- local preview or illustration */}
              <img
                src={preview ?? current.art}
                alt=""
                className={preview ? "h-full w-full object-cover" : "absolute inset-1 h-10 w-10 object-contain"}
              />
            </div>
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="truncate text-[15px] font-bold">{giftName}</span>
              <span className="text-[13px] font-medium text-[#5A7A6C]">
                {naira(price)} &middot; you get {naira(price * PARTNER_SHARE)}
              </span>
            </div>
            <span aria-hidden className="flex h-7 w-7 flex-none items-center justify-center rounded-full bg-[#7EE3A0]">
              <CheckIcon />
            </span>
          </div>

          <div className="flex flex-col gap-2 pt-0.5">
            <h1 className={`${display} m-0 text-[30px] leading-[1.08]`}>Now, whose shop is it?</h1>
            <p className="m-0 text-[16px] leading-[1.45] font-medium text-[#4D6E60]">
              No password. Your partner page opens on this phone.
            </p>
          </div>

          <label className={label}>
            Business name
            <input
              name="businessName"
              defaultValue={who.businessName}
              required
              minLength={2}
              maxLength={120}
              autoComplete="organization"
              aria-invalid={Boolean(problems.businessName)}
              aria-describedby={problems.businessName ? "businessName-note" : undefined}
              className={input}
            />
            <Note id="businessName-note" text={problems.businessName} />
          </label>
          <label className={label}>
            Your name
            <input
              name="ownerName"
              defaultValue={who.ownerName}
              required
              minLength={2}
              maxLength={120}
              autoComplete="name"
              aria-invalid={Boolean(problems.ownerName)}
              aria-describedby={problems.ownerName ? "ownerName-note" : undefined}
              className={input}
            />
            <Note id="ownerName-note" text={problems.ownerName} />
          </label>
          <label className={label}>
            WhatsApp number
            <input
              name="whatsappNumber"
              defaultValue={who.whatsappNumber}
              type="tel"
              required
              maxLength={20}
              autoComplete="tel"
              placeholder="0803 123 4567"
              aria-invalid={Boolean(problems.whatsappNumber)}
              aria-describedby={problems.whatsappNumber ? "whatsappNumber-note" : undefined}
              className={input}
            />
            <Note id="whatsappNumber-note" text={problems.whatsappNumber} />
          </label>
          {cities.length > 1 && (
            <label className={label}>
              City
              <select
                name="citySlug"
                required
                defaultValue={who.citySlug ?? ""}
                aria-invalid={Boolean(problems.citySlug)}
                aria-describedby={problems.citySlug ? "citySlug-note" : undefined}
                className={input}
              >
                <option value="" disabled>
                  Choose your city
                </option>
                {cities.map((c) => (
                  <option key={c.slug} value={c.slug}>
                    {c.name}
                  </option>
                ))}
              </select>
              <Note id="citySlug-note" text={problems.citySlug} />
            </label>
          )}

          {/* Honeypot: off-screen for people, irresistible to bots. */}
          <div aria-hidden className="absolute -left-[9999px] h-px w-px overflow-hidden">
            <label>
              Website
              <input name="website" tabIndex={-1} autoComplete="off" />
            </label>
          </div>

          {error && (
            <p role="alert" className="m-0 rounded-[14px] bg-[#FFF4F2] px-4 py-3 text-[15px] leading-[1.45] font-medium text-[#7A271A]">
              {error}
            </p>
          )}

          <div className="flex-1" />
          <button type="submit" className={primary} disabled={busy}>
            {busy ? "Opening your shop…" : "Open my shop"}
          </button>
          <p className="m-0 text-center text-[13px] leading-[1.45] font-medium text-[#5A7A6C]">
            Free to join. You sell at your normal price, and SendEbun keeps 10% of each gift sold.
          </p>
        </form>
      )}
    </div>
  );
}

/** The plain-words note under a box that needs fixing. */
function Note({ id, text }: { id: string; text?: string }) {
  if (!text) return null;
  return (
    <span id={id} className="flex items-center gap-1.5 text-[14px] font-semibold text-[#B42318]">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7.5v5.5M12 16.5v.01" />
      </svg>
      {text}
    </span>
  );
}

function WhatsAppLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="font-bold underline underline-offset-2">
      {children}
    </a>
  );
}

function CameraIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M4 8h3l2-3h6l2 3h3v11H4z" />
      <circle cx="12" cy="13" r="3.5" />
    </svg>
  );
}

function ArrowIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M5 12h14M13 6l6 6-6 6" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#03432A" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  );
}
