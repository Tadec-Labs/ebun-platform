"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { API_BASE_URL } from "@/lib/api-config";
import { parseNairaToKobo } from "@/lib/format-money";
import { OpsApiError, opsFetch } from "@/lib/ops/api";
import { clearOpsToken, setOpsToken } from "@/lib/ops/session";
import type {
  ActionResult,
  GiftTemplate,
  Offering,
  OpsCounts,
  OpsOverview,
  OrderRefunds,
  RedemptionLookup,
  RefundReasonCategory,
  Vendor,
} from "@/lib/ops/types";

/**
 * Narrower than ActionResult on purpose: both helpers below only ever
 * produce a failure, and typing them as the full union would force
 * every caller returning a richer success shape (lookupRedemptionAction,
 * say) to cast its way out.
 */
type ActionFailure = { ok: false; errors: string[] };

const fail = (errors: string[]): ActionFailure => ({ ok: false, errors });

/** Only OpsApiError is a user-facing failure. Anything else — notably Next's redirect() — must keep propagating. */
function asFailure(error: unknown): ActionFailure {
  if (error instanceof OpsApiError) return fail(error.messages);
  throw error;
}

const text = (form: FormData, key: string) => {
  const value = form.get(key);
  return typeof value === "string" ? value.trim() : "";
};

const list = (raw: string) =>
  raw
    .split(/[,\n]/)
    .map((item) => item.trim())
    .filter(Boolean);

// ---------------------------------------------------------------- auth

export async function loginAction(formData: FormData): Promise<ActionResult> {
  const email = text(formData, "email");
  const rawPassword = formData.get("password");
  const password = typeof rawPassword === "string" ? rawPassword : "";

  if (!email || !password) return fail(["Enter your email and password."]);

  // Server-only env (not NEXT_PUBLIC_): the anon key is safe to expose,
  // but there's no reason for the browser to ever see it or talk to
  // Supabase Auth directly — login happens entirely here.
  const supabaseUrl = process.env.SUPABASE_URL;
  const anonKey = process.env.SUPABASE_ANON_KEY;
  if (!supabaseUrl || !anonKey) {
    return fail(["Ops login isn't configured: SUPABASE_URL and SUPABASE_ANON_KEY must be set on the web app."]);
  }

  let accessToken: string;
  let expiresIn: number;
  try {
    const res = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=password`, {
      method: "POST",
      headers: { apikey: anonKey, "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
      cache: "no-store",
    });
    if (!res.ok) {
      // One message for wrong password, unknown email and unconfirmed
      // account alike — never confirm which emails exist.
      return fail(["Email or password is incorrect."]);
    }
    const body = (await res.json()) as { access_token?: string; expires_in?: number };
    if (!body.access_token) return fail(["Email or password is incorrect."]);
    accessToken = body.access_token;
    expiresIn = body.expires_in ?? 3600;
  } catch {
    return fail(["Couldn't reach the sign-in service. Try again."]);
  }

  // A valid Supabase login isn't enough — the API decides whether this
  // account is actually staff. Nothing is stored unless it is.
  try {
    const me = await fetch(`${API_BASE_URL}/ops/me`, {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: "no-store",
    });
    if (me.status === 401 || me.status === 403) {
      return fail(["This account doesn't have access to the ops dashboard."]);
    }
    if (!me.ok) return fail([`The API couldn't confirm your access (${me.status}).`]);
  } catch {
    return fail(["Couldn't reach the API. Try again."]);
  }

  await setOpsToken(accessToken, Math.min(expiresIn, 60 * 60 * 12));
  redirect("/ops");
}

export async function logoutAction(): Promise<void> {
  await clearOpsToken();
  redirect("/ops/login");
}

// ------------------------------------------------------------- vendors

