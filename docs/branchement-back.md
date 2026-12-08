# Brancher le vrai back (Supabase + n8n + Tally)

Pour Abdou (accès Supabase) et l'équipe n8n. Le site tourne aujourd'hui **en mode démo** : tout est simulé dans le navigateur. Ce guide explique comment passer en **mode réel**, le tester, et revenir en démo.

> La démo devant le jury se fait en mode démo. Ne passez en mode réel qu'après la soutenance, ou sur une copie du site.

**Mis à jour le 7 décembre 2026 pour le schéma Supabase v1** (lot 44). Supabase devient la base unique : Airtable et les tables `test_*` sont remplacées par les tables v1, en anglais pour celles que remplit n8n, en français pour celles qu'écrit le front. La bascule des workflows revient à l'équipe n8n : les sections 2 bis à 4 bis disent, table par table et colonne par colonne, ce que chaque workflow lit et écrit. Les points encore ouverts sont regroupés en section 10, « À confirmer par l'équipe n8n ».

Références : spec du schéma `docs/superpowers/specs/2026-12-07-schema-supabase-v1-design.md` (décisions D1 à D10), migrations appliquées en production dans `supabase/migrations/` (elles font foi), design du branchement d'origine `docs/superpowers/specs/2026-11-17-lot7-branchement-design.md`.

## Vue d'ensemble

```
WF1 (n8n, toutes les 3 h) ──collecte et note──▶ source, article, article_theme, article_job_role

Tally ──webhook──▶ WF2 (n8n) ──▶ profile, profile_theme, profile_job_role
                        │
                        ├──invitation──▶ Supabase Auth ──e-mail──▶ l'abonné
                        │                      └──▶ profile.auth_user_id
                        └──première fournée──▶ profile_article

WF4 (n8n, chaque matin à 6 h) ──sélection du jour──▶ profile_article
        ▲ lit aussi retours, ignores, mises_de_cote, publications (écrits par le front)

site /creer-mot-de-passe (l'abonné choisit son mot de passe, session ouverte)
site /fournee ──POST + jeton──▶ WF3 (n8n) ──vérifie le jeton, lit profile_article──▶ { etat, prenom, articles }
                                (WF3 sera remplacé par la fonction ma_fournee(), voir section 4)
```

Le front ne contient que la **clé publique** Supabase. La clé `service_role` reste dans n8n.

## 1. Remplir `config.js`

À la racine du dépôt :

```js
var PQ_CONFIG = {
  mode: 'reel',
  supabaseUrl: 'https://<votre-projet>.supabase.co',
  supabaseCleAnon: '<clé publique : anon ou publishable>',
  webhookFournee: 'https://<votre-n8n>/webhook/<chemin-de-WF3>',
  suppressionCompteUrl: '', // facultatif, voir 7 quinquies
  tallyUrl: 'https://tally.so/r/RWWqKd',
  siteUrl: 'https://team42svp.vercel.app',
  delaiReseauMs: 8000
};
```

- Les trois adresses doivent commencer par `https://`. S'il manque quelque chose, le site **reste en démo** et l'écrit dans la console du navigateur.
- **Jamais la clé `service_role`** (ou « secret ») dans ce fichier : elle donnerait tous les droits à n'importe quel visiteur.
- Un test (`tests/config.test.js`) vérifie que le fichier commité est en mode démo sans valeur. Pour la production, faites le changement sur une branche dédiée et adaptez ce test en connaissance de cause.

## 2. Régler Supabase (tableau de bord, rubrique Authentication)

1. **URL Configuration**
   - Site URL : `https://team42svp.vercel.app`
   - Redirect URLs : ajouter `https://team42svp.vercel.app/creer-mot-de-passe` (et `http://localhost:4174/creer-mot-de-passe` pour tester en local).
2. **Emails, Templates** : garder le lien `{{ .ConfirmationURL }}` et traduire en français, en tutoyant :
   - *Invite user* : objet « Confirme ton adresse pour recevoir ta fournée », texte « Bonjour {{ .Data.prenom }}, ta fournée est presque prête. Clique ici pour choisir ton mot de passe : … ».
   - *Reset password* : objet « Réinitialise ton mot de passe », texte « Tu as demandé à changer ton mot de passe. Clique ici pour en choisir un nouveau. Si ce n'est pas toi, ignore ce message. Le lien reste valable 1 heure. »
3. **SMTP Settings** : brancher un service d'envoi (Resend, Brevo…). L'envoi par défaut de Supabase est très limité (quelques e-mails par heure, réservé aux tests) et ne suffit pas pour de vrais abonnés. Il faut un domaine vérifié chez le service choisi.
4. Laisser activée la connexion par e-mail et mot de passe. Le front impose 8 caractères, une majuscule et un chiffre : réglez au moins 8 caractères de longueur minimale côté Supabase.

## 2 bis. Les tables v1 et la clé `service_role`

### Qui écrit quoi

| Famille | Tables | Écrites par | Lues par |
| --- | --- | --- | --- |
| Référentiels | `source`, `theme` (12 lignes fixes), `job_role` | n8n (`theme` : personne, voir plus bas) | n8n ; l'abonné connecté, en entier |
| Articles | `article`, `article_theme`, `article_job_role`, `article_metric_snapshot` | n8n (WF1) | n8n ; l'abonné, seulement les articles qui lui ont été livrés (`article_metric_snapshot` : jamais) |
| Abonnés | `profile`, `profile_theme`, `profile_job_role` | n8n (WF2, WF4) | n8n ; l'abonné, ses seules lignes, en lecture |
| Fournées | `profile_article` | n8n (WF2, WF4) | n8n (WF3) ; l'abonné, ses seules lignes, en lecture |
| Front | `retours`, `mises_de_cote`, `ignores`, `publications`, `publication_chiffres`, `jeu_progression`, `jeu_cartes`, `jeu_decouvertes`, `jeu_lectures`, `jeu_titres` | le front, avec le jeton de l'abonné | le front (ses lignes) ; n8n, en lecture seulement |

Toutes ces tables ont le RLS activé. Avec la clé publique, n8n ne lirait que des listes vides : **n8n utilise toujours la clé `service_role`**, qui contourne le RLS. Elle vit dans un identifiant n8n, jamais en clair dans un nœud, jamais dans le dépôt ni dans le front. Un abonné, lui, ne peut **jamais** écrire `profile` ni les tables de n8n (sinon il pourrait se donner `role = 'admin'`).

Les tables `test_*` restent en place, intactes, jusqu'à ce que l'équipe n8n confirme la bascule de tous ses workflows (point 9 du plan) : rien ne doit plus y écrire après la bascule.

### Comment appeler l'API

Tous les appels n8n passent par l'API REST de Supabase (PostgREST), avec un nœud HTTP (le nœud Supabase de n8n convient pour les lectures et écritures simples, à vérifier sur votre version) :

```
<méthode> https://<votre-projet>.supabase.co/rest/v1/<table>?<filtres>
apikey: <service_role>
Authorization: Bearer <service_role>
Content-Type: application/json
Prefer: return=representation      (pour récupérer la ligne écrite, donc son id)
```

Règles qui évitent les erreurs les plus courantes :

