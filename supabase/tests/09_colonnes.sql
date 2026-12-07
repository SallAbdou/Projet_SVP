-- Lot 45 : noms et types des colonnes corrigées. Zéro ligne = conforme.
with attendues(table_name, column_name, data_type) as (
  values ('publications', 'texte', 'text'),
         ('jeu_progression', 'points_le', 'date'),
         ('profile_article', 'rank', 'smallint')
)
select 'colonne absente ou mal typée : ' || a.table_name || '.' || a.column_name as ecart
from attendues a
where not exists (
  select 1 from information_schema.columns c
  where c.table_schema = 'public' and c.table_name = a.table_name
    and c.column_name = a.column_name and c.data_type = a.data_type
)
union all
select 'ancienne colonne encore présente : ' || c.table_name || '.' || c.column_name
from information_schema.columns c
where c.table_schema = 'public'
  and (c.table_name, c.column_name) in (('publications', 'brouillon'), ('jeu_progression', 'points_jour'));