export async function saveVendorAction(formData: FormData): Promise<ActionResult> {
  const id = text(formData, "id");
  const isUpdate = id !== "";

  const sharePct = Number(text(formData, "vendorSharePct"));
  if (!Number.isInteger(sharePct) || sharePct < 1 || sharePct > 100) {
    return fail(["Vendor share must be a whole number between 1 and 100."]);
  }
  const timeout = Number(text(formData, "responseTimeoutMinutes"));
  if (!Number.isInteger(timeout) || timeout < 15 || timeout > 1440) {
    return fail(["Response window must be a whole number of minutes between 15 and 1440."]);
  }

  // Gifts ticked on the create form. Every price is checked before the
  // vendor is created, so a typo can't leave a half-set-up vendor.
  let offerings: { giftTemplateId: string; vendorPrice: number }[] = [];
  if (!isUpdate) {
    const parsed = parseChosenOfferings(text(formData, "offerings"));
    if (!parsed.ok) return fail(parsed.errors);
    offerings = parsed.offerings;
  }

  // Blank optional field: on create it's simply omitted; on update it
  // means "clear it" (null) — the API distinguishes the two.
  const optional = (key: string) => {
    const value = text(formData, key);
    if (value !== "") return value;
    return isUpdate ? null : undefined;
  };

  const body = {
    businessName: text(formData, "businessName"),
    ownerName: text(formData, "ownerName"),
    whatsappNumber: text(formData, "whatsappNumber"),
    category: text(formData, "category"),
    commissionRate: sharePct / 100,
    responseTimeoutMinutes: timeout,
    active: formData.get("active") === "on",
    verified: formData.get("verified") === "on",
    subcategories: list(text(formData, "subcategories")),
    serviceAreas: list(text(formData, "serviceAreas")),
    deliveryZones: list(text(formData, "deliveryZones")),
    email: optional("email"),
    backupPhone: optional("backupPhone"),
    bankName: optional("bankName"),
    bankCode: optional("bankCode"),
    accountNumber: optional("accountNumber"),
    accountName: optional("accountName"),
    notes: optional("notes"),
    pickupAddress: optional("pickupAddress"),
    pickupHours: optional("pickupHours"),
    // Never cleared from here: a shop always belongs to a city.
    citySlug: text(formData, "citySlug") || undefined,
    backupVendorId: optional("backupVendorId"),
  };

  let createdId: string | null = null;
  try {
    if (isUpdate) {
      await opsFetch<Vendor>(`/ops/vendors/${id}`, { method: "PATCH", body });
    } else {
      const created = await opsFetch<Vendor>("/ops/vendors", { method: "POST", body });
      createdId = created.id;
    }
  } catch (error) {
    return asFailure(error);
  }

  // Offerings go through the same endpoint and validation as the
  // offerings panel. Created by staff, so approved — the approval is
  // this person, now. A failure here doesn't undo the vendor: it's
  // reported on the vendor's page, where the panel can finish the job.
  let failed = 0;
  if (createdId) {
    for (const offering of offerings) {
      try {
        await opsFetch<Offering>(`/ops/vendors/${createdId}/offerings/${offering.giftTemplateId}`, {
          method: "PUT",
          body: { vendorPrice: offering.vendorPrice, availableZones: [], available: true, approved: true },
        });
      } catch {
        failed += 1;
      }
    }
  }

  revalidatePath("/ops/vendors");
  if (createdId) {
    redirect(`/ops/vendors/${createdId}?created=1&gifts=${offerings.length - failed}&failed=${failed}`);
  }
  revalidatePath(`/ops/vendors/${id}`);
  return { ok: true, message: "Saved." };
}

function parseChosenOfferings(
  raw: string,
):
  | { ok: true; offerings: { giftTemplateId: string; vendorPrice: number }[] }
  | { ok: false; errors: string[] } {
  if (raw === "") return { ok: true, offerings: [] };
  let items: unknown;
  try {
    items = JSON.parse(raw);
  } catch {
    return { ok: false, errors: ["The gift list didn't come through. Reload the page and try again."] };
  }
  if (!Array.isArray(items)) {
    return { ok: false, errors: ["The gift list didn't come through. Reload the page and try again."] };
  }
  const offerings: { giftTemplateId: string; vendorPrice: number }[] = [];
  const errors: string[] = [];
  for (const item of items as { giftTemplateId?: unknown; priceNaira?: unknown }[]) {
    if (typeof item?.giftTemplateId !== "string" || typeof item.priceNaira !== "string") continue;
    const vendorPrice = parseNairaToKobo(item.priceNaira);
    if (vendorPrice === null || vendorPrice < 1) {
      errors.push("Every ticked gift needs what the vendor gets, in naira — e.g. 5600.");
      continue;
    }
    offerings.push({ giftTemplateId: item.giftTemplateId, vendorPrice });
  }
  return errors.length > 0 ? { ok: false, errors: [...new Set(errors)] } : { ok: true, offerings };
}

