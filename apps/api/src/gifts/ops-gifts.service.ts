import { ConfigService } from '@nestjs/config';
import { deliveryEnabled } from './gifts.service';
import { PublicPhotosService } from '../storage/public-photos.service';
import type { UploadedPhoto } from '../storage/public-photos.service';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { FulfillmentType } from '@ebun/types';
import { AuditService } from '../audit/audit.service';
import type { StaffContext } from '../auth/staff.guard';
import {
  CreateGiftTemplateDto,
  UpdateGiftTemplateDto,
} from './dto/gift-template.dto';
import {
  GiftSellerRow,
  GiftTemplateRow,
  GiftTemplatesRepository,
} from './gift-templates.repository';

export interface RequestMeta {
  ipAddress: string | null;
  userAgent: string | null;
}

/** The catalogue as ops sees it — withheld gifts included, prices in kobo. */
export interface GiftTemplateView {
  id: string;
  name: string;
  description: string | null;
  category: GiftTemplateRow['category'];
  basePrice: number;
  deliveryType: FulfillmentType;
  deliveryWindow: string | null;
  imageUrl: string | null;
  requiresAddress: boolean;
  available: boolean;
  featured: boolean;
  sortOrder: number;
  occasions: string[];
  bookingStyle: GiftTemplateRow['booking_style'];
  /** Online vouchers: where the recipient uses the code, and how. */
  redeemUrl: string | null;
  redeemNote: string | null;
  createdAt: string;
  updatedAt: string;
  /** Partners that sell this gift, and on what terms. */
  sellers: GiftSellerView[];
  /** True exactly when senders can see and buy it on /send right now. */
  live: boolean;
  /**
   * Why it isn't live, when it isn't — so "On sale" can never quietly mean
   * "hidden". Same rule as GiftsService.listAvailable, spelled out.
   */
  notLiveBecause:
    | null
    | 'off_sale'
    | 'delivery_off'
    | 'no_partner'
    | 'partner_not_approved'
    | 'partner_paused';
}

export interface GiftSellerView {
  vendorId: string;
  vendorName: string;
  /** kobo — what SendEbun pays the partner per gift. */
  vendorPrice: number;
  availableZones: string[];
  /** The partner's own "sold out today" switch. */
  available: boolean;
  approved: boolean;
  /** The partner account itself is switched on. */
  vendorActive: boolean;
  /** kobo — a new in-store price this partner asked for, decided on their partner page. */
  proposedPrice: number | null;
}

const FIELD_MAP: Record<string, string> = {
  name: 'name',
  description: 'description',
  category: 'category',
  basePrice: 'base_price',
  deliveryType: 'delivery_type',
  deliveryWindow: 'delivery_window',
  imageUrl: 'image_url',
  requiresAddress: 'requires_address',
  available: 'available',
  featured: 'featured',
  sortOrder: 'sort_order',
  occasions: 'occasions',
  bookingStyle: 'booking_style',
  redeemUrl: 'redeem_url',
  redeemNote: 'redeem_note',
};

const ONLINE_NEEDS_LINK =
  'Add the website or Instagram link people use to redeem an online voucher.';

/** `undefined` = not provided (skipped). `null` = explicitly clear. */
function toRowValues(dto: object): Record<string, unknown> {
  const source = dto as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const [camel, snake] of Object.entries(FIELD_MAP)) {
    if (source[camel] !== undefined) {
      out[snake] = source[camel];
    }
  }
  return out;
}

function sameValue(a: unknown, b: unknown): boolean {
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}

function toSellerView(row: GiftSellerRow): GiftSellerView {
  return {
    vendorId: row.vendor_id,
    vendorName: row.vendors?.business_name ?? 'Unknown partner',
    vendorPrice: row.vendor_price,
    availableZones: row.available_zones ?? [],
    available: row.available,
    approved: row.approved,
    vendorActive: row.vendors?.active ?? false,
    proposedPrice: row.proposed_price ?? null,
  };
}

/**
 * Mirrors GiftsService.isSellable: on sale, and (unless it's a top-up
 * with no vendor step) at least one active partner with an approved,
 * available offering. Reports the most useful single reason when not.
 */
function listing(
  row: GiftTemplateRow,
  sellers: GiftSellerView[],
  delivery: boolean,
): Pick<GiftTemplateView, 'live' | 'notLiveBecause'> {
  if (!row.available) return { live: false, notLiveBecause: 'off_sale' };
  if (row.delivery_type === FulfillmentType.Physical && !delivery) {
    return { live: false, notLiveBecause: 'delivery_off' };
  }
  if (row.delivery_type === FulfillmentType.Vtu) {
    return { live: true, notLiveBecause: null };
  }
  const active = sellers.filter((seller) => seller.vendorActive);
  if (active.some((seller) => seller.approved && seller.available)) {
    return { live: true, notLiveBecause: null };
  }
  if (active.length === 0) return { live: false, notLiveBecause: 'no_partner' };
  if (!active.some((seller) => seller.approved)) {
    return { live: false, notLiveBecause: 'partner_not_approved' };
  }
  return { live: false, notLiveBecause: 'partner_paused' };
}

