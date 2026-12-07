# Schéma Supabase v1 : corrections à trancher

Pour le collègue qui a conçu le schéma relationnel (16 tables) et le dictionnaire de données. Date : 7 décembre 2026. Projet Supabase : `team42 Project` (`zrzclttzuejlefmcmuwe`).

**Statut : décisions D1 à D10 validées le 7 décembre 2026 par Delio, telles que proposées.** Par défaut, la pertinence est rangée par abonné (D3, question 3) et les points du jeu sont écrits par le navigateur (D10, question 5). Restent ouvertes les questions 2, 4 et 6 (section 7), qui ne bloquent que les points 3 et 7 du plan. Le SQL de la section 5 est la base du point 1 : il sera validé dans un Postgres jetable avant toute application. Plan d'implémentation : `docs/superpowers/plans/2026-12-07-schema-supabase-v1.md`.

## 1. Pourquoi ce document

On a décidé que Supabase devient la base unique (Airtable disparaît), et que le site lira à terme sa fournée directement dans Supabase au lieu de passer par le webhook n8n WF3. On y va par étapes : d'abord un schéma propre que n8n remplit, ensuite le front branché dessus.

**Périmètre décidé le 7/12 : les trois lots passent dans Supabase.** Le socle (sources, articles, abonnés, fournées, retours), le comptoir (articles mis de côté, brouillons, posts publiés et leurs chiffres, voir D9) et la progression du jeu des cartes (voir D10). Aujourd'hui, le comptoir et le jeu vivent uniquement dans le navigateur, même en mode réel.

Ton schéma est une bonne base : thèmes et métiers sortis des listes de texte vers de vraies tables de liaison, ancien nom de chaque colonne conservé, mesures historisées, contraintes `check` sur les statuts. Ce document liste ce qui doit changer avant d'y mettre des données, et pourquoi. **Le bon moment, c'est maintenant** : les 16 tables sont vides, donc corriger ne coûte rien.

## 2. État de la base au 7 décembre

- Tables `test_*` : intactes, ce sont les **seules données** (74 sources, 844 articles, 13 lignes « pétri », 13 réponses Tally). Sauvegardées le 7/12 dans le projet `SAUVEGARDE DDB 071226`, copie vérifiée par empreinte.
- Tes 16 tables : créées, **vides**.
- **RLS activé sur tes 16 tables le 7/12** (migration `enable_rls_new_tables`). Avant, le rôle `anon` pouvait lire, modifier et vider chacune d'elles avec la clé publique. Conséquence pour toi : avec la clé `anon`, tes lectures renvoient maintenant des listes vides. Avec la clé `service_role` (n8n), rien ne change.
- 0 politique RLS, 0 fonction, 0 compte Auth.