// ----------------------------------------------------------- offerings

export interface SaveOfferingInput {
  vendorId: string;
  giftTemplateId: string;
  priceNaira: string;
  zones: string;
  available: boolean;
}

export async function saveOfferingAction(input: SaveOfferingInput): Promise<ActionResult> {
  if (!input.giftTemplateId) return fail(["Choose a gift."]);

  const vendorPrice = parseNairaToKobo(input.priceNaira);
  if (vendorPrice === null || vendorPrice < 1) {
    return fail(["Enter the vendor price in naira, e.g. 5600 or 5600.50."]);
  }

  try {
    await opsFetch<Offering>(`/ops/vendors/${input.vendorId}/offerings/${input.giftTemplateId}`, {
      method: "PUT",
      body: {
        vendorPrice,
        availableZones: list(input.zones),
        available: input.available,
        // Staff are the approval: an offering exists because someone at
        // Ebun agreed it with the vendor. The separate checkbox was a
        // decision on every offering that nothing ever read.
        approved: true,
      },
    });
  } catch (error) {
    return asFailure(error);
  }

  revalidatePath(`/ops/vendors/${input.vendorId}`);
  revalidatePath("/ops/vendors");
  // The gift side shows who sells it, and whether that makes it live.
  revalidatePath("/ops/gifts");
  revalidatePath(`/ops/gifts/${input.giftTemplateId}`);
  return { ok: true, message: "Offering saved." };
}

export async function removeOfferingAction(vendorId: string, giftTemplateId: string): Promise<ActionResult> {
  try {
    await opsFetch<{ removed: boolean }>(`/ops/vendors/${vendorId}/offerings/${giftTemplateId}`, {
      method: "DELETE",
    });
  } catch (error) {
    return asFailure(error);
  }

  revalidatePath(`/ops/vendors/${vendorId}`);
  revalidatePath("/ops/vendors");
  revalidatePath("/ops/gifts");
  revalidatePath(`/ops/gifts/${giftTemplateId}`);
  return { ok: true };
}

function revalidateOffering(vendorId: string, giftTemplateId: string) {
  revalidatePath(`/ops/vendors/${vendorId}`);
  revalidatePath("/ops/vendors");
  revalidatePath("/ops/gifts");
  revalidatePath(`/ops/gifts/${giftTemplateId}`);
  revalidatePath("/ops");
}

/**
 * Approves an item a vendor asked to sell — keeping their price, zones
 * and switch — and, when asked, puts its gift on sale in the same step.
 */
export async function approveOfferingAction(
  vendorId: string,
  giftTemplateId: string,
  putOnSale: boolean,
): Promise<ActionResult> {
  try {
    await opsFetch<Offering>(`/ops/vendors/${vendorId}/offerings/${giftTemplateId}/approve`, {
      method: "POST",
      body: { putOnSale },
    });
  } catch (error) {
    return asFailure(error);
  }
  revalidateOffering(vendorId, giftTemplateId);
  return { ok: true, message: putOnSale ? "Approved and on sale." : "Approved." };
}

/**
 * Approves a vendor's new shop price. Sends the price ops saw, so a
 * request the vendor changed in the meantime is refused, not approved
 * unseen.
 */
export async function approvePriceChangeAction(
  vendorId: string,
  giftTemplateId: string,
  inStorePrice: number,
): Promise<ActionResult> {
  try {
    await opsFetch<Offering>(`/ops/vendors/${vendorId}/offerings/${giftTemplateId}/price-change/approve`, {
      method: "POST",
      body: { inStorePrice },
    });
  } catch (error) {
    return asFailure(error);
  }
  revalidateOffering(vendorId, giftTemplateId);
  return { ok: true, message: "New price approved." };
}

