-- Répondre à un commentaire précis. Si ce commentaire est supprimé, la réponse reste, sans lien.
alter table public.reponses add column parent uuid references public.reponses on delete set null;
create index reponses_parent on public.reponses (parent) where parent is not null;

drop function public.repondre(uuid, text);
create function public.repondre(p_pensee uuid, p_texte text, p_a uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
declare m uuid := public.membre(); t text := public.masquer_noms(public.masquer_infos(public.nettoyer(p_texte)));
begin
  if not public.visible(p_pensee, m) then raise exception 'Cette pensée n''existe plus.'; end if;
  if p_a is not null and not exists (select 1 from public.reponses r join public.profils b on b.id = r.auteur
    where r.id = p_a and r.pensee = p_pensee and not b.suspendu and not public.bloques(m, r.auteur) and (r.auteur = m or not public.cache(r.id))) then
    raise exception 'Ce commentaire n''existe plus.'; end if;
  if exists (select 1 from public.pensees where id = p_pensee and genre = 'salon') then
    perform public.freiner(m, 'salon_min', 12, 60, 'Doucement. Laisse un peu les autres parler.');
    perform public.freiner(m, 'salon_jour', 500, 86400, 'Tu as beaucoup parlé aujourd''hui. Reviens demain.');
  else
    perform public.freiner(m, 'reponse_min', 5, 60, 'Doucement. Attends une minute avant de répondre encore.');
    perform public.freiner(m, 'reponse_jour', 100, 86400, 'Tu as beaucoup répondu aujourd''hui. Reviens demain.');
  end if;
  insert into public.reponses (pensee, auteur, texte, parent) values (p_pensee, m, left(t, 280), p_a);
end $$;
revoke execute on function public.repondre from public;
grant execute on function public.repondre to appli;

create or replace function public.lire_pensee(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare m uuid := public.membre(); p public.pensees; choisi int; ferme boolean;
begin
  select * into p from public.pensees where id = p_id and public.visible(id, m);
  if p.id is null then return null; end if;
  select choix into choisi from public.votes where pensee = p_id and membre = m;
  ferme := p.genre = 'question' and choisi is null and not exists (select 1 from public.reponses where pensee = p_id and auteur = m);
  return jsonb_build_object('id', p.id, 'surnom', public.nom(p.id, p.auteur), 'sujet', p.sujet, 'texte', p.texte, 'genre', p.genre,
    'cree_le', date_trunc('minute', p.cree_le), 'a_moi', p.auteur = m, 'options', p.options, 'vote', choisi, 'verrou', ferme,
    'resultat', case when choisi is not null or p.auteur = m then public.resultat(p_id) end,
    'echo', exists (select 1 from public.echos where pensee = p_id and membre = m and actif),
    'echos', case when p.auteur = m then (select least(count(*), 2) from public.echos where pensee = p_id and actif) end,
    'reponses', case when ferme then '[]' else coalesce((
      select jsonb_agg(jsonb_build_object('id', r.id, 'surnom', public.nom(p_id, r.auteur), 'texte', r.texte, 'a_moi', r.auteur = m, 'ia', r.ia, 'auteur', r.auteur = p.auteur, 'parent', r.parent) order by r.cree_le, r.id)
      from (select r.*, b.role = 'ia' as ia from public.reponses r join public.profils b on b.id = r.auteur
        where r.pensee = p_id and not b.suspendu and not public.bloques(m, r.auteur) and (r.auteur = m or not public.cache(r.id))
          and not exists (select 1 from public.masques k where k.membre = m and k.cible = r.id)
        order by r.cree_le desc limit 200) r), '[]') end);
end $$;

-- « repondre_a » : l'auteur du commentaire. S'il est aussi l'auteur de la pensée, « repondre » le prévient déjà.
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
    when 'signaler' then p.role = 'moderateur'
    else false end
$$;
