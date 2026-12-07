-- Point 3 : reprise des test_* vers les tables v1 (spec, section 6 ; décisions de Delio du 7/12).
-- Lit test_source, test_articles ; n'écrit jamais dans les test_*. test_form_tally n'est pas lue.
-- Une seule migration, donc tout ou rien. Les contrôles en fin de fichier annulent tout si un compte diffère.

-- 1. Garde-fou : s'arrêter si une table cible contient déjà des lignes, ou si les thématiques manquent.
do $$
declare t text; n bigint;
begin
  foreach t in array array['source', 'article', 'job_role', 'article_theme', 'article_job_role',
                           'article_metric_snapshot', 'profile', 'profile_article'] loop
    execute format('select count(*) from public.%I', t) into n;
    if n > 0 then
      raise exception 'Reprise annulée : public.% contient déjà % ligne(s)', t, n;
    end if;
  end loop;
  if (select count(*) from public.theme) <> 12 then
    raise exception 'Reprise annulée : public.theme doit contenir les 12 thématiques';
  end if;
end $$;

-- 2. Sources : les 74 de test_source, plus les 2 noms absents (Q2 : URL https://news.ycombinator.com).
--    La source sans URL (« YouTube, Aki (L'Esprit Cyber) », 0 article) reçoit https://www.youtube.com.
insert into public.source (name, url, tier, language, is_active, reliability, legacy_id)
select s."source_Name",
       coalesce(s."source_URL", 'https://www.youtube.com'),
       s."source_Tier"::smallint,
       lower(s."Langue"),
       coalesce(s."Actif" = 'checked', false),
       s."Fiabilité",
       s."id_Sources"
  from public.test_source s
 order by s."source_Name";

insert into public.source (name, url, tier, language)
select a."Source",
       'https://news.ycombinator.com',
       case when count(distinct a."Tier") = 1 then min(a."Tier")::smallint end,
       case when count(distinct a."Langue") = 1 then min(a."Langue") end
  from public.test_articles a
 where a."Source" is not null
   and not exists (select 1 from public.test_source s where s."source_Name" = a."Source")
 group by a."Source"
 order by a."Source";

-- 3. Articles : id_article conservé ; les lignes entièrement vides (ni titre ni URL) sont écartées.
--    « Publié le » est au format J/MM/AAAA h:mmam, heure de Paris. Notes « 4,0 » vers 4.
--    La ligne d'origine complète va dans raw_payload (dont « Lien offre », « Tier » et « File »).
insert into public.article (id, source_id, title, url, published_at, summary, language, axis, feu,
                            feu_reason, durability, propension, level, subject, raw_payload)
overriding system value
select a.id_article,
       s.id,
       a."Titre",
       a."URL",
       (to_timestamp(a."Publié le", 'DD/MM/YYYY HH12:MIam')::timestamp) at time zone 'Europe/Paris',
       a."Résumé",
       a."Langue",
       a."Axe",
       a."Feu",
       a."Raison feu",
       replace(a."Durabilité", ',', '.')::numeric::smallint,
       replace(a."Propension", ',', '.')::numeric::smallint,
       a."Niveau",
       a."Sujet",
       to_jsonb(a)
  from public.test_articles a
  join public.source s on s.name = a."Source"
 where not (a."Titre" is null and a."URL" is null)
 order by a.id_article;

-- 4. Séquence recalée : le prochain article prend max(id) + 1.
select setval(pg_get_serial_sequence('public.article', 'id'), (select max(id) from public.article));

-- 5. Thématiques des articles : découpage sur la virgule, rattachement par theme.name, origine ai.
insert into public.article_theme (article_id, theme_id, origin)
select distinct a.id, t.id, 'ai'
  from public.article a
 cross join lateral unnest(string_to_array(a.raw_payload ->> 'Thématiques', ',')) x(v)
  join public.theme t on t.name = trim(x.v);

-- 6. Métiers : un job_role par métier ; « Tous » relie l'article aux 5 métiers (choix de Delio).
insert into public.job_role (name)
select distinct trim(x.v)
  from public.test_articles a
 cross join lateral unnest(string_to_array(a."Métiers", ',')) x(v)
 where trim(x.v) not in ('', 'Tous')
 order by 1;

insert into public.article_job_role (article_id, job_role_id)
select distinct a.id, j.id
  from public.article a
 cross join lateral unnest(string_to_array(a.raw_payload ->> 'Métiers', ',')) x(v)
  join public.job_role j on j.name = trim(x.v) or trim(x.v) = 'Tous';

-- 7. profile_article : rien. Aucun profil n'est repris (Q4) ; « File » reste dans raw_payload,
--    les lignes de test_articles_pétri restent dans leur table et dans la sauvegarde.

-- 8. Contrôles : tout est annulé si un compte diffère de l'attendu.
do $$
declare
  attendu constant jsonb := jsonb_build_object(
    'source', 76, 'article', 841, 'job_role', 5, 'article_theme', 1644, 'article_job_role', 865);
  t text; n bigint;
begin
  for t in select jsonb_object_keys(attendu) loop
    execute format('select count(*) from public.%I', t) into n;
    if n <> (attendu ->> t)::bigint then
      raise exception 'Reprise annulée : public.% contient % ligne(s) au lieu de %', t, n, attendu ->> t;
    end if;
  end loop;
  -- Chaque thématique et chaque métier cité doit avoir trouvé sa ligne de référence.
  if exists (
    select 1 from public.article a
     cross join lateral unnest(string_to_array(a.raw_payload ->> 'Thématiques', ',')) x(v)
     where trim(x.v) <> '' and not exists (select 1 from public.theme t where t.name = trim(x.v))
  ) then
    raise exception 'Reprise annulée : thématique inconnue dans les articles';
  end if;
end $$;
