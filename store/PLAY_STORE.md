# Fiche Google Play (brouillon)

Le nom est choisi : Anonymous. Les pages légales restent à compléter.

## Textes

**Nom (30 caractères au plus)** : Anonymous

**Description courte (80 au plus)** : Des pensées et des conversations, sans photo, sans abonnés, sans likes.

**Description complète**

Ici, on découvre les gens par ce qu'ils pensent.

LE MUR
Partage une pensée sur la musique, l'humour, le travail, les relations et d'autres sujets. Réponds à celles des autres, vote, lance un sondage. Chaque jour, une question pour tous. Le soir, les confessions de 21 h disparaissent après 24 heures. Aucun compteur public : ni abonnés, ni vues, ni likes. Tes chiffres restent privés.

LES SALONS
Rejoins un salon par thème : amour, travail et argent, famille, études, foi, sport.
Parle cinq minutes avec une personne au hasard. Si vous en avez envie tous les deux, la conversation continue une heure, puis un jour, puis sans limite.

SANS E-MAIL NI NUMÉRO
L'application te donne un surnom ; un mot de passe suffit. Un code de secours, affiché une seule fois, permet de retrouver ton compte.

DES RÈGLES CLAIRES
Un filtre masque des numéros et des liens. Tu peux signaler un texte et bloquer une personne. Chaque signalement est examiné par une personne.

Réservé aux personnes de 18 ans ou plus. Les insultes, les demandes d'argent et l'échange de coordonnées sont interdits.

## Images

- Icône : `public/icone-512.png`
- Bannière : `store/banniere.png` (1024 x 500)
- Captures : `store/capture-1.png` à `capture-4.png` (1080 x 1920, textes fictifs)

## Réponses proposées pour Play Console

À relire avec les questions affichées le jour de l'envoi : la personne qui publie en est responsable.

| Rubrique | Réponse |
|---|---|
| Catégorie | Réseaux sociaux |
| Public cible | 18 ans et plus uniquement |
| Accès des mineurs | Activer le blocage des mineurs. Obligatoire pour le chat anonyme ou au hasard |
| Publicité | Non |
| Contenu créé par IA | Oui : Bulle répond par de courts textes, toujours marqués « IA ». Chaque réponse peut être signalée. Les textes publics peuvent aussi être traduits par une IA, avec la mention « Traduit par l'IA » |
| Contenu des utilisateurs | Oui : textes publics et messages privés. Signalement, blocage et modération présents |
| Échange de coordonnées | Interdit par les règles et filtré, mais le filtre n'est pas parfait |
| Règles de confidentialité | `/confidentialite.html` (anglais : `/privacy.html`) |
| Suppression du compte | `/suppression.html` (anglais : `/delete-account.html`) |
| Protection des mineurs | `/protection-mineurs.html` (anglais : `/child-safety.html`), avec le nom et l'adresse d'une personne à contacter |
| Accès pour l'examen | Un compte d'essai créé pour Google, surnom et mot de passe |

**Sécurité des données**

- Données collectées : surnom, pensées et réponses, votes et « moi aussi », messages de l'application, sujets choisis (qui peuvent révéler des opinions politiques ou religieuses, la vie sexuelle ou la santé, facultatifs), empreinte de l'adresse IP contre les abus.
- Partage avec d'autres sociétés : non, sauf les hébergeurs Vercel et Neon, qui travaillent pour le service.
- Chiffrement pendant le transport : oui. Pas de chiffrement de bout en bout.
- Suppression possible : oui.

## Étapes

1. Confirmer l'adresse du site et l'identifiant. Au besoin, changer `identifiant` et `site` dans `android/gradle.properties`.
2. Compléter et publier les pages légales.
3. Ouvrir le compte développeur Google.
4. Créer la clé d'envoi, la garder en lieu sûr, puis fabriquer le fichier `.aab`.
5. Envoyer le fichier dans un test fermé.
6. Copier dans `public/.well-known/assetlinks.json` l'empreinte SHA-256 de la clé de signature donnée par Google. Sans elle, une barre d'adresse s'affiche en haut de l'application.
7. Compte personnel récent : garder au moins 12 testeurs inscrits pendant 14 jours de suite, puis demander la publication.

## Fabriquer l'application

```bash
cd android && CLE_FICHIER=/chemin/envoi.jks CLE_MDP=... gradle bundleRelease
```
