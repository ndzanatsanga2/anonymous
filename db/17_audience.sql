-- Le mur met en avant ce qui fait réagir le plus de personnes, sans enterrer le récent : chaque doublement de l'audience vaut 6 heures.
-- Chaque personne compte une fois, Bulle ne compte pas. Ce que le membre a déjà commenté ou voté descend. Sa pensée toute neuve reste en tête 15 minutes.
create or replace function public.mur(p_sujet text default null, p_page int default 0)
returns table (id uuid, surnom text, sujet text, texte text, cree_le timestamptz, a_moi boolean, genre text, options text[], vote int, resultat int[])
language plpgsql stable security definer set search_path = '' as $$
declare m uuid := public.membre(); gouts jsonb;
begin
  -- Sujets où la personne vote et commente le plus : de 1 à 3.
  select jsonb_object_agg(z.sujet, z.n) into gouts from (
    select p.sujet, least(count(*), 3) as n from (select v.pensee from public.votes v where v.membre = m union all select r.pensee from public.reponses r where r.auteur = m) y
    join public.pensees p on p.id = y.pensee where p.auteur <> m and p.genre in ('pensee', 'sondage') group by p.sujet) z;
  return query
  select x.*, v.choix, case when x.genre = 'sondage' and (v.choix is not null or x.a_moi) then public.resultat(x.id) end from (
    select p.id, public.nom(p.id, p.auteur), p.sujet, p.texte, date_trunc('minute', p.cree_le), p.auteur = m as a_moi, p.genre, case when p.genre = 'sondage' then p.options end
    from public.pensees p join public.profils a on a.id = p.auteur
    where p.cree_le > now() - interval '60 days'
      and case when p_sujet = '21h' then p.genre = 'confession' and p.expire > now() else p.genre in ('pensee', 'sondage')
        and (p_sujet = 'tout' and (p.sujet <> 'sexe' or p.auteur = m or exists (select 1 from public.profils x where x.id = m and 'sexe' = any (x.sujets)))
          or p.sujet = p_sujet
          or p_sujet is null and (p.auteur = m or p.sujet = any (select unnest(x.sujets) from public.profils x where x.id = m))) end
      and not a.suspendu and not public.bloques(m, p.auteur) and (p.auteur = m or not public.cache(p.id))
      and not exists (select 1 from public.masques k where k.membre = m and k.cible = p.id)
    order by p.auteur = m and p.cree_le > now() - interval '15 minutes' desc, p.cree_le
      + interval '6 hours' * ln(1 + 3 * (select count(distinct r.auteur) from public.reponses r join public.profils b on b.id = r.auteur where r.pensee = p.id and r.auteur <> p.auteur and b.role <> 'ia')
        + 2 * (select count(*) from public.echos e where e.pensee = p.id and e.actif)
        + (select count(*) from public.votes w where w.pensee = p.id and w.membre <> p.auteur)) / ln(2)
      + case when p_sujet is null then interval '2 hours' * coalesce((gouts ->> p.sujet)::int, 0) else interval '0' end
      - case when p.auteur <> m and (exists (select 1 from public.votes w where w.pensee = p.id and w.membre = m) or exists (select 1 from public.reponses r where r.pensee = p.id and r.auteur = m)) then interval '12 hours' else interval '0' end
      - interval '6 hours' * least((select count(*) from public.signalements s where s.cible = p.id and s.etat <> 'classer'), 8) desc, p.id
    limit 20 offset 20 * least(greatest(coalesce(p_page, 0), 0), 50)) x
  left join public.votes v on v.pensee = x.id and v.membre = m;
end $$;

-- Les chiffres d'un membre sur sa propre activité. Lui seul peut les lire ; jamais de surnom.
create function public.mes_chiffres() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare m uuid := public.membre(); j date := (now() at time zone 'Africa/Douala')::date;
begin
  return (with miens as materialized (
      select p.* from public.pensees p where p.auteur = m and p.genre in ('pensee', 'sondage', 'confession') and (p.expire is null or p.expire > now())),
    recus as materialized ( -- sous ses pensées, ou en réponse à ses commentaires ailleurs
      select r.pensee, r.auteur, r.cree_le, r.pensee in (select id from miens) as chez_moi
      from public.reponses r join public.profils b on b.id = r.auteur
      where r.auteur <> m and b.role <> 'ia' and not b.suspendu and not public.bloques(m, r.auteur) and not public.cache(r.id)
        and (r.pensee in (select id from miens) or r.parent in (select c.id from public.reponses c where c.auteur = m))),
    votes as materialized (select v.pensee, v.membre from public.votes v join miens on miens.id = v.pensee where v.membre <> m),
    echos as materialized (select e.pensee, e.membre from public.echos e join miens on miens.id = e.pensee where e.actif),
    notes as (select p.id, p.texte, p.genre, p.cree_le,
        (select count(*) from recus r where r.pensee = p.id) as commentaires, (select count(*) from votes v where v.pensee = p.id) as votes, (select count(*) from echos e where e.pensee = p.id) as echos,
        (select count(*) from (select r.auteur from recus r where r.pensee = p.id union select v.membre from votes v where v.pensee = p.id union select e.membre from echos e where e.pensee = p.id) g) as gens
      from miens p)
    select jsonb_build_object(
      'gens', (select count(*) from (select auteur from recus union select membre from votes union select membre from echos) g),
      'recus', jsonb_build_object('commentaires', (select count(*) from recus where chez_moi), 'reponses', (select count(*) from recus where not chez_moi),
        'votes', (select count(*) from votes), 'echos', (select count(*) from echos)),
      'jours', (select jsonb_agg(jsonb_build_object('jour', d.jour, 'n', (select count(*) from recus where (recus.cree_le at time zone 'Africa/Douala')::date = d.jour)) order by d.jour)
        from (select j - k as jour from generate_series(0, 6) k) d),
      'top', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'texte', left(t.texte, 90), 'genre', t.genre, 'commentaires', t.commentaires, 'votes', t.votes, 'echos', t.echos) order by t.gens desc, t.commentaires desc, t.cree_le desc)
        from (select * from notes where gens > 0 order by gens desc, commentaires desc, cree_le desc limit 3) t), '[]'),
      'faits', jsonb_build_object('pensees', (select count(*) from miens where genre = 'pensee'), 'sondages', (select count(*) from miens where genre = 'sondage'), 'confessions', (select count(*) from miens where genre = 'confession'),
        'commentaires', (select count(*) from public.reponses r join public.pensees p on p.id = r.pensee where r.auteur = m and p.genre <> 'salon'),
        'salons', (select count(*) from public.reponses r join public.pensees p on p.id = r.pensee where r.auteur = m and p.genre = 'salon'),
        'votes', (select count(*) from public.votes v where v.membre = m), 'echos', (select count(*) from public.echos e where e.membre = m and e.actif),
        'rencontres', (select count(*) from public.paires where a = m or b = m))));
end $$;
revoke execute on function public.mes_chiffres from public;
grant execute on function public.mes_chiffres to appli;
