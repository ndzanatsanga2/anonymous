-- Compteur de la modération : combien de comptes, combien en ligne. Jamais qui.
-- Une seule heure par membre, la dernière, effacée après 24 heures.
create table public.presences (membre uuid primary key references public.profils on delete cascade, vu_le timestamptz not null default now());
alter table public.presences enable row level security;
create function public.compteurs() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.moderateur();
  return (select jsonb_build_object('comptes', count(*), 'ligne', count(*) filter (where v.vu_le > now() - interval '2 minutes'), 'jour', count(*) filter (where v.vu_le > now() - interval '24 hours'))
    from public.profils p left join public.presences v on v.membre = p.id where p.role in ('membre', 'moderateur'));
end $$;
revoke execute on function public.compteurs() from public;
grant execute on function public.compteurs() to appli;
create or replace function public.menage() returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.conversations set finie_le = fin where finie_le is null and fin <= now();
  delete from public.conversations where finie_le < now() - interval '24 hours';
  delete from public.pensees where expire < now();
  delete from public.reponses r using public.pensees p where p.id = r.pensee and p.genre = 'salon' and r.cree_le < now() - interval '7 days';
  delete from public.masques k where not exists (select 1 from public.pensees where id = k.cible) and not exists (select 1 from public.reponses where id = k.cible);
  delete from public.attente where vu_le < now() - interval '1 minute';
  delete from public.presences where vu_le < now() - interval '24 hours';
  delete from public.signalements where traite_le < now() - interval '90 days';
  delete from public.sessions where expire < now();
  delete from public.limites where debut < now() - interval '2 days';
end $$;
