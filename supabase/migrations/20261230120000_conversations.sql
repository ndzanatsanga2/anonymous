-- Étape 3 : conversation aléatoire. Tables fermées, tout passe par les fonctions.
create table public.attente (
  membre uuid primary key references public.profils on delete cascade,
  depuis timestamptz not null default now(),
  vu_le timestamptz not null default now()
);

-- etape : 0 = 5 minutes, 1 = 1 heure, 2 = 24 heures, 3 = permanente (fin vide).
create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  a uuid references public.profils on delete set null,
  b uuid references public.profils on delete set null,
  etape int not null default 0 check (etape between 0 and 3),
  fin timestamptz,
  accord_a boolean, accord_b boolean,
  lu_a timestamptz, lu_b timestamptz,
  finie_le timestamptz,
  cree_le timestamptz not null default now(),
  check ((etape = 3) = (fin is null))
);
create index conversations_a on public.conversations (a);
create index conversations_b on public.conversations (b);

create table public.messages (
  n bigint generated always as identity primary key,
  id uuid not null default gen_random_uuid(),
  conversation uuid not null references public.conversations on delete cascade,
  de_a boolean not null,
  texte text not null check (char_length(texte) between 1 and 500),
  cree_le timestamptz not null default clock_timestamp()
);
create index messages_conversation on public.messages (conversation, n desc);

-- Deux personnes ne sont associées qu'une seule fois.
create table public.paires (
  a uuid not null references public.profils on delete cascade,
  b uuid not null references public.profils on delete cascade,
  primary key (a, b), check (a < b)
);
create index paires_b on public.paires (b);

alter table public.attente enable row level security;
alter table public.conversations enable row level security;
alter table public.messages enable row level security;
alter table public.paires enable row level security;
revoke all on public.attente, public.conversations, public.messages, public.paires from anon, authenticated;
grant all on public.attente, public.conversations, public.messages, public.paires to service_role;

-- Temps réel : chacun écoute seulement son propre canal, et personne ne peut y écrire.
-- Le signal ne contient aucun texte ; l'application relit ensuite par les fonctions.
create policy "écouter son propre canal" on realtime.messages for select to authenticated
  using (realtime.messages.extension = 'broadcast' and (select realtime.topic()) = 'moi:' || (select auth.uid())::text);

create function public.prevenir(p_membre uuid, p_conversation uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_membre is not null then
    perform realtime.send(jsonb_build_object('c', p_conversation), 'maj', 'moi:' || p_membre::text, true);
  end if;
end $$;

create function public.duree(p_etape int) returns interval language sql immutable set search_path = '' as
$$ select case p_etape when 0 then interval '5 minutes' when 1 then interval '1 hour' when 2 then interval '24 hours' end $$;
-- Moment où la question « continuer ? » apparaît, avant la fin.
create function public.avant_fin(p_etape int) returns interval language sql immutable set search_path = '' as
$$ select case p_etape when 0 then interval '1 minute' when 1 then interval '10 minutes' when 2 then interval '2 hours' end $$;

create function public.nettoyer(p_texte text, p_max int) returns text language plpgsql immutable set search_path = '' as $$
declare v text;
begin
  v := regexp_replace(coalesce(p_texte, ''), '[\u0001-\u0008\u000B-\u001F\u007F-\u009F\u00AD\u200B-\u200F\u2028-\u202E\u2060-\u206F\uFEFF]', '', 'g');
  v := btrim(regexp_replace(v, '\s*\n\s*\n\s*', E'\n\n', 'g'), E' \n\t\u00A0');
  if v = '' then raise exception 'Écris quelque chose.'; end if;
  if char_length(v) > p_max then raise exception 'Ton texte dépasse % caractères.', p_max; end if;
  return v;
end $$;
create or replace function public.nettoyer(p_texte text) returns text language sql immutable set search_path = '' as
$$ select public.nettoyer(p_texte, 280) $$;

-- Renvoie la conversation si elle est à cette personne et encore en cours, en la verrouillant.
create function public.en_cours(p_id uuid, p_membre uuid) returns public.conversations
language plpgsql security definer set search_path = '' as $$
declare c public.conversations;
begin
  select * into c from public.conversations where id = p_id and p_membre in (a, b) for update;
  if c.id is null or c.finie_le is not null or c.fin <= clock_timestamp() then
    raise exception 'Cette conversation est terminée.';
  end if;
  return c;
end $$;

-- Appelée toutes les quelques secondes pendant l'attente. Renvoie la conversation trouvée, sinon null.
create function public.chercher() returns uuid
language plpgsql security definer set search_path = '' as $$
declare m uuid := public.membre(); autre uuid; v uuid;
begin
  perform pg_advisory_xact_lock(7301); -- une association à la fois
  select id into v from public.conversations
    where m in (a, b) and etape = 0 and finie_le is null and fin > now() order by cree_le desc limit 1;
  if v is not null then delete from public.attente where membre = m; return v; end if;
  if (select count(*) from public.conversations where m in (a, b) and cree_le > now() - interval '1 hour') >= 12 then
    delete from public.attente where membre = m;
    raise exception 'Tu as fait beaucoup de rencontres. Reviens dans une heure.';
  end if;
  select t.membre into autre from public.attente t
    where t.membre <> m and t.vu_le > now() - interval '12 seconds'
      and not exists (select 1 from public.paires p where p.a = least(t.membre, m) and p.b = greatest(t.membre, m))
    order by t.depuis limit 1;
  if autre is null then
    insert into public.attente as t (membre) values (m)
      on conflict (membre) do update set vu_le = now(),
        depuis = case when t.vu_le < now() - interval '1 minute' then now() else t.depuis end;
    return null;
  end if;
  delete from public.attente where membre in (m, autre);
  insert into public.paires values (least(autre, m), greatest(autre, m));
  insert into public.conversations (a, b, fin) values (autre, m, now() + public.duree(0)) returning id into v;
  perform public.prevenir(autre, v);
  return v;
end $$;

create function public.arreter_recherche() returns void
language plpgsql security definer set search_path = '' as $$
begin delete from public.attente where membre = public.membre(); end $$;

create function public.ecrire(p_id uuid, p_texte text) returns void
language plpgsql security definer set search_path = '' as $$
declare m uuid := public.membre(); t text := public.nettoyer(p_texte, 500); c public.conversations := public.en_cours(p_id, m);
begin
  perform public.freiner(m, 'message_min', 20, 60, 'Doucement. Attends un instant avant d''écrire encore.');
  perform public.freiner(m, 'message_jour', 2000, 86400, 'Tu as beaucoup écrit aujourd''hui. Reviens demain.');
  insert into public.messages (conversation, de_a, texte) values (p_id, c.a = m, t);
  perform public.prevenir(case when c.a = m then c.b else c.a end, p_id);
end $$;

-- L'autre n'est prévenu que si les deux ont dit oui : un refus ou un silence ne se voit pas.
create function public.decider(p_id uuid, p_oui boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare m uuid := public.membre(); c public.conversations := public.en_cours(p_id, m);
begin
  if c.etape = 3 then raise exception 'Cette conversation est déjà permanente.'; end if;
  if c.fin - clock_timestamp() > public.avant_fin(c.etape) then raise exception 'La question viendra un peu avant la fin.'; end if;
  if c.a = m then c.accord_a := coalesce(p_oui, false); else c.accord_b := coalesce(p_oui, false); end if;
  if c.accord_a and c.accord_b then
    update public.conversations set etape = c.etape + 1, fin = clock_timestamp() + public.duree(c.etape + 1), accord_a = null, accord_b = null where id = p_id;
    perform public.prevenir(c.a, p_id); perform public.prevenir(c.b, p_id);
  else
    update public.conversations set accord_a = c.accord_a, accord_b = c.accord_b where id = p_id;
  end if;
end $$;

create function public.quitter(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare m uuid := public.membre(); c public.conversations := public.en_cours(p_id, m);
begin
  update public.conversations set finie_le = clock_timestamp() where id = p_id;
  perform public.prevenir(case when c.a = m then c.b else c.a end, p_id);
end $$;

-- Null si la conversation est finie, inconnue, ou à d'autres.
create function public.lire_conversation(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m uuid := public.membre(); c public.conversations;
begin
  select * into c from public.conversations
    where id = p_id and m in (a, b) and finie_le is null and (fin is null or fin > now());
  if c.id is null then return null; end if;
  if c.a = m then update public.conversations set lu_a = clock_timestamp() where id = p_id;
  else update public.conversations set lu_b = clock_timestamp() where id = p_id; end if;
  return jsonb_build_object('id', c.id, 'etape', c.etape, 'fin', c.fin, 'maintenant', clock_timestamp(),
    'surnom', (select surnom from public.profils where id = case when c.a = m then c.b else c.a end),
    'mon_accord', case when c.a = m then c.accord_a else c.accord_b end,
    'messages', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'moi', x.de_a = (c.a = m), 'texte', x.texte) order by x.n)
      from (select * from public.messages where conversation = p_id order by n desc limit 200) x), '[]'));
