# Audit de cohérence des noms, schéma v1

**Date :** 7 décembre 2026, après fusion des PR #54 à #58.
**Périmètre :** les 22 tables v1 du schéma `public` (hors `test_*`, appelées à disparaître au point 9).
**Décision déjà prise :** on reste en snake_case (D1). La proposition camelCase du collègue est écartée.

## 1. Ce qui est cohérent

- Tout est en snake_case ASCII, en minuscules, sans guillemets nécessaires.
- Clés étrangères : `<table>_id` partout où la cible est un `id` (`article_id`, `theme_id`, `job_role_id`, `profile_id`, `publication_id`, `source_id`).
- Rattachement : les tables n8n pointent vers `profile_id`, les tables du front vers `user_id` (D1, D2). C'est voulu.
- Langue par famille (D1) : tables n8n en anglais (`created_at`, `published_at`), tables du front en français (`cree_le`, `maj_le`, `publie_le`).

## 2. Singulier ou pluriel des tables

Aujourd'hui, la règle de fait est : **tables n8n au singulier, tables du front au pluriel**.

| Au singulier (11) | Au pluriel (10) |
| --- | --- |
| `article`, `article_theme`, `article_job_role`, `article_metric_snapshot`, `job_role`, `profile`, `profile_article`, `profile_job_role`, `profile_theme`, `source`, `theme`, `jeu_progression` | `apify_lectures`, `ignores`, `jeu_cartes`, `jeu_decouvertes`, `jeu_lectures`, `jeu_titres`, `mises_de_cote`, `publications`, `publication_chiffres`, `retours` |

Proposition de noms au singulier :

| Actuel | Proposé | Remarque |
| --- | --- | --- |
| `apify_lectures` | `apify_lecture` | |
| `ignores` | `ignore` | `ignore` n'est pas un mot réservé de Postgres |
| `jeu_cartes` | `jeu_carte` | |
| `jeu_decouvertes` | `jeu_decouverte` | |
| `jeu_lectures` | `jeu_lecture` | |
| `jeu_titres` | `jeu_titre` | |
| `mises_de_cote` | `mise_de_cote` | |
| `publications` | `publication` | |
| `publication_chiffres` | `publication_releve` | une ligne = un relevé de chiffres à une date ; `publication_chiffre` se lit mal |
| `retours` | `retour` | |

**Colonnes de quantité : à garder au pluriel.** `impressions`, `reactions`, `republications`, `commentaires`, `contacts`, `points`, `levain_jours`, `reading_minutes` sont des nombres de choses. Au singulier, `impression = 12` changerait le sens. Règle proposée : *table au singulier, colonne de quantité au pluriel* (comme `comment_count`).

### Ce que coûterait le passage au singulier

Les 10 tables sont **vides en production** (0 ligne chacune) et le site est en mode démo : aucun utilisateur réel n'est touché. C'est le moment le moins cher pour le faire ; le coût augmentera dès la bascule en mode réel.

| Élément | Impact |
| --- | --- |
| Migration | 10 `alter table … rename to`. Postgres suit seul les clés étrangères, les politiques RLS et les index. Les noms d'index, de séquences et de politiques gardent l'ancien nom (cosmétique, renommables dans la même migration). |
| Fonction `apify_reserver()` | Son corps (plpgsql) cite `apify_lectures` en texte : **elle casserait sans erreur à la migration**. À recréer dans la même migration. `ma_fournee()` et `private.current_profile_id()` ne citent aucune de ces tables. |
| Front | Une quinzaine de chaînes dans 3 fichiers : `store.js` (`mises_de_cote`, `ignores`, `publications`, `publication_chiffres`), `jeu.js` (la constante `TABLES`), `retours.js` (`rest/v1/retours`). `api/linkedin/apify.js` n'appelle que la fonction. |
| n8n | **Aucun** : n8n n'écrit dans aucune de ces tables (guide du point 5). |
| Tests | `tests/store-reel.test.js`, `jeu-reel.test.js`, `retours.test.js`, `apify-limite.test.js` ; `supabase/tests/01_structure.sql`, `01_contraintes.sql`, `02_securite.sql`, `07_apify.sql`. |
| Docs | `docs/branchement-back.md` (sections du front), spec v1 (D6, D9, D10). |

