"use client";

import { Fragment, useMemo, useState, type ReactNode } from "react";
import {
  FulfillmentType,
  GIFT_CATEGORY_LABEL,
  OCCASIONS,
  OCCASION_LABEL,
  type Occasion,
} from "@ebun/types";
import { GiftMark } from "@/components/icons";
import { formatNaira } from "@/lib/format-money";
import { availableIn, type GiftCatalogItem } from "@/lib/gifts/types";
import { GiftStack } from "./gift-stack";
import { ACCENT, CARD, CARD_INK, FOREST, LINE, MUTED, ON_FOREST_MUTED, PAPER } from "./look";

type Category = GiftCatalogItem["category"];

const CATEGORY_LABEL: Record<Category, string> = GIFT_CATEGORY_LABEL;

const MOMENT_HEADING: Record<Occasion, string> = {
  birthday: "For their birthday",
  thank_you: "To say thank you",
  congratulations: "To say well done",
  love: "Because you love them",
  just_because: "Just because",
  get_well: "To help them feel better",
  new_baby: "For the new baby",
  festive: "For the season",
};

/**
 * Gift types in the order SendEbun leads with: the kind of gift first,
 * treats and dining last (Theo, Dec 2026: never food-first). Also the
 * default order of the list, after moments and featured picks.
 */
const TYPE_ORDER: Category[] = ["experiences", "pamper", "hampers", "flowers", "treats", "dine", "utility"];
const TYPE_LABEL: Record<Category, string> = {
  experiences: "Experiences",
  pamper: "Pampering",
  hampers: "Gift packages",
  flowers: "Flowers & keepsakes",
  treats: "Treats",
  dine: "Dining",
  utility: "Top-ups",
};
const typeRank = (c: Category) => {
  const i = TYPE_ORDER.indexOf(c);
  return i === -1 ? TYPE_ORDER.length : i;
};

/** The one price filter: a quick "small treat" cut, in kobo. */
const SMALL_BUDGET = 1_000_000;

/**
 * The gift step's browsing half: heading, moment chips, a price toggle
 * and the grid. Picking a card selects it; the parent shows what that
 * costs in full and what happens next (the side panel on laptops, the
 * bar along the bottom on phones) and owns the Continue.
 *
 * Why select-then-continue rather than tap-to-go: the full price, the
 * refund promise and the next step are what settle a hesitant sender,
 * and they need a moment on screen before the form. It costs one tap.
 *
 * Moments reorder, never filter (the gifts ops tagged come first), so a
 * sender never wonders where something went. The price toggle is the
 * one real filter, and says how to undo itself when it empties the grid.
 */
