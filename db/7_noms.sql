-- Ni nom, ni adresse : le filtre reconnaît aussi les présentations, les prénoms et noms courants, et les lieux décrits avec des mots.
-- masquer_infos : partage volontaire (compte comme un essai). masquer_noms : nom ou quartier cité (masqué, sans avertissement).
alter function public.masquer_infos(text) rename to masquer_contacts;

create function public.sans_accent(t text) returns text language sql immutable set search_path = '' as $$
  select translate(lower(t), 'àâäáãéèêëíîïìóôöòõúûüùçñ', 'aaaaaeeeeiiiiooooouuuucn')
$$;

-- 1 : prénom ou nom sans ambiguïté. 2 : aussi un mot courant ou un nom sacré (Rose, Pierre, Marie).
create function public.genre_nom(p_mot text) returns int language sql immutable set search_path = '' as $$
  select case when m = any ('{aaron,abdel,abdou,abdoul,abdoulaye,abega,abena,abessolo,achidi,achille,adama,adamou,adele,adeline,adolphe,adrien,afana,agathe,agnes,ahanda,aicha,
aissatou,akoa,akono,alain,albert,alex,alexandra,alexandre,alexis,alfred,ali,alice,aline,alioum,alphonse,amadou,amelie,amina,aminata,aminatou,amine,
amougou,anais,andre,andrea,andree,angela,angele,angelique,anicet,anita,anne,annette,annie,anthony,antoine,antoinette,antony,anyangwe,apollinaire,
ariane,arielle,aristide,armand,armel,armelle,arnaud,arsene,arthur,astou,astride,atanga,atangana,ateba,atemkeng,athanase,audrey,auguste,augustin,
aurelie,aurelien,awa,awono,aya,ayissi,ayoub,ayuk,aziz,bahoken,balkissa,baptiste,barbara,barnabe,barthelemy,basile,bassong,beatrice,bekolo,belinga,
benedicte,benjamin,benoit,bernadette,bernard,berthe,bertin,bertrand,bidias,bikele,bikoko,biloa,bitjoka,biyong,blaise,boniface,boris,boubakar,brenda,
brice,brigitte,bruno,bryan,calvin,camille,carine,carlos,carole,caroline,cassandra,catherine,cathy,cecile,cedric,celestin,celestine,celine,chantal,
charles,charline,charlotte,chatue,chimi,chloe,christelle,christian,christiane,christine,christophe,clarisse,claude,claudette,claudia,claudine,clementine,
clotilde,clovis,colette,collins,corinne,cynthia,cyril,cyrille,dalila,damien,danielle,david,deborah,delphine,denis,denise,derrick,diane,dibongue,didier,
dieudonne,dimitri,dipoko,djeukam,djibril,djomo,djoumessi,domche,dominique,donald,donatien,dorcas,doriane,dorothee,dylan,ebanda,ebode,ebogo,ebolo,
ebongue,eddy,edgar,edima,edimo,edith,edmond,edouard,edwige,ekambi,ekani,ekotto,elanga,elisabeth,elise,elodie,eloundou,elvira,elvis,emane,emeline,
emile,emilie,emma,emmanuel,emmanuelle,epoupa,eric,erica,erika,ernest,ernestine,essama,essomba,essono,estelle,esther,etame,etienne,eugene,eugenie,eva,
evelyne,ewane,eyenga,fabien,fabienne,fabiola,fabrice,fadimatou,falonne,fanny,fatima,fatimatou,fatou,ferdinand,fernand,florent,florian,fokou,fomekong,
fongang,fopa,fotie,fotsing,fouda,foumane,fozao,francine,franck,francois,francoise,frank,frederic,frederique,gabin,gabriel,gabrielle,gaelle,gaetan,
ganou,gaston,gautier,genevieve,georges,georgette,gerald,geraldine,gerard,gertrude,ghislain,ghislaine,gilbert,gilles,gisele,giselle,gladys,gregoire,
gregory,guemo,guiffo,guillaume,gustave,guy,gwladys,habib,hadja,hamadou,hamidou,hamza,hans,harouna,hassan,helene,henri,henriette,herman,hermann,
hermine,hermione,herve,hilaire,honorine,hortense,hubert,hugo,hugues,huguette,ibrahim,ibrahima,idriss,ines,irene,isabelle,ismael,issa,ivan,jacqueline,
jacques,jamila,jeanne,jeannette,jennifer,jeremie,jeremy,jerome,jessica,jiogue,joel,joelle,johanna,john,johnny,jonathan,jordan,josephine,josiane,judith,
jules,julie,julien,juliette,justin,justine,kader,kadidja,kamdem,kameni,kamga,karim,karine,karl,katia,kelly,kemajou,kenfack,kengne,kenmogne,kenne,
kenneth,kevin,khadija,killian,kouam,kouamou,kouemo,kylian,landry,larissa,laura,laure,laurence,laurent,laurentine,lea,leandre,lekeufack,leon,leonard,
leonie,leopold,leslie,leticia,lionel,lisa,loic,louis,louise,lucas,lucie,lucien,lucienne,lucresse,ludovic,lydia,lydie,lydienne,magloire,mamadou,manuel,
manuela,marcel,marceline,marcelle,marcellin,margot,mariam,mariama,marianne,marina,marius,marlene,marlyse,martha,marthe,martin,martine,maryse,mathias,
mathieu,mathilde,matthias,maurice,maximilien,maxwell,mballa,mbarga,mbassi,mbida,mbock,mboua,melanie,melissa,melvin,menye,merline,messina,meyong,
mfoumou,michael,michel,michele,michelle,mickael,minlo,mireille,miriam,monique,moussa,moustapha,muriel,mvogo,mvondo,myriam,nadege,nadia,nadine,nanfack,
naomi,natacha,natasha,nathalie,nathan,ndam,ndedi,ndjock,ndongmo,ndongo,ndzana,ndzie,nelly,nelson,ngah,nganou,ngassa,ngatchou,ngono,ngosso,ngoumou,
nguema,nguemo,nguimatsia,nguimfack,nicolas,nicole,nina,nkeng,nkengue,nkolo,nkoulou,nkwenti,nlend,noah,noelle,norbert,noubissi,noumbissi,nsangou,
ntamack,ntsama,nzie,odette,odile,olama,olinga,oliver,olivia,olivier,omgba,onana,ondoa,onguene,oscar,oumar,oumarou,ousmane,owona,pamela,pascaline,
patrice,patricia,patrick,paul,paule,paulette,paulin,pauline,pelagie,perrine,philippe,philomene,pierrette,rachel,raissa,ramatou,raoul,raphael,raymond,
raymonde,rebecca,regine,remi,remy,renaud,rene,renee,richard,rita,robert,roberto,rodolphe,rodrigue,roger,roland,rolande,romaric,romeo,romuald,ronald,
rosalie,rosine,roxane,ruben,ruth,ryan,sabine,sabrina,sadjo,salif,salome,samira,sammy,samson,samuel,sandra,sandrine,sarah,sebastien,serge,severin,
severine,sidonie,simon,simone,solange,sonia,sophie,stella,stephane,stephanie,stephen,steve,steven,suzanne,suzy,sylvain,sylvaine,sylvia,sylvie,tagne,
takam,talla,tamo,tankeu,tatiana,tatsinkou,tchakounte,tchana,tchatchoua,tchinda,tchoua,tchouameni,tchoupo,temgoua,teuma,theodore,theophile,theresa,
therese,thibaut,thierry,thomas,tiako,tientcheu,timothee,tobie,tony,toukam,towa,tsafack,tsague,tsala,tsogo,tueno,ulrich,ursule,valerie,vanessa,vera,
veronique,vicky,viviane,vladimir,voundi,wabo,wafo,wamba,wilfred,wilfried,william,willy,xavier,yann,yannick,yasmine,yaya,yemeli,yolande,yomi,youmbi,
youssef,youssouf,yvan,yves,yvette,yvonne,zacharie,zakaria,zambo,zanga,zeinab,zenabou,zobo,zogo}'::text[]) then 1
    when m = any ('{aime,ange,angel,aurore,blanche,celeste,charlie,cheikh,claire,clement,constant,daniel,desire,divine,edmonde,felicite,fidele,fleur,flora,flore,florence,
francis,germain,germaine,grace,innocent,isaac,jacob,jasmine,jean,jeannot,jonas,joseph,josephe,josue,junior,luc,madeleine,marc,marguerite,marie,marine,
martial,mary,matthieu,max,maxime,merveille,modeste,mohamadou,mohamed,mohammed,moise,muhammad,mustapha,narcisse,noel,olive,parfaite,pascal,pascale,
perle,pierre,placide,prince,princesse,romain,rosa,rose,salomon,sylvestre,urbain,valentin,valentine,victoire,victor,violette,yasmin}'::text[]) then 2 else 0 end from (select public.sans_accent(p_mot) as m) x
$$;