**État du code pris en compte** : `main` au 7/12 (lot 42 fusionné, PR #52) et la PR #53 (lot 43, ouverte).
- **Lot 42, LinkedIn** : la publication sur LinkedIn est réelle depuis le fournil, par des fonctions serveur (`api/linkedin/*`). Le jeton LinkedIn vit dans un **cookie HttpOnly chiffré**, jamais en base ni dans la page. Un post publié garde son identifiant LinkedIn (`urn`) et son adresse (`url`). Les statistiques officielles demandent un droit que LinkedIn n'a pas accordé : elles sont affichées comme exemple.
- **Lot 42, vitrine** : des titres par thématique (12 thématiques, paliers de Novice à Visionnaire), dont un affiché sous le prénom.
- **PR #53, Apify** : une fonction serveur lit les **vrais** chiffres des 5 derniers posts publics du profil (réactions, commentaires, republications ; ni impressions ni contacts). Le lien du profil LinkedIn est rangé dans le compte Supabase (`user_metadata.linkedin_profil`).
- Les chiffres d'un post restent **validés par l'abonné** dans un formulaire, qu'il peut pré-remplir depuis LinkedIn ou Apify.

## 3. Les décisions à trancher

Pour chacune : le problème, ce que je propose, l'alternative.

### D1. Nommage : snake_case, et pas de table `user`

**Problème.** Postgres met en minuscules tout nom écrit sans guillemets. Avec `articleId`, il faudra écrire `"articleId"` entre guillemets dans chaque requête SQL, chaque nœud n8n et chaque prompt, sans exception, pour toujours. Et `user` est un mot réservé : `select * from user` ne lit pas la table, il renvoie le nom de l'utilisateur Postgres connecté.

**Proposition.** snake_case partout (`article_id`, `published_at`), sans préfixe de table sur les colonnes (`article.title` plutôt que `article.article_title`), sauf pour les clés étrangères (`source_id`). La table `user` devient `profile`, le nom habituel chez Supabase pour le profil lié à un compte. Les noms restent en anglais, comme tu l'as choisi.

**Alternative.** Garder le camelCase et vivre avec les guillemets. Possible, mais c'est une source d'erreurs permanente pour toute l'équipe n8n.

**Règle proposée : le nom dit qui écrit.** Les tables remplies par n8n sont en anglais (ton choix). Les tables que le front écrit lui-même sont en français, avec le vocabulaire du front : `retours` (déjà utilisée sous ce nom, voir D6), `mises_de_cote`, `ignores`, `publications`, `publication_chiffres` (D9), `jeu_progression`, `jeu_cartes`, `jeu_decouvertes` (D10, noms déjà fixés par le guide). En lisant un nom de table, on sait qui en est responsable.

### D2. Lien entre le profil et le compte Supabase Auth

**Problème.** Aujourd'hui rien ne relie un compte Auth à un profil : `authentification` pointe vers `auth.users`, mais n'a plus de colonne vers `user`. Sans ce lien, impossible d'écrire « un abonné ne voit que ses lignes », et supprimer un compte n'efface pas les données de l'abonné (lot 41, droit à l'effacement).

Deux façons de faire le lien :

- **(a) le profil prend l'`uuid` du compte Auth comme clé primaire.** C'est le modèle classique de Supabase. Mais alors un profil ne peut pas exister sans compte. Or chez nous la réponse Tally arrive avant l'invitation, et les 7 personnes déjà dans le Tally n'ont aucun compte : les reprendre obligerait à les inviter, donc à leur envoyer un e-mail.
- **(b) le profil garde sa propre clé, et gagne une colonne `auth_user_id`**, vide tant que la personne n'a pas de compte, remplie à l'invitation. Ça colle à ton statut `pending`.

**Proposition : (b).** `profile.id` reste un `bigint` (comme ton `userId`), plus `auth_user_id uuid unique references auth.users (id) on delete cascade`. Supprimer le compte Auth supprime le profil, et la cascade emporte le reste.

**La table `authentification` disparaît.** Tout ce qu'elle décrivait (fournisseur, mot de passe, e-mail vérifié, double authentification, jetons) est déjà géré par Supabase Auth, dans `auth.users` et `auth.identities`. La dupliquer dans `public`, c'est exposer des données de connexion à l'API.

**Ancien identifiant.** L'« Abonné ID » de `test_articles_pétri` vaut par exemple `kbP1x5e` : c'est le « N° Envoi » de la réponse Tally (vérifié sur les données). Il ne tient pas dans un nombre. Il va dans `profile.legacy_id text unique`. Du coup `userSendNumber integer` (« N° Envoi, à clarifier ») disparaît : c'était cet identifiant.

### D3. Les trois notes

**Problème.** Le front refuse toute la fournée si une note n'est pas un entier de 1 à 5 (`api.js`, fonction `note`). Dans les données, les notes sont du texte `"4,0"`. Et `Lien offre` n'est **pas une URL** : les 841 valeurs remplies sont des notes de 1 à 5. C'est le champ `lienOffre` du front, affiché « Pertinence » depuis le lot 35 (« le sujet est-il lié à tes métiers et à tes thématiques ? »).

**Proposition.**
- `article.durability` et `article.propension` : `smallint check (… between 1 and 5)`.
- `articleOfferUrl` disparaît.
- La pertinence va dans `profile_article.relevance smallint check (relevance between 1 and 5)`, parce que depuis le lot 35 elle dépend de l'abonné. Elle remplace ton `userArticleRelevance numeric(5,4)`.
- Les notes restent facultatives dans la table : un article est collecté d'abord et noté ensuite. C'est la fonction qui sert la fournée (D8) qui écarte les articles pas encore notés.

