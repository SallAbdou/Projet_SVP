# Schéma Supabase v1, point 3 : reprise des données `test_*`

> Détail du point 3 du plan `2026-12-07-schema-supabase-v1.md` (fiche « Reprise »). Le plan principal n'est pas modifié ici. Spec : `docs/superpowers/specs/2026-12-07-schema-supabase-v1-design.md`, section 6 et réponses du 7/12 (section 7).

**Branche :** `feat/lot44-schema-supabase` (partagée). Conteneur local : `pq-test-p3`, jamais un autre.

**Fichiers :**
- Créer : `supabase/migrations/<version>_schema_v1_reprise.sql`
- Créer : `supabase/tests/03_reprise.sql`
- Créer : ce fichier (plan et rapport des lignes écartées)
- Lire sans modifier : `stub_auth.sql`, les migrations des points 1 et 2

**Interfaces :**
- Consomme : les tables v1 (point 1), `theme` rempli (12 thématiques, `name` identique aux libellés de `Thématiques`), les politiques du point 2 (sans effet : la migration tourne en `postgres`).
- Produit : `source`, `article`, `job_role`, `article_theme`, `article_job_role` remplis, `article.id` = ancien `id_article`, séquence recalée. Le point 4 teste `ma_fournee()` sur ces articles.

## Décisions de Delio (7/12)

- Q2 : « Hacker News · arXiv » et « Hacker News · IA » créées avec l'URL `https://news.ycombinator.com`.
- Q4 : les 13 réponses Tally sont des réponses de test. Aucun profil repris ; leurs e-mails ne sont ni lus ni recopiés.
- `article.id` garde `id_article` ; chaque ligne d'origine va dans `raw_payload` ; 3 lignes vides écartées ; 3 URL en double gardées ; 3 lignes pétri sans article écartées et signalées.

## Constats sur les données (lecture du 7/12, comptes uniquement)

