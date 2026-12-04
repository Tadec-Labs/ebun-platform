import { PublicPhotosService } from '../storage/public-photos.service';
import {
  BadRequestException,
  INestApplication,
  ValidationPipe,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { FulfillmentType } from '@ebun/types';
import { AuditService } from '../audit/audit.service';
import { AuthService } from '../auth/auth.service';
import { StaffGuard } from '../auth/staff.guard';
import { UsersService } from '../users/users.service';
import { GiftTemplatesRepository } from './gift-templates.repository';
import { OpsGiftsController } from './ops-gifts.controller';
import { OpsGiftsService } from './ops-gifts.service';

const UUID = '3f2b1a40-5c8e-4d61-9a7b-1c2d3e4f5a6b';

const row = (over: Record<string, unknown> = {}) => ({
  id: UUID,
  name: 'Burger meal',
  description: 'Flame-grilled beef burger with fries.',
  category: 'dine' as const,
  base_price: 600000,
  delivery_type: FulfillmentType.DigitalVoucher,
  delivery_window: null,
  image_url: null,
  requires_address: false,
  available: false,
  featured: false,
  sort_order: 0,
  created_at: '2026-10-09T00:00:00.000Z',
  updated_at: '2026-10-09T00:00:00.000Z',
  ...over,
});

const staff = { userId: 'staff-1', role: 'ebun_admin' } as never;
const meta = { ipAddress: null, userAgent: null };

const VALID_DTO = {
  name: 'Burger meal',
  category: 'dine',
  basePrice: 600000,
  deliveryType: FulfillmentType.DigitalVoucher,
};

describe('OpsGiftsService', () => {
  let sut: OpsGiftsService;
  let repository: Record<string, jest.Mock>;
  let audit: { record: jest.Mock };
  let photos: { upload: jest.Mock; deleteIfOurs: jest.Mock };
  let deliveryFlag: string | undefined;

  beforeEach(async () => {
    deliveryFlag = undefined;
    repository = {
      findAllForOps: jest.fn().mockResolvedValue([]),
      findById: jest.fn().mockResolvedValue(null),
      create: jest
        .fn()
        .mockImplementation((v: Record<string, unknown>) =>
          Promise.resolve(row(v)),
        ),
      update: jest.fn().mockResolvedValue(row()),
      findSellersForOps: jest.fn().mockResolvedValue([]),
      isReferenced: jest.fn().mockResolvedValue(false),
      delete: jest.fn().mockResolvedValue(row()),
    };
    audit = { record: jest.fn().mockResolvedValue(undefined) };
    photos = {
      upload: jest
        .fn()
        .mockResolvedValue('https://pub-abc.r2.dev/gifts/new.jpg'),
      deleteIfOurs: jest.fn().mockResolvedValue(undefined),
    };

    const moduleRef = await Test.createTestingModule({
      providers: [
        OpsGiftsService,
        { provide: GiftTemplatesRepository, useValue: repository },
        { provide: AuditService, useValue: audit },
        { provide: PublicPhotosService, useValue: photos },
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn((key: string) =>
              key === 'DELIVERY' ? deliveryFlag : undefined,
            ),
          },
        },
      ],
    }).compile();

    sut = moduleRef.get(OpsGiftsService);
  });

  describe('who sells it, and whether senders can see it', () => {
    const seller = (over: Record<string, unknown> = {}) => ({
      gift_template_id: 'gift-1',
      vendor_id: 'v1',
      vendor_price: 540000,
      available: true,
      approved: true,
      proposed_price: null,
      vendors: { business_name: 'Unique Catering', active: true },
      ...over,
    });

    it('a doorstep gift is hidden while DELIVERY is off, and says so', async () => {
      repository.findAllForOps.mockResolvedValue([
        row({
          id: 'gift-1',
          available: true,
          delivery_type: FulfillmentType.Physical,
        }),
      ]);
      repository.findSellersForOps.mockResolvedValue([seller()]);

      const [hidden] = await sut.list();
      expect([hidden.live, hidden.notLiveBecause]).toEqual([
        false,
        'delivery_off',
      ]);

      deliveryFlag = 'true';
      const [shown] = await sut.list();
      expect([shown.live, shown.notLiveBecause]).toEqual([true, null]);
    });

    it('is live only when on sale AND an active partner sells it', async () => {
      repository.findAllForOps.mockResolvedValue([
        row({ id: 'gift-1', available: true }),
        row({ id: 'gift-2', available: true }),
        row({ id: 'gift-3', available: false }),
      ]);
      repository.findSellersForOps.mockResolvedValue([seller()]);

      const list = await sut.list();

      expect(list.map((g) => [g.id, g.live, g.notLiveBecause])).toEqual([
        ['gift-1', true, null],
        // "On sale" with nobody to make it is hidden from /send — and now says so.
        ['gift-2', false, 'no_partner'],
        ['gift-3', false, 'off_sale'],
      ]);
      expect(list[0].sellers).toEqual([
        {
          vendorId: 'v1',
          vendorName: 'Unique Catering',
          vendorPrice: 540000,
          availableZones: [],
          available: true,
          approved: true,
          vendorActive: true,
          proposedPrice: null,
        },
      ]);
    });

    it('names the reason when the only partner is paused, unapproved or switched off', async () => {
      repository.findAllForOps.mockResolvedValue([
        row({ id: 'gift-1', available: true }),
      ]);

      repository.findSellersForOps.mockResolvedValue([
        seller({ available: false }),
      ]);
      expect((await sut.list())[0].notLiveBecause).toBe('partner_paused');

      repository.findSellersForOps.mockResolvedValue([
        seller({ approved: false }),
      ]);
      expect((await sut.list())[0].notLiveBecause).toBe('partner_not_approved');

      repository.findSellersForOps.mockResolvedValue([
        seller({ vendors: { business_name: 'X', active: false } }),
      ]);
      expect((await sut.list())[0].notLiveBecause).toBe('no_partner');
    });
  });

  describe('online vouchers', () => {
    it('ops refuses online style without a redeem URL', async () => {
      await expect(
        sut.create(
          { ...VALID_DTO, bookingStyle: 'online' } as never,
          staff,
          meta,
        ),
      ).rejects.toThrow(BadRequestException);
      expect(repository.create).not.toHaveBeenCalled();
    });

    it('ops saves online style with an https URL and a note', async () => {
      const view = await sut.create(
        {
          ...VALID_DTO,
          bookingStyle: 'online',
          redeemUrl: 'https://velisse.ng',
          redeemNote: 'Enter the code at checkout.',
        } as never,
        staff,
        meta,
      );

      expect(repository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          booking_style: 'online',
          redeem_url: 'https://velisse.ng',
          redeem_note: 'Enter the code at checkout.',
        }),
      );
      expect(view.redeemUrl).toBe('https://velisse.ng');
      expect(view.redeemNote).toBe('Enter the code at checkout.');
    });

    it('ops refuses switching a gift to online when it has no link', async () => {
      repository.findById.mockResolvedValue(row({ booking_style: 'pickup' }));

      await expect(
        sut.update(UUID, { bookingStyle: 'online' } as never, staff, meta),
      ).rejects.toThrow(BadRequestException);
      expect(repository.update).not.toHaveBeenCalled();
    });

    it('ops can switch to online when the gift already has a link', async () => {
      repository.findById.mockResolvedValue(
        row({ booking_style: 'pickup', redeem_url: 'https://velisse.ng' }),
      );

      await sut.update(UUID, { bookingStyle: 'online' } as never, staff, meta);

      expect(repository.update).toHaveBeenCalledWith(UUID, {
        booking_style: 'online',
      });
    });
  });

  describe('one gift per thing sold', () => {
    it('refuses a second gift with the same name, whatever the spacing or case', async () => {
      repository.findAllForOps.mockResolvedValue([
        row({ id: 'g1', name: 'Ofada Rice' }),
      ]);

      await expect(
        sut.create(
          { ...VALID_DTO, name: '  ofada   RICE ' } as never,
          staff,
          meta,
        ),
      ).rejects.toThrow('A gift called "Ofada Rice" already exists');
      expect(repository.create).not.toHaveBeenCalled();
    });

    it('refuses renaming a gift onto another one’s name', async () => {
      repository.findById.mockResolvedValue(row({ id: 'g2', name: 'Jollof' }));
      repository.findAllForOps.mockResolvedValue([
        row({ id: 'g1', name: 'Ofada Rice' }),
        row({ id: 'g2', name: 'Jollof' }),
      ]);

      await expect(
        sut.update('g2', { name: 'Ofada Rice' }, staff, meta),
      ).rejects.toThrow('already exists');
      expect(repository.update).not.toHaveBeenCalled();
    });

    it('deletes an unbought gift and its photo, and audits it', async () => {
      repository.findById.mockResolvedValue(
        row({ id: 'g1', image_url: 'https://pub-abc.r2.dev/gifts/a.jpg' }),
      );

      await sut.remove('g1', staff, meta);

      expect(repository.delete).toHaveBeenCalledWith('g1');
      expect(photos.deleteIfOurs).toHaveBeenCalledWith(
        'https://pub-abc.r2.dev/gifts/a.jpg',
      );
      expect(audit.record).toHaveBeenCalledWith(
        expect.objectContaining({
          eventType: 'GIFT_TEMPLATE_DELETED',
          newState: 'deleted',
        }),
      );
    });

    it('keeps a gift that has orders — history stays, take it off sale instead', async () => {
      repository.findById.mockResolvedValue(row({ id: 'g1' }));
      repository.isReferenced.mockResolvedValue(true);

      await expect(sut.remove('g1', staff, meta)).rejects.toThrow(
        'Take it off sale instead',
      );
      expect(repository.delete).not.toHaveBeenCalled();
    });
  });

  it('replaces a photo: saves the new one, points the gift at it, then deletes the old one', async () => {
    repository.findById.mockResolvedValue(
      row({ image_url: 'https://pub-abc.r2.dev/gifts/old.jpg' }),
    );
    repository.update.mockResolvedValue(
      row({ image_url: 'https://pub-abc.r2.dev/gifts/new.jpg' }),
    );
    const staff = { userId: 'staff-1', role: 'ebun_ops' } as never;

    const result = await sut.uploadPhoto(
      'tmpl-1',
      { buffer: Buffer.from([0xff, 0xd8, 0xff]), size: 3 },
      staff,
      { ipAddress: null, userAgent: null },
    );

    expect(repository.update).toHaveBeenCalledWith('tmpl-1', {
      image_url: 'https://pub-abc.r2.dev/gifts/new.jpg',
    });
    expect(photos.deleteIfOurs).toHaveBeenCalledWith(
      'https://pub-abc.r2.dev/gifts/old.jpg',
    );
    expect(result.imageUrl).toBe('https://pub-abc.r2.dev/gifts/new.jpg');
  });

  it('never writes delivery_type on update, even when an empty one is sent', async () => {
    repository.findById.mockResolvedValue(row({ available: false }));
    const staff = { userId: 'staff-1', role: 'ebun_ops' } as never;

    await sut.update(
      'tmpl-1',
      { deliveryType: '' as never, available: true },
      staff,
      { ipAddress: null, userAgent: null },
    );

    const [, written] = repository.update.mock.calls[0] as [
      string,
      Record<string, unknown>,
    ];
    expect(written).not.toHaveProperty('delivery_type');
    expect(written).toMatchObject({ available: true });
  });

  it('lists withheld gifts too — ops needs to see what it is hiding', async () => {
    repository.findAllForOps.mockResolvedValue([
      row({ available: true }),
      row({ id: 'b', available: false }),
    ]);

    const result = await sut.list();

    expect(result).toHaveLength(2);
    expect(result.map((g) => g.available)).toEqual([true, false]);
  });

  it('creates a new gift off sale by default', async () => {
    // A price typed mid-meeting should not go live before anyone checks it.
    await sut.create(
      {
        name: 'Burger meal',
        category: 'dine',
        basePrice: 600000,
        deliveryType: FulfillmentType.DigitalVoucher,
      },
      staff,
      meta,
    );

    const inserted = (
      repository.create.mock.calls as unknown[][]
    )[0][0] as Record<string, unknown>;
    expect(inserted.available).toBe(false);
    expect(inserted.base_price).toBe(600000);
  });

  it('respects an explicit request to create a gift already on sale', async () => {
    await sut.create(
      {
        name: 'Burger meal',
        category: 'dine',
        basePrice: 600000,
        deliveryType: FulfillmentType.DigitalVoucher,
        available: true,
      },
      staff,
      meta,
    );

    const inserted = (
      repository.create.mock.calls as unknown[][]
    )[0][0] as Record<string, unknown>;
    expect(inserted.available).toBe(true);
  });

  it('audits a creation', async () => {
    await sut.create(
      {
        name: 'Burger meal',
        category: 'dine',
        basePrice: 600000,
        deliveryType: FulfillmentType.DigitalVoucher,
      },
      staff,
      meta,
    );

    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: 'GIFT_TEMPLATE_CREATED',
        resourceType: 'gift_template',
        actorId: 'staff-1',
      }),
    );
  });

  it('writes only the columns that actually changed', async () => {
    repository.findById.mockResolvedValue(
      row({ name: 'Burger meal', base_price: 600000 }),
    );
    repository.update.mockResolvedValue(row({ base_price: 650000 }));

    await sut.update(
      UUID,
      { name: 'Burger meal', basePrice: 650000 },
      staff,
      meta,
    );

    const [, changed] = (repository.update.mock.calls as unknown[][])[0] as [
      string,
      Record<string, unknown>,
    ];
    expect(changed).toEqual({ base_price: 650000 });
  });

  it('skips the write and the audit row when nothing differs', async () => {
    repository.findById.mockResolvedValue(row({ name: 'Burger meal' }));

    await sut.update(UUID, { name: 'Burger meal' }, staff, meta);

    expect(repository.update).not.toHaveBeenCalled();
    expect(audit.record).not.toHaveBeenCalled();
  });

  it('records a price change in the audit metadata', async () => {
    repository.findById.mockResolvedValue(row({ base_price: 600000 }));
    repository.update.mockResolvedValue(row({ base_price: 650000 }));

    await sut.update(UUID, { basePrice: 650000 }, staff, meta);

    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: 'GIFT_TEMPLATE_UPDATED',
        metadata: expect.objectContaining({
          basePriceFrom: 600000,
          basePriceTo: 650000,
        }) as unknown,
      }),
    );
  });

  it('records going on and off sale as a state change', async () => {
    repository.findById.mockResolvedValue(row({ available: false }));
    repository.update.mockResolvedValue(row({ available: true }));

    await sut.update(UUID, { available: true }, staff, meta);

    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        previousState: 'withheld',
        newState: 'available',
      }),
    );
  });

  it('404s on an unknown gift', async () => {
    repository.findById.mockResolvedValue(null);
    await expect(sut.get(UUID)).rejects.toMatchObject({ status: 404 });
    await expect(
      sut.update(UUID, { name: 'x' }, staff, meta),
    ).rejects.toMatchObject({
      status: 404,
    });
  });
});

