-- Point 4 : ma_fournee(). Joue chaque rôle (anon, abonnés A et B, compte C sans profil) et lève « ÉCHEC: <nom> ».
-- Local seulement (postgres:17 + stub_auth.sql + migrations), jamais en production : il écrit puis annule.
-- Jouer avec psql -v ON_ERROR_STOP=1 : s'arrête au premier échec. Tout est annulé à la fin.
begin;

-- Droits de table de Supabase sur public (comme 02_securite.sql) : seul le RLS arrête anon et authenticated.
grant usage on schema public to anon, authenticated, service_role;
grant all on all tables in schema public to anon, authenticated, service_role;

-- Jeu d'essai, écrit en postgres (RLS contourné).
-- A : a1 (rang 2) et a2 (rang 1) livrés aujourd'hui, a3 livré il y a 2 jours, a4 livré aujourd'hui sans note.
-- B : b1 livré aujourd'hui. C : compte Auth sans profil.
insert into auth.users (id) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'),
  ('cccccccc-cccc-cccc-cccc-cccccccccccc');
insert into public.profile (auth_user_id, email, first_name) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a@essai.fr', 'Léa'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'b@essai.fr', null);
insert into public.theme (slug, name) values ('essai-p4-x', 'Essai p4 X'), ('essai-p4-y', 'Essai p4 Y');
insert into public.source (name, url) values ('Source essai p4', 'https://exemple.fr');
insert into public.article (source_id, title, url, feu, feu_reason, axis, summary, durability, propension)
select s.id, v.t, 'https://exemple.fr/' || v.t, v.feu, v.raison, v.axe, v.resume, v.d, v.p
from public.source s,
  (values ('a1', 'vert', 'raison a1', 'Axe 1', 'résumé a1', 4, 5),
          ('a2', 'rouge', null, null, null, 1, 2),
          ('a3', 'orange', 'raison a3', 'Axe 2', 'résumé a3', 3, 3),
          ('a4', null, null, null, null, null, null),
          ('b1', 'vert', 'raison b1', 'Axe 1', 'résumé b1', 5, 5)) v(t, feu, raison, axe, resume, d, p)
where s.name = 'Source essai p4';

select set_config('test.a1', (select id::text from public.article where title = 'a1'), true),
       set_config('test.a2', (select id::text from public.article where title = 'a2'), true),
       set_config('test.b1', (select id::text from public.article where title = 'b1'), true),
       set_config('test.prof_a', (select id::text from public.profile where email = 'a@essai.fr'), true),
       set_config('test.prof_b', (select id::text from public.profile where email = 'b@essai.fr'), true);

insert into public.article_theme (article_id, theme_id)
select a.id, t.id from public.article a, public.theme t
where (a.title = 'a1' and t.slug in ('essai-p4-x', 'essai-p4-y')) or (a.title = 'b1' and t.slug = 'essai-p4-x');

insert into public.profile_article (profile_id, article_id, rank, for_you, relevance, status, delivered_at)
select p.id, a.id, v.rang, v.pour_toi, v.rel, v.statut, now() - v.decalage
from (values ('a@essai.fr', 'a1', 2, 'pour toi a1', 3, 'delivered', interval '0'),
             ('a@essai.fr', 'a2', 1, null, 5, 'read', interval '0'),
             ('a@essai.fr', 'a3', 1, 'pour toi a3', 4, 'delivered', interval '2 days'),
             ('a@essai.fr', 'a4', 3, null, 4, 'delivered', interval '0'),
             ('b@essai.fr', 'b1', 1, 'pour toi b1', 2, 'delivered', interval '0')) v(email, titre, rang, pour_toi, rel, statut, decalage)
join public.profile p on p.email = v.email
join public.article a on a.title = v.titre;

-- ---- anon ----
-- Le privilège lui-même : sans lui, l'appel échouerait quand même plus loin (private.current_profile_id()),
-- ce qui masquerait un « grant » oublié.
do $$
begin
  if has_function_privilege('anon', 'public.ma_fournee()', 'execute')
     or not has_function_privilege('authenticated', 'public.ma_fournee()', 'execute') then
    raise exception 'ÉCHEC: anon_refuse (privilèges d''exécution incorrects)';
  end if;
  if (select prosecdef from pg_proc where oid = 'public.ma_fournee()'::regprocedure) then
    raise exception 'ÉCHEC: invoker (ma_fournee doit s''appuyer sur le RLS, pas sur security definer)';
  end if;
  raise notice 'ok: invoker';
end
$$;
set local role anon;
do $$
begin
  begin
    perform public.ma_fournee();
    raise exception 'ÉCHEC: anon_refuse (anon a pu exécuter ma_fournee)';
  exception when insufficient_privilege then null;
  end;
  raise notice 'ok: anon_refuse';
end
$$;
reset role;

-- ---- C, connecté sans profil ----
set local role authenticated;
select set_config('request.jwt.claim.sub', 'cccccccc-cccc-cccc-cccc-cccccccccccc', true);
do $$
declare r jsonb := public.ma_fournee();
begin
  if r is distinct from '{"etat": "invalide"}'::jsonb then
    raise exception 'ÉCHEC: sans_profil (reçu %)', r;
  end if;
  raise notice 'ok: sans_profil';
