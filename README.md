# Anonymous (nom provisoire)

Réseau social anonyme entre utilisateurs, sans aucun chiffre visible. Application web installable, en français, pour adultes.

- `public/` : l'application. `config.js` contient l'adresse et la clé **publique** du projet Supabase, rien d'autre.
- `supabase/` : tables, règles d'accès et fonction serveur `compte`.
- `tests/acces.mjs` : tests des règles d'accès avec plusieurs comptes, sur la base locale seulement.

## Étapes

1. Comptes : fait
2. Mur des pensées : fait
3. Conversation aléatoire : fait
4. Protection et modération : fait

## Mise en ligne

Sur un projet Supabase neuf, jamais sur celui d'une autre application :

```bash
npx supabase link --project-ref REFERENCE_DU_PROJET
```

```bash
npx supabase db push
```

```bash
npx supabase functions deploy compte
```

Dans Supabase, **désactiver les inscriptions publiques** (Authentication > Sign In / Providers) et garder la connexion par e-mail active : elle sert avec des adresses techniques fictives.

Pour nommer une personne à la modération, dans l'éditeur SQL de Supabase :

```sql
update public.profils set role = 'moderateur' where surnom = 'SON_SURNOM';
```

`supabase.js` est la version 2.121.0 de `@supabase/supabase-js`, copiée telle quelle. Les polices Figtree et Gabarito sont sous licence SIL OFL 1.1.
