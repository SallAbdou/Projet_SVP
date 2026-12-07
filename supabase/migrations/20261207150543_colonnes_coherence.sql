-- Lot 45 : cohérence des noms de colonnes (audit docs/superpowers/specs/2026-12-07-audit-colonnes-schema-v1.md, section 3).
-- Les tables concernées sont vides en production et le site est en mode démo.
-- Postgres met à jour seul les contraintes, index et politiques qui citent ces colonnes.

-- 1. publications.brouillon contient le texte du post, brouillon ou publié : il devient texte.
alter table public.publications rename column brouillon to texte;
alter table public.publications rename constraint publications_brouillon_check to publications_texte_check;

-- 2. jeu_progression.points_jour est une date (dernier jour où le rituel a rapporté) : suffixe _le comme les autres dates du front.
alter table public.jeu_progression rename column points_jour to points_le;

-- 3. profile_article.rank en smallint, comme profile_theme.rank et profile_job_role.rank.
alter table public.profile_article alter column rank type smallint;