export async function declinePriceChangeAction(vendorId: string, giftTemplateId: string): Promise<ActionResult> {
  try {
    await opsFetch<Offering>(`/ops/vendors/${vendorId}/offerings/${giftTemplateId}/price-change/decline`, {
      method: "POST",
    });
  } catch (error) {
    return asFailure(error);
  }
  revalidateOffering(vendorId, giftTemplateId);
  return { ok: true, message: "Price request declined." };
}

/**
 * Replaces a gift's photo with one uploaded from this device. The file
 * arrives already shrunk by the browser; the API checks its real type
 * and size, stores it in R2, and deletes the photo it replaces.
 */
export async function uploadGiftPhotoAction(giftId: string, form: FormData): Promise<ActionResult> {
  const photo = form.get("photo");
  if (!(photo instanceof Blob) || photo.size === 0) return fail(["Choose a photo."]);

  const body = new FormData();
  body.set("photo", photo, "photo");
  try {
    await opsFetch(`/ops/gifts/${giftId}/photo`, { method: "POST", body });
  } catch (error) {
    return asFailure(error);
  }

  revalidatePath(`/ops/gifts/${giftId}`);
  revalidatePath("/ops/gifts");
  return { ok: true, message: "Photo saved." };
}

/**
 * Records a transfer already made to a vendor. Sends exactly the
 * collections ops was looking at; the API sums them itself, so the
 * recorded amount can't differ from the one on screen — and if another
 * collection landed or one was paid in the meantime, it refuses (409)
 * instead of recording a different figure.
 */
export async function recordVendorPayoutAction(input: {
  vendorId: string;
  orderIds: string[];
  paymentRef: string;
  paymentMethod: string;
  notes: string;
}): Promise<ActionResult> {
  if (input.orderIds.length === 0) return fail(["Nothing is owed to this vendor."]);
  if (!input.paymentRef.trim()) return fail(["Enter the transfer reference from your bank."]);

  try {
    await opsFetch(`/ops/vendors/${input.vendorId}/payouts`, {
      method: "POST",
      body: {
        orderIds: input.orderIds,
        paymentRef: input.paymentRef.trim(),
        paymentMethod: input.paymentMethod,
        notes: input.notes.trim() || undefined,
      },
    });
  } catch (error) {
    return asFailure(error);
  }

  revalidatePath(`/ops/vendors/${input.vendorId}`);
  return { ok: true, message: "Payment recorded. The vendor sees it on their Earnings screen." };
}

// ---------------------------------------------------------- redemption

export type LookupResult =
  | { ok: true; redemption: RedemptionLookup }
  | { ok: false; errors: string[] };

/**
 * Reads a code back without changing anything, so whoever is at the
 * counter can see WHAT they're handing over and to WHOM before
 * confirming. Deliberately a separate step from completing: collection
 * is irreversible and single-use, and a one-tap "redeem" on a typo is
 * a gift destroyed.
 */
export async function lookupRedemptionAction(rawCode: string): Promise<LookupResult> {
  const code = rawCode.trim();
  if (!code) return fail(["Enter the code from the recipient's screen."]);

  try {
    const redemption = await opsFetch<RedemptionLookup>(
      `/ops/redemptions/${encodeURIComponent(code)}`,
    );
    return { ok: true, redemption };
  } catch (error) {
    return asFailure(error);
  }
}

/**
 * The irreversible half. The API re-reads the redemption token from
 * this same code server-side — it is never sent to the browser — and
 * re-checks that the gift can still be collected before the atomic
 * attempt_redemption() runs, so two people confirming the same code at
 * once cannot both succeed.
 */
export async function completeRedemptionAction(input: {
  code: string;
  vendorId: string;
}): Promise<ActionResult> {
  if (!input.vendorId) {
    return fail(["Choose which vendor is handing this over."]);
  }

  try {
    await opsFetch<{ redemptionNumber: string; status: string }>(
      `/ops/redemptions/${encodeURIComponent(input.code)}/complete`,
      { method: "POST", body: { vendorId: input.vendorId } },
    );
  } catch (error) {
    return asFailure(error);
  }

  return { ok: true, message: "Collected. The recipient's page now shows it as handed over." };
}

// ----------------------------------------------------------- catalogue

