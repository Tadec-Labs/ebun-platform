"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { formatNaira } from "@/lib/format-money";
import type {
  AddPeopleResult,
  Campaign,
  CampaignCatalogueItem,
  CampaignPerson,
} from "@/lib/company/api";
import { useMediaRecorder } from "@/lib/media-recording/use-media-recorder";
import { isPlainSentence } from "@/lib/orders/create-order";
import {
  addPeopleAction,
  checkoutAction,
  clearMessageAction,
  clearPeopleAction,
  removePersonAction,
  reopenAction,
  saveDetailsAction,
  setGiftsAction,
} from "./actions";

/** Vercel refuses bigger request bodies; the in-browser recorder stays well under it. */
const MAX_UPLOAD_BYTES = 4_000_000;

type StepNo = 1 | 2 | 3 | 4;

const STEPS: { no: StepNo; title: string }[] = [
  { no: 1, title: "Your message" },
  { no: 2, title: "The gift" },
  { no: 3, title: "Who it\u2019s for" },
  { no: 4, title: "Review and pay" },
];

/** What each step's Back and Continue do. Continue saves the step first. */
interface StepNav {
  back?: () => void;
  next: () => void;
}

/**
 * Setting up a campaign as guided steps ("Option A", 14 Dec 2026): the
 * steps on the left, one step at a time in the middle, and on the right
 * what staff will see plus the running total.
 *
 * Continue saves the step before moving on, so a typed-but-unsaved
 * message can no longer leave Pay locked with no clue why. All four steps
 * stay mounted (only one is shown), so moving between them never throws
 * away something typed. Each step still saves on its own: HR can do the
 * list today and the CEO's video tomorrow. Once checkout starts the API
 * freezes everything (what's charged is what's on screen), and this page
 * says so rather than offering edits that would fail.
 */
export function CampaignSetup({
  campaign,
  catalogue,
  people,
}: {
  campaign: Campaign;
  catalogue: CampaignCatalogueItem[];
  people: CampaignPerson[];
}) {
  const locked = campaign.status !== "draft";
  const done: Record<StepNo, boolean> = {
    1: !campaign.missing.some((m) => stepFor(m) === 1),
    2: campaign.options.length > 0 && !campaign.missing.some((m) => stepFor(m) === 2),
    3: campaign.recipientsCount > 0 && !campaign.missing.some((m) => stepFor(m) === 3),
    4: false,
  };
  const firstOpen: StepNo = locked ? 4 : !done[1] ? 1 : !done[2] ? 2 : !done[3] ? 3 : 4;
  const [step, setStep] = useState<StepNo>(firstOpen);

  function go(to: StepNo) {
    setStep(to);
    // Back to the top of the step, so its heading is the first thing read.
    document.getElementById("campaign-setup")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  const nav = (no: StepNo): StepNav => ({
    back: no > 1 ? () => go((no - 1) as StepNo) : undefined,
    next: () => go(Math.min(4, no + 1) as StepNo),
  });

  return (
    <div id="campaign-setup" className="mx-auto grid w-full max-w-[1320px] scroll-mt-4 grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[230px_minmax(0,1fr)] lg:gap-8 xl:grid-cols-[240px_minmax(0,1fr)_300px]">
      <nav aria-label="Steps" className="flex min-w-0 flex-col gap-4">
        <div>
          <p className="text-[13px] font-semibold text-[#5A7A6C]">{campaign.companyName}</p>
          <p className="font-display mt-1 text-[22px] leading-[1.15]">Set up your gift</p>
        </div>
        <ol className="relative -mx-5 flex gap-2 overflow-x-auto px-5 pb-1 [scrollbar-width:none] lg:mx-0 lg:flex-col lg:gap-1 lg:overflow-visible lg:px-0">
          {STEPS.map((s) => (
            <li key={s.no} className="shrink-0">
              <StepLink
                no={s.no}
                title={s.title}
                state={s.no === step ? "now" : done[s.no] ? "done" : "todo"}
                sub={stepSummary(s.no, campaign)}
                onClick={() => go(s.no)}
              />
            </li>
          ))}
        </ol>
      </nav>

      <div className="flex min-w-0 flex-col gap-4">
        {locked && <LockedNotice />}
        <section
          aria-labelledby={`step-${step}-heading`}
          className="relative overflow-hidden rounded-[24px] bg-white p-5 shadow-[0_0_0_1.5px_#DCE5DE,0_14px_40px_rgba(3,30,20,0.05)] sm:p-8"
        >
          <div hidden={step !== 1}>
            <StepHead no={1} title="Your message" lead="What everyone hears or reads first, and when it goes out." />
            <MessageStep campaign={campaign} locked={locked} nav={nav(1)} />
          </div>
          <div hidden={step !== 2}>
            <StepHead no={2} title="Choose the gift" lead="Pick one gift for everyone, or up to three and let each person choose." />
            <GiftStep campaign={campaign} catalogue={catalogue} locked={locked} nav={nav(2)} />
          </div>
          <div hidden={step !== 3}>
            <StepHead no={3} title={"Who it\u2019s for"} lead="Everyone on this list gets their own link and their own gift." />
            <PeopleStep campaign={campaign} people={people} locked={locked} nav={nav(3)} />
          </div>
          <div hidden={step !== 4}>
            <StepHead no={4} title="Review and pay" lead={"One payment for everyone. Nothing goes out until it\u2019s paid."} />
            <PayStep campaign={campaign} nav={nav(4)} goTo={go} />
          </div>
        </section>
      </div>

      <aside className="flex flex-col gap-4 lg:col-start-2 xl:sticky xl:top-6 xl:col-start-auto xl:self-start">
        <p className="text-[13px] font-bold text-[#3C6150]">What they&rsquo;ll see</p>
        <Preview campaign={campaign} />
        <div className="rounded-[20px] bg-white p-5 shadow-[0_0_0_1.5px_#DCE5DE]">
          <p className="text-[13px] font-semibold text-[#5A7A6C]">Total so far</p>
          <p className="font-display mt-1 text-[26px] leading-none tabular-nums">
            {campaign.quote ? formatNaira(campaign.quote.amountDue) : "\u2014"}
          </p>
          <p className="mt-2 text-[13px] text-[#5A7A6C]">
            {campaign.recipientsCount} {campaign.recipientsCount === 1 ? "person" : "people"}
            {campaign.quote ? " \u00b7 fee included" : " \u00b7 choose a gift to see it"}
          </p>
        </div>
      </aside>
    </div>
  );
}

/** One line under each step's name, so progress reads without opening it. */
function stepSummary(no: StepNo, campaign: Campaign): string {
  if (no === 1) {
    const kind = campaign.message.type === "voice" ? "Voice note" : campaign.message.type === "video" ? "Video" : "Written";
    return campaign.message.type !== "text" || campaign.message.text ? `${kind} \u00b7 ${campaign.title}` : campaign.title;
  }
  if (no === 2) {
    const n = campaign.options.length;
    return n === 0 ? "Not chosen yet" : n === 1 ? campaign.options[0].name : `${n} to choose from`;
  }
  if (no === 3) {
    const n = campaign.recipientsCount;
    return n === 0 ? "No one yet" : `${n} ${n === 1 ? "person" : "people"}`;
  }
  return campaign.quote ? formatNaira(campaign.quote.amountDue) : "Opens when the rest is done";
}

function StepLink({
  no,
  title,
  sub,
  state,
  onClick,
}: {
  no: StepNo;
  title: string;
  sub: string;
  state: "now" | "done" | "todo";
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={state === "now" ? "step" : undefined}
      className={`flex min-h-14 w-full items-center gap-3 rounded-2xl px-3.5 py-2.5 text-left transition-colors ${
        state === "now" ? "bg-white shadow-[0_0_0_1.5px_#DCE5DE]" : "hover:bg-white/60"
      }`}
    >
      <span
        aria-hidden="true"
        className={`font-display flex size-7 shrink-0 items-center justify-center rounded-full text-[13px] ${
          state === "done"
            ? "bg-[#7EE3A0] text-[#03432A]"
            : state === "now"
              ? "bg-[#03432A] text-white"
              : "text-[#5A7A6C] shadow-[inset_0_0_0_2px_#CFE0D4]"
        }`}
      >
        {state === "done" ? <TickIcon /> : no}
      </span>
      <span className="flex min-w-0 flex-col">
        <span className="font-display text-[15px] leading-tight tracking-[-0.01em] whitespace-nowrap">
          {title}
          {state === "done" && <span className="sr-only"> (done)</span>}
        </span>
        <span className="max-w-[170px] truncate text-[12.5px] text-[#5A7A6C]">{sub}</span>
      </span>
    </button>
  );
}

function StepHead({ no, title, lead }: { no: StepNo; title: string; lead: string }) {
  return (
    <div className="mb-6">
      <p className="text-[13px] font-semibold text-[#5A7A6C]">Step {no} of 4</p>
      <h1 id={`step-${no}-heading`} className="font-display mt-1 text-[28px] leading-[1.1] sm:text-[32px]">
        {title}
      </h1>
      <p className="mt-2 text-[15.5px] leading-[1.45] text-[#2E5A47]">{lead}</p>
    </div>
  );
}

/** Back, a quiet "Saved", and Continue: the same row at the foot of every step. */
function StepFooter({
  nav,
  nextLabel,
  onNext,
  pending = false,
  status,
}: {
  nav: StepNav;
  nextLabel: string;
  onNext: () => void;
  pending?: boolean;
  status?: React.ReactNode;
}) {
  return (
    <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t-[1.5px] border-[#DCE5DE] pt-5">
      {nav.back ? (
        <button type="button" className={secondary} onClick={nav.back} disabled={pending}>
          <span aria-hidden="true">&larr;</span> Back
        </button>
      ) : (
        <span />
      )}
      <span className="order-last w-full text-center text-[13px] font-semibold sm:order-none sm:w-auto" aria-live="polite">
        {status}
      </span>
      <button type="button" className={primary} onClick={onNext} disabled={pending}>
        {pending ? "Saving\u2026" : nextLabel} {!pending && <span aria-hidden="true">&rarr;</span>}
      </button>
    </div>
  );
}

function SavedNote() {
  return (
    <span className="inline-flex items-center gap-1.5 text-[#1C7A50]">
      <TickIcon /> Saved
    </span>
  );
}

function TickIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  );
}

