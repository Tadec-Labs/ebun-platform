"use client";

import { useState, useTransition } from "react";
import { useConfirm } from "@/components/ui/feedback";
import type { OnboardingStatus } from "@/lib/ops/types";
import { whatsappChatUrl } from "@/lib/whatsapp-share";
import { decideOnboardingAction } from "../../actions";

/**
 * For a partner who signed up on their own: what they still need to add,
 * and ops' one-tap decision. Nothing of theirs can go on sale until they
 * are approved (the API and the database both refuse), so this panel sits
 * at the top of their page until it is answered.
 */
export function OnboardingPanel({
  vendorId,
  businessName,
  ownerName,
  whatsappNumber,
  status,
  missing,
  signedUpAt,
  note,
}: {
  vendorId: string;
  businessName: string;
  ownerName: string;
  whatsappNumber: string;
  status: OnboardingStatus;
  missing: string[];
  signedUpAt: string | null;
  note: string | null;
}) {
  const [errors, setErrors] = useState<string[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [declineNote, setDeclineNote] = useState("");
  const [pending, startTransition] = useTransition();
  const [ask, askDialog] = useConfirm();
  const first = ownerName.trim().split(/\s+/)[0] || ownerName;

  const decide = (decision: "approve" | "decline") =>
    startTransition(async () => {
      setErrors([]);
      setNotice(null);
      const confirmed = await ask(
        decision === "approve"
          ? {
              title: `Approve ${businessName}?`,
              body: "They become a checked partner. Their items still need approving one by one below.",
              confirmLabel: "Approve partner",
            }
          : {
              title: `Decline ${businessName}?`,
              body: "Their partner link stops working. You can approve them later if things change.",
              confirmLabel: "Decline",
              tone: "danger",
            },
      );
      if (!confirmed) return;
      const result = await decideOnboardingAction(vendorId, decision, decision === "decline" ? declineNote : undefined);
      if (result.ok) setNotice(result.message ?? null);
      else setErrors(result.errors);
    });

  const approvedMessage = `Hi ${first}, ${businessName} is now approved on SendEbun. We'll put your gifts on sale shortly. Thank you for joining!`;

  if (status === "declined") {
    return (
      <section className="flex flex-col gap-3 border-zinc-300! bg-zinc-50!">
        <h2 className="font-semibold">Declined</h2>
        <p className="text-zinc-600">
          This partner signed up online and was declined{note ? `: ${note}` : "."} Their link is switched off.
        </p>
        <div>
          <button
            type="button"
            disabled={pending}
            onClick={() => decide("approve")}
            className="rounded-lg border border-zinc-300 bg-white px-4 py-2 font-medium hover:bg-zinc-50 disabled:opacity-50"
          >
            Approve after all
          </button>
        </div>
        {errors.length > 0 && <Errors errors={errors} />}
        {askDialog}
      </section>
    );
  }

  return (
    <section className="flex flex-col gap-4 border-amber-300! bg-amber-50/60!">
      <div>
        <h2 className="font-semibold">Waiting for review</h2>
        <p className="text-zinc-700">
          {businessName} signed up online
          {signedUpAt ? ` on ${new Date(signedUpAt).toLocaleDateString("en-NG", { day: "numeric", month: "short" })}` : ""}.
          Check they are real (a call, their Instagram, a visit if you can), then approve. Nothing of theirs can go on
          sale before that.
        </p>
      </div>

      {missing.length > 0 ? (
        <p className="rounded border border-amber-300 bg-white px-3 py-2 text-amber-900">
          Still to add on their partner link: {missing.join(" and ")}. You can approve once that&rsquo;s done.
        </p>
      ) : (
        <p className="rounded border border-emerald-300 bg-white px-3 py-2 text-emerald-900">
          Address and bank details are in. Ready to approve.
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={pending || missing.length > 0}
          onClick={() => decide("approve")}
          className="rounded-lg bg-zinc-900 px-4 py-2 font-medium text-white hover:bg-zinc-800 disabled:opacity-40"
        >
          Approve partner
        </button>
        <a
          href={whatsappChatUrl(
            whatsappNumber,
            `Hi ${first}, this is SendEbun. Thanks for signing ${businessName} up! A quick check before we put your gifts on sale:`,
          )}
          target="_blank"
          rel="noopener noreferrer"
          className="rounded-lg border border-zinc-300 bg-white px-4 py-2 font-medium hover:bg-zinc-50"
        >
          Message {first} on WhatsApp
        </a>
      </div>

      <details className="text-zinc-700">
        <summary className="cursor-pointer font-medium">Decline instead</summary>
        <div className="mt-3 flex flex-col gap-2">
          <label className="flex flex-col gap-1">
            <span>Why (for ops only, never shown to them)</span>
            <input
              value={declineNote}
              onChange={(event) => setDeclineNote(event.target.value)}
              maxLength={500}
              className="rounded-lg border border-zinc-300 bg-white px-3 py-2"
            />
          </label>
          <div>
            <button
              type="button"
              disabled={pending}
              onClick={() => decide("decline")}
              className="rounded-lg border border-red-300 bg-white px-4 py-2 font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
            >
              Decline partner
            </button>
          </div>
        </div>
      </details>

      {notice && (
        <div role="status" className="flex flex-col gap-2 rounded border border-emerald-300 bg-emerald-50 px-3 py-2 text-emerald-900">
          <p>{notice}</p>
          <a
            href={whatsappChatUrl(whatsappNumber, approvedMessage)}
            target="_blank"
            rel="noopener noreferrer"
            className="self-start font-medium underline"
          >
            Tell {first} on WhatsApp
          </a>
        </div>
      )}
      {errors.length > 0 && <Errors errors={errors} />}
      {askDialog}
    </section>
  );
}

function Errors({ errors }: { errors: string[] }) {
  return (
    <ul role="alert" className="rounded border border-red-300 bg-red-50 px-3 py-2 text-red-800">
      {errors.map((error) => (
        <li key={error}>{error}</li>
      ))}
    </ul>
  );
}