export function GiftGrid({
  catalog,
  catalogReachable,
  city = null,
  cityName = null,
  title,
  moment,
  onMoment,
  selectedId,
  onSelect,
  notice,
  interlude,
}: {
  catalog: GiftCatalogItem[];
  catalogReachable: boolean;
  /** The recipient's city: cards name the shop that makes it there. */
  city?: string | null;
  cityName?: string | null;
  /** Replaces the heading, e.g. when nothing reaches their city. */
  title?: string;
  moment: Occasion | null;
  onMoment: (moment: Occasion | null) => void;
  selectedId: string | null;
  onSelect: (gift: GiftCatalogItem) => void;
  /** Shown right under the heading (e.g. "tell us your city"). */
  notice?: ReactNode;
  /**
   * A full-width block placed inside the grid after the second row, so
   * gifts come first and this follows as the sender scrolls. Phones and
   * tablets only; laptops have the side panel instead.
   */
  interlude?: ReactNode;
}) {
  const [smallOnly, setSmallOnly] = useState(false);
  /** One gift type, or every type. Filters; the moments only reorder. */
  const [type, setType] = useState<Category | null>(null);
  /** Phones only: the swipeable stack (default) or the full grid. */
  const [phoneView, setPhoneView] = useState<"stack" | "grid">("stack");
  const stacked = phoneView === "stack";

  // Only types something is on sale in, in SendEbun's order. A type
  // filter only appears when there is more than one type to choose from.
  const types = useMemo(
    () => TYPE_ORDER.filter((c) => catalog.some((item) => item.category === c)),
    [catalog],
  );
  const activeType = type && types.includes(type) ? type : null;

  // Only moments some gift is tagged for; fixed order from the shared list.
  const moments = useMemo(
    () => OCCASIONS.filter((o) => catalog.some((item) => item.occasions?.includes(o))),
    [catalog],
  );
  // Offer the price toggle only when it would actually split the list.
  const canSplitByPrice =
    catalog.some((item) => item.totalPrice <= SMALL_BUDGET) && catalog.some((item) => item.totalPrice > SMALL_BUDGET);

  // Reorder by moment (matches first, featured first within each group),
  // then by gift type in SendEbun's order; then filter by type and price.
  const shown = useMemo(() => {
    const score = (item: GiftCatalogItem) =>
      (moment && item.occasions?.includes(moment) ? 2 : 0) + (item.featured ? 1 : 0);
    return catalog
      .map((item, i) => ({ item, i }))
      .sort(
        (a, b) =>
          score(b.item) - score(a.item) || typeRank(a.item.category) - typeRank(b.item.category) || a.i - b.i,
      )
      .map((x) => x.item)
      .filter((item) => !activeType || item.category === activeType)
      .filter((item) => !smallOnly || item.totalPrice <= SMALL_BUDGET);
  }, [catalog, moment, smallOnly, activeType]);

  return (
    <section aria-labelledby="gifts-heading" className="flex flex-col">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-1">
        <h1
          id="gifts-heading"
          className="font-display text-[36px] leading-[1.05] md:text-[48px]"
        >
          {title ?? (moment ? MOMENT_HEADING[moment] : <>Make their <em>day</em></>)}
        </h1>
        {catalog.length > 0 && !title && (
          <div className="flex items-center gap-3 pt-2 md:pt-0">
            <p className="text-[13px] font-semibold" style={{ color: MUTED }}>
              {catalog.length} {catalog.length === 1 ? "gift" : "gifts"}
              {cityName ? ` in ${cityName}` : ""} &middot; prices are all-in
            </p>
            {/* The one real filter sits apart from the moments, which only reorder. */}
            {canSplitByPrice && (
              <Chip active={smallOnly} onClick={() => setSmallOnly((on) => !on)}>
                Under {formatNaira(SMALL_BUDGET)}
              </Chip>
            )}
          </div>
        )}
      </div>

      {notice && <div className="mt-5">{notice}</div>}

      {types.length > 1 && !title && (
        <div
          role="group"
          aria-label="What kind of gift?"
          className="-mx-5 mt-5 flex items-center gap-2 overflow-x-auto px-5 pb-1 [scrollbar-width:none] md:mx-0 md:flex-wrap md:px-0"
        >
          <Chip big active={activeType === null} onClick={() => setType(null)}>
            All gifts
          </Chip>
          {types.map((c) => (
            <Chip big key={c} active={activeType === c} onClick={() => setType(activeType === c ? null : c)}>
              {TYPE_LABEL[c]}
            </Chip>
          ))}
        </div>
      )}

      {moments.length > 0 && !title && (
        <div
          role="group"
          aria-label="What's the moment?"
          className="-mx-5 mt-2.5 flex items-center gap-2 overflow-x-auto px-5 pb-1 [scrollbar-width:none] md:mx-0 md:flex-wrap md:px-0"
        >
          <span className="shrink-0 text-[13px] font-semibold" style={{ color: MUTED }}>
            For
          </span>
          <Chip active={moment === null} onClick={() => onMoment(null)}>
            Any moment
          </Chip>
          {moments.map((item) => (
            <Chip key={item} active={moment === item} onClick={() => onMoment(moment === item ? null : item)}>
              {OCCASION_LABEL[item]}
            </Chip>
          ))}
        </div>
      )}

      {shown.length > 1 && (
        <button
          type="button"
          onClick={() => setPhoneView(stacked ? "grid" : "stack")}
          className="mt-3 min-h-9 self-end text-sm font-bold underline underline-offset-4 md:hidden"
          style={{ color: FOREST }}
        >
          {stacked ? `See all ${shown.length}` : "Swipe through them"}
        </button>
      )}

      {stacked && shown.length > 0 && (
        <div className="mt-6 md:hidden">
          {/* Remounted when the order changes, so a new moment starts from its first gift. */}
          <GiftStack key={`${moment ?? "any"}-${activeType ?? "all"}-${smallOnly}`} items={shown} city={city} selectedId={selectedId} onSelect={onSelect} />
          {interlude && <div className="mt-8">{interlude}</div>}
        </div>
      )}

      {catalog.length === 0 ? (
        title ? null : <p className="mt-6 rounded-[22px] border p-6 text-center text-sm leading-relaxed" style={{ borderColor: LINE, background: CARD, color: MUTED }}>
          {/* Two different problems, two different fixes: nothing on sale vs. a failed load. */}
          {catalogReachable
            ? cityName
              ? `There's nothing to send in ${cityName} just yet. We're adding gifts — check back shortly.`
              : "There's nothing to send just yet. We're adding gifts — check back shortly."
            : "The gift list didn't load. Check your connection and reload the page."}
        </p>
      ) : shown.length === 0 && smallOnly ? (
        <p className="mt-6 rounded-[22px] border p-6 text-center text-sm" style={{ borderColor: LINE, background: CARD, color: MUTED }}>
          Nothing under {formatNaira(SMALL_BUDGET)} {activeType ? `in ${TYPE_LABEL[activeType]} ` : ""}yet.{" "}
          <button type="button" onClick={() => setSmallOnly(false)} className="font-bold underline underline-offset-4" style={{ color: FOREST }}>
            Show every price
          </button>
        </p>
      ) : (
        <ul className={`mt-12 grid-cols-2 gap-x-3 gap-y-12 sm:gap-x-4 md:grid md:grid-cols-3 ${stacked ? "hidden" : "grid"}`}>
          {shown.map((item, i) => (
            <Fragment key={item.id}>
              <li className="min-w-0">
                <GiftCard item={item} city={city} selected={item.id === selectedId} onSelect={() => onSelect(item)} />
              </li>
              {/* After two rows: 4 cards on phones (2 across), 6 on tablets (3 across). */}
              {interlude && !stacked && i === 3 && shown.length > 4 && <li className="col-span-2 md:hidden">{interlude}</li>}
              {interlude && i === 5 && shown.length > 6 && (
                <li className="hidden md:col-span-3 md:block lg:hidden">{interlude}</li>
              )}
            </Fragment>
          ))}
        </ul>
      )}

      {/* Too few gifts for two rows: the interlude simply follows the grid. */}
      {interlude && !stacked && shown.length > 0 && shown.length <= 4 && <div className="mt-8 md:hidden">{interlude}</div>}
      {interlude && shown.length > 0 && shown.length <= 6 && <div className="mt-8 hidden md:block lg:hidden">{interlude}</div>}
    </section>
  );
}

