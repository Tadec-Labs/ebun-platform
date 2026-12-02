import { OCCASIONS as CATALOGUE_OCCASIONS, OCCASION_LABEL, type Occasion } from "@ebun/types";

/**
 * The occasions are the catalogue's own (packages/types), the same list
 * the gift screen's chips come from, so the moment a sender taps there
 * carries straight into the message box's prompt. One list, no second
 * set of occasions to pick from.
 *
 * NOT sent to the backend: CreateOrderDto has no occasion field. Here it
 * does one job, shaping the message placeholder below.
 */
export const OCCASIONS = CATALOGUE_OCCASIONS.map((id) => ({ id, label: OCCASION_LABEL[id] }));

export type OccasionId = Occasion;

export function getOccasionLabel(id: OccasionId | null): string | null {
  return id ? OCCASION_LABEL[id] : null;
}

const DEFAULT_PLACEHOLDER = "Write what you'd say if you were there...";

/**
 * A starting thought for the message box, shown as a *placeholder* —
 * never pre-filled as real text. A sender who taps Continue without
 * typing must not end up sending words they never wrote; the blank-page
 * problem is solved by showing a prompt, not by putting words in their
 * mouth.
 */
export function messagePlaceholder(
  occasion: OccasionId | null,
  recipientName: string,
): string {
  const name = recipientName.trim();
  const to = name ? `, ${name}` : "";

  switch (occasion) {
    case "birthday":
      return `Happy birthday${to}! Here's a little something to make today even better…`;
    case "thank_you":
      return `Thank you${to}. I wanted to show it, not just say it…`;
    case "congratulations":
      return `Congratulations${to}, you earned this. Celebrate it properly…`;
    case "love":
      return `Just because I love you${to}…`;
    case "just_because":
      return `No reason at all${to}. I just thought of you…`;
    case "get_well":
      return `Get well soon${to}. Something to make the days easier…`;
    case "new_baby":
      return `Congratulations${to}! Something to keep you going while you welcome the little one…`;
    case "festive":
      return `Happy holidays${to}! Here's to the season…`;
    default:
      return DEFAULT_PLACEHOLDER;
  }
}
