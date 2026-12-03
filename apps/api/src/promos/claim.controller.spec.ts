import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { ClaimController } from './claim.controller';
import { PromosService } from './promos.service';

const TOKEN = '44444444-4444-4444-4444-444444444444';

describe('claim routes over HTTP', () => {
  let app: INestApplication<App>;
  let promos: { claim: jest.Mock; publicView: jest.Mock };

  beforeEach(async () => {
    promos = {
      claim: jest
        .fn()
        .mockResolvedValue({ outcome: 'claimed', revealPath: '/reveal/r' }),
      publicView: jest.fn().mockResolvedValue({ title: 'Demo Day' }),
    };
    const moduleRef = await Test.createTestingModule({
      controllers: [ClaimController],
      providers: [{ provide: PromosService, useValue: promos }],
    }).compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true }),
    );
    await app.init();
  });

  afterEach(() => app.close());

  it('claims with a name, number and ticked consent', async () => {
    await request(app.getHttpServer())
      .post(`/claim/${TOKEN}`)
      .send({ name: 'Ada', phone: '0803 123 4567', consent: true })
      .expect(201, { outcome: 'claimed', revealPath: '/reveal/r' });

    expect(promos.claim).toHaveBeenCalledWith(TOKEN, {
      name: 'Ada',
      phone: '0803 123 4567',
      consent: true,
    });
  });

  it('refuses unticked consent before reaching the service', async () => {
    await request(app.getHttpServer())
      .post(`/claim/${TOKEN}`)
      .send({ name: 'Ada', phone: '08031234567', consent: false })
      .expect(400);
    expect(promos.claim).not.toHaveBeenCalled();
  });

  it('refuses a token that is not a UUID', async () => {
    await request(app.getHttpServer())
      .post('/claim/not-a-token')
      .send({ name: 'Ada', phone: '08031234567', consent: true })
      .expect(400);
    await request(app.getHttpServer()).get('/claim/not-a-token').expect(400);
  });

  it('serves the public view', async () => {
    await request(app.getHttpServer())
      .get(`/claim/${TOKEN}`)
      .expect(200, { title: 'Demo Day' });
  });
});
