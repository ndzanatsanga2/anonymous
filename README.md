# Anonymous

Réseau social anonyme entre utilisateurs, sans compteur public (chacun voit seulement ses propres chiffres, dans son profil). Application web installable, en français, pour adultes.

- `public/` : l'application, sans framework.
- `api/index.js` : le serveur (fonction Vercel). Comptes, sessions, et appel des seules fonctions SQL prévues.
- `db/` : tables et règles (PostgreSQL, hébergé par Neon). `migrer.mjs` installe les nouveaux fichiers à chaque mise en ligne.
- `version.mjs` : à chaque mise en ligne, marque la version. Les téléphones se mettent à jour seuls, à un moment calme.
- `tests/` : serveur local et tests d'accès avec plusieurs comptes.

Aucune clé n'est dans le code. Vercel fournit `DATABASE_URL`, ajoutée en reliant la base Neon au projet.

Le minuteur, le filtre, les accords et les droits sont dans `db/`. Le serveur prend un rôle (`appli`) qui ne peut lire aucune table.

## Surnoms et débats

Chaque membre garde le même surnom partout. Seul l'auteur d'une confession de 21 h signe d'un surnom tiré au hasard (table `pseudos`). Les votes, la question du jour (table `questions`, une par jour, en boucle), les salons et les confessions sont dans `db/12_debats.sql`. Un fichier de `db/` déjà en ligne ne se modifie pas : tout changement va dans un nouveau fichier.

## Notifications

Le serveur crée ses clés d'envoi à la première utilisation et les garde dans la table `reglages`. Une notification de commentaire montre le surnom et le début du texte, et ouvre le commentaire. Pour les messages privés et les confessions, elle ne contient ni surnom ni texte.

## Traduction

Le bouton « Traduire » (`COMPTE.traduire` dans `api/index.js`, tables et droits dans `db/18_anglais.sql`) envoie un texte du mur ou un commentaire à Groq, sans surnom, avec la même clé que Bulle. Rien ne part si l'auteur n'a pas donné son accord ou a bloqué Bulle. Le résultat est gardé dans `traductions` et disparaît avec le texte. Les messages privés ne passent jamais par là.

## Bulle, l'IA

Quand une personne publie, Bulle lui répond (sauf si elle l'a désactivée dans son profil) en quelques mots, toujours avec la mention « IA ». Elle passe par Groq et reçoit le sujet et les textes, jamais le surnom. Elle se tait dès qu'un autre membre a répondu, et après quatre réponses.

Elle est éteinte à l'installation. Dans l'application, un compte de modération colle la clé Groq dans Profil, Modération, puis allume Bulle. La clé est gardée dans la table `reglages`, jamais dans le code.

## Tester en local

Avec une base PostgreSQL locale vide, 16 ou plus, et `DATABASE_URL` qui la vise :

```bash
npm install && npm run migrer && npm run local
```

Puis, dans un autre terminal :

```bash
npm test
```

## Modération

Pour nommer une personne, dans l'éditeur SQL de Neon :

```sql
update public.profils set role = 'moderateur' where surnom = 'SON_SURNOM';
```

Langue des menus : les textes sont écrits en français dans `public/app.js`, et `public/en.js` les traduit à l'affichage (une ligne = « français|anglais »). Un texte ajouté ou changé dans l'application, `api/index.js` ou `db/` doit donc être ajouté aussi dans `public/en.js`, sinon il reste en français. Ce que les membres écrivent porte `translate="no"` et n'est jamais traduit. Les pages légales existent en deux versions à garder identiques : `conditions`/`terms`, `confidentialite`/`privacy`, `protection-mineurs`/`child-safety`, `suppression`/`delete-account`.

Les polices Figtree et Archivo sont sous licence SIL OFL 1.1. Le logo et les personnages de profil sont des dessins originaux, faits par le code (`bulle` et `motif` dans `public/app.js`). Aucune photo.
