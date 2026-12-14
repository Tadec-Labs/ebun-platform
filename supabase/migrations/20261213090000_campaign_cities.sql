-- ------------------------------------------------------------------
-- Company campaigns that reach people in more than one city.
--
-- Until now a campaign didn't know where anyone was, so its gift list
-- showed shops in every city: a Lagos employee could be sent a voucher
-- only an Akure shop honours. Now:
--   * campaigns.default_city_slug — where most of the people are;
--   * campaign_recipients.city_slug — a person's own city (from the
--     list's city column); null means the campaign's main city.
-- The API refuses checkout until every person has a city and at least
-- one gift sold there, and shows each recipient only the options sold
-- in their city. fund_campaign() now copies each person's city onto
-- their order (orders.recipient_city_slug), so the existing shop
-- matching for pickups and deliveries uses it.
--
-- Additive only: both columns are nullable, and campaigns paid before
-- this keep null cities and behave exactly as before.
-- ------------------------------------------------------------------

alter table public.campaigns
  add column default_city_slug text references public.cities(slug) on update cascade;

comment on column public.campaigns.default_city_slug is
  'Where most of the campaign''s people are. A recipient with no city of their own is treated as being here.';

alter table public.campaign_recipients
  add column city_slug text references public.cities(slug) on update cascade;

comment on column public.campaign_recipients.city_slug is
  'This person''s city, from the list''s city column. Null = the campaign''s default_city_slug.';

-- ------------------------------------------------------------------
-- fund_campaign — unchanged except that each order now carries the
-- recipient's city (their own, else the campaign's main city).
-- ------------------------------------------------------------------
create or replace function public.fund_campaign(
  p_campaign_id     uuid,
  p_reference       text,
  p_amount          bigint,
  p_transaction_id  text
) returns text
language plpgsql
as $$
declare
  v_campaign   public.campaigns%rowtype;
  v_first      public.campaign_gift_options%rowtype;
  v_options    integer;
  v_recipients integer;
  v_expires    timestamptz;
  v_recipient  public.campaign_recipients%rowtype;
  v_order_id   uuid;
  v_moved      public.orders;
begin
  select * into v_campaign from public.campaigns where id = p_campaign_id for update;
  if v_campaign.id is null then
    raise exception 'campaign_not_found';
  end if;

  if v_campaign.status = 'paid' and v_campaign.paystack_reference = p_reference then
    return 'already_funded';
  end if;
  if v_campaign.status <> 'awaiting_payment'
     or v_campaign.paystack_reference is distinct from p_reference then
    raise exception 'campaign_not_awaiting_payment';
  end if;
  if v_campaign.amount_due is distinct from p_amount then
    raise exception 'campaign_amount_mismatch';
  end if;

  select count(*) into v_options from public.campaign_gift_options where campaign_id = p_campaign_id;
  select * into v_first from public.campaign_gift_options
   where campaign_id = p_campaign_id order by position, gift_template_id limit 1;
  select count(*) into v_recipients from public.campaign_recipients where campaign_id = p_campaign_id;

  if v_options = 0 or v_first.gift_value is null then
    raise exception 'campaign_has_no_priced_gift';
  end if;
  if v_recipients = 0 or v_recipients <> v_campaign.recipients_count then
    raise exception 'campaign_recipients_changed';
  end if;

  v_expires := greatest(coalesce(v_campaign.send_at, now()), now())
               + make_interval(days => v_campaign.gift_days);

  for v_recipient in
    select * from public.campaign_recipients where campaign_id = p_campaign_id order by created_at, id
  loop
    insert into public.orders (
      sender_id, gift_template_id, recipient_name, recipient_phone,
      sender_message, message_type, message_url, message_duration_secs,
      scheduled_send_at, status, total_amount, gift_value, delivery_fee, service_fee,
      is_corporate_order, corporate_lead_id, campaign_id, gift_chosen_at, expires_at,
      recipient_city_slug
    ) values (
      null, v_first.gift_template_id, v_recipient.name, v_recipient.phone,
      v_campaign.message_text, v_campaign.message_type, v_campaign.message_url,
      v_campaign.message_duration_secs,
      v_campaign.send_at, 'pending_payment', v_campaign.seat_price, v_first.gift_value,
      coalesce(v_first.delivery_fee, 0), 0,
      true, v_campaign.lead_id, p_campaign_id,
      case when v_options = 1 then now() else null end,
      v_expires,
      coalesce(v_recipient.city_slug, v_campaign.default_city_slug)
    ) returning id into v_order_id;

    v_moved := public.attempt_order_transition(
      v_order_id, 'pending_payment', 'paid', 'webhook', null,
      jsonb_build_object('campaignId', p_campaign_id, 'paystackReference', p_reference)
    );
    if v_moved.id is null then
      raise exception 'campaign_order_transition_failed';
    end if;

    update public.orders set payment_verified_at = now() where id = v_order_id;
    update public.campaign_recipients set order_id = v_order_id where id = v_recipient.id;
  end loop;

  update public.campaigns
     set status = 'paid',
         paid_at = now(),
         paystack_transaction_id = p_transaction_id
   where id = p_campaign_id;

  insert into public.audit_events (
    event_type, actor_id, actor_type, resource_type, resource_id,
    previous_state, new_state, metadata
  ) values (
    'campaign.paid', null, 'webhook', 'campaign', p_campaign_id,
    'awaiting_payment', 'paid',
    jsonb_build_object('reference', p_reference, 'amount', p_amount, 'recipients', v_recipients)
  );

  return 'funded';
end;
$$;

revoke execute on function public.fund_campaign(uuid, text, bigint, text) from public, anon, authenticated;
