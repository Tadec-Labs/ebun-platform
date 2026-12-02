"use client";

import { useEffect, useState, type ReactNode } from "react";
import { FulfillmentType } from "@ebun/types";
import { API_BASE_URL } from "@/lib/api-config";
import type { RecordedMedia } from "@/lib/media-recording/use-media-recorder";
import type { GiftCatalogItem } from "@/lib/gifts/types";
import { type OccasionId, messagePlaceholder } from "@/lib/occasions";
import { formatNaira } from "@/lib/format-money";
import { MediaRecorderPanel } from "./media-recorder-panel";
import { RevealPreview } from "./reveal-preview";
import { FIELD } from "./review-and-pay";
import { GiftArt } from "./gift-picker";

export type MessageType = "text" | "voice" | "video";
export type SendTiming = "now" | "scheduled";

// Recording durations match the Product Brief exactly: 60s voice, 30s video.
const MAX_VOICE_SECS = 60;
const MAX_VIDEO_SECS = 30;

export interface MessageDraft {
  recipientName: string;
  recipientPhone: string;
  messageType: MessageType;
  text: string;
  recordedMedia: RecordedMedia | null;
  sendTiming: SendTiming;
  scheduledFor: string; // datetime-local string, only meaningful when sendTiming === "scheduled"
  /**
   * Doorstep gifts, optional: the sender already knows where to bring it,
   * so the recipient never sees the address screen. Off by default — the
   * default is still "no address needed from you".
   */
  knowsAddress: boolean;
  deliveryAddress: string;
  deliveryArea: string;
  deliveryNote: string;
}

// Mirrors apps/api/src/orders/dto's PHONE_PATTERN exactly — keep these
// in sync. Client-side validation here is for immediate feedback only;
// the backend re-validates regardless and is the actual authority.
const PHONE_PATTERN = /^\+[1-9]\d{6,14}$/;

/**
 * People type Nigerian numbers the way they say them: 0803 123 4567.
 * Accept that (and 234…, and spaces or dashes anywhere) and send the
 * API the +234 form it requires, instead of asking the sender to know
 * country-code formatting. Anything else is passed through as typed and
 * validated as before (so +44… for a recipient abroad still works).
 */
export function normalizePhone(raw: string): string {
  const compact = raw.replace(/[\s\-().]/g, "");
  if (/^0[789]\d{9}$/.test(compact)) return `+234${compact.slice(1)}`;
  if (/^234[789]\d{9}$/.test(compact)) return `+${compact}`;
  return compact;
}
const MESSAGE_MAX_LENGTH = 2000;

/**
 * Who it's for and what you want to say — one screen, because that is
 * one thought. Splitting the recipient onto its own step made the flow
 * four gates long for a product competing with a bank transfer.
 *
 * The occasion lives here now rather than as the flow's first screen.
 * It was a full gate that collected nothing: CreateOrderDto has no
 * occasion field, so the only thing it ever did was choose a
 * placeholder and print a row on the review summary. Demoted to what it
 * actually is — a prompt for someone staring at an empty message box.
 */
