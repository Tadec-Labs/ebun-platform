import { API_BASE_URL } from "@/lib/api-config";
import { readApiError } from "@/lib/group/api";

/** What the stand's QR page shows before anyone claims. */
export interface PromoPublicView {
  title: string;
  sponsorName: string | null;
  giftName: string;
  imageUrl: string | null;
  /** kobo */
  giftValue: number;
  seatsLeft: number;
  open: boolean;
  /** "Online at velisse.ng" or "At Natal Cares, Akure". Absent from an older API. */
  useAt?: string | null;
}

export type PromoFetchResult =
  | { kind: "ok"; promo: PromoPublicView }
  | { kind: "not_found" }
  | { kind: "error" };

export async function getPromo(token: string): Promise<PromoFetchResult> {
  try {
    const res = await fetch(`${API_BASE_URL}/claim/${encodeURIComponent(token)}`, { cache: "no-store" });
    // 400 is a malformed token; to a visitor that's the same as an unknown one.
    if (res.status === 404 || res.status === 400) return { kind: "not_found" };
    if (!res.ok) return { kind: "error" };
    return { kind: "ok", promo: (await res.json()) as PromoPublicView };
  } catch {
    return { kind: "error" };
  }
}

export type ClaimResult =
  | { kind: "ok"; revealPath: string }
  | { kind: "gone"; message: string }
  | { kind: "error"; message: string };

/** Claims a gift. Called from the browser, like the group gift's chip-in. */
export async function claimGift(
  token: string,
  payload: { name: string; phone: string; consent: true },
): Promise<ClaimResult> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}/claim/${encodeURIComponent(token)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  } catch {
    return { kind: "error", message: "No connection. Check your data and try again." };
  }
  if (res.ok) {
    const body = (await res.json()) as { revealPath?: unknown };
    // Only ever follow a path to our own reveal page.
    if (typeof body.revealPath === "string" && /^\/reveal\/[0-9a-f-]{36}$/i.test(body.revealPath)) {
      return { kind: "ok", revealPath: body.revealPath };
    }
    return { kind: "error", message: "Something went wrong. Please try again." };
  }
  const message = await readApiError(res);
  // Sold out (409) or ended (410): nothing to retry.
  if (res.status === 409 || res.status === 410) return { kind: "gone", message };
  if (res.status === 429) return { kind: "error", message: "Lots of people are claiming right now. Try again in a minute." };
  return { kind: "error", message };
}
