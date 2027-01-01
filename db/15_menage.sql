-- Les conversations n'ont plus de surnom tiré au hasard : rien à oublier à leur fin.
drop trigger oublier on public.conversations;

-- Efface aussi les « masqués » dont le texte a disparu.
create or replace function public.menage() returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.conversations set finie_le = fin where finie_le is null and fin <= now();
  delete from public.conversations where finie_le < now() - interval '24 hours';
  delete from public.pensees where expire < now();
  delete from public.reponses r using public.pensees p where p.id = r.pensee and p.genre = 'salon' and r.cree_le < now() - interval '7 days';
  delete from public.masques k where not exists (select 1 from public.pensees where id = k.cible) and not exists (select 1 from public.reponses where id = k.cible);
  delete from public.attente where vu_le < now() - interval '1 minute';
  delete from public.signalements where traite_le < now() - interval '90 days';
  delete from public.sessions where expire < now();
  delete from public.limites where debut < now() - interval '2 days';
end $$;

-- Un modérateur n'est pas prévenu d'un signalement qui le vise : il ne peut pas le traiter.
create or replace function public.a_prevenir(p_action text, p_id uuid, p_membre uuid) returns table (adresse text, p256dh text, auth text)
language sql stable security definer set search_path = '' as $$
  select d.adresse, d.p256dh, d.auth from public.appareils d
  join public.sessions s on s.empreinte = d.session and s.expire > now()
  join public.profils p on p.id = d.membre and not p.suspendu
  where d.membre <> p_membre and case p_action
    when 'ecrire' then d.membre in (select case when c.a = p_membre then c.b else c.a end from public.conversations c where c.id = p_id and p_membre in (c.a, c.b))
    when 'repondre' then d.membre = (select t.auteur from public.pensees t where t.id = p_id)
    when 'repondre_a' then d.membre = (select r.auteur from public.reponses r join public.pensees t on t.id = r.pensee where r.id = p_id and r.auteur <> t.auteur)
    when 'moi_aussi' then d.membre = (select t.auteur from public.pensees t where t.id = p_id)
    when 'signaler' then p.role = 'moderateur' and d.membre is distinct from public.personne(p_id, p_membre)
    else false end
$$;
