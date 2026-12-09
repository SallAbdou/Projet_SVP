-- modifier_mes_thematiques(). Joue anon, l'abonné A (avec une thématique calculée), l'abonné B et un compte C
-- sans profil ; lève « ÉCHEC: <nom> » au premier écart.
-- Local seulement (postgres:17 + stub_auth.sql + migrations), jamais en production : il écrit puis annule.
-- Jouer avec psql -v ON_ERROR_STOP=1. Tout est annulé à la fin.
begin;

grant usage on schema public to anon, authenticated, service_role;
grant all on all tables in schema public to anon, authenticated, service_role;

-- Référentiels au contenu de la production (12 thématiques du Tally, 5 métiers sans « Autre »).
insert into public.theme (slug, name) values
  ('llms', 'LLMs'), ('video', 'Vidéo'), ('image', 'Image'), ('automatisation', 'Automatisation et agents'),
  ('cybersecurite', 'Cybersécurité'), ('grandes-firmes', 'Actualité des grandes firmes'), ('monetisation', 'Monétisation'),
  ('finance', 'Finance et spéculation'), ('hardware', 'Hardware'), ('ia-entreprise', 'IA en entreprise'),
  ('ecosystemes', 'Ecosystèmes'), ('rd', 'Ingénierie R&D')
on conflict do nothing;
insert into public.job_role (name)
select v from unnest(array['Consultant', 'Entrepreneur', 'Étudiant', 'Formateur', 'Influenceur']) v
where not exists (select 1 from public.job_role j where j.name = v);

insert into auth.users (id) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'),
  ('cccccccc-cccc-cccc-cccc-cccccccccccc');
-- Les triggers d'Auth (s'il y en a) peuvent avoir créé les profils : on les remplace par le jeu d'essai.
delete from public.profile where auth_user_id in ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'cccccccc-cccc-cccc-cccc-cccccccccccc');
insert into public.profile (auth_user_id, email, first_name, ai_relation, language, status, role) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a@essai.fr', 'Léa', 'Timide', 'English all the way', 'active', 'user'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'b@essai.fr', 'Bob', 'Marié', 'English all the way', 'active', 'user');

-- A : LLMs déclarée (rang 1), Hardware calculée (rang 2, poids 0.9), métier Consultant. B : Image déclarée, Formateur.
insert into public.profile_theme (profile_id, theme_id, rank, origin, weight)
select p.id, th.id, v.rang, v.origine, v.poids
from (values ('a@essai.fr', 'LLMs', 1, 'declared', 0.5), ('a@essai.fr', 'Hardware', 2, 'inferred', 0.9),
             ('b@essai.fr', 'Image', 1, 'declared', 0.5)) v(email, nom, rang, origine, poids)
join public.profile p on p.email = v.email join public.theme th on th.name = v.nom;
insert into public.profile_job_role (profile_id, job_role_id, rank)
select p.id, j.id, 1 from (values ('a@essai.fr', 'Consultant'), ('b@essai.fr', 'Formateur')) v(email, nom)
join public.profile p on p.email = v.email join public.job_role j on j.name = v.nom;

-- ---- privilèges, et l'ancienne fonction à 4 champs a disparu ----
do $$
begin
  if has_function_privilege('anon', 'public.modifier_mes_thematiques(text[])', 'execute')
     or not has_function_privilege('authenticated', 'public.modifier_mes_thematiques(text[])', 'execute') then
    raise exception 'ÉCHEC: privileges (anon doit être refusé, authenticated accepté)';
  end if;
  if to_regprocedure('public.modifier_mes_preferences(text[], text[], text, text)') is not null then
    raise exception 'ÉCHEC: ancienne_fonction (modifier_mes_preferences existe encore)';
  end if;
  raise notice 'ok: privileges';
end
$$;

-- ---- compte sans profil ----
set local role authenticated;
select set_config('request.jwt.claim.sub', 'cccccccc-cccc-cccc-cccc-cccccccccccc', true);
do $$
begin
  perform public.modifier_mes_thematiques(array['LLMs']);
  raise exception 'ÉCHEC: sans_profil (accepté)';
