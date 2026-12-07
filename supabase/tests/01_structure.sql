-- Point 1 : conformité de la structure. Zéro ligne = conforme.
-- Lecture seule : peut se jouer en production (execute_sql).
with attendues(nom) as (
  values ('source'), ('article'), ('theme'), ('article_theme'), ('job_role'),
         ('article_job_role'), ('article_metric_snapshot'), ('profile'),
         ('profile_theme'), ('profile_job_role'), ('profile_article'), ('retours'),
         ('mises_de_cote'), ('ignores'), ('publications'), ('publication_chiffres'),
         ('jeu_progression'), ('jeu_cartes'), ('jeu_decouvertes'), ('jeu_lectures'),
         ('jeu_titres'), ('apify_lectures')
),
slugs(slug) as (
  values ('llms'), ('video'), ('image'), ('automatisation'), ('cybersecurite'),
         ('grandes-firmes'), ('monetisation'), ('finance'), ('hardware'),
         ('ia-entreprise'), ('ecosystemes'), ('rd')
),
tables_public as (
  select c.relname as nom, c.relrowsecurity as rls
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind in ('r', 'p')
)
select 'table manquante' as anomalie, a.nom as objet
from attendues a
where not exists (select 1 from tables_public t where t.nom = a.nom)
union all
select 'table sans RLS', t.nom
from tables_public t
where not t.rls
union all
select 'table inattendue', t.nom
from tables_public t
where t.nom not in (select nom from attendues) and t.nom not like 'test\_%'
union all
select 'thématique manquante', s.slug
from slugs s
where to_regclass('public.theme') is null
   or not exists (
        select 1
        from jsonb_array_elements(
          coalesce((select jsonb_agg(to_jsonb(th)) from public.theme th), '[]'::jsonb)
        ) e
        where e->>'slug' = s.slug
      )
order by 1, 2;
