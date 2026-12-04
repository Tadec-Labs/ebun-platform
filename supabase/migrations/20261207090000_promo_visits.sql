-- ------------------------------------------------------------------
-- Promo visits: how many times the claim page was opened, so a promo
-- reads as a funnel (opened -> claimed -> used) for the sponsor and for
-- investors. A page load, not a unique person: a refresh counts again.
-- ------------------------------------------------------------------

alter table public.promos
  add column visits integer not null default 0 check (visits >= 0);

create or replace function public.record_promo_visit(p_token uuid)
returns void
language sql
as $$
  update public.promos set visits = visits + 1 where claim_token = p_token;
$$;

revoke execute on function public.record_promo_visit(uuid) from public, anon, authenticated;
