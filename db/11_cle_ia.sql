-- La clé de l'IA est dans « reglages », que l'application ne peut pas lire. Sans clé, Bulle n'est pas proposée.
create or replace function public.moi() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('surnom', surnom, 'sujets', sujets, 'role', role, 'suspendu', suspendu, 'a_avertir', a_avertir, 'a_accepter', conditions_le is null,
    'ia', exists (select 1 from public.reglages where cle = 'ia') and exists (select 1 from public.profils b where b.role = 'ia' and not b.suspendu and not public.bloques(public.uid(), b.id)))
  from public.profils where id = public.uid()
$$;
-- Bulle s'allume et s'éteint à part : elle n'est pas un compte suspendu comme les autres.
create or replace function public.suspendus() returns table (surnom text) language plpgsql stable security definer set search_path = '' as $$
begin perform public.moderateur(); return query select p.surnom from public.profils p where p.suspendu and p.role <> 'ia' order by 1; end $$;
