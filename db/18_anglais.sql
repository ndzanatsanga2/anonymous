-- Le filtre comprend l'anglais, et les textes peuvent être traduits.

-- ---------- Filtre ----------
-- Coordonnées, présentations et adresses en anglais. Passe avant la version française.
create function public.masquer_anglais(p_texte text) returns text language plpgsql immutable set search_path = '' as $$
declare
  t text := p_texte; e constant text := '*****'; z constant text := E'\u0001';
  r constant text := '(?:whats\s?app|insta(?:gram)?|ig|facebook|fb|tik\s?tok|snap(?:chat)?|telegram|twitter|discord|messenger)';
  c constant text := '(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|(?:thir|four|fif|six|seven|eigh|nine)teen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|double|triple|\d+)';
  -- Mots qui suivent « my name is » sans donner de nom.
  s constant text := '(?!(?:not?|so|too|very|really|just|only|also|still|never|always|hard|difficult|easy|long|short|common|rare|unique|weird|funny|strange|ugly|beautiful|pretty|nice|cute|boring|old|an?|the|what|that|this|my|your|his|her|their|our|known|written|spelled|pronounced|called|on|in|at|from|of|for|to|with|and|or|but|if|because|important|secret|private|anonymous|none|nobody|nothing|irrelevant|cursed|safe|gone|clean|being|already|everywhere|french|english|african|biblical|arabic|german|mine|better|same|different|like|as|probably|actually|literally|now|out|mud|dead|full|down|open|closed|public|empty|trash|blocked|hacked|dry|fun|all|too|unknown|it|is|you|me|where|why|who|when|how)\y)';
  rue constant text := '(?:street|st|road|rd|avenue|ave|lane|ln|drive|close|crescent|boulevard|blvd)';
