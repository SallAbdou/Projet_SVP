# Point 8 : front, jeu (détail)

**Branche :** `feat/lot44-jeu` (depuis `feat/lot44-schema-supabase`), worktree `wt-p8-jeu`.

**Objectif :** en mode réel, `jeu.js` lit et écrit la progression dans les tables de D10 (`jeu_progression`, `jeu_cartes`, `jeu_decouvertes`, `jeu_lectures`, `jeu_titres`) par l'API REST de Supabase, avec le jeton de l'abonné, comme `retours.js`. Le mode démo (`localStorage` `pq-jeu`) ne change pas d'un octet de comportement.

## Plan court

1. **Contrainte :** les pages appellent `Jeu.lireCompte(stockage(), …)`, `Jeu.cuire(stockage(), …)` de façon synchrone, et `fournil.html` (point 7) ne doit pas être modifié. Donc les fonctions publiques gardent leur signature.
2. **Choix :** un « magasin » au format `{ getItem, setItem }` branché dans `jeu.js` (`Jeu.brancher(magasin)`). Branché, il remplace le stockage passé par la page ; non branché (démo, tests existants), rien ne change.
3. Le magasin réel (`Jeu.avecSupabase(config, deps)`) :
   - `charger()` : lit les 5 tables (cartes et lectures avec l'article et ses thématiques par `article_theme → theme.slug`), reconstruit le compte (`Jeu.reel.compteDepuisLignes`), le garde en mémoire et en cache (`localStorage` `pq-jeu-reel`, clé distincte de la démo) ;
   - `setItem` : compare le compte écrit au précédent (`Jeu.reel.requetesEcriture`) et envoie, dans l'ordre, des upserts PostgREST par table (jamais de suppression) ; refuse d'écrire tant que `charger()` n'a pas abouti, pour ne jamais écraser la base avec un compte vide ;
   - `ref` d'une carte = `String(article.id)` (spec, D8) ; une `ref` non numérique n'est pas envoyée.
4. Q5 : les points sont écrits par le navigateur ; le plafond de 3 lectures par jour reste appliqué par `lire()`, pas par la base.
5. Aucune migration : toutes les colonnes nécessaires existent (vérifié dans `20261207122719_schema_v1_structure.sql`).

## Tâches

### Tâche 8.1 : conversions pures (TDD)
- [x] Tests `tests/jeu-reel.test.js` : `compteDepuisLignes` (progression, cartes avec titre, source, axe, thématiques en libellés, découvertes du jour seulement, lectures, titres par slug) ; `requetesLecture` (5 GET, en-têtes `apikey` et `Bearer`).
- [x] Les voir échouer, puis écrire le code dans `jeu.js`.

### Tâche 8.2 : écritures (TDD)
- [x] Tests : `requetesEcriture(config, jeton, avant, apres, maintenantIso)` ne renvoie rien si rien ne change ; upsert `jeu_progression` (`on_conflict=user_id`, dates vides en `null`) ; cartes neuves ou modifiées (`on_conflict=user_id,article_id`) ; découvertes et lectures neuves (`resolution=ignore-duplicates`) ; titres (`on_conflict=user_id,thematique`) ; `ref` non numérique ignorée.

### Tâche 8.3 : magasin réel et branchement (TDD)
- [x] Tests avec `fetch` simulé : écriture refusée avant `charger()` (`decouvrir` rend `ok: false`, aucun appel) ; après `charger()`, `decouvrir`, `cuire`, `lire`, `choisirTitre`, `activer` envoient les bonnes requêtes ; panne réseau ou 401 signalée par `etat()` sans casser le jeu ; `debrancher()` rend le comportement démo.
- [x] Branchement navigateur au bas de `jeu.js` : seulement si `PQ_MODE === 'reel'`, `PQ_CONFIG` et `Auth` présents ; événement `pq-jeu-charge` émis après chargement.

### Tâche 8.4 : non-régression et commit
- [x] `node --test tests/*.test.js` : tout au vert (494 tests avant le point 8). `config.js` inchangé.
- [x] Commit : `feat(jeu): mode réel vers les tables de D10 (lot 44, point 8)`. Pas de push ni de PR sans l'accord de Delio.

## Limites connues (à suivre)
- Les pages rendent le jeu au chargement, avant la fin de `charger()` : à la toute première visite en mode réel (cache vide), la progression s'affiche vide jusqu'au rechargement suivant. Les pages pourront écouter `pq-jeu-charge` pour se redessiner (hors périmètre : `fournil.html` est au point 7).
- Deux appareils ouverts en même temps : le dernier qui écrit les points l'emporte (accepté par Q5, pas de classement).

## Résultat (7/12)
- `node --test tests/*.test.js` : 506 tests, 506 au vert (494 avant, 12 nouveaux dans `tests/jeu-reel.test.js`). `config.js` inchangé (mode démo).
- Non vérifié : aucun appel contre la vraie base (config en démo, aucune écriture en production sans accord). Le comportement d'upsert PostgREST (`on_conflict` avec `user_id` rempli par défaut) est testé seulement avec un `fetch` simulé.
- Relecture finale : par l'auteur (pas de sous-agent, à la demande de Delio).
