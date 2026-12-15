# Workflows n8n sur le schéma Supabase v1 : conception

Date : 8 décembre 2026. Décision du jour : option 2 (transposer et corriger), cas A pour Q3 (pertinence calculée par abonné).

## 1. Pourquoi

Les workflows n8n écrivent encore dans Airtable. Le schéma Supabase v1 est en production (points 1 à 8 du plan du 7/12) et le front lit déjà `profile_article` par `ma_fournee()`. Tant que n8n n'écrit pas dans les tables v1, aucune vraie fournée n'existe, et les tables `test_*` ne peuvent pas être supprimées (point 9).

But : fournir trois workflows importables dans n8n (WF1, WF2, WF4) qui font le même travail éditorial qu'aujourd'hui, mais sur les tables v1, sans les défauts relevés à la lecture des exports.

## 2. Objectifs, non-objectifs, anti-objectifs

Objectifs :
- WF1 collecte, analyse et écrit `article`, `article_theme`, `article_job_role`, met à jour `source.last_fetched_at`.
- WF2 reçoit Tally, écrit `profile`, `profile_theme`, `profile_job_role`, invite dans Supabase Auth, relie le compte, livre la première fournée.
- WF4 livre chaque matin à 6 h (heure de Paris) la fournée de chaque abonné actif, avec `for_you` et `relevance` par abonné.
- Corriger les défauts connus (section 5).
- Logique des nœuds Code testée par `node --test`, comme le reste du dépôt.

Non-objectifs :
- WF3 : obsolète (`ma_fournee()`), on ne le transpose pas.
- `WF - Alerte erreur` : inchangé, reste dans n8n, n'entre pas dans le dépôt (il contient l'adresse e-mail de l'équipe).
- Les signaux facultatifs de WF4 (`ignores`, `mises_de_cote`, `publications`, thématiques déduites `inferred`).
- `article_metric_snapshot`, `source_score`, `comment_count`.
- Passer à 7 articles (section 6 du guide, non tranchée) : on garde 5.

Anti-objectifs (ce qui serait un échec même si ça marche) :
- Modifier les prompts éditoriaux (feu, axes, durabilité, propension, sujet, niveau, résumé) au-delà de ce que la section 4 décrit.
- Écrire dans Airtable ou dans une table `test_*`.
- Une clé ou un secret dans un fichier du dépôt.
- Livrer une fournée où une note manque : le front la rejetterait en entier.

## 3. Contraintes

- Schéma v1 tel qu'en production (vérifié le 8/12) :
  - `article` : `source_id`, `title`, `url` obligatoires ; `axis`, `feu`, `feu_reason`, `durability`, `propension`, `level`, `subject`, `language`, `summary`, `published_at`, `raw_payload` (jsonb) ; pas de contrainte unique sur `url`.
  - `profile_article` : `profile_id`, `article_id`, `rank`, `for_you`, `relevance`, `status`, `delivered_at`.
  - Contraintes uniques : `source.name`, `source.legacy_id`, `job_role.name`, `profile.auth_user_id`, `profile.legacy_id`.
  - `job_role` contient 5 lignes : Consultant, Entrepreneur, Étudiant, Formateur, Influenceur.
  - `source` : 76 lignes, 58 actives, toutes en `rss` ; `source.url` est l'adresse du flux.
- Règles d'appel du guide `docs/branchement-back.md`, section 2 bis : clé `service_role` dans un identifiant n8n, jamais d'`id` envoyé, notes entières de 1 à 5, valeurs imposées, upsert seulement sur une vraie contrainte unique.
- Pas de migration dans ce chantier.
- Modèle Gemini et réglages inchangés : `models/gemini-3.1-flash-lite`, température 0,2 (WF1) et 0,3 (WF2, WF4).
- Format des fichiers : export n8n standard (`name`, `nodes`, `connections`, `settings`), importable par « Import from File ».

## 4. Approches considérées

1. Transposer tel quel : remplacer seulement Airtable par Supabase. Comportement identique, défauts conservés.
2. **Transposer et corriger (retenue)** : même ossature et mêmes prompts, plus les corrections de la section 5.
3. Déplacer la logique dans des fonctions SQL : moins de nœuds, mais de nouvelles migrations, et la logique quitte n8n, où l'équipe travaille.