create function public.masquer_infos(p_texte text) returns text language plpgsql immutable set search_path = '' as $$
declare
  t text := public.masquer_contacts(p_texte); avant text := t;
  e constant text := '*****'; z constant text := E'\u0001';
  -- Mots qui suivent « je m'appelle » ou « mon nom est » sans donner de nom.
  s constant text := '(?!(?:pas|plus|jamais|comment|comme|aussi|toujours|souvent|personne|secret|secrète|priv[ée]e?|confidentielle?|anonyme|anonymous|rien|important|quand|parce|car|donc|alors|vraiment|demain|ici|là|stp|svp|hein|lol|mdr|un|une|le|la|les|ce|ça|quoi|trop|très|bien|mal|moi|toi|si|mais|et|ou|que|qui|dans|sur|pour|par|de|du|des|à|en|long|court|rare|beau|joli|moche|unique|facile|difficile|ridicule|banal)\y)';
begin
  t := regexp_replace(t, '(\yj\s?e?\s*(?:m\s?[''’]?\s?app?ell?e?|me\s+(?:pr[ée])?nomme)\s*:?\s+|\ymy\s+name\s+is\s+|\y(?:mon|ma)\s+(?:(?:vrai|petit|propre)\s+)?(?:nom|pr[ée]nom|blaze)(?:\s+(?:complet|entier|de\s+famille|de\s+naissance))?\s*(?:c\s?[''’]?\s?est|est|:)\s*)' || s || '[[:alpha:]][[:alpha:]''’\-]+', '\1' || z, 'gi');
  t := regexp_replace(t, z || '(?:[ \-]+[[:upper:]][[:alpha:]''’\-]+){1,3}', z, 'g');
  t := replace(t, z, e);
  t := regexp_replace(t, '(\y(?:mon|notre|son|leur)\s+adresse(?:\s+(?:exacte|compl[èe]te))?\s*(?:c\s?[''’]?\s?est|est|:)\s*)' || s || '[^\s.!?*][^.!?\n*]{1,59}', '\1' || e, 'gi');
  t := regexp_replace(t, '(\y(?:j\s?[''’]?\s?h?abite|on\s+habite|je\s+loge|ma\s+maison\s+est|chez\s+moi\s+c\s?[''’]?\s?est)\s+(?:juste\s+)?)(?:au\s+\d+|à\s+c[ôo]t[ée]\s+d|a\s+cot[ée]\s+d|derri[èe]re|en\s+face\s+d|pr[èe]s\s+d|non\s+loin\s+d|(?:au|vers\s+le|apr[èe]s\s+le)\s+(?:carrefour|march[ée]|rond|niveau)|vers\s+l|apr[èe]s\s+l|avant\s+l)[^.!?\n*]{0,60}', '\1' || e, 'gi');
  t := regexp_replace(t, '(\y(?:mon|notre)\s+quartier\s*(?:c\s?[''’]?\s?est|est|s[''’]appelle|:)\s*)' || s || '[[:alpha:]][\w''’\-]+', '\1' || e, 'gi');
  t := regexp_replace(t, '\y(?:[Cc]arrefour|[Ll]otissement|[Ii]mpasse|[Rr]uelle|[Rr]oute|[Rr]ond[\s\-]point|[Vv]illa)\s+(?:(?:de|du|des|la)\s+|d[''’])*[A-ZÉ][\w\-]+', e, 'g');
  t := regexp_replace(t, '\y(?:appartement|appart|porte|chambre|villa|bloc|maison|lot)\s+(?:n\s?[°ºo]|num[ée]ro)\s*\d+\w?', e, 'gi');
  return case when t = avant then t else btrim(t) end;
