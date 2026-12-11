import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import { CitiesService } from '../cities/cities.service';
import type { StaffContext } from '../auth/staff.guard';
import { GiftsService } from '../gifts/gifts.service';
import {
  CreateVendorDto,
  OnboardingDecisionDto,
  UpdateVendorDto,
  UpsertOfferingDto,
} from './dto/vendor.dto';
import {
  PriceChangeRefusedError,
  VendorRow,
  VendorsRepository,
} from './vendors.repository';
import { VendorsService } from './vendors.service';
import { AutoPayoutsService } from '../payouts/auto-payouts.service';

const STAFF: StaffContext = {
  userId: 'staff-1',
  authId: 'auth-1',
  role: 'ebun_ops',
  email: 'ops@ebun.example',
  name: 'Ops',
};
const META = { ipAddress: '1.2.3.4', userAgent: 'jest' };

function makeVendor(overrides: Partial<VendorRow> = {}): VendorRow {
  return {
    id: 'vendor-1',
    portal_token: '11111111-1111-4111-8111-111111111111',
    portal_token_rotated_at: null,
    business_name: 'Mama Cass Kitchen',
    owner_name: 'Cassandra Okoye',
    whatsapp_number: '+2348012345678',
    email: 'cass@example.com',
    category: 'dine',
    subcategories: null,
    service_areas: ['Lekki'],
    delivery_zones: null,
    commission_rate: 0.7,
    bank_name: 'GTBank',
    account_number: '0123456789',
    account_name: 'Mama Cass Ltd',
    active: true,
    verified: false,
    rating: null,
    total_orders: 0,
    response_timeout_minutes: 120,
    backup_vendor_id: null,
    notes: null,
    pickup_address: null,
    pickup_hours: null,
    onboarding_status: 'approved',
    self_signed_up_at: null,
    onboarding_decided_at: null,
    onboarding_note: null,
    created_at: '2026-10-05T00:00:00.000Z',
    updated_at: '2026-10-05T00:00:00.000Z',
    ...overrides,
  };
}

const withFields = <T extends object>(cls: new () => T, fields: Partial<T>) =>
  Object.assign(new cls(), fields);

