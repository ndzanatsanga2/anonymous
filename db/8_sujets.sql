-- 28 sujets. La liste est à un seul endroit : pour en ajouter, remplacer cette fonction (et SUJETS dans public/app.js).
create function public.sujets_connus() returns text[] language sql immutable set search_path = '' as $$
  select array['confessions','relations','sexe','humour','musique','cinema','manga','gaming','sport','danse','mode','cuisine','voyage','livres','art','famille','reves','bienetre',
    'etudes','travail','argent','tech','science','auto','nature','animaux','politique','croyances']
$$;
revoke execute on function public.sujets_connus() from public;
alter table public.profils drop constraint profils_sujets_check,
  add constraint profils_sujets_check check (sujets <@ public.sujets_connus() and cardinality(sujets) <= cardinality(public.sujets_connus()));
alter table public.pensees drop constraint pensees_sujet_check,
  add constraint pensees_sujet_check check (sujet = any (public.sujets_connus()));
