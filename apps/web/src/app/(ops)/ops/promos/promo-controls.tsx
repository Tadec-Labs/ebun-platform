"use client";

import { useState, useTransition } from "react";
import { closePromoAction } from "./actions";

/** The claim link to copy for the QR code, and the switch that ends claiming. */
export function PromoControls({
  id,
  claimUrl,
  open,
  report,
}: {
  id: string;
  claimUrl: string;
  open: boolean;
  /** Plain text for the sponsor: page opens, claims, uses. */
  report: string;
}) {
  const [note, setNote] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [pending, start] = useTransition();

  return (
    <div className="mt-4 flex flex-col gap-3 border-t border-zinc-100 pt-4">
      <div className="flex flex-wrap items-center gap-2">
        <code className="min-w-0 flex-1 truncate rounded-lg bg-zinc-50 px-3 py-2 text-xs text-zinc-700">{claimUrl}</code>
        <button
          type="button"
          className="rounded-lg border border-zinc-300 px-3 py-2 text-sm"
          onClick={() => {
            void navigator.clipboard.writeText(claimUrl).then(
              () => setNote("Link copied. Make the QR code from this."),
              () => setNote("Couldn't copy. Select the link and copy it by hand."),
            );
          }}
        >
          Copy link
        </button>
        <button
          type="button"
          className="rounded-lg border border-zinc-300 px-3 py-2 text-sm"
          onClick={() => {
            void navigator.clipboard.writeText(report).then(
              () => setNote("Report copied. Paste it to the sponsor on WhatsApp."),
              () => setNote(report),
            );
          }}
        >
          Copy sponsor report
        </button>
        {open &&
          (confirming ? (
            <button
              type="button"
              disabled={pending}
              className="rounded-lg bg-red-700 px-3 py-2 text-sm font-medium text-white disabled:opacity-50"
              onClick={() =>
                start(async () => {
                  const result = await closePromoAction(id);
                  setConfirming(false);
                  setNote(result.ok ? (result.message ?? "Closed.") : result.errors.join(" "));
                })
              }
            >
              {pending ? "Closing…" : "Yes, close it"}
            </button>
          ) : (
            <button
              type="button"
              className="rounded-lg border border-zinc-300 px-3 py-2 text-sm"
              onClick={() => setConfirming(true)}
            >
              Close
            </button>
          ))}
      </div>
      {note && <p className="text-sm text-zinc-600">{note}</p>}
    </div>
  );
}
