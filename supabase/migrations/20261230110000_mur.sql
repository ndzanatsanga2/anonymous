-- Étape 2 : mur des pensées. Aucune table n'est lisible directement : tout passe par les fonctions
-- ci-dessous, qui ne renvoient ni identifiant de compte, ni compteur.
create table public.pensees (
  id uuid primary key default gen_random_uuid(),
  auteur uuid not null references public.profils on delete cascade,
  sujet text not null check (sujet in ('sport','politique','humour','musique','relations','travail','croyances')),
  texte text not null check (char_length(texte) between 1 and 280),
  cree_le timestamptz not null default now()
);
create index pensees_date on public.pensees (cree_le desc);
create index pensees_auteur on public.pensees (auteur);

create table public.reponses (
  id uuid primary key default gen_random_uuid(),
  pensee uuid not null references public.pensees on delete cascade,
  auteur uuid not null references public.profils on delete cascade,
  texte text not null check (char_length(texte) between 1 and 280),
  cree_le timestamptz not null default now()
);
create index reponses_pensee on public.reponses (pensee, cree_le);
create index reponses_auteur on public.reponses (auteur);

create table public.masques (
  membre uuid not null references public.profils on delete cascade,
  cible uuid not null,
  primary key (membre, cible)
);

-- La copie reste même si le contenu ou le compte est supprimé.
create table public.signalements (
  id uuid primary key default gen_random_uuid(),
  par uuid references public.profils on delete set null,
  vise uuid references public.profils on delete set null,
  cible uuid not null,
  origine text not null check (origine in ('pensee','reponse','conversation')),
  motif text not null check (motif in ('insultes','argent','contacts','mineur','danger')),
  copie text not null,
  etat text not null default 'a_traiter',
  cree_le timestamptz not null default now(),
  unique (par, cible)
);
create index signalements_cible on public.signalements (cible);
create index signalements_vise on public.signalements (vise);

alter table public.pensees enable row level security;
alter table public.reponses enable row level security;
alter table public.masques enable row level security;
alter table public.signalements enable row level security;
revoke all on public.pensees, public.reponses, public.masques, public.signalements from anon, authenticated;
grant all on public.pensees, public.reponses, public.masques, public.signalements to service_role;

-- Outils internes
create function public.membre() returns uuid language plpgsql stable security definer set search_path = '' as $$
declare v uuid;
begin
  select id into v from public.profils where id = (select auth.uid());
  if v is null then raise exception 'Reconnecte-toi.'; end if;
  return v;
end $$;

