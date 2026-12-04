import {
  BadRequestException,
  ConflictException,
  GoneException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { FulfillmentType, OrderStatus } from '@ebun/types';
import { AuditService } from '../audit/audit.service';
import { normalisePhone } from '../corporate/recipient-list';
import { FulfillmentOrchestratorService } from '../fulfillment/fulfillment-orchestrator.service';
import { GiftsService } from '../gifts/gifts.service';
import { ClaimPromoDto, CreatePromoDto } from './dto/promo.dto';
import { PromosRepository } from './promos.repository';
import type { PromoRow } from './promos.repository';

/** What ops sees of a promo. */
export interface PromoView {
  id: string;
  title: string;
  senderDisplayName: string;
  sponsorName: string | null;
  giftName: string;
  /** kobo */
  giftValue: number;
  seats: number;
  /** Claim page opens: the top of the funnel. */
  visits: number;
  claimed: number;
  redeemed: number;
  status: PromoRow['status'];
  closesAt: string;
  /** The link the stand's QR code points at. */
  claimUrl: string;
  createdAt: string;
}

/** What a visitor sees before claiming: nothing about who else claimed. */
export interface PromoPublicView {
  title: string;
  sponsorName: string | null;
  giftName: string;
  imageUrl: string | null;
  /** kobo */
  giftValue: number;
  seatsLeft: number;
  open: boolean;
  /** Where the gift can be used, so nobody claims one they can't use. */
  useAt: string | null;
}

export interface ClaimResponse {
  outcome: 'claimed';
  /** Where the visitor's browser goes next: their own reveal. */
  revealPath: string;
}

/**
 * Promos: a merchant gives vouchers away, and people claim them with a
 * WhatsApp number. Built for the Demo Day stand. No money moves: the
 * order is paid at zero, and redemption never credits the merchant.
 */
@Injectable()
export class PromosService {
  private readonly logger = new Logger(PromosService.name);

  constructor(
    private readonly repository: PromosRepository,
    private readonly gifts: GiftsService,
    private readonly fulfillment: FulfillmentOrchestratorService,
    private readonly audit: AuditService,
    private readonly config: ConfigService,
  ) {}

  async create(dto: CreatePromoDto, staffUserId: string): Promise<PromoView> {
    if (new Date(dto.closesAt).getTime() <= Date.now()) {
      throw new BadRequestException('Pick a closing time in the future.');
    }
    const gift = await this.gifts.findById(dto.giftTemplateId);
    if (gift.delivery_type !== FulfillmentType.DigitalVoucher) {
      throw new BadRequestException(
        'A promo gives a voucher. Pick a gift that is collected or used online.',
      );
    }
    const sellers = await this.repository.approvedSellerIds(gift.id);
    if (!sellers.includes(dto.sponsorVendorId)) {
      throw new BadRequestException(
        "The sponsor doesn't sell this gift yet, so they couldn't redeem it. Add it to their items first.",
      );
    }
    if (sellers.length > 1) {
      // Any approved seller's counter can redeem the code, and a shop
      // that isn't the sponsor would hand it over and be paid nothing.
      throw new BadRequestException(
        'Other partners sell this gift too. Make a gift only the sponsor sells, so only they can redeem it.',
      );
    }

    const row = await this.repository.create({
      sponsor_vendor_id: dto.sponsorVendorId,
      gift_template_id: gift.id,
      gift_value: gift.base_price,
      title: dto.title,
      sender_display_name: dto.senderDisplayName,
      message_text: dto.messageText ?? null,
      seats: dto.seats,
      gift_days: dto.giftDays ?? 30,
      closes_at: new Date(dto.closesAt).toISOString(),
      created_by: staffUserId,
    });

    await this.audit.record({
      eventType: 'promo.created',
      actorId: staffUserId,
      actorType: 'admin',
      resourceType: 'promo',
      resourceId: row.id,
      newState: 'open',
      metadata: { seats: row.seats, giftValue: row.gift_value },
    });
    return this.toView(row, gift.name);
  }

  async list(): Promise<PromoView[]> {
    const rows = await this.repository.list();
    return Promise.all(rows.map((row) => this.toView(row)));
  }

  async get(id: string): Promise<PromoView> {
    const row = await this.repository.findById(id);
    if (!row) throw new NotFoundException('Promo not found.');
    return this.toView(row);
  }

  async close(id: string, staffUserId: string): Promise<PromoView> {
    const closed = await this.repository.close(id);
    if (!closed) return this.get(id); // already closed: nothing to do
    await this.audit.record({
      eventType: 'promo.closed',
      actorId: staffUserId,
      actorType: 'admin',
      resourceType: 'promo',
      resourceId: id,
      previousState: 'open',
      newState: 'closed',
    });
    return this.toView(closed);
  }

  async publicView(token: string): Promise<PromoPublicView> {
    const row = await this.repository.findByToken(token);
    if (!row) throw new NotFoundException('This link isn’t a SendEbun gift.');
    // Counting a visit must never cost the visitor the page.
    this.repository.recordVisit(token).catch((err: unknown) => {
      this.logger.warn(
        `Couldn't count a visit to promo ${row.id}: ${err instanceof Error ? err.message : String(err)}`,
      );
    });
    const [gift, place, counts] = await Promise.all([
      this.gifts.findById(row.gift_template_id),
      this.repository.sponsorPlace(row.sponsor_vendor_id),
      this.repository.counts(row.id),
    ]);
    return {
      title: row.title,
      sponsorName: place.name,
      giftName: gift.name,
      imageUrl: gift.image_url,
      giftValue: row.gift_value,
      seatsLeft: Math.max(0, row.seats - counts.claimed),
      open: isOpen(row),
      useAt: useAt(gift, place),
    };
  }

  async claim(token: string, dto: ClaimPromoDto): Promise<ClaimResponse> {
    if (dto.consent !== true) {
      throw new BadRequestException(
        'Tick the box so we can send you your gift.',
      );
    }
    const phone = normalisePhone(dto.phone);
    // Nigerian mobiles only: the gift goes to a real WhatsApp number at
    // the stand, and a made-up foreign number is the easiest way to farm.
    if (!phone || !NIGERIAN_MOBILE.test(phone)) {
      throw new BadRequestException(
        'Enter your WhatsApp number, e.g. 0803 123 4567.',
      );
    }
    const name = dto.name.trim();

    const result = await this.repository.claimSeat(token, name, phone);
    switch (result.outcome) {
      case 'not_found':
        throw new NotFoundException('This link isn’t a SendEbun gift.');
      case 'closed':
        throw new GoneException('This giveaway has ended.');
      case 'sold_out':
        throw new ConflictException(
          'All the gifts have been claimed. Thank you for stopping by!',
        );
    }
    if (!result.order_id || !result.reveal_token) {
      throw new Error(`claim_promo_seat said ${result.outcome} with no order`);
    }

    if (result.outcome === 'already_claimed') {
      // The link goes only to the browser that claimed (it keeps it).
      // Handing it to anyone who types a number would give a stranger
      // someone else's gift: numbers are read out loud at a stand.
      if (
        (await this.repository.orderStatus(result.order_id)) ===
        OrderStatus.Paid
      ) {
        await this.fulfil(token, result.order_id); // the first try failed
      }
      throw new ConflictException(
        'This number has already claimed its gift. Open it on the phone you claimed with.',
      );
    }

    await this.fulfil(token, result.order_id);
    return {
      outcome: result.outcome,
      revealPath: `/reveal/${result.reveal_token}`,
    };
  }

  /**
   * Issue the voucher now, so the reveal shows a code the moment the
   * visitor lands on it. A failure must not cost them their seat: the
   * order stays paid, the reveal says "not ready", and claiming again
   * with the same number retries it.
   */
  private async fulfil(token: string, orderId: string): Promise<void> {
    try {
      await this.fulfillment.start(orderId);
    } catch (err) {
      this.logger.error(
        `Promo order ${orderId} was claimed but fulfilment failed; retry it from ops.`,
        err instanceof Error ? err.stack : err,
      );
      const promo = await this.repository.findByToken(token).catch(() => null);
      await this.audit.record({
        eventType: 'promo.fulfilment_failed',
        actorId: null,
        actorType: 'system',
        resourceType: 'promo',
        resourceId: promo?.id ?? orderId,
        metadata: { orderId },
      });
    }
  }

  private async toView(row: PromoRow, giftName?: string): Promise<PromoView> {
    const [name, place, counts] = await Promise.all([
      giftName ??
        this.gifts.findById(row.gift_template_id).then((gift) => gift.name),
      this.repository.sponsorPlace(row.sponsor_vendor_id),
      this.repository.counts(row.id),
    ]);
    const sponsorName = place.name;
    return {
      id: row.id,
      title: row.title,
      senderDisplayName: row.sender_display_name,
      sponsorName,
      giftName: name,
      giftValue: row.gift_value,
      seats: row.seats,
      visits: row.visits ?? 0,
      claimed: counts.claimed,
      redeemed: counts.redeemed,
      status: isOpen(row) ? 'open' : 'closed',
      closesAt: row.closes_at,
      claimUrl: `${this.webBase()}/claim/${row.claim_token}`,
      createdAt: row.created_at,
    };
  }

  private webBase(): string {
    return (this.config.get<string>('WEB_APP_BASE_URL') ?? '').replace(
      /\/+$/,
      '',
    );
  }
}

/** "Online at velisse.ng" or "At Natal Cares, Akure". */
function useAt(
  gift: { booking_style?: string | null; redeem_url?: string | null },
  place: { name: string | null; cityName: string | null },
): string | null {
  if (gift.booking_style === 'online' && gift.redeem_url) {
    try {
      return `Online at ${new URL(gift.redeem_url).host.replace(/^www\./, '')}`;
    } catch {
      return 'Online';
    }
  }
  if (!place.name) return null;
  return place.cityName
    ? `At ${place.name}, ${place.cityName}`
    : `At ${place.name}`;
}

const NIGERIAN_MOBILE = /^\+234[789][01]\d{8}$/;

/** Open means ops hasn't closed it and its time hasn't run out. */
function isOpen(row: PromoRow): boolean {
  return row.status === 'open' && Date.parse(row.closes_at) > Date.now();
}