- `test_source` (74) : `id_Sources` vide partout (donc `legacy_id` vide) ; `Actif` vaut `checked` (56) ou vide (18) ; `Fiabilité` vide partout ; `Langue` `EN` (57) ou `FR` (17) ; `source_Tier` 1 à 3. **1 source sans URL** (« YouTube, Aki (L'Esprit Cyber) », 0 article) alors que `source.url` est obligatoire.
- `test_articles` (844) : `id_article` de 1 à 844, unique, jamais vide. 3 lignes vides (titre, URL, source, notes vides). 128 articles sur les 2 sources absentes de `test_source`. Notes `"1,0"` à `"5,0"`, aucune hors bornes. `Feu` et `Niveau` dans les valeurs admises. `Publié le` au format `J/MM/AAAA h:mmam` (du 13/10 au 12/11/2026). `Thématiques` : exactement les 12 noms de `theme`. `Métiers` : 5 métiers et `Tous` (52 articles, dont 2 avec un autre métier). `File` : 9 articles, identifiants `kbP1x5e` et `xVW1oGo`.
- `test_articles_pétri` (13) : 2 abonnés (`kbP1x5e`, `xVW1oGo`), 3 lignes sans article, 10 lignes dont le titre (`Titre (from Article)`) désigne un article unique.

## Règles de conversion

| Vers | Depuis | Règle |
| --- | --- | --- |
| `source.name`, `url`, `tier`, `language` | `source_Name`, `source_URL`, `source_Tier`, `Langue` | langue en minuscules (`en`, `fr`) |
| `source.is_active` | `Actif` | `checked` vrai, vide faux |
| `source.reliability`, `legacy_id` | `Fiabilité`, `id_Sources` | vides (aucune valeur) |
| `source.access_type` | | défaut `rss` |
| `article.id` | `id_article` | `overriding system value`, puis `setval` au maximum |
| `article.source_id` | `Source` | par nom |
| `article.title`, `url`, `summary`, `axis`, `feu`, `feu_reason`, `level`, `subject`, `language` | `Titre`, `URL`, `Résumé`, `Axe`, `Feu`, `Raison feu`, `Niveau`, `Sujet`, `Langue` | tels quels |
| `article.published_at` | `Publié le` | `to_timestamp(…, 'DD/MM/YYYY HH12:MIam')`, heure de Paris |
| `article.durability`, `propension` | `Durabilité`, `Propension` | `"4,0"` vers 4 |
| `article.raw_payload` | ligne complète | `to_jsonb`, dont `Lien offre`, `Tier` et `File` |
| `theme` / `article_theme` | `Thématiques` | découpage sur la virgule, rattachement par `theme.name`, origine `ai` |
| `job_role` / `article_job_role` | `Métiers` | découpage sur la virgule, un `job_role` par métier |

## Tâches

### Tâche 3.1 : sauvegarde

- [x] `pg_dump` du schéma `public` (structure et données) par Docker `postgres:17`, lancé par Delio, qui saisit le mot de passe. Fichier hors dépôt : `C:\Users\MAISON\Pain app\sauvegarde_team42_avant_reprise.sql`.
- [x] Vérifier la taille du fichier et la présence des `COPY` des 4 `test_*` et des tables v1.

### Tâche 3.2 : test, puis migration

- [x] Écrire `supabase/tests/03_reprise.sql` : blocs qui lèvent `ÉCHEC: <nom>`. Comptes attendus, notes entre 1 et 5, chaque article rattaché à une source, séquence recalée (un `insert` sans id prend `max(id) + 1`), `raw_payload` rempli partout, `test_*` intactes.
- [x] Le jouer dans `pq-test-p3` avant la migration : attendu, arrêt sur le premier `ÉCHEC`.
- [x] Écrire la migration : garde-fou (erreur si `source`, `article`, `job_role`, `article_theme`, `article_job_role` ou `profile_article` contient une ligne), puis les insertions, puis `setval`.

### Tâche 3.3 : validation locale

- [x] `pq-test-p3` neuf : `stub_auth.sql`, les 4 migrations du dépôt, puis un extrait des 3 `test_*` (sans `test_form_tally`, sans la colonne `Prénom` de pétri), puis la migration, puis `03_reprise.sql`. Attendu : aucun `ÉCHEC`.
- [x] Rejouer la migration : attendu, arrêt sur le garde-fou, rien d'écrit.
- [x] Rejouer `01_structure.sql`, `01_contraintes.sql`, `02_securite.sql` : aucune régression.

### Tâche 3.4 : production

- [x] Accord explicite de Delio, comptes attendus à l'appui.
- [x] `apply_migration` (nom `schema_v1_reprise`), renommer le fichier selon `list_migrations`.
- [x] Comptes réels par `count(*)`, `03_reprise.sql` en lecture, `test_*` intactes (74, 844, 13, 13), `get_advisors` sécurité.
- [ ] `docker rm -f pq-test-p3` (fait), commit des seuls fichiers du point 3 avec l'accord de Delio.

## Questions tranchées par Delio (7/12, « oui, les trois »)

1. **Pétri et `File` sans profil.** `profile_article` exige un profil. Sans profil (Q4), rien n'est écrit dans `profile_article` ; `File` reste dans `raw_payload`, les lignes pétri restent dans `test_articles_pétri` et dans la sauvegarde. Le point 4 crée ses propres profils de test.
2. **Source sans URL** (« YouTube, Aki (L'Esprit Cyber) », 0 article) : reprise avec `https://www.youtube.com`.
3. **Métier `Tous`** (52 articles) : relié aux 5 métiers réels, pas de métier `Tous`.

## Validation locale (7/12, `pq-test-p3`)

- Rejeu : `stub_auth.sql`, 16 tables vides du collègue (pour que les migrations du point 1 se rejouent), les 4 migrations du dépôt, extrait des 3 `test_*` tiré de la sauvegarde du matin (sans `test_form_tally`, colonne `Prénom` vidée).
- `03_reprise.sql` avant migration : `ÉCHEC: comptes_attendus (source : 0 au lieu de 76)`, comme attendu.
- Après migration : 9 contrôles `ok` (comptes, `test_*` intactes, notes, sources, ids, `raw_payload`, dates, sources créées, séquence).
- Second passage de la migration : arrêt sur le garde-fou, rien d'écrit. Prochain article : id 845.
- Dates : `1/11/2026 12:15am` donne `2026-11-01 00:15+01`, `6/10/2026 5:34am` donne `2026-10-06 05:34+02`.
- Non-régression : `01_contraintes.sql` et `02_securite.sql` sans `ÉCHEC`. `01_structure.sql` signale 3 `test_*` sans RLS : artefact de l'extrait local (le RLS n'y est pas recopié), sans lien avec la reprise.

**Constat à signaler.** `test_source` contient déjà « Hacker News, liens arXiv » et « Hacker News, recherche IA » (flux hnrss.org). Les 2 noms absents (« Hacker News · arXiv », « Hacker News · IA ») en sont probablement d'anciens libellés. La migration applique la décision Q2 (2 nouvelles sources) ; rattacher plutôt ces 128 articles aux sources existantes reste possible si Delio le préfère.

## Application en production (7/12)

- Sauvegarde avant écriture : `C:\Users\MAISON\Pain app\sauvegarde_team42_avant_reprise.sql` (583 Ko, dump complet ; `test_*` 74, 844, 13, 13 ; `theme` 12 ; tables v1 vides).
- Migration appliquée avec l'accord de Delio : version `20261207131216`, nom `schema_v1_reprise`.
- Comptes réels (`count(*)`) : `source` 76, `article` 841, `job_role` 5, `article_theme` 1644, `article_job_role` 865, `profile` 0, `profile_article` 0. Plus grand id 844, séquence à 844 (prochain id 845).
- `test_*` intactes : 74, 844, 13, 13.
- `03_reprise.sql` joué en lecture en production : tous les contrôles passent.
- `get_advisors` sécurité : seulement des avis INFO « RLS sans politique » sur `article_metric_snapshot` (voulu, D8) et les 4 `test_*`. Aucune alerte nouvelle.

## Rapport des lignes écartées

| Table d'origine | Lignes | Raison | Où elles restent |
| --- | --- | --- | --- |
| `test_articles` | `id_article` 1, 2, 3 | entièrement vides (ni titre, ni URL, ni source, ni note) | `test_articles`, sauvegarde |
| `test_articles_pétri` | 3 lignes | colonne `Article` vide : aucun article désigné | `test_articles_pétri`, sauvegarde |
| `test_articles_pétri` | 10 lignes | article trouvé, mais aucun profil (Q4) : pas de `profile_article` possible | `test_articles_pétri`, sauvegarde |
| `test_articles` (`File`) | 10 liaisons sur 9 articles | aucun profil (Q4) | `article.raw_payload ->> 'File'` |
| `test_form_tally` | 13 | réponses de test (Q4), non lues | `test_form_tally`, sauvegarde |

Gardées : les 3 paires d'URL en double (articles 146 et 156, 190 et 191, 444 et 445). « Lien offre » (pertinence au niveau de l'article) n'a pas de colonne : elle reste dans `raw_payload`.

## Reste à faire

- Point 4 : aucun profil ni `profile_article` réel à servir ; les tests de `ma_fournee()` devront créer leurs propres profils.
- Commit des 3 fichiers du point 3, avec l'accord de Delio.