/**
 * What a staff member sees when they open their link, drawn from what's
 * saved: the headline, who it's from, the kind of message, and the gifts
 * to choose from. Night theme, like the real reveal page.
 */
function Preview({ campaign }: { campaign: Campaign }) {
  const from = campaign.senderDisplayName?.trim() || campaign.companyName;
  const options = campaign.options.slice(0, 3);
  const m = campaign.message;
  return (
    <div className="rounded-[30px] bg-[#022A1B] px-4 pt-5 pb-4 text-white shadow-[0_0_0_6px_#FFFFFF,0_24px_50px_rgba(3,30,20,0.18)]">
      <p className="text-[12px] font-semibold text-[#B5D3C1]">From {from}</p>
      <p className="font-display mt-1 text-[21px] leading-[1.15]">{campaign.title}</p>
      <div className="mt-3 flex items-center gap-2.5 rounded-2xl bg-white/[0.08] px-3 py-2.5">
        <span aria-hidden="true" className="flex size-8 shrink-0 items-center justify-center rounded-full bg-[#7EE3A0] text-[#03432A]">
          {m.type === "text" ? (
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
              <path d="M4 20h4L19 9l-4-4L4 16v4z" />
            </svg>
          ) : (
            <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor">
              <path d="M8 5.5v13l10.5-6.5z" />
            </svg>
          )}
        </span>
        <span className="line-clamp-2 text-[12.5px] leading-snug text-[#DCF0E3]">
          {m.type === "voice"
            ? `Your voice note${m.durationSecs ? ` \u00b7 ${clock(m.durationSecs)}` : ""}`
            : m.type === "video"
              ? `Your video${m.durationSecs ? ` \u00b7 ${clock(m.durationSecs)}` : ""}`
              : m.text || "Your message appears here."}
        </span>
      </div>
      <p className="mt-4 mb-2 text-[12.5px] font-bold text-[#DCF0E3]">{options.length > 1 ? "Pick your gift" : "Your gift"}</p>
      {options.length === 0 ? (
        <p className="rounded-2xl bg-white/[0.08] px-3 py-4 text-center text-[12.5px] text-[#B5D3C1]">
          The gift you choose shows here.
        </p>
      ) : (
        <div className="flex flex-col gap-2">
          {options.map((o, i) => (
            <div
              key={o.giftTemplateId}
              className={`flex items-center gap-2.5 rounded-2xl p-2 ${i === 0 ? "bg-white text-[#03432A]" : "bg-white/[0.08]"}`}
            >
              {o.imageUrl ? (
                // eslint-disable-next-line @next/next/no-img-element -- R2 gift photos
                <img src={o.imageUrl} alt="" className="size-10 shrink-0 rounded-xl object-cover" />
              ) : (
                <span className="size-10 shrink-0 rounded-xl bg-[#DDF3E2]" />
              )}
              <span className="line-clamp-1 text-[13.5px] font-bold">{o.name}</span>
            </div>
          ))}
        </div>
      )}
      <div className="font-display mt-3 flex h-11 items-center justify-center rounded-full bg-[#F9A602] text-[14px] text-[#03432A]">
        {options.length > 1 ? "Choose this gift" : "Open my gift"}
      </div>
      <p className="mt-3 text-center text-[11.5px] text-[#B5D3C1]">Updates as each step is saved</p>
    </div>
  );
}