end $$;

create function public.masquer_noms(p_texte text) returns text language plpgsql immutable set search_path = '' as $$
declare
  t text := p_texte; e constant text := '*****'; w text[]; g int[] := '{}'; i int; n int; mots int; k text; v text; lettres text;
  q constant text := '(?:bastos|akwa|bonapriso|bonanjo|bonamoussadi|bonamouang|bonab[ée]ri|bonadibong|makepe|mak[ée]p[ée]|logbessou|logpom|logbaba|ndogbong|ndogpassi|ndogbati|ndokoti?|nkongmondo|nyalla|deido|b[ée]panda|new[\s\-]?bell|yassa|kotto|cit[ée]\s+(?:des\s+)?(?:palmiers|sic|verte|cicam)|pk\s?\d{1,2}|mvan|mvog[\s\-]+\w+|biyem[\s\-]?assi|mendong|essos|mokolo|tsinga|nlongkak|ngousso|emana|messassi|nkolbisson|nkoldongo|nkolmesseng|ekounou|odza|mimboman|mel[eé]n|obili|ngoa[\s\-]?ekell?[ée]|mbankolo|briqueterie|elig[\s\-]+\w+|efoulan|ahala|simbock|oyom[\s\-]?abang|nsimeyong|nkomo|kondengui)';
