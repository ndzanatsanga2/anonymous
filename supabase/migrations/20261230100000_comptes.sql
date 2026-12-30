-- Étape 1 : comptes. Rien n'est ouvert par défaut aux clés publiques.
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges revoke execute on functions from public;
alter default privileges in schema public revoke execute on functions from anon, authenticated;

create table public.profils (
  id uuid primary key references auth.users on delete cascade,
  surnom text not null check (surnom ~ '^[A-Za-z0-9_À-ÖØ-öø-ÿ]{3,20}$'),
  sujets text[] not null default '{}'
    check (sujets <@ array['sport','politique','humour','musique','relations','travail','croyances'] and cardinality(sujets) <= 7),
  role text not null default 'membre' check (role in ('membre','moderateur')),
  age_confirme_le timestamptz not null default now(),
  cree_le timestamptz not null default now()
);
create unique index profils_surnom_unique on public.profils (lower(surnom));

-- Empreinte du code de secours, jamais le code lui-même.
create table public.secours (
  id uuid primary key references public.profils on delete cascade,
  empreinte text not null
);

-- Compteurs de limitation. « cle » est une empreinte ou un identifiant de compte.
create table public.limites (
  cle text not null, action text not null, debut timestamptz not null, n int not null default 1,
  primary key (cle, action, debut)
);
create index limites_debut on public.limites (debut);

alter table public.profils enable row level security;
alter table public.secours enable row level security;
alter table public.limites enable row level security;
revoke all on public.profils, public.secours, public.limites from anon, authenticated;
grant all on public.profils, public.secours, public.limites to service_role;

grant select on public.profils to authenticated;
create policy "lire son propre profil" on public.profils for select to authenticated using (id = (select auth.uid()));

-- Vrai si l'action reste permise dans la période en cours.
create function public.limiter(p_cle text, p_action text, p_max int, p_secondes int) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v int;
begin
  delete from public.limites where debut < now() - interval '2 days';
  insert into public.limites as l (cle, action, debut)
  values (p_cle, p_action, to_timestamp(floor(extract(epoch from now()) / p_secondes) * p_secondes))
  on conflict (cle, action, debut) do update set n = l.n + 1
  returning n into v;
  return v <= p_max;
end $$;

create function public.creer_profil(p_id uuid, p_surnom text, p_empreinte text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profils (id, surnom) values (p_id, p_surnom);
  insert into public.secours (id, empreinte) values (p_id, p_empreinte);
end $$;

-- Après une récupération : nouveau code, et toutes les sessions ouvertes sont fermées.
create function public.fermer_sessions(p_id uuid, p_empreinte text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.secours set empreinte = p_empreinte where id = p_id;
  delete from auth.sessions where user_id = p_id;
end $$;

create function public.choisir_sujets(p_sujets text[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(cardinality(p_sujets), 0) = 0 then raise exception 'Choisis au moins un sujet.'; end if;
  update public.profils set sujets = array(select distinct unnest(p_sujets)) where id = (select auth.uid());
  if not found then raise exception 'Compte introuvable.'; end if;
end $$;

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.limiter, public.creer_profil, public.fermer_sessions to service_role;
grant execute on function public.choisir_sujets to authenticated;