Estimation : un lot de la taille d'un point du lot 44 (une migration, 3 fichiers du front, 8 fichiers de test, 2 docs), validable en local et sans risque pour les données.

## 3. Autres incohérences relevées

Par ordre d'utilité :

1. **`publications.brouillon` (text)** contient le texte du post, brouillon ou publié, alors que `statut` vaut aussi `'brouillon'`. Le nom fait croire à un booléen. Proposé : `texte`.
2. **`jeu_progression.points_jour` est une date**, pas un nombre (jour du dernier gain de points). Proposé : `points_le`.
3. **Clés vers `theme.slug` sans suffixe** : `jeu_titres.thematique` et `jeu_progression.titre_affiche` pointent vers `theme(slug)`, alors que partout ailleurs une clé s'appelle `<cible>_<colonne>`. Proposé : `thematique` peut rester (lisible), `titre_affiche` aussi ; à documenter plutôt qu'à renommer.
4. **Booléens nommés de trois façons** : `source.is_active`, `profile.newsletter_opt_in`, `jeu_progression.actif`. Acceptable par famille (anglais / français), mais `is_active` est le seul avec `is_`. À laisser, ou passer à `active` pour n8n.
5. **`retours.abonne_id` (text)** à côté de `user_id` : reste du mode démo (identifiant local). En mode réel, `user_id` suffit. À vérifier dans `retours.js` avant de le supprimer.
6. **Mélange français et anglais dans `article`** : `feu`, `feu_reason`, `propension` à côté de `durability`, `level`, `axis`. Ce sont les termes du contrat front (`feu`, `propension`) ; `feu_reason` est hybride. Proposé : laisser, c'est le vocabulaire métier, ou `feu_raison` si on touche à `article`.
7. **Types de `rank`** : `integer` dans `profile_article`, `smallint` dans `profile_theme` et `profile_job_role`. Sans conséquence ; à aligner (`smallint`) si on fait une migration.
8. **Suffixe `_le` pour des dates et des horodatages** : `vue_le`, `cuite_le` sont des `date`, `mis_le`, `cree_le` des `timestamptz`. Sans conséquence.

## 4. Décision du 7 décembre 2026

**Delio garde la convention actuelle** : tables du front au pluriel et en français, tables du back (n8n) au singulier et en anglais. Aucun renommage de table. La règle, à appliquer aux futures tables :

- table remplie par n8n : anglais, singulier, rattachée à `profile_id` ;
- table écrite par le front : français, pluriel, rattachée à `user_id` ;
- colonne de quantité : pluriel.

Suite de la section 3, traitée le même jour (migration `colonnes_coherence`) :

- **Corrigés** : 1 (`publications.brouillon` devient `texte`), 2 (`jeu_progression.points_jour` devient `points_le`), 7 (`profile_article.rank` passe en `smallint`).
- **Gardés tels quels, après vérification** :
  - 3 : `thematique` et `titre_affiche` restent lisibles ; leur cible (`theme.slug`) est documentée dans le guide.
  - 4 : `is_active` (n8n, anglais) et `actif` (front, français) suivent chacun la langue de leur famille ; renommer `is_active` ne ferait que changer le contrat n8n.
  - 5 : `retours.abonne_id` est **redondant** avec `user_id` : le guide le présente comme une simple aide au rapprochement, que l'abonné peut falsifier, et demande à n8n de se fier à `user_id`. Gardé pour l'instant (inoffensif) ; le supprimer toucherait `retours.js`, `auth.js` et leurs tests. À décider plus tard.
  - 6 : `feu` et `propension` sont le vocabulaire du contrat front ; `feu_reason` suit l'anglais de sa table. Pas de changement.
  - 8 : `_le` pour une date ou un horodatage, sans conséquence.

## 5. Recommandation initiale (non retenue pour les tables)

- Faire le passage au singulier **maintenant**, en un lot, tant que les tables sont vides et le site en démo, en y joignant les points 1 et 2 ci-dessus (`texte`, `points_le`), qui touchent les mêmes fichiers.
- Laisser les points 3 à 8 en l'état, ou les traiter plus tard : leur gain est faible.
- Fixer la règle dans la spec : *tables au singulier ; colonnes de quantité au pluriel ; anglais pour les tables n8n, français pour celles du front*.
