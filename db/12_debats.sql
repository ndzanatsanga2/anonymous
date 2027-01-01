-- Un surnom par discussion, votes et sondages, question du jour, « moi aussi », salons par thème, confessions de 21 h.

-- ---------- Un surnom différent dans chaque discussion ----------
-- « fil » : une pensée, un salon ou une conversation. Le surnom du compte, lui, ne sert plus qu'à se connecter.
create table public.pseudos (
  fil uuid not null,
  membre uuid not null references public.profils on delete cascade,
  nom text not null,
  primary key (fil, membre), unique (fil, nom)
);
create index pseudos_membre on public.pseudos (membre);
alter table public.pseudos enable row level security;

-- Mots sans accent, et adjectifs identiques au masculin et au féminin. Sert aussi aux surnoms de compte.
create function public.surnom_au_hasard() returns text language plpgsql volatile set search_path = '' as $$
declare n text[] := '{Abricot,Ananas,Balafon,Bambou,Baobab,Boussole,Brume,Cactus,Cannelle,Cascade,Citron,Colline,Corail,Corbeau,Crocus,Dauphin,Domino,Dragon,Faucon,Flamme,Galaxie,Gazelle,Gingembre,Girafe,Goyave,Hibou,Horizon,Jongleur,Kiwi,Koala,Kora,Lagune,Lama,Lanterne,Licorne,Loutre,Lynx,Mangue,Moustache,Mouton,Ninja,Nuage,Orage,Panda,Papaye,Papillon,Parapluie,Pinceau,Pingouin,Pirate,Pixel,Plume,Puzzle,Renard,Robot,Ruisseau,Sable,Safran,Satellite,Savane,Sentier,Soleil,Tambour,Tigre,Tonnerre,Tortue,Toupie,Trompette,Tulipe,Vague,Valise,Violon,Volcan,Voyage,Wagon,Zigzag}'; a text[] := '{agile,aimable,bizarre,brave,calme,comique,cosmique,habile,immense,insolite,invisible,jaune,libre,lunaire,magique,mauve,minuscule,mystique,nocturne,noble,nomade,orange,paisible,polaire,rapide,rare,rebelle,rouge,sage,sauvage,solaire,solitaire,sombre,souple,stable,timide,tranquille,unique}';
begin return n[1 + floor(random() * cardinality(n))] || '_' || a[1 + floor(random() * cardinality(a))]; end $$;

-- « systeme » : l'auteur des questions du jour et des salons. Personne ne peut s'y connecter.
alter table public.profils drop constraint profils_role_check, add constraint profils_role_check check (role in ('membre','moderateur','ia','systeme'));
create unique index profils_un_systeme on public.profils (role) where role = 'systeme';
insert into public.profils (surnom, role) values ('Equipe_Anonymous', 'systeme');

create function public.nommer(p_fil uuid, p_membre uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.profils where id = p_membre and role in ('membre', 'moderateur')) then return; end if;
  for i in 1..30 loop
    exit when exists (select 1 from public.pseudos where fil = p_fil and membre = p_membre);
    insert into public.pseudos values (p_fil, p_membre, public.surnom_au_hasard() || case when i > 10 then (10 + floor(random() * 90))::int::text else '' end) on conflict do nothing;
  end loop;
end $$;
-- Ne renvoie jamais le surnom du compte d'une personne.
create function public.nom(p_fil uuid, p_membre uuid) returns text language sql stable security definer set search_path = '' as $$
  select coalesce((select nom from public.pseudos where fil = p_fil and membre = p_membre),
    (select surnom from public.profils where id = p_membre and role in ('ia', 'systeme')), 'Anonyme')
$$;
create function public.nommer_apres() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'pensees' then perform public.nommer(new.id, new.auteur);
  elsif tg_table_name = 'reponses' then perform public.nommer(new.pensee, new.auteur);
  else perform public.nommer(new.id, new.a); perform public.nommer(new.id, new.b); end if;
  return null;