Pour Q3, **cas A retenu** : WF2 et WF4 appellent déjà Gemini une fois par abonné ; on ajoute la note de pertinence à la même réponse. WF1 ne calcule plus `lien_offre`.

## 5. Défauts corrigés

| Défaut dans les anciens workflows | Correction |
| --- | --- |
| WF1 « Garder les nouveaux » mémorise un lien avant l'analyse : si Gemini échoue, l'article est perdu pour toujours | Supprimé. Les doublons sont écartés en comparant aux adresses déjà en base (`article.url` des 4 derniers jours), lues au début de l'exécution. Un article dont l'analyse échoue revient au passage suivant |
| L'ancien WF2 ne crée pas l'inscrit | WF2 suit les étapes 1 à 5 du guide (section 3) |
| Webhook Tally non protégé | Authentification par en-tête sur le nœud Webhook (identifiant n8n « Tally webhook »), avec le même en-tête configuré dans les réglages du webhook Tally |
| WF4 inactif | Livré actif dans le fichier ; l'activation reste un geste de l'équipe dans n8n |
| « Lien offre » par article affiché comme une pertinence par abonné | Cas A, `relevance` par abonné |
| `axis` vaut « Axe 1 » ou « Axe 2 » (axe éditorial), que le front lit comme la N-ième thématique de l'abonné : la puce affiche une thématique au hasard | `axis` reçoit le nom de la première thématique de l'article (convention 7 quater : le front l'affiche tel quel). L'axe éditorial est gardé dans `raw_payload.axe_editorial` et sert toujours à écarter les « Hors axes » |
| Fournée de secours sans note si Gemini ne renvoie rien d'exploitable (ancien WF2) | Le complément calcule une pertinence de secours (section 6.3) |

## 6. Conception

### 6.1 Fichiers

Mise à jour du 8/12 : à la demande de Delio, le dossier livré s'appelle `workflows/` au lieu de `n8n/`.

```
n8n/
  README.md                    import, identifiants à créer, réglage Tally, activation, essai de bout en bout
  WF1_collecte.json
  WF2_inscription.json
  WF4_selection_du_matin.json
tests/n8n-workflows.test.js
```

Les anciens exports restent hors du dépôt.

### 6.2 Appels à Supabase

- Nœuds HTTP Request avec l'identifiant prédéfini n8n « Supabase API » (`supabaseApi`, hôte et clé `service_role`) : il ajoute `apikey` et `Authorization`. Nom attendu : `Supabase service_role`, sans `id` dans le fichier (l'équipe le sélectionne à l'import).
- L'adresse du projet vient d'un nœud Set « Configuration » en tête de chaque workflow (`supabaseUrl`, plus `siteUrl` pour WF2). C'est le seul endroit à modifier.
- Gemini : identifiant `Gemini` repris tel quel (nom et `id` de l'export ; un `id` n'est pas un secret).
- `settings.errorWorkflow` pointe vers `WF - Alerte erreur` (même valeur que dans les exports).

### 6.3 WF1 : collecte (toutes les 3 h)

Ossature de `WF1 - Collecte articles ttes les 3h v2`, dans cet ordre :

1. Configuration ; lire `theme` (`id,slug,name`) et `job_role` (`id,name`).
2. Articles connus : `GET article?select=url,subject&published_at=gte.<il y a 4 jours>&order=id.desc&limit=1000`, page par page (`offset`) jusqu'à une page vide. Fournit la liste des adresses (doublons) et celle des sujets déjà utilisés (prompt), les plus récents d'abord. Corrigé le 15/12/2026 : sans pagination, les doublons apparaissaient dès 1000 articles en 4 jours.
3. Sources : `GET source?select=id,name,url,tier&is_active=eq.true&access_type=eq.rss`.
4. Une source à la fois, pause 1 s, lecture du flux (erreur tolérée), garder l'essentiel (titre, lien, date, extrait, `source_id`, nom, tier), puis `PATCH source?id=eq.<id>` avec `last_fetched_at`.
5. Moins de 48 h, lien non vide, absent des articles connus, sans doublon dans l'exécution.
6. Paquets de 20, analyse Gemini : prompt actuel moins le paragraphe « lien_offre » et la ligne qui le cite dans « Format de réponse » ; schéma de sortie sans `lien_offre`. Tout le reste est mot pour mot.
7. Nœud Code « Préparer l'article » : rattache l'analyse à l'article d'origine par `n` (lien, titre, date, source viennent du flux, jamais de l'IA), écarte « Hors axes », construit :
   - la ligne `article` : `source_id`, `title`, `url`, `published_at`, `summary`, `axis` (nom de la 1re thématique reconnue, sinon `null`), `feu`, `feu_reason`, `durability`, `propension`, `level`, `subject`, `language`, `raw_payload: { axe_editorial, tier, extrait }` ;
   - les `theme_id` (par `name` exact, inconnus ignorés) ;
   - les `job_role_id` (« Tous » donne les 5 métiers).
8. `POST article` (`Prefer: return=representation`), sans réessai et en tolérant l'échec d'un article (un réessai réécrirait toute la série), puis `POST article_theme?on_conflict=article_id,theme_id` (`origin: "ai"`) et `POST article_job_role?on_conflict=article_id,job_role_id`, en `merge-duplicates`.

### 6.4 WF2 : inscription (webhook Tally)

1. Webhook `POST tally-inscription`, authentification par en-tête.
2. Nœud Code « Lire les réponses » : le code actuel (recherche par mots-clés de libellé : `prénom`, `email`, `gagne` pour les métiers, `matiques`, `relation`, `langue`), complété : e-mail en minuscules, `legacy_id` = identifiant de la réponse, `consent_at` = date de la réponse, `newsletter_opt_in` = case dont le libellé contient « newsletter » (faux si absente), `main_activity` = métiers joints par « , », `ai_interest` = thématiques jointes par « , » dans l'ordre déclaré. E-mail absent : arrêt en erreur (alerte).
3. Profil : `GET profile?select=id,auth_user_id&email=eq.<e-mail>` ; `POST` s'il n'existe pas, sinon `PATCH` avec `updated_at`.
4. Thématiques et métiers déclarés, comme la section 3, étape 2 du guide (suppression puis réécriture, rangs 1, 2, 3 dans l'ordre déclaré, thématiques par `name` exact).
   Les libellés Tally sont supposés égaux aux `name` de `theme` (c'est ce que comparait l'ancien WF4) ; un libellé inconnu est ignoré et visible dans l'exécution.
5. Si `auth_user_id` est vide : invitation (`/auth/v1/invite?redirect_to=<siteUrl>/creer-mot-de-passe`, corps du guide), puis `PUT /auth/v1/admin/users/<id>` (`app_metadata.abonne_id`), puis `PATCH profile` (`auth_user_id`, `status: "active"`). Si l'invitation échoue, le workflow s'arrête en erreur : cas manuel du guide (section 10, question 6).
6. Première fournée : articles complets (`feu`, `durability`, `propension` non vides) publiés dans les 7 derniers jours (`published_at`), sans ceux déjà livrés à ce profil ; présélection et choix comme en 6.6 ; écriture comme en 6.7.

### 6.5 WF4 : sélection du matin (6 h)

1. Configuration ; abonnés actifs, avec leurs thématiques et métiers (requête du guide, section 4 bis).
2. Articles candidats complets publiés dans les dernières 24 h (`published_at`, fenêtre de l'ancien WF4), et ce que chaque abonné a déjà reçu sur 7 jours (`profile_article?select=profile_id,article_id&delivered_at=gte.<il y a 7 jours>`, une seule requête).
3. Retours récents de chaque abonné (guide, section 7) ; ajoutés au prompt seulement s'il y en a.
4. Présélection, choix Gemini, écriture : sections 6.6 et 6.7, un abonné à la fois (`batchSize: 1`, pause 1 s, comme aujourd'hui).
5. Un abonné sans candidat ne reçoit rien ce jour-là (pas d'erreur).

### 6.6 Présélection et choix (communs à WF2 et WF4)

- Présélection (code de l'ancien WF4, nœud « Noter ») : score = 3 × thématiques communes + 1 si feu vert + 1 si l'abonné préfère l'anglais et que l'article est en anglais ; filtre « françaises uniquement » ; tri par score puis date ; 10 candidats.
- Prompt « Choisir pour l'abonné » : celui de l'ancien WF4, plus une règle :
  > - pertinence : une note entière de 1 à 5 qui dit à quel point l'article touche ses métiers et ses thématiques (5 = au cœur de son métier et de ses thématiques, 1 = sans lien).
- Schéma de sortie : `n`, `rang`, `pour_toi`, `pertinence` (entier de 1 à 5), 5 éléments au plus.
- Les nœuds Code de présélection et de mise en forme ont le **même texte** dans WF2 et WF4 (vérifié par un test).

### 6.7 Écriture de la fournée

Nœud Code « Préparer la fournée » :
- rattache chaque choix à son candidat par `n`, ignore les numéros inventés ou en double, renumérote les rangs 1 à 5 sans trou ;
- complète jusqu'à 5 avec les meilleurs candidats restants si Gemini en renvoie moins : `for_you` vide, pertinence de secours = min(5, 1 + 2 × thématiques communes + 1 si un métier commun) ;
- borne `pertinence` à un entier de 1 à 5 (arrondi, sinon pertinence de secours) ;
- `delivered_at` = aujourd'hui à 06:00 heure de Paris, avec le bon décalage (hiver `+01:00`, été `+02:00`), calculé par `Intl`, et `status: "delivered"`.

Puis `POST profile_article?on_conflict=profile_id,article_id` en `merge-duplicates`, un tableau par abonné.

### 6.8 Tests (`tests/n8n-workflows.test.js`)

- Chaque fichier se lit en JSON ; chaque connexion vise un nœud existant ; aucun nœud orphelin hors sous-nœuds IA.
- Aucune trace d'Airtable (`airtable`, `appFK1`), aucune chaîne qui ressemble à une clé (`eyJ`, `sb_secret_`, `service_role` en valeur d'en-tête).
- Chaque nœud HTTP vers Supabase utilise l'identifiant `supabaseApi`.
- Les nœuds Code sont exécutés avec des données d'exemple (`new Function` avec de faux `$input` et `$`) : lecture d'une réponse Tally, préparation de l'article (« Hors axes » écarté, « Tous » donnant 5 métiers, `axis` = 1re thématique, numéro inventé ignoré), présélection, préparation de la fournée (complément, pertinence bornée, rangs sans trou, `delivered_at` à 6 h de Paris en hiver et en été).
- Les nœuds Code communs à WF2 et WF4 ont un texte identique.

Ce que ces tests ne couvrent pas : l'exécution réelle dans n8n et les vrais appels à Supabase, Gemini et Tally. Le README décrit l'essai de bout en bout que l'équipe fera dans n8n.

### 6.9 Documentation

- `docs/branchement-back.md` : Q3 tranchée (cas A) ; question 3 (métiers : libellé Tally contenant « gagne ») ; convention `axis` ; renvoi vers `n8n/README.md`.
- Travail sur une nouvelle branche `feat/lot46-workflows-n8n` partie de `main`.

## 7. Laissé au constructeur

- La disposition des nœuds sur le canevas et leurs `id`.
- La façon de faire boucler les abonnés dans WF4 (Split In Batches ou Loop), du moment que Gemini est appelé une fois par abonné.
- Le découpage exact en nœuds Set ou Code, tant que la logique testée est dans des nœuds Code.

## 8. Mes choix, à vérifier par Delio

1. `axis` = nom de la 1re thématique, l'axe éditorial passe dans `raw_payload` (section 5).
2. « Tous » donne les 5 métiers.
3. Doublons comparés aux adresses des 4 derniers jours en base, sans migration.
4. Pertinence de secours par formule quand Gemini ne répond pas.
5. Protection du webhook Tally par en-tête plutôt que par signature (une signature demanderait un secret dans un nœud Code, donc hors des identifiants n8n).
6. Fenêtres : 7 jours pour la première fournée (WF2), 24 h pour WF4, comme aujourd'hui.
