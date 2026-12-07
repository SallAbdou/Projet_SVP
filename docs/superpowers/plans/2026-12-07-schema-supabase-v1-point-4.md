# Schéma Supabase v1, point 4 : `ma_fournee()`

> Détail du point 4 du plan `2026-12-07-schema-supabase-v1.md` (contraintes globales applicables). Exécution inline, en TDD.

**Branche :** `feat/lot44-schema-supabase`. Conteneur local : `pq-test-p4` (jamais un autre).

**Fichiers :**
- Créer : `supabase/migrations/<version>_ma_fournee.sql`
- Créer : `supabase/tests/04_ma_fournee.sql` (blocs qui lèvent `ÉCHEC: <nom>` ; tout est annulé à la fin)
- Lire sans modifier : `stub_auth.sql`, les migrations des points 1 à 3, `api.js` (`estReponseValide`)

**Interfaces :**
- Consomme : `private.current_profile_id()` et les politiques de D8 (point 2) ; `profile`, `profile_article`, `article`, `source`, `article_theme`, `theme` (point 1).
- Produit : `public.ma_fournee() returns jsonb`, appelée par le front en `POST /rest/v1/rpc/ma_fournee` (point 6).

## Contrat

| Cas | Réponse |
| --- | --- |
| Appelant `anon` | refusé (`permission denied`, pas d'`execute`) |
| Connecté sans `profile` | `{"etat": "invalide"}` |
| Profil, aucun article valide livré aujourd'hui | `{"etat": "attente", "prenom": …}` |
| Profil, au moins un article valide livré aujourd'hui | `{"etat": "pret", "prenom": …, "articles": [ … ]}` |

Article (noms exacts de `api.js` et `data/fournee.json`) :

| Clé | Source |
| --- | --- |
| `ref` | `article.id::text` |
| `rang` | rang 1, 2, 3… recalculé dans l'ordre de `profile_article.rank` (vides en dernier), puis `article.id` |
| `titre` | `article.title` |
| `url` | `article.url` |
| `source` | `source.name` |
| `feu` | `article.feu` |
| `raisonFeu` | `article.feu_reason`, `''` si vide |
| `axe` | `article.axis`, `''` si vide |
| `resume` | `article.summary`, `''` si vide |
| `pourToi` | `profile_article.for_you`, `''` si vide |
| `durabilite` | `article.durability` |
| `propension` | `article.propension` |
| `lienOffre` | `profile_article.relevance` (pertinence par abonné, D3) |
| `thematiques` | slugs de `theme` liés par `article_theme`, triés, `[]` si aucun |

`prenom` : `profile.first_name`, `''` si vide.

**Livré aujourd'hui** : `profile_article.delivered_at` dans la journée en cours à l'heure de Paris (statut quelconque sauf `queued`). **Article valide** : `feu`, `durability`, `propension` et `relevance` remplis (D3 : la fonction écarte les articles pas encore notés).

**Choix :** `security invoker`, `stable`, `set search_path = ''`. Les politiques du point 2 suffisent : l'abonné lit son profil, sa fournée, les articles livrés et leurs thématiques, les référentiels. `execute` retiré à `public` et `anon`, donné à `authenticated`.

**Pourquoi `invalide` sans profil :** un compte Auth sans profil n'est pas un abonné (invitation non rattachée ou profil supprimé). `attente` ferait patienter indéfiniment un écran qui ne se remplira jamais ; `invalide` est l'état que le front prévoit déjà quand la session ne donne pas accès à une fournée, et il ne révèle rien.

## Tâche 4.1 : tests (rouge)

- [x] **Étape 1 : écrire `supabase/tests/04_ma_fournee.sql`.** Mise en place en `postgres` (droits de Supabase sur `public`) : abonnés A et B, compte C sans profil, une source, 2 thématiques. Articles : `a1` et `a2` livrés à A aujourd'hui (rangs 2 et 1), `a3` livré à A hier, `a4` livré à A aujourd'hui sans note, `b1` livré à B aujourd'hui. Puis :
  - `anon_refuse` : `anon` ne peut pas exécuter `ma_fournee()` ;
  - `sans_profil` : C reçoit exactement `{"etat": "invalide"}` ;
  - `forme_exacte` : A reçoit `etat = 'pret'`, le `prenom`, et des articles dont l'ensemble des clés est exactement celui du contrat, avec les bons types ;
  - `tri_et_contenu` : A reçoit `a2` puis `a1`, rangs 1 et 2, thématiques en slugs, seulement ses articles du jour notés (`a3`, `a4`, `b1` absents) ;
  - `notes_bornees` : toutes les notes sont des entiers de 1 à 5 ;
  - `autre_abonne` : B ne reçoit que `b1` ;
  - `attente` : après effacement de la fournée du jour de A, A reçoit `{"etat": "attente", "prenom": …}` sans `articles`.
- [x] **Étape 2 : vérifier l'échec.** `docker run --rm -d --name pq-test-p4 -e POSTGRES_PASSWORD=test postgres:17`, puis `stub_auth.sql`, les 5 migrations, `04_ma_fournee.sql`. Attendu : arrêt sur « function public.ma_fournee() does not exist ».

## Tâche 4.2 : migration (vert)

- [x] **Étape 1 : écrire `supabase/migrations/<version>_ma_fournee.sql`** selon le contrat.
- [x] **Étape 2 : valider en local.** Rejouer dans le conteneur : la migration, `04_ma_fournee.sql` (attendu : tous les `ok:`), puis `02_securite.sql` et `01_structure.sql` pour vérifier l'absence de régression.

## Tâche 4.3 : production

- [x] **Étape 1 :** `list_migrations` : `schema_v1_securite` et `schema_v1_reprise` présentes.
- [x] **Étape 2 :** accord explicite de Delio. Sans « oui », s'arrêter là.
- [x] **Étape 3 :** `apply_migration` (nom `ma_fournee`), renommer le fichier selon `list_migrations`.
- [x] **Étape 4 :** lecture : `has_function_privilege` (`anon` non, `authenticated` oui) ; `get_advisors` sécurité.
- [ ] **Étape 5 :** `docker rm -f pq-test-p4` (fait), commit de ces seuls fichiers avec l'accord de Delio : `feat(supabase): schéma v1, fonction ma_fournee (lot 44, point 4)`.

Aucune donnée d'essai en production : `profile` y est vide, les tests ne tournent qu'en local.

## Résultat (7/12)

- Local (`pq-test-p4`) : `stub_auth.sql`, 16 tables vides du collègue (pour rejouer le point 1), migrations des points 1 et 2 et celle-ci ; la reprise n'est pas rejouée (elle exige les 841 articles réels), le jeu d'essai de `04_ma_fournee.sql` est autonome. 8 `ok:` (`invoker`, `anon_refuse`, `sans_profil`, `forme_exacte`, `notes_bornees`, `tri_et_contenu`, `autre_abonne`, `attente`) ; `02_securite.sql`, `01_structure.sql`, `01_contraintes.sql` toujours verts. Sortie réelle acceptée par `estReponseValide`.
- Mutations : `grant execute … to anon` et `security definer` font bien échouer le test.
- Production : version `20261207132309` ; `anon` sans `execute`, `authenticated` avec, `security invoker`, `search_path` vide. `get_advisors` sécurité : aucune alerte sur la fonction (restent les avis INFO « RLS sans politique » attendus sur `article_metric_snapshot` et les `test_*`).