describe('VendorsService', () => {
  let sut: VendorsService;
  let repository: Record<keyof VendorsRepository, jest.Mock>;
  let gifts: { findById: jest.Mock; putOnSale: jest.Mock };
  let audit: { record: jest.Mock };
  let cities: { resolveShopCity: jest.Mock };

  beforeEach(() => {
    repository = {
      list: jest.fn(),
      countOfferingsByVendor: jest.fn(),
      countAwaitingApprovalByVendor: jest.fn().mockResolvedValue({}),
      findByPortalToken: jest.fn(),
      findByWhatsappNumber: jest.fn(),
      findOffering: jest.fn(),
      rotatePortalToken: jest.fn(),
      findById: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      listOfferings: jest.fn(),
      upsertOffering: jest.fn(),
      deleteOffering: jest.fn(),
      listCollectionPoints: jest.fn(),
      listPortalOfferings: jest.fn(),
      setOfferingAvailability: jest.fn(),
      countAwaitingApproval: jest.fn(),
      countPriceRequestsByVendor: jest.fn().mockResolvedValue({}),
      giftsSoldByOthers: jest.fn().mockResolvedValue(new Set()),
      setProposedPrice: jest.fn(),
      approvePriceChange: jest.fn(),
      approveOffering: jest.fn(),
      ordersStillRelyingOn: jest.fn().mockResolvedValue(0),
    };
    gifts = { findById: jest.fn(), putOnSale: jest.fn() };
    audit = { record: jest.fn().mockResolvedValue(undefined) };
    cities = {
      resolveShopCity: jest.fn((slug?: string) =>
        Promise.resolve(slug ?? 'akure'),
      ),
    };
    sut = new VendorsService(
      repository as unknown as VendorsRepository,
      gifts as unknown as GiftsService,
      audit as unknown as AuditService,
      { enabled: () => true } as unknown as AutoPayoutsService,
      cities as unknown as CitiesService,
    );
  });

  describe('list', () => {
    it('merges offering counts, defaulting to zero', async () => {
      repository.list.mockResolvedValue([
        {
          id: 'a',
          business_name: 'A',
          service_areas: null,
          delivery_zones: null,
        },
        {
          id: 'b',
          business_name: 'B',
          service_areas: ['Yaba'],
          delivery_zones: null,
        },
      ]);
      repository.countOfferingsByVendor.mockResolvedValue({ b: 3 });

      const result = await sut.list();

      expect(result.map((v) => [v.id, v.offeringsCount])).toEqual([
        ['a', 0],
        ['b', 3],
      ]);
      expect(result[0].serviceAreas).toEqual([]);
    });
  });

  describe('create', () => {
    it('maps to snake_case columns, skipping fields not provided, and audits', async () => {
      repository.create.mockResolvedValue(makeVendor());

      const dto = withFields(CreateVendorDto, {
        businessName: 'Mama Cass Kitchen',
        ownerName: 'Cassandra Okoye',
        whatsappNumber: '+2348012345678',
        category: 'dine',
        serviceAreas: ['Lekki'],
      });
      const result = await sut.create(dto, STAFF, META);

      expect(repository.create).toHaveBeenCalledWith({
        city_slug: 'akure',
        business_name: 'Mama Cass Kitchen',
        owner_name: 'Cassandra Okoye',
        whatsapp_number: '+2348012345678',
        category: 'dine',
        service_areas: ['Lekki'],
      });
      expect(result.businessName).toBe('Mama Cass Kitchen');
      expect(audit.record).toHaveBeenCalledWith(
        expect.objectContaining({
          eventType: 'vendor.created',
          actorId: 'staff-1',
          actorType: 'admin',
          resourceType: 'vendor',
          resourceId: 'vendor-1',
          ipAddress: '1.2.3.4',
        }),
      );
    });

    it('rejects a backup vendor that does not exist, writing nothing', async () => {
      repository.findById.mockResolvedValue(null);
      const dto = withFields(CreateVendorDto, {
        businessName: 'X',
        ownerName: 'Y',
        whatsappNumber: '+2348012345678',
        category: 'dine',
        backupVendorId: 'ghost',
      });

      await expect(sut.create(dto, STAFF, META)).rejects.toThrow(
        BadRequestException,
      );
      expect(repository.create).not.toHaveBeenCalled();
      expect(audit.record).not.toHaveBeenCalled();
    });
  });

  describe('update', () => {
    it('404s for an unknown vendor', async () => {
      repository.findById.mockResolvedValue(null);
      await expect(
        sut.update(
          'vendor-1',
          withFields(UpdateVendorDto, { notes: 'x' }),
          STAFF,
          META,
        ),
      ).rejects.toThrow(NotFoundException);
    });

    it('rejects a vendor being its own backup', async () => {
      repository.findById.mockResolvedValue(makeVendor());
      await expect(
        sut.update(
          'vendor-1',
          withFields(UpdateVendorDto, { backupVendorId: 'vendor-1' }),
          STAFF,
          META,
        ),
      ).rejects.toThrow(/own backup/);
    });

    it('drops the Paystack recipient when bank details change, so the old account is never paid', async () => {
      repository.findById.mockResolvedValue(
        makeVendor({ bank_code: '058', paystack_recipient_code: 'RCP_old' }),
      );
      repository.update.mockResolvedValue(
        makeVendor({ bank_code: '044', paystack_recipient_code: null }),
      );

      const view = await sut.update(
        'vendor-1',
        withFields(UpdateVendorDto, {
          bankCode: '044',
          bankName: 'Access Bank',
        }),
        STAFF,
        META,
      );

      expect(repository.update).toHaveBeenCalledWith(
        'vendor-1',
        expect.objectContaining({
          bank_code: '044',
          bank_name: 'Access Bank',
          paystack_recipient_code: null,
        }),
      );
      expect(view.autoPayouts).toEqual({ on: true, reason: null });
    });

    it('keeps the Paystack recipient when nothing about the bank changed', async () => {
      repository.findById.mockResolvedValue(makeVendor());
      repository.update.mockResolvedValue(makeVendor({ notes: 'x' }));

      await sut.update(
        'vendor-1',
        withFields(UpdateVendorDto, { notes: 'x' }),
        STAFF,
        META,
      );

      expect(
        (repository.update.mock.calls as unknown[][])[0][1],
      ).not.toHaveProperty('paystack_recipient_code');
    });

    it('rejects an empty body', async () => {
      repository.findById.mockResolvedValue(makeVendor());
      await expect(
        sut.update('vendor-1', new UpdateVendorDto(), STAFF, META),
      ).rejects.toThrow(/No changes/);
    });

    it('does nothing — no write, no audit — when the submitted values already match', async () => {
      repository.findById.mockResolvedValue(makeVendor());

      const result = await sut.update(
        'vendor-1',
        withFields(UpdateVendorDto, {
          businessName: 'Mama Cass Kitchen',
          serviceAreas: ['Lekki'],
        }),
        STAFF,
        META,
      );

      expect(repository.update).not.toHaveBeenCalled();
      expect(audit.record).not.toHaveBeenCalled();
      expect(result.id).toBe('vendor-1');
    });

    it('writes only the columns that actually changed', async () => {
      repository.findById.mockResolvedValue(makeVendor());
      repository.update.mockResolvedValue(
        makeVendor({ active: false, notes: 'paused' }),
      );

      await sut.update(
        'vendor-1',
        withFields(UpdateVendorDto, {
          businessName: 'Mama Cass Kitchen',
          active: false,
          notes: 'paused',
        }),
        STAFF,
        META,
      );

      expect(repository.update).toHaveBeenCalledWith('vendor-1', {
        active: false,
        notes: 'paused',
      });
    });

    it('treats null as an explicit clear', async () => {
      repository.findById.mockResolvedValue(makeVendor());
      repository.update.mockResolvedValue(makeVendor({ email: null }));

      await sut.update(
        'vendor-1',
        withFields(UpdateVendorDto, { email: null }),
        STAFF,
        META,
      );

      expect(repository.update).toHaveBeenCalledWith('vendor-1', {
        email: null,
      });
    });

    it('audits changed field NAMES and the active/verified flips — never bank details', async () => {
      repository.findById.mockResolvedValue(makeVendor());
      repository.update.mockResolvedValue(
        makeVendor({ verified: true, account_number: '9999999999' }),
      );

      await sut.update(
        'vendor-1',
        withFields(UpdateVendorDto, {
          verified: true,
          accountNumber: '9999999999',
        }),
        STAFF,
        META,
      );

      const calls = audit.record.mock.calls as unknown[][];
      const event = calls[0][0] as {
        eventType: string;
        metadata: Record<string, unknown>;
      };
      expect(event.eventType).toBe('vendor.updated');
      expect([...(event.metadata.changedFields as string[])].sort()).toEqual([
        'account_number',
        'verified',
      ]);
      expect(event.metadata.verified).toEqual({ from: false, to: true });
      // The whole point: neither the old nor the new account number is in the log.
      const serialised = JSON.stringify(event);
      expect(serialised).not.toContain('9999999999');
      expect(serialised).not.toContain('0123456789');
    });
  });

  describe('offerings', () => {
    const GIFT = { id: 'gift-1', name: 'A Pizza, On Him', base_price: 800000 };

    it('computes Ebun margin from sender price and vendor price', async () => {
      repository.findById.mockResolvedValue(makeVendor());
      repository.listOfferings.mockResolvedValue([
        {
          vendor_id: 'vendor-1',
          gift_template_id: 'gift-1',
          vendor_price: 560000,
          available_zones: null,
          available: true,
          approved: false,
          gift_templates: { name: 'A Pizza, On Him', base_price: 800000 },
        },
      ]);

      const [offering] = await sut.listOfferings('vendor-1');

      expect(offering.ebunMargin).toBe(240000);
      expect(offering.ebunMarginPct).toBe(30);
    });

    it('rejects a vendor price at or above the sender price, writing nothing', async () => {
      repository.findById.mockResolvedValue(makeVendor());
      gifts.findById.mockResolvedValue(GIFT);

      for (const vendorPrice of [800000, 900000]) {
        await expect(
          sut.upsertOffering(
            'vendor-1',
            'gift-1',
            withFields(UpsertOfferingDto, { vendorPrice }),
            STAFF,
            META,
          ),
        ).rejects.toThrow(/lower than the sender price/);
      }
      expect(repository.upsertOffering).not.toHaveBeenCalled();
      expect(audit.record).not.toHaveBeenCalled();
    });

    it('propagates a 404 for an unknown gift template', async () => {
      repository.findById.mockResolvedValue(makeVendor());
      gifts.findById.mockRejectedValue(
        new NotFoundException('Gift template x not found'),
      );

      await expect(
        sut.upsertOffering(
          'vendor-1',
          'x',
          withFields(UpsertOfferingDto, { vendorPrice: 100 }),
          STAFF,
          META,
        ),
      ).rejects.toThrow(NotFoundException);
    });

    it('upserts with safe defaults (available, NOT approved) and audits', async () => {
      repository.findById.mockResolvedValue(makeVendor());
      gifts.findById.mockResolvedValue(GIFT);
      repository.upsertOffering.mockResolvedValue({
        vendor_id: 'vendor-1',
        gift_template_id: 'gift-1',
        vendor_price: 560000,
        available_zones: null,
        available: true,
        approved: false,
        gift_templates: { name: GIFT.name, base_price: GIFT.base_price },
      });

      const result = await sut.upsertOffering(
        'vendor-1',
        'gift-1',
        withFields(UpsertOfferingDto, { vendorPrice: 560000 }),
        STAFF,
        META,
      );

      expect(repository.upsertOffering).toHaveBeenCalledWith({
        vendor_id: 'vendor-1',
        gift_template_id: 'gift-1',
        vendor_price: 560000,
        available_zones: null,
        available: true,
        approved: false, // an offering is never approved by omission
      });
      expect(result.approved).toBe(false);
      expect(audit.record).toHaveBeenCalledWith(
        expect.objectContaining({
          eventType: 'vendor_offering.upserted',
          resourceId: 'vendor-1',
        }),
      );
    });

    it('404s removing an offering that does not exist, and audits a real removal', async () => {
      repository.findById.mockResolvedValue(makeVendor());

      repository.deleteOffering.mockResolvedValueOnce(false);
      await expect(
        sut.removeOffering('vendor-1', 'gift-1', STAFF, META),
      ).rejects.toThrow(NotFoundException);
      expect(audit.record).not.toHaveBeenCalled();

      repository.deleteOffering.mockResolvedValueOnce(true);
      await sut.removeOffering('vendor-1', 'gift-1', STAFF, META);
      expect(audit.record).toHaveBeenCalledWith(
        expect.objectContaining({ eventType: 'vendor_offering.removed' }),
      );
    });

    it('refuses to remove an offering that paid gifts still need', async () => {
      repository.findById.mockResolvedValue(makeVendor());
      repository.ordersStillRelyingOn.mockResolvedValue(1);

      await expect(
        sut.removeOffering('vendor-1', 'gift-1', STAFF, META),
      ).rejects.toThrow(ConflictException);
      expect(repository.deleteOffering).not.toHaveBeenCalled();
      expect(audit.record).not.toHaveBeenCalled();
    });
  });

  describe('vendor requests', () => {
    const offering = (over: Record<string, unknown> = {}) => ({
      vendor_id: 'vendor-1',
      gift_template_id: 'gift-1',
      vendor_price: 720000,
      available_zones: null,
      available: true,
      approved: false,
      proposed_price: null,
      price_proposed_at: null,
      gift_templates: {
        name: 'Meat Pie Box',
        base_price: 800000,
        available: false,
        image_url: 'https://pub-abc.r2.dev/gifts/pie.webp',
      },
      ...over,
    });

    beforeEach(() => {
      repository.findById.mockResolvedValue(
        makeVendor({ commission_rate: 0.9 }),
      );
    });

    it('approves an item and puts its gift on sale in one step, auditing both', async () => {
      repository.findOffering.mockResolvedValueOnce(offering());
      gifts.findById.mockResolvedValue({
        id: 'gift-1',
        name: 'Meat Pie Box',
        base_price: 800000,
        available: false,
      });
      repository.approveOffering.mockResolvedValue(
        offering({ approved: true }),
      );
      gifts.putOnSale.mockResolvedValue({ id: 'gift-1', available: false });
      repository.findOffering.mockResolvedValueOnce(
        offering({
          approved: true,
          gift_templates: { ...offering().gift_templates, available: true },
        }),
      );

      const view = await sut.approveOffering(
        'vendor-1',
        'gift-1',
        true,
        STAFF,
        META,
      );

      expect(repository.approveOffering).toHaveBeenCalledWith(
        'vendor-1',
        'gift-1',
      );
      expect(gifts.putOnSale).toHaveBeenCalledWith('gift-1');
      expect(view).toMatchObject({ approved: true, giftOnSale: true });
      expect(
        (audit.record.mock.calls as [{ eventType: string }][]).map(
          ([e]) => e.eventType,
        ),
      ).toEqual(['vendor_offering.approved', 'GIFT_TEMPLATE_UPDATED']);
    });

    it('approves without touching the catalogue when not asked to put it on sale', async () => {
      repository.findOffering.mockResolvedValue(offering());
      gifts.findById.mockResolvedValue({
        id: 'gift-1',
        name: 'Meat Pie Box',
        base_price: 800000,
        available: false,
      });
      repository.approveOffering.mockResolvedValue(
        offering({ approved: true }),
      );

      await sut.approveOffering('vendor-1', 'gift-1', false, STAFF, META);

      expect(gifts.putOnSale).not.toHaveBeenCalled();
    });

    it("won't approve a partner who'd be paid at or above the gift's price", async () => {
      repository.findOffering.mockResolvedValue(
        offering({ vendor_price: 800000 }),
      );
      gifts.findById.mockResolvedValue({
        id: 'gift-1',
        name: 'Meat Pie Box',
        base_price: 800000,
        available: false,
      });

      await expect(
        sut.approveOffering('vendor-1', 'gift-1', true, STAFF, META),
      ).rejects.toThrow(BadRequestException);
      expect(repository.approveOffering).not.toHaveBeenCalled();
      expect(gifts.putOnSale).not.toHaveBeenCalled();
    });

    it('shows a pending price with what the partner would receive at it', async () => {
      repository.listOfferings.mockResolvedValue([
        offering({
          approved: true,
          proposed_price: 1000000,
          price_proposed_at: '2026-10-15T08:00:00.000Z',
        }),
      ]);

      const [view] = await sut.listOfferings('vendor-1');

      expect(view).toMatchObject({
        senderPrice: 800000,
        proposedPrice: 1000000,
        proposedVendorPrice: 900000,
        giftHasPhoto: true,
      });
    });

    it("approves a new price at the partner's share, for the exact price ops saw, and audits from/to", async () => {
      repository.approvePriceChange.mockResolvedValue({
        old_base_price: 800000,
        new_base_price: 1000000,
        old_vendor_price: 720000,
        new_vendor_price: 900000,
      });
      repository.findOffering.mockResolvedValue(
        offering({ approved: true, vendor_price: 900000 }),
      );

      await sut.approvePriceChange('vendor-1', 'gift-1', 1000000, STAFF, META);

      expect(repository.approvePriceChange).toHaveBeenCalledWith({
        vendorId: 'vendor-1',
        giftTemplateId: 'gift-1',
        expectedPrice: 1000000,
        vendorPrice: 900000,
      });
      expect(audit.record).toHaveBeenCalledWith(
        expect.objectContaining({
          eventType: 'vendor_offering.price_change_approved',
          actorId: 'staff-1',
          metadata: expect.objectContaining({
            basePriceFrom: 800000,
            basePriceTo: 1000000,
            vendorPriceFrom: 720000,
            vendorPriceTo: 900000,
          }) as unknown,
        }),
      );
    });

    it('turns a request that changed since ops looked into a conflict, auditing nothing', async () => {
      repository.approvePriceChange.mockRejectedValue(
        new PriceChangeRefusedError('stale'),
      );

      await expect(
        sut.approvePriceChange('vendor-1', 'gift-1', 1000000, STAFF, META),
      ).rejects.toThrow(ConflictException);
      expect(audit.record).not.toHaveBeenCalled();
    });

    it('declines a price request, keeping the current price', async () => {
      repository.findOffering.mockResolvedValue(
        offering({
          approved: true,
          proposed_price: 1000000,
          price_proposed_at: 'x',
        }),
      );

      const view = await sut.declinePriceChange(
        'vendor-1',
        'gift-1',
        STAFF,
        META,
      );

      expect(repository.setProposedPrice).toHaveBeenCalledWith(
        'vendor-1',
        'gift-1',
        null,
      );
      expect(view).toMatchObject({ senderPrice: 800000, proposedPrice: null });
      expect(audit.record).toHaveBeenCalledWith(
        expect.objectContaining({
          eventType: 'vendor_offering.price_change_declined',
          metadata: expect.objectContaining({
            declinedPrice: 1000000,
          }) as unknown,
        }),
      );
    });

    it('404s declining when there is no request', async () => {
      repository.findOffering.mockResolvedValue(offering({ approved: true }));

      await expect(
        sut.declinePriceChange('vendor-1', 'gift-1', STAFF, META),
      ).rejects.toThrow(NotFoundException);
      expect(repository.setProposedPrice).not.toHaveBeenCalled();
    });
  });

  describe('collectionPointsForGift', () => {
    const vendor = (overrides: Record<string, unknown> = {}) => ({
      vendors: {
        id: 'vendor-burger',
        business_name: 'Burger Hub',
        whatsapp_number: '+2348011111111',
        pickup_address: '12 Admiralty Way, Lekki',
        pickup_hours: 'Daily, 10am–10pm',
        active: true,
        ...overrides,
      },
    });

    it('lists active vendors with an address, sorted by name', async () => {
      repository.listCollectionPoints.mockResolvedValue([
        vendor({ id: 'vendor-zest', business_name: 'Zest Grill' }),
        vendor(),
      ]);

      const result = await sut.collectionPointsForGift('template-1');

      expect(repository.listCollectionPoints).toHaveBeenCalledWith(
        'template-1',
      );
      expect(result).toEqual([
        {
          vendorId: 'vendor-burger',
          name: 'Burger Hub',
          address: '12 Admiralty Way, Lekki',
          hours: 'Daily, 10am–10pm',
          whatsapp: '+2348011111111',
        },
        {
          vendorId: 'vendor-zest',
          name: 'Zest Grill',
          address: '12 Admiralty Way, Lekki',
          hours: 'Daily, 10am–10pm',
          whatsapp: '+2348011111111',
        },
      ]);
    });

    it('leaves out inactive vendors — their counter no longer accepts codes', async () => {
      repository.listCollectionPoints.mockResolvedValue([
        vendor({ active: false }),
      ]);

      expect(await sut.collectionPointsForGift('template-1')).toEqual([]);
    });

    it('leaves out vendors with no pickup address, rather than listing a name with nowhere to go', async () => {
      repository.listCollectionPoints.mockResolvedValue([
        vendor({ pickup_address: null }),
        vendor({ pickup_address: '   ' }),
        { vendors: null },
      ]);

      expect(await sut.collectionPointsForGift('template-1')).toEqual([]);
    });

    it('treats blank hours as unknown', async () => {
      repository.listCollectionPoints.mockResolvedValue([
        vendor({ pickup_hours: ' ' }),
      ]);

      const [point] = await sut.collectionPointsForGift('template-1');
      expect(point.hours).toBeNull();
    });
  });

  describe('decideOnboarding (partners who signed up on their own)', () => {
    const pending = (overrides: Partial<VendorRow> = {}) =>
      makeVendor({
        onboarding_status: 'pending',
        self_signed_up_at: '2026-12-11T08:00:00.000Z',
        pickup_address: '12 Oba Adesida Rd, Akure',
        bank_code: '058',
        ...overrides,
      });
    const approve = withFields(OnboardingDecisionDto, { decision: 'approve' });
    const decline = withFields(OnboardingDecisionDto, {
      decision: 'decline',
      note: 'Could not find the shop',
    });

    it('approves a ready partner: verified, active, audited', async () => {
      repository.findById.mockResolvedValue(pending());
      repository.update.mockImplementation(
        (_id: string, values: Record<string, unknown>) =>
          Promise.resolve(pending(values as Partial<VendorRow>)),
      );

      const view = await sut.decideOnboarding('vendor-1', approve, STAFF, META);

      expect(repository.update).toHaveBeenCalledWith(
        'vendor-1',
        expect.objectContaining({
          onboarding_status: 'approved',
          verified: true,
          active: true,
          onboarding_note: null,
        }),
      );
      expect(view.onboardingStatus).toBe('approved');
      expect(audit.record).toHaveBeenCalledWith(
        expect.objectContaining({
          eventType: 'vendor.onboarding_approved',
          previousState: 'pending',
          newState: 'approved',
        }),
      );
    });

    it('refuses to approve a partner with no bank details or address', async () => {
      repository.findById.mockResolvedValue(
        pending({
          account_number: null,
          bank_code: null,
          pickup_address: null,
        }),
      );

      await expect(
        sut.decideOnboarding('vendor-1', approve, STAFF, META),
      ).rejects.toThrow(/pickup address and bank details/);
      expect(repository.update).not.toHaveBeenCalled();
    });

    it('declines a partner and switches them off, keeping the note', async () => {
      repository.findById.mockResolvedValue(pending());
      repository.update.mockImplementation(
        (_id: string, values: Record<string, unknown>) =>
          Promise.resolve(pending(values as Partial<VendorRow>)),
      );

      await sut.decideOnboarding('vendor-1', decline, STAFF, META);

      expect(repository.update).toHaveBeenCalledWith(
        'vendor-1',
        expect.objectContaining({
          onboarding_status: 'declined',
          active: false,
          verified: false,
          onboarding_note: 'Could not find the shop',
        }),
      );
    });

    it('will not "decline" a partner that ops set up', async () => {
      repository.findById.mockResolvedValue(makeVendor());
      await expect(
        sut.decideOnboarding('vendor-1', decline, STAFF, META),
      ).rejects.toThrow(BadRequestException);
    });

    it('refuses to approve the same partner twice', async () => {
      repository.findById.mockResolvedValue(
        pending({ onboarding_status: 'approved' }),
      );
      await expect(
        sut.decideOnboarding('vendor-1', approve, STAFF, META),
      ).rejects.toThrow(ConflictException);
    });

    it('will not approve an item from a partner still waiting for review', async () => {
      repository.findById.mockResolvedValue(pending());
      await expect(
        sut.approveOffering('vendor-1', 'gift-1', true, STAFF, META),
      ).rejects.toThrow(/Approve the partner first/);
      expect(repository.approveOffering).not.toHaveBeenCalled();
    });

    it('will not set an approved item on a pending partner from ops either', async () => {
      repository.findById.mockResolvedValue(pending());
      await expect(
        sut.upsertOffering(
          'vendor-1',
          'gift-1',
          withFields(UpsertOfferingDto, {
            vendorPrice: 100_000,
            approved: true,
          }),
          STAFF,
          META,
        ),
      ).rejects.toThrow(/Approve the partner first/);
      expect(repository.upsertOffering).not.toHaveBeenCalled();
    });
  });
});
