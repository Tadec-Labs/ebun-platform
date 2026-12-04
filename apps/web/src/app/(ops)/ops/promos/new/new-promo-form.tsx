"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createPromoAction } from "../actions";

const input = "w-full rounded-lg border border-zinc-300 bg-white px-3 py-2";

/** Submit handled by hand, not <form action>, so a validation error doesn't wipe what was typed. */
export function NewPromoForm({ offers }: { offers: { value: string; label: string; sponsor: string }[] }) {
  const router = useRouter();
  const [values, setValues] = useState({
    offer: offers[0]?.value ?? "",
    title: "A gift from the SendEbun stand",
    senderDisplayName: offers[0] ? `SendEbun x ${offers[0].sponsor}` : "SendEbun",
    messageText: "",
    seats: "100",
    giftDays: "7",
    closesAt: "",
  });
  const [errors, setErrors] = useState<string[]>([]);
  const [pending, start] = useTransition();
  const set =
    (key: keyof typeof values) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
      setValues((v) => ({ ...v, [key]: e.target.value }));

  if (offers.length === 0) {
    return (
      <p className="max-w-2xl rounded-xl border border-zinc-200 bg-white p-5">
        No voucher gift has an approved partner yet. Add the sponsor&rsquo;s gift on Gifts first, then come back.
      </p>
    );
  }

  return (
    <form
      className="grid max-w-2xl gap-4 rounded-xl border border-zinc-200 bg-white p-5 shadow-sm sm:grid-cols-2"
      onSubmit={(e) => {
        e.preventDefault();
        setErrors([]);
        // datetime-local is the browser's own time (Lagos); send it as an exact instant.
        const closes = values.closesAt ? new Date(values.closesAt) : null;
        if (!closes || Number.isNaN(closes.getTime())) {
          setErrors(["Pick when claiming closes."]);
          return;
        }
        start(async () => {
          const result = await createPromoAction({ ...values, closesAt: closes.toISOString() });
          if (!result.ok) setErrors(result.errors);
          else router.push("/ops/promos");
        });
      }}
    >
      <Field label="Gift and sponsor" hint="The partner gives this voucher and redeems it on their counter link." wide>
        <select
          className={input}
          value={values.offer}
          onChange={(e) => {
            const next = offers.find((o) => o.value === e.target.value);
            setValues((v) => {
              const prev = offers.find((o) => o.value === v.offer);
              // Keep "From" in step with the sponsor, unless ops typed their own.
              const untouched = !prev || v.senderDisplayName === `SendEbun x ${prev.sponsor}`;
              return {
                ...v,
                offer: e.target.value,
                senderDisplayName: untouched && next ? `SendEbun x ${next.sponsor}` : v.senderDisplayName,
              };
            });
          }}
        >
          {offers.map((offer) => (
            <option key={offer.value} value={offer.value}>
              {offer.label}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Title" hint="Shown on the claim page.">
        <input className={input} value={values.title} onChange={set("title")} required maxLength={120} />
      </Field>
      <Field label="From" hint="Who the gift says it's from on the reveal.">
        <input
          className={input}
          value={values.senderDisplayName}
          onChange={set("senderDisplayName")}
          required
          maxLength={120}
        />
      </Field>
      <Field label="Message (optional)" hint="The words on the reveal." wide>
        <textarea className={input} rows={3} value={values.messageText} onChange={set("messageText")} maxLength={1000} />
      </Field>
      <Field label="Gifts to give">
        <input className={input} inputMode="numeric" value={values.seats} onChange={set("seats")} required />
      </Field>
      <Field label="Days to use it" hint="Short works best: people use a gift they'll lose soon. 7 to 90.">
        <input className={input} inputMode="numeric" value={values.giftDays} onChange={set("giftDays")} required />
      </Field>
      <Field label="Claiming closes">
        <input type="datetime-local" className={input} value={values.closesAt} onChange={set("closesAt")} required />
      </Field>
      {errors.length > 0 && (
        <ul role="alert" className="list-disc rounded-lg border border-red-200 bg-red-50 py-2 pr-3 pl-8 text-red-800 sm:col-span-2">
          {errors.map((m) => (
            <li key={m}>{m}</li>
          ))}
        </ul>
      )}
      <div className="sm:col-span-2">
        <button type="submit" disabled={pending} className="rounded-lg bg-zinc-900 px-4 py-2 font-medium text-white disabled:opacity-50">
          {pending ? "Creating…" : "Create promo"}
        </button>
      </div>
    </form>
  );
}

function Field({
  label,
  hint,
  wide,
  children,
}: {
  label: string;
  hint?: string;
  wide?: boolean;
  children: React.ReactNode;
}) {
  return (
    <label className={`flex flex-col gap-1 ${wide ? "sm:col-span-2" : ""}`}>
      <span className="font-medium">{label}</span>
      {children}
      {hint && <span className="text-xs text-zinc-500">{hint}</span>}
    </label>
  );
}
