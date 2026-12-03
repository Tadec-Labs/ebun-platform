"use client";

import { useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { claimGift } from "@/lib/claim/api";

/** White, 16px fields: iOS doesn't zoom on focus. Same as the send flow. */
const FIELD =
  "w-full min-w-0 rounded-2xl border-2 border-transparent bg-white px-4 py-3 text-base text-[#14281D] outline-none placeholder:text-[#6B8578] focus:border-[#F9A602]";

/**
 * Only the phone that claimed can reopen the gift: the API won't hand a
 * claimed gift's link to anyone else who types the same number. So this
 * browser keeps its own link, in case the tab is closed.
 */
const storageKey = (token: string) => `sendebun-claim:${token}`;

const noSubscribe = () => () => {};

function rememberedPath(token: string): string | null {
  try {
    const path = window.localStorage.getItem(storageKey(token));
    return path && /^\/reveal\/[0-9a-f-]{36}$/i.test(path) ? path : null;
  } catch {
    return null;
  }
}

export function ClaimForm({ token }: { token: string }) {
  const router = useRouter();
  // Read after hydration (the server can't see this browser's storage).
  const mine = useSyncExternalStore(
    noSubscribe,
    () => rememberedPath(token),
    () => null,
  );
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [consent, setConsent] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [gone, setGone] = useState<string | null>(null);

  const canSubmit = name.trim().length > 0 && phone.trim().length >= 10 && consent && !sending;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!canSubmit) return;
    setSending(true);
    setError(null);
    const result = await claimGift(token, { name: name.trim(), phone: phone.trim(), consent: true });
    if (result.kind === "ok") {
      try {
        window.localStorage.setItem(storageKey(token), result.revealPath);
      } catch {
        // Private mode: the gift still opens now, it just can't be reopened from here.
      }
      router.replace(result.revealPath);
      return; // keep the button disabled while the reveal loads
    }
    setSending(false);
    if (result.kind === "gone") setGone(result.message);
    else setError(result.message);
  }

  if (mine) {
    return (
      <button
        type="button"
        onClick={() => router.push(mine)}
        className="min-h-14 w-full text-base"
        style={{ background: "var(--action)", color: "var(--ink)" }}
      >
        Open my gift
      </button>
    );
  }

  if (gone) {
    return (
      <p className="text-base" style={{ color: "var(--cream)" }}>
        {gone}
      </p>
    );
  }

  return (
    <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-4 text-left">
      <label className="flex flex-col gap-2">
        <span className="text-sm" style={{ color: "var(--cream-dim)" }}>
          Your first name
        </span>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={60}
          autoComplete="given-name"
          className={FIELD}
        />
      </label>
      <label className="flex flex-col gap-2">
        <span className="text-sm" style={{ color: "var(--cream-dim)" }}>
          Your WhatsApp number
        </span>
        <input
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          maxLength={20}
          placeholder="0803 123 4567"
          className={FIELD}
        />
      </label>
      <label className="flex items-start gap-3 text-sm" style={{ color: "var(--cream-dim)" }}>
        <input
          type="checkbox"
          checked={consent}
          onChange={(e) => setConsent(e.target.checked)}
          className="mt-1 h-5 w-5 shrink-0"
        />
        <span>SendEbun can message me about my gift and future offers.</span>
      </label>
      {error && (
        <p role="alert" className="text-sm" style={{ color: "var(--gold-light)" }}>
          {error}
        </p>
      )}
      <button
        type="submit"
        disabled={!canSubmit}
        className="min-h-14 w-full text-base disabled:opacity-40"
        style={{ background: "var(--action)", color: "var(--ink)" }}
      >
        {sending ? "Opening your gift…" : "Claim my gift"}
      </button>
    </form>
  );
}
