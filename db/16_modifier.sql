-- Modifier son commentaire. Les autres voient qu'il a été modifié ; un signalement garde la copie d'avant.
alter table public.reponses add column modifie boolean not null default false;

create function public.modifier(p_id uuid, p_texte text) returns text
language plpgsql security definer set search_path = '' as $$
declare m uuid := public.membre(); t text := left(public.masquer_noms(public.masquer_infos(public.nettoyer(p_texte))), 280);
begin
  if not exists (select 1 from public.reponses r where r.id = p_id and r.auteur = m and public.visible(r.pensee, m)) then
    raise exception 'Ce commentaire n''existe plus.'; end if;
  perform public.freiner(m, 'modifier', 30, 3600, 'Tu as beaucoup modifié. Réessaie plus tard.');
  update public.reponses set texte = t, modifie = true where id = p_id and texte <> t;
  return t;
end $$;

-- Renvoie maintenant le commentaire créé, pour que la notification y mène.
drop function public.repondre(uuid, text, uuid);
create function public.repondre(p_pensee uuid, p_texte text, p_a uuid default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v uuid; m uuid := public.membre(); t text := public.masquer_noms(public.masquer_infos(public.nettoyer(p_texte)));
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
  insert into public.reponses (pensee, auteur, texte, parent) values (p_pensee, m, left(t, 280), p_a) returning id into v;
  return v;
end $$;
revoke execute on function public.repondre, public.modifier from public;
grant execute on function public.repondre, public.modifier to appli;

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
      select jsonb_agg(jsonb_build_object('id', r.id, 'surnom', coalesce(r.nom, public.nom(p_id, r.auteur)), 'texte', r.texte, 'a_moi', r.auteur = m, 'ia', r.ia, 'auteur', r.auteur = p.auteur, 'parent', r.parent, 'modifie', r.modifie) order by r.cree_le, r.id)
      from (select r.*, b.role = 'ia' as ia from public.reponses r join public.profils b on b.id = r.auteur
        where r.pensee = p_id and not b.suspendu and not public.bloques(m, r.auteur) and (r.auteur = m or not public.cache(r.id))
          and not exists (select 1 from public.masques k where k.membre = m and k.cible = r.id)
        order by r.cree_le desc limit 200) r), '[]') end);
end $$;