end $$;
create function public.oublier_noms() returns trigger language plpgsql security definer set search_path = '' as $$
begin delete from public.pseudos where fil = old.id; return null; end $$;
create trigger nommer after insert on public.pensees for each row execute function public.nommer_apres();
create trigger nommer after insert on public.reponses for each row execute function public.nommer_apres();
create trigger nommer after insert on public.conversations for each row execute function public.nommer_apres();
create trigger oublier after delete on public.pensees for each row execute function public.oublier_noms();
create trigger oublier after delete on public.conversations for each row execute function public.oublier_noms();
select public.nommer(id, auteur) from public.pensees;
select public.nommer(pensee, auteur) from (select distinct pensee, auteur from public.reponses) x;
select public.nommer(id, a), public.nommer(id, b) from public.conversations;

alter table public.blocages add column nom text;

-- ---------- Genres de pensées ----------
-- options : les choix à voter. Vide : pas de vote (question ouverte, salon, ou pensée en détresse).
alter table public.pensees
  add column genre text not null default 'pensee' check (genre in ('pensee','sondage','confession','question','salon')),
  add column options text[] default array['D''accord', 'Pas d''accord'] check (options is null or cardinality(options) between 2 and 4),
  add column expire timestamptz,
  add column jour date unique;
create unique index pensees_salons on public.pensees (sujet) where genre = 'salon';
create index pensees_expire on public.pensees (expire) where expire is not null;

create table public.votes (
  pensee uuid not null references public.pensees on delete cascade,
  membre uuid not null references public.profils on delete cascade,
  choix int not null check (choix between 0 and 3),
  primary key (pensee, membre)
);
create index votes_membre on public.votes (membre);
-- « Moi aussi ». La ligne reste si la personne se ravise, pour ne pas prévenir l'auteur deux fois.
create table public.echos (
  pensee uuid not null references public.pensees on delete cascade,
  membre uuid not null references public.profils on delete cascade,
  actif boolean not null default true,
  primary key (pensee, membre)
);
create index echos_membre on public.echos (membre);
create table public.questions (n int generated always as identity primary key, sujet text not null, texte text not null, options text[]);
alter table public.votes enable row level security;
alter table public.echos enable row level security;
alter table public.questions enable row level security;
insert into public.questions (sujet, texte, options) values
  ('sport', 'Qui est le plus rapide ?', array['Mbappé', 'Bale']),
  ('relations', 'Qu''est-ce que tu n''oses pas dire à quelqu''un que tu aimes ?', null),
  ('argent', 'Tu préfères quoi ?', array['Riche mais seul', 'Fauché mais aimé']),
  ('confessions', 'Quel petit mensonge dis-tu tout le temps ?', null),
  ('relations', 'On peut rester ami avec son ex ?', array['Oui', 'Non', 'Ça dépend']),
  ('travail', 'Si l''argent ne comptait pas, tu ferais quoi de tes journées ?', null),
  ('sport', 'Le plus grand de tous ?', array['Messi', 'Ronaldo', 'Pelé', 'Maradona']),
  ('famille', 'Quelle phrase de tes parents tu t''es juré de ne jamais répéter ?', null),
  ('relations', 'Tu lis un message et tu ne réponds pas. Pourquoi, en général ?', array['J''oublie', 'Pas envie', 'Je ne sais pas quoi dire']),
  ('bienetre', 'Qu''est-ce qui t''a fait du bien cette semaine ?', null),
  ('relations', 'Fouiller le téléphone de l''autre, c''est…', array['Jamais acceptable', 'Parfois justifié']),
  ('croyances', 'As-tu déjà changé d''avis sur la foi ? Dans quel sens ?', null),
  ('argent', 'Dans un couple, qui paie ?', array['Moitié-moitié', 'Celui qui gagne plus', 'Chacun son tour']),
  ('etudes', 'Qu''est-ce que l''école ne t''a pas appris et qui t''a manqué ?', null),
  ('sport', 'Le meilleur attaquant africain ?', array['Eto''o', 'Drogba', 'Salah', 'Weah']),
  ('confessions', 'De quoi es-tu fier sans jamais l''avoir dit à personne ?', null),
  ('travail', 'Tu préfères quoi au travail ?', array['Bon salaire, mauvais chef', 'Petit salaire, bon chef']),
  ('relations', 'À quel moment as-tu su que c''était fini ?', null),
  ('cuisine', 'Le meilleur plat ?', array['Ndolè', 'Poulet DG', 'Eru', 'Thiéboudienne']),
  ('reves', 'Quel rêve as-tu abandonné, et pourquoi ?', null),
  ('famille', 'Tes parents doivent-ils valider la personne que tu épouses ?', array['Oui', 'Non', 'Leur avis compte un peu']),
  ('humour', 'Quelle est la chose la plus bête que tu aies faite par amour ?', null),
  ('tech', 'Une semaine sans…', array['Téléphone', 'Sucre', 'Musique']),
  ('bienetre', 'Qu''est-ce que tu aimerais que les gens comprennent sur toi ?', null),
  ('relations', 'L''amour à distance, ça marche ?', array['Oui', 'Non']),
  ('argent', 'Quel achat as-tu regretté tout de suite ?', null),
  ('voyage', 'Tu as un billet gratuit. Tu choisis…', array['Partir pour de bon', 'Un mois puis je rentre', 'Je le revends']),
  ('famille', 'Qu''est-ce qu''on ne dit jamais dans ta famille ?', null),
  ('relations', 'Pardonner une infidélité ?', array['Possible', 'Jamais']),
  ('confessions', 'Quelle vérité as-tu apprise trop tard ?', null);