/** 75 -> "1:15". */
function clock(secs: number): string {
  const s = Math.max(0, Math.round(secs));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function LockedNotice() {
  return (
    <div role="status" className="rounded-[20px] bg-[#FFF0C2] px-5 py-4 text-[14.5px] leading-[1.5] text-[#5C3B00] shadow-[inset_0_0_0_1.5px_#F1D78C]">
      Payment has started, so this campaign is locked: what you pay for is exactly what&rsquo;s here. Use
      &ldquo;Change something&rdquo; in step 4 to edit it again.
    </div>
  );
}

function Errors({ errors }: { errors: string[] }) {
  if (errors.length === 0) return null;
  return (
    <ul
      role="alert"
      className="flex flex-col gap-1 rounded-[16px] bg-[#FFF5F3] px-4 py-3 text-[14px] leading-[1.45] font-semibold text-[#B42318] shadow-[inset_0_0_0_1.5px_#F3C7BF]"
    >
      {errors.map((e) => (
        <li key={e}>{e}</li>
      ))}
    </ul>
  );
}

const input =
  "w-full rounded-[14px] border-[1.5px] border-[#DCE5DE] bg-white px-4 py-3 text-[15px] font-semibold text-[#03432A] outline-none transition-colors placeholder:font-medium placeholder:text-[#7D978A] focus:border-[#03432A] disabled:bg-[#F4F1E8] disabled:text-[#5A7A6C]";
const primary =
  "font-display inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-[#03432A] px-6 text-[15px] tracking-[-0.01em] text-white transition-colors hover:bg-[#022E1D] disabled:bg-[#B9CDBF]";
const secondary =
  "font-display inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-white px-5 text-[15px] tracking-[-0.01em] text-[#03432A] shadow-[inset_0_0_0_2px_#03432A] transition-colors hover:bg-[#EEF6F0] disabled:opacity-50";
const label = "text-[13px] font-bold text-[#3C6150]";
const hint = "text-[12.5px] text-[#5A7A6C]";

/** ISO -> value for <input type="datetime-local"> in the viewer's own time. */
function toLocalInput(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// ------------------------------------------------------------------ 1

function MessageStep({ campaign, locked, nav }: { campaign: Campaign; locked: boolean; nav: StepNav }) {
  const router = useRouter();
  const [title, setTitle] = useState(campaign.title);
  const [from, setFrom] = useState(campaign.senderDisplayName ?? "");
  const [text, setText] = useState(campaign.message.text ?? "");
  const [when, setWhen] = useState<"now" | "later">(campaign.sendAt ? "later" : "now");
  const [sendAt, setSendAt] = useState(toLocalInput(campaign.sendAt));
  const [days, setDays] = useState(campaign.giftDays);
  const [mode, setMode] = useState<"text" | "voice" | "video">(campaign.message.type);
  const [errors, setErrors] = useState<string[]>([]);
  const [saved, setSaved] = useState(false);
  const [pending, start] = useTransition();
  // Typed but not saved was the trap: the page looked done and Pay stayed
  // locked. Continue now saves first, and the footer says when there
  // are changes still to save.
  const dirty =
    title.trim() !== campaign.title ||
    from.trim() !== (campaign.senderDisplayName ?? "") ||
    text.trim() !== (campaign.message.text ?? "") ||
    (when === "later" ? toLocalInput(campaign.sendAt) !== sendAt : campaign.sendAt !== null) ||
    days !== campaign.giftDays;

  /** Saves what's typed, then (if given) moves on. Nothing to save: just moves on. */
  function save(then?: () => void) {
    setErrors([]);
    if (locked || !dirty) {
      then?.();
      return;
    }
    setSaved(false);
    start(async () => {
      if (!title.trim()) {
        setErrors(["Add a headline, like \u201cThank you for an amazing year\u201d."]);
        return;
      }
      if (when === "later" && !sendAt) {
        setErrors(["Choose the date and time the gifts go out."]);
        return;
      }
      const result = await saveDetailsAction({
        title: title.trim(),
        senderDisplayName: from.trim(),
        messageText: text.trim(),
        sendAt: when === "later" ? new Date(sendAt).toISOString() : null,
        giftDays: days,
      });
      if (!result.ok) setErrors(result.errors);
      else {
        setSaved(true);
        router.refresh();
        then?.();
      }
    });
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-5 sm:grid-cols-2">
        <label className="flex flex-col gap-1.5">
          <span className={label}>The headline they see</span>
          <input className={input} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} disabled={locked} placeholder="Thank you for an amazing 2026" />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className={label}>Who it&rsquo;s from</span>
          <input className={input} value={from} onChange={(e) => setFrom(e.target.value)} maxLength={120} disabled={locked} placeholder="Kunle Adeyemi, CEO" />
          <span className={hint}>Leave blank to say {campaign.companyName}.</span>
        </label>
      </div>

      <div className="flex flex-col gap-2.5">
        <span className={label}>The message</span>
        <div className="flex gap-1 self-start rounded-[14px] bg-white p-1 shadow-[0_0_0_1.5px_#DCE5DE]">
          {(["text", ...(campaign.mediaEnabled ? (["video", "voice"] as const) : [])] as const).map((m) => (
            <button
              key={m}
              type="button"
              disabled={locked}
              onClick={() => setMode(m)}
              aria-pressed={mode === m}
              className={`min-h-10 rounded-[10px] px-4 text-[14px] font-bold ${mode === m ? "bg-[#DDF3E2] text-[#03432A]" : "text-[#3C6150]"}`}
            >
              {m === "text" ? "Write" : m === "video" ? "Video" : "Voice note"}
            </button>
          ))}
        </div>
        {mode === "text" ? (
          <>
            <textarea
              className={`${input} min-h-32 resize-y font-medium leading-relaxed`}
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={1000}
              disabled={locked}
              placeholder="Thank you for everything you did this year…"
            />
            {campaign.message.type !== "text" && (
              <p className={hint}>
                You also have a recording saved. They&rsquo;ll get both; remove the recording to send words only.
              </p>
            )}
          </>
        ) : (
          <Recorder kind={mode} campaign={campaign} locked={locked} />
        )}
        {mode !== "text" && (
          <label className="flex flex-col gap-1.5">
            <span className={label}>A line to go with it (optional)</span>
            <input className={input} value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} disabled={locked} />
          </label>
        )}
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        <fieldset className="flex flex-col gap-2">
          <legend className={`${label} mb-2`}>When it goes out</legend>
          <label className="flex min-h-11 items-center gap-2.5 text-[15px] font-semibold">
            <input type="radio" className="size-[18px] accent-[#03432A]" checked={when === "now"} onChange={() => setWhen("now")} disabled={locked} />
            As soon as it&rsquo;s paid
          </label>
          <label className="flex min-h-11 items-center gap-2.5 text-[15px] font-semibold">
            <input type="radio" className="size-[18px] accent-[#03432A]" checked={when === "later"} onChange={() => setWhen("later")} disabled={locked} />
            On a date
          </label>
          {when === "later" && (
            <input type="datetime-local" className={input} value={sendAt} onChange={(e) => setSendAt(e.target.value)} disabled={locked} />
          )}
        </fieldset>
        <label className="flex flex-col gap-1.5">
          <span className={label}>Time to claim it</span>
          <select className={input} value={days} onChange={(e) => setDays(Number(e.target.value))} disabled={locked}>
            {[14, 30, 60, 90].map((d) => (
              <option key={d} value={d}>
                {d} days
              </option>
            ))}
          </select>
          <span className={hint}>Unclaimed gifts after this are credited back to you.</span>
        </label>
      </div>

      <Errors errors={errors} />
      <StepFooter
        nav={nav}
        nextLabel={locked ? "Next: the gift" : dirty ? "Save and continue" : "Continue"}
        onNext={() => save(nav.next)}
        pending={pending}
        status={
          locked ? null : dirty ? (
            <span className="text-[#7A4E00]">Changes not saved yet</span>
          ) : saved || campaign.missing.every((m) => stepFor(m) !== 1) ? (
            <SavedNote />
          ) : null
        }
      />
    </div>
  );
}