/**
 * Real HTTP, real StaffGuard, real ValidationPipe — only the service is
 * mocked. Proves the routes are protected and that the fulfilment types
 * nothing can complete cannot be created through them.
 */
describe('ops gift routes over HTTP', () => {
  let app: INestApplication<App>;
  let gifts: Record<string, jest.Mock>;
  let auth: { verifyAccessToken: jest.Mock };
  let users: { findStaffByAuthId: jest.Mock };

  const VALID = {
    name: 'Burger meal',
    category: 'dine',
    basePrice: 600000,
    deliveryType: 'digital_voucher',
  };

  const asRole = (role: string, isActive = true) => {
    auth.verifyAccessToken.mockResolvedValue({
      authId: 'auth-1',
      email: 'theo@ebun.ng',
    });
    users.findStaffByAuthId.mockResolvedValue({
      id: 'staff-1',
      auth_id: 'auth-1',
      email: 'theo@ebun.ng',
      name: 'Theo',
      role,
      is_active: isActive,
    });
  };

  beforeEach(async () => {
    gifts = {
      list: jest.fn().mockResolvedValue([]),
      get: jest.fn().mockResolvedValue({ id: UUID }),
      create: jest.fn().mockResolvedValue({ id: UUID }),
      update: jest.fn().mockResolvedValue({ id: UUID }),
      remove: jest.fn().mockResolvedValue(undefined),
    };
    auth = { verifyAccessToken: jest.fn() };
    users = { findStaffByAuthId: jest.fn() };

    const moduleRef = await Test.createTestingModule({
      controllers: [OpsGiftsController],
      providers: [
        StaffGuard,
        { provide: OpsGiftsService, useValue: gifts },
        { provide: AuthService, useValue: auth },
        { provide: UsersService, useValue: users },
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true }),
    );
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  it('401s every route without a token, calling no service', async () => {
    const server = app.getHttpServer();
    await request(server).get('/ops/gifts').expect(401);
    await request(server).post('/ops/gifts').send(VALID).expect(401);
    await request(server).get(`/ops/gifts/${UUID}`).expect(401);
    await request(server)
      .patch(`/ops/gifts/${UUID}`)
      .send({ name: 'x' })
      .expect(401);

    for (const fn of Object.values(gifts)) {
      expect(fn).not.toHaveBeenCalled();
    }
  });

  it('refuses to change deliveryType on an existing gift', async () => {
    // This is how "A Pizza, Delivered" (a `physical` template) went back
    // on sale as a ₦9,500 collection voucher: the ops form's select can
    // only represent digital_voucher and vtu and always submitted one,
    // so saving the gift for ANY reason silently rewrote what had been
    // sold. Rejected loudly rather than stripped, so a stale form is
    // told rather than ignored.
    asRole('ebun_admin');
    const res = await request(app.getHttpServer())
      .patch(`/ops/gifts/${UUID}`)
      .set('Authorization', 'Bearer good')
      .send({ deliveryType: 'digital_voucher' })
      .expect(400);

    expect(JSON.stringify(res.body)).toContain('cannot be changed');
    expect(gifts.update).not.toHaveBeenCalled();
  });

  it('still allows every other field to be edited', async () => {
    asRole('ebun_admin');
    await request(app.getHttpServer())
      .patch(`/ops/gifts/${UUID}`)
      .set('Authorization', 'Bearer good')
      .send({ available: true, basePrice: 950000 })
      .expect(200);

    expect(gifts.update).toHaveBeenCalled();
  });

  it('403s roles that may not change what is on sale', async () => {
    for (const role of ['ebun_support', 'ebun_finance', 'vendor', 'sender']) {
      asRole(role);
      await request(app.getHttpServer())
        .post('/ops/gifts')
        .set('Authorization', 'Bearer good')
        .send(VALID)
        .expect(403);
    }
    expect(gifts.create).not.toHaveBeenCalled();
  });

  it('refuses a fulfilment type nothing can actually complete', async () => {
    // experience takes the money and then raises. (physical is now
    // fulfilled as doorstep delivery — see DeliveriesService.)
    asRole('ebun_admin');
    for (const deliveryType of ['experience', 'nonsense']) {
      await request(app.getHttpServer())
        .post('/ops/gifts')
        .set('Authorization', 'Bearer good')
        .send({ ...VALID, deliveryType })
        .expect(400);
    }
    expect(gifts.create).not.toHaveBeenCalled();
  });

  it('rejects a price that is not whole kobo or is implausibly small', async () => {
    asRole('ebun_admin');
    for (const basePrice of [0, 50, -100, 12.5, 'free']) {
      await request(app.getHttpServer())
        .post('/ops/gifts')
        .set('Authorization', 'Bearer good')
        .send({ ...VALID, basePrice })
        .expect(400);
    }
    expect(gifts.create).not.toHaveBeenCalled();
  });

  it('rejects a category outside the schema check constraint', async () => {
    asRole('ebun_ops');
    await request(app.getHttpServer())
      .post('/ops/gifts')
      .set('Authorization', 'Bearer good')
      .send({ ...VALID, category: 'gadgets' })
      .expect(400);
  });

  it('rejects an image url that is not a url', async () => {
    asRole('ebun_ops');
    await request(app.getHttpServer())
      .post('/ops/gifts')
      .set('Authorization', 'Bearer good')
      .send({ ...VALID, imageUrl: 'not-a-url' })
      .expect(400);
  });

  it('accepts a valid gift and strips anything not on the DTO', async () => {
    asRole('ebun_admin');
    await request(app.getHttpServer())
      .post('/ops/gifts')
      .set('Authorization', 'Bearer good')
      .send({
        ...VALID,
        id: 'forged',
        createdAt: '1999-01-01',
        digitalOnly: true,
      })
      .expect(201);

    const dto = (gifts.create.mock.calls as unknown[][])[0][0] as Record<
      string,
      unknown
    >;
    expect(dto).not.toHaveProperty('id');
    expect(dto).not.toHaveProperty('createdAt');
    expect(dto).not.toHaveProperty('digitalOnly');
    expect(dto.name).toBe('Burger meal');
  });

  it('deletes only through the service, which refuses any gift with orders', async () => {
    // Orders reference gift_template_id forever, so a bought gift is kept
    // (OpsGiftsService.remove 409s); this exists to clear duplicates and
    // mistakes nobody has paid for.
    asRole('ebun_admin');
    await request(app.getHttpServer())
      .delete(`/ops/gifts/${UUID}`)
      .set('Authorization', 'Bearer good')
      .expect(204);
    expect(gifts.remove).toHaveBeenCalledWith(
      UUID,
      expect.anything(),
      expect.anything(),
    );
  });

  it('403s deletion for roles that may not change the catalogue', async () => {
    for (const role of ['ebun_support', 'ebun_finance']) {
      asRole(role);
      await request(app.getHttpServer())
        .delete(`/ops/gifts/${UUID}`)
        .set('Authorization', 'Bearer good')
        .expect(403);
    }
    expect(gifts.remove).not.toHaveBeenCalled();
  });

  it('never caches a catalogue response', async () => {
    asRole('ebun_ops');
    const response = await request(app.getHttpServer())
      .get('/ops/gifts')
      .set('Authorization', 'Bearer good')
      .expect(200);

    expect(response.headers['cache-control']).toBe('no-store');
  });
});