insert into public.pensees (auteur, genre, sujet, texte, options)
  select p.id, 'salon', v.s, v.t, null from public.profils p, (values ('relations', 'Amour'), ('travail', 'Travail et argent'), ('famille', 'Famille'),
    ('etudes', 'Études'), ('croyances', 'Foi'), ('sport', 'Sport')) v(s, t) where p.role = 'systeme';

-- Ouvertes de 21 h à minuit, heure du Cameroun.
create function public.confessions_ouvertes(p timestamptz default now()) returns boolean language sql stable set search_path = '' as
$$ select (p at time zone 'Africa/Douala')::time >= '21:00' $$;

-- Trois personnes différentes ont signalé ce texte : il est caché en attendant la modération.
create function public.cache(p_id uuid) returns boolean language sql stable security definer set search_path = '' as
$$ select count(*) >= 3 from public.signalements where cible = p_id and etat = 'a_traiter' $$;
create function public.visible(p_id uuid, p_membre uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.pensees p join public.profils a on a.id = p.auteur
    where p.id = p_id and not a.suspendu and not public.bloques(p_membre, p.auteur) and (p.expire is null or p.expire > now())
      and (p.auteur = p_membre or not public.cache(p.id)) and not exists (select 1 from public.masques k where k.membre = p_membre and k.cible = p.id))
$$;

-- ---------- Écrire ----------
-- p_vote : faux si le serveur repère une détresse. Personne ne doit pouvoir voter « d'accord » sous un appel à l'aide.
drop function public.publier(text, text);
create function public.publier(p_sujet text, p_texte text, p_options text[] default null, p_confession boolean default false, p_vote boolean default true) returns uuid
language plpgsql security definer set search_path = '' as $$
declare m uuid := public.membre(); t text := public.masquer_noms(public.masquer_infos(public.nettoyer(p_texte))); v uuid; o text[];
begin
  if p_confession then
    if not public.confessions_ouvertes() then raise exception 'Les confessions ouvrent à 21 h, heure du Cameroun, et ferment à minuit.'; end if;
    perform public.freiner(m, 'confession', 2, 86400, 'Tu as déjà fait tes 2 confessions ce soir. Reviens demain.');
    insert into public.pensees (auteur, genre, sujet, texte, expire, options)
      values (m, 'confession', 'confessions', left(t, 280), now() + interval '24 hours', case when p_vote then array['D''accord', 'Pas d''accord'] end) returning id into v;
    return v;
  end if;
  if p_options is not null then
    select array_agg(public.nettoyer(regexp_replace(x.v, '\s+', ' ', 'g'), 40) order by x.i) into o from unnest(p_options) with ordinality x(v, i) where x.v ~ '\S';
    if coalesce(cardinality(o), 0) not between 2 and 4 then raise exception 'Un sondage a entre deux et quatre choix.'; end if;
    if (select count(distinct lower(x)) from unnest(o) x) < cardinality(o) then raise exception 'Deux choix sont identiques.'; end if;
    if exists (select 1 from unnest(o) x where public.masquer_noms(public.masquer_infos(x)) <> x) then
      raise exception 'Un choix contient un prénom, un lieu ou un contact. Pour une célébrité, écris seulement son nom connu.'; end if;
  end if;
  perform public.freiner(m, 'pensee', 3, 86400, 'Tu as publié tes 3 pensées du jour. Reviens demain.');
  insert into public.pensees (auteur, genre, sujet, texte, options) values (m, case when o is null or not p_vote then 'pensee' else 'sondage' end, p_sujet, left(t, 280),
    case when p_vote then coalesce(o, array['D''accord', 'Pas d''accord']) end) returning id into v;
  return v;
