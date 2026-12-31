-- « Tout » ne montre les pensées « Sexe » qu'aux membres qui ont choisi ce sujet (et à leur auteur). Le filtre « Sexe » reste un choix volontaire.
create or replace function public.mur(p_sujet text default null, p_page int default 0)
returns table (id uuid, surnom text, sujet text, texte text, cree_le timestamptz, a_moi boolean)
language plpgsql stable security definer set search_path = '' as $$
declare m uuid := public.membre();
begin
  return query
  select p.id, a.surnom, p.sujet, p.texte, date_trunc('minute', p.cree_le), p.auteur = m
  from public.pensees p join public.profils a on a.id = p.auteur
  where p.cree_le > now() - interval '60 days'
    and (p_sujet = 'tout' and (p.sujet <> 'sexe' or p.auteur = m or exists (select 1 from public.profils x where x.id = m and 'sexe' = any (x.sujets)))
      or p.sujet = p_sujet
      or p_sujet is null and (p.auteur = m or p.sujet = any (select unnest(x.sujets) from public.profils x where x.id = m)))
    and not a.suspendu and not public.bloques(m, p.auteur)
    and not exists (select 1 from public.masques k where k.membre = m and k.cible = p.id)
  order by p.cree_le
    + interval '3 hours' * least((select count(distinct r.auteur) from public.reponses r where r.pensee = p.id and r.auteur <> p.auteur), 5)
    - interval '6 hours' * least((select count(*) from public.signalements s where s.cible = p.id and s.etat <> 'classer'), 8) desc, p.id
  limit 20 offset 20 * least(greatest(coalesce(p_page, 0), 0), 50);
end $$;
