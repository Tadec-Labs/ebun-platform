import { plainToInstance } from 'class-transformer';
import { BadRequestException, ConflictException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { EmailSenderService } from '../alerts/email-sender.service';
import type { AuditService } from '../audit/audit.service';
import type { CitiesService } from '../cities/cities.service';
import { PartnerSignupDto } from './dto/vendor.dto';
import { PartnerSignupService } from './partner-signup.service';
import type { VendorPortalService } from './vendor-portal.service';
import type { VendorRow, VendorsRepository } from './vendors.repository';

const META = { ipAddress: '1.2.3.4', userAgent: 'jest' };
const TOKEN = '22222222-2222-4222-8222-222222222222';

function dto(overrides: Partial<PartnerSignupDto> = {}): PartnerSignupDto {
  return Object.assign(new PartnerSignupDto(), {
    businessName: 'TM Spa',
    ownerName: 'Moyin Adesipe',
    whatsappNumber: '+2348012345678',
    email: 'Moyin@Example.com',
    category: 'pamper',
    citySlug: 'akure',
    pickupAddress: 'Jesuferanmi Street, Alagbaka, Akure',
    agreeToTerms: true,
    ...overrides,
  });
}

describe('PartnerSignupService', () => {
  let repository: { findByWhatsappNumber: jest.Mock; create: jest.Mock };
  let email: { send: jest.Mock };
  let audit: { record: jest.Mock };
  let config: Record<string, string>;
  let portal: { requestItem: jest.Mock };
  let sut: PartnerSignupService;

  beforeEach(() => {
    repository = {
      findByWhatsappNumber: jest.fn().mockResolvedValue(null),
      create: jest.fn((values: Record<string, unknown>) =>
        Promise.resolve({
          id: 'vendor-9',
          portal_token: TOKEN,
          ...values,
        } as unknown as VendorRow),
      ),
    };
    email = { send: jest.fn().mockResolvedValue('msg-1') };
    audit = { record: jest.fn().mockResolvedValue(undefined) };
    config = {
      PARTNER_SELF_SERVE: 'true',
      WEB_APP_BASE_URL: 'https://app.ebun.com.ng/',
      OPS_ALERT_EMAIL: 'ops@ebun.example',
    };
    portal = { requestItem: jest.fn().mockResolvedValue({}) };
    sut = new PartnerSignupService(
      repository as unknown as VendorsRepository,
      {
        resolveShopCity: jest.fn((slug: string) => Promise.resolve(slug)),
      } as unknown as CitiesService,
      email as unknown as EmailSenderService,
      audit as unknown as AuditService,
      { get: (key: string) => config[key] } as unknown as ConfigService,
      portal as unknown as VendorPortalService,
    );
  });

  it('is off unless PARTNER_SELF_SERVE is "true"', () => {
    expect(sut.isEnabled()).toBe(true);
    config.PARTNER_SELF_SERVE = '';
    expect(sut.isEnabled()).toBe(false);
  });

  it('creates an active but pending, unverified partner and returns their link', async () => {
    const answer = await sut.signup(dto(), META);

    expect(repository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        business_name: 'TM Spa',
        whatsapp_number: '+2348012345678',
        email: 'moyin@example.com',
        city_slug: 'akure',
        active: true,
        verified: false,
        onboarding_status: 'pending',
        self_signed_up_at: expect.any(String) as unknown,
      }),
    );
    expect(answer).toEqual({
      received: true,
      portalToken: TOKEN,
      giftAdded: false,
    });
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: 'vendor.self_signed_up',
        resourceId: 'vendor-9',
        newState: 'pending',
      }),
    );
  });

  it('never lets a partner set their own commission, bank or approval', async () => {
    await sut.signup(dto(), META);
    const [[values]] = repository.create.mock.calls as [
      [Record<string, unknown>],
    ];
    for (const key of [
      'commission_rate',
      'account_number',
      'bank_code',
      'verified',
    ]) {
      if (key === 'verified') expect(values[key]).toBe(false);
      else expect(values).not.toHaveProperty(key);
    }
  });

  it('emails the partner their link and tells ops', async () => {
    await sut.signup(dto(), META);

    expect(email.send).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'moyin@example.com',
        text: expect.stringContaining(
          `https://app.ebun.com.ng/vendor/${TOKEN}`,
        ) as unknown,
      }),
    );
    expect(email.send).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'ops@ebun.example',
        subject: 'New partner signed up: TM Spa',
      }),
    );
  });

  it('still signs the partner up when email is down', async () => {
    email.send.mockRejectedValue(new Error('resend down'));
    await expect(sut.signup(dto(), META)).resolves.toEqual({
      received: true,
      portalToken: TOKEN,
      giftAdded: false,
    });
  });

  it('refuses a WhatsApp number that already has a partner account', async () => {
    repository.findByWhatsappNumber.mockResolvedValue({
      id: 'vendor-1',
      onboarding_status: 'approved',
    });
    await expect(sut.signup(dto(), META)).rejects.toThrow(ConflictException);
    expect(repository.create).not.toHaveBeenCalled();
  });

  it('answers the honeypot without creating anything', async () => {
    const answer = await sut.signup(
      dto({ website: 'https://spam.example' }),
      META,
    );
    expect(answer).toEqual({
      received: true,
      portalToken: null,
      giftAdded: false,
    });
    expect(repository.create).not.toHaveBeenCalled();
    expect(email.send).not.toHaveBeenCalled();
  });

  describe('first gift', () => {
    const withGift = () =>
      dto({
        giftName: 'Spa afternoon',
        giftPrice: 2_500_000,
        pickupAddress: undefined,
        citySlug: undefined,
      });

    it('saves it as an item waiting for ops, with the photo', async () => {
      const photo = { size: 10 } as never;
      const answer = await sut.signup(withGift(), META, photo);

      expect(portal.requestItem).toHaveBeenCalledWith(
        {
          vendorId: 'vendor-9',
          businessName: 'TM Spa',
          onboardingStatus: 'pending',
        },
        { name: 'Spa afternoon', inStorePrice: 2_500_000 },
        META,
        photo,
      );
      expect(answer.giftAdded).toBe(true);
    });

    it('signs them up without an address or city', async () => {
      await sut.signup(withGift(), META);
      const [[values]] = repository.create.mock.calls as [
        [Record<string, unknown>],
      ];
      expect(values.pickup_address).toBeNull();
    });

    it('keeps the account when the gift fails, and says so', async () => {
      portal.requestItem.mockRejectedValue(new Error('photo too big'));
      const answer = await sut.signup(withGift(), META);

      expect(answer).toMatchObject({ portalToken: TOKEN, giftAdded: false });
    });

    it('refuses a gift name without a price', async () => {
      await expect(
        sut.signup(dto({ giftName: 'Spa afternoon' }), META),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(repository.create).not.toHaveBeenCalled();
    });
  });
});

describe('PartnerSignupDto WhatsApp number', () => {
  it.each([
    ['0803 412 7781', '+2348034127781'],
    ['803 412 7781', '+2348034127781'],
    ['+234 0803 412 7781', '+2348034127781'],
    ['2348034127781', '+2348034127781'],
    ['+44 7700 900123', '+447700900123'],
  ])('reads %s as %s', (typed, stored) => {
    const dto = plainToInstance(PartnerSignupDto, { whatsappNumber: typed });
    expect(dto.whatsappNumber).toBe(stored);
  });
});
