-- Partner self-signup.
--
-- Until now every partner was created by hand in /ops after a chat.
-- Partners can now sign themselves up at /partners/join, get their
-- partner link straight away, and set up their items, photos and bank
-- details while SendEbun checks them.
--
-- THE PROMISE THIS PROTECTS. The site tells senders every gift comes
-- from "a partner we've checked". So a self-signed-up partner starts as
-- 'pending' and nothing of theirs can go on sale until ops approves the
-- partner. That rule is enforced here in the database, not only in the
-- API, because many code paths decide what is sellable and all of them
-- go through vendor_gift_offerings.approved.

alter table public.vendors
  add column if not exists onboarding_status text not null default 'approved'
    check (onboarding_status in ('pending', 'approved', 'declined')),
  add column if not exists self_signed_up_at timestamptz,
  add column if not exists onboarding_decided_at timestamptz,
  add column if not exists onboarding_note text
    check (onboarding_note is null or char_length(onboarding_note) <= 500);

comment on column public.vendors.onboarding_status is
  'pending = signed up on their own and waiting for SendEbun to check them;
   approved = may sell; declined = turned down (the vendor is also made
   inactive). Existing partners default to approved: ops created them.';
comment on column public.vendors.self_signed_up_at is
  'Set when the partner signed themselves up at /partners/join. Null = created by ops.';
comment on column public.vendors.onboarding_decided_at is
  'When ops approved or declined a self-signed-up partner.';
comment on column public.vendors.onboarding_note is
  'Why a partner was declined, in plain words. Shown to ops only.';

-- Ops looks for "who is waiting" first thing.
create index if not exists idx_vendors_onboarding_pending
  on public.vendors(created_at)
  where onboarding_status = 'pending';

-- Sign-up refuses a WhatsApp number that already has a partner account.
create index if not exists idx_vendors_whatsapp_number
  on public.vendors(whatsapp_number);

-- No item of an unapproved partner can be approved for sale, by any path.
create or replace function public.vendor_offering_requires_approved_partner()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.approved and exists (
    select 1 from public.vendors v
    where v.id = new.vendor_id
      and v.onboarding_status <> 'approved'
  ) then
    raise exception 'partner_not_approved: approve this partner before approving their items'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_vendor_offering_requires_approved_partner
  on public.vendor_gift_offerings;
create trigger trg_vendor_offering_requires_approved_partner
  before insert or update of approved on public.vendor_gift_offerings
  for each row execute function public.vendor_offering_requires_approved_partner();