export function Compose({
  gift,
  city = null,
  draft,
  occasion,
  onChangeDraft,
  onChangeGift,
  allowScheduling,
  allowRecordings: recordingsAvailable,
  allowGroup = false,
  groupMode = false,
  onChangeGroupMode,
  onContinue,
  payment,
}: {
  gift: GiftCatalogItem;
  /** Recipient's city: only areas shops there deliver to are offered. */
  city?: string | null;
  draft: MessageDraft;
  occasion: OccasionId | null;
  onChangeDraft: (draft: MessageDraft) => void;
  onChangeGift: () => void;
  allowScheduling: boolean;
  allowRecordings: boolean;
  /** "Chip in with friends" is on (GROUP_GIFTING). */
  allowGroup?: boolean;
  /** Starting a group gift instead of paying alone. */
  groupMode?: boolean;
  onChangeGroupMode?: (on: boolean) => void;
  onContinue: () => void;
  /**
   * The pay section, rendered under the message on the same screen when
   * the sender pays alone (see review-and-pay.tsx). Given whether the
   * message is complete, and what's missing if not. Absent for a group
   * gift, which keeps its own next step.
   */
  payment?: (ready: boolean, hint: string) => ReactNode;
}) {
  // A group gift carries the organiser's written note; voice and video
  // ride on a single sender's order, so the tabs step aside here.
  const allowRecordings = recordingsAvailable && !groupMode;
  const [touchedPhone, setTouchedPhone] = useState(false);
  const phoneIsValid = PHONE_PATTERN.test(normalizePhone(draft.recipientPhone));
  const isDoorstep = gift.deliveryType === FulfillmentType.Physical;
  const addressOk =
    !isDoorstep ||
    !draft.knowsAddress ||
    (draft.deliveryAddress.trim().length >= 8 && draft.deliveryArea.trim().length >= 2);
  const canContinue = draft.recipientName.trim().length > 0 && phoneIsValid && addressOk;

  // The shop's delivery areas, so the sender taps one instead of typing.
  const [areas, setAreas] = useState<string[]>([]);
  useEffect(() => {
    if (!isDoorstep) return;
    let cancelled = false;
    const query = city ? `?city=${encodeURIComponent(city)}` : "";
    fetch(`${API_BASE_URL}/gifts/${encodeURIComponent(gift.id)}/delivery-areas${query}`)
      .then((res) => (res.ok ? (res.json() as Promise<{ areas: string[] }>) : { areas: [] }))
      .then((body) => {
        if (!cancelled) setAreas(Array.isArray(body.areas) ? body.areas : []);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [gift.id, isDoorstep, city]);

  function set<K extends keyof MessageDraft>(key: K, value: MessageDraft[K]) {
    onChangeDraft({ ...draft, [key]: value });
  }

  const isRecordingMode =
    draft.messageType === "voice" || draft.messageType === "video";
  // A voice/video message needs its recording before payment: the file
  // travels with the order (see lib/orders/create-order.ts). If the tabs
  // are switched off mid-draft, recording mode can't be reached anyway.
  const readyForPayment =
    canContinue && (!isRecordingMode || (allowRecordings && draft.recordedMedia !== null));
  const hint = !canContinue
    ? "Add their name and WhatsApp number"
    : isRecordingMode && !draft.recordedMedia
      ? "Record your message, or switch to Write"
      : "";

  return (
    <>
      <button
        type="button"
        onClick={onChangeGift}
        className="mb-6 flex w-full items-center gap-3 rounded-full py-2 pr-5 pl-2 text-left"
        style={{ background: "var(--panel-raised)" }}
      >
        <GiftArt item={gift} className="size-12 shrink-0 rounded-full" />
        <span className="min-w-0 flex-1">
          <span
            className="block truncate text-[15px] font-bold"
            style={{ color: "var(--cream)" }}
          >
            {gift.name}
          </span>
          <span
            className="block text-xs"
            style={{ color: "var(--gold-light)" }}
          >
            {/* The all-in total, as on the gift page; the breakdown is on the pay step. */}
            {formatNaira(gift.totalPrice)} all-in
          </span>
        </span>
        <span
          className="shrink-0 text-[13px] font-bold underline underline-offset-2"
          style={{ color: "var(--cream-dim)" }}
        >
          Change
        </span>
      </button>

      {allowGroup && (
        // One toggle, not a second flow: the recipient, the note and the
        // reveal preview below are the same either way; only who pays
        // changes, and that's the next step.
        <button
          type="button"
          role="switch"
          aria-checked={groupMode}
          onClick={() => {
            if (!groupMode) {
              // An address and a recording don't travel with a group gift.
              onChangeDraft({
                ...draft,
                knowsAddress: false,
                deliveryAddress: "",
                deliveryArea: "",
                deliveryNote: "",
                messageType: "text",
                recordedMedia: null,
              });
            }
            onChangeGroupMode?.(!groupMode);
          }}
          className="mb-6 flex w-full items-center gap-3 rounded-[22px] border-2 p-4 text-left transition-colors"
          style={{
            borderColor: groupMode ? "var(--gold)" : "var(--border)",
            background: groupMode ? "var(--gold-glow)" : "transparent",
          }}
        >
          <span
            aria-hidden="true"
            className="relative h-5 w-9 flex-shrink-0 rounded-full transition-colors"
            style={{ background: groupMode ? "var(--gold)" : "var(--panel-raised)" }}
          >
            <span
              className="absolute top-0.5 h-4 w-4 rounded-full transition-all"
              style={{ left: groupMode ? "18px" : "2px", background: "var(--cream)" }}
            />
          </span>
          <span className="min-w-0">
            <span className="block text-sm" style={{ color: "var(--cream)" }}>
              Chip in with friends
            </span>
            <span className="block text-xs" style={{ color: "var(--cream-dim)" }}>
              Share one link in your WhatsApp group. Everyone pays their own share — no collecting money.
            </span>
          </span>
        </button>
      )}

      <h1 className="font-display pb-4 text-[38px] leading-none" style={{ color: "var(--cream)" }}>
        Who&rsquo;s it <em>for?</em>
      </h1>

      <div className={`flex flex-col gap-8 ${payment && !groupMode ? "pb-8" : "pb-44"}`}>
        <section className="grid grid-cols-[1fr_1.3fr] gap-3">
          <Field label="Their name">
            <input
              value={draft.recipientName}
              onChange={(e) => set("recipientName", e.target.value)}
              maxLength={200}
              placeholder="Ada"
              autoComplete="off"
              className={FIELD}
            />
          </Field>
          <Field
            label="Their WhatsApp"
            error={
              touchedPhone &&
              draft.recipientPhone.trim().length > 0 &&
              !phoneIsValid
                ? "Check the number, e.g. 0803 123 4567"
                : undefined
            }
          >
            <input
              value={draft.recipientPhone}
              onChange={(e) => set("recipientPhone", e.target.value)}
              onBlur={() => {
                setTouchedPhone(true);
                // Show them the number as it will be used.
                if (phoneIsValid) set("recipientPhone", normalizePhone(draft.recipientPhone));
              }}
              placeholder="0803 123 4567"
              inputMode="tel"
              autoComplete="off"
              className={FIELD}
            />
          </Field>
        </section>

        {isDoorstep && !groupMode && (
          <section className="flex flex-col gap-4">
            {!draft.knowsAddress ? (
              <button
                type="button"
                onClick={() => set("knowsAddress", true)}
                className="self-start text-left text-sm leading-relaxed"
                style={{ color: "var(--cream-dim)" }}
              >
                They add their address when they open it.{" "}
                <span className="font-bold underline underline-offset-2" style={{ color: "var(--gold-light)" }}>
                  I know it
                </span>
              </button>
            ) : (
              <>
                <Field label="Their address">
                  <textarea
                    value={draft.deliveryAddress}
                    onChange={(e) => set("deliveryAddress", e.target.value)}
                    rows={2}
                    maxLength={300}
                    placeholder="House number, street, estate"
                    className={`${FIELD} resize-none`}
                  />
                </Field>
                <Field label="Area">
                  {areas.length > 0 ? (
                    <select
                      value={draft.deliveryArea}
                      onChange={(e) => set("deliveryArea", e.target.value)}
                      className={`${FIELD} appearance-none`}
                    >
                      <option value="">Choose their area</option>
                      {areas.map((a) => (
                        <option key={a} value={a} style={{ color: "#111" }}>
                          {a}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      value={draft.deliveryArea}
                      onChange={(e) => set("deliveryArea", e.target.value)}
                      maxLength={80}
                      placeholder="e.g. Alagbaka, GRA"
                      className={FIELD}
                    />
                  )}
                </Field>
                <Field label="Landmark (optional)">
                  <input
                    value={draft.deliveryNote}
                    onChange={(e) => set("deliveryNote", e.target.value)}
                    maxLength={300}
                    placeholder="Blue gate, opposite the filling station"
                    className={FIELD}
                  />
                </Field>
                <button
                  type="button"
                  onClick={() =>
                    onChangeDraft({ ...draft, knowsAddress: false, deliveryAddress: "", deliveryArea: "", deliveryNote: "" })
                  }
                  className="self-start text-xs underline underline-offset-2"
                  style={{ color: "var(--cream-dim)" }}
                >
                  Let them add it instead
                </button>
              </>
            )}
          </section>
        )}

        {/*
          Sits above the message box, not below it. Buried under the
          composer it was the last thing on the screen and the first
          thing hidden by the sticky pay bar — the one element whose
          entire job is to be seen before the sender decides the effort
          is worth it. Up here it personalises the moment a name is
          typed, which is the earliest point Ebun can show what it is.
        */}
        <RevealPreview
          gift={gift}
          recipientName={draft.recipientName}
          message={draft.messageType === "text" ? draft.text : ""}
        />

        <section className="flex flex-col gap-4">
          <h2 className="font-display text-[28px] leading-none" style={{ color: "var(--cream)" }}>
            Say it your way
          </h2>
          <div className="flex gap-1 rounded-full p-1" style={{ background: "var(--panel-raised)" }}>
            <Tab
              label="Write"
              active={draft.messageType === "text"}
              onClick={() => set("messageType", "text")}
            />
            {allowRecordings && (
              <>
                <Tab
                  label="Voice"
                  active={draft.messageType === "voice"}
                  onClick={() => onChangeDraft({ ...draft, messageType: "voice", recordedMedia: null })}
                />
                <Tab
                  label="Video"
                  active={draft.messageType === "video"}
                  onClick={() => onChangeDraft({ ...draft, messageType: "video", recordedMedia: null })}
                />
              </>
            )}
          </div>

          {draft.messageType === "text" && (
            <>
              <textarea
                value={draft.text}
                onChange={(e) =>
                  set("text", e.target.value.slice(0, MESSAGE_MAX_LENGTH))
                }
                rows={5}
                placeholder={messagePlaceholder(occasion, draft.recipientName)}
                aria-label="Your message"
                className={`${FIELD} resize-none`}
              />
              {draft.text.length > MESSAGE_MAX_LENGTH - 200 && (
                <p
                  className="text-right text-[10px]"
                  style={{ color: "var(--cream-faint)" }}
                >
                  {draft.text.length}/{MESSAGE_MAX_LENGTH}
                </p>
              )}
            </>
          )}

          {draft.messageType === "voice" && (
            <MediaRecorderPanel
              kind="audio"
              maxDurationSecs={MAX_VOICE_SECS}
              initial={draft.recordedMedia}
              onRecorded={(media) => set("recordedMedia", media)}
              onCleared={() => set("recordedMedia", null)}
            />
          )}

          {draft.messageType === "video" && (
            <MediaRecorderPanel
              kind="video"
              maxDurationSecs={MAX_VIDEO_SECS}
              initial={draft.recordedMedia}
              onRecorded={(media) => set("recordedMedia", media)}
              onCleared={() => set("recordedMedia", null)}
            />
          )}
        </section>

        {/*
          Hidden, not disabled, while the sender delivers the link
          themselves: a scheduled gift needs something on Ebun's side to
          send it at the chosen time, and with automatic WhatsApp
          delivery off there is nothing. A greyed-out option would only
          raise the question of why. sendTiming stays "now" either way.
        */}
        {allowScheduling && (
        <section className="flex flex-col gap-3">
          <div className="flex gap-1 rounded-full p-1" style={{ background: "var(--panel-raised)" }}>
            <Tab
              label="Send now"
              active={draft.sendTiming === "now"}
              onClick={() => set("sendTiming", "now")}
            />
            <Tab
              label="Send later"
              active={draft.sendTiming === "scheduled"}
              onClick={() => set("sendTiming", "scheduled")}
            />
          </div>
          {draft.sendTiming === "scheduled" && (
            <>
              <input
                type="datetime-local"
                value={draft.scheduledFor}
                onChange={(e) => set("scheduledFor", e.target.value)}
                className="w-full border bg-transparent p-3 text-sm outline-none"
                style={{
                  borderColor: "var(--border-strong)",
                  color: "var(--cream)",
                  colorScheme: "dark",
                }}
              />
              <p
                className="text-[11px] leading-relaxed"
                style={{ color: "var(--cream-faint)" }}
              >
                Nothing reaches them before then — not even the link.
              </p>
            </>
          )}
        </section>
        )}
      </div>

      {payment && !groupMode ? (
        payment(readyForPayment, hint)
      ) : (
      <div
        className="fixed inset-x-0 bottom-0 z-30 border-t px-5 pt-4"
        style={{
          borderColor: "var(--border)",
          background: "rgba(var(--sendebun-background-rgb), 0.95)",
          backdropFilter: "blur(16px)",
          paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 1.25rem)",
        }}
      >
        <div className="mx-auto max-w-[440px]">
          <button
            type="button"
            onClick={onContinue}
            disabled={!readyForPayment}
            className="min-h-14 w-full text-base disabled:opacity-40"
            style={{ background: "var(--action)", color: "var(--ink)" }}
          >
            {groupMode ? "Continue to set up the group" : "Continue to payment"}
          </button>
          {!readyForPayment && (
            <p
              className="mt-2 text-center text-[11px] leading-relaxed"
              style={{ color: "var(--cream-faint)" }}
            >
              {!canContinue
                ? "Add their name and WhatsApp number to continue."
                : "Voice and video recording works, but sending one needs media storage that isn't live yet. Switch to Write to continue."}
            </p>
          )}
        </div>
      </div>
      )}
    </>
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
        <span className="text-[11px]" style={{ color: "var(--gold-light)" }}>
          {error}
        </span>
      )}
    </label>
  );
}

function Tab({
  label,
  active,
  onClick,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className="min-h-11 flex-1 rounded-full text-[15px] font-bold transition-colors"
      style={{
        background: active ? "var(--action)" : "transparent",
        color: active ? "var(--ink)" : "var(--cream)",
      }}
    >
      {label}
    </button>
  );
}
