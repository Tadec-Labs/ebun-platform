import {
  BadRequestException,
  ConflictException,
  GoneException,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { FulfillmentType } from '@ebun/types';
import { AuditService } from '../audit/audit.service';
import { FulfillmentOrchestratorService } from '../fulfillment/fulfillment-orchestrator.service';
import { GiftsService } from '../gifts/gifts.service';
import { PromosRepository } from './promos.repository';
import type { PromoRow } from './promos.repository';
import { PromosService } from './promos.service';

const TOKEN = '44444444-4444-4444-4444-444444444444';
const ORDER = '99999999-9999-9999-9999-999999999999';
const REVEAL = '88888888-8888-8888-8888-888888888888';

const promo = (over: Partial<PromoRow> = {}): PromoRow => ({
  id: 'promo-1',
  sponsor_vendor_id: 'vendor-1',
  gift_template_id: 'gift-1',
  gift_value: 200000,
  title: 'Demo Day',
  sender_display_name: 'SendEbun x Velisse',
  message_text: null,
  message_type: 'text',
  message_url: null,
  message_duration_secs: null,
  seats: 100,
  gift_days: 30,
  claim_token: TOKEN,
  closes_at: '2099-01-01T00:00:00.000Z',
  status: 'open',
  created_by: 'staff-1',
  created_at: '2026-12-05T00:00:00.000Z',
  closed_at: null,
  visits: 12,
  ...over,
});

const voucher = {
  id: 'gift-1',
  name: '₦2,000 off',
  image_url: null,
  base_price: 200000,
  delivery_type: FulfillmentType.DigitalVoucher,
};

describe('PromosService', () => {
  let sut: PromosService;
  let repository: Record<string, jest.Mock>;
  let gifts: { findById: jest.Mock };
  let fulfillment: { start: jest.Mock };
  let audit: { record: jest.Mock };

  beforeEach(async () => {
    repository = {
      create: jest.fn().mockImplementation(() => Promise.resolve(promo())),
      findByToken: jest.fn().mockResolvedValue(promo()),
      findById: jest.fn().mockResolvedValue(promo()),
      list: jest.fn().mockResolvedValue([promo()]),
      close: jest.fn().mockResolvedValue(promo({ status: 'closed' })),
      claimSeat: jest.fn().mockResolvedValue({
        outcome: 'claimed',
        order_id: ORDER,
        reveal_token: REVEAL,
      }),
      approvedSellerIds: jest.fn().mockResolvedValue(['vendor-1']),
      orderStatus: jest.fn().mockResolvedValue('reveal_opened'),
      sponsorPlace: jest
        .fn()
        .mockResolvedValue({ name: 'Velisse', cityName: 'Abuja' }),
      recordVisit: jest.fn().mockResolvedValue(undefined),
      counts: jest.fn().mockResolvedValue({ claimed: 3, redeemed: 1 }),
    };
    gifts = { findById: jest.fn().mockResolvedValue(voucher) };
    fulfillment = { start: jest.fn().mockResolvedValue(undefined) };
    audit = { record: jest.fn().mockResolvedValue(undefined) };

    const moduleRef = await Test.createTestingModule({
      providers: [
        PromosService,
        { provide: PromosRepository, useValue: repository },
        { provide: GiftsService, useValue: gifts },
        { provide: FulfillmentOrchestratorService, useValue: fulfillment },
        { provide: AuditService, useValue: audit },
        {
          provide: ConfigService,
          useValue: { get: () => 'https://app.ebun.com.ng/' },
        },
      ],
    }).compile();
    sut = moduleRef.get(PromosService);
  });

  describe('claim', () => {
    const claim = (phone: string, consent: boolean = true) =>
      sut.claim(TOKEN, { name: ' Ada ', phone, consent });

    it('claim normalises 0803 1234567 and +2348031234567 to the same number', async () => {
      await claim('0803 123 4567');
      await claim('+2348031234567');

      expect(repository.claimSeat).toHaveBeenNthCalledWith(
        1,
        TOKEN,
        'Ada',
        '+2348031234567',
      );
      expect(repository.claimSeat).toHaveBeenNthCalledWith(
        2,
        TOKEN,
        'Ada',
        '+2348031234567',
      );
    });

    it('claim starts fulfilment for a new seat and returns the reveal path', async () => {
      const result = await claim('08031234567');

      expect(fulfillment.start).toHaveBeenCalledWith(ORDER);
      expect(result).toEqual({
        outcome: 'claimed',
        revealPath: `/reveal/${REVEAL}`,
      });
    });

    it('a number that already claimed gets no link back: only the phone that claimed holds it', async () => {
      repository.claimSeat.mockResolvedValue({
        outcome: 'already_claimed',
        order_id: ORDER,
        reveal_token: REVEAL,
      });

      await expect(claim('08031234567')).rejects.toThrow(
        new ConflictException(
          'This number has already claimed its gift. Open it on the phone you claimed with.',
        ),
      );
      expect(fulfillment.start).not.toHaveBeenCalled();
    });

    it('a second claim retries a gift whose voucher was never issued', async () => {
      repository.claimSeat.mockResolvedValue({
        outcome: 'already_claimed',
        order_id: ORDER,
        reveal_token: REVEAL,
      });
      repository.orderStatus.mockResolvedValue('paid');

      await expect(claim('08031234567')).rejects.toThrow(ConflictException);
      expect(fulfillment.start).toHaveBeenCalledWith(ORDER);
    });

    it('claim accepts Nigerian mobile numbers only', async () => {
      await expect(claim('+447700900123')).rejects.toThrow(BadRequestException);
      await expect(claim('+2341234567890')).rejects.toThrow(
        BadRequestException,
      );
      expect(repository.claimSeat).not.toHaveBeenCalled();
    });

    it('claim maps sold_out to a 409 with the kind message', async () => {
      repository.claimSeat.mockResolvedValue({
        outcome: 'sold_out',
        order_id: null,
        reveal_token: null,
      });

      await expect(claim('08031234567')).rejects.toThrow(
        new ConflictException(
          'All the gifts have been claimed. Thank you for stopping by!',
        ),
      );
    });

    it('claim maps closed to 410 and not_found to 404', async () => {
      repository.claimSeat.mockResolvedValueOnce({
        outcome: 'closed',
        order_id: null,
        reveal_token: null,
      });
      await expect(claim('08031234567')).rejects.toThrow(GoneException);

      repository.claimSeat.mockResolvedValueOnce({
        outcome: 'not_found',
        order_id: null,
        reveal_token: null,
      });
      await expect(claim('08031234567')).rejects.toThrow(NotFoundException);
    });

    it('claim refuses consent false', async () => {
      await expect(claim('08031234567', false)).rejects.toThrow(
        BadRequestException,
      );
      expect(repository.claimSeat).not.toHaveBeenCalled();
    });

    it('claim refuses a number that cannot be a phone', async () => {
      await expect(claim('12345')).rejects.toThrow(BadRequestException);
      expect(repository.claimSeat).not.toHaveBeenCalled();
    });

    it('still returns the reveal path when fulfilment fails, and audits it', async () => {
      fulfillment.start.mockRejectedValue(new Error('db down'));

      const result = await claim('08031234567');

      expect(result.revealPath).toBe(`/reveal/${REVEAL}`);
      expect(audit.record).toHaveBeenCalledWith(
        expect.objectContaining({
          eventType: 'promo.fulfilment_failed',
          resourceId: 'promo-1',
          metadata: { orderId: ORDER },
        }),
      );
    });
  });

  describe('create', () => {
    const dto = {
      sponsorVendorId: 'vendor-1',
      giftTemplateId: 'gift-1',
      title: 'Demo Day',
      senderDisplayName: 'SendEbun x Velisse',
      seats: 100,
      closesAt: '2099-01-01T00:00:00.000Z',
    };

    it('create snapshots the gift value and audits', async () => {
      await sut.create(dto, 'staff-1');

      expect(repository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          sponsor_vendor_id: 'vendor-1',
          gift_template_id: 'gift-1',
          gift_value: 200000,
          seats: 100,
          created_by: 'staff-1',
        }),
      );
      expect(audit.record).toHaveBeenCalledWith(
        expect.objectContaining({ eventType: 'promo.created' }),
      );
    });

    it('create refuses a gift the sponsor does not offer', async () => {
      repository.approvedSellerIds.mockResolvedValue(['vendor-2']);

      await expect(sut.create(dto, 'staff-1')).rejects.toThrow(
        BadRequestException,
      );
      expect(repository.create).not.toHaveBeenCalled();
    });

    it('create refuses a gift other partners also sell: only the sponsor may hand it over', async () => {
      repository.approvedSellerIds.mockResolvedValue(['vendor-1', 'vendor-2']);

      await expect(sut.create(dto, 'staff-1')).rejects.toThrow(
        BadRequestException,
      );
      expect(repository.create).not.toHaveBeenCalled();
    });

    it('create refuses a physical gift', async () => {
      gifts.findById.mockResolvedValue({
        ...voucher,
        delivery_type: FulfillmentType.Physical,
      });

      await expect(sut.create(dto, 'staff-1')).rejects.toThrow(
        BadRequestException,
      );
      expect(repository.create).not.toHaveBeenCalled();
    });

    it('create refuses a closing time in the past', async () => {
      await expect(
        sut.create({ ...dto, closesAt: '2020-01-01T00:00:00.000Z' }, 'staff-1'),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('views', () => {
    it('the public view never shows the sponsor id or claimants, and counts seats left', async () => {
      const view = await sut.publicView(TOKEN);

      expect(view).toEqual({
        title: 'Demo Day',
        sponsorName: 'Velisse',
        giftName: '₦2,000 off',
        imageUrl: null,
        giftValue: 200000,
        seatsLeft: 97,
        open: true,
        useAt: 'At Velisse, Abuja',
      });
    });

    it('the public view says an online gift is used online, at the shop', async () => {
      gifts.findById.mockResolvedValue({
        ...voucher,
        booking_style: 'online',
        redeem_url: 'https://www.velisse.ng/shop',
      });

      const view = await sut.publicView(TOKEN);

      expect(view.useAt).toBe('Online at velisse.ng');
    });

    it('counts each visit to the claim page, and a failed count never blocks it', async () => {
      repository.recordVisit.mockRejectedValue(new Error('db busy'));

      const view = await sut.publicView(TOKEN);

      expect(repository.recordVisit).toHaveBeenCalledWith(TOKEN);
      expect(view.title).toBe('Demo Day');
    });

    it('the public view 404s for an unknown token', async () => {
      repository.findByToken.mockResolvedValue(null);

      await expect(sut.publicView(TOKEN)).rejects.toThrow(NotFoundException);
    });

    it('the ops view carries the claim link and live counts', async () => {
      const view = await sut.get('promo-1');

      expect(view.claimUrl).toBe(`https://app.ebun.com.ng/claim/${TOKEN}`);
      expect([view.visits, view.claimed, view.redeemed]).toEqual([12, 3, 1]);
    });

    it('close audits once and returns the closed promo', async () => {
      const view = await sut.close('promo-1', 'staff-1');

      expect(view.status).toBe('closed');
      expect(audit.record).toHaveBeenCalledWith(
        expect.objectContaining({ eventType: 'promo.closed' }),
      );
    });
  });
});