function Chip({
  active,
  big = false,
  children,
  onClick,
}: {
  active: boolean;
  /** Gift types: the bigger, first row. Moments are the smaller second row. */
  big?: boolean;
  children: React.ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`shrink-0 rounded-full whitespace-nowrap transition-colors ${
        big ? "font-display min-h-11 px-4 text-[14px] tracking-[-0.01em]" : "min-h-9 px-3.5 text-[13px] font-bold"
      }`}
      style={{
        background: active ? FOREST : CARD,
        color: active ? "#FFFFFF" : FOREST,
        boxShadow: active ? undefined : `inset 0 0 0 1.5px ${LINE}`,
      }}
    >
      {children}
    </button>
  );
}

function GiftCard({
  item,
  city,
  selected,
  onSelect,
}: {
  item: GiftCatalogItem;
  city: string | null;
  selected: boolean;
  onSelect: () => void;
}) {
  // The picked gift turns forest green with a mint ring, and its
  // picture grows: the one loud thing on the screen.
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className="group relative flex h-full w-full flex-col items-center rounded-[26px] px-3 pt-[84px] pb-4 text-center transition-transform duration-200 hover:-translate-y-0.5 sm:pt-[96px]"
      style={{
        background: selected ? FOREST : CARD,
        color: selected ? "#FFFFFF" : CARD_INK,
        boxShadow: selected
          ? `0 0 0 4px ${ACCENT}, 0 18px 34px rgba(3,30,20,0.18)`
          : `0 0 0 1.5px ${LINE}, 0 8px 20px rgba(3,30,20,0.05)`,
        transform: selected ? "scale(1.04)" : undefined,
      }}
    >
      <GiftArt
        item={item}
        className={`absolute left-1/2 -translate-x-1/2 rounded-full border-[5px] transition-all duration-300 ${
          selected ? "-top-10 size-[124px] sm:size-[136px]" : "-top-7 size-[100px] sm:size-[112px]"
        }`}
        ring={selected ? "#FFFFFF" : PAPER}
      />
      <span className="font-display line-clamp-2 text-[19px] leading-[1.05] sm:text-[21px]">{item.name}</span>
      <span className="mt-1 line-clamp-1 text-xs" style={{ color: selected ? ON_FOREST_MUTED : MUTED }}>
        {makerLabel(item, city)} · {kindLabel(item)}
      </span>
      <span className="mt-auto flex flex-wrap items-baseline justify-center gap-x-1.5 pt-2">
        <strong className="text-base" style={{ color: selected ? ACCENT : CARD_INK }}>
          {formatNaira(item.totalPrice)}
        </strong>
        <span className="text-[11px]" style={{ color: selected ? ON_FOREST_MUTED : MUTED }}>
          {item.deliveryFee > 0 ? "incl. delivery" : "all-in"}
        </span>
      </span>
    </button>
  );
}