begin
  -- e-mails écrits avec des mots, numéros en lettres
  t := regexp_replace(t, '[\w.+\-]+\s+at\s+\w+\s*(?:\.|\ydot\y)\s*(?:com|net|org|co|cm|fr|uk)\y(?:\s*(?:\.|\ydot\y)\s*[a-z]{2,3}\y)?', e, 'gi');
  t := regexp_replace(t, '\y' || c || '\y[\s,.\-]*(?:(?:' || c || '|oh)\y[\s,.\-]*){6,}', e || ' ', 'gi');
  -- comptes sociaux
  t := regexp_replace(t, '\ymy\s+' || r || '(?:\s+(?:name|handle|user\s?name|account|id))?\s*(?:is|:|=)\s*' || s || '\S+', e, 'gi');
  t := regexp_replace(t, '\y(?:add|find|follow|text|dm|message|write|contact|reach|hit|join|call)\s+me\s+(?:up\s+)?(?:on|at|via)\s+(?:my\s+)?' || r || '\y(?:\s*[:,]?\s*(?:at\s+|as\s+|is\s+)?[\w.]*[\d_.][\w.]*|\s*:\s*\S+|\s+(?:at|as)\s+\S+|\s+[\w.]+\s*$)?', e, 'gi');
  t := regexp_replace(t, '\yi\s?[''’]?\s?a?m\s+(?:on\s+)?' || r || '\s+(?:as|at|under)\s+\S+|\yon\s+' || r || '\s+(?:as|at|it\s?[''’]?s|i\s?[''’]?m)\s+\S+', e, 'gi');
  -- noms annoncés
  t := regexp_replace(t, '(\y(?:my|the)\s+(?:(?:real|true|full|first|last|middle|birth|given|actual)\s+)?(?:sur|nick)?name(?:\s+is|\s?[''’]\s?s|\s*:)\s+)' || s || '[[:alpha:]][[:alpha:]''’\-]+', '\1' || z, 'gi');
  t := regexp_replace(t, z || '(?:[ \-]+[[:upper:]][[:alpha:]''’\-]+){0,3}', e, 'g');
  -- adresses
  t := regexp_replace(t, '\yp\.?\s?o\.?\s*box\s*:?\s*\d+', e, 'gi');
  t := regexp_replace(t, '\y\d+\w?,?\s+(?:[A-Z][\w''’\-]*\s+){1,3}(?:Street|St|Road|Rd|Avenue|Ave|Lane|Ln|Drive|Close|Crescent|Boulevard|Blvd)\y', e, 'g');
  t := regexp_replace(t, '(\y(?:live|living|stay|staying|house|home|place|meet|come|address)\y[^.!?\n*]{0,15}?)\y(?:number\s+|no\.?\s*)?\d+\w?,?\s+(?:[\w''’\-]+\s+){1,3}' || rue || '\y', '\1' || e, 'gi');
  t := regexp_replace(t, '(\y(?:my|our|her|his|their)\s+(?:(?:home|house|exact|full|current)\s+)?address(?:\s+is|\s?[''’]\s?s|\s*:)\s+)' || s || '[^\s.!?*][^.!?\n*]{1,59}', '\1' || e, 'gi');
  t := regexp_replace(t, '(\y(?:i\s+(?:live|stay|lodge)|we\s+(?:live|stay)|i\s?[''’]?\s?a?m\s+(?:living|staying)|(?:my|our)\s+(?:house|home|place|hostel|room)\s+is)\s+(?:right\s+|just\s+)?)(?:near|behind|opposite|next\s+to|across\s+from|close\s+to|in\s+front\s+of|beside|not\s+far\s+from|(?:at|around|after|before|by)\s+the\s+(?:junction|market|roundabout|church|school|station|park))\y(?!\s+(?:my|an?|her|his|their|them|him|you|nobody|people|nature|work|death|everything|nothing)\y)[^.!?\n*]{0,60}', '\1' || e, 'gi');
  t := regexp_replace(t, '(\y[Mm]y\s+(?:neighbou?rhood|quarter|area|hood|street)(?:\s+is(?:\s+called)?|\s?[''’]\s?s|\s*:)\s+)[A-Z][\w''’\-]+(?:\s+[A-Z][\w''’\-]+)?', '\1' || e, 'g');
  t := regexp_replace(t, '\y(?!(?:The|A|An|My|This|That|At|In|Real|Our)\y)[A-Z][\w''’\-]+\s+(?:Junction|Roundabout|Estate|Quarters?)\y', e, 'g');
  t := regexp_replace(t, '\y(?:room|flat|apartment|apt|house|hostel|block|door|unit)\s+(?:number|no\.?|#)\s*\d+\w?', e, 'gi');
  return case when t = p_texte then t else btrim(t) end;
end $$;

-- Les fonctions du fichier 7 reprennent, avec ces seuls changements. Une phrase introuvable arrête tout.
create function public.corriger(p_nom text, p_avant text[], p_apres text[]) returns void language plpgsql set search_path = '' as $$
declare d text := (select pg_get_functiondef(oid) from pg_catalog.pg_proc where proname = p_nom and pronamespace = 'public'::regnamespace); i int;
begin
  for i in 1..array_length(p_avant, 1) loop
    if position(p_avant[i] in d) = 0 then raise exception 'Introuvable dans % : %', p_nom, p_avant[i]; end if;
    d := replace(d, p_avant[i], p_apres[i]);
  end loop;
  execute d;
end $$;
-- « my name is » est traité au-dessus, avec les mots anglais à laisser passer.
select public.corriger('masquer_infos', array['|\ymy\s+name\s+is\s+|'], array['|']);
alter function public.masquer_infos(text) rename to masquer_francais;
create function public.masquer_infos(p_texte text) returns text language plpgsql immutable set search_path = '' as $$
declare a text := public.masquer_anglais(p_texte); n text;
begin
  if a = p_texte then n := normalize(p_texte, NFKC); if n <> p_texte and public.masquer_anglais(n) <> n then a := public.masquer_anglais(n); end if; end if; -- caractères spéciaux
  return public.masquer_francais(a);
end $$;