exception when sqlstate 'P0002' then
  if sqlerrm <> 'profil-introuvable' then raise exception 'ÉCHEC: sans_profil (message %)', sqlerrm; end if;
  raise notice 'ok: sans_profil';
end
$$;

-- ---- A : valeurs refusées ----
select set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', true);
do $$
declare
  cas jsonb;
begin
  for cas in select jsonb_array_elements('[[], ["Robots"], ["LLMs", "Robots"]]'::jsonb) loop
    begin
      perform public.modifier_mes_thematiques(array(select jsonb_array_elements_text(cas)));
      raise exception 'ÉCHEC: refus (% accepté)', cas;
    exception when sqlstate '22023' then
      if sqlerrm <> 'thematiques-invalides' then raise exception 'ÉCHEC: refus (message %)', sqlerrm; end if;
    end;
  end loop;
  begin
    perform public.modifier_mes_thematiques(null);
    raise exception 'ÉCHEC: refus (null accepté)';
  exception when sqlstate '22023' then null;
  end;
  raise notice 'ok: refus';
end
$$;

-- ---- A : modification réussie (doublon et thématique déjà calculée) ----
do $$
declare
  r jsonb;
begin
  r := public.modifier_mes_thematiques(array['Automatisation et agents', 'Hardware', 'Cybersécurité', 'Automatisation et agents']);
  if r <> jsonb_build_object('thematiques', jsonb_build_array('Automatisation et agents', 'Cybersécurité')) then
    raise exception 'ÉCHEC: reponse (%)', r;
  end if;
  raise notice 'ok: reponse';
end
$$;
reset role;

do $$
declare
  lignes text;
begin
  -- LLMs (déclarée) partie, Hardware calculée intacte (rang 2, poids 0.9), déclarées aux rangs libres 1 et 3.
  select string_agg(th.name || ':' || pt.rank || ':' || pt.origin || ':' || pt.weight::float8, ', ' order by pt.rank) into lignes
  from public.profile_theme pt join public.theme th on th.id = pt.theme_id join public.profile p on p.id = pt.profile_id
  where p.email = 'a@essai.fr';
  if lignes is distinct from 'Automatisation et agents:1:declared:0.5, Hardware:2:inferred:0.9, Cybersécurité:3:declared:0.5' then
    raise exception 'ÉCHEC: thematiques_a (%)', lignes;
  end if;
  raise notice 'ok: thematiques_a';

  -- Le reste du profil de A n'a pas bougé (métier, relation, langue, rôle, statut), updated_at est posé.
  select (select string_agg(j.name, ',') from public.profile_job_role pj join public.job_role j on j.id = pj.job_role_id where pj.profile_id = p.id)
         || '|' || ai_relation || '|' || language || '|' || first_name || '|' || role || '|' || status || '|' || (updated_at is not null)
  into lignes from public.profile p where email = 'a@essai.fr';
  if lignes is distinct from 'Consultant|Timide|English all the way|Léa|user|active|true' then
    raise exception 'ÉCHEC: reste_intact (%)', lignes;
  end if;
  raise notice 'ok: reste_intact';

  -- B n'a pas bougé.
  select string_agg(th.name || ':' || pt.rank, ', ') into lignes
  from public.profile_theme pt join public.theme th on th.id = pt.theme_id join public.profile p on p.id = pt.profile_id
  where p.email = 'b@essai.fr';
  if lignes is distinct from 'Image:1' then raise exception 'ÉCHEC: b_intact (%)', lignes; end if;
  raise notice 'ok: b_intact';
end
$$;

-- ---- profil supprimé : refusé ----
update public.profile set status = 'deleted' where email = 'a@essai.fr';
set local role authenticated;
do $$
begin
  perform public.modifier_mes_thematiques(array['LLMs']);
  raise exception 'ÉCHEC: supprime (accepté)';
exception when sqlstate 'P0002' then
  raise notice 'ok: supprime';
end
$$;
reset role;

rollback;
