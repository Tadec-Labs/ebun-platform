-- ------------------------------------------------------------------
-- Promos: vouchers a merchant gives away, claimed by phone number.
--
-- Built for the iDICE Demo Day stand: a visitor scans a QR, types their
-- first name and WhatsApp number, and lands on a real reveal with the
-- sponsor's voucher. Nobody pays: the merchant gives the voucher, so a
-- promo order carries no money in, no fee, no payout and no refund.
--
-- Kept apart from campaigns on purpose. Campaigns carry checkout,
-- portal and sending states a promo never uses, and they move money.
-- ------------------------------------------------------------------

create table public.promos (
  id                    uuid primary key default gen_random_uuid(),
  sponsor_vendor_id     uuid not null references public.vendors(id),
  gift_template_id      uuid not null references public.gift_templates(id),
  -- What the voucher is worth, fixed when the promo is made (kobo).
  gift_value            bigint not null check (gift_value > 0),
  title                 text not null check (char_length(title) between 2 and 120),
  -- Who the gift is "from" on the reveal, e.g. "SendEbun x Velisse".
  sender_display_name   text not null check (char_length(sender_display_name) between 1 and 120),
  message_text          text check (message_text is null or char_length(message_text) <= 1000),
  message_type          text not null default 'text' check (message_type in ('text', 'voice', 'video')),
  message_url           text,
  message_duration_secs integer check (message_duration_secs is null or message_duration_secs between 1 and 120),
  seats                 integer not null check (seats between 1 and 1000),
  gift_days             integer not null default 30 check (gift_days between 7 and 90),
  claim_token           uuid unique not null default gen_random_uuid(),
  closes_at             timestamptz not null,
  status                text not null default 'open' check (status in ('open', 'closed')),
  created_by            uuid references auth.users(id),
  created_at            timestamptz not null default now(),
  closed_at             timestamptz
);

create table public.promo_claims (
  id          uuid primary key default gen_random_uuid(),
  promo_id    uuid not null references public.promos(id),
  phone       text not null check (phone ~ '^\+[1-9][0-9]{7,14}$'),
  name        text not null check (char_length(name) between 1 and 60),
  -- They ticked "SendEbun can message me about my gift and future offers."
  consent_at  timestamptz not null,
  order_id    uuid not null unique references public.orders(id),
  created_at  timestamptz not null default now(),
  -- One gift per number per promo: a second claim gets the first gift back.
  unique (promo_id, phone)
);

create index idx_promo_claims_promo on public.promo_claims (promo_id);

alter table public.orders
  add column promo_id uuid references public.promos(id);

create index idx_orders_promo on public.orders (promo_id) where promo_id is not null;

-- Belt and braces under the API's own check: a promo gift is never owed
-- to the merchant, so a payout amount can never be recorded on one.
alter table public.orders
  add constraint orders_promo_never_paid_out
    check (promo_id is null or vendor_payout_amount is null);

alter table public.promos       enable row level security;
alter table public.promo_claims enable row level security;
create policy "promos_admin"       on public.promos       for all using (is_ebun_admin());
create policy "promo_claims_admin" on public.promo_claims for all using (is_ebun_admin());

-- ------------------------------------------------------------------
-- claim_promo_seat: hand the next free seat to a phone number, once.
--
-- The promo row is locked first, so claims for one promo run one at a
-- time: the seat count, the one-per-number rule and the order insert
-- can't race. A number that already claimed gets its gift back, even
-- after the promo closes, so a visitor who lost the tab finds it again.
-- ------------------------------------------------------------------
create or replace function public.claim_promo_seat(
  p_token uuid,
  p_name  text,
  p_phone text
) returns table (outcome text, order_id uuid, reveal_token uuid)
language plpgsql
as $$
declare
  v_promo    public.promos%rowtype;
  v_existing public.promo_claims%rowtype;
  v_claimed  integer;
  v_order_id uuid;
  v_moved    public.orders;
begin
  select * into v_promo from public.promos where claim_token = p_token for update;
  if v_promo.id is null then
    return query select 'not_found'::text, null::uuid, null::uuid;
    return;
  end if;

  select * into v_existing from public.promo_claims
   where promo_id = v_promo.id and phone = p_phone;
  if v_existing.id is not null then
    return query
      select 'already_claimed'::text, o.id, o.reveal_token
        from public.orders o where o.id = v_existing.order_id;
    return;
  end if;

  if v_promo.status <> 'open' or now() > v_promo.closes_at then
    return query select 'closed'::text, null::uuid, null::uuid;
    return;
  end if;

  select count(*) into v_claimed from public.promo_claims where promo_id = v_promo.id;
  if v_claimed >= v_promo.seats then
    return query select 'sold_out'::text, null::uuid, null::uuid;
    return;
  end if;

  insert into public.orders (
    sender_id, sender_name, gift_template_id, recipient_name, recipient_phone,
    sender_message, message_type, message_url, message_duration_secs,
    status, total_amount, gift_value, delivery_fee, service_fee,
    promo_id, gift_chosen_at, expires_at
  ) values (
    null, v_promo.sender_display_name, v_promo.gift_template_id, p_name, p_phone,
    v_promo.message_text, v_promo.message_type, v_promo.message_url, v_promo.message_duration_secs,
    'pending_payment', 0, v_promo.gift_value, 0, 0,
    v_promo.id, now(), now() + make_interval(days => v_promo.gift_days)
  ) returning id into v_order_id;

  v_moved := public.attempt_order_transition(
    v_order_id, 'pending_payment', 'paid', 'system', null,
    jsonb_build_object('promoId', v_promo.id)
  );
  if v_moved.id is null then
    raise exception 'promo_order_transition_failed';
  end if;

  insert into public.promo_claims (promo_id, phone, name, consent_at, order_id)
  values (v_promo.id, p_phone, p_name, now(), v_order_id);

  -- The phone stays out of the audit log: the claim row holds it, under RLS.
  insert into public.audit_events (
    event_type, actor_id, actor_type, resource_type, resource_id,
    previous_state, new_state, metadata
  ) values (
    'promo.seat_claimed', null, 'system', 'promo', v_promo.id,
    null, null, jsonb_build_object('orderId', v_order_id, 'seat', v_claimed + 1)
  );

  return query select 'claimed'::text, v_order_id, v_moved.reveal_token;
end;
$$;

revoke execute on function public.claim_promo_seat(uuid, text, text) from public, anon, authenticated;