begin
  -- Quartiers : seulement quand on dit y être, ou quand c'est tout le message.
  t := regexp_replace(t, '(\y(?:habite|vis|reste|loge|suis|dors|cr[èe]che|maison|chez\s+moi|quartier|rendez-vous|rdv|retrouve|rejoins|viens|passe)\y[^.!?\n*]{0,25}?)\y' || q || '\y', '\1' || e, 'gi');
  if t ~* ('^\W*(?:(?:oui|moi|c\s?[''’]?est|je|suis|à|a|au|vers|ici)\y\W*)*' || q || '\W*(?:et\s+toi\W*)?$') then return e; end if;
  -- Nom épelé : « P a u l », « k.e.v.i.n ».
  if t ~ '^\W*(?:[[:alpha:]][\s._\-]+){2,}[[:alpha:]]\W*$' and public.genre_nom(regexp_replace(t, '[^[:alpha:]]', '', 'g')) > 0 then return e; end if;

  select array_agg(m[1] order by o) into w from regexp_matches(t, '([[:alpha:]]+|[^[:alpha:]]+)', 'g') with ordinality as x (m, o);
  n := coalesce(array_length(w, 1), 0); if n = 0 then return t; end if;
  select count(*) into mots from unnest(w) u where u ~ '^[[:alpha:]]';
  for i in 1..n loop g[i] := case when w[i] ~ '^[[:alpha:]]{2}' and char_length(w[i]) <= 20 then public.genre_nom(w[i]) else 0 end; end loop;
  for i in 1..n loop
    continue when g[i] = 0;
    k := case when i > 2 and w[i - 1] ~ '^[ \-]+$' then public.sans_accent(w[i - 2]) end;
    -- Saint-Patrick, la Saint-Valentin : ce ne sont pas des personnes d'ici.
    if k in ('saint', 'sainte', 'st', 'ste', 'san', 'santa') then g[i] := 0; continue; end if;
    if g[i] = 2 then
      lettres := btrim(regexp_replace(t, '[^[:alpha:]]+', ' ', 'g'));
      if not (w[i] ~ '^[[:upper:]]' and i + 2 <= n and w[i + 1] ~ '^[ \-]$' and g[i + 2] > 0 and w[i + 2] ~ '^[[:upper:]]')
        and not (w[i] ~ '^[[:upper:]]' and i > 2 and w[i - 1] ~ '^[ \-]$' and g[i - 2] = 1)
        and not (public.sans_accent(lettres) ~ ('^(?:(?:oui|moi|c est|cest|je suis|c|est) )*' || public.sans_accent(w[i]) || '(?: et (?:toi|vous))?$'))
        and not (w[i] ~ '^[[:upper:]]' and public.sans_accent(array_to_string(w[greatest(1, i - 6):i - 1], '')) ~ '(?:moi c ?[''’]? ?est|appelle?[ \-]moi|m[''’]appell?ent?|m[''’]appeler|je suis) +$')
      then g[i] := 0; end if;
    end if;
  end loop;
  -- « Moi c'est Untel », « appelle-moi Untel » : un mot avec majuscule suffit.
  for i in 4..n loop
    if g[i] = 0 and w[i] ~ '^[[:upper:]][[:lower:]]' and public.sans_accent(array_to_string(w[greatest(1, i - 6):i - 1], '')) ~ '(?:^|[^[:alpha:]])(?:moi,? c ?[''’]? ?est|appell?e[ \-]moi|appell?ez[ \-]moi|on m[''’]appelle|tu peux m[''’]appeler) +$' then g[i] := 1; end if;
  end loop;
  -- Le reste du nom : mots avec majuscule collés à un prénom reconnu.
  for i in 3..n loop
    if g[i] = 0 and g[i - 2] > 0 and w[i - 1] ~ '^[ \-]$' and w[i] ~ '^[[:upper:]][[:lower:]]+' then g[i] := 1; end if;
  end loop;
  for i in reverse n - 2..1 loop
    if g[i] = 0 and g[i + 2] > 0 and w[i + 1] ~ '^[ \-]$' and w[i] ~ '^[[:upper:]][[:lower:]]{2,}' and (i > 1 and w[i - 1] !~ '[.!?\n]' or mots <= 3)
      and public.sans_accent(w[i]) <> all ('{salut,bonjour,bonsoir,coucou,hello,hey,moi,oui,non,merci,mon,ton,son,avec,pour,chez,cher,chere,monsieur,madame,papa,maman,tonton,tata,saint,sainte,comme,quand,mais,que,tiens,bravo,avant,selon,vive}') then g[i] := 1; end if;
  end loop;
  v := '';
  for i in 1..n loop v := v || case when g[i] > 0 then e else w[i] end; end loop;
  if v = p_texte then return p_texte; end if;
  return regexp_replace(v, '\*{5}(?:[ \-]\*{5})+', e, 'g');
