# Schéma Supabase v1 : plan d'implémentation

> **Pour les agents :** une session par point (choix de Delio). Le point 1 est détaillé ci-dessous ; chaque autre point détaille ses propres tâches au démarrage de sa session, en partant de sa fiche (section « Points 2 à 9 »). Étapes en cases à cocher (`- [ ]`).

**Objectif :** faire de Supabase la base unique du projet (socle, comptoir, jeu), avec un schéma propre, protégé par RLS, rempli à partir des tables `test_*`, puis brancher n8n et le front dessus.

**Architecture :** deux familles de tables. Celles que remplit n8n (clé `service_role`, noms anglais) et celles qu'écrit le front avec le jeton de l'abonné (RLS `user_id = auth.uid()`, noms français). La fournée est servie par une fonction `ma_fournee()` au format actuel de WF3.

**Technique :** Supabase (Postgres 17, projet `team42 Project`, ref `zrzclttzuejlefmcmuwe`), outils MCP Supabase (`execute_sql`, `apply_migration`, `list_migrations`, `get_advisors`), Docker `postgres:17` pour valider le SQL hors production, front HTML/JS sans framework, tests `node --test "tests/*.test.js"`.

**Spec :** `docs/superpowers/specs/2026-12-07-schema-supabase-v1-design.md` (décisions D1 à D10 validées le 7/12). Le SQL de sa section 5 fait foi.

## Contraintes globales

- **Aucune écriture en base sans l'accord explicite de Delio, action par action** (chaque `apply_migration`, chaque `execute_sql` qui écrit). Les lectures sont libres.
- Tout SQL est d'abord validé dans un Postgres jetable (Docker `postgres:17` + `supabase/tests/stub_auth.sql`), jamais directement en production.
- Chaque migration appliquée a son fichier dans `supabase/migrations/`, nommé `<version>_<nom>.sql`, où `<version>` est celle que renvoie `list_migrations` après application (renommer le fichier si besoin).
- Nommage (D1) : snake_case ; tables n8n en anglais ; tables écrites par le front en français (`retours`, `mises_de_cote`, `ignores`, `publications`, `publication_chiffres`, `jeu_*`).
- Toute table de `public` a le RLS activé, sans exception.
- La clé `service_role` n'apparaît jamais dans le dépôt ni dans le front. `config.js` reste en mode démo sur `main` (un test le vérifie).
- Ne jamais lire ni modifier `.env`, `.env.local` ni aucun fichier de secrets.
- Les tables `test_*` ne sont ni modifiées ni supprimées avant le point 9. Leurs comptes de référence : 74, 844, 13, 13.
- Textes en français, sans tiret long. Commits et PR : seulement avec l'accord de Delio, sur une branche par point, jamais sur `main`.

## Points de vigilance (Review Focus)

1. **Une table du collègue n'est plus vide au moment de la suppression** (il a pu y insérer depuis le 7/12) : la migration doit échouer sans rien supprimer. Test : garde-fou en tête de migration, tâche 1.3.
2. **Les `test_*` doivent sortir intactes** du point 1 : comptes 74, 844, 13, 13 avant et après. Tâche 1.5.
3. **Un même e-mail en casse différente** (`Lea@x.fr` et `lea@x.fr`) doit être refusé dans `profile`. Tâche 1.2, test `email_insensible_casse`.
4. **Une note hors de 1 à 5** (0, 6) doit être refusée, comme le front le ferait. Tâche 1.2, test `notes_bornees`.
5. **Deux brouillons pour le même article et le même abonné**, ou un post `publie` sans date, doivent être refusés. Tâche 1.2, tests `un_seul_brouillon` et `publie_sans_date`.

---

## Point 1 : structure

**Branche :** `feat/lot44-schema-supabase` (créée le 7/12 depuis `main`, contient la spec et ce plan).