-- 3 : mot anglais courant, un nom seulement avec une majuscule et un contexte (« I'm Joy »). 4 : « guy », « frank », « christian ».
select public.corriger('genre_nom', array['guillaume,gustave,guy,gwladys', 'francoise,frank,frederic', 'christelle,christian,christiane', 'zogo}''::text[]) then 1', ' then 2 else 0 end'], array['guillaume,gustave,gwladys', 'francoise,frederic', 'christelle,christiane',
'zogo,abigail,agbor,akosua,amaka,amy,anderson,andrew,anna,arrey,ashley,ashu,azah,besong,betty,bobby,brandon,brian,britney,caleb,chidi,chinedu,chioma,chris,clara,danny,diana,donna,doris,ebot,edward,elijah,elizabeth,ellen,emeka,emily,enow,ethan,eyong,femi,folake,fru,funke,george,gideon,hannah,helen,henry,isabella,isaiah,james,jane,janet,jason,jeff,jeffrey,jeremiah,jim,jimmy,joe,johnson,jones,joshua,joyce,julia,karen,kate,katherine,kathleen,kemi,kim,kimberly,kofi,kwame,kwesi,lauren,leila,liam,lilian,linda,logan,lucy,manka,margaret,maria,matt,matthew,mbah,megan,mike,nancy,natalie,nathaniel,neba,nfor,ngozi,ngum,ngwa,njoh,nneka,obinna,olumide,oben,owen,peter,samantha,sara,segun,sharon,shirley,sirri,smith,sophia,stacy,susan,tabe,tambe,tanyi,teresa,tiffany,timothy,tom,tracy,tunde,tyler,vivian,walter,williams,wilson,yemi,zachary,zoe}''::text[]) then 1',
' then 2 when m = any (''{amber,austin,ben,bill,blessing,bob,carol,carter,chase,chelsea,comfort,crystal,daisy,dan,dawn,dean,drew,faith,favor,favour,gift,gloria,glory,grant,harry,hope,hunter,iris,jack,jackson,jade,joy,lily,mark,mason,mercy,molly,nick,pat,patience,peace,praise,precious,promise,prudence,ray,rob,robin,ruby,sam,sue,victoria,will}''::text[]) then 3 when m in (''guy'', ''frank'', ''christian'') then 4 else 0 end']);

select public.corriger('masquer_noms', array[
  '|kondengui)''',
  '(\y(?:habite|vis|',
  '(?:(?:oui|moi|c\s?[''''’]?est|je|suis|à|a|au|vers|ici)\y\W*)*'' || q || ''\W*(?:et\s+toi\W*)?$',
  '    if g[i] = 2 then',
  'and not (public.sans_accent(lettres) ~',
  '|je suis) +$'')',
  '|tu peux m[''''’]appeler) +$''',
  '{salut,bonjour,',
  'bonamouang|'],
 array[
  '|kondengui|molyko|bonduma|(?:great|small)\s+soppo|buea\s+town|muea|bomaka|sandpit|mile\s+\d{1,2}|clerks?\s+quarters?|federal\s+quarters?|up\s?station|nkwen|mankon|bambili|bambui|ntarikon|cow\s+street|commercial\s+avenue|foncha\s+street|sonac\s+street|down\s?beach|half\s+mile|fiango)''',
  '(\y(?:live|living|stay|staying|lodge|based|house|home|place|meet|come|near|from|am|i[''''’]?m|im|born|grew|hood|area|quarter|neighbou?rhood|habite|vis|',
  '(?:(?:yes|yeah|in|at|near|from|i|i[''''’]?m|am|im|me|it|its|is|around|oui|moi|c\s?[''''’]?est|je|suis|à|a|au|vers|ici)\y\W*)*'' || q || ''\W*(?:(?:et\s+toi|(?:and\s+)?(?:you|u)|wbu|hbu)\W*)?$',
  '    -- « John 3:16 » : un verset, pas une personne.
    if i < n and w[i + 1] ~ ''^ \d+\s?:\s?\d'' then g[i] := 0; continue; end if;
    if g[i] = 4 then
      g[i] := case when w[i] !~ ''^[[:upper:]]'' or k in (''a'', ''an'', ''the'', ''this'', ''that'', ''m'', ''am'', ''as'', ''good'', ''true'', ''real'', ''born'', ''any'', ''every'', ''fellow'', ''devout'')
        or i + 2 <= n and public.sans_accent(w[i + 2]) in (''values'', ''music'', ''faith'', ''church'', ''churches'', ''home'', ''family'', ''families'', ''songs'', ''people'', ''man'', ''woman'', ''girl'', ''boy'', ''guy'', ''life'', ''religion'', ''school'', ''marriage'', ''brothers'', ''sisters'') then 0 else 1 end;
    end if;
    if g[i] in (2, 3) then',
  'and not (g[i] = 2 and public.sans_accent(lettres) ~',
  '|je suis|(?:^|[^[:alpha:]])(?:i ?[''''’]? ?m|i am|this is|name is|call me|named|called)) +$'')',
  '|tu peux m[''''’]appeler|calls? me) +$''',
  '{hi,hello,thanks,thank,dear,good,morning,with,from,when,but,and,yes,because,mister,miss,uncle,aunt,auntie,brother,sister,mum,mom,dad,daddy,mama,pastor,king,president,love,happy,sorry,please,welcome,congrats,since,after,before,maybe,did,does,was,then,that,this,for,salut,bonjour,',
  'bonamouang|']);
select public.corriger('reponse_directe', array['|\yyour\s+name\y|', 'lieu := q ~ ''', '(?:et\s+(?:toi|vous))?[\s?!.]*$'', ''''', '(?:oui|bon|ok|', 'et\s+(?:toi|vous)\s*\?''', '''\y(?:je|j|tu|'],
 array['|\y(?:your|ur)\s+(?:(?:real|first|last|full)\s+)?name\y|\ycall\s+you\y|', 'lieu := q ~ ''\y(?:your|ur)\s+(?:(?:home|exact)\s+)?(?:address|neighbou?rhood|quarter)\y|\ywhich\s+(?:quarter|neighbou?rhood)\y|\ywhere\s+exactly\y|\yexactly\s+where\y|',
  '(?:et\s+(?:toi|vous)|(?:and\s+)?(?:you|u|yours)|wbu|hbu)?[\s?!.]*$'', ''''', '(?:yes|yeah|well|my|name|it|its|is|im|i\s?[''''’]\s?m|i|am|at|in|near|from|oui|bon|ok|', '(?:et\s+(?:toi|vous)|and\s+(?:you|u)|you|wbu|hbu)\s*\?''',
  '''\y(?:you|no|nope|nah|yes|not|why|what|who|guess|never|nothing|nobody|dont|don|t|wont|won|will|can|cant|say|tell|know|here|the|later|sorry|pass|sure|anonymous|mystery|please|hello|hi|thanks|good|fine|cameroon|je|j|tu|']);
drop function public.corriger(text, text[], text[]);

-- ---------- Traduction ----------
-- L'auteur décide (null : membre d'avant cette version, qui n'a pas encore vu l'annonce ; rien n'est envoyé). Chaque texte n'est envoyé qu'une fois par langue : le résultat est gardé et disparaît avec le texte.
alter table public.profils add column traduire boolean;
alter table public.profils alter column traduire set default true;
update public.profils set traduire = true where role in ('ia', 'systeme');
create table public.traductions (
  pensee uuid references public.pensees on delete cascade, reponse uuid references public.reponses on delete cascade,
  langue text not null check (langue in ('fr', 'en')), source text not null, texte text not null, options text[],
  check (num_nonnulls(pensee, reponse) = 1), unique (pensee, langue), unique (reponse, langue)
);
alter table public.traductions enable row level security;
-- Ce que le membre a le droit de lire, et rien d'autre. « refus » : l'auteur ne veut pas, ou il a bloqué Bulle.
create function public.a_traduire(p_id uuid, p_langue text, p_membre uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select to_jsonb(x) from (
    select true as pensee, p.texte, case when p.genre = 'sondage' then p.options end as options, t.texte as fait, t.options as choix,
      a.traduire is not true or exists (select 1 from public.profils b where b.role = 'ia' and public.bloques(p.auteur, b.id)) as refus
    from public.pensees p join public.profils a on a.id = p.auteur left join public.traductions t on t.pensee = p.id and t.langue = p_langue and t.source = md5(p.texte)
    where p.id = p_id and public.visible(p.id, p_membre)
    union all
    select false, r.texte, null, t.texte, null, a.traduire is not true or exists (select 1 from public.profils b where b.role = 'ia' and a.role <> 'ia' and public.bloques(r.auteur, b.id))
    from public.reponses r join public.pensees p on p.id = r.pensee join public.profils a on a.id = r.auteur left join public.traductions t on t.reponse = r.id and t.langue = p_langue and t.source = md5(r.texte)
    where r.id = p_id and public.visible(p.id, p_membre) and not a.suspendu and not public.bloques(p_membre, r.auteur) and (r.auteur = p_membre or not public.cache(r.id))
      and not exists (select 1 from public.masques k where k.membre = p_membre and k.cible = r.id)
      and (p.genre <> 'question' or exists (select 1 from public.votes v where v.pensee = p.id and v.membre = p_membre) or exists (select 1 from public.reponses z where z.pensee = p.id and z.auteur = p_membre))
  ) x where exists (select 1 from public.profils where id = p_membre and not suspendu)
$$;
-- La traduction repasse par le filtre : elle ne doit rien révéler que le texte cachait.
create function public.garder_traduction(p_id uuid, p_langue text, p_source text, p_texte text, p_options text[]) returns jsonb language plpgsql security definer set search_path = '' as $$
declare t text := left(public.masquer_noms(public.masquer_infos(public.nettoyer(p_texte, 2000))), 600); o text[] := (select array_agg(left(public.masquer_noms(public.masquer_infos(x)), 80) order by n) from unnest(p_options) with ordinality u (x, n)); p boolean := exists (select 1 from public.pensees where id = p_id and texte = p_source);
begin
  delete from public.traductions where langue = p_langue and (pensee = p_id or reponse = p_id);
  if p or exists (select 1 from public.reponses where id = p_id and texte = p_source) then
    insert into public.traductions values (case when p then p_id end, case when not p then p_id end, p_langue, md5(p_source), t, o) on conflict do nothing; end if;
  return jsonb_build_object('texte', t, 'options', o);
end $$;
create function public.autoriser_traduction(p_oui boolean) returns void language plpgsql security definer set search_path = '' as $$
declare m uuid := public.membre();
begin
  update public.profils set traduire = p_oui where id = m;
  if not p_oui then delete from public.traductions where pensee in (select id from public.pensees where auteur = m) or reponse in (select id from public.reponses where auteur = m); end if;
end $$;
create function public.oublier_traduction() returns trigger language plpgsql security definer set search_path = '' as $$
begin delete from public.traductions where reponse = new.id; return null; end $$;
create trigger oublier_traduction after update of texte on public.reponses for each row execute function public.oublier_traduction();
create or replace function public.moi() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('surnom', surnom, 'sujets', sujets, 'role', role, 'suspendu', suspendu, 'a_avertir', a_avertir, 'a_accepter', conditions_le is null,
    'ia', c.cle and exists (select 1 from public.profils b where b.role = 'ia' and not b.suspendu and not public.bloques(public.uid(), b.id)), 'traduction', c.cle, 'traduire', traduire)
  from public.profils, (select exists (select 1 from public.reglages where cle = 'ia') as cle) c where id = public.uid()
$$;
revoke execute on function public.masquer_anglais(text), public.masquer_francais(text), public.masquer_infos(text), public.a_traduire(uuid, text, uuid), public.garder_traduction(uuid, text, text, text, text[]), public.autoriser_traduction(boolean), public.oublier_traduction() from public;
grant execute on function public.autoriser_traduction(boolean) to appli;