function Recorder({ kind, campaign, locked }: { kind: "voice" | "video"; campaign: Campaign; locked: boolean }) {
  const router = useRouter();
  const maxSecs = kind === "video" ? 30 : 60;
  const { status, elapsedSecs, recorded, stream, problem, countdown, start, stop, cancel, reset } = useMediaRecorder({
    kind: kind === "video" ? "video" : "audio",
    maxDurationSecs: maxSecs,
  });
  const preview = useRef<HTMLVideoElement | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (preview.current) preview.current.srcObject = stream;
  }, [stream]);

  const current = campaign.message.type === kind ? campaign.message.playbackUrl : null;

  async function upload() {
    if (!recorded) return;
    if (recorded.blob.size > MAX_UPLOAD_BYTES) {
      setErrors(["That recording is too large to send. Please record a shorter one."]);
      return;
    }
    setErrors([]);
    setBusy(true);
    const form = new FormData();
    form.set("kind", kind);
    form.set("durationSecs", String(Math.max(1, Math.round(recorded.durationSecs))));
    const ext = recorded.blob.type.includes("webm") ? "webm" : recorded.blob.type.includes("ogg") ? "ogg" : kind === "video" ? "mp4" : "m4a";
    form.set("media", recorded.blob, `message.${ext}`);
    try {
      const res = await fetch("/company/upload-message", { method: "POST", body: form });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { message?: string | string[] };
        const said = Array.isArray(body.message) ? body.message[0] : body.message;
        setErrors([said && isPlainSentence(said) ? said : "Couldn\u2019t save your recording. Please try again."]);
        return;
      }
      reset();
      router.refresh();
    } catch {
      setErrors(["Couldn't reach SendEbun. Check your connection and try again."]);
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    const result = await clearMessageAction();
    setBusy(false);
    if (!result.ok) setErrors(result.errors);
    else router.refresh();
  }

  return (
    <div className="flex flex-col gap-3 rounded-[18px] bg-[#EEF6F0] p-4">
      {current && !recorded && (
        <div className="flex flex-col gap-2">
          <p className="text-[13px] font-bold text-[#1C7A50]">Saved. This is what people will see.</p>
          {kind === "video" ? (
            <video src={current} controls playsInline className="max-h-72 w-full rounded-lg bg-black" />
          ) : (
            <audio src={current} controls className="w-full" />
          )}
          {!locked && (
            <button type="button" className={`${secondary} self-start`} onClick={remove} disabled={busy}>
              Remove recording
            </button>
          )}
        </div>
      )}

      {!locked && (
        <>
          {status === "unsupported" && <p>Recording isn&rsquo;t supported in this browser. Try Chrome or Safari on a phone.</p>}
          {status === "permission-denied" && (
            <p>Allow the {kind === "video" ? "camera and microphone" : "microphone"} for this site, then try again.</p>
          )}
          {problem && <p className="font-semibold text-[#B42318]">{problem}</p>}
          {status === "checking" && <p className="text-[#3C6150]">Checking your video…</p>}
          {(status === "recording" || status === "countdown") && (
            <div className="relative">
              {kind === "video" && (
                <video ref={preview} autoPlay muted playsInline className="max-h-72 w-full rounded-lg bg-black" />
              )}
              {status === "countdown" && (
                <p
                  aria-live="assertive"
                  className={
                    kind === "video"
                      ? "absolute inset-0 flex items-center justify-center text-6xl font-semibold text-white"
                      : "text-base font-bold text-[#03432A]"
                  }
                >
                  {kind === "video" ? countdown : `Recording starts in ${countdown}…`}
                </p>
              )}
            </div>
          )}
          {recorded && (
            kind === "video" ? (
              <video src={`${recorded.url}#t=0.1`} preload="metadata" controls playsInline className="max-h-72 w-full rounded-lg bg-black" />
            ) : (
              <audio src={recorded.url} controls className="w-full" />
            )
          )}
          <div className="flex flex-wrap items-center gap-2">
            {status === "countdown" && (
              <button type="button" className={secondary} onClick={cancel}>
                Cancel
              </button>
            )}
            {status !== "recording" && status !== "countdown" && status !== "checking" && !recorded && (
              <button type="button" className={primary} onClick={() => void start()}>
                {current ? "Record a new one" : kind === "video" ? "Record video" : "Record voice note"}
              </button>
            )}
            {status === "recording" && (
              <button type="button" className={primary} onClick={stop}>
                Stop · {elapsedSecs}s / {maxSecs}s
              </button>
            )}
            {recorded && (
              <>
                <button type="button" className={primary} onClick={() => void upload()} disabled={busy}>
                  {busy ? "Saving…" : "Use this"}
                </button>
                <button type="button" className={secondary} onClick={reset} disabled={busy}>
                  Record again
                </button>
              </>
            )}
          </div>
          <p className={hint}>Up to {maxSecs} seconds. Record on a phone held upright, somewhere quiet.</p>
        </>
      )}
      <Errors errors={errors} />
    </div>
  );
}

