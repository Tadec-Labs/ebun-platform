import { ConflictException } from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import { GiftsService } from '../gifts/gifts.service';
import { CampaignFundingService } from './campaign-funding.service';
import { CampaignGiftsService } from './campaign-gifts.service';
import { CampaignsRepository } from './campaigns.repository';

/** Lunch is sold in Akure only; the hamper in Akure and Abuja. */
const SOLD: Record<string, string[]> = {
  lunch: ['akure'],
  hamper: ['akure', 'abuja'],
};

const template = (id: string) => ({
  id,
  name: id,
  description: null,
  image_url: null,
  delivery_type: 'digital_voucher',
});

describe('CampaignGiftsService', () => {
  let repo: Record<string, jest.Mock>;
  let gifts: { findById: jest.Mock; findAvailableById: jest.Mock };
  let funding: { fulfilOrder: jest.Mock };
  let sut: CampaignGiftsService;

  beforeEach(() => {
    repo = {
      revealInfo: jest.fn().mockResolvedValue({
        company_name: 'Acme',
        sender_display_name: null,
        title: 'Thanks',
      }),
      recipientByOrder: jest.fn().mockResolvedValue(null),
      options: jest
        .fn()
        .mockResolvedValue([
          { gift_template_id: 'lunch' },
          { gift_template_id: 'hamper' },
        ]),
      chooseGift: jest.fn().mockResolvedValue(true),
    };
    gifts = {
      findById: jest.fn((id: string) => Promise.resolve(template(id))),
      findAvailableById: jest.fn((id: string, city?: string) =>
        !city || SOLD[id]?.includes(city)
          ? Promise.resolve(template(id))
          : Promise.reject(new Error('not sold there')),
      ),
    };
    funding = { fulfilOrder: jest.fn().mockResolvedValue(true) };
    sut = new CampaignGiftsService(
      repo as unknown as CampaignsRepository,
      gifts as unknown as GiftsService,
      funding as unknown as CampaignFundingService,
      { record: jest.fn() } as unknown as AuditService,
    );
  });

  const order = (city: string | null) => ({
    id: 'o1',
    campaign_id: 'c1',
    status: 'paid',
    gift_chosen_at: null,
    recipient_city_slug: city,
  });

  it('shows a recipient only the options sold in their city', async () => {
    const info = await sut.revealInfo(order('abuja'));
    expect(info?.choices?.map((c) => c.giftTemplateId)).toEqual(['hamper']);
  });

  it('shows every option when the order has no city (older campaigns)', async () => {
    const info = await sut.revealInfo(order(null));
    expect(info?.choices?.map((c) => c.giftTemplateId)).toEqual([
      'lunch',
      'hamper',
    ]);
  });

  it("refuses a pick that isn't sold in the recipient's city", async () => {
    await expect(sut.choose(order('abuja'), 'lunch')).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(repo.chooseGift).not.toHaveBeenCalled();
  });

  it('accepts a pick sold in their city', async () => {
    await sut.choose(order('abuja'), 'hamper');
    expect(repo.chooseGift).toHaveBeenCalledWith('o1', 'hamper');
  });
});