**Fichiers :**
- Créer : `supabase/migrations/20261207103624_enable_rls_new_tables.sql` (reconstitution de la migration du 7/12, déjà appliquée)
- Créer : `supabase/migrations/<version>_schema_v1_structure.sql`
- Créer : `supabase/migrations/<version>_schema_v1_thematiques.sql`
- Créer : `supabase/tests/stub_auth.sql` (imite `auth` de Supabase dans un Postgres nu)
- Créer : `supabase/tests/01_structure.sql` (liste les anomalies ; zéro ligne = conforme)
- Créer : `supabase/tests/01_contraintes.sql` (blocs qui doivent lever une erreur ; s'arrête au premier échec)

**Interfaces :**
- Consomme : rien.
- Produit : les 21 tables de la spec, RLS activé, sans politique ; `theme` rempli avec les 12 thématiques (`slug`, `name`) ; `supabase/tests/stub_auth.sql` réutilisé par les points 2 à 4. Les points suivants s'appuient sur les noms exacts de la section 5 de la spec.

### Tâche 1.1 : reconstituer la migration du 7/12

- [ ] **Étape 1 :** écrire `supabase/migrations/20261207103624_enable_rls_new_tables.sql` avec les 16 `alter table … enable row level security` appliqués le 7/12 (texte exact : spec, section 2, et `list_migrations`).
- [ ] **Étape 2 :** vérifier que `list_migrations` renvoie bien la version `20261207103624` et le nom `enable_rls_new_tables`.
- [ ] **Étape 3 :** commit (avec l'accord de Delio) : `chore(supabase): migration du 7/12 versionnée dans le dépôt`.

### Tâche 1.2 : banc d'essai local et tests

- [ ] **Étape 1 : `supabase/tests/stub_auth.sql`.** Crée le schéma `auth`, la table `auth.users (id uuid primary key)`, la fonction `auth.uid()` (renvoie `current_setting('request.jwt.claim.sub', true)::uuid`, ou `null`), et les rôles `anon`, `authenticated`, `service_role` (ce dernier `bypassrls`), avec `if not exists` ou équivalent pour pouvoir le rejouer.
- [ ] **Étape 2 : `supabase/tests/01_structure.sql`.** Une seule requête qui renvoie `(anomalie, objet)` pour :
  - chacune des 21 tables attendues absente de `public` (`source`, `article`, `theme`, `article_theme`, `job_role`, `article_job_role`, `article_metric_snapshot`, `profile`, `profile_theme`, `profile_job_role`, `profile_article`, `retours`, `mises_de_cote`, `ignores`, `publications`, `publication_chiffres`, `jeu_progression`, `jeu_cartes`, `jeu_decouvertes`, `jeu_lectures`, `jeu_titres`) ;
  - toute table de `public` sans RLS ;
  - toute table de `public` ni attendue ni préfixée `test_` (par exemple `user`, `authentification`, `userSession`) ;
  - chacun des 12 `slug` de la tâche 1.4 absent de `theme`.
- [ ] **Étape 3 : `supabase/tests/01_contraintes.sql`.** Des blocs `do` qui tentent une écriture interdite et lèvent `ÉCHEC: <nom>` si elle passe. Noms et attentes :
  - `notes_bornees` : `article.durability = 0`, puis `= 6`, refusés (`check_violation`) ;
  - `feu_valide` : `article.feu = 'bleu'` refusé ;
  - `email_insensible_casse` : deux `profile` avec `Lea@x.fr` et `lea@x.fr`, le second refusé (`unique_violation`) ;
  - `un_seul_brouillon` : deux `publications` au statut `brouillon` pour le même `user_id` et le même `article_id`, la seconde refusée ;
  - `publie_sans_date` : une `publications` au statut `publie` avec `publie_le` vide, refusée ;
  - `urn_linkedin` : `linkedin_urn = 'abc'` refusé, `'urn:li:share:123'` accepté ;
  - `article_publie_protege` : supprimer un article qui a une `publications` est refusé (`foreign_key_violation`) ;
  - `cascade_compte` : supprimer la ligne `auth.users` d'un abonné efface son `profile`, ses `publications` et ses `jeu_cartes`.
- [ ] **Étape 4 : vérifier que les tests échouent.** Dans un conteneur jetable : `docker run --rm -d --name pq-test -e POSTGRES_PASSWORD=test postgres:17`, attendre `docker exec pq-test pg_isready -U postgres`, puis jouer chaque fichier depuis l'outil Bash (pas PowerShell, qui ne connaît pas `<`) : `docker exec -i pq-test psql -U postgres -v ON_ERROR_STOP=1 < supabase/tests/stub_auth.sql`, puis de même `01_structure.sql`. Attendu : 21 lignes « table manquante » (+ 12 thématiques ou une erreur sur `theme`).

### Tâche 1.3 : migration de structure

- [ ] **Étape 1 : écrire `schema_v1_structure.sql`**, dans cet ordre, en une seule migration (donc tout ou rien) :
  1. un bloc `do` qui **lève une erreur si l'une des 16 tables du collègue contient au moins une ligne** ;
  2. `drop table` des 16 tables du collègue, listées explicitement en une instruction, **sans `cascade`** ;
  3. les 11 tables n8n et les 9 tables du front, **exactement** comme la section 5 de la spec ;
  4. `retours`, table et index seulement, comme `docs/branchement-back.md` section 7 (ses politiques viennent au point 2) ;
  5. `enable row level security` sur les 21 tables.
- [ ] **Étape 2 : valider en local.** Jouer la migration dans `pq-test`, puis `01_structure.sql` (attendu : seulement les 12 lignes « thématique manquante ») et `01_contraintes.sql` après avoir inséré 2 thématiques et 2 utilisateurs de test (attendu : aucune ligne `ÉCHEC`).
- [ ] **Étape 3 : relire en production avant d'écrire.** Comptes des 16 tables du collègue (attendu : 0 partout) et des `test_*` (74, 844, 13, 13).
- [ ] **Étape 4 : demander l'accord de Delio**, en citant les 16 tables supprimées et les 21 créées. Sans « oui » explicite, s'arrêter là.
- [ ] **Étape 5 : appliquer** avec `apply_migration` (nom `schema_v1_structure`), puis renommer le fichier selon la version de `list_migrations`.

### Tâche 1.4 : les 12 thématiques

- [ ] **Étape 1 : écrire `schema_v1_thematiques.sql`** : un `insert into public.theme (slug, name)` des 12 lignes de `Jeu.THEMATIQUES` (`jeu.js`), `name` = `libelle` :
  `llms` LLMs · `video` Vidéo · `image` Image · `automatisation` Automatisation et agents · `cybersecurite` Cybersécurité · `grandes-firmes` Actualité des grandes firmes · `monetisation` Monétisation · `finance` Finance et spéculation · `hardware` Hardware · `ia-entreprise` IA en entreprise · `ecosystemes` Ecosystèmes · `rd` Ingénierie R&D.
- [ ] **Étape 2 : valider en local**, puis `01_structure.sql` : attendu 0 ligne.
- [ ] **Étape 3 : accord de Delio, puis appliquer** (`apply_migration`, nom `schema_v1_thematiques`) et renommer le fichier.

### Tâche 1.5 : vérification en production

- [ ] **Étape 1 :** `01_structure.sql` en production via `execute_sql` (lecture seule) : 0 ligne.
- [ ] **Étape 2 :** comptes des `test_*` : 74, 844, 13, 13.
- [ ] **Étape 3 :** `get_advisors` sécurité : aucune alerte `rls_disabled` (les avis « RLS sans politique » sont attendus jusqu'au point 2).
- [ ] **Étape 4 :** `docker rm -f pq-test`, puis commit (avec l'accord de Delio) : `feat(supabase): schéma v1, structure et thématiques (lot 44, point 1)`.

---

## Points 2 à 9 : fiches

Chaque session lit la spec et ce plan, puis détaille ses tâches avant de toucher à quoi que ce soit.

| # | Point | Après | Livrable | Bloqué par |
| --- | --- | --- | --- | --- |
| 2 | **Sécurité** | 1 | Fonction `private.current_profile_id()` (schéma non exposé, `security definer`, `search_path` fixé) ; politiques de D8 (référentiels lisibles par `authenticated`, articles livrés seulement, ses propres lignes `profile*`) ; politiques des tables du front (`user_id = (select auth.uid())`, `publication_chiffres` par la publication) ; les 2 politiques de `retours` du guide. Tests locaux par rôle (`anon` ne voit rien, un abonné ne voit pas les lignes d'un autre, un abonné ne peut pas écrire `profile`). | |
| 3 | **Reprise** | 1 | Nouvelle sauvegarde, puis reprise des `test_*` selon la section 6 de la spec ; `article.id` = ancien `id_article` (séquence recalée) ; ligne d'origine dans `raw_payload` ; rapport des lignes écartées ; contrôle par comptes. | Q2 (URL des 2 sources), Q4 (les 7 du Tally) |
| 4 | **`ma_fournee()`** | 2, 3 | Fonction qui renvoie `{ etat, prenom, articles }` au format validé par `estReponseValide` (`api.js`), thématiques comprises ; `etat: 'attente'` si rien de livré aujourd'hui. Tests sur les données reprises. | |
| 5 | **Guide n8n** | 2 | `docs/branchement-back.md` réécrit pour le nouveau schéma : ce que WF2, WF3 et WF4 lisent et écrivent, `profile.auth_user_id` rempli à l'invitation. La bascule des workflows revient à l'équipe n8n. | Q3 confirmée par n8n |
| 6 | **Front, fournée** | 4 | `api.js` appelle `ma_fournee()` (RPC Supabase) au lieu du webhook ; repli sur l'exemple inchangé ; tests `node --test` à jour. | |
| 7 | **Front, comptoir** | 2 | `store.js` et `fournil.html` en mode réel vers les tables de D9 (mode démo inchangé) ; tests. | Q6 (limite Apify) |
| 8 | **Front, jeu** | 2 | `jeu.js` en mode réel vers les tables de D10 (mode démo inchangé) ; tests. | |
| 9 | **Ménage** | 5 fait côté n8n | Nouvelle sauvegarde, puis suppression des `test_*` avec l'accord de Delio. | |

Après les points 1 et 2, les points 3, 5, 7 et 8 sont indépendants : chacun peut avoir sa session, sa branche et sa PR.

---

## Point 2 : détail

**Branche :** `feat/lot44-schema-supabase` (partagée avec le point 1, qui tourne en même temps). Conteneur local : `pq-test-p2`, jamais `pq-test`.

**Fichiers :**
- Créer : `supabase/migrations/<version>_schema_v1_securite.sql`
- Créer : `supabase/tests/02_securite.sql` (blocs qui lèvent `ÉCHEC: <nom>` ; s'arrête au premier échec ; tout est annulé à la fin)
- Lire sans modifier : `supabase/tests/stub_auth.sql`, les migrations `*_schema_v1_structure.sql` et `*_schema_v1_thematiques.sql` du point 1

**Interfaces :**
- Consomme : les 21 tables de la spec, section 5, et `retours` (guide, section 7), RLS activé sans politique (point 1) ; `auth.uid()` et les rôles `anon`, `authenticated`, `service_role` (`stub_auth.sql`).
- Produit : `private.current_profile_id()` (renvoie le `profile.id` de l'abonné connecté, ou `null`), réutilisable par `ma_fournee()` (point 4) ; les politiques ci-dessous.

**Constat en production (7/12, lecture) :** les privilèges par défaut de `public` donnent tous les droits de table à `anon` et `authenticated`. Seul le RLS protège donc les tables. Les tests locaux reproduisent ces droits avant de jouer les rôles.

### Tâche 2.1 : tests de sécurité

- [ ] **Étape 1 : écrire `supabase/tests/02_securite.sql`.** Mise en place en `postgres` : droits de Supabase sur `public` (`grant all on all tables … to anon, authenticated, service_role`), deux comptes A et B dans `auth.users`, leurs `profile`, une source, deux articles, l'article 1 livré à A (`profile_article`), l'article 2 livré à B seulement, une ligne par abonné dans chaque table du front. Puis, rôle par rôle (`set local role`, `set local request.jwt.claim.sub`) :
  - `anon_ne_lit_rien` : 0 ligne visible dans chacune des 21 tables (`retours` comprise) ; insertion dans `retours` refusée ;
  - `fonction_profil` : `private.current_profile_id()` renvoie le profil de A pour A ; `anon` ne peut pas l'exécuter ;
  - `referentiels_lisibles` : A lit `source`, `theme`, `job_role` ;
  - `article_livre_seulement` : A lit l'article 1, pas l'article 2, ni ses `article_theme` / `article_job_role` ; `article_metric_snapshot` invisible ;
  - `profil_a_soi` : A voit son seul `profile` et ses seules lignes `profile_*` ;
  - `profil_en_lecture_seule` : `update profile set role = 'admin'` ne touche aucune ligne et le rôle reste `user` ; insertion dans `profile` et `profile_article` refusée ; écriture sur `article` refusée ;
  - `lignes_des_autres` : A ne voit aucune ligne de B dans les 10 tables du front, ne peut ni insérer avec le `user_id` de B, ni modifier ou supprimer une ligne de B (0 ligne touchée) ;
  - `chiffres_des_autres` : A ne peut pas ajouter de `publication_chiffres` à la publication de B ;
  - `ecrire_ses_lignes` : A écrit ses propres `retours`, `mises_de_cote`, `ignores`, `publications` (puis la passe en `publie`), `publication_chiffres`, `jeu_progression`, `jeu_cartes`, `jeu_decouvertes`, `jeu_lectures`, `jeu_titres`, avec `user_id` rempli par défaut.
- [ ] **Étape 2 : vérifier qu'ils échouent.** `docker run --rm -d --name pq-test-p2 -e POSTGRES_PASSWORD=test postgres:17`, puis `stub_auth.sql`, les deux migrations du point 1, et `02_securite.sql`. Attendu : arrêt sur une erreur (fonction `private.current_profile_id` absente ou premier `ÉCHEC`).

### Tâche 2.2 : migration de sécurité

- [ ] **Étape 1 : écrire `schema_v1_securite.sql`** :
  1. schéma `private` (non exposé à l'API) ; `usage` donné à `authenticated` seulement ;
  2. `private.current_profile_id()` : `language sql`, `stable`, `security definer`, `set search_path = ''`, `select id from public.profile where auth_user_id = (select auth.uid())` ; `execute` retiré à `public` et `anon`, donné à `authenticated` ;
  3. lecture `authenticated` sur `source`, `theme`, `job_role` (`using (true)`) ;
  4. lecture de `article`, `article_theme`, `article_job_role` si une ligne `profile_article` existe pour l'abonné et l'article (D8 : « une ligne `profile_article` existe pour lui ») ;
  5. lecture de ses lignes : `profile` (`auth_user_id = (select auth.uid())`), `profile_theme`, `profile_job_role`, `profile_article` (`profile_id = (select private.current_profile_id())`) ;
  6. les 8 tables du front à `user_id` : 4 politiques chacune (`select`, `insert`, `update`, `delete`), `user_id = (select auth.uid())` en `using` et en `with check` ;
  7. `publication_chiffres` : `select` et `insert` si la publication visée appartient à l'abonné ; ni modification ni suppression (historique des validations, D9) ;
  8. `retours` : les 2 politiques du guide, texte exact ;
  9. rien pour `anon`, rien en écriture sur `profile*`, `article*`, `source`, `theme`, `job_role`, `article_metric_snapshot`.
- [ ] **Étape 2 : valider en local.** Rejouer dans un `pq-test-p2` neuf : `stub_auth.sql`, migrations du point 1, `schema_v1_securite.sql`, puis `02_securite.sql`. Attendu : aucun `ÉCHEC`, tous les `ok:` affichés. Puis rejouer `01_structure.sql` (attendu : 0 ligne, ou les 12 thématiques si la migration des thématiques n'est pas jouée) et `01_contraintes.sql` (aucun `ÉCHEC`), pour vérifier que le point 2 ne casse pas le point 1.

### Tâche 2.3 : production

- [ ] **Étape 1 :** `list_migrations` : `schema_v1_structure` **et** `schema_v1_thematiques` présentes. Sinon, s'arrêter là et le dire.
- [ ] **Étape 2 :** demander l'accord explicite de Delio en listant les politiques créées. Sans « oui », s'arrêter là.
- [ ] **Étape 3 :** `apply_migration` (nom `schema_v1_securite`), renommer le fichier selon la version renvoyée par `list_migrations`.
- [ ] **Étape 4 :** `get_advisors` sécurité : plus d'avis « RLS sans politique » sur les 21 tables et `retours` (hors `test_*`) ; relire `pg_policies` (nombre et noms attendus).
- [ ] **Étape 5 :** `docker rm -f pq-test-p2`, puis commit de ces seuls fichiers (avec l'accord de Delio) : `feat(supabase): schéma v1, sécurité RLS (lot 44, point 2)`.
