"use client";

import { useState } from "react";
import { API_BASE_URL } from "@/lib/api-config";
import type { City } from "@/lib/cities/cities";

const input =
  "w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 outline-none focus:border-zinc-900 disabled:bg-zinc-50";
const primary =
  "w-full rounded-lg bg-zinc-900 px-4 py-2.5 font-medium text-white shadow-sm hover:bg-zinc-800 disabled:opacity-50";

/**
 * Posts straight from the browser to the API, not through a server
 * action, so the API's per-IP limit counts each business's own address
 * rather than Vercel's.
 *
 * On success the API returns the partner's private link and the browser
 * goes straight to it: /vendor/<token> remembers it in a cookie and lands
 * them on their partner page, still waiting for review, where they add
 * items, photos and bank details.
 */
export function JoinForm({
  cities,
  categories,
  fallbackUrl,
}: {
  cities: City[];
  categories: { value: string; label: string }[];
  fallbackUrl: string;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<React.ReactNode>(null);

  if (cities.length === 0) {
    return (
      <div className="rounded-xl border border-zinc-200 bg-white p-6 shadow-sm" role="status">
        <p className="text-lg font-semibold text-zinc-900">Sign-up is taking a break</p>
        <p className="mt-2 text-zinc-600">
          We couldn&rsquo;t load the cities we serve. Refresh in a minute, or{" "}
          <a href={fallbackUrl} target="_blank" rel="noopener noreferrer" className="font-medium underline">
            sign up with us on WhatsApp
          </a>
          .
        </p>
      </div>
    );
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const value = (name: string) => String(form.get(name) ?? "").trim();
    const body = {
      businessName: value("businessName"),
      ownerName: value("ownerName"),
      whatsappNumber: value("whatsappNumber"),
      email: value("email") || undefined,
      category: value("category"),
      citySlug: value("citySlug"),
      pickupAddress: value("pickupAddress"),
      pickupHours: value("pickupHours") || undefined,
      agreeToTerms: form.get("agreeToTerms") === "on",
      website: value("website") || undefined,
    };

    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`${API_BASE_URL}/partners/signup`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (res.ok) {
        const payload = (await res.json().catch(() => ({}))) as { portalToken?: string | null };
        if (payload.portalToken) {
          // A full page load on purpose: /vendor/<token> is a route handler
          // that sets the partner cookie on its redirect. Keep busy on.
          // eslint-disable-next-line @next/next/no-location-assign-relative-destination
          window.location.assign(`/vendor/${encodeURIComponent(payload.portalToken)}`);
          return;
        }
        setError("Thanks. We'll be in touch on WhatsApp.");
        setBusy(false);
        return;
      }
      if (res.status === 404) {
        setError(
          <>
            Online sign-up isn&rsquo;t open right now.{" "}
            <a href={fallbackUrl} target="_blank" rel="noopener noreferrer" className="font-medium underline">
              Sign up with us on WhatsApp
            </a>
            .
          </>,
        );
      } else if (res.status === 429) {
        setError("That's a lot of tries from here. Please wait an hour, or message us on WhatsApp.");
      } else {
        const payload = (await res.json().catch(() => ({}))) as { message?: string | string[] };
        const message = Array.isArray(payload.message) ? payload.message.join(" ") : payload.message;
        setError(
          res.status === 409 ? (
            <>
              {message ?? "This number already has a SendEbun partner account."}{" "}
              <a href={fallbackUrl} target="_blank" rel="noopener noreferrer" className="font-medium underline">
                Message us
              </a>
            </>
          ) : (
            (message ?? "Something went wrong. Please try again.")
          ),
        );
      }
    } catch {
      setError("Couldn't reach SendEbun. Check your connection and try again.");
    }
    setBusy(false);
  }

  return (
    <form onSubmit={submit} className="relative flex flex-col gap-4 rounded-xl border border-zinc-200 bg-white p-6 shadow-sm">
      <div>
        <p className="text-lg font-semibold text-zinc-900">Sign up your business</p>
        <p className="mt-1 text-sm text-zinc-500">Two minutes. No password: you get a private partner link.</p>
      </div>

      <Field label="Business name">
        <input name="businessName" required minLength={2} maxLength={120} autoComplete="organization" className={input} />
      </Field>
      <Field label="Your name">
        <input name="ownerName" required minLength={2} maxLength={120} autoComplete="name" className={input} />
      </Field>
      <Field label="WhatsApp number" hint="Gift alerts and our questions come here.">
        <input
          name="whatsappNumber"
          type="tel"
          required
          maxLength={20}
          autoComplete="tel"
          placeholder="0803 123 4567"
          className={input}
        />
      </Field>
      <Field label="Email (optional)" hint="We email your partner link here, so you can open it on another phone.">
        <input name="email" type="email" maxLength={254} autoComplete="email" className={input} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="What you sell">
          <select name="category" required defaultValue="" className={input}>
            <option value="" disabled>
              Choose one
            </option>
            {categories.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="City">
          <select name="citySlug" required defaultValue={cities.length === 1 ? cities[0].slug : ""} className={input}>
            <option value="" disabled>
              Choose one
            </option>
            {cities.map((c) => (
              <option key={c.slug} value={c.slug}>
                {c.name}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <Field label="Shop address" hint="Where people come to collect their gift.">
        <input name="pickupAddress" required minLength={5} maxLength={300} autoComplete="street-address" className={input} />
      </Field>
      <Field label="Opening hours (optional)">
        <input name="pickupHours" maxLength={120} placeholder="Mon–Sat, 9am–8pm" className={input} />
      </Field>

      <label className="flex gap-3 text-zinc-700">
        <input name="agreeToTerms" type="checkbox" required className="mt-1 h-4 w-4 flex-shrink-0" />
        <span>
          I&rsquo;ll honour SendEbun gifts at my normal in-store price, hand them over only when a valid code is
          shown, and accept SendEbun&rsquo;s 10% commission on each gift.
        </span>
      </label>

      {/* Honeypot: off-screen for people, irresistible to bots. */}
      <div aria-hidden className="absolute -left-[9999px] h-px w-px overflow-hidden">
        <label>
          Website
          <input name="website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>

      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}

      <button type="submit" className={primary} disabled={busy}>
        {busy ? "Signing you up…" : "Sign up and add my gifts"}
      </button>
      <p className="text-center text-xs text-zinc-500">
        We check every business before its gifts go on sale, usually within a day.
      </p>
    </form>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="font-medium text-zinc-800">{label}</span>
      {children}
      {hint && <span className="text-xs text-zinc-500">{hint}</span>}
    </label>
  );
}