**Alternative.** Garder la pertinence au niveau de l'article, comme n8n la calcule aujourd'hui (une seule valeur pour tous les abonnés). Plus simple pour n8n, mais contraire au sens affiché. **Question pour l'équipe n8n : WF4 peut-il calculer la pertinence par abonné ?**

**Rien n'est perdu.** À la reprise, la ligne `test_articles` complète est copiée dans `article.raw_payload`, y compris l'ancienne note « Lien offre ».

### D4. `feu`, `level` et `queue`

- `article.feu` : `check (feu in ('vert', 'orange', 'rouge'))`. Ce sont les trois valeurs des données et les seules que le front accepte.
- `article.level` : `check (level in ('accessible', 'intermédiaire', 'technique'))`, les trois valeurs des données.
- `articleQueue` disparaît. Dans les données, `File` ne contient pas un état mais des identifiants d'abonnés (`kbP1x5e`, `xVW1oGo`) : c'est une liaison article-abonné. À la reprise, ces valeurs deviennent des lignes `profile_article` au statut `queued`.

### D5. Métiers et thématiques de l'abonné

**Problème.** Le profil affiche les métiers de l'abonné, mais il n'existe aucune table abonné-métier (seulement article-métier). Et le front traduit « Axe 2 » en « 2e thématique du profil, dans l'ordre déclaré » (`Jeu.theme`, guide section 7 quater) : `userTheme` a un poids mais pas d'ordre.

**Proposition.**
- Nouvelle table `profile_job_role (profile_id, job_role_id, rank)`.
- `profile_theme.rank smallint`, unique par profil, rempli pour les thématiques déclarées dans le Tally, vide pour les thématiques déduites du comportement.

### D6. Table `retours`

Absente de ton schéma, alors que le front l'écrit et la relit déjà en direct (guide `docs/branchement-back.md`, section 7). **Proposition : la créer exactement comme le guide**, avec son nom, ses colonnes (`texte`, `cree_le`, `abonne_id`) et ses deux politiques. Le front et ses tests reposent sur ce contrat.

### D7. Ce qui passe en v2

**Proposition : supprimer maintenant** `userSession`, `userInterface` et `userChannel`, et les recréer le jour où on construit ces fonctions. Elles sont vides et rien ne les utilise. Ton dictionnaire reste la référence pour la v2. Raisons :

- `userSession` et `userInterface` enregistrent clics avec coordonnées, survol et défilement. Ce suivi exige un consentement au sens de la CNIL (bandeau) qui n'existe pas, et le front n'en produit aucun.
- `userChannel` stockerait les jetons LinkedIn en base. Le lot 42 a fait un autre choix, meilleur pour la sécurité : le jeton vit dans un cookie chiffré que seul le serveur sait lire, et n'est jamais stocké. `userChannel` n'a donc plus de raison d'être, même en v2, sauf si un jour n8n doit publier à la place de l'abonné (le jeton irait alors dans Supabase Vault, déjà installé).

`userDiffusion` et `userDiffusionMetric` ne passent pas en v2 : le comptoir est dans le périmètre. Mais elles sont **remplacées** par `publications` et `publication_chiffres`, adaptées au comptoir tel qu'il fonctionne réellement (voir D9).

`articleMetricSnapshot` reste en v1 : elle ne concerne que n8n et ne contient aucune donnée personnelle.

**Alternative.** Garder les trois tables, vides et fermées par le RLS. Sans danger, mais du poids mort à maintenir à chaque renommage.

### D8. Comment le front lira la fournée (étape B)

**Proposition.** La fournée du jour passe par une seule fonction appelée par le front, `ma_fournee()`, qui renvoie exactement le format actuel de WF3 (`{ etat, prenom, articles: [ … ] }`) pour l'abonné connecté, y compris la liste `thematiques` de chaque article ajoutée au lot 42 (lue dans `article_theme`). Le front change d'adresse, pas de format.

**Ce qu'un abonné connecté peut lire directement :**
- les référentiels `source`, `theme` et `job_role`, en entier : rien de personnel ;
- `article`, `article_theme` et `article_job_role`, **seulement pour les articles qui lui ont été livrés** (une ligne `profile_article` existe pour lui). Le garde-manger, la collection de cartes et le comptoir affichent le titre, la source et le feu d'articles des jours passés : ils en ont besoin ;
- ses propres lignes de `profile`, `profile_theme`, `profile_job_role` et `profile_article`.