end $$;

create or replace function public.repondre(p_pensee uuid, p_texte text) returns void
language plpgsql security definer set search_path = '' as $$
declare m uuid := public.membre(); t text := public.masquer_noms(public.masquer_infos(public.nettoyer(p_texte)));
begin
  if not public.visible(p_pensee, m) then raise exception 'Cette pensée n''existe plus.'; end if;
  if exists (select 1 from public.pensees where id = p_pensee and genre = 'salon') then
    perform public.freiner(m, 'salon_min', 12, 60, 'Doucement. Laisse un peu les autres parler.');
    perform public.freiner(m, 'salon_jour', 500, 86400, 'Tu as beaucoup parlé aujourd''hui. Reviens demain.');
  else
    perform public.freiner(m, 'reponse_min', 5, 60, 'Doucement. Attends une minute avant de répondre encore.');
    perform public.freiner(m, 'reponse_jour', 100, 86400, 'Tu as beaucoup répondu aujourd''hui. Reviens demain.');
  end if;
  insert into public.reponses (pensee, auteur, texte) values (p_pensee, m, left(t, 280));
end $$;

-- ---------- Votes ----------
-- Des pourcentages, jamais le nombre de votants. Vide tant que personne n'a voté.
create function public.resultat(p_id uuid) returns int[] language sql stable security definer set search_path = '' as $$
  select array_agg(round(100.0 * (select count(*) from public.votes v where v.pensee = p_id and v.choix = o.i - 1) / t.n)::int order by o.i)
  from public.pensees p cross join lateral unnest(p.options) with ordinality o(v, i) cross join (select count(*) as n from public.votes where pensee = p_id) t
  where p.id = p_id and t.n > 0
$$;
create function public.voter(p_id uuid, p_choix int) returns int[]
language plpgsql security definer set search_path = '' as $$
declare m uuid := public.membre(); p public.pensees;
begin
  select * into p from public.pensees where id = p_id and public.visible(id, m);
  if p.id is null then raise exception 'Cette pensée n''existe plus.'; end if;
  if p.options is null or p_choix is null or p_choix not between 0 and cardinality(p.options) - 1 then raise exception 'Ce choix n''existe pas.'; end if;
  if p.auteur = m and p.genre <> 'sondage' then raise exception 'Tu ne votes pas sur ta propre pensée.'; end if;
  perform public.freiner(m, 'vote', 500, 86400, 'Tu as beaucoup voté aujourd''hui. Reviens demain.');
  insert into public.votes values (p_id, m, p_choix) on conflict (pensee, membre) do update set choix = excluded.choix;
  return public.resultat(p_id);
end $$;

