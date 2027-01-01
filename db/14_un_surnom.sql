-- Un seul surnom partout : celui du compte. Seul l'auteur d'une confession de 21 h signe d'un surnom tiré au hasard.
drop trigger nommer on public.reponses;
drop trigger nommer on public.conversations;

-- Les textes écrits quand l'application promettait un surnom différent par discussion gardent ce surnom,
-- sauf si la personne avait déjà écrit au même endroit sous le surnom de son compte.
alter table public.reponses add column nom text;
update public.reponses r set nom = s.nom from public.pseudos s, public.migrations d
  where d.nom = '12_debats.sql' and s.fil = r.pensee and s.membre = r.auteur and r.cree_le > d.le
    and not exists (select 1 from public.reponses x where x.pensee = r.pensee and x.auteur = r.auteur and x.cree_le <= d.le)
    and not exists (select 1 from public.pensees p where p.id = r.pensee and p.auteur = r.auteur);
delete from public.pseudos s where not exists (select 1 from public.conversations where id = s.fil)
  and not exists (select 1 from public.pensees p, public.migrations d where d.nom = '12_debats.sql' and p.id = s.fil and p.auteur = s.membre and p.cree_le > d.le);

-- Le surnom d'une confession ne doit pas être celui d'un vrai membre.
create or replace function public.nommer(p_fil uuid, p_membre uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v text;
begin
  for i in 1..30 loop
    exit when exists (select 1 from public.pseudos where fil = p_fil and membre = p_membre);
    v := public.surnom_au_hasard() || case when i > 10 then (10 + floor(random() * 90))::int::text else '' end;
    continue when exists (select 1 from public.profils where lower(surnom) = lower(v));
    insert into public.pseudos values (p_fil, p_membre, v) on conflict do nothing;
  end loop;
end $$;
create or replace function public.nommer_apres() returns trigger language plpgsql security definer set search_path = '' as $$
begin if new.genre = 'confession' then perform public.nommer(new.id, new.auteur); end if; return null; end $$;
-- Une confession sans surnom tiré affiche « Anonyme », jamais le surnom du compte.
create or replace function public.nom(p_fil uuid, p_membre uuid) returns text language sql stable security definer set search_path = '' as $$
  select coalesce((select nom from public.pseudos where fil = p_fil and membre = p_membre),
    (select surnom from public.profils where id = p_membre and not exists (select 1 from public.pensees where id = p_fil and auteur = p_membre and genre = 'confession')), 'Anonyme')
$$;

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
      select jsonb_agg(jsonb_build_object('id', r.id, 'surnom', coalesce(r.nom, public.nom(p_id, r.auteur)), 'texte', r.texte, 'a_moi', r.auteur = m, 'ia', r.ia, 'auteur', r.auteur = p.auteur, 'parent', r.parent) order by r.cree_le, r.id)
      from (select r.*, b.role = 'ia' as ia from public.reponses r join public.profils b on b.id = r.auteur
        where r.pensee = p_id and not b.suspendu and not public.bloques(m, r.auteur) and (r.auteur = m or not public.cache(r.id))
          and not exists (select 1 from public.masques k where k.membre = m and k.cible = r.id)
        order by r.cree_le desc limit 200) r), '[]') end);
end $$;

create or replace function public.bloquer(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare m uuid := public.membre(); v uuid := public.personne(p_id, m);
begin
  if v is null then raise exception 'Cette personne n''est plus là.'; end if;
  if v = m then raise exception 'Tu ne peux pas te bloquer.'; end if;
  if exists (select 1 from public.profils where id = v and role = 'systeme') then raise exception 'Ce texte vient de l''application.'; end if;
  insert into public.blocages (membre, vise, nom) values (m, v, coalesce((select r.nom from public.reponses r where r.id = p_id), public.nom(coalesce((select pensee from public.reponses where id = p_id), p_id), v))) on conflict do nothing;
  insert into public.paires values (least(m, v), greatest(m, v)) on conflict do nothing;
  update public.conversations set finie_le = clock_timestamp()
    where finie_le is null and (fin is null or fin > now()) and m in (a, b) and v in (a, b);
end $$;