- **Ne jamais envoyer `id`** dans un `POST` : les `id` sont générés par la base (`generated always`), un `id` fourni est refusé.
- **Notes en entiers** de 1 à 5 (`4`, jamais `"4,0"` ni `4.5`) : la base refuse le reste, et le front rejette toute la fournée si une note manque ou sort de cet intervalle.
- **Valeurs imposées** (la base refuse les autres) : `article.feu` `vert`, `orange`, `rouge` ; `article.level` `accessible`, `intermédiaire` (avec l'accent), `technique` ; `source.access_type` `api`, `rss`, `scraping` ; `profile_article.status` `queued`, `delivered`, `read`, `saved`, `dismissed` ; `profile.status` `pending`, `active`, `suspended`, `deleted`.
- **Dates** en ISO 8601 avec fuseau (`2026-12-07T06:00:00+01:00`). Dans une adresse, encoder le `+` en `%2B`.
- **Upsert** (`POST` avec `Prefer: resolution=merge-duplicates` et `?on_conflict=<colonnes>`) seulement sur une vraie contrainte unique : `source.name`, `source.legacy_id`, `job_role.name`, `theme.slug`, `profile.legacy_id`, et les clés primaires composées (`article_theme`, `article_job_role`, `profile_theme`, `profile_job_role`, `profile_article`). **Pas d'upsert sur `article.url`, `article.fingerprint` ni sur l'e-mail du profil** : ces colonnes n'ont pas de contrainte que PostgREST sache viser (voir 2 ter et 3).
- **Ménage des articles** : un article publié par un abonné (`publications`) ou entré dans sa collection (`jeu_cartes`) ne peut plus être supprimé (la base répond par une erreur de clé étrangère). C'est voulu : l'historique de l'abonné passe avant le ménage. Supprimer une `source` qui a encore des articles est aussi refusé.

### Les 12 thématiques (`theme`)

`theme` est rempli une fois pour toutes et **n8n ne le modifie pas** : ces 12 thématiques sont celles du jeu, des titres et du Tally (`Jeu.THEMATIQUES` dans `jeu.js`).

| `slug` | `name` |
| --- | --- |
| `llms` | LLMs |
| `video` | Vidéo |
| `image` | Image |
| `automatisation` | Automatisation et agents |
| `cybersecurite` | Cybersécurité |
| `grandes-firmes` | Actualité des grandes firmes |
| `monetisation` | Monétisation |
| `finance` | Finance et spéculation |
| `hardware` | Hardware |
| `ia-entreprise` | IA en entreprise |
| `ecosystemes` | Ecosystèmes |
| `rd` | Ingénierie R&D |

Lire la table une fois (`GET /rest/v1/theme?select=id,slug,name`) et retrouver l'`id` par `slug` ou par `name` exact. Le plus sûr est de demander à Gemini de répondre avec les `slug`. Une thématique qui ne figure pas dans cette liste est ignorée (et notée dans l'exécution n8n), jamais créée.

## 2 ter. WF1 : collecter et noter les articles

> Les workflows prêts à importer sont dans `workflows/` (voir `workflows/README.md`, lot 46). Cette section décrit ce qu'ils font.

WF1 écrivait dans Airtable (copie dans `test_source` et `test_articles`). Il écrit maintenant dans `source`, `article`, `article_theme`, `job_role` et `article_job_role`.

### Lire les sources

`GET /rest/v1/source?select=id,name,url,tier,language,access_type,api_endpoint&is_active=eq.true`

Après chaque passage sur une source : `PATCH /rest/v1/source?id=eq.<id>` avec `{ "last_fetched_at": "<maintenant>" }`.

Correspondance avec l'ancienne table, pour ajouter une source :

| `test_source` | `source` | Note |
| --- | --- | --- |
| `source_Name` | `name` | unique, obligatoire ; c'est aussi par ce nom que l'ancien `Source` des articles retrouvait sa source |
| `source_URL` | `url` | obligatoire |
| `source_Tier` | `tier` | 1, 2 ou 3 |
| `Langue` | `language` | |
| `Actif` | `is_active` | booléen (`true` par défaut) |
| `Fiabilité` | `reliability` | texte libre |
| `id_Sources` | `legacy_id` | ancien identifiant, rempli par la reprise ; vide pour une nouvelle source |
| (nouveau) | `access_type` | `rss` par défaut, sinon `api` ou `scraping` |
| (nouveau) | `api_endpoint` | si `access_type = 'api'` |

### Écrire un article

1. **Éviter les doublons** : `GET /rest/v1/article?select=id&url=eq.<url encodée>&limit=1` (ou `fingerprint=eq.<empreinte>` si vous la calculez). S'il existe, mettre à jour (`PATCH /rest/v1/article?id=eq.<id>`) au lieu d'insérer. La base n'interdit pas deux articles de même adresse (la reprise prévoit d'en garder 3), c'est donc à WF1 de vérifier.
2. **Insérer** : `POST /rest/v1/article` avec `Prefer: return=representation` pour récupérer l'`id`.
3. **Thématiques** : `POST /rest/v1/article_theme?on_conflict=article_id,theme_id` (`Prefer: resolution=merge-duplicates`), un tableau `[{ "article_id": …, "theme_id": …, "origin": "ai", "score": 0.8 }]` (`score` entre 0 et 1, facultatif).
4. **Métiers** : d'abord `POST /rest/v1/job_role?on_conflict=name` (`Prefer: resolution=merge-duplicates,return=representation`) avec `[{ "name": "Consultant" }, …]` pour obtenir les `id` (créés au besoin), puis `POST /rest/v1/article_job_role?on_conflict=article_id,job_role_id` avec `[{ "article_id": …, "job_role_id": …, "score": 0.7 }]` (`score` facultatif).

Un article peut être inséré d'abord, puis noté par Gemini dans un second temps (`PATCH`) : les notes sont facultatives dans la table, et les articles pas encore notés ne sont jamais livrés (section 3 bis).

| `test_articles` (Airtable) | `article` | Note |
| --- | --- | --- |
| `id_article` | `id` | **ne pas envoyer**, généré par la base |
| `Titre` | `title` | obligatoire |
| `URL` | `url` | obligatoire ; `canonical_url` si vous la connaissez |
| `Source` (nom) | `source_id` | obligatoire, `id` de la source (lue plus haut) |
| `Tier` | (rien) | se lit sur `source.tier` |
| `Publié le` | `published_at` | date ISO avec fuseau |
| `Résumé` | `summary` | en français |
| `Axe` | `axis` | nom de la 1re thématique de l'article ; l'axe éditorial (« Axe 1 », « Axe 2 ») va dans `raw_payload.axe_editorial` (7 quater) |
| `Feu` | `feu` | `vert`, `orange` ou `rouge` |
| `Raison feu` | `feu_reason` | |
| `Durabilité` | `durability` | entier de 1 à 5 |
| `Propension` | `propension` | entier de 1 à 5 |
| `Lien offre` | (rien) | n'est plus calculé par WF1 : la pertinence est notée par abonné dans `profile_article.relevance` (4 bis, « Pertinence ») |
| `Thématiques` | `article_theme` | une ligne par thématique, au lieu d'une liste séparée par des virgules |
| `Métiers` | `job_role` + `article_job_role` | idem |
| `Langue` | `language` | |
| `Niveau` | `level` | `accessible`, `intermédiaire` ou `technique` |
| `Sujet` | `subject` | |
| `File` | `profile_article` | n'est pas un état de l'article : c'étaient des identifiants d'abonnés. Voir 3 bis |
| (nouveau) | `fingerprint` | empreinte de l'adresse canonique, conseillée pour repérer les doublons |
| (nouveau) | `author`, `external_id`, `reading_minutes`, `cover_image_url`, `content_type` | facultatifs |
| (nouveau) | `source_score`, `comment_count` | dernière mesure connue (score et commentaires, par exemple sur Hacker News) |
| (nouveau) | `raw_payload` | facultatif : l'élément brut collecté (JSON), utile pour déboguer. Pour les 844 articles repris (point 3 du plan), la ligne `test_articles` complète y est copiée |
| (automatique) | `ingested_at` | rempli par la base à l'insertion |

