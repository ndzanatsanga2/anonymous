-- Bulle, l'IA qui répond aux pensées restées seules. Elle est toujours présentée comme une IA.
-- Éteinte au départ : « suspendu » sert d'interrupteur (aussi dans Modération : Suspendre / Rétablir).
alter table public.profils drop constraint profils_role_check, add constraint profils_role_check check (role in ('membre','moderateur','ia'));
create unique index profils_une_ia on public.profils (role) where role = 'ia';
insert into public.profils (surnom, role, suspendu) values ('Bulle', 'ia', true);

-- Ce que Bulle peut lire pour répondre : la pensée et ses réponses, sans surnom. Vide si elle doit se taire :
-- éteinte, bloquée, une autre personne a répondu, ou déjà quatre réponses.
create function public.ia_contexte(p_pensee uuid, p_membre uuid, p_suite boolean) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('sujet', p.sujet, 'texte', p.texte, 'suite', coalesce(r.l, '[]'))
  from public.pensees p join public.profils b on b.role = 'ia' and not b.suspendu
  cross join lateral (select jsonb_agg(jsonb_build_object('ia', x.auteur = b.id, 'texte', x.texte) order by x.cree_le, x.id) as l,
    count(*) filter (where x.auteur = b.id) as siennes, count(*) filter (where x.auteur not in (b.id, p.auteur)) as autres, count(*) as n,
    (array_agg(x.auteur order by x.cree_le desc, x.id desc))[1] as dernier from public.reponses x where x.pensee = p.id) r
  where p.id = p_pensee and p.auteur = p_membre and not public.bloques(p_membre, b.id) and r.autres = 0
    and case when p_suite then r.siennes between 1 and 3 and r.dernier = p_membre else r.n = 0 end
$$;
create function public.ia_repondre(p_pensee uuid, p_membre uuid, p_suite boolean, p_texte text) returns void
language sql security definer set search_path = '' as $$
  insert into public.reponses (pensee, auteur, texte)
  select p_pensee, b.id, left(public.masquer_noms(public.masquer_infos(public.nettoyer(p_texte, 2000))), 280) from public.profils b
  where b.role = 'ia' and public.ia_contexte(p_pensee, p_membre, p_suite) is not null
$$;
revoke execute on function public.ia_contexte, public.ia_repondre from public;

create or replace function public.moi() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('surnom', surnom, 'sujets', sujets, 'role', role, 'suspendu', suspendu, 'a_avertir', a_avertir, 'a_accepter', conditions_le is null,
    'ia', exists (select 1 from public.profils b where b.role = 'ia' and not b.suspendu and not public.bloques(public.uid(), b.id)))
  from public.profils where id = public.uid()
$$;

create or replace function public.lire_pensee(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare m uuid := public.membre(); v jsonb;
begin
  select jsonb_build_object('id', p.id, 'surnom', a.surnom, 'sujet', p.sujet, 'texte', p.texte,
    'cree_le', date_trunc('minute', p.cree_le), 'a_moi', p.auteur = m, 'reponses', coalesce((
      select jsonb_agg(jsonb_build_object('id', r.id, 'surnom', r.surnom, 'texte', r.texte, 'a_moi', r.auteur = m, 'ia', r.ia) order by r.cree_le, r.id)
      from (select r.*, b.surnom, b.role = 'ia' as ia from public.reponses r join public.profils b on b.id = r.auteur
        where r.pensee = p.id and not b.suspendu and not public.bloques(m, r.auteur)
          and not exists (select 1 from public.masques k where k.membre = m and k.cible = r.id)
        order by r.cree_le desc limit 200) r), '[]'))
  into v from public.pensees p join public.profils a on a.id = p.auteur
  where p.id = p_id and not a.suspendu and not public.bloques(m, p.auteur)
    and not exists (select 1 from public.masques k where k.membre = m and k.cible = p.id);
  return v;
end $$;