end
$$;

-- ---- A ----
select set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', true);
do $$
declare
  r jsonb := public.ma_fournee();
  a jsonb;
  attendues text[] := array['axe', 'durabilite', 'feu', 'lienOffre', 'pourToi', 'propension', 'raisonFeu',
                            'rang', 'ref', 'resume', 'source', 'thematiques', 'titre', 'url'];
  cles text[];
begin
  -- forme_exacte
  if (select array_agg(k order by k) from jsonb_object_keys(r) k) is distinct from array['articles', 'etat', 'prenom'] then
    raise exception 'ÉCHEC: forme_exacte (clés de tête %)', r;
  end if;
  if r->>'etat' <> 'pret' or r->>'prenom' <> 'Léa' or jsonb_typeof(r->'articles') <> 'array' then
    raise exception 'ÉCHEC: forme_exacte (tête %)', r;
  end if;
  for a in select * from jsonb_array_elements(r->'articles') loop
    select array_agg(k order by k) into cles from jsonb_object_keys(a) k;
    if cles is distinct from attendues then
      raise exception 'ÉCHEC: forme_exacte (clés d''article %)', cles;
    end if;
    if jsonb_typeof(a->'ref') <> 'string' or a->>'ref' = '' or jsonb_typeof(a->'rang') <> 'number'
       or jsonb_typeof(a->'thematiques') <> 'array'
       or exists (select 1 from unnest(array['titre', 'url', 'source', 'feu', 'raisonFeu', 'axe', 'resume', 'pourToi']) c
                  where jsonb_typeof(a->c) <> 'string') then
      raise exception 'ÉCHEC: forme_exacte (types %)', a;
    end if;
    -- notes_bornees
    if exists (select 1 from unnest(array['durabilite', 'propension', 'lienOffre']) c
               where jsonb_typeof(a->c) <> 'number' or (a->>c)::numeric not in (1, 2, 3, 4, 5)) then
      raise exception 'ÉCHEC: notes_bornees (%)', a;
    end if;
    if a->>'feu' not in ('vert', 'orange', 'rouge') then
      raise exception 'ÉCHEC: forme_exacte (feu %)', a->>'feu';
    end if;
  end loop;
  raise notice 'ok: forme_exacte';
  raise notice 'ok: notes_bornees';

  -- tri_et_contenu : a2 (rang 1) puis a1 (rang 2) ; a3 (ancien), a4 (non noté), b1 (de B) absents.
  if jsonb_array_length(r->'articles') <> 2
     or r->'articles'->0->>'ref' <> current_setting('test.a2')
     or r->'articles'->1->>'ref' <> current_setting('test.a1')
     or (r->'articles'->0->>'rang')::int <> 1 or (r->'articles'->1->>'rang')::int <> 2 then
    raise exception 'ÉCHEC: tri_et_contenu (%)', r->'articles';
  end if;
  if r->'articles'->1 is distinct from jsonb_build_object(
       'ref', current_setting('test.a1'), 'rang', 2, 'titre', 'a1', 'url', 'https://exemple.fr/a1',
       'source', 'Source essai p4', 'feu', 'vert', 'raisonFeu', 'raison a1', 'axe', 'Axe 1',
       'resume', 'résumé a1', 'pourToi', 'pour toi a1', 'durabilite', 4, 'propension', 5, 'lienOffre', 3,
       'thematiques', '["essai-p4-x", "essai-p4-y"]'::jsonb) then
    raise exception 'ÉCHEC: tri_et_contenu (a1 = %)', r->'articles'->1;
  end if;
  if r->'articles'->0->'thematiques' <> '[]'::jsonb or r->'articles'->0->>'raisonFeu' <> ''
     or r->'articles'->0->>'pourToi' <> '' or (r->'articles'->0->>'lienOffre')::int <> 5 then
    raise exception 'ÉCHEC: tri_et_contenu (a2 = %)', r->'articles'->0;
  end if;
  raise notice 'ok: tri_et_contenu';
end
$$;

-- ---- B ----
select set_config('request.jwt.claim.sub', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', true);
do $$
declare r jsonb := public.ma_fournee();
begin
  if r->>'etat' <> 'pret' or r->>'prenom' <> '' or jsonb_array_length(r->'articles') <> 1
     or r->'articles'->0->>'ref' <> current_setting('test.b1')
     or r->'articles'->0->'thematiques' <> '["essai-p4-x"]'::jsonb then
    raise exception 'ÉCHEC: autre_abonne (%)', r;
  end if;
  raise notice 'ok: autre_abonne';
end
$$;

-- ---- A, sans fournée du jour ----
reset role;
delete from public.profile_article
where profile_id = current_setting('test.prof_a')::bigint and delivered_at > now() - interval '1 day';
set local role authenticated;
select set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', true);
do $$
declare r jsonb := public.ma_fournee();
begin
  if r is distinct from '{"etat": "attente", "prenom": "Léa"}'::jsonb then
    raise exception 'ÉCHEC: attente (reçu %)', r;
  end if;
  raise notice 'ok: attente';
end
$$;

rollback;