### Historique des mesures (facultatif)

Si WF1 relit le score ou le nombre de commentaires d'un article déjà collecté : `POST /rest/v1/article_metric_snapshot` avec `{ "article_id": …, "score": …, "comment_count": … }` (`measured_at` est rempli par la base), et recopier la dernière valeur dans `article.source_score` et `article.comment_count`.

## 3. WF2 : inscription Tally, profil, puis invitation

> Fichier : `workflows/WF2_inscription.json`. Les métiers de l'abonné viennent de la question Tally dont le libellé contient « gagne ».

WF2 reçoit toujours le webhook Tally. Il écrit maintenant le profil dans Supabase **avant** d'inviter l'abonné, puis relie le profil au compte créé par l'invitation. Cet ordre permet de rejouer WF2 sans dégât si l'invitation échoue.

### Étape 1 : écrire `profile`

1. Mettre l'e-mail **en minuscules** (la base refuse deux profils dont les adresses ne diffèrent que par la casse).
2. Chercher le profil : `GET /rest/v1/profile?select=id,auth_user_id&email=eq.<e-mail en minuscules>`.
3. Pas de profil : `POST /rest/v1/profile` (`Prefer: return=representation`). Un profil existe : `PATCH /rest/v1/profile?id=eq.<id>` avec les champs à rafraîchir et `"updated_at": "<maintenant>"`. Garder son `id` pour la suite.

| `test_form_tally` (Tally) | `profile` | Note |
| --- | --- | --- |
| `N° Envoi` | `legacy_id` | identifiant de la réponse Tally (par exemple `kbP1x5e`), unique |
| `Mail` | `email` | obligatoire, en minuscules |
| `Prénom` | `first_name` | lu par WF3 pour `prenom` |
| (si le Tally le demande) | `last_name` | |
| `Activité principale` | `main_activity` | |
| `Interêt thème IA` | `ai_interest` | texte brut ; découpé en `profile_theme` (étape 2) |
| `Relation avec l'IA` | `ai_relation` | Timide, En couple, Marié |
| `Langue` | `language` | |
| `Inscrit à la newsletter` | `newsletter_opt_in` | booléen |
| (date de la réponse) | `consent_at` | date à laquelle l'abonné a accepté les conditions du Tally |
| `Email domain category` | `email_domain_category` | |
| `Personalized email greeting` | `greeting` | |
| `Interest and activity summary` | `interest_summary` | |
| `id_form` | (rien) | identifiant technique de l'ancienne table |
| (ne pas envoyer) | `status` | `pending` par défaut ; voir étape 4 |
| (ne jamais envoyer) | `role` | `user` par défaut ; `admin` se donne à la main |
| (ne pas envoyer) | `auth_user_id` | rempli à l'étape 4 |

### Étape 2 : thématiques et métiers déclarés

- **Thématiques** : pour chaque thématique choisie dans le Tally, **dans l'ordre déclaré**, trouver son `theme_id` (section 2 bis). Puis `DELETE /rest/v1/profile_theme?profile_id=eq.<id>&origin=eq.declared` et `POST /rest/v1/profile_theme?on_conflict=profile_id,theme_id` (`Prefer: resolution=merge-duplicates`) avec `[{ "profile_id": …, "theme_id": …, "rank": 1, "origin": "declared" }, { …, "rank": 2, … }]`. Le rang compte : le front traduit « Axe 2 » en « 2e thématique du profil » (7 quater). `weight` vaut 0,5 par défaut.
- **Métiers** : obtenir les `job_role_id` comme pour WF1 (`POST /rest/v1/job_role?on_conflict=name`), puis `DELETE /rest/v1/profile_job_role?profile_id=eq.<id>` et `POST /rest/v1/profile_job_role` avec `[{ "profile_id": …, "job_role_id": …, "rank": 1 }, …]`.

Deux rangs identiques pour le même profil sont refusés par la base : numéroter 1, 2, 3… sans trou ni doublon.

### Étape 3 : inviter dans Supabase Auth

Si le profil a déjà un `auth_user_id`, l'abonné a déjà un compte : **ne pas réinviter** (il peut utiliser « Mot de passe oublié »), passer à la section 3 bis.

**Nœud HTTP « Inviter dans Supabase »**
- Méthode `POST`, adresse `https://<votre-projet>.supabase.co/auth/v1/invite?redirect_to=https://team42svp.vercel.app/creer-mot-de-passe`
- En-têtes : `apikey: <service_role>`, `Authorization: Bearer <service_role>`, `Content-Type: application/json`.
- Corps :

```json
{
  "email": "{{ e-mail en minuscules }}",
  "data": {
    "prenom": "{{ prénom }}",
    "abonne_id": "{{ profile.id, en texte }}",
    "profil": { "metiers": ["…"], "thematiques": ["…"], "relation": "En couple", "langue": "…" }
  }
}
```

`data` devient `user_metadata` : le site y lit encore le prénom et le profil (nav, « Mon profil »), tant que le front ne lit pas `profile` lui-même. Dans `profil.thematiques`, mettre les `name` de `theme`, **dans le même ordre que les rangs** de l'étape 2.

Si l'e-mail existe déjà dans Auth alors que le profil n'a pas d'`auth_user_id`, Supabase répond une erreur : c'est un cas à traiter à la main (voir section 10).

### Étape 4 : relier le profil au compte

La réponse de l'invitation contient l'utilisateur créé, dont son `id` (uuid).

1. **Fixer `app_metadata`** (sécurité) : `PUT https://<votre-projet>.supabase.co/auth/v1/admin/users/<id>`, mêmes en-têtes, corps `{ "app_metadata": { "abonne_id": "<profile.id en texte>" } }`. `user_metadata` est modifiable par l'abonné lui-même ; `app_metadata`, seulement par la clé `service_role`. Le site prend `app_metadata.abonne_id` en priorité (thème de couleur, aide au rapprochement des retours). **Aucun workflow ne s'en sert pour la sécurité** : WF3 retrouve le profil par `auth_user_id` (section 4).
2. **Remplir `profile.auth_user_id`** : `PATCH /rest/v1/profile?id=eq.<profile.id>` avec `{ "auth_user_id": "<id>", "status": "active", "updated_at": "<maintenant>" }`. Passer à `active` à l'invitation est une proposition (section 10).