-- Renvoie vrai la première fois seulement : c'est là que l'auteur est prévenu.
create function public.moi_aussi(p_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare m uuid := public.membre();
begin
  if not exists (select 1 from public.pensees where id = p_id and genre in ('pensee', 'confession') and options is not null and auteur <> m and public.visible(id, m)) then
    raise exception 'Ce n''est pas possible ici.'; end if;
  perform public.freiner(m, 'echo', 200, 86400, 'Tu as beaucoup réagi aujourd''hui. Reviens demain.');
  update public.echos set actif = not actif where pensee = p_id and membre = m;
  if found then return false; end if;
  insert into public.echos values (p_id, m) on conflict do nothing;
  return true;
end $$;

-- ---------- Lire ----------
-- p_sujet : null = mes sujets, « tout », « 21h » = confessions du soir, ou un sujet précis.
drop function public.mur(text, int);
create function public.mur(p_sujet text default null, p_page int default 0)
returns table (id uuid, surnom text, sujet text, texte text, cree_le timestamptz, a_moi boolean, genre text, options text[], vote int, resultat int[])
language plpgsql stable security definer set search_path = '' as $$
declare m uuid := public.membre();
begin
  return query
  select x.*, v.choix, case when x.genre = 'sondage' and (v.choix is not null or x.a_moi) then public.resultat(x.id) end from (
    select p.id, public.nom(p.id, p.auteur), p.sujet, p.texte, date_trunc('minute', p.cree_le), p.auteur = m as a_moi, p.genre, case when p.genre = 'sondage' then p.options end
    from public.pensees p join public.profils a on a.id = p.auteur
    where p.cree_le > now() - interval '60 days'
      and case when p_sujet = '21h' then p.genre = 'confession' and p.expire > now() else p.genre in ('pensee', 'sondage')
        and (p_sujet = 'tout' and (p.sujet <> 'sexe' or p.auteur = m or exists (select 1 from public.profils x where x.id = m and 'sexe' = any (x.sujets)))
          or p.sujet = p_sujet
          or p_sujet is null and (p.auteur = m or p.sujet = any (select unnest(x.sujets) from public.profils x where x.id = m))) end
      and not a.suspendu and not public.bloques(m, p.auteur) and (p.auteur = m or not public.cache(p.id))
      and not exists (select 1 from public.masques k where k.membre = m and k.cible = p.id)
    order by p.cree_le
      + interval '3 hours' * least((select count(distinct r.auteur) from public.reponses r where r.pensee = p.id and r.auteur <> p.auteur), 5)
      - interval '6 hours' * least((select count(*) from public.signalements s where s.cible = p.id and s.etat <> 'classer'), 8) desc, p.id
    limit 20 offset 20 * least(greatest(coalesce(p_page, 0), 0), 50)) x
  left join public.votes v on v.pensee = x.id and v.membre = m;
end $$;

-- verrou : question du jour à laquelle la personne n'a pas encore répondu. Les réponses ne sortent pas de la base avant.
-- echos : pour l'auteur seulement. 0 personne, 1 quelqu'un, 2 plusieurs.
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
      select jsonb_agg(jsonb_build_object('id', r.id, 'surnom', public.nom(p_id, r.auteur), 'texte', r.texte, 'a_moi', r.auteur = m, 'ia', r.ia, 'auteur', r.auteur = p.auteur) order by r.cree_le, r.id)
      from (select r.*, b.role = 'ia' as ia from public.reponses r join public.profils b on b.id = r.auteur
        where r.pensee = p_id and not b.suspendu and not public.bloques(m, r.auteur) and (r.auteur = m or not public.cache(r.id))
          and not exists (select 1 from public.masques k where k.membre = m and k.cible = r.id)
        order by r.cree_le desc limit 200) r), '[]') end);
end $$;

-- Une autre pensée, du même thème si possible. Vide s'il n'y a plus rien de nouveau.
create function public.suivante(p_id uuid, p_vus uuid[] default '{}') returns uuid
language sql stable security definer set search_path = '' as $$
  with moi as (select id, sujets from public.profils where id = public.membre()), ici as (select sujet, genre from public.pensees where id = p_id)
  select p.id from public.pensees p, moi left join ici on true
  where p.id <> p_id and p.id <> all (coalesce(p_vus, '{}')) and p.auteur <> moi.id and p.cree_le > now() - interval '60 days'
    and case when ici.genre = 'confession' then p.genre = 'confession' else p.genre in ('pensee', 'sondage') and (p.sujet = ici.sujet or p.sujet = any (moi.sujets)) end
    and public.visible(p.id, moi.id)
  order by p.sujet = ici.sujet desc nulls last, random() limit 1
$$;

-- Haut du mur : la question du jour (créée au premier passage) et l'état des confessions.
create function public.aujourdhui() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m uuid := public.membre(); j date := (now() at time zone 'Africa/Douala')::date; q uuid;
begin
  select id into q from public.pensees where jour = j;
  if q is null then
    insert into public.pensees (auteur, genre, sujet, texte, options, jour)
      select p.id, 'question', x.sujet, x.texte, x.options, j from public.profils p, (select * from public.questions order by n
        offset (j - date '2027-01-01') % (select greatest(count(*), 1) from public.questions) limit 1) x where p.role = 'systeme'
      on conflict (jour) do nothing;
    select id into q from public.pensees where jour = j;
  end if;
  return jsonb_build_object('question', public.lire_pensee(q) - 'reponses', 'ouvertes', public.confessions_ouvertes(),
    'a_lire', exists (select 1 from public.pensees p where p.genre = 'confession' and public.visible(p.id, m)));
