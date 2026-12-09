-- Thématiques modifiables depuis la page profil (bouton « Modifier mes préférences »), sans repasser par Tally ni n8n.
-- Remplace modifier_mes_preferences (20261209145531), qui écrivait aussi métiers, relation et langue :
-- le site ne modifie que les thématiques, la fonction ne laisse donc rien écrire d'autre.
-- Appliquée le 9/12 (version 20261209150630).
--
-- security definer plutôt que des politiques d'écriture : l'abonné ne choisit ni weight, ni origin, ni rank.
-- La fonction n'écrit, pour private.current_profile_id() (le profil relié à auth.uid()), que :
--   profile_theme : ses lignes origin = 'declared', remplacées en entier, rangs 1, 2, 3… dans l'ordre reçu
--                   (le plus petit rang libre, pour ne jamais heurter une ligne 'inferred') ;
--   profile       : updated_at.
-- Les lignes 'inferred' (calculées) ne sont jamais touchées ; une thématique déjà calculée reste telle quelle.
-- Même format que WF2 (theme.name, origin 'declared') : WF4 relit tout cela chaque matin, rien à changer côté n8n.
--
-- Erreurs (message de l'exception) :
--   profil-introuvable       compte sans profil, ou profil supprimé ou suspendu (code P0002)
--   thematiques-invalides    liste vide, trop longue, ou nom absent de theme.name (code 22023)
-- Réponse : {"thematiques": [...]} : les thématiques déclarées enregistrées, par rang.

drop function if exists public.modifier_mes_preferences(text[], text[], text, text);

create or replace function public.modifier_mes_thematiques(thematiques text[])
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
  propres text[];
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
  select coalesce(array_agg(x order by i), '{}') into propres
  from (select x, min(i) as i from unnest(coalesce(thematiques, '{}')) with ordinality u(x, i) group by x) d;

  if cardinality(propres) = 0 or cardinality(propres) > 12
     or exists (select 1 from unnest(propres) x where not exists (select 1 from public.theme th where th.name = x)) then
    raise exception 'thematiques-invalides' using errcode = '22023';
  end if;

  delete from public.profile_theme where profile_id = moi and origin = 'declared';
  for t in
    select th.id
    from unnest(propres) with ordinality u(x, i)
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

  update public.profile set updated_at = now() where id = moi;

  return jsonb_build_object(
    'thematiques', coalesce((select jsonb_agg(th.name order by pt.rank)
                             from public.profile_theme pt join public.theme th on th.id = pt.theme_id
                             where pt.profile_id = moi and pt.origin = 'declared'), '[]'::jsonb)
  );
end;
$$;

revoke execute on function public.modifier_mes_thematiques(text[]) from public, anon;
grant execute on function public.modifier_mes_thematiques(text[]) to authenticated;
