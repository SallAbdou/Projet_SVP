-- Schéma v1, point 1 : structure (spec docs/superpowers/specs/2026-12-07-schema-supabase-v1-design.md, section 5).
-- Une seule migration, donc tout ou rien.

-- 1. Garde-fou : on ne supprime rien si une table du collègue contient au moins une ligne.
do $$
declare
  t text;
  n bigint;
begin
  foreach t in array array[
    'source', 'article', 'theme', 'articleTheme', 'jobRole', 'articleJobRole',
    'articleMetricSnapshot', 'user', 'authentification', 'userSession', 'userInterface',
    'userTheme', 'userArticle', 'userChannel', 'userDiffusion', 'userDiffusionMetric'
  ] loop
    execute format('select count(*) from public.%I', t) into n;
    if n > 0 then
      raise exception 'Table public.% non vide (% lignes) : migration annulée, rien n''est supprimé.', t, n;
    end if;
  end loop;
end
$$;

-- 2. Les 16 tables du collègue, en une instruction, sans cascade.
drop table
  public.source, public.article, public.theme, public."articleTheme", public."jobRole",
  public."articleJobRole", public."articleMetricSnapshot", public."user", public.authentification,
  public."userSession", public."userInterface", public."userTheme", public."userArticle",
  public."userChannel", public."userDiffusion", public."userDiffusionMetric";

-- 3. Tables remplies par n8n.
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
  rank          integer check (rank >= 1),
  for_you       text,
  relevance     smallint check (relevance between 1 and 5),
  status        text not null default 'queued' check (status in ('queued', 'delivered', 'read', 'saved', 'dismissed')),
  delivered_at  timestamptz,
  read_at       timestamptz,
  primary key (profile_id, article_id)
);
create index profile_article_article_id on public.profile_article (article_id);
create index profile_article_livraison on public.profile_article (profile_id, delivered_at desc);

-- 4. retours : exactement docs/branchement-back.md, section 7 (table et index ; politiques au point 2).
create table public.retours (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  abonne_id text,
  texte text not null check (char_length(texte) between 1 and 1000),
  cree_le timestamptz not null default now()
);
create index retours_user_cree_le on public.retours (user_id, cree_le desc);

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
  brouillon   text not null default '' check (char_length(brouillon) <= 10000),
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
  points_jour     date,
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

-- 5. RLS sur les 21 tables (aucune politique ici : tout est fermé jusqu'au point 2).
alter table public.source enable row level security;
alter table public.article enable row level security;
alter table public.theme enable row level security;
alter table public.article_theme enable row level security;
alter table public.job_role enable row level security;
alter table public.article_job_role enable row level security;
alter table public.article_metric_snapshot enable row level security;
alter table public.profile enable row level security;
alter table public.profile_theme enable row level security;
alter table public.profile_job_role enable row level security;
alter table public.profile_article enable row level security;
alter table public.retours enable row level security;
alter table public.mises_de_cote enable row level security;
alter table public.ignores enable row level security;
alter table public.publications enable row level security;
alter table public.publication_chiffres enable row level security;
alter table public.jeu_progression enable row level security;
alter table public.jeu_cartes enable row level security;
alter table public.jeu_decouvertes enable row level security;
alter table public.jeu_lectures enable row level security;
alter table public.jeu_titres enable row level security;