/**
 * Create or update a gift. Prices are typed in naira and stored in
 * kobo, the same conversion the vendor offering form does — the API
 * only ever accepts kobo, so there is one place where a human unit
 * becomes a machine one.
 */
export async function saveGiftAction(formData: FormData): Promise<ActionResult> {
  const id = text(formData, "id");
  const isUpdate = id !== "";

  const basePrice = parseNairaToKobo(text(formData, "basePrice"));
  if (basePrice === null || basePrice < 100) {
    return fail(["Enter the price in naira, e.g. 8000 or 8000.50."]);
  }

  const sortOrder = Number(text(formData, "sortOrder") || "0");
  if (!Number.isInteger(sortOrder) || sortOrder < 0 || sortOrder > 10000) {
    return fail(["Position must be a whole number between 0 and 10000."]);
  }

  // Blank optional field: omitted on create, cleared on update.
  const optional = (key: string) => {
    const value = text(formData, key);
    if (value !== "") return value;
    return isUpdate ? null : undefined;
  };

  const body = {
    name: text(formData, "name"),
    category: text(formData, "category"),
    // Create only. On update the form has no delivery-type field (it is
    // immutable), and sending "" made the API write an empty string into
    // an enum column — a 500 on every save of an existing gift.
    deliveryType: isUpdate ? undefined : text(formData, "deliveryType"),
    basePrice,
    sortOrder,
    requiresAddress: false,
    // Create only. On a gift that exists, "on sale" is its own instant
    // switch: a form re-sending what it showed at page load would undo a
    // toggle made since (the same stale-value trap as the photo below).
    available: isUpdate ? undefined : formData.get("available") === "on",
    featured: formData.get("featured") === "on",
    description: optional("description"),
    deliveryWindow: optional("deliveryWindow"),
    // Never sent from this form. The photo is set by upload only: an
    // edit form carrying the URL it saw at page load used to erase a
    // photo uploaded since, the moment anything else was saved.
    // Always sent: unticking every box must clear the tags, not leave them.
    occasions: formData.getAll("occasions").map(String),
    bookingStyle: text(formData, "bookingStyle") || "pickup",
    // Empty clears them on an edit; on a new gift, empty is simply absent.
    redeemUrl: optional("redeemUrl"),
    redeemNote: optional("redeemNote"),
  };

  let createdId: string | null = null;
  try {
    if (isUpdate) {
      await opsFetch<GiftTemplate>(`/ops/gifts/${id}`, { method: "PATCH", body });
    } else {
      const created = await opsFetch<GiftTemplate>("/ops/gifts", { method: "POST", body });
      createdId = created.id;
    }
  } catch (error) {
    return asFailure(error);
  }

  revalidatePath("/ops/gifts");
  // No redirect on create: the form still has the photo to upload and the
  // partner to link, and shows progress while it does. It navigates when
  // everything is done.
  if (createdId) return { ok: true, id: createdId, message: "Gift added." };
  revalidatePath(`/ops/gifts/${id}`);
  return { ok: true, message: "Saved." };
}

/** Only succeeds for a gift nobody has bought — the API refuses otherwise and says why. */
export async function deleteGiftAction(id: string): Promise<ActionResult> {
  try {
    await opsFetch(`/ops/gifts/${encodeURIComponent(id)}`, { method: "DELETE" });
  } catch (error) {
    return asFailure(error);
  }
  revalidatePath("/ops/gifts");
  return { ok: true, message: "Gift deleted." };
}

/** The one-tap control for the thing ops changes most: on sale or not. */
export async function setGiftAvailabilityAction(
  id: string,
  available: boolean,
): Promise<ActionResult> {
  try {
    await opsFetch<GiftTemplate>(`/ops/gifts/${id}`, {
      method: "PATCH",
      body: { available },
    });
  } catch (error) {
    return asFailure(error);
  }

  revalidatePath("/ops/gifts");
  revalidatePath(`/ops/gifts/${id}`);
  return { ok: true, message: available ? "Now on sale." : "Taken off sale." };
}

// ------------------------------------------------------- vendor portal

/**
 * Issues the vendor a new counter link and kills the old one.
 *
 * The answer to a lost or sold counter phone. Returns the new token so
 * ops can hand it over on the spot rather than hunting for it after.
 */
