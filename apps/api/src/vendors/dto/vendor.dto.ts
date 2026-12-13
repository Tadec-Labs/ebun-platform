import { BOOKING_STYLES, GIFT_CATEGORIES } from '@ebun/types';
import type { BookingStyle } from '@ebun/types';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  Equals,
  IsArray,
  IsBoolean,
  IsEmail,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';

// Same E.164 rule as apps/api/src/orders/dto/create-order.dto.ts — kept
// in sync by hand (three copies now, counting the web form; worth one
// shared module if a fourth appears).
const PHONE_PATTERN = /^\+[1-9]\d{6,14}$/;
const NUBAN_PATTERN = /^\d{10}$/;
/** Paystack bank codes: digits, occasionally letters (e.g. 058, 50211, 999992). */
const BANK_CODE_PATTERN = /^[0-9A-Za-z]{3,10}$/;

export const VENDOR_CATEGORIES = GIFT_CATEGORIES;
/** What a business can sign itself up as. 'utility' is the airtime and data path, never a shop. */
export const SELF_SIGNUP_CATEGORIES = GIFT_CATEGORIES.filter(
  (c) => c !== 'utility',
);
export type VendorCategory = (typeof VENDOR_CATEGORIES)[number];

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

/**
 * Multipart form fields arrive as text. "450000" -> 450000; anything that
 * isn't a plain integer string is passed through for @IsInt to reject.
 */
const numericText = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' && /^\d+$/.test(value.trim())
    ? Number(value.trim())
    : value;

/** '' -> undefined, so an untouched optional form field means "not provided" rather than failing format validation. */
const blankToUndefined = ({ value }: { value: unknown }): unknown => {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed;
};

/** PATCH flavour: '' -> null, because for an update a blank field means "clear it". */
const blankToNull = ({ value }: { value: unknown }): unknown => {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
};

/**
 * A Nigerian number as people type it — "0803 123 4567", "234803…",
 * "+234 803…" — to E.164. Blank becomes null (clear it). Anything else is
 * passed through, spaces stripped, for the pattern to accept or reject.
 */
const nigerianPhoneOrNull = ({ value }: { value: unknown }): unknown => {
  if (typeof value !== 'string') return value;
  const compact = value.replace(/[\s()-]/g, '');
  if (compact === '') return null;
  if (/^0\d{10}$/.test(compact)) return `+234${compact.slice(1)}`;
  if (/^234\d{10}$/.test(compact)) return `+${compact}`;
  // Typed without the leading 0 ("803 123 4567"), or with it after the
  // country code ("+234 0803…"): both are common and both mean the same.
  if (/^[789][01]\d{8}$/.test(compact)) return `+234${compact}`;
  if (/^\+?2340\d{10}$/.test(compact))
    return `+234${compact.replace(/^\+?2340/, '')}`;
  return compact;
};

/** Trims, drops blanks, de-duplicates (case-insensitively, keeping first spelling). */
const cleanList = ({ value }: { value: unknown }): unknown => {
  if (!Array.isArray(value)) return value;
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of value) {
    if (typeof item !== 'string') return value; // let the validator reject it
    const cleaned = item.trim();
    if (cleaned && !seen.has(cleaned.toLowerCase())) {
      seen.add(cleaned.toLowerCase());
      out.push(cleaned);
    }
  }
  return out;
};

/**
 * commission_rate is the VENDOR'S SHARE of gift value, not Ebun's cut —
 * the column default of 0.90 means "vendor receives 90%, SendEbun's
 * commission is 10%" (revenue model locked 12 Oct 2026; the Brief's
 * 0.70 / 30% take is retired). The column name says otherwise; every
 * label that surfaces it should say "vendor share".
 */
export class CreateVendorDto {
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  businessName!: string;

  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  ownerName!: string;

  @Transform(trim)
  @Matches(PHONE_PATTERN, {
    message: 'whatsappNumber must be in E.164 format, e.g. +2348012345678',
  })
  whatsappNumber!: string;

