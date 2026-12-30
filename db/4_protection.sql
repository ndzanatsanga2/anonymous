-- Étape 4 : filtre, blocage, signalement, modération.

alter table public.profils add column suspendu boolean not null default false,
  add column avertissements int not null default 0, add column a_avertir boolean not null default false;
alter table public.signalements add column traite_par uuid references public.profils on delete set null, add column traite_le timestamptz;

create table public.blocages (
  id uuid primary key default gen_random_uuid(),
  membre uuid not null references public.profils on delete cascade,
  vise uuid not null references public.profils on delete cascade,
  cree_le timestamptz not null default now(),
  unique (membre, vise), check (membre <> vise)
);
create index blocages_vise on public.blocages (vise);
-- Essais de partage d'informations personnelles dans une conversation.
create table public.essais (
  conversation uuid not null references public.conversations on delete cascade,
  de_a boolean not null, cree_le timestamptz not null default now()
);
create index essais_conversation on public.essais (conversation);
alter table public.blocages enable row level security;
alter table public.essais enable row level security;

-- Un compte suspendu ne peut plus rien appeler.
create or replace function public.membre() returns uuid language plpgsql stable security definer set search_path = '' as $$
declare v public.profils;
begin
  select * into v from public.profils where id = public.uid();
  if v.id is null then raise exception 'Reconnecte-toi.'; end if;
  if v.suspendu then raise exception 'Ton compte est suspendu.'; end if;
  return v.id;
end $$;
create function public.bloques(x uuid, y uuid) returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.blocages where membre = x and vise = y or membre = y and vise = x) $$;

-- ---------- Filtre ----------
create function public.masquer_suite(p_texte text) returns text language plpgsql immutable set search_path = '' as $$
-- Suites de 8 chiffres ou plus, sauf montants, dates et années.
declare t text := p_texte; motif constant text := '\+?\d(?:[\s.,_/()*\-\uFE0F\u20E3]*[\doO]){7,}'; pos int := 1; d int; f int; x text;
begin
  loop
    d := regexp_instr(t, motif, pos, 1, 0); exit when d = 0;
    f := regexp_instr(t, motif, pos, 1, 1); x := substr(t, d, f - d);
    if length(regexp_replace(x, '\D', '', 'g')) < 7
      or substr(t, f) ~* '^\s*(f\y|f?cfa\y|francs?\y|euros?\y|€|\$)'
      or x ~ '^\d{1,2}[/.\-]\d{1,2}[/.\-]\d{4}$'
      or x ~ '^((19|20)\d\d[\s,/\-]*)+$' then pos := f;
    else t := substr(t, 1, d - 1) || '*****' || substr(t, f); pos := d + 5; end if;
  end loop;
  return t;
end $$;

create function public.masquer_infos(p_texte text) returns text language plpgsql immutable set search_path = '' as $$
declare
  t text := p_texte; essai int; n text;
  e constant text := '*****';
  r constant text := '(?:whats\s?app|insta(?:gram)?|facebook|fb|tik\s?tok|snap(?:chat)?|telegram|twitter|discord|messenger)';
  c constant text := '(?:z[ée]ro|un|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|\d+)';