create function public.freiner(p_membre uuid, p_action text, p_max int, p_secondes int, p_message text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.limiter(p_membre::text, p_action, p_max, p_secondes) then raise exception '%', p_message; end if;
end $$;

-- Retire les caractères invisibles et les lignes vides en trop.
create function public.nettoyer(p_texte text) returns text language plpgsql immutable set search_path = '' as $$
declare v text;
begin
  v := regexp_replace(coalesce(p_texte, ''), '[\u0001-\u0008\u000B-\u001F\u007F-\u009F\u00AD\u200B-\u200F\u2028-\u202E\u2060-\u206F\uFEFF]', '', 'g');
  v := btrim(regexp_replace(v, '\s*\n\s*\n\s*', E'\n\n', 'g'), E' \n\t\u00A0');
  if v = '' then raise exception 'Écris quelque chose.'; end if;
  if char_length(v) > 280 then raise exception 'Ton texte dépasse 280 caractères.'; end if;
  return v;
end $$;

-- Écrire
create function public.publier(p_sujet text, p_texte text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare m uuid := public.membre(); t text := public.nettoyer(p_texte); v uuid;
begin
  perform public.freiner(m, 'pensee', 3, 86400, 'Tu as publié tes 3 pensées du jour. Reviens demain.');
  insert into public.pensees (auteur, sujet, texte) values (m, p_sujet, t) returning id into v;
  return v;
end $$;

create function public.repondre(p_pensee uuid, p_texte text) returns void
language plpgsql security definer set search_path = '' as $$
declare m uuid := public.membre(); t text := public.nettoyer(p_texte);
begin
  if not exists (select 1 from public.pensees where id = p_pensee) then raise exception 'Cette pensée n''existe plus.'; end if;
  perform public.freiner(m, 'reponse_min', 5, 60, 'Doucement. Attends une minute avant de répondre encore.');
  perform public.freiner(m, 'reponse_jour', 100, 86400, 'Tu as beaucoup répondu aujourd''hui. Reviens demain.');
  insert into public.reponses (pensee, auteur, texte) values (p_pensee, m, t);
end $$;

create function public.supprimer(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare m uuid := public.membre();
begin
  delete from public.pensees where id = p_id and auteur = m;
  if found then return; end if;
  delete from public.reponses where id = p_id and auteur = m;
  if not found then raise exception 'Suppression impossible.'; end if;
end $$;

create function public.masquer(p_id uuid, p_actif boolean default true) returns void
language plpgsql security definer set search_path = '' as $$
declare m uuid := public.membre();
begin
  if not p_actif then delete from public.masques where membre = m and cible = p_id; return; end if;
  if not exists (select 1 from public.pensees where id = p_id union all select 1 from public.reponses where id = p_id) then return; end if;
  insert into public.masques values (m, p_id) on conflict do nothing;
end $$;

create function public.signaler(p_id uuid, p_motif text) returns void
language plpgsql security definer set search_path = '' as $$
declare m uuid := public.membre(); c record;
begin
  select * into c from (
    select 'pensee' as origine, auteur, texte from public.pensees where id = p_id
    union all select 'reponse', auteur, texte from public.reponses where id = p_id) x;
  if not found then raise exception 'Ce texte n''existe plus.'; end if;
  if c.auteur = m then raise exception 'Tu ne peux pas signaler ton propre texte.'; end if;
  perform public.freiner(m, 'signalement', 20, 86400, 'Tu as envoyé beaucoup de signalements aujourd''hui. Reviens demain.');
  insert into public.signalements (par, vise, cible, origine, motif, copie)
  values (m, c.auteur, p_id, c.origine, p_motif, c.texte) on conflict (par, cible) do nothing;
  insert into public.masques values (m, p_id) on conflict do nothing;
end $$;

-- Lire. p_sujet : null = mes sujets, « tout », ou un sujet précis.
-- L'ordre suit la fraîcheur, avec un bonus discret pour les échanges entre personnes différentes
-- et un malus pour les signalements. Ces signaux ne sortent jamais de la base.
create function public.mur(p_sujet text default null, p_page int default 0)
returns table (id uuid, surnom text, sujet text, texte text, cree_le timestamptz, a_moi boolean)
language plpgsql stable security definer set search_path = '' as $$
declare m uuid := public.membre();
begin
  return query
  select p.id, a.surnom, p.sujet, p.texte, date_trunc('minute', p.cree_le), p.auteur = m
  from public.pensees p join public.profils a on a.id = p.auteur
  where p.cree_le > now() - interval '60 days'
    and (p_sujet = 'tout' or p.sujet = p_sujet
      or p_sujet is null and (p.auteur = m or p.sujet = any (select unnest(x.sujets) from public.profils x where x.id = m)))
    and not exists (select 1 from public.masques k where k.membre = m and k.cible = p.id)
  order by p.cree_le
    + interval '3 hours' * least((select count(distinct r.auteur) from public.reponses r where r.pensee = p.id and r.auteur <> p.auteur), 5)
    - interval '6 hours' * least((select count(*) from public.signalements s where s.cible = p.id), 8) desc, p.id
  limit 20 offset 20 * least(greatest(coalesce(p_page, 0), 0), 50);
end $$;

create function public.lire_pensee(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare m uuid := public.membre(); v jsonb;
begin
  select jsonb_build_object('id', p.id, 'surnom', a.surnom, 'sujet', p.sujet, 'texte', p.texte,
    'cree_le', date_trunc('minute', p.cree_le), 'a_moi', p.auteur = m, 'reponses', coalesce((
      select jsonb_agg(jsonb_build_object('id', r.id, 'surnom', r.surnom, 'texte', r.texte, 'a_moi', r.auteur = m) order by r.cree_le, r.id)
      from (select r.*, b.surnom from public.reponses r join public.profils b on b.id = r.auteur
        where r.pensee = p.id and not exists (select 1 from public.masques k where k.membre = m and k.cible = r.id)
        order by r.cree_le desc limit 200) r), '[]'))
  into v from public.pensees p join public.profils a on a.id = p.auteur
  where p.id = p_id and not exists (select 1 from public.masques k where k.membre = m and k.cible = p.id);
  return v;
end $$;

revoke execute on function public.membre, public.freiner, public.nettoyer, public.publier, public.repondre, public.supprimer,
  public.masquer, public.signaler, public.mur, public.lire_pensee from public, anon, authenticated;
grant execute on function public.publier, public.repondre, public.supprimer, public.masquer, public.signaler,
  public.mur, public.lire_pensee to authenticated;