end $$;

-- Réponse courte à « tu t'appelles comment ? » ou « quel quartier ? ».
create function public.reponse_directe(p_question text, p_reponse text) returns boolean language plpgsql immutable set search_path = '' as $$
declare q text := public.sans_accent(p_question); r text := public.sans_accent(p_reponse); nom boolean; lieu boolean;
begin
  nom := q ~ '\y(?:t|vous)\s?[''’]?\s?app?ell?es?z?\y|\yt[''’]appelles?\y|\y(?:ton|votre)\s+(?:(?:vrai|petit)\s+)?(?:nom|prenom|blaze)\y|\yyour\s+name\y|\ym[''’]appelle\s+\*|\ynom\s+(?:c[''’]est|est)\s+\*';
  lieu := q ~ '\y(?:ton|votre)\s+(?:adresse|quartier)\y|\yquel\s+quartier\y|\yhabites?\s+(?:ou\s+)?exactement\y|\you\s+exactement\y|\yta\s+maison\s+est\y';
  if not nom and not lieu then return false; end if;
  r := regexp_replace(r, '[\s,.!]*(?:et\s+(?:toi|vous))?[\s?!.]*$', '');
  r := regexp_replace(r, '^\W*(?:(?:oui|bon|ok|ah|euh|moi|c\s?[''’]?\s?est|je\s+suis|a|au|vers)\y[\s,:]*)+', '');
  if lieu then r := btrim(regexp_replace(r, '\y(?:le|la|les|du|de|des|l)\y[''’]?', '', 'g')); end if;
  if r = '' or p_reponse ~ '\?\s*$' and p_reponse !~* 'et\s+(?:toi|vous)\s*\?' then return false; end if;
  return coalesce(array_length(regexp_split_to_array(btrim(r), '\s+'), 1), 0) <= case when lieu then 4 else 3 end
    and r !~ '\y(?:je|j|tu|il|on|pas|non|nan|oui|ok|pourquoi|secret|jamais|rien|personne|lol|mdr|haha|hihi|devine|anonyme|anonymous|interdit|ici|toi|quoi|comment|que|qui|le|la|les|un|une|des|pardon|desole|dommage|mystere|plus|tard|d|accord|merci|salut|bonsoir|bonjour|ca|va|bien|douala|yaounde|cameroun|bafoussam|garoua|maroua|bamenda|buea|limbe|kribi|paris|france|\*+)\y' and r !~ '\*';