Ce lien est ce qui permet à l'abonné de lire ses lignes, et à la suppression de son compte d'effacer son profil (cascade, 7 quinquies).

### Étape 5 : première fournée

WF2 prépare toujours les premiers articles de l'abonné : il les livre comme décrit en 3 bis.

## 3 bis. Livrer une fournée (`profile_article`)

Une fournée, c'est un ensemble de lignes `profile_article` pour un abonné, livrées le même jour. WF2 (première fournée) et WF4 (chaque matin) l'écrivent de la même façon. Elle remplace `test_articles_pétri`.

`POST /rest/v1/profile_article?on_conflict=profile_id,article_id` avec `Prefer: resolution=merge-duplicates` et un tableau :

```json
[
  { "profile_id": 12, "article_id": 845, "rank": 1, "for_you": "Pour toi : …",
    "relevance": 4, "status": "delivered", "delivered_at": "2026-12-08T06:00:00+01:00" },
  { "profile_id": 12, "article_id": 851, "rank": 2, "for_you": "Pour toi : …",
    "relevance": 5, "status": "delivered", "delivered_at": "2026-12-08T06:00:00+01:00" }
]
```

| `test_articles_pétri` | `profile_article` | Note |
| --- | --- | --- |
| `Abonné ID` | `profile_id` | `profile.id` (et non plus le `N° Envoi`) |
| `Article` | `article_id` | `article.id` (et non plus le titre) |
| `Rang` | `rank` | entier, 1 pour le premier ; pas deux fois le même rang dans une fournée |
| `Pour toi` | `for_you` | phrase « Pour toi : … » |
| `Lien offre (from Article)` | `relevance` | entier de 1 à 5, voir 4 bis, « Pertinence » |
| `Prénom`, `Titre (from Article)`, `URL`, `Source`, `Résumé`, `Axe`, `Feu`, `Raison feu`, `Durabilité`, `Propension` (`from Article`) | (rien) | se lisent sur `profile`, `article` et `source` |
| (nouveau) | `status` | `delivered` |
| (nouveau) | `delivered_at` | moment de la livraison ; c'est lui qui dit « la fournée du jour » |

Règles :

- **Ne livrer que des articles complets** : `feu`, `durability`, `propension` et `relevance` remplis. Sinon le front rejette **toute** la fournée et affiche l'exemple.
- **Un article n'est livré qu'une fois à un abonné** (clé primaire `profile_id, article_id`). Exclure de la sélection les articles déjà présents dans `profile_article` pour cet abonné ; sinon l'upsert déplacerait un ancien article dans la fournée du jour.
- **« Aujourd'hui » se compte en heure de Paris** : un `delivered_at` à 6 h heure de Paris est le plus simple.
- Nombre d'articles : voir section 6.
- **File d'attente** (`queued`) : l'ancien champ `File` de `test_articles` devient une ligne `{ "status": "queued" }` sans `delivered_at`. Une ligne `queued` n'apparaît pas dans la fournée ; la livrer, c'est la passer en `delivered` avec `delivered_at`, `rank`, `for_you` et `relevance` (même upsert).
- Les statuts `read`, `saved`, `dismissed` existent dans la table mais **personne ne les écrit en v1** : le front range les mises de côté et les sujets ignorés dans ses propres tables (`mises_de_cote`, `ignores`).

Dès qu'une ligne existe, l'abonné connecté peut lire l'article, ses thématiques et ses métiers (le garde-manger, la collection et le comptoir en ont besoin).

## 4. WF3 : servir la fournée au front

### WF3 sera remplacé par `ma_fournee()`

La fonction Supabase `ma_fournee()` (point 4 du plan) renverra exactement la même réponse que WF3 pour l'abonné connecté, en lisant les mêmes tables. Quand le front l'appellera (point 6 du plan), WF3 ne servira plus. **D'ici là, WF3 garde son contrat actuel** : même adresse, même appel, même réponse. Seule sa façon de trouver les données change.

### L'appel du site (inchangé)

```
POST <webhookFournee>
Authorization: Bearer <jeton de session de l'abonné>
Content-Type: application/json

{}
```

### Ce que WF3 fait maintenant

1. **Vérifier le jeton**, jamais un identifiant lu dans le corps : `GET https://<votre-projet>.supabase.co/auth/v1/user` avec `apikey: <clé publique ou service_role>` et `Authorization: <l'en-tête Authorization reçu, recopié tel quel>`.
   - Réponse 200 : l'utilisateur ; garder son `id` (uuid).
   - Réponse 401 ou 403 : répondre `{ "etat": "invalide" }`.
2. **Trouver le profil** par le compte, pas par `abonne_id` : `GET /rest/v1/profile?select=id,first_name&auth_user_id=eq.<id>`. Aucun profil : répondre `{ "etat": "invalide" }`.
3. **Lire la fournée du jour**, en une requête :

```
GET /rest/v1/profile_article
  ?select=rank,for_you,relevance,article(id,title,url,feu,feu_reason,axis,summary,durability,propension,source(name),article_theme(theme(name)))
  &profile_id=eq.<profile.id>
  &delivered_at=gte.<aujourd'hui à 00:00, heure de Paris, par exemple 2026-12-08T00:00:00%2B01:00>
  &order=rank.asc
```

4. **Écarter** les lignes dont `relevance`, `article.durability`, `article.propension` ou `article.feu` est vide (garde-fou : WF2 et WF4 ne devraient pas en livrer).
5. Aucune ligne : répondre vite `{ "etat": "attente" }` (le site redemande toutes les 2 s). Sinon, répondre `etat: "pret"` :

| Champ de la réponse | Lu dans | Exigé par le front |
| --- | --- | --- |
| `etat` | `"pret"`, `"attente"` ou `"invalide"` | oui |
| `prenom` | `profile.first_name` (`""` si vide) | oui, texte |
| `articles[].ref` | `article.id`, **en texte** (`"845"`) | oui, texte non vide |
| `articles[].rang` | `profile_article.rank` | oui, entier dès 1 |
| `articles[].titre` | `article.title` | oui |
| `articles[].url` | `article.url` | |
| `articles[].source` | `source.name` | |
| `articles[].feu` | `article.feu` | oui, `vert`, `orange` ou `rouge` |
| `articles[].raisonFeu` | `article.feu_reason` | |
| `articles[].axe` | `article.axis` | voir 7 quater |
| `articles[].thematiques` | `theme.name` de chaque `article_theme` | liste de textes |
| `articles[].resume` | `article.summary` | |
| `articles[].pourToi` | `profile_article.for_you` | |
| `articles[].durabilite` | `article.durability` | oui, entier de 1 à 5 |
| `articles[].propension` | `article.propension` | oui, entier de 1 à 5 |
| `articles[].lienOffre` | `profile_article.relevance` | oui, entier de 1 à 5 |

La `ref` vaut l'`id` de l'article : c'est elle que le front enverra dans `article_id` quand il écrira ses mises de côté, ses posts et ses cartes (points 7 et 8 du plan). Elle ne doit donc plus être un identifiant Airtable (`rec…`).

### CORS et rapidité (inchangés)

