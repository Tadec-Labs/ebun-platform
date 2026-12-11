import { LEGAL } from "@/lib/legal";

/**
 * The few places the app points people to outside a flow. One file, so
 * the send flow, the company pages and the legal footer can't drift.
 */

/** The marketing site. */
export const LANDING_URL = `https://${LEGAL.website.replace(/^https?:\/\//, "")}`;

/**
 * "Become a partner" as a WhatsApp chat with SendEbun, the first message
 * already written. The fallback while online sign-up (/partners/join,
 * PARTNER_SELF_SERVE) is off, and its "rather talk first?" link.
 */
export function becomePartnerUrl(): string {
  const digits = LEGAL.phone.replace(/\D/g, "");
  const text = [
    "Hi SendEbun, I'd like to become a partner.",
    "",
    "Business name: ",
    "Area / address: ",
    "What we offer (experiences, pampering, gift packages…): ",
  ].join("\n");
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

/** "Need help?" — straight to a person on WhatsApp. */
export function helpUrl(): string {
  const digits = LEGAL.phone.replace(/\D/g, "");
  return `https://wa.me/${digits}?text=${encodeURIComponent("Hi SendEbun, I need a hand with a gift.")}`;
}
