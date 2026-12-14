"use client";

import { useState } from "react";
import { API_BASE_URL } from "@/lib/api-config";
import { isPlainSentence } from "@/lib/orders/create-order";

// The app's fields and button (Same Paper): white boxes with a hairline,
// forest when focused, one forest pill.
const input =
  "w-full rounded-[14px] border-[1.5px] border-[#DCE5DE] bg-white px-4 py-3 text-base font-semibold text-[#03432A] outline-none transition-colors placeholder:font-medium placeholder:text-[#7D978A] focus:border-[#03432A] disabled:bg-[#F4F1E8]";
const primary =
  "font-display flex h-14 w-full items-center justify-center rounded-full bg-[#03432A] px-6 text-[16px] tracking-[-0.01em] text-white transition-colors hover:bg-[#022E1D] disabled:opacity-60";
const card = "rounded-[28px] bg-white p-6 shadow-[0_0_0_1.5px_#DCE5DE,0_20px_50px_rgba(3,30,20,0.06)] sm:p-8";

type Mode = "start" | "links";

/**
 * Posts straight from the browser to the API — not through a server
 * action — so the API's per-IP limit (5 an hour) counts each company's
 * own address. Through a server action every request would arrive from
 * Vercel's IP and one busy hour would lock everyone out.
 *
 * Never shows the private link: it is emailed to the address given,
 * which is what proves the person controls that inbox.
 */
export function StartForm() {
  const [mode, setMode] = useState<Mode>("start");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const value = (name: string) => String(form.get(name) ?? "").trim();
    const email = mode === "start" ? value("contactEmail") : value("email");
    const body =
      mode === "start"
        ? {
            companyName: value("companyName"),
            contactName: value("contactName"),
            contactEmail: email,
            contactPhone: value("contactPhone") || undefined,
            website: value("website") || undefined,
          }
        : { email, website: value("website") || undefined };

    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`${API_BASE_URL}/companies/${mode === "start" ? "start" : "links"}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (res.ok) {
        setSentTo(email);
        return;
      }
      if (res.status === 429) {
        setError("That's a lot of tries from here. Please wait an hour, or email hello@ebun.com.ng.");
        return;
      }
      const payload = (await res.json().catch(() => ({}))) as { message?: string | string[] };
      const message = Array.isArray(payload.message) ? payload.message.join(" ") : payload.message;
      // The API's own sentences are shown as they are; validation output
      // meant for developers (field names, "must be an email") is not.
      setError(
        message && isPlainSentence(message)
          ? message
          : res.status >= 500
            ? "Something went wrong on our side. Please try again in a moment."
            : "Please check the details above, then try again.",
      );
    } catch {
      setError("Couldn't reach SendEbun. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  if (sentTo) {
    return (
      <div className={card} role="status">
        <span className="flex size-12 items-center justify-center rounded-full bg-[#7EE3A0]" aria-hidden="true">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#03432A" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
            <path d="M5 12.5l4.5 4.5L19 7.5" />
          </svg>
        </span>
        <p className="font-display mt-4 text-[26px] leading-[1.15]">Check your email</p>
        <p className="mt-2 text-[16px] leading-[1.5] text-[#2E5A47]">
          We&rsquo;ve sent your private link to <span className="font-bold text-[#03432A]">{sentTo}</span>. Open it
          on the computer you&rsquo;ll use to set things up. It takes about ten minutes, with your list to hand.
        </p>
        <p className="mt-3 text-[14px] text-[#5A7A6C]">
          Nothing after a few minutes? Check spam, or{" "}
          <button
            type="button"
            className="font-bold text-[#03432A] underline underline-offset-4"
            onClick={() => {
              setSentTo(null);
              setMode("links");
            }}
          >
            ask for it again
          </button>
          .
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className={`relative flex flex-col gap-4 ${card}`}>
      <div>
        <p className="font-display text-[26px] leading-[1.15]">
          {mode === "start" ? "Start your company’s gifts" : "Get your links again"}
        </p>
        <p className="mt-1.5 text-[15px] leading-[1.45] text-[#5A7A6C]">
          {mode === "start"
            ? "No account or password. We email you a private link to set everything up."
            : "We'll email the links for every campaign started with this address."}
        </p>
      </div>

      {mode === "start" ? (
        <>
          <Field label="Company name">
            <input name="companyName" required minLength={2} maxLength={120} autoComplete="organization" className={input} />
          </Field>
          <Field label="Your name">
            <input name="contactName" required minLength={2} maxLength={120} autoComplete="name" className={input} />
          </Field>
          <Field label="Work email" hint="Your private link goes here.">
            <input name="contactEmail" type="email" required maxLength={254} autoComplete="email" className={input} />
          </Field>
          <Field label="Phone (optional)" hint="So we can help if you get stuck.">
            <input name="contactPhone" type="tel" maxLength={20} autoComplete="tel" placeholder="0803 123 4567" className={input} />
          </Field>
        </>
      ) : (
        <Field label="Email you used">
          <input name="email" type="email" required maxLength={254} autoComplete="email" className={input} />
        </Field>
      )}

      {/* Honeypot: off-screen for people, irresistible to bots. */}
      <div aria-hidden className="absolute -left-[9999px] h-px w-px overflow-hidden">
        <label>
          Website
          <input name="website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>

      {error && (
        <p role="alert" className="text-[14px] leading-snug font-semibold text-[#B42318]">
          {error}
        </p>
      )}

      <button type="submit" className={primary} disabled={busy}>
        {busy ? "Sending…" : mode === "start" ? "Email me my link" : "Email my links"}
      </button>

      <p className="text-center text-[14px] text-[#5A7A6C]">
        {mode === "start" ? "Started one already? " : "New here? "}
        <button
          type="button"
          className="font-bold text-[#03432A] underline underline-offset-4"
          onClick={() => {
            setError(null);
            setMode(mode === "start" ? "links" : "start");
          }}
        >
          {mode === "start" ? "Get your links again" : "Start a campaign"}
        </button>
      </p>
    </form>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-[13px] font-bold text-[#3C6150]">{label}</span>
      {children}
      {hint && <span className="text-[12.5px] text-[#5A7A6C]">{hint}</span>}
    </label>
  );
}
