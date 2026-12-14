import { API_BASE_URL } from "@/lib/api-config";

export interface CreateOrderPayload {
  giftTemplateId: string;
  /** City slug chosen before the gift. Required by the API for anything a shop hands over. */
  recipientCity?: string;
  recipientName: string;
  recipientPhone: string;
  senderName: string;
  senderEmail: string;
  senderMessage?: string;
  messageType?: "text" | "voice" | "video";
  scheduledSendAt?: string;
  /** Doorstep gifts, optional: the sender already knows where to bring it. */
  deliveryAddress?: string;
  deliveryArea?: string;
  deliveryNote?: string;
}

/** A voice note or video recorded on the sender's phone, sent with the order. */
export interface OrderRecording {
  blob: Blob;
  durationSecs: number;
}

export interface CreateOrderResult {
  orderId: string;
  orderNumber: string | null;
  checkoutUrl: string;
}

export class CreateOrderError extends Error {
  constructor(
    message: string,
    public readonly status?: number,
  ) {
    super(message);
    this.name = "CreateOrderError";
  }
}

/**
 * Mirrors apps/api/src/orders/dto/create-order.dto.ts exactly. Nothing
 * here computes a price — total_amount is server-derived from
 * gift_templates.base_price, same "backend never trusts frontend"
 * principle as payment status itself.
 *
 * NestJS's class-validator failures come back as
 * { statusCode, message: string | string[], error }. The array case is
 * one message per failed field — joined here rather than picking just
 * the first, so a sender fixing one typo isn't surprised by a second
 * rejection right after.
 */
export async function createOrder(
  payload: CreateOrderPayload,
  recording?: OrderRecording,
): Promise<CreateOrderResult> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}/orders`, {
      method: "POST",
      ...(recording
        ? // Multipart: the same fields, plus the recording as `media`.
          // The browser sets the boundary header itself.
          { body: toFormData(payload, recording) }
        : {
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          }),
    });
  } catch {
    throw new CreateOrderError(
      recording
        ? "Couldn't send your recording. Check your connection and try again."
        : "Couldn't reach the server. Check your connection and try again.",
    );
  }

  if (!res.ok) {
    let message =
      res.status >= 500
        ? "Something went wrong on our side. Nothing was charged. Please try again in a moment."
        : "Something in the gift details needs a fix. Go back, check their name and WhatsApp number, then try again.";
    try {
      const body: unknown = await res.json();
      if (body && typeof body === "object" && "message" in body) {
        const m = (body as { message: unknown }).message;
        const text =
          typeof m === "string" ? m : Array.isArray(m) ? m.filter((x) => typeof x === "string").join(" ") : "";
        // The API's own sentences ("This gift is sold out") are shown as
        // they are. Validation output meant for developers (field names,
        // "must match /regex/") never reaches a sender.
        if (text && isPlainSentence(text)) message = text;
      }
    } catch {
      // Response wasn't JSON — keep the plain message.
    }
    throw new CreateOrderError(message, res.status);
  }

  return res.json();
}

function toFormData(payload: CreateOrderPayload, recording: OrderRecording): FormData {
  const form = new FormData();
  for (const [key, value] of Object.entries(payload)) {
    if (value !== undefined && value !== null) form.set(key, String(value));
  }
  form.set("messageDurationSecs", String(Math.max(1, Math.round(recording.durationSecs))));
  const extension = recording.blob.type.includes("mp4") ? "mp4" : recording.blob.type.includes("ogg") ? "ogg" : "webm";
  form.set("media", recording.blob, `message.${extension}`);
  return form;
}

/** True for a sentence written for people, false for developer output. */
export function isPlainSentence(text: string): boolean {
  if (text.length > 220) return false;
  if (/\b[a-z]+[A-Z][A-Za-z]*\b/.test(text)) return false; // camelCase field names
  if (/must (match|be|not|contain)|should not|regular expression|\bproperty\b|\{|\}|\/\^/i.test(text)) return false;
  return true;
}
