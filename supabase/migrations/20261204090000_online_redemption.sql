-- ------------------------------------------------------------------
-- Online redemption: a third booking style for voucher gifts.
--
-- 'pickup' and 'appointment' ask the recipient when they'll come in.
-- 'online' is for a merchant that sells on its website or Instagram and
-- ships itself (anywhere in Nigeria): the recipient gets the code, a
-- link to the shop and a short "how to use it" note, and books nothing.
-- The merchant still redeems the code on its counter link, so payout
-- and single-use redemption are unchanged.
-- ------------------------------------------------------------------

alter table public.gift_templates
  drop constraint gift_templates_booking_style_check;

alter table public.gift_templates
  add constraint gift_templates_booking_style_check
    check (booking_style in ('pickup', 'appointment', 'online'));

-- Where to use an online voucher, and how. https only: this link is shown
-- to recipients as a button, so nothing else is allowed in.
alter table public.gift_templates
  add column redeem_url text
    constraint gift_templates_redeem_url_check
    check (redeem_url ~ '^https://[^[:space:]]+$' and char_length(redeem_url) <= 300),
  add column redeem_note text
    constraint gift_templates_redeem_note_check
    check (char_length(redeem_note) between 1 and 200);

-- An online voucher without a link would leave the recipient with a code
-- and nowhere to use it.
alter table public.gift_templates
  add constraint gift_templates_online_needs_url_check
    check (booking_style <> 'online' or redeem_url is not null);
