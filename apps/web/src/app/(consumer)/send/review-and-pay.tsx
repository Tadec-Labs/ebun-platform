"use client";

import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import { FulfillmentType } from "@ebun/types";
import { CreateOrderError, createOrder } from "@/lib/orders/create-order";
import { formatNaira } from "@/lib/format-money";
import { track } from "@/lib/analytics";
import type { GiftCatalogItem } from "@/lib/gifts/types";
import { normalizePhone, type MessageDraft } from "./compose";
import { GiftArt } from "./gift-picker";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * The sender's own name and email, kept on this phone after a payment so
 * the next gift is one tap shorter. Only the sender's details, never the
 * recipient's; anyone can overwrite them in the fields.
 */
const SENDER_KEY = "sendebun.sender";

function readSender(): string {
  try {
    return window.localStorage.getItem(SENDER_KEY) ?? "";
  } catch {
    return "";
  }
}

function saveSender(name: string, email: string): void {
  try {
    window.localStorage.setItem(SENDER_KEY, JSON.stringify({ name, email }));
  } catch {
    // Private mode or storage off: they type it again next time.
  }
}

function parseSender(raw: string): { name: string; email: string } {
  try {
    const v = JSON.parse(raw) as { name?: unknown; email?: unknown };
    return {
      name: typeof v.name === "string" ? v.name : "",
      email: typeof v.email === "string" ? v.email : "",
    };
  } catch {
    return { name: "", email: "" };
  }
}

const noSubscription = () => () => undefined;

/**
 * Checkout: its own screen after the message (Theo, 2 Dec: keep the
 * message and the money apart). What they're sending and to whom, at a
 * glance, then who's paying and the Pay button. The sender's details are
 * remembered on this phone, so a returning sender only checks and taps.
 */