/** The card's corner badge: how it reaches them, from structured fields only. */
export function kindLabel(item: GiftCatalogItem): string {
  if (item.nationwide) return "Instant";
  if (item.deliveryType === FulfillmentType.Physical) return "Delivered";
  if (item.bookingStyle === "online") return "Use online";
  return item.bookingStyle === "appointment" ? "Book a time" : "Pick up";
}

/**
 * The small-caps line above a gift's name: the shop that makes it in
 * their city, so the sender knows they're buying from a real local
 * business; "Anywhere in Nigeria" for top-ups; else the category.
 */
export function makerLabel(item: GiftCatalogItem, city: string | null): string {
  if (item.nationwide) return "Anywhere in Nigeria";
  const sellers = city && Array.isArray(item.cities) ? (availableIn(item, city)?.sellers ?? []) : [];
  return sellers.length > 0 ? listShort(sellers, 1) : CATEGORY_LABEL[item.category];
}

/** How the recipient actually gets it, in plain words. */
export function describeCollection(item: GiftCatalogItem, city: string | null = null): string {
  switch (item.deliveryType) {
    case FulfillmentType.Physical: {
      const areas = city ? (availableIn(item, city)?.deliveryAreas ?? []) : [];
      const where = areas.length > 0 ? `Delivers to ${listShort(areas, 2)}` : "Delivered to their door";
      return item.deliveryWindow ? `${where} · ${item.deliveryWindow}` : where;
    }
    case FulfillmentType.Vtu:
      return "Arrives on their line in seconds";
    default:
      if (item.bookingStyle === "online") return "Used online, at the shop's website";
      return item.bookingStyle === "appointment"
        ? "They book a time that suits them"
        : "Collected in person";
  }
}

/** "Alagbaka, Ijapo +3" — short enough for a card. */
function listShort(items: string[], show: number): string {
  const shown = items.slice(0, show).join(", ");
  return items.length > show ? `${shown} +${items.length - show}` : shown;
}

/**
 * The picture slot. A real photo when ops has added one; otherwise a
 * designed tile, not an empty frame.
 *
 * An empty bordered square repeated across a grid reads as images that
 * failed to load. This reads as a deliberate, quiet card: the brand's
 * gift mark on a warm glow, with the glow placed differently per
 * category so a grid of stand-ins still has some rhythm. It is the
 * state that ships today, so it has to look like a decision.
 */
const GLOW_POSITION: Record<Category, string> = {
  treats: "30% 25%",
  dine: "70% 25%",
  pamper: "50% 30%",
  experiences: "70% 30%",
  hampers: "30% 70%",
  flowers: "50% 70%",
  utility: "25% 70%",
};

export function GiftArt({
  item,
  className,
  large = false,
  ring,
}: {
  item: GiftCatalogItem;
  className: string;
  large?: boolean;
  /** Border colour, for the round, frame-breaking versions. */
  ring?: string;
}) {
  if (item.imageUrl) {
    return (
      <div
        className={`overflow-hidden ${className.includes("absolute") ? "" : "relative"} ${className}`}
        style={{ background: "var(--panel-raised)", borderColor: ring }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- catalogue photos are arbitrary remote URLs set in /ops */}
        <img
          src={item.imageUrl}
          alt=""
          loading="lazy"
          decoding="async"
          className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
        />
      </div>
    );
  }

  return (
    <div
      aria-hidden="true"
      className={`flex items-center justify-center overflow-hidden ${className.includes("absolute") ? "" : "relative"} ${className}`}
      style={{
        background: `radial-gradient(circle at ${GLOW_POSITION[item.category]}, rgba(126, 227, 160, 0.45), transparent 65%), var(--panel-raised)`,
        borderColor: ring,
      }}
    >
      <GiftMark
        className={`${large ? "h-16 w-16" : "h-11 w-11"} text-[color:var(--gold)] opacity-70 transition-transform duration-500 group-hover:scale-110`}
      />
    </div>
  );
}