// ------------------------------------------------------------------ 2

function GiftStep({
  campaign,
  catalogue,
  locked,
  nav,
}: {
  campaign: Campaign;
  catalogue: CampaignCatalogueItem[];
  locked: boolean;
  nav: StepNav;
}) {
  const router = useRouter();
  const [chosen, setChosen] = useState<string[]>(campaign.options.map((o) => o.giftTemplateId));
  const [errors, setErrors] = useState<string[]>([]);
  const [pending, start] = useTransition();
  const changed =
    chosen.length !== campaign.options.length ||
    chosen.some((id, i) => campaign.options[i]?.giftTemplateId !== id);

  // Options already chosen but since gone off sale stay visible, so they can be removed.
  const items = useMemo(() => {
    const ids = new Set(catalogue.map((c) => c.id));
    const gone = campaign.options
      .filter((o) => !ids.has(o.giftTemplateId))
      .map((o) => ({
        id: o.giftTemplateId,
        name: o.name,
        description: o.description,
        category: "",
        imageUrl: o.imageUrl,
        deliveryType: o.deliveryType,
        giftValue: o.giftValue,
        deliveryFee: o.deliveryFee,
        seatPrice: o.seatPrice,
        nationwide: false,
        cities: [] as string[],
        unavailable: true,
      }));
    return [...gone, ...catalogue.map((c) => ({ ...c, unavailable: false }))];
  }, [catalogue, campaign.options]);

  function toggle(id: string) {
    setErrors([]);
    setChosen((current) =>
      current.includes(id) ? current.filter((x) => x !== id) : current.length >= 3 ? current : [...current, id],
    );
  }

  const cityName = useMemo(
    () => new Map((campaign.cities ?? []).map((c) => [c.slug, c.name])),
    [campaign.cities],
  );

  /** Saves the picked gifts if they changed, then moves on. */
  function saveAndContinue() {
    setErrors([]);
    if (locked) return nav.next();
    if (chosen.length === 0) {
      setErrors(["Pick at least one gift to continue."]);
      return;
    }
    if (!changed) return nav.next();
    start(async () => {
      const result = await setGiftsAction(chosen);
      if (!result.ok) setErrors(result.errors);
      else {
        router.refresh();
        nav.next();
      }
    });
  }

  const dearest = Math.max(0, ...items.filter((i) => chosen.includes(i.id)).map((i) => i.seatPrice));

  return (
    <div className="flex flex-col gap-5">
      {campaign.cities && campaign.cities.length > 0 && (
        <MainCity campaign={campaign} locked={locked} />
      )}
      {catalogue.length === 0 && (
        <p className="rounded-[18px] border-2 border-dashed border-[#CFE0D4] p-5 text-[#3C6150]">
          No gifts are available right now. SendEbun will be in touch.
        </p>
      )}
      <ul className="grid gap-3.5 sm:grid-cols-2 2xl:grid-cols-3">
        {items.map((item) => {
          const on = chosen.includes(item.id);
          const order = chosen.indexOf(item.id) + 1;
          const full = !on && chosen.length >= 3;
          return (
            <li key={item.id}>
              <button
                type="button"
                disabled={locked || full}
                onClick={() => toggle(item.id)}
                aria-pressed={on}
                aria-label={on ? `${item.name}, choice ${order} of ${chosen.length}. Tap to remove.` : undefined}
                className={`relative flex h-full w-full flex-col overflow-hidden rounded-[20px] bg-white text-left transition-shadow disabled:opacity-55 ${
                  on ? "shadow-[0_0_0_3px_#03432A]" : "shadow-[0_0_0_1.5px_#DCE5DE] hover:shadow-[0_0_0_2px_#9DBAA8]"
                }`}
              >
                <div className="flex h-36 items-center justify-center bg-[#EEF6F0]">
                  {item.imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element -- R2 gift photos
                    <img src={item.imageUrl} alt="" className="h-full w-full object-cover" />
                  ) : (
                    // eslint-disable-next-line @next/next/no-img-element -- decorative sticker
                    <img src="/partners/st-topgift.webp" alt="" className="h-24 w-auto" />
                  )}
                </div>
                {!locked && !item.unavailable && (
                  <span
                    aria-hidden="true"
                    className={`font-display absolute top-2.5 right-2.5 flex h-8 items-center justify-center rounded-full text-[13px] ${
                      on ? "w-8 bg-[#03432A] text-white" : full ? "hidden" : "bg-white px-3 text-[#03432A] shadow-[0_2px_6px_rgba(3,30,20,0.15)]"
                    }`}
                  >
                    {on ? order : "+ Add"}
                  </span>
                )}
                <div className="flex flex-1 flex-col gap-1 p-3.5">
                  <p className="font-display text-[15px] leading-tight tracking-[-0.01em]">{item.name}</p>
                  <p className={hint}>
                    {item.deliveryType === "physical" ? "Delivered to their door" : "Collected at a partner"}
                  </p>
                  <p className="mt-auto flex items-baseline justify-between gap-2 pt-1.5">
                    <span className="whitespace-nowrap">
                      <span className="font-display text-[15px] tabular-nums">{formatNaira(item.seatPrice)}</span>
                      {item.deliveryFee > 0 && <span className="ml-1 text-[11.5px] font-medium text-[#5A7A6C]">incl. delivery</span>}
                    </span>
                    {!item.unavailable && (item.nationwide || (item.cities?.length ?? 0) > 0) && (
                      <span className="truncate text-[12px] text-[#5A7A6C]">
                        {item.nationwide
                          ? "Anywhere in Nigeria"
                          : (item.cities ?? []).map((c) => cityName.get(c) ?? c).join(", ")}
                      </span>
                    )}
                  </p>
                  {item.unavailable && <p className="text-[12.5px] font-bold text-[#B42318]">No longer available. Tap to remove it.</p>}
                </div>
              </button>
            </li>
          );
        })}
      </ul>
      {chosen.length > 0 && (
        <div className="flex gap-3 rounded-[16px] bg-[#DDF3E2] px-4 py-3.5 text-[14px] leading-[1.45] font-semibold">
          <span aria-hidden="true">&#10022;</span>
          <p>
            {chosen.length === 1
              ? "Everyone gets this gift. Add up to two more to let each person choose."
              : `${chosen.length} of 3 picked. Each person chooses between them. Everyone is priced at the dearest, ${formatNaira(
                  dearest,
                )}, and if someone picks a cheaper one the difference comes back to you.`}
          </p>
        </div>
      )}
      <Errors errors={errors} />
      <StepFooter
        nav={nav}
        nextLabel={locked ? "Next: your people" : changed ? "Save and continue" : "Continue"}
        onNext={saveAndContinue}
        pending={pending}
        status={
          locked ? null : changed && chosen.length > 0 ? (
            <span className="text-[#7A4E00]">Not saved yet</span>
          ) : chosen.length > 0 ? (
            <SavedNote />
          ) : (
            <span className="text-[#5A7A6C]">0 of 3 picked</span>
          )
        }
      />
    </div>
  );
}

