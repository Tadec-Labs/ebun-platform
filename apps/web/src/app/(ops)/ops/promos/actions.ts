"use server";

import { revalidatePath } from "next/cache";
import { OpsApiError, opsFetch } from "@/lib/ops/api";
import type { ActionResult, OpsPromo } from "@/lib/ops/types";

function failure(error: unknown): ActionResult {
  if (error instanceof OpsApiError) return { ok: false, errors: error.messages };
  throw error;
}

export async function createPromoAction(input: {
  offer: string;
  title: string;
  senderDisplayName: string;
  messageText: string;
  seats: string;
  giftDays: string;
  closesAt: string;
}): Promise<ActionResult> {
  const [giftTemplateId, sponsorVendorId] = input.offer.split(":");
  const seats = Number(input.seats);
  if (!giftTemplateId || !sponsorVendorId) return { ok: false, errors: ["Pick the gift and its sponsor."] };
  if (!Number.isInteger(seats) || seats < 1 || seats > 1000) {
    return { ok: false, errors: ["Seats must be a whole number from 1 to 1000."] };
  }
  const giftDays = Number(input.giftDays);
  if (!Number.isInteger(giftDays) || giftDays < 7 || giftDays > 90) {
    return { ok: false, errors: ["Days to use it must be a whole number from 7 to 90."] };
  }
  // An ISO time from the form: converted in the browser, which knows Lagos time.
  const closes = new Date(input.closesAt);
  if (Number.isNaN(closes.getTime())) return { ok: false, errors: ["Pick when claiming closes."] };
  try {
    const created = await opsFetch<OpsPromo>("/ops/promos", {
      method: "POST",
      body: {
        giftTemplateId,
        sponsorVendorId,
        title: input.title,
        senderDisplayName: input.senderDisplayName,
        messageText: input.messageText.trim() || undefined,
        seats,
        giftDays,
        closesAt: closes.toISOString(),
      },
    });
    revalidatePath("/ops/promos");
    return { ok: true, id: created.id };
  } catch (error) {
    return failure(error);
  }
}

export async function closePromoAction(id: string): Promise<ActionResult> {
  try {
    await opsFetch(`/ops/promos/${id}/close`, { method: "POST" });
    revalidatePath("/ops/promos");
    return { ok: true, message: "Closed. Nobody new can claim; people who claimed keep their gift." };
  } catch (error) {
    return failure(error);
  }
}