begin
  for essai in 1..2 loop
    -- e-mails et identifiants avec @
    t := regexp_replace(t, '\S*\s?@\s?[\w.\-]{2,}', e, 'g');
    t := regexp_replace(t, '[\w.+\-]+\s*(?:\(at\)|\[at\]|\yarobase?\y)\s*[\w\-]+(?:\s*(?:\.|\ypoint\y|\ydot\y)\s*[a-z]{2,})*', e, 'gi');
    -- liens
    t := regexp_replace(t, '(?:https?://|www\.)\S+|\y(?:wa|t|m)\.me\y\S*', e, 'gi');
    t := regexp_replace(t, '\y[\w\-]+(?:\s*\.\s*|\s+(?:point|dot)\s+)(?:com|net|org)\y\S*|\y[\w\-]+\.(?:cm|fr|io|app|link|gg|ly)\y\S*|\y[\w\-]+\s+point\s+(?:cm|fr)\y', e, 'gi');
    -- comptes sociaux
    t := regexp_replace(t, '\y' || r || '\s*[:=]\s*\S+|\y(?:mon|ma)\s+' || r || '\s+(?:c[''’]\s?est|est)\s+\S+|\ysur\s+' || r || '\s*,?\s+\S*[\d_]\S*|\y(?:ajoute|cherche|trouve|[ée]cris|contacte|rejoins|suis)[\s\-]moi\s+sur\s+' || r || '\y(?:\s+\S+)?', e, 'gi');
    -- numéros, en chiffres ou en lettres
    t := public.masquer_suite(t);
    t := regexp_replace(t, '(?:\y' || c || '\y[\s,.\-]*){7,}', e || ' ', 'gi');
    -- lettres ou chiffres séparés un à un
    t := regexp_replace(t, '(^|\s)(?:\w[\s._\-]+){5,}\w(?=\s|$)', '\1' || e, 'g');
    -- adresses
    t := regexp_replace(t, '\y\d+\s*(?:bis|ter)?,?\s*(?:rue|avenue|boulevard|bd|av)\y\.?\s+\S+(?:\s+\S+)?|\ybp\s*:?\s*\d{2,}', e, 'gi');
    t := regexp_replace(t, '\y(?:[Rr]ue|[Aa]venue|[Bb]oulevard|[Qq]uartier|[Rr]ésidence|[Ii]mmeuble)\s+(?:(?:de|du|des|la)\s+|d[''’])*[A-ZÉ][\w\-]+', e, 'g');
    exit when t <> p_texte or essai = 2;
    -- Second passage : chiffres et lettres écrits avec des caractères spéciaux.
    n := normalize(p_texte, NFKC); exit when n = p_texte; t := n;
  end loop;
  if t = n then return p_texte; end if;
  return btrim(t);
end $$;

