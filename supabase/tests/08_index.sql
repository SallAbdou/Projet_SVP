-- Lot 45 : chaque clé étrangère du schéma public (hors test_*) a un index
-- dont les premières colonnes sont celles de la clé. Doit renvoyer 0 ligne.
select c.conrelid::regclass as table_enfant, c.conname as cle_sans_index
from pg_constraint c
where c.contype = 'f'
  and c.connamespace = 'public'::regnamespace
  and c.conrelid::regclass::text not like 'test\_%'
  and not exists (
    select 1 from pg_index i
    where i.indrelid = c.conrelid
      and (i.indkey::int2[])[0:cardinality(c.conkey) - 1] = c.conkey
  );
