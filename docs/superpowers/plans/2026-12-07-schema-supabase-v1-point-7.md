# Point 7 : front, comptoir (plan détaillé)

> Session du point 7. Branche `feat/lot44-comptoir` (depuis `feat/lot44-schema-supabase`), worktree `wt-p7-comptoir`. Conteneur local : `pq-test-p7`. Contraintes globales du plan principal applicables.

## Plan court

1. **Migration `apify_lectures`** (Q6) : table, RLS, 2 politiques (lire et ajouter ses lignes, ni modifier ni supprimer : l'abonné ne peut pas effacer son historique pour contourner la limite), index `(user_id, lu_le desc)`, et une fonction `public.apify_reserver()` (`security invoker`, `search_path` vide) qui, sous un verrou consultatif par abonné, renvoie le nombre de secondes à attendre ou enregistre la lecture et renvoie 0. Le verrou rend la limite stricte même avec deux requêtes simultanées. Validée dans `pq-test-p7`.
2. **`store.js` mode réel** : le mode démo ne change pas (clé `pq-store`, mêmes fonctions). En mode réel, l'état garde exactement la même forme, dans un cache local à part (`pq-store-reel`, lié à l'adresse du compte), et `Store.enregistrer` envoie à Supabase la différence entre l'ancien et le nouvel état. Au chargement, l'état est relu depuis Supabase (3 lectures) et remplace le cache. En cas d'échec d'écriture, le cache est relu depuis la base : l'écran ne ment jamais.
3. **`fournil.html`** : en mode réel, garde le texte et la visibilité du post publié, l'origine des chiffres (`saisie`, `linkedin`, `apify`), réaffiche quand le store change, et envoie le jeton de l'abonné à `/api/linkedin/apify`.
4. **`/api/linkedin/apify`** : si `SUPABASE_URL` et `SUPABASE_ANON_KEY` sont posées sur le serveur, jeton Supabase obligatoire (`Authorization: Bearer`) et appel de `apify_reserver()` avec ce jeton avant toute lecture ; sinon (déploiement démo), limite en mémoire inchangée. Jamais de clé `service_role`.
5. Tests `node --test "tests/*.test.js"` au vert, commit sur la branche. Production : `apply_migration` seulement avec l'accord de Delio.

## Choix

- **Correspondance des données.** En mode réel, `ref` = `String(article.id)`. Une `ref` non numérique n'est jamais envoyée.
  - `sauves` ↔ `mises_de_cote` (+ titre, source, feu, url lus par la jointure `article`) ;
  - `ignores` du jour ↔ `ignores` (`jour` = date de la fournée ; les jours passés restent en base comme historique, D9) ;
  - `brouillons[ref]` ↔ `publications` au statut `brouillon` (mise à jour, sinon création) ;
  - `publies[]` ↔ `publications` au statut `publie` (nouvelle ligne, le brouillon reste, comme en démo) avec `linkedin_urn`, `linkedin_url`, `visibilite` ; `id` = `String(publications.id)` ;
  - `chiffres` ↔ dernière ligne de `publication_chiffres` ; chaque validation ajoute une ligne avec son `origine`.
- **Échec Apify : la lecture reste comptée.** Avant, un échec libérait la place. Avec la limite stricte, la ligne `apify_lectures` ne peut pas être supprimée par le jeton de l'abonné (sinon il pourrait la supprimer lui-même). Apify a pu facturer, donc c'est aussi le choix prudent.
- **Hors périmètre, signalé :** `fournee.html`, `garde-manger.html` et `comptoir.html` utilisent le même `Store` : leurs écritures partent aussi vers Supabase en mode réel (même point d'entrée `Store.enregistrer`), mais ils ne se réaffichent qu'au rechargement après la relecture. `Api.chiffresApify` (`api.js`, point 6) n'envoie pas le jeton : `fournil.html` fait son propre appel en mode réel, à rapatrier dans `api.js` après le point 6.

## Tâches

### Tâche 7.1 : migration `apify_lectures`
- [ ] Écrire `supabase/tests/07_apify.sql` (blocs `ÉCHEC: <nom>`) : `rls_active`, `anon_refuse`, `premiere_lecture` (renvoie 0, une ligne), `deuxieme_refusee` (renvoie entre 1 et 600, toujours une ligne), `apres_dix_minutes` (ligne vieillie en `postgres` : renvoie 0), `lignes_des_autres` (B ne voit pas les lignes de A, ne peut pas insérer pour A), `pas_d_effacement` (A ne peut ni supprimer ni modifier ses lignes : 0 ligne touchée).
- [ ] Vérifier l'échec dans `pq-test-p7` (stub, 4 migrations du dépôt, test).
- [ ] Écrire `supabase/migrations/<version>_apify_lectures.sql`, rejouer : aucun `ÉCHEC`. Rejouer `01_structure.sql` (la nouvelle table doit y être tolérée), `01_contraintes.sql`, `02_securite.sql`.
- [x] Production : appliquée le 7/12 avec l'accord de Delio (version `20261207131159`), fichier renommé, `get_advisors` sécurité : aucune alerte sur `apify_lectures`.

### Tâche 7.2 : `store.js`, partie pure (TDD)
- [ ] Tests : `differences(avant, apres)` (une opération par changement, refs non numériques ignorées, ordre stable), `versEtat(lignes, jour)` (forme démo exacte, dernier chiffre retenu), `requete(config, jeton, op)` (URL, méthode, en-têtes, corps), `idPublication`.
- [ ] Implémenter, tests au vert ; anciens tests de `store.test.js` inchangés et au vert.

### Tâche 7.3 : `store.js`, adaptateur réel (TDD, `fetch` simulé)
- [ ] Tests `avecSupabase(config, deps)` : `lire()` fait 3 requêtes et renvoie l'état ; `pousser(avant, apres)` enchaîne les opérations, remplace l'identifiant local d'un post publié par celui de la base avant d'envoyer ses chiffres, crée le brouillon si la mise à jour ne touche aucune ligne ; `401` donne `session`, une panne donne `reseau`.
- [ ] Branchement navigateur : cache `pq-store-reel`, relecture au chargement, événement `pq-store` sur `window`.

### Tâche 7.4 : `fournil.html`
- [ ] Mode réel : texte et visibilité sur le post publié, `chiffresOrigine`, écoute de `pq-store`, appel Apify avec jeton. Mode démo : aucun changement de comportement (test de non-régression sur les fonctions pures existantes).

### Tâche 7.5 : `/api/linkedin/apify` (TDD)
- [ ] Tests : sans configuration Supabase, limite en mémoire comme avant ; avec, `401 session` sans jeton, `429 attente` quand `apify_reserver` renvoie un délai (Apify jamais appelé), appel Apify quand il renvoie 0 ; la clé `service_role` n'apparaît nulle part dans le dépôt.
- [ ] Implémenter.

### Tâche 7.6 : fin
- [ ] `node --test "tests/*.test.js"` complet, `docker rm -f pq-test-p7`, commit, compte rendu.
