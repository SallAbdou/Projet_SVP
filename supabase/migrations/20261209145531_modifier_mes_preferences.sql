-- Préférences modifiables depuis le site : l'abonné connecté change ses thématiques, ses métiers,
-- sa relation avec l'IA et sa langue sans repasser par Tally (qui refuse une deuxième réponse) ni par n8n.
-- Appliquée le 9/12 (version 20261209145531), puis remplacée par modifier_mes_thematiques (20261209150630).
--
-- Pourquoi une fonction security definer plutôt que des politiques d'écriture : les politiques laisseraient
-- l'abonné écrire weight, origin, rank ou role à sa guise. Ici il ne passe que des valeurs du Tally, et la
-- fonction n'écrit que :
--   profile          : ai_relation, language, updated_at (rien d'autre, ni role ni status)
--   profile_theme    : ses lignes origin = 'declared' (les lignes 'inferred', calculées, ne sont jamais touchées)
--   profile_job_role : ses lignes
-- toujours pour private.current_profile_id(), c'est-à-dire le profil relié à auth.uid().
--
-- Valeurs écrites au même format que WF2 : texte exact du Tally dans ai_relation et language,
-- theme.name et job_role.name pour les liens, rangs 1, 2, 3… dans l'ordre reçu. WF4 relit tout cela
-- chaque matin, rien à changer côté n8n. « Autre » (métier) est accepté mais sans ligne job_role : ignoré, comme dans WF2.
-- Une thématique déjà présente en 'inferred' reste telle quelle (clé primaire profile_id, theme_id).
--
-- Erreurs (message de l'exception, code 22023 pour une valeur refusée) :
--   profil-introuvable       compte sans profil, ou profil supprimé ou suspendu (code P0002)
--   thematiques-invalides    liste vide, trop longue, ou nom absent de theme.name
--   metiers-invalides        liste vide, trop longue, ou nom hors job_role.name et « Autre »
--   relation-invalide        hors Timide, En couple, Marié
--   langue-invalide          hors des trois choix du Tally
--
-- Réponse : {"thematiques": [...], "metiers": [...], "relation": "...", "langue": "..."} telles qu'enregistrées
-- (thématiques déclarées et métiers par rang ; « Autre » n'y figure donc pas).

create or replace function public.modifier_mes_preferences(
  thematiques text[],
  metiers text[],
  relation text,
  langue text
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  moi bigint;
  t record;
  r smallint;
  rang_metier smallint := 0;
  themes_propres text[];
  metiers_propres text[];
begin
  select p.id into moi
  from public.profile p
  where p.id = (select private.current_profile_id())
    and p.status in ('pending', 'active')
  for update;
  if moi is null then
    raise exception 'profil-introuvable' using errcode = 'P0002';
  end if;

  -- Doublons retirés, ordre de première apparition gardé.
  select coalesce(array_agg(x order by i), '{}') into themes_propres
  from (select x, min(i) as i from unnest(coalesce(thematiques, '{}')) with ordinality u(x, i) group by x) d;
  select coalesce(array_agg(x order by i), '{}') into metiers_propres
  from (select x, min(i) as i from unnest(coalesce(metiers, '{}')) with ordinality u(x, i) group by x) d;

  if cardinality(themes_propres) = 0 or cardinality(themes_propres) > 12
     or exists (select 1 from unnest(themes_propres) x where not exists (select 1 from public.theme th where th.name = x)) then
    raise exception 'thematiques-invalides' using errcode = '22023';
  end if;
  if cardinality(metiers_propres) = 0 or cardinality(metiers_propres) > 6
     or exists (select 1 from unnest(metiers_propres) x
                where x <> 'Autre' and not exists (select 1 from public.job_role j where j.name = x)) then
    raise exception 'metiers-invalides' using errcode = '22023';
  end if;
  if relation is null or relation not in ('Timide', 'En couple', 'Marié') then
    raise exception 'relation-invalide' using errcode = '22023';
  end if;
  if langue is null or langue not in ('Je veux des sources françaises uniquement',
                                      'Je veux des sources polyglottes avec une traduction française',
                                      'English all the way') then
    raise exception 'langue-invalide' using errcode = '22023';
  end if;

  update public.profile
  set ai_relation = relation, language = langue, updated_at = now()
  where id = moi;

  -- Thématiques déclarées : remplacées en entier. Chaque rang est le plus petit libre,
  -- pour ne jamais heurter le rang d'une ligne 'inferred' (unique profile_id, rank).
  delete from public.profile_theme where profile_id = moi and origin = 'declared';
  for t in
    select th.id
    from unnest(themes_propres) with ordinality u(x, i)
    join public.theme th on th.name = u.x
    where not exists (select 1 from public.profile_theme pt where pt.profile_id = moi and pt.theme_id = th.id)
    order by u.i
  loop
    select min(g)::smallint into r
    from generate_series(1, 100) g
    where not exists (select 1 from public.profile_theme pt where pt.profile_id = moi and pt.rank = g);
    insert into public.profile_theme (profile_id, theme_id, rank, origin, updated_at)
    values (moi, t.id, r, 'declared', now());
  end loop;

  delete from public.profile_job_role where profile_id = moi;
  for t in
    select j.id
    from unnest(metiers_propres) with ordinality u(x, i)
    join public.job_role j on j.name = u.x
    order by u.i
  loop
    rang_metier := rang_metier + 1;
    insert into public.profile_job_role (profile_id, job_role_id, rank) values (moi, t.id, rang_metier);
  end loop;

  return jsonb_build_object(
    'thematiques', coalesce((select jsonb_agg(th.name order by pt.rank)
                             from public.profile_theme pt join public.theme th on th.id = pt.theme_id
                             where pt.profile_id = moi and pt.origin = 'declared'), '[]'::jsonb),
    'metiers', coalesce((select jsonb_agg(j.name order by pj.rank)
                         from public.profile_job_role pj join public.job_role j on j.id = pj.job_role_id
                         where pj.profile_id = moi), '[]'::jsonb),
    'relation', relation,
    'langue', langue
  );
end;
$$;

revoke execute on function public.modifier_mes_preferences(text[], text[], text, text) from public, anon;
grant execute on function public.modifier_mes_preferences(text[], text[], text, text) to authenticated;
