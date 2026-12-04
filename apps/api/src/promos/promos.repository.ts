import { Inject, Injectable } from '@nestjs/common';
import type { PostgrestError, SupabaseClient } from '@supabase/supabase-js';
import { OrderStatus } from '@ebun/types';
import { SUPABASE_CLIENT } from '../supabase/supabase.module';

export interface PromoRow {
  id: string;
  sponsor_vendor_id: string;
  gift_template_id: string;
  /** kobo, fixed when the promo was made. */
  gift_value: number;
  title: string;
  sender_display_name: string;
  message_text: string | null;
  message_type: 'text' | 'voice' | 'video';
  message_url: string | null;
  message_duration_secs: number | null;
  seats: number;
  gift_days: number;
  claim_token: string;
  closes_at: string;
  status: 'open' | 'closed';
  created_by: string | null;
  created_at: string;
  closed_at: string | null;
  /** Claim page opens (page loads, not unique people). */
  visits: number;
}

export type NewPromo = Pick<
  PromoRow,
  | 'sponsor_vendor_id'
  | 'gift_template_id'
  | 'gift_value'
  | 'title'
  | 'sender_display_name'
  | 'message_text'
  | 'seats'
  | 'gift_days'
  | 'closes_at'
  | 'created_by'
>;

export type ClaimOutcome =
  'claimed' | 'already_claimed' | 'sold_out' | 'closed' | 'not_found';

export interface ClaimResult {
  outcome: ClaimOutcome;
  order_id: string | null;
  reveal_token: string | null;
}

type Result<T> = { data: T | null; error: PostgrestError | null };

function unwrap<T>(response: Result<T>): T | null {
  if (response.error) throw response.error;
  return response.data ?? null;
}

/** Statuses that mean the voucher was used. */
const USED = [OrderStatus.Redeemed, OrderStatus.Fulfilled];

/**
 * Every query promos make. The one write that matters — a visitor
 * claiming a seat — is claim_promo_seat(), which locks the promo so
 * seats can't be over-given (20261205090000_promos.sql).
 */
@Injectable()
export class PromosRepository {
  constructor(
    @Inject(SUPABASE_CLIENT) private readonly supabase: SupabaseClient,
  ) {}

  async create(values: NewPromo): Promise<PromoRow> {
    const row = unwrap(
      (await this.supabase
        .from('promos')
        .insert(values)
        .select()
        .single()) as Result<PromoRow>,
    );
    if (!row) throw new Error('promo insert returned nothing');
    return row;
  }

  async list(): Promise<PromoRow[]> {
    return (
      unwrap(
        (await this.supabase
          .from('promos')
          .select('*')
          .order('created_at', { ascending: false })) as Result<PromoRow[]>,
      ) ?? []
    );
  }

  async findById(id: string): Promise<PromoRow | null> {
    return unwrap(
      (await this.supabase
        .from('promos')
        .select('*')
        .eq('id', id)
        .maybeSingle()) as Result<PromoRow>,
    );
  }

  async findByToken(token: string): Promise<PromoRow | null> {
    return unwrap(
      (await this.supabase
        .from('promos')
        .select('*')
        .eq('claim_token', token)
        .maybeSingle()) as Result<PromoRow>,
    );
  }

  /** Closes an open promo. Null when it was already closed (or unknown). */
  async close(id: string): Promise<PromoRow | null> {
    return unwrap(
      (await this.supabase
        .from('promos')
        .update({ status: 'closed', closed_at: new Date().toISOString() })
        .eq('id', id)
        .eq('status', 'open')
        .select()
        .maybeSingle()) as Result<PromoRow>,
    );
  }

  async claimSeat(
    token: string,
    name: string,
    phone: string,
  ): Promise<ClaimResult> {
    const rows = unwrap(
      (await this.supabase.rpc('claim_promo_seat', {
        p_token: token,
        p_name: name,
        p_phone: phone,
      })) as Result<ClaimResult[]>,
    );
    const result = rows?.[0];
    if (!result) throw new Error('claim_promo_seat returned nothing');
    return result;
  }

  /**
   * Partners approved to sell this gift. A promo's sponsor must be the
   * only one: any approved seller's counter can redeem the code, and a
   * shop that isn't the sponsor would hand the gift over for nothing.
   */
  async approvedSellerIds(giftTemplateId: string): Promise<string[]> {
    const rows = unwrap(
      (await this.supabase
        .from('vendor_gift_offerings')
        .select('vendor_id')
        .eq('gift_template_id', giftTemplateId)
        .eq('approved', true)) as Result<{ vendor_id: string }[]>,
    );
    return (rows ?? []).map((row) => row.vendor_id);
  }

  async orderStatus(orderId: string): Promise<OrderStatus | null> {
    const row = unwrap(
      (await this.supabase
        .from('orders')
        .select('status')
        .eq('id', orderId)
        .maybeSingle()) as Result<{ status: OrderStatus }>,
    );
    return row?.status ?? null;
  }

  /** The sponsor's name and city, for "Collect at …" on the claim page. */
  async sponsorPlace(
    vendorId: string,
  ): Promise<{ name: string | null; cityName: string | null }> {
    const row = unwrap(
      (await this.supabase
        .from('vendors')
        .select('business_name, cities(name)')
        .eq('id', vendorId)
        .maybeSingle()) as Result<{
        business_name: string;
        cities: { name: string } | null;
      }>,
    );
    return {
      name: row?.business_name ?? null,
      cityName: row?.cities?.name ?? null,
    };
  }

  async recordVisit(token: string): Promise<void> {
    unwrap(
      (await this.supabase.rpc('record_promo_visit', {
        p_token: token,
      })) as Result<null>,
    );
  }

  async counts(
    promoId: string,
  ): Promise<{ claimed: number; redeemed: number }> {
    const [claimed, redeemed] = await Promise.all([
      this.supabase
        .from('promo_claims')
        .select('id', { count: 'exact', head: true })
        .eq('promo_id', promoId),
      this.supabase
        .from('orders')
        .select('id', { count: 'exact', head: true })
        .eq('promo_id', promoId)
        .in('status', USED),
    ]);
    if (claimed.error) throw claimed.error;
    if (redeemed.error) throw redeemed.error;
    return { claimed: claimed.count ?? 0, redeemed: redeemed.count ?? 0 };
  }
}