- **CORS** : le navigateur envoie d'abord une requête `OPTIONS` (à cause de l'en-tête `Authorization`). Le webhook doit répondre à `OPTIONS` et à `POST` avec :
  - `Access-Control-Allow-Origin: https://team42svp.vercel.app` (ajouter `http://localhost:4174` pour les tests locaux)
  - `Access-Control-Allow-Methods: POST, OPTIONS`
  - `Access-Control-Allow-Headers: Authorization, Content-Type`
  Dans n8n, le nœud Webhook a une option d'origines autorisées (CORS) dans ses options ; sinon, renvoyer ces en-têtes depuis le nœud « Respond to Webhook ». À vérifier sur votre version de n8n.
- **Rapidité** : au-delà de 8 s (`delaiReseauMs`), le site abandonne et affiche la fournée d'exemple avec la mention « Fournée d'exemple : n8n ne répond pas ».

## 4 bis. WF4 : la sélection du matin

> Fichier : `workflows/WF4_selection_du_matin.json`.

Chaque matin à 6 h, WF4 choisit les articles du jour de chaque abonné et les livre (section 3 bis).

### Ce que WF4 lit

| Quoi | Requête (clé `service_role`) |
| --- | --- |
| Les abonnés à servir, avec leurs thématiques et métiers | `GET /rest/v1/profile?select=id,auth_user_id,first_name,language,main_activity,ai_relation,interest_summary,profile_theme(rank,weight,origin,theme(slug,name)),profile_job_role(rank,job_role(name))&status=eq.active` |
| Les articles candidats, déjà notés | `GET /rest/v1/article?select=id,title,summary,axis,feu,durability,propension,level,subject,source(name),article_theme(theme(slug,name)),article_job_role(job_role(name))&ingested_at=gte.<il y a 48 h>&feu=not.is.null&durability=not.is.null&propension=not.is.null&order=ingested_at.desc` (fenêtre de 48 h à ajuster) |
| Ce que l'abonné a déjà reçu (à exclure) | `GET /rest/v1/profile_article?select=article_id&profile_id=eq.<profile.id>` |
| Ses retours récents (section 7) | `GET /rest/v1/retours?select=texte,cree_le&user_id=eq.<profile.auth_user_id>&cree_le=gte.<il y a 30 jours>&order=cree_le.desc&limit=5` |
| Signal « sujet écarté » (facultatif) | `GET /rest/v1/ignores?select=article_id,jour&user_id=eq.<profile.auth_user_id>&jour=gte.<il y a 30 jours>` |
| Signal « sujet qui l'intéresse » (facultatif) | `GET /rest/v1/mises_de_cote?select=article_id,mis_le&user_id=eq.<profile.auth_user_id>` et `GET /rest/v1/publications?select=article_id,publie_le&user_id=eq.<profile.auth_user_id>&statut=eq.publie` |

Les tables du front sont rattachées au **compte** (`user_id`, uuid), pas au profil : on passe de l'un à l'autre par `profile.auth_user_id`. Un profil sans `auth_user_id` n'a encore rien écrit côté front. Les tables du front se remplissent à mesure que les points 7 et 8 du plan sont branchés : d'ici là, ces lectures renvoient des listes vides, ce qui est normal.

### Ce que WF4 écrit

- `profile_article` : la fournée du jour, comme en 3 bis.
- Facultatif : des thématiques **déduites** du comportement, dans `profile_theme` avec `origin: "inferred"`, `rank` vide et un `weight` entre 0 et 1. Ne jamais toucher aux lignes `declared` (elles viennent du Tally).
- Rien d'autre : WF4 ne modifie jamais les tables du front.

### Pertinence (`relevance`) : Q3 tranchée le 8 décembre 2026, cas A

**Décision** : cas A. WF2 et WF4 demandent à Gemini une `pertinence` de 1 à 5 pour chaque article choisi, dans le même appel que la phrase « Pour toi », et l'écrivent dans `profile_article.relevance`. WF1 ne calcule plus `Lien offre`. Si Gemini ne renvoie rien d'exploitable, une note de secours est calculée : 1 + 2 par thématique commune + 1 si un métier est commun, plafonnée à 5. Le texte ci-dessous garde la trace des deux cas étudiés.

Depuis le lot 35, le front affiche `lienOffre` comme la **pertinence** : « le sujet est-il lié à ton ou tes métiers et à ta ou tes thématiques ? ». Le schéma v1 la range donc **par abonné**, dans `profile_article.relevance`. Mais aujourd'hui n8n la calcule **une fois par article** (`Lien offre`, dans WF1). Question pour l'équipe n8n : **WF4 peut-il calculer la pertinence par abonné ?** Elle n'est pas tranchée ; voici les deux cas. Dans les deux, le contrat de WF3 ne change pas (`lienOffre` = `profile_article.relevance`) et la colonne doit être remplie à la livraison.

**Cas A : par abonné (ce que le schéma prévoit).**
- WF1 ne calcule plus `Lien offre`.
- WF4, pour chaque abonné, demande à Gemini une note de 1 à 5 par article candidat, au vu de ses métiers (`profile_job_role`) et de ses thématiques (`profile_theme`), par exemple dans le même appel que la sélection et la phrase « Pour toi ». Il écrit cette note dans `profile_article.relevance`.
- WF2 fait de même pour la première fournée.
- Coût : un calcul par abonné et par article candidat (ou un appel par abonné pour tous ses candidats). Bénéfice : la note veut dire ce que l'abonné lit.