end $$;

create function public.mes_conversations()
returns table (id uuid, surnom text, etape int, fin timestamptz, maintenant timestamptz, apercu text, nouveau boolean)
language plpgsql stable security definer set search_path = '' as $$
declare m uuid := public.membre();
begin
  return query
  select c.id, p.surnom, c.etape, c.fin, now(), left(d.texte, 80),
    coalesce(d.de_a <> (c.a = m) and d.cree_le > coalesce(case when c.a = m then c.lu_a else c.lu_b end, '-infinity'), false)
  from public.conversations c
  join public.profils p on p.id = case when c.a = m then c.b else c.a end
  left join lateral (select * from public.messages x where x.conversation = c.id order by x.n desc limit 1) d on true
  where m in (c.a, c.b) and c.finie_le is null and (c.fin is null or c.fin > now())
  order by coalesce(d.cree_le, c.cree_le) desc limit 200;
end $$;

-- Un compte supprimé met fin à ses conversations.
create function public.avant_suppression() returns trigger
language plpgsql security definer set search_path = '' as $$
declare c record;
begin
  for c in update public.conversations set finie_le = now()
    where old.id in (a, b) and finie_le is null returning id, a, b
  loop perform public.prevenir(case when c.a = old.id then c.b else c.a end, c.id); end loop;
  return old;
end $$;
create trigger avant_suppression before delete on public.profils for each row execute function public.avant_suppression();

-- Chaque minute : ferme ce qui est arrivé à terme, efface ce qui est fini depuis 24 heures.
create function public.menage() returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.conversations set finie_le = fin where finie_le is null and fin <= now();
  delete from public.conversations where finie_le < now() - interval '24 hours';
  delete from public.attente where vu_le < now() - interval '1 minute';
end $$;
create extension if not exists pg_cron;
select cron.schedule('menage', '* * * * *', 'select public.menage()');

revoke execute on function public.prevenir, public.duree, public.avant_fin, public.nettoyer(text), public.nettoyer(text, int), public.en_cours,
  public.chercher, public.arreter_recherche, public.ecrire, public.decider, public.quitter, public.lire_conversation,
  public.mes_conversations, public.avant_suppression, public.menage from public, anon, authenticated;
grant execute on function public.chercher, public.arreter_recherche, public.ecrire, public.decider, public.quitter,
  public.lire_conversation, public.mes_conversations to authenticated;
grant execute on function public.menage to service_role;
