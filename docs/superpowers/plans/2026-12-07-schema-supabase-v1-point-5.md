# Schéma Supabase v1, point 5 : guide n8n

> Détail du point 5 du plan `docs/superpowers/plans/2026-12-07-schema-supabase-v1.md` (fiche « Guide n8n »). Le plan principal n'est pas modifié.

**Branche :** `feat/lot44-guide-n8n`, créée depuis `feat/lot44-schema-supabase`, dans le worktree `wt-p5-guide-n8n`.

**Objectif :** réécrire `docs/branchement-back.md` pour que l'équipe n8n bascule ses workflows des tables `test_*` (et d'Airtable) vers les tables v1, sans rien toucher en base. La bascule elle-même revient à l'équipe n8n.

**Sources qui font foi :**
- `supabase/migrations/*_schema_v1_structure.sql`, `*_schema_v1_thematiques.sql`, `*_schema_v1_securite.sql` (schéma réel en production) ;
- la spec `docs/superpowers/specs/2026-12-07-schema-supabase-v1-design.md` (D1 à D10, Q3 ouverte) ;
- le contrat WF3 du front : `api.js` (`estReponseValide`) et `data/fournee.json` ;
- les noms de colonnes des `test_*`, lus en production le 7/12 (`information_schema.columns`, lecture seule).

**Contraintes :** aucune écriture en base ; clé `service_role` seulement dans n8n ; textes en français, sans tiret long ; pas de push ni de PR sans l'accord de Delio.

## Tâches

### Tâche 5.1 : relever le contrat existant

- [x] Lire le guide actuel, la spec, le plan, les trois migrations.
- [x] Relever les champs de WF3 que le front exige (`ref`, `rang`, `titre`, `feu`, les trois notes entières de 1 à 5) et ceux qu'il affiche (`url`, `source`, `raisonFeu`, `axe`, `thematiques`, `resume`, `pourToi`).
- [x] Relever les colonnes des `test_*` pour donner à l'équipe n8n la correspondance « ancien champ, nouvelle colonne ».

**Écart constaté :** le brief du point 5 décrit « WF2 collecte, WF4 note ». La spec de la feuille de route (`2026-11-17-front-roadmap-design.md`) et le guide actuel disent : WF1 collecte et note (Gemini), WF2 traite l'inscription Tally, WF4 fait la sélection du matin. Le guide suit le dépôt et couvre aussi WF1, puisqu'il écrit `article`. À confirmer par l'équipe n8n (liste en fin de guide).

### Tâche 5.2 : réécrire le guide

- [x] Garder tel quel ce qui reste vrai : mode démo, `config.js`, réglages Auth, Tally, visite guidée, critères renommés, suppression du compte (mise à jour : la cascade fait maintenant presque tout), tests de bout en bout, retour en démo.
- [x] Nouvelle section « Tables v1 et clé `service_role` » : qui écrit quoi, règles PostgREST (pas d'`id` envoyé, e-mail en minuscules, upsert seulement sur une vraie contrainte unique).
- [x] WF1 : `source`, `article`, `article_theme`, `article_job_role`, `job_role`, `article_metric_snapshot`, colonne par colonne depuis `test_articles` et `test_source`.
- [x] WF2 : `profile` depuis `test_form_tally`, `profile_theme`, `profile_job_role`, invitation puis `profile.auth_user_id`, `app_metadata`.
- [x] Livrer une fournée : `profile_article` (WF2 pour la première, WF4 chaque matin).
- [x] WF3 : nouveau chemin jeton, compte, profil, fournée du jour ; contrat de réponse inchangé ; remplacement à venir par `ma_fournee()` (point 4).
- [x] WF4 : lectures (profil, retours, sujets ignorés, mises de côté) et écritures.
- [x] Q3 : les deux cas (par abonné dans WF4, par article dans WF1 recopiée par abonné), sans trancher.
- [x] Section `retours` : table créée en production (point 1), politiques (point 2) ; lecture par n8n par `user_id`.
- [x] Section jeu : remplacer le schéma indicatif par un renvoi aux tables réelles.
- [x] Liste « À confirmer par l'équipe n8n ».

### Tâche 5.3 : vérifier et commiter

- [x] Chaque table et colonne citée existe dans les migrations (relecture croisée).
- [x] Aucun tiret long dans les fichiers modifiés.
- [x] Commit sur `feat/lot44-guide-n8n` : `docs(supabase): guide n8n pour le schéma v1 (lot 44, point 5)`. Pas de push.

## Points à reprendre par d'autres points

- **Point 4 (`ma_fournee()`)** : le guide fixe pour WF3 « compte sans profil : `invalide` ; rien de livré aujourd'hui (heure de Paris) : `attente` ; lignes sans note écartées ». `ma_fournee()` doit suivre les mêmes règles, ou le guide sera corrigé.
- **Point 9** : la suppression des `test_*` attend que l'équipe n8n confirme la bascule de WF1 à WF4.