end $$;

create or replace function public.publier(p_sujet text, p_texte text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare m uuid := public.membre(); t text := public.masquer_noms(public.masquer_infos(public.nettoyer(p_texte))); v uuid;
begin
  perform public.freiner(m, 'pensee', 3, 86400, 'Tu as publié tes 3 pensées du jour. Reviens demain.');
  insert into public.pensees (auteur, sujet, texte) values (m, p_sujet, left(t, 280)) returning id into v;
  return v;
end $$;

create or replace function public.repondre(p_pensee uuid, p_texte text) returns void
language plpgsql security definer set search_path = '' as $$
declare m uuid := public.membre(); t text := public.masquer_noms(public.masquer_infos(public.nettoyer(p_texte)));
begin
  if not exists (select 1 from public.pensees p join public.profils a on a.id = p.auteur
    where p.id = p_pensee and not a.suspendu and not public.bloques(m, p.auteur)) then raise exception 'Cette pensée n''existe plus.'; end if;
  perform public.freiner(m, 'reponse_min', 5, 60, 'Doucement. Attends une minute avant de répondre encore.');
  perform public.freiner(m, 'reponse_jour', 100, 86400, 'Tu as beaucoup répondu aujourd''hui. Reviens demain.');
  insert into public.reponses (pensee, auteur, texte) values (p_pensee, m, left(t, 280));
end $$;

-- Renvoie aussi « nom » : un nom ou un quartier a été masqué.
create or replace function public.ecrire(p_id uuid, p_texte text) returns text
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
  -- Nom ou quartier cité, ou réponse directe à la question : masqué, sans compter comme un essai.
  if etat = 'ok' and exists (select 1 from (select z.* from public.messages z where z.conversation = p_id
      and z.cree_le > clock_timestamp() - interval '10 minutes' order by z.n desc limit 4) x where x.de_a <> moi and public.reponse_directe(x.texte, brut)) then t := '*****'; end if;
  t := public.masquer_noms(t);
  if etat = 'ok' and t <> brut then etat := 'nom'; end if;
  insert into public.messages (conversation, de_a, texte) values (p_id, moi, left(t, 500));
  return etat;
end $$;

revoke execute on function public.masquer_infos(text), public.masquer_contacts(text), public.sans_accent(text), public.genre_nom(text), public.masquer_noms(text), public.reponse_directe(text, text) from public;
