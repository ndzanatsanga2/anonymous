-- Espace « Notifications » : les réponses reçues, relues dans les commentaires eux-mêmes. Rien n'est recopié, donc un texte effacé disparaît aussi d'ici.
alter table public.profils add column avis_lus_le timestamptz not null default now();
create function public.reponses_recues(m uuid) returns table (id uuid, pensee uuid, surnom text, quoi text, texte text, cite text, cree_le timestamptz)
language sql stable security definer set search_path = '' as $$
  select r.id, p.id, coalesce(r.nom, public.nom(p.id, r.auteur)), case when x.auteur = m then case p.genre when 'salon' then 'message' else 'commentaire' end else p.genre end,
    left(r.texte, 140), left(case when x.auteur = m then x.texte else p.texte end, 80), r.cree_le
  from (select id from public.reponses where pensee in (select id from public.pensees where auteur = m)
    union select z.id from public.reponses z join public.reponses y on y.id = z.parent where y.auteur = m) l
  join public.reponses r on r.id = l.id join public.pensees p on p.id = r.pensee join public.profils b on b.id = r.auteur left join public.reponses x on x.id = r.parent
  where r.auteur <> m and b.role <> 'ia' and not b.suspendu and r.cree_le > now() - interval '30 days' and public.visible(p.id, m) and not public.bloques(m, r.auteur)
    and not public.cache(r.id) and not exists (select 1 from public.masques k where k.membre = m and k.cible = r.id)
$$;
create function public.mes_avis() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare m uuid := public.membre();
begin
  return coalesce((select jsonb_agg(to_jsonb(a) || jsonb_build_object('nouveau', a.cree_le > (select avis_lus_le from public.profils where id = m)) order by a.cree_le desc)
    from (select * from public.reponses_recues(m) order by cree_le desc limit 50) a), '[]');
end $$;
create function public.avis_lus() returns void language plpgsql security definer set search_path = '' as $$
declare m uuid := public.membre(); begin update public.profils set avis_lus_le = now() where id = m; end $$;
-- Une seule demande régulière : les conversations, le nombre de réponses pas encore vues et la dernière.
create function public.nouveautes() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare m uuid := public.membre(); n int; d jsonb;
begin
  select count(*), (array_agg(to_jsonb(a) order by a.cree_le desc))[1] into n, d from public.reponses_recues(m) a where a.cree_le > (select avis_lus_le from public.profils where id = m);
  return jsonb_build_object('conversations', coalesce((select jsonb_agg(to_jsonb(c)) from public.mes_conversations() c), '[]'), 'avis', n, 'dernier', d);
end $$;
revoke execute on function public.reponses_recues(uuid), public.mes_avis(), public.avis_lus(), public.nouveautes() from public;
grant execute on function public.mes_avis(), public.avis_lus(), public.nouveautes() to appli;
