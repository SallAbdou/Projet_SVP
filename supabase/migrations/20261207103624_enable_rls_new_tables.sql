-- Migration appliquée le 7/12/2026 (version 20261207103624, nom enable_rls_new_tables).
-- Reconstituée à l'identique depuis supabase_migrations.schema_migrations.
alter table public.source enable row level security;
alter table public.article enable row level security;
alter table public.theme enable row level security;
alter table public."articleTheme" enable row level security;
alter table public."jobRole" enable row level security;
alter table public."articleJobRole" enable row level security;
alter table public."articleMetricSnapshot" enable row level security;
alter table public."user" enable row level security;
alter table public.authentification enable row level security;
alter table public."userSession" enable row level security;
alter table public."userInterface" enable row level security;
alter table public."userTheme" enable row level security;
alter table public."userArticle" enable row level security;
alter table public."userChannel" enable row level security;
alter table public."userDiffusion" enable row level security;
alter table public."userDiffusionMetric" enable row level security;
