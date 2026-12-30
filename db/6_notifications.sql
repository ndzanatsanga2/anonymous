-- Notifications sur le téléphone. Un appareil est lié à une session : se déconnecter les arrête.
create table public.appareils (
  adresse text primary key check (length(adresse) <= 1000),
  membre uuid not null references public.profils on delete cascade,
  session text not null references public.sessions on delete cascade,
  p256dh text not null check (p256dh ~ '^[A-Za-z0-9_-]{80,100}$'),
  auth text not null check (auth ~ '^[A-Za-z0-9_-]{16,40}$'),
  cree_le timestamptz not null default now()
);
create index appareils_membre on public.appareils (membre);
create index appareils_session on public.appareils (session);
-- Clés d'envoi, créées par le serveur à la première utilisation.
create table public.reglages (cle text primary key, valeur text not null);
alter table public.appareils enable row level security;
alter table public.reglages enable row level security;

-- Appareils à prévenir après une action de p_membre. Réservée au serveur.
create function public.a_prevenir(p_action text, p_id uuid, p_membre uuid) returns table (adresse text, p256dh text, auth text)
language sql stable security definer set search_path = '' as $$
  select d.adresse, d.p256dh, d.auth from public.appareils d
  join public.sessions s on s.empreinte = d.session and s.expire > now()
  join public.profils p on p.id = d.membre and not p.suspendu
  where d.membre <> p_membre and case p_action
    when 'ecrire' then d.membre in (select case when c.a = p_membre then c.b else c.a end from public.conversations c where c.id = p_id and p_membre in (c.a, c.b))
    when 'repondre' then d.membre = (select t.auteur from public.pensees t where t.id = p_id)
    when 'signaler' then p.role = 'moderateur'
    else false end
$$;
revoke execute on function public.a_prevenir from public;
