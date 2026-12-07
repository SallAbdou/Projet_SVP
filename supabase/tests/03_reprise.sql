-- Point 3 : contrôle de la reprise des test_* vers les tables v1.
-- Lecture seule : rejouable en local (après la migration de reprise) comme en production.
-- Jouer avec psql -v ON_ERROR_STOP=1 : s'arrête au premier « ÉCHEC ». En production,
-- la séquence est vérifiée par lecture (pas d'insertion d'essai).
do $$
declare
  n bigint;
  attendu constant jsonb := jsonb_build_object(
    'source', 76, 'article', 841, 'job_role', 5,
    'article_theme', 1644, 'article_job_role', 865, 'profile_article', 0, 'profile', 0);
  t text;
begin
  -- comptes_attendus
  for t in select jsonb_object_keys(attendu) loop
    execute format('select count(*) from public.%I', t) into n;
    if n <> (attendu ->> t)::bigint then
      raise exception 'ÉCHEC: comptes_attendus (% : % au lieu de %)', t, n, attendu ->> t;
    end if;
  end loop;
  raise notice 'ok: comptes_attendus';

  -- test_intactes : 74, 844, 13, 13
  if (select count(*) from public.test_source) <> 74
     or (select count(*) from public.test_articles) <> 844
     or (select count(*) from public."test_articles_pétri") <> 13 then
    raise exception 'ÉCHEC: test_intactes';
  end if;
  if to_regclass('public.test_form_tally') is not null then
    execute 'select count(*) from public.test_form_tally' into n;
    if n <> 13 then raise exception 'ÉCHEC: test_intactes (test_form_tally : %)', n; end if;
  end if;
  raise notice 'ok: test_intactes';

  -- notes_bornees : aucune note hors de 1 à 5, et toutes remplies (les 841 articles sont notés)
  select count(*) into n from public.article
   where durability is null or propension is null
      or durability not between 1 and 5 or propension not between 1 and 5;
  if n <> 0 then raise exception 'ÉCHEC: notes_bornees (% articles)', n; end if;
  raise notice 'ok: notes_bornees';

  -- source_rattachee : chaque article a une source existante, au même nom que dans test_articles
  select count(*) into n
    from public.article a
    join public.test_articles t on t.id_article = a.id
    left join public.source s on s.id = a.source_id
   where s.name is distinct from t."Source";
  if n <> 0 then raise exception 'ÉCHEC: source_rattachee (% articles)', n; end if;
  raise notice 'ok: source_rattachee';

  -- ids_conserves : article.id = id_article, titre et URL identiques ; les 3 lignes vides absentes
  select count(*) into n
    from public.article a
    left join public.test_articles t on t.id_article = a.id
   where t.id_article is null or t."Titre" <> a.title or t."URL" <> a.url;
  if n <> 0 then raise exception 'ÉCHEC: ids_conserves (% articles)', n; end if;
  if exists (select 1 from public.article where id in (1, 2, 3)) then
    raise exception 'ÉCHEC: ids_conserves (ligne vide reprise)';
  end if;
  raise notice 'ok: ids_conserves';

  -- raw_payload : ligne d'origine complète partout (19 clés, dont « Lien offre »)
  select count(*) into n from public.article
   where raw_payload is null or (select count(*) from jsonb_object_keys(raw_payload)) <> 19
      or not raw_payload ? 'Lien offre';
  if n <> 0 then raise exception 'ÉCHEC: raw_payload (% articles)', n; end if;
  raise notice 'ok: raw_payload';

  -- dates : toutes converties, entre le 1/10 et le 30/11/2026
  select count(*) into n from public.article
   where published_at is null
      or published_at not between '2026-10-01 00:00+01' and '2026-12-01 00:00+01';
  if n <> 0 then raise exception 'ÉCHEC: dates (% articles)', n; end if;
  raise notice 'ok: dates';

  -- sources_creees : les 2 sources Hacker News, URL fournie par Delio
  select count(*) into n from public.source
   where name in ('Hacker News · arXiv', 'Hacker News · IA') and url = 'https://news.ycombinator.com';
  if n <> 2 then raise exception 'ÉCHEC: sources_creees (%)', n; end if;
  raise notice 'ok: sources_creees';

  -- sequence_recalee : la prochaine valeur de l'identité dépasse le plus grand id repris
  execute format('select case when is_called then last_value else last_value - 1 end from %s',
                 pg_get_serial_sequence('public.article', 'id'))
     into n;
  if n is null or n < (select max(id) from public.article) then
    raise exception 'ÉCHEC: sequence_recalee (dernière valeur %, max %)', n, (select max(id) from public.article);
  end if;
  raise notice 'ok: sequence_recalee';
end $$;