end $$;

create function public.salons() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare m uuid := public.membre();
begin
  return (select jsonb_agg(jsonb_build_object('id', p.id, 'nom', p.texte, 'dernier', (select date_trunc('minute', max(r.cree_le)) from public.reponses r where r.pensee = p.id and not public.bloques(m, r.auteur)))
    order by array_position(array['relations','travail','famille','etudes','croyances','sport'], p.sujet)) from public.pensees p where p.genre = 'salon');
end $$;

-- ---------- Ce qui montrait le surnom du compte ----------
create or replace function public.lire_conversation(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m uuid := public.membre(); c public.conversations;
begin
  select * into c from public.conversations
    where id = p_id and m in (a, b) and finie_le is null and (fin is null or fin > now());
  if c.id is null then return null; end if;
  -- N'écrit que s'il y a du nouveau : l'application relit souvent.
  if exists (select 1 from public.messages where conversation = p_id and de_a <> (c.a = m)
    and cree_le > coalesce(case when c.a = m then c.lu_a else c.lu_b end, '-infinity')) then
    if c.a = m then update public.conversations set lu_a = clock_timestamp() where id = p_id;
    else update public.conversations set lu_b = clock_timestamp() where id = p_id; end if;
  end if;
  return jsonb_build_object('id', c.id, 'etape', c.etape, 'fin', c.fin, 'maintenant', clock_timestamp(),
    'surnom', public.nom(c.id, case when c.a = m then c.b else c.a end),
    'mon_accord', case when c.a = m then c.accord_a else c.accord_b end,
    'messages', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'moi', x.de_a = (c.a = m), 'texte', x.texte) order by x.n)
      from (select * from public.messages where conversation = p_id order by n desc limit 200) x), '[]'));
end $$;
create or replace function public.mes_conversations()
returns table (id uuid, surnom text, etape int, fin timestamptz, maintenant timestamptz, apercu text, nouveau boolean)
language plpgsql stable security definer set search_path = '' as $$
declare m uuid := public.membre();
begin
  return query
  select c.id, public.nom(c.id, p.id), c.etape, c.fin, now(), left(d.texte, 80),
    coalesce(d.de_a <> (c.a = m) and d.cree_le > coalesce(case when c.a = m then c.lu_a else c.lu_b end, '-infinity'), false)
  from public.conversations c
  join public.profils p on p.id = case when c.a = m then c.b else c.a end
  left join lateral (select * from public.messages x where x.conversation = c.id order by x.n desc limit 1) d on true
  where m in (c.a, c.b) and c.finie_le is null and (c.fin is null or c.fin > now())
  order by coalesce(d.cree_le, c.cree_le) desc limit 200;