**Ce qu'il peut écrire :** uniquement ses lignes dans les tables du front (`retours`, D9 et D10). Jamais `profile` ni les tables remplies par n8n. Point de sécurité : `profile` contient `role` (`user` ou `admin`). Si un abonné pouvait modifier son profil, il pourrait se nommer administrateur.

### D9. Le comptoir : ce que l'abonné fait de ses articles

**Constat** (`store.js`, `comptoir.js`, `fournil.html` sur `main`). Aujourd'hui, dans le navigateur (clé `pq-store`), l'abonné met des articles de côté, ignore un sujet pour la journée, écrit un brouillon de post par article, puis publie : vraiment sur LinkedIn s'il a connecté son compte (le post garde alors son `urn` et son `url`), sinon en simulation. Il **valide ensuite ses chiffres** dans un formulaire (impressions, réactions, republications, commentaires, contacts), qu'il peut pré-remplir depuis LinkedIn ou Apify.

**Conséquence pour ton modèle.** `userDiffusion` exige un `userChannel`, donc un jeton LinkedIn en base, que le lot 42 a choisi de ne jamais stocker. Il lui manque aussi `contacts`, qu'aucune plateforme ne fournit : c'est l'abonné qui le connaît.

**Proposition.** Quatre tables écrites par le front :
- `mises_de_cote (user_id, article_id, mis_le)` ;
- `ignores (user_id, jour, article_id)`. Le front ne se sert que du jour en cours, mais garder l'historique permettra à WF4 d'en faire un signal (« sujet écarté ») ;
- `publications` : un brouillon puis un post publié (`statut` : `brouillon`, `publie`, `supprime`). Au plus un brouillon par article et par abonné. Un post publié sur LinkedIn garde `linkedin_urn` (unique) et `linkedin_url` ; un post publié en simulation les laisse vides. `visibilite` (`PUBLIC` ou `CONNECTIONS`) garde le choix fait à la publication ;
- `publication_chiffres` : chaque validation de chiffres ajoute une ligne, et le comptoir lit la plus récente. On garde ainsi ton idée d'historique. `origine` dit d'où venaient les chiffres pré-remplis : `saisie`, `linkedin` ou `apify`. Les mesures de ton `userDiffusionMetric` que ni le formulaire ni Apify ne fournissent (portée unique, clics, enregistrements, envois) viendront le jour où LinkedIn accordera son droit sur les statistiques.