  @Transform(blankToUndefined)
  @IsOptional()
  @IsEmail()
  @MaxLength(254)
  email?: string;

  /** A second number for when the WhatsApp one goes quiet. Ops-facing only. */
  @Transform(nigerianPhoneOrNull)
  @IsOptional()
  @Matches(PHONE_PATTERN, {
    message:
      'backupPhone must be a phone number, e.g. 08031234567 or +2348031234567',
  })
  backupPhone?: string | null;

  @IsIn(VENDOR_CATEGORIES)
  category!: VendorCategory;

  @Transform(cleanList)
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MaxLength(60, { each: true })
  subcategories?: string[];

  /** Free-text Lagos neighbourhoods, e.g. "Lekki Phase 1". */
  @Transform(cleanList)
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsString({ each: true })
  @MaxLength(60, { each: true })
  serviceAreas?: string[];

  /** Zone codes, e.g. "zone_1". Nothing reads these yet — see vendors.service.ts. */
  @Transform(cleanList)
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsString({ each: true })
  @MaxLength(60, { each: true })
  deliveryZones?: string[];

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(1)
  commissionRate?: number;

  @Transform(blankToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(120)
  bankName?: string;

  /** Paystack bank code from the bank list — what automatic payouts need. */
  @Transform(blankToUndefined)
  @IsOptional()
  @Matches(BANK_CODE_PATTERN, { message: 'Pick the bank from the list.' })
  bankCode?: string;

  @Transform(blankToUndefined)
  @IsOptional()
  @Matches(NUBAN_PATTERN, {
    message: 'accountNumber must be a 10-digit NUBAN account number',
  })
  accountNumber?: string;

  @Transform(blankToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(200)
  accountName?: string;

  @IsOptional()
  @IsInt()
  @Min(15)
  @Max(1440)
  responseTimeoutMinutes?: number;

  @IsOptional()
  @IsUUID()
  backupVendorId?: string;

  @Transform(blankToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;

  /**
   * The city this shop serves (a slug from the cities table, e.g.
   * 'akure'). Its gifts are only offered to recipients in this city.
   * Optional while SendEbun is open in one city: left out, the shop goes
   * in that city.
   */
  @Transform(blankToUndefined)
  @IsOptional()
  @IsString()
  @Matches(/^[a-z0-9]+(-[a-z0-9]+)*$/, {
    message: 'Choose a city from the list.',
  })
  @MaxLength(40)
  citySlug?: string;

  /** Shown to recipients as where to collect. Free text: Lagos addresses rarely fit a structured form. */
  @Transform(blankToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(300)
  pickupAddress?: string;

  /** e.g. "Mon–Sat, 10am–9pm". */
  @Transform(blankToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(120)
  pickupHours?: string;

  @IsOptional()
  @IsBoolean()
  active?: boolean;

  @IsOptional()
  @IsBoolean()
  verified?: boolean;
}

/**
 * Same fields, all optional — with one important twist. For a PATCH,
 * `undefined` means "leave it alone" but `null` means "clear it".
 * Nullable columns accept null; columns that are NOT NULL in the schema
 * use ValidateIf so an explicit null fails validation here (a clean 400)
 * instead of reaching Postgres as a not-null violation (a 500).
 */
export class UpdateVendorDto {
  @ValidateIf((o: UpdateVendorDto) => o.businessName !== undefined)
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  businessName?: string;

  @ValidateIf((o: UpdateVendorDto) => o.ownerName !== undefined)
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  ownerName?: string;

  @ValidateIf((o: UpdateVendorDto) => o.whatsappNumber !== undefined)
  @Transform(trim)
  @Matches(PHONE_PATTERN, {
    message: 'whatsappNumber must be in E.164 format, e.g. +2348012345678',
  })
  whatsappNumber?: string;

  @Transform(blankToNull)
  @IsOptional()
  @IsEmail()
  @MaxLength(254)
  email?: string | null;

  @Transform(nigerianPhoneOrNull)
  @IsOptional()
  @Matches(PHONE_PATTERN, {
    message:
      'backupPhone must be a phone number, e.g. 08031234567 or +2348031234567',
  })
  backupPhone?: string | null;

  @ValidateIf((o: UpdateVendorDto) => o.category !== undefined)
  @IsIn(VENDOR_CATEGORIES)
  category?: VendorCategory;

  @Transform(cleanList)
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MaxLength(60, { each: true })
  subcategories?: string[] | null;

  @Transform(cleanList)
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsString({ each: true })
  @MaxLength(60, { each: true })
  serviceAreas?: string[] | null;

  @Transform(cleanList)
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsString({ each: true })
  @MaxLength(60, { each: true })
  deliveryZones?: string[] | null;

  @ValidateIf((o: UpdateVendorDto) => o.commissionRate !== undefined)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(1)
  commissionRate?: number;

  @Transform(blankToNull)
  @IsOptional()
  @IsString()
  @MaxLength(120)
  bankName?: string | null;

  /** Paystack bank code from the bank list. Blank clears it (payouts go back to manual). */
  @Transform(blankToNull)
  @IsOptional()
  @Matches(BANK_CODE_PATTERN, { message: 'Pick the bank from the list.' })
  bankCode?: string | null;

  @Transform(blankToNull)
  @IsOptional()
  @Matches(NUBAN_PATTERN, {
    message: 'accountNumber must be a 10-digit NUBAN account number',
  })
  accountNumber?: string | null;

  @Transform(blankToNull)
  @IsOptional()
  @IsString()
  @MaxLength(200)
  accountName?: string | null;

  @ValidateIf((o: UpdateVendorDto) => o.responseTimeoutMinutes !== undefined)
  @IsInt()
  @Min(15)
  @Max(1440)
  responseTimeoutMinutes?: number;

  @IsOptional()
  @IsUUID()
  backupVendorId?: string | null;

  @Transform(blankToNull)
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string | null;

  /** Move the shop to another city. Its gifts follow it. */
  @Transform(blankToUndefined)
  @IsOptional()
  @IsString()
  @Matches(/^[a-z0-9]+(-[a-z0-9]+)*$/, {
    message: 'Choose a city from the list.',
  })
  @MaxLength(40)
  citySlug?: string;

  @Transform(blankToNull)
  @IsOptional()
  @IsString()
  @MaxLength(300)
  pickupAddress?: string | null;

  @Transform(blankToNull)
  @IsOptional()
  @IsString()
  @MaxLength(120)
  pickupHours?: string | null;

  @ValidateIf((o: UpdateVendorDto) => o.active !== undefined)
  @IsBoolean()
  active?: boolean;

  @ValidateIf((o: UpdateVendorDto) => o.verified !== undefined)
  @IsBoolean()
  verified?: boolean;
}

export class UpsertOfferingDto {
  /** What Ebun pays the vendor for this gift, in KOBO (like every amount in this API). */
  @IsInt()
  @Min(1)
  @Max(1_000_000_000)
  vendorPrice!: number;

  @Transform(cleanList)
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsString({ each: true })
  @MaxLength(60, { each: true })
  availableZones?: string[] | null;

  @IsOptional()
  @IsBoolean()
  available?: boolean;

  /** "Ebun ops has checked this vendor's execution meets the template spec." */
  @IsOptional()
  @IsBoolean()
  approved?: boolean;
}

/** Sent from the vendor's own counter link: sold out today, or back on. */
export class SetOfferingAvailabilityDto {
  @IsBoolean()
  available!: boolean;
}

/**
 * A vendor asking to sell something new. Lands off sale, awaiting ops.
 *
 * The vendor states their in-store price; SendEbun sells at exactly that
 * price, so it is the one number they are trusted to give — and it is
 * still checked by ops against the counter before anything goes on sale.
 */
const PARTNER_BOOKING_STYLES = BOOKING_STYLES.filter(
  (style) => style !== 'online',
);

export class RequestVendorItemDto {
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  name!: string;

  @Transform(blankToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(300)
  description?: string;

  /** KOBO. ₦100 – ₦500,000: outside that is a typo, not a gift. Arrives as text in a multipart form, hence the conversion. */
  @Transform(numericText)
  @IsInt()
  @Min(10_000)
  @Max(50_000_000)
  inStorePrice!: number;

  /**
   * A massage is booked as an appointment; a cake is collected. 'online'
   * is ops-only: it needs the shop link, which ops checks and adds.
   */
  @IsOptional()
  @IsIn(PARTNER_BOOKING_STYLES)
  bookingStyle?: Exclude<BookingStyle, 'online'>;
}

/**
 * A vendor asking for a new shop price on one of their items. Same range
 * as when they first listed it. Sending the current price withdraws a
 * pending request.
 */
export class RequestPriceChangeDto {
  /** KOBO, the vendor's new in-store price. */
  @IsInt()
  @Min(10_000)
  @Max(50_000_000)
  inStorePrice!: number;
}

/** Ops approving an item a vendor asked to sell. */
export class ApproveOfferingDto {
  /** Also switch the gift on sale, in the same step. */
  @IsOptional()
  @IsBoolean()
  putOnSale?: boolean;
}

/**
 * Ops approving a vendor's new price. Carries the price ops saw, so a
 * request that changed in the meantime is refused rather than approved
 * unseen.
 */
export class ApprovePriceChangeDto {
  /** KOBO — the in-store price shown on screen when ops clicked Approve. */
  @IsInt()
  @Min(1)
  @Max(50_000_000)
  inStorePrice!: number;
}

/**
 * A vendor completing their own profile from their counter link.
 *
 * Bank details are accepted only ONCE — when none are on file. After
 * that, changing where SendEbun sends a vendor's money goes through
 * SendEbun: a counter phone gets handed around, and "change the payout
 * account" is exactly what someone holding a lost one would try.
 */
export class UpdateVendorProfileDto {
  /** Where order alerts are emailed — the fail-safe when WhatsApp is missed. Blank clears it. */
  @Transform(blankToNull)
  @IsOptional()
  @IsEmail({}, { message: "That email address doesn't look right." })
  @MaxLength(254)
  email?: string | null;

  /** A second number SendEbun can call — a manager, partner or shop line. Blank clears it. */
  @Transform(nigerianPhoneOrNull)
  @IsOptional()
  @Matches(PHONE_PATTERN, {
    message: "That phone number doesn't look right — e.g. 08031234567.",
  })
  backupPhone?: string | null;

  @Transform(blankToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(200)
  ownerName?: string;

  @Transform(blankToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(300)
  pickupAddress?: string;

  @Transform(blankToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(120)
  pickupHours?: string;

  @Transform(blankToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(120)
  bankName?: string;

  /** From the bank list on the Shop screen; set with the rest of the bank details. */
  @Transform(blankToUndefined)
  @IsOptional()
  @Matches(BANK_CODE_PATTERN, { message: 'Pick your bank from the list.' })
  bankCode?: string;

  @Transform(blankToUndefined)
  @IsOptional()
  @Matches(NUBAN_PATTERN, {
    message: 'Account number must be 10 digits',
  })
  accountNumber?: string;

  @Transform(blankToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(200)
  accountName?: string;
}

export const PAYMENT_METHODS = ['bank_transfer', 'cash', 'other'] as const;

/**
 * Ops recording a transfer they have already made to a vendor.
 *
 * `orderIds` are exactly the collections ops saw listed as owed. The
 * amount is never sent: the database sums those collections, so the
 * recorded figure can't drift from what was actually owed.
 */
export class RecordPayoutDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(500)
  @IsUUID('4', { each: true })
  orderIds!: string[];

  /** The bank transfer reference, so a vendor query can be matched to a statement line. */
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  paymentRef!: string;

  @IsOptional()
  @IsIn(PAYMENT_METHODS)
  paymentMethod?: (typeof PAYMENT_METHODS)[number];

  @Transform(blankToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}

/** Ops' answer to a partner who signed up on their own. */
export class OnboardingDecisionDto {
  @IsIn(['approve', 'decline'])
  decision!: 'approve' | 'decline';

  /** Why they were declined. Ops-only; never shown to the partner. */
  @Transform(blankToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}

/**
 * A business signing itself up as a partner at /partners/join.
 *
 * Deliberately short: their first gift, who they are and how to reach
 * them. Address, bank details and more gifts are added afterwards on
 * their own partner page, and ops approves only once those are in.
 */
// Messages a business owner reads: plain, one per problem.
const BUSINESS_NAME = 'Add your business name.';
const OWNER_NAME = 'Add your name.';
const ADDRESS = 'Enter the address where customers collect.';

export class PartnerSignupDto {
  @Transform(trim)
  @IsString({ message: BUSINESS_NAME })
  @MinLength(2, { message: BUSINESS_NAME })
  @MaxLength(120, { message: 'Shorten your business name a little.' })
  businessName!: string;

  @Transform(trim)
  @IsString({ message: OWNER_NAME })
  @MinLength(2, { message: OWNER_NAME })
  @MaxLength(120, { message: 'Shorten your name a little.' })
  ownerName!: string;

  @Transform(nigerianPhoneOrNull)
  @Matches(PHONE_PATTERN, {
    message: 'Enter a WhatsApp number like 08031234567.',
  })
  whatsappNumber!: string;

  @Transform(blankToUndefined)
  @IsOptional()
  @IsEmail({}, { message: 'Enter a valid email address, or leave it empty.' })
  @MaxLength(254, {
    message: 'Enter a valid email address, or leave it empty.',
  })
  email?: string;

  @IsIn(SELF_SIGNUP_CATEGORIES, { message: 'Choose what you sell.' })
  category!: VendorCategory;

  /** Optional: with one live city, the shop is placed there. */
  @Transform(blankToUndefined)
  @IsOptional()
  @IsString({ message: 'Choose a city from the list.' })
  @Matches(/^[a-z0-9]+(-[a-z0-9]+)*$/, {
    message: 'Choose a city from the list.',
  })
  citySlug?: string;

  /** Optional at signup: added on the partner page, and needed before approval. */
  @Transform(blankToUndefined)
  @IsOptional()
  @IsString({ message: ADDRESS })
  @MinLength(5, { message: ADDRESS })
  @MaxLength(300, { message: 'Shorten the address a little.' })
  pickupAddress?: string;

  @Transform(blankToUndefined)
  @IsOptional()
  @IsString({ message: 'Enter your opening hours, or leave them empty.' })
  @MaxLength(120, { message: 'Shorten your opening hours a little.' })
  pickupHours?: string;

  /**
   * Their first gift, from the first screen of the sign-up. Both or
   * neither: the service refuses one without the other. Price in kobo.
   */
  @Transform(blankToUndefined)
  @IsOptional()
  @IsString({ message: 'Give your gift a name.' })
  @MinLength(2, { message: 'Give your gift a name.' })
  @MaxLength(80, { message: 'Shorten the gift name a little.' })
  giftName?: string;

  @Transform(numericText)
  @IsOptional()
  @IsInt({ message: 'Enter your price in naira.' })
  @Min(10_000, { message: 'Enter your price in naira.' })
  @Max(50_000_000, { message: 'Enter a price up to ₦500,000.' })
  giftPrice?: number;

  /** Multipart sends text: "true" counts as agreeing. */
  @Transform(({ value }: { value: unknown }) =>
    value === 'true' ? true : value,
  )
  @Equals(true, { message: 'Please agree to the partner terms.' })
  agreeToTerms!: boolean;

  /** Honeypot: people never see this field, bots fill it in. */
  @IsOptional()
  @IsString()
  @MaxLength(200)
  website?: string;
}