function toView(
  row: GiftTemplateRow,
  sellerRows: GiftSellerRow[] = [],
  delivery = false,
): GiftTemplateView {
  const sellers = sellerRows
    .map(toSellerView)
    .sort((a, b) => a.vendorName.localeCompare(b.vendorName));
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    category: row.category,
    basePrice: row.base_price,
    deliveryType: row.delivery_type,
    deliveryWindow: row.delivery_window,
    imageUrl: row.image_url,
    requiresAddress: row.requires_address,
    available: row.available,
    featured: row.featured,
    sortOrder: (row.sort_order as number | undefined) ?? 0,
    occasions: row.occasions ?? [],
    bookingStyle: row.booking_style ?? 'pickup',
    redeemUrl: row.redeem_url ?? null,
    redeemNote: row.redeem_note ?? null,
    createdAt: row.created_at as string,
    updatedAt: row.updated_at as string,
    sellers,
    ...listing(row, sellers, delivery),
  };
}

/** "Ofada  rice " and "ofada rice" are the same gift to a person scanning a list. */
function sameName(a: string, b: string): boolean {
  const norm = (value: string) =>
    value.trim().replace(/\s+/g, ' ').toLowerCase();
  return norm(a) === norm(b);
}

/**
 * Catalogue management for ops.
 *
 * Before this, the only way to add or change a gift was to write a SQL
 * migration and run `supabase db push` — which makes the catalogue, the
 * thing the whole product is browsing, the single least editable part of
 * the system. Onboarding a vendor and listing what they sell is one
 * conversation; it should not need a deploy.
 *
 * Kept apart from GiftsService, which stays the read-only surface the
 * order and fulfilment paths depend on. Nothing here is reachable
 * without a staff session.
 */
@Injectable()
export class OpsGiftsService {
  constructor(
    private readonly repository: GiftTemplatesRepository,
    private readonly audit: AuditService,
    private readonly photos: PublicPhotosService,
    private readonly config: ConfigService,
  ) {}

  /** Same switch GiftsService reads: doorstep gifts are hidden unless DELIVERY=true. */
  private delivery(): boolean {
    return deliveryEnabled(this.config.get<string>('DELIVERY'));
  }

  async list(): Promise<GiftTemplateView[]> {
    const [rows, sellers] = await Promise.all([
      this.repository.findAllForOps(),
      this.repository.findSellersForOps(),
    ]);
    const byGift = new Map<string, GiftSellerRow[]>();
    for (const seller of sellers) {
      const list = byGift.get(seller.gift_template_id) ?? [];
      list.push(seller);
      byGift.set(seller.gift_template_id, list);
    }
    return rows.map((row) => toView(row, byGift.get(row.id), this.delivery()));
  }

  async get(id: string): Promise<GiftTemplateView> {
    const [row, sellers] = await Promise.all([
      this.repository.findById(id),
      this.repository.findSellersForOps(id),
    ]);
    if (!row) {
      throw new NotFoundException('Gift not found.');
    }
    return toView(row, sellers, this.delivery());
  }

  /** A single gift's view, sellers included, so "live" is never computed from an empty list. */
  private async withSellers(row: GiftTemplateRow): Promise<GiftTemplateView> {
    return toView(
      row,
      await this.repository.findSellersForOps(row.id),
      this.delivery(),
    );
  }

  /**
   * One gift per thing sold. Two "Ofada Rice" rows means two places to
   * set a price and a photo, and ops editing the one senders can't see —
   * exactly how a photo "disappears". Several partners selling the same
   * thing is one gift with several sellers, not several gifts.
   */
  private async assertNameFree(name: string, exceptId?: string): Promise<void> {
    const rows = await this.repository.findAllForOps();
    const clash = rows.find(
      (row) => row.id !== exceptId && sameName(row.name, name),
    );
    if (clash) {
      throw new ConflictException(
        `A gift called "${clash.name}" already exists. Open that one instead — add more partners to it rather than a second copy.`,
      );
    }
  }

  /**
   * Removes a gift nobody has bought — the clean-up for a duplicate or a
   * mistake. A gift with orders is history and stays; take it off sale.
   */
  async remove(
    id: string,
    staff: StaffContext,
    meta: RequestMeta,
  ): Promise<void> {
    const existing = await this.repository.findById(id);
    if (!existing) {
      throw new NotFoundException('Gift not found.');
    }
    if (await this.repository.isReferenced(id)) {
      throw new ConflictException(
        'This gift has orders, so it stays for the record. Take it off sale instead.',
      );
    }
    const removed = await this.repository.delete(id);
    if (!removed) {
      throw new NotFoundException('Gift not found.');
    }
    await this.photos.deleteIfOurs(existing.image_url);
    await this.audit.record({
      eventType: 'GIFT_TEMPLATE_DELETED',
      actorId: staff.userId,
      actorType: 'admin',
      resourceType: 'gift_template',
      resourceId: id,
      previousState: existing.available ? 'available' : 'withheld',
      newState: 'deleted',
      metadata: { name: existing.name, basePrice: existing.base_price },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });
  }