end $$;
-- La liste des personnes bloquées garde le surnom vu dans la discussion, pas celui du compte.
create or replace function public.bloquer(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare m uuid := public.membre(); v uuid := public.personne(p_id, m);
begin
  if v is null then raise exception 'Cette personne n''est plus là.'; end if;
  if v = m then raise exception 'Tu ne peux pas te bloquer.'; end if;
  if exists (select 1 from public.profils where id = v and role = 'systeme') then raise exception 'Ce texte vient de l''application.'; end if;
  insert into public.blocages (membre, vise, nom) values (m, v, public.nom(coalesce((select pensee from public.reponses where id = p_id), p_id), v)) on conflict do nothing;
  insert into public.paires values (least(m, v), greatest(m, v)) on conflict do nothing;
  update public.conversations set finie_le = clock_timestamp()
    where finie_le is null and (fin is null or fin > now()) and m in (a, b) and v in (a, b);
end $$;
create or replace function public.mes_blocages() returns table (id uuid, surnom text)
language plpgsql stable security definer set search_path = '' as $$
declare m uuid := public.membre();
begin return query select b.id, coalesce(b.nom, 'Anonyme') from public.blocages b where b.membre = m order by b.cree_le desc; end $$;

-- ---------- Signalement : les choix d'un sondage font partie de la copie ----------
create or replace function public.signaler(p_id uuid, p_motif text) returns void
language plpgsql security definer set search_path = '' as $$
declare m uuid := public.membre(); v uuid; o text; t text; c public.conversations;
begin
  select x.auteur, x.o, x.texte into v, o, t from (
    select auteur, 'pensee' as o, texte || case when genre = 'sondage' then E'\nChoix : ' || array_to_string(options, ' / ') else '' end as texte from public.pensees where id = p_id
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
  if exists (select 1 from public.profils where id = v and role = 'systeme') then raise exception 'Ce texte vient de l''application.'; end if;
  perform public.freiner(m, 'signalement', 20, 86400, 'Tu as envoyé beaucoup de signalements aujourd''hui. Reviens demain.');
  insert into public.signalements (par, vise, cible, origine, motif, copie)
  values (m, v, p_id, o, p_motif, coalesce(t, 'Aucun message')) on conflict (par, cible) do nothing;
  if o <> 'conversation' then insert into public.masques values (m, p_id) on conflict do nothing; end if;
end $$;

-- ---------- Bulle lit aussi les choix d'un sondage ----------
create or replace function public.ia_contexte(p_pensee uuid, p_membre uuid, p_suite boolean) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('sujet', p.sujet, 'texte', p.texte || case when p.genre = 'sondage' then E'\nSondage, choix : ' || array_to_string(p.options, ' / ') else '' end, 'suite', coalesce(r.l, '[]'))
  from public.pensees p join public.profils b on b.role = 'ia' and not b.suspendu
  cross join lateral (select jsonb_agg(jsonb_build_object('ia', x.auteur = b.id, 'texte', x.texte) order by x.cree_le, x.id) as l,
    count(*) filter (where x.auteur = b.id) as siennes, count(*) filter (where x.auteur not in (b.id, p.auteur)) as autres, count(*) as n,
    (array_agg(x.auteur order by x.cree_le desc, x.id desc))[1] as dernier from public.reponses x where x.pensee = p.id) r
  where p.id = p_pensee and p.auteur = p_membre and not public.bloques(p_membre, b.id) and r.autres = 0
    and case when p_suite then r.siennes between 1 and 3 and r.dernier = p_membre else r.n = 0 end
$$;

create or replace function public.a_prevenir(p_action text, p_id uuid, p_membre uuid) returns table (adresse text, p256dh text, auth text)
language sql stable security definer set search_path = '' as $$
  select d.adresse, d.p256dh, d.auth from public.appareils d
  join public.sessions s on s.empreinte = d.session and s.expire > now()
  join public.profils p on p.id = d.membre and not p.suspendu
  where d.membre <> p_membre and case p_action
    when 'ecrire' then d.membre in (select case when c.a = p_membre then c.b else c.a end from public.conversations c where c.id = p_id and p_membre in (c.a, c.b))
    when 'repondre' then d.membre = (select t.auteur from public.pensees t where t.id = p_id)
    when 'moi_aussi' then d.membre = (select t.auteur from public.pensees t where t.id = p_id)
    when 'signaler' then p.role = 'moderateur'
    else false end
$$;

-- Les confessions partent après 24 heures, les messages des salons après 7 jours.
create or replace function public.menage() returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.conversations set finie_le = fin where finie_le is null and fin <= now();
  delete from public.conversations where finie_le < now() - interval '24 hours';
  delete from public.pensees where expire < now();
  delete from public.reponses r using public.pensees p where p.id = r.pensee and p.genre = 'salon' and r.cree_le < now() - interval '7 days';
  delete from public.attente where vu_le < now() - interval '1 minute';
  delete from public.signalements where traite_le < now() - interval '90 days';
  delete from public.sessions where expire < now();
  delete from public.limites where debut < now() - interval '2 days';
end $$;

revoke execute on function public.surnom_au_hasard, public.nommer, public.nom, public.nommer_apres, public.oublier_noms, public.confessions_ouvertes, public.cache, public.visible,
  public.publier, public.resultat, public.voter, public.moi_aussi, public.mur, public.suivante, public.aujourdhui, public.salons from public;
grant execute on function public.publier, public.voter, public.moi_aussi, public.mur, public.suivante, public.aujourdhui, public.salons to appli;