create or replace function public.publier(p_sujet text, p_texte text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare m uuid := public.membre(); t text := public.masquer_infos(public.nettoyer(p_texte)); v uuid;
begin
  perform public.freiner(m, 'pensee', 3, 86400, 'Tu as publié tes 3 pensées du jour. Reviens demain.');
  insert into public.pensees (auteur, sujet, texte) values (m, p_sujet, left(t, 280)) returning id into v;
  return v;
end $$;

create or replace function public.repondre(p_pensee uuid, p_texte text) returns void
language plpgsql security definer set search_path = '' as $$
declare m uuid := public.membre(); t text := public.masquer_infos(public.nettoyer(p_texte));
begin
  if not exists (select 1 from public.pensees p join public.profils a on a.id = p.auteur
    where p.id = p_pensee and not a.suspendu and not public.bloques(m, p.auteur)) then raise exception 'Cette pensée n''existe plus.'; end if;
  perform public.freiner(m, 'reponse_min', 5, 60, 'Doucement. Attends une minute avant de répondre encore.');
  perform public.freiner(m, 'reponse_jour', 100, 86400, 'Tu as beaucoup répondu aujourd''hui. Reviens demain.');
  insert into public.reponses (pensee, auteur, texte) values (p_pensee, m, left(t, 280));
end $$;

-- Renvoie « ok », « masque » (1er essai), « dernier » (2e) ou « fermee » (3e essai en 24 heures).
drop function public.ecrire(uuid, text);
create function public.ecrire(p_id uuid, p_texte text) returns text
language plpgsql security definer set search_path = '' as $$
declare m uuid := public.membre(); brut text := public.nettoyer(p_texte, 500); c public.conversations := public.en_cours(p_id, m);
  moi boolean := c.a = m; t text := public.masquer_infos(brut);
  suite text; ids bigint[]; k int; etat text := 'ok';
begin
  perform public.freiner(m, 'message_min', 20, 60, 'Doucement. Attends un instant avant d''écrire encore.');
  perform public.freiner(m, 'message_jour', 2000, 86400, 'Tu as beaucoup écrit aujourd''hui. Reviens demain.');
  -- Information coupée en plusieurs messages courts : on relit les derniers ensemble.
  if t = brut and char_length(brut) <= 15 then
    select string_agg(x.texte, ' ' order by x.n), array_agg(x.n) into suite, ids from (
      select z.*, bool_and(char_length(z.texte) <= 15 and z.texte !~ '\*{5}') over (order by z.n desc) as court
      from (select * from public.messages where conversation = p_id and de_a = moi
        and cree_le > clock_timestamp() - interval '10 minutes' order by n desc limit 12) z) x where x.court;
    if suite is not null and public.masquer_infos(suite) = suite and public.masquer_infos(suite || ' ' || brut) <> suite || ' ' || brut then
      t := '*****';
      update public.messages set texte = '*****' where n = any (ids) and texte ~ '\d|^\S$';
    end if;
  end if;
  if t <> brut then
    insert into public.essais (conversation, de_a) values (p_id, moi);
    select count(*) into k from public.essais where conversation = p_id and de_a = moi and cree_le > now() - interval '24 hours';
    if k >= 3 then
      update public.conversations set finie_le = clock_timestamp() where id = p_id;
      return 'fermee';
    end if;
    etat := case k when 1 then 'masque' else 'dernier' end;
  end if;
  insert into public.messages (conversation, de_a, texte) values (p_id, moi, left(t, 500));
  return etat;
end $$;

-- ---------- Blocage ----------
-- Auteur d'un texte, ou l'autre personne d'une conversation (jusqu'à 24 heures après sa fin).
create function public.personne(p_id uuid, p_membre uuid) returns uuid language sql stable security definer set search_path = '' as $$
  select auteur from public.pensees where id = p_id
  union all select auteur from public.reponses where id = p_id
  union all select case when a = p_membre then b else a end from public.conversations
    where id = p_id and p_membre in (a, b) and (coalesce(finie_le, fin) is null or coalesce(finie_le, fin) > now() - interval '24 hours')
$$;