  async create(
    dto: CreateGiftTemplateDto,
    staff: StaffContext,
    meta: RequestMeta,
  ): Promise<GiftTemplateView> {
    await this.assertNameFree(dto.name);
    if (dto.bookingStyle === 'online' && !dto.redeemUrl) {
      throw new BadRequestException(ONLINE_NEEDS_LINK);
    }
    const row = await this.repository.create({
      ...toRowValues(dto),
      // A new gift is a draft unless ops says otherwise. The column
      // itself defaults to true, which is the wrong default for a row
      // created mid-meeting from a price nobody has checked.
      available: dto.available ?? false,
    });

    await this.audit.record({
      eventType: 'GIFT_TEMPLATE_CREATED',
      actorId: staff.userId,
      actorType: 'admin',
      resourceType: 'gift_template',
      resourceId: row.id,
      newState: row.available ? 'available' : 'withheld',
      metadata: { name: row.name, basePrice: row.base_price },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return this.withSellers(row);
  }

  async update(
    id: string,
    dto: UpdateGiftTemplateDto,
    staff: StaffContext,
    meta: RequestMeta,
  ): Promise<GiftTemplateView> {
    const existing = await this.repository.findById(id);
    if (!existing) {
      throw new NotFoundException('Gift not found.');
    }

    if (dto.name !== undefined && !sameName(dto.name, existing.name)) {
      await this.assertNameFree(dto.name, id);
    }

    const requested = toRowValues(dto);
    // Belt and braces with the DTO's @IsEmpty: an empty string passes
    // that check, and must never reach the delivery_type enum column.
    delete requested.delivery_type;
    const changed: Record<string, unknown> = {};
    for (const [column, value] of Object.entries(requested)) {
      if (!sameValue(existing[column], value)) {
        changed[column] = value;
      }
    }

    // The database refuses an online voucher with no link; say why in
    // ops' words instead of a 500.
    const style = (changed.booking_style ?? existing.booking_style) as string;
    const link =
      'redeem_url' in changed ? changed.redeem_url : existing.redeem_url;
    if (style === 'online' && !link) {
      throw new BadRequestException(ONLINE_NEEDS_LINK);
    }

    // Nothing actually different — don't write, and don't put a
    // no-op in an append-only audit log.
    if (Object.keys(changed).length === 0) {
      return this.withSellers(existing);
    }

    const row = await this.repository.update(id, changed);
    if (!row) {
      throw new NotFoundException('Gift not found.');
    }

    await this.audit.record({
      eventType: 'GIFT_TEMPLATE_UPDATED',
      actorId: staff.userId,
      actorType: 'admin',
      resourceType: 'gift_template',
      resourceId: row.id,
      previousState: existing.available ? 'available' : 'withheld',
      newState: row.available ? 'available' : 'withheld',
      metadata: {
        // Field NAMES, plus the two values that change what a customer
        // can buy and for how much. Everything else stays out.
        changedFields: Object.keys(changed).sort(),
        ...(changed.base_price !== undefined
          ? { basePriceFrom: existing.base_price, basePriceTo: row.base_price }
          : {}),
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return this.withSellers(row);
  }

  /**
   * Replaces a gift's photo with an uploaded one. The old photo is
   * deleted only after the new one is saved and the row points at it —
   * a failure in between leaves the gift with a working picture.
   */
  async uploadPhoto(
    id: string,
    photo: UploadedPhoto,
    staff: StaffContext,
    meta: RequestMeta,
  ): Promise<GiftTemplateView> {
    const existing = await this.repository.findById(id);
    if (!existing) {
      throw new NotFoundException('Gift not found.');
    }

    const imageUrl = await this.photos.upload(photo, 'gifts');
    const row = await this.repository.update(id, { image_url: imageUrl });
    if (!row) {
      await this.photos.deleteIfOurs(imageUrl);
      throw new NotFoundException('Gift not found.');
    }
    await this.photos.deleteIfOurs(existing.image_url);

    await this.audit.record({
      eventType: 'GIFT_TEMPLATE_UPDATED',
      actorId: staff.userId,
      actorType: 'admin',
      resourceType: 'gift_template',
      resourceId: row.id,
      previousState: existing.available ? 'available' : 'withheld',
      newState: row.available ? 'available' : 'withheld',
      metadata: { changedFields: ['image_url'], via: 'photo_upload' },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return this.withSellers(row);
  }
}