/**
 * Where most of the people are. Anyone on the list without a city of
 * their own is treated as being here, and the gifts above are the ones
 * shops in the campaign's cities can hand over.
 */
function MainCity({ campaign, locked }: { campaign: Campaign; locked: boolean }) {
  const router = useRouter();
  const [city, setCity] = useState(campaign.defaultCity ?? "");
  const [errors, setErrors] = useState<string[]>([]);
  const [pending, start] = useTransition();

  // Saves the moment a city is picked: one less button to forget.
  function choose(next: string) {
    const previous = city;
    setCity(next);
    setErrors([]);
    start(async () => {
      const result = await saveDetailsAction({ defaultCity: next || null });
      if (!result.ok) {
        setCity(previous);
        setErrors(result.errors);
      } else router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-2 rounded-[18px] bg-[#F4F1E8] p-4 sm:p-5">
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] sm:items-end">
        <label className="flex flex-col gap-1.5">
          <span className={label}>Where are most of your people?</span>
          <select className={input} value={city} disabled={locked || pending} onChange={(e) => choose(e.target.value)}>
          <option value="">Choose a city</option>
          {(campaign.cities ?? []).map((c) => (
            <option key={c.slug} value={c.slug}>
              {c.name}
            </option>
          ))}
          </select>
        </label>
        <p className={`${hint} sm:pb-3`}>
          {pending ? (
            "Saving\u2026"
          ) : (
            <>
              People elsewhere? Add a <strong>city</strong> column to your list in step 3. Each person only sees gifts
              that work where they are.
            </>
          )}
        </p>
      </div>
      <Errors errors={errors} />
    </div>
  );
}

// ------------------------------------------------------------------ 3

function PeopleStep({
  campaign,
  people,
  locked,
  nav,
}: {
  campaign: Campaign;
  people: CampaignPerson[];
  locked: boolean;
  nav: StepNav;
}) {
  const router = useRouter();
  const [list, setList] = useState("");
  const [result, setResult] = useState<AddPeopleResult | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [showAll, setShowAll] = useState(false);
  const [pending, start] = useTransition();
  const shown = showAll ? people : people.slice(0, 25);

  /**
   * Adds what's pasted. With `then`, moves on afterwards, but only when
   * every line went in: a line that needs fixing keeps them here.
   */
  function add(then?: () => void) {
    setErrors([]);
    start(async () => {
      const res = await addPeopleAction(list);
      if (!res.ok) {
        setErrors(res.errors);
        return;
      }
      setResult(res.data);
      setList("");
      router.refresh();
      if (then && res.data.problems.length === 0) then();
    });
  }

  function saveAndContinue() {
    setErrors([]);
    if (locked) return nav.next();
    if (list.trim()) return add(nav.next);
    if (campaign.recipientsCount === 0) {
      setErrors(["Add at least one person to continue: paste your list above, or upload a file."]);
      return;
    }
    nav.next();
  }

  return (
    <div className="flex flex-col gap-5">
      {!locked && (
        <>
          <p className="text-[15px] leading-[1.5] text-[#2E5A47]">
            Paste from Excel or Google Sheets, or upload a CSV. A <strong>name</strong> and <strong>phone</strong> are
            enough; an <strong>email</strong> lets us send each person their link. Add a <strong>city</strong> column
            if people are in different cities, and a <strong>note</strong> (team, department) to see it in your report.
          </p>
          <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_200px]">
            <textarea
              aria-label="Your list"
              className={`${input} min-h-36 font-[ui-monospace,SFMono-Regular,Menlo,Consolas,monospace] text-[13px] font-medium`}
              value={list}
              onChange={(e) => setList(e.target.value)}
              placeholder={"name, phone, email, city, note\nAda Obi, 08031234567, ada@company.ng, Abuja, Finance"}
            />
            <label className="flex min-h-28 cursor-pointer flex-col items-center justify-center gap-1.5 rounded-[16px] border-2 border-dashed border-[#B9CDBF] p-4 text-center hover:bg-[#EEF6F0]">
              {/* eslint-disable-next-line @next/next/no-img-element -- decorative sticker */}
              <img src="/partners/st-ribbon.webp" alt="" className="h-12 w-auto" />
              <span className="font-display text-[14px]">Upload a CSV</span>
              <span className={hint}>It fills the box, ready to add</span>
              <input
                type="file"
                accept=".csv,.txt,text/csv,text/plain"
                className="sr-only"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (file) setList(await file.text());
                  e.target.value = "";
                }}
              />
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" className={secondary} disabled={pending || !list.trim()} onClick={() => add()}>
              {pending ? "Adding\u2026" : "Add to list"}
            </button>
          </div>
        </>
      )}

      {result && (
        <div className="rounded-[16px] bg-[#EEF6F0] px-4 py-3.5 text-[14.5px]" role="status">
          <p>
            Added <strong>{result.added}</strong>
            {result.alreadyOnList > 0 && <> &middot; {result.alreadyOnList} already on the list</>} &middot; {result.total} in total.
          </p>
          {result.problems.length > 0 && (
            <div className="mt-3 rounded-[14px] bg-[#FFF5F3] px-4 py-3 text-[#7A2117] shadow-[inset_0_0_0_1.5px_#F3C7BF]">
              <p className="font-bold text-[#B42318]">
                {result.problems.length === 1 ? "1 line needs a fix" : `${result.problems.length} lines need a fix`}. Fix
                {result.problems.length === 1 ? " it" : " them"}, paste {result.problems.length === 1 ? "it" : "them"} again, and add.
                Everyone else is saved.
              </p>
              <ul className="mt-1.5 list-disc pl-5 leading-[1.5]">
                {result.problems.map((p) => (
                  <li key={`${p.line}-${p.reason}`}>
                    Line {p.line}: {p.reason}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      <div className="flex items-center justify-between">
        <p className="font-display text-[17px]">
          {campaign.recipientsCount} {campaign.recipientsCount === 1 ? "person" : "people"} on the list
        </p>
        {!locked && people.length > 0 && (
          <button
            type="button"
            className="min-h-10 text-[13px] font-bold text-[#B42318] hover:underline"
            onClick={() =>
              start(async () => {
                if (!window.confirm(`Remove all ${people.length} people from the list?`)) return;
                const res = await clearPeopleAction();
                if (!res.ok) setErrors(res.errors);
                else router.refresh();
              })
            }
          >
            Clear the list
          </button>
        )}
      </div>
      {people.length > 0 && (
        <div className="relative overflow-x-auto rounded-[16px] shadow-[0_0_0_1.5px_#DCE5DE]">
          <table className="w-full min-w-[560px] text-left text-[14px]">
            <thead className="bg-[#F4F1E8] text-[12.5px] text-[#3C6150]">
              <tr>
                <th className="px-3 py-2.5 font-bold">Name</th>
                <th className="px-3 py-2.5 font-bold">Phone</th>
                <th className="px-3 py-2.5 font-bold">Email</th>
                <th className="px-3 py-2.5 font-bold">City</th>
                <th className="px-3 py-2.5 font-bold">Note</th>
                <th>
                  <span className="sr-only">Remove</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF2EF]">
              {shown.map((p) => (
                <tr key={p.id}>
                  <td className="px-3 py-2">{p.name}</td>
                  <td className="px-3 py-2 tabular-nums">{p.phone}</td>
                  <td className="px-3 py-2">{p.email ?? <span className="text-[#7A4E00]">No email: share their link on WhatsApp</span>}</td>
                  <td className="px-3 py-2 text-[#3C6150]">
                    {p.city
                      ? (campaign.cities?.find((c) => c.slug === p.city)?.name ?? p.city)
                      : <span className="text-[#5A7A6C]">Main city</span>}
                  </td>
                  <td className="px-3 py-2 text-[#3C6150]">{p.note}</td>
                  <td className="px-3 py-2 text-right">
                    {!locked && (
                      <button
                        type="button"
                        aria-label={`Remove ${p.name}`}
                        className="min-h-9 text-[13px] font-semibold text-[#5A7A6C] hover:text-[#B42318]"
                        onClick={() =>
                          start(async () => {
                            const res = await removePersonAction(p.id);
                            if (!res.ok) setErrors(res.errors);
                            else router.refresh();
                          })
                        }
                      >
                        Remove
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {people.length > 25 && (
        <button type="button" className="min-h-10 self-start text-[13px] font-bold underline underline-offset-4" onClick={() => setShowAll(!showAll)}>
          {showAll ? "Show fewer" : `Show all ${people.length}`}
        </button>
      )}
      <Errors errors={errors} />
      <StepFooter
        nav={nav}
        nextLabel={locked ? "Next: review" : list.trim() ? "Add and continue" : "Continue"}
        onNext={saveAndContinue}
        pending={pending}
        status={
          !locked && list.trim() ? (
            <span className="text-[#7A4E00]">Not added yet</span>
          ) : campaign.recipientsCount > 0 ? (
            <SavedNote />
          ) : null
        }
      />
    </div>
  );
}

// ------------------------------------------------------------------ 4

function PayStep({ campaign, nav, goTo }: { campaign: Campaign; nav: StepNav; goTo: (step: StepNo) => void }) {
  const router = useRouter();
  const [errors, setErrors] = useState<string[]>([]);
  const [pending, start] = useTransition();
  const q = campaign.quote;
  const blocked = campaign.status === "draft" && campaign.missing.length > 0;

  function pay() {
    start(async () => {
      setErrors([]);
      if (campaign.status === "awaiting_payment") {
        const reopened = await reopenAction();
        if (!reopened.ok) {
          setErrors(reopened.errors);
          return;
        }
      }
      const result = await checkoutAction();
      if (!result.ok) {
        setErrors(result.errors);
        router.refresh();
        return;
      }
      window.location.href = result.data.checkoutUrl;
    });
  }

  return (
    <div className="flex flex-col gap-5">
      <ReviewList campaign={campaign} goTo={goTo} />

      {q ? (
        <dl className="grid grid-cols-[1fr_auto] gap-x-6 gap-y-2.5 rounded-[18px] bg-[#F4F1E8] p-5 text-[15px]">
          <dt className="text-[#3C6150]">
            {q.recipients} {q.recipients === 1 ? "gift" : "gifts"} &times; {formatNaira(q.seatPrice)}
          </dt>
          <dd className="text-right font-semibold tabular-nums">{formatNaira(q.giftTotal)}</dd>
          <dt className="text-[#3C6150]">SendEbun fee ({q.feeBps / 100}%)</dt>
          <dd className="text-right font-semibold tabular-nums">{formatNaira(q.fee)}</dd>
          <dt className="font-display border-t-[1.5px] border-[#DCE5DE] pt-3 text-[17px]">Total</dt>
          <dd className="font-display border-t-[1.5px] border-[#DCE5DE] pt-3 text-right text-[26px] leading-none tabular-nums">
            {formatNaira(q.amountDue)}
          </dd>
        </dl>
      ) : (
        <p className="text-[#3C6150]">Choose a gift to see the total.</p>
      )}

      {blocked && (
        <div className="rounded-[16px] bg-[#FFF0C2] px-4 py-3.5 text-[14.5px] text-[#5C3B00] shadow-[inset_0_0_0_1.5px_#F1D78C]">
          <p className="font-bold">Before you can pay:</p>
          <ul className="mt-1.5 flex flex-col gap-1">
            {campaign.missing.map((m) => (
              <li key={m}>
                <button type="button" onClick={() => goTo(stepFor(m))} className="text-left underline underline-offset-4">
                  {m} (step {stepFor(m)})
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <p className={hint}>
        You pay once, by card or bank transfer, through Paystack. Gifts unclaimed after{" "}
        {campaign.giftDays} days — and the difference when someone picks a cheaper option — are credited to your next
        campaign. A receipt comes from Paystack to {campaign.contactEmail}.
      </p>

      <Errors errors={errors} />
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t-[1.5px] border-[#DCE5DE] pt-5">
        {nav.back ? (
          <button type="button" className={secondary} onClick={nav.back} disabled={pending}>
            <span aria-hidden="true">&larr;</span> Back
          </button>
        ) : (
          <span />
        )}
        {campaign.status === "awaiting_payment" && (
          <button
            type="button"
            className={secondary}
            disabled={pending}
            onClick={() =>
              start(async () => {
                const res = await reopenAction();
                if (!res.ok) setErrors(res.errors);
                else router.refresh();
              })
            }
          >
            Change something
          </button>
        )}
        <button type="button" className={`${primary} min-h-14 px-8 text-[16px]`} disabled={pending || blocked || !q} onClick={pay}>
          {pending ? "Opening Paystack\u2026" : q ? `Pay ${formatNaira(q.amountDue)}` : "Pay"}
        </button>
      </div>
      {blocked && (
        <p className="text-right text-[13px] font-semibold text-[#7A4E00]">
          {campaign.missing.length === 1 ? "One thing left" : `${campaign.missing.length} things left`} before you can
          pay.
        </p>
      )}
    </div>
  );
}

/** Steps 1 to 3 at a glance, each with a way back to change it. */
function ReviewList({ campaign, goTo }: { campaign: Campaign; goTo: (step: StepNo) => void }) {
  const from = campaign.senderDisplayName?.trim() || campaign.companyName;
  const kind = campaign.message.type === "voice" ? "voice note" : campaign.message.type === "video" ? "video" : "written message";
  const gifts = campaign.options.map((o) => o.name);
  const rows: { no: StepNo; title: string; text: string }[] = [
    {
      no: 1,
      title: "Message",
      text: `\u201c${campaign.title}\u201d \u00b7 ${kind} from ${from} \u00b7 ${
        campaign.sendAt ? `goes out ${new Date(campaign.sendAt).toLocaleString("en-NG", { dateStyle: "medium", timeStyle: "short" })}` : "goes out as soon as it\u2019s paid"
      }`,
    },
    {
      no: 2,
      title: "Gift",
      text: gifts.length === 0 ? "Not chosen yet" : gifts.length === 1 ? gifts[0] : `They choose: ${gifts.join(", ")}`,
    },
    {
      no: 3,
      title: "People",
      text: campaign.recipientsCount === 0 ? "No one yet" : `${campaign.recipientsCount} ${campaign.recipientsCount === 1 ? "person" : "people"} \u00b7 ${campaign.giftDays} days to claim`,
    },
  ];
  return (
    <ul className="flex flex-col divide-y divide-[#EEF2EF] rounded-[18px] shadow-[0_0_0_1.5px_#DCE5DE]">
      {rows.map((r) => (
        <li key={r.no} className="flex items-start gap-4 px-4 py-3.5">
          <span className="w-16 shrink-0 text-[13px] font-bold text-[#3C6150]">{r.title}</span>
          <span className="min-w-0 grow text-[14.5px] leading-[1.45]">{r.text}</span>
          <button type="button" onClick={() => goTo(r.no)} className="shrink-0 text-[13px] font-bold underline underline-offset-4">
            Edit<span className="sr-only"> {r.title.toLowerCase()}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/** Which step fixes a "before you pay" item — the API's wording names the thing. */
function stepFor(missing: string): 1 | 2 | 3 {
  const m = missing.toLowerCase();
  if (m.includes("gift") || m.includes("can't be bought")) return 2;
  if (m.includes("people") || m.includes("sending to")) return 3;
  return 1; // message, send time
}

/** After Paystack sends them back: wait for the webhook to confirm, re-reading every few seconds. */
export function ConfirmingPayment() {
  const router = useRouter();
  const [waited, setWaited] = useState(0);
  useEffect(() => {
    if (waited >= 40) return;
    const t = setTimeout(() => {
      router.refresh();
      setWaited((w) => w + 1);
    }, 3000);
    return () => clearTimeout(t);
  }, [waited, router]);
  return (
    <div role="status" className="rounded-[24px] bg-white px-6 py-8 text-center shadow-[0_0_0_1.5px_#DCE5DE]">
      <p className="font-display text-[22px]">Confirming your payment…</p>
      <p className="mt-2 text-[15px] text-[#3C6150]">
        {waited < 40
          ? "This usually takes a few seconds. Keep this page open."
          : "It's taking longer than usual. If you paid, you'll get an email from Paystack — refresh this page in a few minutes."}
      </p>
    </div>
  );
}
