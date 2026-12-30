-- Date d'acceptation des conditions d'utilisation. Vide pour les comptes créés avant leur publication.
alter table public.profils add column conditions_le timestamptz;
alter table public.profils alter column conditions_le set default now();
create function public.accepter_conditions() returns void language sql security definer set search_path = '' as $$
  update public.profils set conditions_le = now() where id = public.uid() and conditions_le is null
$$;
create or replace function public.moi() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('surnom', surnom, 'sujets', sujets, 'role', role, 'suspendu', suspendu, 'a_avertir', a_avertir, 'a_accepter', conditions_le is null)
  from public.profils where id = public.uid()
$$;
revoke execute on function public.accepter_conditions from public;
grant execute on function public.accepter_conditions to appli;
