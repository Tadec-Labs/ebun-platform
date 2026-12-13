/**
 * "Send on WhatsApp" for the company report: a wa.me link that opens
 * WhatsApp on HR's own phone, addressed to the person, with the message
 * already written. HR presses Send. SendEbun sends nothing and pays
 * nothing per message.
 *
 * Built on the server so the wording, the link and the number rules live
 * in one tested place, the same as the link sheet.
 */

export interface WhatsAppShareInput {
  /** E.164, as stored on the recipient (e.g. +2348031234567). */
  phone: string;
  name: string;
  companyName: string;
  giftUrl: string;
  /** ISO timestamp the gift must be claimed by. */
  expiresAt: string;
}

/**
 * The wa.me link, or null when it can't be built safely: a number that
 * isn't E.164, or a gift link that isn't an absolute https/http URL
 * (for example when the web address isn't configured).
 */
export function whatsAppShareUrl(input: WhatsAppShareInput): string | null {
  const digits = /^\+[1-9]\d{7,14}$/.test(input.phone)
    ? input.phone.slice(1)
    : null;
  if (!digits) return null;
  if (!/^https?:\/\/[^/\s]+\/\S+$/.test(input.giftUrl)) return null;
  return `https://wa.me/${digits}?text=${encodeURIComponent(
    whatsAppShareText(input),
  )}`;
}

export function whatsAppShareText(input: WhatsAppShareInput): string {
  const firstName = input.name.trim().split(/\s+/)[0] || 'there';
  const lines = [
    `Hi ${firstName}, ${input.companyName.trim()} sent you a gift on SendEbun.`,
    '',
    `Open it here: ${input.giftUrl}`,
    '',
    'This link is just for you, so please don’t share it.',
  ];
  const by = claimByDate(input.expiresAt);
  if (by) lines.push(`Claim it by ${by}.`);
  return lines.join('\n');
}

/** "12 March 2027", in Lagos time. Null for an unreadable date. */
function claimByDate(iso: string): string | null {
  const when = new Date(iso);
  if (Number.isNaN(when.getTime())) return null;
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Africa/Lagos',
  }).format(when);
}
