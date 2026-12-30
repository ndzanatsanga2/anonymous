-- Étape 1 : comptes. L'application se connecte à la base puis prend le rôle « appli »,
-- qui ne peut lire aucune table : il a seulement le droit d'appeler certaines fonctions.
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'appli') then create role appli nologin; end if;
end $$;
grant appli to current_user;
revoke create on schema public from public;
grant usage on schema public to appli;
alter default privileges revoke execute on functions from public;

-- Compte de la personne connectée, fixé par le serveur au début de chaque requête.
create function public.uid() returns uuid language sql stable set search_path = '' as
$$ select nullif(current_setting('app.membre', true), '')::uuid $$;

create table public.profils (
  id uuid primary key default gen_random_uuid(),
  surnom text not null check (surnom ~ '^[A-Za-z0-9_À-ÖØ-öø-ÿ]{3,20}$'),
  sujets text[] not null default '{}'
    check (sujets <@ array['sport','politique','humour','musique','relations','travail','croyances'] and cardinality(sujets) <= 7),
  role text not null default 'membre' check (role in ('membre','moderateur')),
  age_confirme_le timestamptz not null default now(),
  cree_le timestamptz not null default now()
);
create unique index profils_surnom_unique on public.profils (lower(surnom));

-- Empreintes du mot de passe (scrypt, avec sel) et du code de secours. Jamais les valeurs.
create table public.identifiants (
  id uuid primary key references public.profils on delete cascade,
  mdp text not null,
  code text not null unique
);
create table public.sessions (
  empreinte text primary key,
  membre uuid not null references public.profils on delete cascade,
  expire timestamptz not null default now() + interval '60 days'
);
create index sessions_membre on public.sessions (membre);

-- Compteurs de limitation. « cle » est une empreinte ou un identifiant de compte.
create table public.limites (
  cle text not null, action text not null, debut timestamptz not null, n int not null default 1,
  primary key (cle, action, debut)
);
create index limites_debut on public.limites (debut);

-- RLS activée sans aucune règle : tout accès direct est refusé.
alter table public.profils enable row level security;
alter table public.identifiants enable row level security;
alter table public.sessions enable row level security;
alter table public.limites enable row level security;

-- Vrai si l'action reste permise dans la période en cours.
create function public.limiter(p_cle text, p_action text, p_max int, p_secondes int) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v int;
begin
  insert into public.limites as l (cle, action, debut)
  values (p_cle, p_action, to_timestamp(floor(extract(epoch from now()) / p_secondes) * p_secondes))
  on conflict (cle, action, debut) do update set n = l.n + 1
  returning n into v;
  return v <= p_max;
end $$;

create function public.creer_compte(p_surnom text, p_mdp text, p_code text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  insert into public.profils (surnom) values (p_surnom) returning id into v;
  insert into public.identifiants values (v, p_mdp, p_code);
  return v;
end $$;

create function public.choisir_sujets(p_sujets text[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(cardinality(p_sujets), 0) = 0 then raise exception 'Choisis au moins un sujet.'; end if;
  update public.profils set sujets = array(select distinct unnest(p_sujets)) where id = public.uid();
  if not found then raise exception 'Reconnecte-toi.'; end if;
end $$;
grant execute on function public.choisir_sujets to appli;