export async function rotateVendorPortalTokenAction(
  vendorId: string,
): Promise<ActionResult> {
  try {
    await opsFetch<{ portalToken: string }>(
      `/ops/vendors/${vendorId}/portal-token/rotate`,
      { method: "POST" },
    );
  } catch (error) {
    return asFailure(error);
  }

  revalidatePath(`/ops/vendors/${vendorId}`);
  return {
    ok: true,
    message: "New link issued. The old one stopped working immediately.",
  };
}

// ---------------------------------------------------------- deliveries

/**
 * Ops' hands on a doorstep delivery: give it to another vendor, or mark
 * it sent / delivered when the vendor confirmed by phone rather than on
 * their link. "Delivered" credits the vendor exactly as their own tap
 * would — the API does that, not this.
 */
export async function deliveryOpsAction(
  orderId: string,
  step: "vendor" | "dispatch" | "delivered",
  vendorId?: string,
): Promise<ActionResult> {
  try {
    await opsFetch<{ ok: true }>(`/ops/deliveries/${encodeURIComponent(orderId)}/${step}`, {
      method: "POST",
      body: step === "vendor" ? { vendorId } : {},
    });
  } catch (error) {
    return asFailure(error);
  }
  revalidatePath("/ops/deliveries");
  revalidatePath(`/ops/orders/${orderId}`);
  return {
    ok: true,
    message:
      step === "vendor" ? "Vendor assigned." : step === "dispatch" ? "Marked as on its way." : "Marked as delivered.",
  };
}

// ------------------------------------------------------------ overview

/**
 * The sidebar's badge counts, re-read on every navigation (the layout
 * itself doesn't re-render between pages). Null on any failure — the
 * sidebar just shows no badges rather than an error.
 */
export async function getOpsCountsAction(): Promise<OpsCounts | null> {
  try {
    const overview = await opsFetch<OpsOverview>("/ops/overview");
    return overview.counts;
  } catch {
    return null;
  }
}

// ------------------------------------------------------------- refunds

/**
 * Refunds everything the sender paid, back to the card or account that
 * paid. The API voids the gift's code first, so it can't be collected
 * while the money is on its way back; if Paystack refuses, nothing
 * changes. `alreadyRefundedInPaystack` only records a refund made in the
 * dashboard (the early stuck orders) and closes the order.
 */
export async function refundOrderAction(input: {
  orderId: string;
  reasonCategory: RefundReasonCategory;
  reason: string;
  alreadyRefundedInPaystack: boolean;
}): Promise<{ ok: true; refunds: OrderRefunds } | ActionFailure> {
  const reason = input.reason.trim();
  if (reason.length < 3) return fail(["Say briefly what happened — it goes in the order's history."]);
  try {
    const refunds = await opsFetch<OrderRefunds>(`/ops/orders/${encodeURIComponent(input.orderId)}/refunds`, {
      method: "POST",
      body: {
        reasonCategory: input.reasonCategory,
        reason,
        alreadyRefundedInPaystack: input.alreadyRefundedInPaystack,
      },
    });
    revalidatePath(`/ops/orders/${input.orderId}`);
    revalidatePath("/ops/orders");
    revalidatePath("/ops");
    return { ok: true, refunds };
  } catch (error) {
    return asFailure(error);
  }
}

/**
 * Approves or declines a partner who signed up on their own. Approving
 * lets their items be approved for sale; declining switches them off.
 */
export async function decideOnboardingAction(
  vendorId: string,
  decision: "approve" | "decline",
  note?: string,
): Promise<ActionResult> {
  try {
    await opsFetch<Vendor>(`/ops/vendors/${vendorId}/onboarding`, {
      method: "POST",
      body: { decision, note: note?.trim() || undefined },
    });
  } catch (error) {
    return asFailure(error);
  }
  revalidatePath(`/ops/vendors/${vendorId}`);
  revalidatePath("/ops/vendors");
  revalidatePath("/ops");
  return {
    ok: true,
    message: decision === "approve" ? "Partner approved. Now approve their items." : "Partner declined and switched off.",
  };
}