export function ReviewAndPay({
  gift,
  city = null,
  message,
  onBack,
  onUseText,
}: {
  gift: GiftCatalogItem;
  /** Recipient's city slug; the API refuses a shop gift without one. */
  city?: string | null;
  message: MessageDraft;
  /** Back to the message, with everything kept. */
  onBack: () => void;
  /** A recording that won't save: switch to a written message instead. */
  onUseText: () => void;
}) {
  const saved = parseSender(useSyncExternalStore(noSubscription, readSender, () => ""));
  // null until typed in: until then the details saved on this phone show.
  const [nameInput, setSenderName] = useState<string | null>(null);
  const [emailInput, setSenderEmail] = useState<string | null>(null);
  const senderName = nameInput ?? saved.name;
  const senderEmail = emailInput ?? saved.email;
  const [touched, setTouched] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const emailIsValid = EMAIL_PATTERN.test(senderEmail.trim());
  const canSubmit = senderName.trim().length > 0 && emailIsValid;

  async function handlePay() {
    if (!canSubmit || submitting) return;
    setSubmitting(true);
    setError(null);

    const recorded =
      (message.messageType === "voice" || message.messageType === "video") && message.recordedMedia
        ? message.recordedMedia
        : null;

    try {
      const result = await createOrder(
        {
          giftTemplateId: gift.id,
          recipientCity: city ?? undefined,
          recipientName: message.recipientName.trim(),
          recipientPhone: normalizePhone(message.recipientPhone),
          senderName: senderName.trim(),
          senderEmail: senderEmail.trim(),
          // Text left over from the Write tab isn't sent with a recording:
          // the sender never saw it as part of that message.
          senderMessage: recorded ? undefined : message.text.trim() || undefined,
          messageType: recorded ? (message.messageType as "voice" | "video") : "text",
          scheduledSendAt:
            message.sendTiming === "scheduled" && message.scheduledFor
              ? new Date(message.scheduledFor).toISOString()
              : undefined,
          ...(gift.deliveryType === FulfillmentType.Physical && message.knowsAddress
            ? {
                deliveryAddress: message.deliveryAddress.trim(),
                deliveryArea: message.deliveryArea.trim(),
                deliveryNote: message.deliveryNote.trim() || undefined,
              }
            : {}),
        },
        recorded ? { blob: recorded.blob, durationSecs: recorded.durationSecs } : undefined,
      );
      // Real redirect to Paystack's hosted checkout — this is the
      // actual payment, not a mock. Nothing to do after this beyond
      // leaving the page; Paystack returns the sender to
      // WEB_APP_BASE_URL's configured callback once they've paid (or
      // abandoned), independent of this component's lifecycle.
      saveSender(senderName.trim(), senderEmail.trim());
      track("checkout_started", { flow: "gift" });
      window.location.href = result.checkoutUrl;
    } catch (e) {
      setError(
        e instanceof CreateOrderError
          ? e.message
          : "Something went wrong. Please try again.",
      );
      setSubmitting(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={onBack}
        className="mb-4 self-start text-[13px] font-bold underline-offset-4 hover:underline"
        style={{ color: "var(--cream-dim)" }}
      >
        ← Back to your message
      </button>

      <section aria-labelledby="pay-heading" className="flex flex-col gap-4 pb-48">
        <h1 id="pay-heading" className="font-display text-[38px] leading-[1.05]" style={{ color: "var(--cream)" }}>
          Check and <em>pay</em>
        </h1>

        <div className="flex items-center gap-3 rounded-[24px] p-3" style={{ background: "var(--panel)", boxShadow: "0 0 0 1.5px var(--border)" }}>
          <GiftArt item={gift} className="size-14 shrink-0 rounded-full" />
          <div className="flex min-w-0 flex-col">
            <span className="truncate text-[15px] font-bold" style={{ color: "var(--cream)" }}>
              {gift.name}
            </span>
            <span className="truncate text-[13px]" style={{ color: "var(--cream-dim)" }}>
              To {message.recipientName.trim()} · {normalizePhone(message.recipientPhone)}
            </span>
            <span className="text-[13px]" style={{ color: "var(--gold-light)" }}>
              {message.messageType === "text" ? "Written message" : message.messageType === "voice" ? "Voice note" : "Video message"}
            </span>
          </div>
        </div>

        <h2 className="font-display pt-2 text-[24px] leading-[1.1]" style={{ color: "var(--cream)" }}>
          From you
        </h2>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Your name">
            <input
              value={senderName}
              onChange={(e) => setSenderName(e.target.value)}
              maxLength={200}
              placeholder="Segun"
              autoComplete="name"
              className={FIELD}
            />
          </Field>
          <Field
            label="Email, for your receipt"
            error={
              touched && senderEmail.trim().length > 0 && !emailIsValid
                ? "That doesn't look like a valid email"
                : undefined
            }
          >
            <input
              type="email"
              value={senderEmail}
              onChange={(e) => setSenderEmail(e.target.value)}
              onBlur={() => setTouched(true)}
              placeholder="you@example.com"
              autoComplete="email"
              inputMode="email"
              className={FIELD}
            />
          </Field>
        </div>

        <div className="flex flex-col gap-2 rounded-[24px] p-4" style={{ background: "var(--panel)", boxShadow: "0 0 0 1.5px var(--border)" }}>
          {/* The fee is its own line on purpose: the gift costs what it
              costs at the counter, and the sender can see that. */}
          <SummaryRow label="Gift" value={formatNaira(gift.basePrice)} />
          {gift.deliveryFee > 0 && <SummaryRow label="Delivery to their door" value={formatNaira(gift.deliveryFee)} />}
          {gift.serviceFee > 0 && <SummaryRow label="Service fee" value={formatNaira(gift.serviceFee)} />}
          {gift.deliveryType === FulfillmentType.Physical && !message.knowsAddress && (
            // Answers the question every sender of a hamper has: "but I
            // didn't give an address". They don't need one.
            <p className="text-xs leading-relaxed" style={{ color: "var(--cream-dim)" }}>
              {message.recipientName.trim() || "They"} add the address when they open it. The surprise stays intact.
            </p>
          )}
          <div className="flex items-baseline justify-between border-t pt-2.5" style={{ borderColor: "var(--border)" }}>
            <span className="text-sm font-bold" style={{ color: "var(--cream)" }}>
              Total
            </span>
            <span className="font-display text-[28px] leading-none" style={{ color: "var(--gold)" }}>
              {formatNaira(gift.totalPrice)}
            </span>
          </div>
        </div>
      </section>

      <div
        className="fixed inset-x-0 bottom-0 z-30 border-t px-5 pt-4"
        style={{
          borderColor: "var(--border)",
          background: "rgba(var(--sendebun-background-rgb), 0.96)",
          backdropFilter: "blur(16px)",
          paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 1.25rem)",
        }}
      >
        <div className="mx-auto max-w-[440px]">
          {error && (
            <p role="alert" className="mb-2 text-center text-[13px] font-semibold leading-snug" style={{ color: "var(--error)" }}>
              {error}
              {/* A recording that won't save must never stand between a
                  sender and paying: offer the way out, not just "try again". */}
              {message.messageType !== "text" && message.recordedMedia && (
                <>
                  {" "}
                  <button type="button" onClick={onUseText} className="underline underline-offset-2">
                    Write your message instead
                  </button>
                </>
              )}
            </p>
          )}
          {/* Above the button, not under it: read before paying, which
              is what makes it agreement rather than small print. */}
          <p className="mb-2.5 text-center text-[11px] leading-relaxed" style={{ color: "var(--cream-faint)" }}>
            By paying you agree to our{" "}
            <Link href="/terms" target="_blank" className="underline underline-offset-2">
              Terms
            </Link>{" "}
            and{" "}
            <Link href="/refunds" target="_blank" className="underline underline-offset-2">
              Refund policy
            </Link>
            . How we use your and the recipient&rsquo;s details:{" "}
            <Link href="/privacy" target="_blank" className="underline underline-offset-2">
              Privacy
            </Link>
            .
          </p>
          <button
            type="button"
            onClick={() => void handlePay()}
            disabled={!canSubmit || submitting}
            className="min-h-14 w-full text-base disabled:opacity-40"
            style={{ background: "var(--action)", color: "var(--ink)" }}
          >
            {submitting
              ? message.recordedMedia && message.messageType !== "text"
                ? "Sending your recording…"
                : "Redirecting to Paystack…"
              : `Pay ${formatNaira(gift.totalPrice)}`}
          </button>
        </div>
      </div>
    </>
  );
}

function SummaryRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-start justify-between gap-4 text-sm">
      <span style={{ color: "var(--cream-dim)" }}>{label}</span>
      <span className="text-right" style={{ color: "var(--cream)" }}>
        {value}
      </span>
    </div>
  );
}

function Field({
  label,
  error,
  children,
}: {
  label: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="flex min-w-0 flex-col gap-1.5">
      <span className="text-[13px] font-bold" style={{ color: "var(--cream-dim)" }}>
        {label}
      </span>
      {children}
      {error && (
        <span role="alert" className="text-[12.5px] font-semibold leading-snug" style={{ color: "var(--error)" }}>
          {error}
        </span>
      )}
    </label>
  );
}

/** A white, rounded field. 16px text, so iOS doesn't zoom in on focus. */
export const FIELD =
  "w-full min-w-0 rounded-[14px] border-[1.5px] border-[#DCE5DE] bg-white px-4 py-3 text-base font-semibold text-[#03432A] outline-none transition-colors placeholder:font-medium placeholder:text-[#7D978A] focus:border-[#03432A]";
