-- ------------------------------------------------------------------
-- Fix: promos.created_by pointed at auth.users, but the API records the
-- staff member's public.users id (as campaigns.created_by does). Every
-- "Create promo" failed the foreign key and showed ops a 500.
-- ------------------------------------------------------------------

alter table public.promos
  drop constraint promos_created_by_fkey;

alter table public.promos
  add constraint promos_created_by_fkey
    foreign key (created_by) references public.users(id);