**Cas B : par article (comme aujourd'hui).**
- WF1 garde son calcul de `Lien offre`, une note par article, la même pour tous les abonnés.
- `article` n'a **pas** de colonne pour la ranger. Deux façons de faire, à choisir :
  - B1, sans changer le schéma : WF1 la range dans `article.raw_payload` sous une clé dédiée (par exemple `{ "relevance": 4 }`, un entier), et WF2 ou WF4 la recopient dans `profile_article.relevance` à chaque livraison ;
  - B2, avec une migration : ajouter une colonne `article.relevance` (même contrôle de 1 à 5), demandée à Delio, puis recopiée de la même façon à la livraison.
- Coût : aucun calcul de plus. Limite : la note ne dépend pas de l'abonné, alors que le libellé affiché dit le contraire. Le prompt de notation de WF1 devrait au moins viser les métiers et thématiques les plus fréquents des abonnés.

Pour les 844 articles repris (point 3 du plan), l'ancienne note « Lien offre » reste lisible dans `article.raw_payload` (texte au format `"4,0"`). Aucune ancienne fournée n'est reprise : les réponses Tally étaient des tests, aucun profil n'existe encore.

## 5. Tally

Dans les réglages du formulaire, page de fin : **rediriger vers** `https://team42svp.vercel.app/verifie-tes-mails`. Cette page affiche alors « On vient de t'envoyer un e-mail… ». En mode réel, les boutons « Régler ma fournée » mènent directement au Tally.

Les réponses Tally ne sont plus copiées dans `test_form_tally` : WF2 écrit `profile` (section 3). Les 13 réponses de `test_form_tally` sont des réponses de test : aucun profil n'en a été repris.

## 6. 5 ou 7 news

WF2 et WF4 sélectionnent aujourd'hui **5 articles**. Le site propose 1, 3, 5 ou 7 news et **cache automatiquement les emplacements sans sujet** : avec 5 articles, le choix « 7 » en affiche 5. Deux options, à trancher en équipe :
- n8n sélectionne 7 articles : tous les choix du site sont pleins ;
- n8n garde 5 : rien à changer, le choix 7 montre simplement 5 news.

## 7. Retours de personnalisation

Sur `/profil`, la zone « Affine ta fournée » permet à l'abonné d'écrire ce qu'il veut voir plus ou moins souvent (1 000 caractères au plus). En démo, ces retours restent dans le navigateur (`pq-retours`). En mode réel, le site les écrit et les relit **directement dans une table Supabase**, par l'API REST, avec le jeton de session de l'abonné.

### La table (en place depuis le 7 décembre 2026)

La table `retours` et ses deux politiques sont **créées en production** (migrations `schema_v1_structure` et `schema_v1_securite`) : **ne pas rejouer ce SQL**. Pour mémoire :

```sql
create table public.retours (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  abonne_id text,
  texte text not null check (char_length(texte) between 1 and 1000),
  cree_le timestamptz not null default now()
);

alter table public.retours enable row level security;

create policy "insérer ses propres retours"
on public.retours for insert
to authenticated
with check ((select auth.uid()) = user_id);

create policy "lire ses propres retours"
on public.retours for select
to authenticated
using ((select auth.uid()) = user_id);

create index retours_user_cree_le on public.retours (user_id, cree_le desc);
```

- `user_id` est rempli par la base (`default auth.uid()`) : le site ne l'envoie pas, et la politique refuse toute ligne qui ne serait pas celle de l'abonné connecté.
- Pas de politique de modification ni de suppression (l'abonné ne peut qu'ajouter et relire). Aucun accès pour `anon`.
- Supprimer le compte efface ses retours (cascade sur `auth.users`).

### Ce que le site envoie

```
POST https://<votre-projet>.supabase.co/rest/v1/retours
apikey: <clé publique>
Authorization: Bearer <jeton de session de l'abonné>
Content-Type: application/json
Prefer: return=minimal

{ "texte": "plus de sujets sur l'IA en PME, moins sur le hardware", "abonne_id": "…" }
```

Réponse attendue : `201` sans corps. Lecture des trois derniers : `GET …/rest/v1/retours?select=texte,cree_le&order=cree_le.desc&limit=3` avec les mêmes `apikey` et `Authorization`. En cas de `401`/`403`, le site dit que la session a expiré ; autre erreur ou plus de 8 s : « Envoi impossible pour l'instant », le texte reste dans le champ.

`abonne_id` vient de la session (`app_metadata.abonne_id` d'abord, qui vaut maintenant le `profile.id` en texte, section 3). C'est une aide au rapprochement, pas une preuve : l'abonné peut y écrire ce qu'il veut. **Côté n8n, se fier à `user_id`**, et retrouver le profil par `profile.auth_user_id = user_id`.

### Test rapide

Connecté sur le site en mode réel, envoyer un retour depuis `/profil` : il apparaît sous « Tes derniers retours ». Dans Supabase, *Table Editor* > `retours` : la ligne a le bon `user_id`. Avec un autre compte, le retour n'est pas visible.

### Utilisation par WF4 (« Choisir pour l'abonné »)

Dans WF4, pour chaque abonné qui a un `auth_user_id`, avant le nœud Gemini :
1. Nœud HTTP `GET https://<votre-projet>.supabase.co/rest/v1/retours?select=texte,cree_le&user_id=eq.<profile.auth_user_id>&cree_le=gte.<date d'il y a 30 jours>&order=cree_le.desc&limit=5`, avec `apikey` et `Authorization: Bearer` portant la clé `service_role` (identifiant n8n). La clé `service_role` ignore RLS : elle peut lire les retours de tous les abonnés, c'est pourquoi elle ne sort jamais de n8n.
2. Ajouter au prompt « Choisir pour l'abonné » un paragraphe du type : « Retours récents de l'abonné sur ses fournées (du plus récent au plus ancien) : … Tiens-en compte pour choisir, sans jamais écarter un article majeur du jour. » S'il n'y a aucun retour, ne rien ajouter.

**Rappel : la clé `service_role` ne va jamais dans le front** (ni dans `config.js`, ni dans le dépôt).

## 7 bis. Visite guidée (lot 28)

Note pour Abdou : en mode réel comme en démo, le fait d'avoir vu la visite guidée est stocké **dans le navigateur** (localStorage `pq-visite`, par compte, clé = e-mail en minuscules comme pour le thème). Rien n'est envoyé à Supabase ni à n8n.

- Conséquence : sur un autre navigateur ou après effacement des données du site, la visite se relance à la connexion.
- « Plus tard » reporte la visite jusqu'à la connexion suivante. En mode réel, le repère de connexion est `session.user.last_sign_in_at` de `pq-auth-reel` ; s'il manque, « Plus tard » vaut jusqu'à « Revoir la visite » (profil).
- Une synchro Supabase pourra venir plus tard (par exemple une colonne `visite_vue` sur le profil de l'abonné) ; elle n'est pas faite dans ce lot.

## 7 ter. Jeu des cartes et progression (lots 32 à 34, 42)

Note pour Abdou : **le front n'est pas encore branché** (point 8 du plan). Aujourd'hui, dans les deux modes, le jeu vit dans le navigateur (localStorage `pq-jeu`, par compte, clé = e-mail en minuscules) : case « Jeu des cartes activé », points de cuisson, dernier jour où la découverte a rapporté, levain (jours et dernier jour nourri), cartes retournées aujourd'hui, cartes découvertes (avec leur fraîcheur du moment) et cuites, sources lues, titres par thématique et titre affiché. Règles et constantes dans `jeu.js` (`POINTS`, `NIVEAUX`, `LEVAIN`), design dans `docs/superpowers/specs/2026-11-25-lot33-progression-design.md` et `docs/superpowers/specs/2026-11-26-lot34-cartes-fournee-design.md`. Le compte de démo Léa a des données d'exemple (`exempleLea` dans `jeu.js`).

En mode réel, cette progression vivra dans Supabase pour suivre l'abonné d'un appareil à l'autre. Les tables sont **créées en production** (spec, D10), avec RLS : l'abonné lit et écrit ses seules lignes. Cinq tables : `jeu_progression`, `jeu_cartes`, `jeu_decouvertes`, `jeu_lectures` (sources lues, au plus 3 par jour) et `jeu_titres` (plus haut palier par thématique, `slug` de `theme`). Les deux principales, pour mémoire (ne pas rejouer) :

```sql
create table public.jeu_progression (
  user_id         uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  actif           boolean not null default true,
  points          integer not null default 0 check (points >= 0),
  points_le       date,                 -- dernier jour où le rituel a rapporté (lot 45 : ex-points_jour)
  levain_jours    integer not null default 0 check (levain_jours >= 0),
  levain_dernier  date,
  titre_affiche   text references public.theme (slug),  -- vide : le métier reste sous le prénom
  maj_le          timestamptz not null default now()
);

create table public.jeu_cartes (
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  article_id  bigint not null references public.article (id) on delete restrict,
  rarete      text not null check (rarete in ('maillard', 'doree', 'croute', 'mie')),
  fraicheur   text check (fraicheur in ('hot', 'knead', 'stale')),
  vue_le      date not null,
  cuite_le    date,
  gain        integer not null default 0 check (gain >= 0),
  primary key (user_id, article_id)
);
```

- Par rapport à l'ancien schéma indicatif : `ref` devient `article_id` (clé étrangère vers `article`), le titre, la source et l'axe se lisent sur l'article.
- **Pour n8n : rien à écrire.** Une carte bloque la suppression de son article (2 bis, « Ménage des articles »).
- Points de vigilance : une carte ne doit cuire qu'une fois (`cuite_le` rempli une seule fois) et la découverte ne rapporter qu'une fois par jour. Le navigateur écrit lui-même ses points en v1 (choix accepté, D10) : un abonné peut tricher sur ses propres points, sans classement l'enjeu est faible. Le jour où un classement apparaît, calculer les points dans une fonction côté base.
- Dates : le front compte les jours en heure locale de l'abonné (`AAAA-MM-JJ`).

## 7 quater. Critères de monétisation renommés (lot 35)

Pour Abdou. Les noms de champs du contrat WF3 ne changent pas (`durabilite`, `propension`, `lienOffre`, toujours notés de 0 à 5, total sur 15) : seuls les libellés et les bulles d'aide affichés changent.

| Champ | Libellé affiché (FR / EN) | Bulle d'aide |
| --- | --- | --- |
| `durabilite` | Durabilité / Durability | Le sujet sera-t-il encore valable dans une semaine ? (inchangée) |
| `propension` | Intérêt business / Business interest | Le sujet touche-t-il un problème pour lequel une entreprise paie ? |
| `lienOffre` | Pertinence / Relevance | Le sujet est-il lié à ton ou tes métiers et à ta ou tes thématiques ? |

À noter : le sens affiché de `lienOffre` est désormais la pertinence par rapport au métier et aux thématiques de l’utilisateur (et non plus le lien avec une offre payante). Cela peut demander d'ajuster le prompt de notation dans n8n pour que la note colle à ce que l'abonné lit. De même, `propension` se lit maintenant comme l'intérêt business du sujet (un problème pour lequel une entreprise paie).

### Thème de la news (champ `axe`)

La fournée montre le thème de chaque article dans une puce en haut de la tuile ; les cartes et la collection du garde-manger s'en servent comme « famille », et l'annonce lue au lecteur d'écran le cite. Deux façons de remplir `axe` sont possibles :

- soit WF3 envoie directement le nom de la thématique (par exemple « LLMs ») : le front l'affiche tel quel ;
- soit WF3 garde « Axe N » : le front le traduit.

**Convention retenue** : le front accepte les deux. « Axe N » est lu comme la N-ième thématique du profil de l'abonné connecté (`profil.thematiques`, dans l'ordre où elles sont enregistrées, dans leur langue d'origine) ; pour Léa, « Axe 2 » donne « IA en entreprise ». Tout autre texte est pris comme le nom de la thématique. Sans profil, ou si N dépasse le nombre de thématiques, la puce n'est pas affichée (jamais « Axe N », qui ne veut rien dire pour l'abonné) et la carte est rangée sous « Autres » dans la collection. Le plus sûr côté n8n reste d'envoyer le nom de la thématique, ou de garantir que N suit bien l'ordre de `profil.thematiques`.

**Depuis le lot 46**, WF1 écrit dans `article.axis` le nom de la première thématique de l'article (par exemple « LLMs »), affiché tel quel. L'axe éditorial de Gemini (« Axe 1 » avancées technologiques, « Axe 2 » impacts) n'avait pas le sens « N-ième thématique de l'abonné » : il est gardé dans `article.raw_payload.axe_editorial`. Les 841 articles repris gardent « Axe 1 » ou « Axe 2 » dans `axis`.

La fonction est `Jeu.theme(axe, thematiques)` dans `jeu.js`.

## 7 quinquies. Supprimer le compte (lot 41)

Note pour Abdou. « Mon profil » a, tout en bas, une **Zone sensible** avec « Supprimer mon compte ». L'abonné confirme dans une boîte de dialogue (il tape `SUPPRIMER`, ou `DELETE` en anglais).

- **Mode démo** : tout se passe dans le navigateur (`compte.js`). Le compte sort de `pq-auth`, ses entrées sortent de `pq-theme`, `pq-animations`, `pq-visite`, `pq-jeu` et `pq-retours` (les autres comptes restent), et `pq-store`, `pq-layout`, `pq-layout-perso`, `pq-questionnaire` sont vidés. `pq-lang` reste. Léa supprimée revient avec `?demo=reset`.
- **Mode réel** : le front **ne peut pas** supprimer un utilisateur Supabase Auth : il faudrait la clé `service_role`, interdite dans le front. Il appelle donc un point d'entrée que le back doit fournir, renseigné dans `config.js` :

```js
suppressionCompteUrl: 'https://<votre-n8n>/webhook/<suppression-compte>' // ou une Edge Function Supabase
```

Tant que ce champ est vide (valeur commitée), le bouton affiche « La suppression du compte en ligne arrive bientôt. En attendant, écris-nous… Rien n'a été effacé. » et **n'efface rien**. Ce champ n'est pas requis pour passer en mode réel.

### Contrat de l'appel

```
POST <suppressionCompteUrl>
Authorization: Bearer <jeton de session de l'abonné (access_token, renouvelé si besoin)>
Content-Type: application/json

{ "confirmation": "SUPPRIMER" }
```

Réponses attendues :
- **2xx** (200 ou 204, corps libre) : compte supprimé. Le site efface alors les données du compte dans le navigateur, retire la session `pq-auth-reel`, renvoie vers l'accueil et affiche « Ton compte a bien été supprimé… ».
- **401 ou 403** : jeton invalide ou expiré. Le site dit « Ta session a expiré : reconnecte-toi puis recommence » et n'efface rien.
- **Autre code, panne ou plus de 8 s** (`delaiReseauMs`) : « Suppression impossible pour l'instant… » ; rien n'est effacé côté navigateur, l'abonné peut réessayer. Le traitement doit donc être **idempotent** (un second appel après un succès partiel doit finir le travail, ou répondre 2xx si le compte n'existe plus).

### Ce que le back doit faire

1. **Vérifier le jeton**, jamais un identifiant lu dans le corps : `GET https://<votre-projet>.supabase.co/auth/v1/user` avec `apikey: <clé>` et l'en-tête `Authorization` reçu recopié tel quel (comme pour WF3, section 4). 200 : prendre `id` (uuid de l'utilisateur). 401 ou 403 : répondre 401.
2. **Vérifier `confirmation === "SUPPRIMER"`** (garde-fou contre un appel accidentel) ; sinon 400.
3. **Ce qui part tout seul à l'étape 4**, grâce aux cascades du schéma v1 :
   - le profil (`profile.auth_user_id ... on delete cascade`), et avec lui `profile_theme`, `profile_job_role` et `profile_article` ;
   - toutes les tables du front, rattachées à `auth.users` : `retours`, `mises_de_cote`, `ignores`, `publications` et leurs `publication_chiffres`, `jeu_progression`, `jeu_cartes`, `jeu_decouvertes`, `jeu_lectures`, `jeu_titres`.
   Il n'y a donc **plus rien à supprimer à la main dans les tables v1**. Les articles, sources, thématiques et métiers ne sont pas des données personnelles et restent.
4. **Supprimer l'utilisateur Auth** : `DELETE https://<votre-projet>.supabase.co/auth/v1/admin/users/<id>` avec `apikey` et `Authorization: Bearer <service_role>`. Les sessions et jetons de rafraîchissement sont révoqués avec lui.
5. **Données hors des tables v1** : réponse Tally (supprimable dans Tally ou par son API), historique d'exécutions n8n contenant l'e-mail (purge ou rétention courte), et, tant qu'elles existent, les lignes de l'abonné dans `test_form_tally` (par `Mail`) et `test_articles_pétri` (par `Abonné ID`).
6. Répondre **204**.
7. **CORS** : mêmes en-têtes que pour WF3 (`OPTIONS` et `POST`, `Authorization, Content-Type`, origine `https://team42svp.vercel.app`).

Un profil sans compte (`auth_user_id` vide : inscrit au Tally mais jamais invité) n'est pas touché par cette cascade : une demande d'effacement de sa part se traite à la main (`DELETE /rest/v1/profile?id=eq.<id>`, clé `service_role`).

### RGPD

- C'est le droit à l'effacement (article 17) : supprimer **sans retard injustifié** (au plus un mois). Le traitement immédiat ci-dessus le respecte.
- Ne garder ensuite que ce qu'une obligation légale impose (rien de tel ici a priori). Ne pas garder l'e-mail « pour mémoire » ; si un journal technique est nécessaire, garder seulement la date et un identifiant non réversible.
- Penser aux **sauvegardes** Supabase : les données supprimées y disparaissent à l'expiration de la rétention ; l'indiquer dans la page Confidentialité au lancement réel (hébergeur, durées, contact). La sauvegarde manuelle du 7/12 (projet `SAUVEGARDE DDB 071226`) contient les `test_*` : à supprimer elle aussi quand elle ne sert plus.
- Tant que `suppressionCompteUrl` est vide, il faut une **adresse de contact** pour traiter les demandes à la main (dans le même mois) : à ajouter dans la page Confidentialité au lancement réel.

**Rien de ceci n'a été testé avec un vrai Supabase ou un vrai n8n** : le front est testé avec un `fetch` simulé (`tests/compte.test.js`). Les cascades, elles, sont vérifiées par les tests du schéma (`supabase/tests/01_contraintes.sql`, test `cascade_compte`).

## 8. Tester de bout en bout

1. Remplir `config.js` (étape 1) sur une branche de test, déployer (ou servir en local et ajouter `localhost` dans Supabase et le CORS de WF3).
2. Remplir le Tally avec une adresse à vous : vous devez arriver sur `/verifie-tes-mails`, puis recevoir l'e-mail d'invitation en français. Dans Supabase, `profile` a une ligne à votre adresse (en minuscules), avec `auth_user_id` rempli, et `profile_theme` vos thématiques dans l'ordre déclaré.
3. Cliquer le lien : `/creer-mot-de-passe` affiche votre adresse. Choisir un mot de passe : arrivée sur `/fournee`.
4. `/fournee` montre vos articles, **sans** la mention « Fournée d'exemple ». Ils correspondent aux lignes `profile_article` livrées aujourd'hui, dans l'ordre de `rank`. Si la mention apparaît : regarder l'onglet Réseau du navigateur (requête vers WF3 : CORS, 401, délai ? réponse avec une note vide ?).
5. Se déconnecter, se reconnecter sur `/connexion`.
6. « Mot de passe oublié » : recevoir l'e-mail, choisir un nouveau mot de passe.
7. Lien expiré ou déjà utilisé : la page dit « Ce lien n'est plus valable ».
8. Le lendemain après 6 h : une nouvelle fournée, sans article déjà reçu.

## 9. Revenir en mode démo

Remettre `mode: 'demo'` dans `config.js` (et vider les trois champs avant tout commit sur `main`), puis redéployer. Ouvrir `https://team42svp.vercel.app/?demo=reset` pour repartir d'une démo propre. Les deux modes ne partagent rien : la démo est dans `localStorage` sous `pq-auth` (et `pq-retours` pour les retours), le mode réel sous `pq-auth-reel` (les retours réels sont dans la table Supabase).

Thème de couleur (« Mon profil », section « Apparence ») : dans les deux modes, il reste dans le navigateur, sous `pq-theme`, rangé par e-mail du compte (ou `abonne_id`). Plus tard, on pourra le ranger dans `user_metadata.theme` de Supabase pour le retrouver sur tous les appareils ; rien à faire pour l'instant.

## 10. À confirmer par l'équipe n8n

1. **Q3, pertinence** : tranchée le 8 décembre 2026, cas A (voir 4 bis).
2. **Rôle de chaque workflow** : ce guide suit le dépôt (WF1 collecte et note, WF2 traite l'inscription et la première fournée, WF3 sert le front, WF4 sélectionne chaque matin). Une autre description a circulé (« WF2 collecte, WF4 note ») : si c'est elle qui est juste, les sections 2 ter à 4 bis restent valables, seuls les noms des workflows changent.
3. **Métiers de l'abonné** : réglé. La question Tally dont le libellé contient « gagne » donne les métiers (c'est elle que lisait l'ancien WF2) ; WF2 les écrit dans `profile_job_role` et, joints par des virgules, dans `profile.main_activity`.
4. **Format de `Interêt thème IA`** : une liste séparée par des virgules, dans l'ordre de préférence ? Les libellés sont-ils exactement les `name` de `theme` ?
5. **Statut du profil** : proposition, `pending` à l'inscription, `active` à l'invitation. D'accord ? Qui passe un abonné en `suspended` ou `deleted`, et WF4 doit-il les ignorer (oui dans ce guide) ?
6. **E-mail déjà présent dans Auth** sans `auth_user_id` dans le profil (invitation réussie mais `PATCH` raté) : traitement à la main pour l'instant. Faut-il automatiser (recherche de l'utilisateur par l'API d'administration) ?
7. **Doublons d'articles** : WF1 vérifie avant d'insérer (par `url` ou `fingerprint`). Faut-il une contrainte unique sur `article.fingerprint` (nouvelle migration, à demander à Delio) ?
8. **Heure de livraison** : `delivered_at` à 6 h heure de Paris convient-il ? La fournée du jour est lue à partir de minuit, heure de Paris.
9. **5 ou 7 articles** par fournée (section 6).
10. **Fin des tables `test_*`** : prévenir Delio quand WF1 à WF4 n'y écrivent plus, pour qu'il lance leur suppression (point 9 du plan, après une nouvelle sauvegarde).

## Ce qui n'a pas pu être testé

Le front a été testé avec un `fetch` simulé et avec de fausses adresses (le site retombe proprement sur l'exemple et affiche des erreurs claires). **Le vrai n8n n'a pas été testé** sur les tables v1 : les requêtes de ce guide suivent le schéma appliqué en production et la syntaxe de l'API REST de Supabase, mais n'ont pas été exécutées. Le schéma, lui, et ses règles d'accès (RLS) sont en production et vérifiés par les tests de `supabase/tests/`.
