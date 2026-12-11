import { ConflictException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EmailSenderService } from '../alerts/email-sender.service';
import { AuditService } from '../audit/audit.service';
import { CitiesService } from '../cities/cities.service';
import { PartnerSignupDto } from './dto/vendor.dto';
import { VendorRow, VendorsRepository } from './vendors.repository';
import type { RequestMeta } from './vendors.service';

/**
 * What the sign-up page gets back. The partner link is returned to the
 * browser that created it, so the partner lands in their portal straight
 * away; it is also emailed when they gave an email address.
 * `portalToken` is null only for the honeypot, which is told "received".
 */
export interface PartnerSignupAnswer {
  received: true;
  portalToken: string | null;
}

const ALREADY_SIGNED_UP =
  'This WhatsApp number already has a SendEbun partner account. Message us on WhatsApp and we will send your partner link again.';

/**
 * Partner self-signup (behind PARTNER_SELF_SERVE).
 *
 * A new partner is active, so their link works and they can add items,
 * photos and bank details, but 'pending': nothing of theirs can be
 * approved for sale until ops approves the partner. The database enforces
 * that too (trg_vendor_offering_requires_approved_partner), so no code
 * path can put a pending partner's gift on sale.
 */
@Injectable()
export class PartnerSignupService {
  private readonly logger = new Logger(PartnerSignupService.name);

  constructor(
    private readonly repository: VendorsRepository,
    private readonly cities: CitiesService,
    private readonly email: EmailSenderService,
    private readonly audit: AuditService,
    private readonly config: ConfigService,
  ) {}

  isEnabled(): boolean {
    return this.config.get<string>('PARTNER_SELF_SERVE') === 'true';
  }

  async signup(
    dto: PartnerSignupDto,
    meta: RequestMeta,
  ): Promise<PartnerSignupAnswer> {
    if (dto.website) return { received: true, portalToken: null };

    // One account per WhatsApp number. Telling the person this account
    // exists reveals no more than "this number sells on SendEbun", which
    // the counter staff already say out loud; the link itself is never
    // re-sent here, only by a human on WhatsApp.
    if (await this.repository.findByWhatsappNumber(dto.whatsappNumber)) {
      throw new ConflictException(ALREADY_SIGNED_UP);
    }

    const citySlug = await this.cities.resolveShopCity(dto.citySlug);
    const row = await this.repository.create({
      business_name: dto.businessName,
      owner_name: dto.ownerName,
      whatsapp_number: dto.whatsappNumber,
      email: dto.email?.toLowerCase() ?? null,
      category: dto.category,
      city_slug: citySlug,
      pickup_address: dto.pickupAddress,
      pickup_hours: dto.pickupHours ?? null,
      active: true,
      verified: false,
      onboarding_status: 'pending',
      self_signed_up_at: new Date().toISOString(),
    });

    await this.audit.record({
      eventType: 'vendor.self_signed_up',
      actorId: null,
      actorType: 'vendor',
      resourceType: 'vendor',
      resourceId: row.id,
      newState: 'pending',
      metadata: {
        businessName: row.business_name,
        category: row.category,
        citySlug,
        agreedToTerms: true,
      },
      ...meta,
    });

    await this.welcome(row);
    await this.tellOps(row);
    return { received: true, portalToken: row.portal_token };
  }

  private portalUrl(row: VendorRow): string {
    const base = (this.config.get<string>('WEB_APP_BASE_URL') ?? '').replace(
      /\/+$/,
      '',
    );
    return `${base}/vendor/${row.portal_token}`;
  }

  /** Best effort: the partner already has their link on screen. */
  private async welcome(row: VendorRow): Promise<void> {
    if (!row.email) return;
    try {
      await this.email.send({
        to: row.email,
        subject: `Your SendEbun partner link for ${row.business_name}`,
        text: [
          `Hi ${row.owner_name},`,
          '',
          `Thanks for signing ${row.business_name} up to SendEbun. Here is your partner link:`,
          this.portalUrl(row),
          '',
          'Open it on the phone you use at your counter. Next:',
          '1. Add the gifts you want to sell, with prices and photos.',
          '2. Add your bank details, so we can pay you.',
          '',
          'We check every partner before their gifts go on sale. We will message you on WhatsApp once you are approved, usually within a day.',
          '',
          'Keep this link private: anyone with it can confirm collections for your shop.',
          '',
          'SendEbun',
        ].join('\n'),
      });
    } catch (err) {
      this.logger.warn(
        `Partner ${row.id}: welcome email failed: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  private async tellOps(row: VendorRow): Promise<void> {
    const to = this.config.get<string>('OPS_ALERT_EMAIL')?.trim();
    if (!to) return;
    try {
      await this.email.send({
        to,
        subject: `New partner signed up: ${row.business_name}`,
        text: [
          `${row.business_name} signed up as a partner on their own and is waiting for review.`,
          '',
          `Owner: ${row.owner_name}`,
          `WhatsApp: ${row.whatsapp_number}`,
          `Email: ${row.email ?? '—'}`,
          `Category: ${row.category}`,
          `City: ${row.city_slug ?? '—'}`,
          `Address: ${row.pickup_address ?? '—'}`,
          '',
          'Check them in /ops → Partners, then approve or decline.',
        ].join('\n'),
      });
    } catch (err) {
      this.logger.warn(
        `Ops alert for partner ${row.id} failed: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }
}