Le lien du profil LinkedIn reste dans `user_metadata.linkedin_profil` (PR #53) : il n'a pas besoin de table. Comme le dit la PR, l'abonné peut le modifier lui-même, donc il ne sert jamais à la sécurité. Le cache des lectures Apify et la limite « une lecture toutes les 10 minutes » restent hors base pour l'instant (voir question 6).

**Pourquoi rattacher ces tables au compte Auth (`user_id uuid default auth.uid()`) plutôt qu'au profil**, comme `retours` dans le guide :
- la politique RLS est la plus simple possible (`user_id = auth.uid()`), donc la plus difficile à rater ;
- le front n'a pas besoin de connaître le `profile.id` ;
- supprimer le compte efface tout par cascade.

n8n retrouve le profil par `profile.auth_user_id` quand il en a besoin. En mode réel, la `ref` d'un article côté front vaut son `article.id`.

**Un article publié ou collectionné ne peut plus être supprimé** (`on delete restrict` sur `publications` et `jeu_cartes`) : l'historique du comptoir et la collection de l'abonné passent avant le ménage. Les mises de côté et les sujets ignorés, eux, partent avec l'article.

### D10. Le jeu des cartes

**Constat.** La progression vit dans le navigateur (clé `pq-jeu`). Le guide (section 7 ter) en donne un schéma indicatif en trois tables, jamais exécuté, et **antérieur au lot 42**. Depuis, `jeu.js` (sur `main`) garde aussi les sources lues (`lectures` : au plus 3 par jour, chacune rapporte des points), les titres obtenus par thématique (`titres` : plus haut palier et date) et le titre affiché sous le prénom (`titreAffiche`).

**Proposition.** Créer les trois tables du guide avec des changements, plus deux tables :
- `ref text` devient `article_id bigint` avec une clé étrangère vers `article`. La base refusera une carte qui ne désigne aucun article ;
- `jeu_cartes` perd `titre`, `source` et `axe`, qui se lisent sur l'article (D8). Elle garde `rarete` et `fraicheur`, figées au moment de la découverte. Ses thématiques se lisent dans `article_theme` ;
- `jeu_progression` gagne `titre_affiche` ;
- **nouvelle** `jeu_lectures (user_id, article_id, jour)` : une source lue, comptée une seule fois ;
- **nouvelle** `jeu_titres (user_id, thematique, palier, depuis)` : le plus haut palier obtenu par thématique (paliers 2 à 5, le palier 1 « Novice » n'est pas un titre).

**Lien avec `theme`.** Les titres et la vitrine reposent sur les 12 thématiques fixes de `Jeu.THEMATIQUES`, chacune avec un identifiant court (`ia-entreprise`, `automatisation`, `llms`…). Proposition : `theme` gagne une colonne `slug` unique, et ses lignes sont initialisées avec ces 12 thématiques. Les thématiques des articles, du Tally et du jeu parlent alors de la même chose. `jeu_titres.thematique` et `jeu_progression.titre_affiche` portent ce `slug`.

**Point de vigilance repris du guide.** Le navigateur écrit lui-même ses points. Un abonné peut donc tricher sur **ses propres** points, sans toucher à ceux des autres. Sans classement, l'enjeu est faible. Proposition : l'accepter en v1, et passer par une fonction de calcul côté base le jour où un classement apparaît.

## 4. Approches envisagées

- **Lien profil et Auth** : (a) clé primaire `uuid` partagée avec Auth, ou (b) colonne `auth_user_id`. Choix proposé : (b), voir D2.
- **Accès du front** : (A) n8n sert la fournée par WF3, ou (B) le front la lit directement dans Supabase. Choisi par l'équipe le 7/12 : B, atteint par A. Le schéma est le même dans les deux cas.
- **Pertinence** : par article ou par abonné. Choix proposé : par abonné, voir D3. À confirmer avec n8n.
- **Rattachement des tables du front** : par `profile_id` ou par compte Auth (`user_id uuid`). Choix proposé : compte Auth, voir D9.
- **Comptoir** : adapter ton `userDiffusion` (plateforme connectée, mesures automatiques) ou des tables taillées pour la saisie manuelle actuelle. Choix proposé : saisie manuelle en v1, plateforme en v2, voir D9.

## 5. Schéma v1 proposé (brouillon, non exécuté)

```sql
create table public.source (
  id               bigint generated always as identity primary key,
  name             text not null unique,
  url              text not null,
  tier             smallint check (tier between 1 and 3),
  language         text,
  is_active        boolean not null default true,
  reliability      text,
  access_type      text not null default 'rss' check (access_type in ('api', 'rss', 'scraping')),
  api_endpoint     text,
  last_fetched_at  timestamptz,
  legacy_id        text unique,
  created_at       timestamptz not null default now()
);

create table public.article (
  id               bigint generated always as identity primary key,
  source_id        bigint not null references public.source (id) on delete restrict,
  external_id      text,
  title            text not null,
  url              text not null,
  canonical_url    text,
  fingerprint      text,
  author           text,
  published_at     timestamptz,
  ingested_at      timestamptz not null default now(),
  updated_at       timestamptz,
  summary          text,
  content_type     text,
  language         text,
  reading_minutes  integer check (reading_minutes >= 0),
  cover_image_url  text,
  source_score     integer,
  comment_count    integer check (comment_count >= 0),
  axis             text,
  feu              text check (feu in ('vert', 'orange', 'rouge')),
  feu_reason       text,
  durability       smallint check (durability between 1 and 5),
  propension       smallint check (propension between 1 and 5),
  level            text check (level in ('accessible', 'intermédiaire', 'technique')),
  subject          text,
  raw_payload      jsonb
);
create index article_source_id on public.article (source_id);
create index article_fingerprint on public.article (fingerprint);

create table public.theme (
  id           bigint generated always as identity primary key,
  slug         text not null unique check (slug ~ '^[a-z0-9-]+$'),  -- identifiant de Jeu.THEMATIQUES
  name         text not null unique,
  description  text
);

create table public.article_theme (
  article_id  bigint not null references public.article (id) on delete cascade,
  theme_id    bigint not null references public.theme (id) on delete cascade,
  score       numeric(4,3) check (score between 0 and 1),
  origin      text not null default 'ai' check (origin in ('manual', 'ai', 'source')),
  created_at  timestamptz not null default now(),
  primary key (article_id, theme_id)
);
create index article_theme_theme_id on public.article_theme (theme_id);

create table public.job_role (
  id    bigint generated always as identity primary key,
  name  text not null unique
);

create table public.article_job_role (
  article_id   bigint not null references public.article (id) on delete cascade,
  job_role_id  bigint not null references public.job_role (id) on delete cascade,
  score        numeric(4,3) check (score between 0 and 1),
  primary key (article_id, job_role_id)
);
create index article_job_role_job_role_id on public.article_job_role (job_role_id);

create table public.article_metric_snapshot (
  id             bigint generated always as identity primary key,
  article_id     bigint not null references public.article (id) on delete cascade,
  measured_at    timestamptz not null default now(),
  score          integer,
  comment_count  integer check (comment_count >= 0)
);
create index article_metric_snapshot_article on public.article_metric_snapshot (article_id, measured_at desc);

create table public.profile (
  id                     bigint generated always as identity primary key,
  auth_user_id           uuid unique references auth.users (id) on delete cascade,
  legacy_id              text unique,
  email                  text not null,
  first_name             text,
  last_name              text,
  main_activity          text,
  ai_interest            text,
  ai_relation            text,
  language               text,
  newsletter_opt_in      boolean not null default false,
  consent_at             timestamptz,
  email_domain_category  text,
  greeting               text,
  interest_summary       text,
  status                 text not null default 'pending' check (status in ('pending', 'active', 'suspended', 'deleted')),
  role                   text not null default 'user' check (role in ('user', 'admin')),
  created_at             timestamptz not null default now(),
  updated_at             timestamptz
);
create unique index profile_email_unique on public.profile (lower(email));

create table public.profile_theme (
  profile_id  bigint not null references public.profile (id) on delete cascade,
  theme_id    bigint not null references public.theme (id) on delete cascade,
  rank        smallint check (rank >= 1),
  weight      numeric(4,3) not null default 0.5 check (weight between 0 and 1),
  origin      text not null default 'declared' check (origin in ('declared', 'inferred')),
  updated_at  timestamptz not null default now(),
  primary key (profile_id, theme_id),
  unique (profile_id, rank)
);

create table public.profile_job_role (
  profile_id   bigint not null references public.profile (id) on delete cascade,
  job_role_id  bigint not null references public.job_role (id) on delete cascade,
  rank         smallint check (rank >= 1),
  primary key (profile_id, job_role_id),
  unique (profile_id, rank)
);

create table public.profile_article (
  profile_id    bigint not null references public.profile (id) on delete cascade,
  article_id    bigint not null references public.article (id) on delete cascade,
  rank          smallint check (rank >= 1),  -- lot 45 : ex-integer
  for_you       text,
  relevance     smallint check (relevance between 1 and 5),
  status        text not null default 'queued' check (status in ('queued', 'delivered', 'read', 'saved', 'dismissed')),
  delivered_at  timestamptz,
  read_at       timestamptz,
  primary key (profile_id, article_id)
);
create index profile_article_article_id on public.profile_article (article_id);
create index profile_article_livraison on public.profile_article (profile_id, delivered_at desc);

-- retours : exactement docs/branchement-back.md, section 7 (contrat du front).

-- ---- Tables écrites par le front (D9, D10) : l'abonné ne touche que ses lignes ----

create table public.mises_de_cote (
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  article_id  bigint not null references public.article (id) on delete cascade,
  mis_le      timestamptz not null default now(),
  primary key (user_id, article_id)
);

create table public.ignores (
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  jour        date not null,
  article_id  bigint not null references public.article (id) on delete cascade,
  primary key (user_id, jour, article_id)
);

create table public.publications (
  id          bigint generated always as identity primary key,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  article_id  bigint not null references public.article (id) on delete restrict,
  texte       text not null default '' check (char_length(texte) <= 10000),  -- lot 45 : ex-brouillon
  statut        text not null default 'brouillon' check (statut in ('brouillon', 'publie', 'supprime')),
  publie_le     timestamptz,
  visibilite    text check (visibilite in ('PUBLIC', 'CONNECTIONS')),
  linkedin_urn  text unique check (linkedin_urn ~ '^urn:li:(share|ugcPost):[0-9]+$'),
  linkedin_url  text check (linkedin_url ~ '^https://(www\.)?linkedin\.com/'),
  cree_le       timestamptz not null default now(),
  maj_le        timestamptz not null default now(),
  check (statut <> 'publie' or publie_le is not null)
);
create unique index publications_un_brouillon on public.publications (user_id, article_id) where statut = 'brouillon';
create index publications_user on public.publications (user_id, publie_le desc);
create index publications_article on public.publications (article_id);

create table public.publication_chiffres (
  id              bigint generated always as identity primary key,
  publication_id  bigint not null references public.publications (id) on delete cascade,
  saisi_le        timestamptz not null default now(),
  origine         text not null default 'saisie' check (origine in ('saisie', 'linkedin', 'apify')),
  impressions     integer not null default 0 check (impressions >= 0),
  reactions       integer not null default 0 check (reactions >= 0),
  republications  integer not null default 0 check (republications >= 0),
  commentaires    integer not null default 0 check (commentaires >= 0),
  contacts        integer not null default 0 check (contacts >= 0)
);
create index publication_chiffres_publication on public.publication_chiffres (publication_id, saisi_le desc);

-- Jeu : guide section 7 ter, ref remplacée par article_id, titre/source/axe retirés de jeu_cartes.
create table public.jeu_progression (
  user_id         uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  actif           boolean not null default true,
  points          integer not null default 0 check (points >= 0),
  points_le       date,  -- lot 45 : ex-points_jour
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
create index jeu_cartes_article on public.jeu_cartes (article_id);

create table public.jeu_decouvertes (
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  jour        date not null,
  article_id  bigint not null references public.article (id) on delete cascade,
  primary key (user_id, jour, article_id)
);

-- Lot 42 : sources lues (au plus 3 par jour, contrôlé par le front) et titres par thématique.
create table public.jeu_lectures (
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  article_id  bigint not null references public.article (id) on delete cascade,
  jour        date not null,
  primary key (user_id, article_id)
);
create index jeu_lectures_jour on public.jeu_lectures (user_id, jour);

create table public.jeu_titres (
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  thematique  text not null references public.theme (slug),
  palier      smallint not null check (palier between 2 and 5),
  depuis      date not null,
  primary key (user_id, thematique)
);
```

Le titre affiché devrait aussi être un titre obtenu. La base ne le vérifie pas ici (il faudrait une clé étrangère composite vers `jeu_titres`) : c'est le front qui le garantit, comme aujourd'hui dans `choisirTitre`. Enjeu faible, même logique que pour les points.

Pour `publication_chiffres`, qui n'a pas de `user_id`, la politique vérifie que la publication visée appartient bien à l'abonné connecté. Sans ça, un abonné pourrait ajouter des chiffres au post d'un autre en devinant son identifiant.

Les deux `unique (profile_id, rank)` acceptent plusieurs rangs vides : c'est voulu, les thématiques déduites n'ont pas de rang.

Viendront ensuite, dans des migrations séparées : l'activation du RLS sur toutes ces tables, les politiques de D8 (via une petite fonction qui retrouve le `profile.id` de l'abonné connecté, rangée dans un schéma non exposé à l'API), les politiques des tables du front (D9, D10), la table `retours`, puis la fonction `ma_fournee()`.

## 6. Reprise des données `test_*`

Constats faits sur les données réelles (comptes et valeurs distinctes uniquement) :

| Ancienne table | Vers | Règle | Point d'attention |
| --- | --- | --- | --- |
| `test_source` (74) | `source` | `id_Sources` vers `legacy_id`, `Actif` vers booléen | Valeurs de `Actif` et `Fiabilité` à relever avant d'écrire la conversion |
| `test_articles` (844) | `article` | Lien à la source **par nom** ; `id_article` conservé comme `article.id` (séquence recalée ensuite) ; notes `"4,0"` vers entiers ; ligne complète copiée dans `raw_payload` | **128 articles** portent 2 noms de source absents de `test_source` : il faut créer ces 2 sources, et **leurs URL sont à fournir** (colonne obligatoire). 3 lignes entièrement vides, écartées. 3 URL en double, gardées |
| `Thématiques`, `Métiers` | `theme`, `article_theme`, `job_role`, `article_job_role` | Découpage sur la virgule (725 et 278 articles en ont plusieurs) ; origine `ai` | Vérifier l'orthographe exacte des thèmes pour éviter les quasi-doublons |
| `File` (9 articles) | `profile_article` | Une ligne `queued` par identifiant | |
| `test_form_tally` (13) | `profile` | `N° Envoi` vers `legacy_id` ; statut `pending` ; `auth_user_id` vide | **7 adresses pour 13 réponses** (jusqu'à 4 par adresse) : on garde la plus récente, et les `N° Envoi` des autres réponses de la même adresse pointent vers le profil retenu |
| `test_articles_pétri` (13) | `profile_article` | `Abonné ID` vers profil (via `N° Envoi`), article **par titre**, `Rang` vers entier, `Lien offre` vers `relevance`, statut `delivered` | **3 lignes sur 13** désignent un titre qui ne correspond à aucun article : listées et écartées |

Après la reprise, contrôle par comptes ligne à ligne, comme pour la sauvegarde. Les tables `test_*` ne sont supprimées qu'une fois n8n passé sur les nouvelles tables.

**Comptoir et jeu : rien à reprendre.** Le mode réel n'a jamais servi. Les seules données existantes sont celles de la démo, dans le navigateur, et elles y restent : le mode démo continue de tout garder en local.

**Aucune invitation n'est envoyée par la reprise.** Les 7 profils restent `pending` sans compte. Les inviter (donc leur envoyer un e-mail) est une décision à part.

## 7. Questions ouvertes

1. **D1 à D10** : d'accord, pas d'accord, autre idée ?
2. **Les URL des 2 sources** manquantes. *Réponse du 7/12 : « Hacker News · arXiv » (22 articles) et « Hacker News · IA » (106 articles) reçoivent toutes deux `https://news.ycombinator.com`.*
3. **Pertinence par abonné** (D3) : WF4 peut-il la calculer par abonné ?
4. **Les 7 personnes du Tally** : vrais abonnés à inviter, ou réponses de test à ne pas reprendre ? *Réponse du 7/12 : réponses de test, aucun profil repris. Elles restent dans `test_form_tally` et dans la sauvegarde.*
5. **Jeu** (D10) : d'accord pour que les points soient écrits par le navigateur en v1, triche possible sur ses propres points ? *Pris comme accepté avec D10 (validée le 7/12).*
6. **Apify** (PR #53) : la limite « une lecture toutes les 10 minutes » vit dans la mémoire de chaque instance Vercel, donc elle n'est garantie qu'au mieux. Le plafond de 0,02 $ par lecture tient toujours, mais pas le nombre de lectures. Faut-il une petite table `apify_lectures (user_id, lu_le)` pour rendre la limite stricte ? *Réponse du 7/12 : oui, table `apify_lectures` avec RLS, consultée par la fonction serveur avant chaque lecture (point 7).*

## 8. Ce qui ne change pas

- Le front tant que l'étape B n'est pas lancée, et `config.js` qui reste en mode démo sur `main`.
- La table `retours` et son contrat (D6).
- La clé `service_role` ne sort jamais de n8n.
- Le mode démo : tout reste dans le navigateur, comme aujourd'hui.

## 9. Ce que ça demandera au front, après le schéma

Chacun de ces points est un lot à part, à faire une fois les tables créées. Rien n'est commencé.

- `api.js` : lire la fournée par `ma_fournee()` au lieu du webhook WF3 (étape B).
- `store.js` et `fournil.html` : en mode réel, mises de côté, sujets ignorés, brouillons, publications (avec `urn` et `url` LinkedIn) et chiffres (avec leur origine) vers les tables de D9.
- `jeu.js` : en mode réel, progression, cartes, découvertes, lectures et titres vers les tables de D10.
- Les fonctions serveur `api/linkedin/*` : rien à changer, elles ne touchent pas à la base.
- `retours.js` : rien à changer, il parle déjà à Supabase.