create function public.bloquer(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare m uuid := public.membre(); v uuid := public.personne(p_id, m);
begin
  if v is null then raise exception 'Cette personne n''est plus là.'; end if;
  if v = m then raise exception 'Tu ne peux pas te bloquer.'; end if;
  insert into public.blocages (membre, vise) values (m, v) on conflict do nothing;
  insert into public.paires values (least(m, v), greatest(m, v)) on conflict do nothing;
  update public.conversations set finie_le = clock_timestamp()
    where finie_le is null and (fin is null or fin > now()) and m in (a, b) and v in (a, b);
end $$;
create function public.mes_blocages() returns table (id uuid, surnom text)
language plpgsql stable security definer set search_path = '' as $$
declare m uuid := public.membre();
begin return query select b.id, p.surnom from public.blocages b join public.profils p on p.id = b.vise where b.membre = m order by b.cree_le desc; end $$;
create function public.debloquer(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin delete from public.blocages where id = p_id and membre = public.membre(); end $$;

-- ---------- Lecture du mur : sans les personnes bloquées ou suspendues ----------
create or replace function public.mur(p_sujet text default null, p_page int default 0)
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
    and not a.suspendu and not public.bloques(m, p.auteur)
    and not exists (select 1 from public.masques k where k.membre = m and k.cible = p.id)
  order by p.cree_le
    + interval '3 hours' * least((select count(distinct r.auteur) from public.reponses r where r.pensee = p.id and r.auteur <> p.auteur), 5)
    - interval '6 hours' * least((select count(*) from public.signalements s where s.cible = p.id and s.etat <> 'classer'), 8) desc, p.id
  limit 20 offset 20 * least(greatest(coalesce(p_page, 0), 0), 50);
end $$;

create or replace function public.lire_pensee(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare m uuid := public.membre(); v jsonb;
begin
  select jsonb_build_object('id', p.id, 'surnom', a.surnom, 'sujet', p.sujet, 'texte', p.texte,
    'cree_le', date_trunc('minute', p.cree_le), 'a_moi', p.auteur = m, 'reponses', coalesce((
      select jsonb_agg(jsonb_build_object('id', r.id, 'surnom', r.surnom, 'texte', r.texte, 'a_moi', r.auteur = m) order by r.cree_le, r.id)
      from (select r.*, b.surnom from public.reponses r join public.profils b on b.id = r.auteur
        where r.pensee = p.id and not b.suspendu and not public.bloques(m, r.auteur)
          and not exists (select 1 from public.masques k where k.membre = m and k.cible = r.id)
        order by r.cree_le desc limit 200) r), '[]'))
  into v from public.pensees p join public.profils a on a.id = p.auteur
  where p.id = p_id and not a.suspendu and not public.bloques(m, p.auteur)
    and not exists (select 1 from public.masques k where k.membre = m and k.cible = p.id);
  return v;
end $$;

-- ---------- Signalement ----------
create or replace function public.signaler(p_id uuid, p_motif text) returns void
language plpgsql security definer set search_path = '' as $$
declare m uuid := public.membre(); v uuid; o text; t text; c public.conversations;
begin
  select x.auteur, x.o, x.texte into v, o, t from (
    select auteur, 'pensee' as o, texte from public.pensees where id = p_id
    union all select auteur, 'reponse', texte from public.reponses where id = p_id) x;
  if o is null then
    select * into c from public.conversations
      where id = p_id and m in (a, b) and (coalesce(finie_le, fin) is null or coalesce(finie_le, fin) > now() - interval '24 hours');
    if c.id is null then raise exception 'Il n''y a plus rien à signaler ici.'; end if;
    o := 'conversation'; v := public.personne(p_id, m);
    select string_agg(case when x.de_a = (c.a = m) then 'Auteur du signalement : ' else 'Personne signalée : ' end || x.texte, E'\n' order by x.n) into t
      from (select * from public.messages where conversation = p_id order by n desc limit 50) x;
  end if;
  if v = m then raise exception 'Tu ne peux pas signaler ton propre texte.'; end if;
  perform public.freiner(m, 'signalement', 20, 86400, 'Tu as envoyé beaucoup de signalements aujourd''hui. Reviens demain.');
  insert into public.signalements (par, vise, cible, origine, motif, copie)
  values (m, v, p_id, o, p_motif, coalesce(t, 'Aucun message')) on conflict (par, cible) do nothing;
  if o <> 'conversation' then insert into public.masques values (m, p_id) on conflict do nothing; end if;
end $$;

create function public.conversations_finies() returns table (id uuid, finie_le timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare m uuid := public.membre();
begin
  return query select c.id, date_trunc('minute', coalesce(c.finie_le, c.fin)) from public.conversations c
  where m in (c.a, c.b) and coalesce(c.finie_le, c.fin) between now() - interval '24 hours' and clock_timestamp()
    and not exists (select 1 from public.signalements s where s.par = m and s.cible = c.id)
  order by 2 desc;
end $$;

-- ---------- Modération ----------
create function public.moderateur() returns uuid language plpgsql stable security definer set search_path = '' as $$
declare m uuid := public.membre();
begin
  if not exists (select 1 from public.profils where id = m and role = 'moderateur') then raise exception 'Réservé à la modération.'; end if;
  return m;
end $$;

create function public.a_traiter() returns table (cible uuid, origine text, motifs text[], copie text, surnom text, plusieurs boolean, deja_averti boolean, cree_le timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare m uuid := public.moderateur();
begin
  return query
  select s.cible, min(s.origine), array_agg(distinct s.motif), (array_agg(s.copie order by s.cree_le))[1], min(p.surnom), count(*) > 1,
    coalesce(bool_or(p.avertissements > 0), false), min(s.cree_le)
  from public.signalements s left join public.profils p on p.id = s.vise
  where s.etat = 'a_traiter' and s.vise is distinct from m
  group by s.cible, s.vise
  order by bool_or(s.motif in ('danger', 'mineur')) desc, min(s.cree_le) limit 50;
end $$;

-- classer : rien ; retirer : efface le contenu ; avertir et suspendre : l'effacent aussi.
create function public.traiter(p_cible uuid, p_surnom text, p_decision text) returns void
language plpgsql security definer set search_path = '' as $$
declare m uuid := public.moderateur(); v uuid;
begin
  if p_decision not in ('classer', 'retirer', 'avertir', 'suspendre') then raise exception 'Décision inconnue.'; end if;
  select id into v from public.profils where lower(surnom) = lower(p_surnom);
  if v = m then raise exception 'Une autre personne doit traiter ce signalement.'; end if;
  if p_decision = 'suspendre' and exists (select 1 from public.profils where id = v and role = 'moderateur') then
    raise exception 'Un modérateur ne peut pas être suspendu ici.'; end if;
  update public.signalements set etat = p_decision, traite_par = m, traite_le = now()
    where cible = p_cible and etat = 'a_traiter' and vise is not distinct from v;
  if not found then raise exception 'Ce signalement est déjà traité.'; end if;
  if p_decision = 'classer' then return; end if;
  delete from public.pensees where id = p_cible; delete from public.reponses where id = p_cible;
  if p_decision = 'avertir' then update public.profils set avertissements = avertissements + 1, a_avertir = true where id = v; end if;
  if p_decision = 'suspendre' then
    update public.profils set suspendu = true where id = v;
    delete from public.attente where membre = v;
  end if;
  update public.conversations set finie_le = clock_timestamp()
    where finie_le is null and (id = p_cible or p_decision = 'suspendre' and v in (a, b));
end $$;

create function public.suspendus() returns table (surnom text) language plpgsql stable security definer set search_path = '' as $$
begin perform public.moderateur(); return query select p.surnom from public.profils p where p.suspendu order by 1; end $$;
create function public.lever_suspension(p_surnom text) returns void language plpgsql security definer set search_path = '' as $$
begin perform public.moderateur(); update public.profils set suspendu = false where lower(surnom) = lower(p_surnom); end $$;
create function public.avertissement_lu() returns void language plpgsql security definer set search_path = '' as $$
begin update public.profils set a_avertir = false where id = public.membre(); end $$;

-- Durée provisoire : les signalements traités sont effacés après 90 jours. À valider avec un juriste.
create or replace function public.menage() returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.conversations set finie_le = fin where finie_le is null and fin <= now();
  delete from public.conversations where finie_le < now() - interval '24 hours';
  delete from public.attente where vu_le < now() - interval '1 minute';
  delete from public.signalements where traite_le < now() - interval '90 days';
  delete from public.sessions where expire < now();
  delete from public.limites where debut < now() - interval '2 days';
end $$;

revoke execute on function public.bloques, public.masquer_suite, public.masquer_infos, public.ecrire, public.personne, public.bloquer,
  public.mes_blocages, public.debloquer, public.conversations_finies, public.moderateur, public.a_traiter, public.traiter,
  public.suspendus, public.lever_suspension, public.avertissement_lu from public;
grant execute on function public.ecrire, public.bloquer, public.mes_blocages, public.debloquer, public.conversations_finies,
  public.a_traiter, public.traiter, public.suspendus, public.lever_suspension, public.avertissement_lu to appli;

-- Profil de la personne connectée. Fonctionne aussi pour un compte suspendu, pour l'en informer.
create function public.moi() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('surnom', surnom, 'sujets', sujets, 'role', role, 'suspendu', suspendu, 'a_avertir', a_avertir)
  from public.profils where id = public.uid()
$$;
grant execute on function public.moi to appli;
