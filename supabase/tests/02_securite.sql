-- Point 2 : sécurité. Joue chaque rôle (anon, abonné A) et lève « ÉCHEC: <nom> » si une règle est violée.
-- Local seulement (postgres:17 + stub_auth.sql + migrations), jamais en production : il écrit puis annule.
-- Jouer avec psql -v ON_ERROR_STOP=1 : s'arrête au premier échec. Tout est annulé à la fin.
begin;

-- Droits de table de Supabase sur public (privilèges par défaut relevés en production le 7/12) :
-- anon et authenticated ont tous les droits, seul le RLS les arrête.
grant usage on schema public to anon, authenticated, service_role;
grant all on all tables in schema public to anon, authenticated, service_role;
grant all on all sequences in schema public to anon, authenticated, service_role;

-- Jeu d'essai, écrit en postgres (RLS contourné) :
-- A = aaaaaaaa-…, B = bbbbbbbb-… ; article 1 livré à A, article 2 livré à B ; B a une ligne dans chaque table du front.
insert into auth.users (id) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb');
insert into public.profile (auth_user_id, email) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a@essai.fr'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'b@essai.fr');
insert into public.theme (slug, name) values ('essai-p2', 'Essai point 2');
insert into public.job_role (name) values ('Métier essai');
insert into public.source (name, url) values ('Source essai p2', 'https://exemple.fr');
insert into public.article (source_id, title, url)
select id, t, 'https://exemple.fr/' || t from public.source, unnest(array['art-1', 'art-2']) t
where name = 'Source essai p2';

select set_config('test.art1', (select id::text from public.article where title = 'art-1'), true),
       set_config('test.art2', (select id::text from public.article where title = 'art-2'), true),
       set_config('test.prof_a', (select id::text from public.profile where email = 'a@essai.fr'), true),
       set_config('test.prof_b', (select id::text from public.profile where email = 'b@essai.fr'), true),
       set_config('test.theme', (select id::text from public.theme where slug = 'essai-p2'), true),
       set_config('test.job', (select id::text from public.job_role where name = 'Métier essai'), true);

insert into public.article_theme (article_id, theme_id)
select a.id, current_setting('test.theme')::bigint from public.article a where a.title in ('art-1', 'art-2');
insert into public.article_job_role (article_id, job_role_id)
select a.id, current_setting('test.job')::bigint from public.article a where a.title in ('art-1', 'art-2');
insert into public.article_metric_snapshot (article_id, score)
select a.id, 1 from public.article a where a.title in ('art-1', 'art-2');
insert into public.profile_theme (profile_id, theme_id) values
  (current_setting('test.prof_a')::bigint, current_setting('test.theme')::bigint),
  (current_setting('test.prof_b')::bigint, current_setting('test.theme')::bigint);
insert into public.profile_job_role (profile_id, job_role_id) values
  (current_setting('test.prof_a')::bigint, current_setting('test.job')::bigint),
  (current_setting('test.prof_b')::bigint, current_setting('test.job')::bigint);
insert into public.profile_article (profile_id, article_id, status, delivered_at) values
  (current_setting('test.prof_a')::bigint, current_setting('test.art1')::bigint, 'delivered', now()),
  (current_setting('test.prof_b')::bigint, current_setting('test.art2')::bigint, 'delivered', now());

-- Lignes du front de B.
insert into public.retours (user_id, texte) values ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'retour de B');
insert into public.mises_de_cote (user_id, article_id) values ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', current_setting('test.art2')::bigint);
insert into public.ignores (user_id, jour, article_id) values ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', current_date, current_setting('test.art2')::bigint);
insert into public.publications (user_id, article_id, brouillon) values ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', current_setting('test.art2')::bigint, 'brouillon de B');
select set_config('test.pub_b', (select id::text from public.publications where brouillon = 'brouillon de B'), true);
insert into public.publication_chiffres (publication_id, impressions) values (current_setting('test.pub_b')::bigint, 42);
insert into public.jeu_progression (user_id, points) values ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 100);
insert into public.jeu_cartes (user_id, article_id, rarete, vue_le) values ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', current_setting('test.art2')::bigint, 'mie', current_date);
insert into public.jeu_decouvertes (user_id, jour, article_id) values ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', current_date, current_setting('test.art2')::bigint);
insert into public.jeu_lectures (user_id, article_id, jour) values ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', current_setting('test.art2')::bigint, current_date);
insert into public.jeu_titres (user_id, thematique, palier, depuis) values ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'essai-p2', 2, current_date);

-- ========== anon ==========
set local role anon;
select set_config('request.jwt.claim.sub', '', true);

-- anon_ne_lit_rien : 0 ligne visible dans chaque table de public (hors test_*), aucune écriture.
do $$
declare t text; n bigint; nb int := 0;
begin
  for t in select tablename from pg_tables where schemaname = 'public' and tablename not like 'test\_%' loop
    execute format('select count(*) from public.%I', t) into n;
    if n > 0 then raise exception 'ÉCHEC: anon_ne_lit_rien (% lignes visibles dans %)', n, t; end if;
    nb := nb + 1;
  end loop;
  if nb < 21 then raise exception 'ÉCHEC: anon_ne_lit_rien (% tables seulement parcourues)', nb; end if;
  begin
    insert into public.retours (user_id, texte) values ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'anon');
    raise exception 'ÉCHEC: anon_ne_lit_rien (insertion dans retours acceptée)';
  exception when insufficient_privilege then null;
  end;
  raise notice 'ok: anon_ne_lit_rien (% tables)', nb;
end $$;

-- fonction_profil (anon) : la fonction ne lui est pas exécutable.
do $$
begin
  begin
    perform private.current_profile_id();
    raise exception 'ÉCHEC: fonction_profil (anon peut exécuter private.current_profile_id)';
  exception when insufficient_privilege then null;
  end;
  raise notice 'ok: fonction_profil (anon refusé)';
end $$;

-- ========== abonné A ==========
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', true);

-- fonction_profil (A) : renvoie le profil de A.
do $$
begin
  if private.current_profile_id() is distinct from current_setting('test.prof_a')::bigint then
    raise exception 'ÉCHEC: fonction_profil (renvoie %)', private.current_profile_id();
  end if;
  raise notice 'ok: fonction_profil (A)';
end $$;

-- referentiels_lisibles : source, theme, job_role.
do $$
begin
  if not exists (select 1 from public.source where name = 'Source essai p2') then raise exception 'ÉCHEC: referentiels_lisibles (source)'; end if;
  if not exists (select 1 from public.theme where slug = 'essai-p2') then raise exception 'ÉCHEC: referentiels_lisibles (theme)'; end if;
  if not exists (select 1 from public.job_role where name = 'Métier essai') then raise exception 'ÉCHEC: referentiels_lisibles (job_role)'; end if;
  raise notice 'ok: referentiels_lisibles';
end $$;

-- article_livre_seulement : article 1 oui, article 2 non, ni ses liaisons ; pas de mesures.
do $$
declare a1 bigint := current_setting('test.art1')::bigint; a2 bigint := current_setting('test.art2')::bigint;
begin
  if not exists (select 1 from public.article where id = a1) then raise exception 'ÉCHEC: article_livre_seulement (article livré invisible)'; end if;
  if exists (select 1 from public.article where id = a2) then raise exception 'ÉCHEC: article_livre_seulement (article non livré visible)'; end if;
  if not exists (select 1 from public.article_theme where article_id = a1) then raise exception 'ÉCHEC: article_livre_seulement (article_theme livré invisible)'; end if;
  if exists (select 1 from public.article_theme where article_id = a2) then raise exception 'ÉCHEC: article_livre_seulement (article_theme non livré visible)'; end if;
  if not exists (select 1 from public.article_job_role where article_id = a1) then raise exception 'ÉCHEC: article_livre_seulement (article_job_role livré invisible)'; end if;
  if exists (select 1 from public.article_job_role where article_id = a2) then raise exception 'ÉCHEC: article_livre_seulement (article_job_role non livré visible)'; end if;
  if exists (select 1 from public.article_metric_snapshot) then raise exception 'ÉCHEC: article_livre_seulement (article_metric_snapshot visible)'; end if;
  raise notice 'ok: article_livre_seulement';
end $$;

-- profil_a_soi : A ne voit que ses lignes profile*.
do $$
declare pa bigint := current_setting('test.prof_a')::bigint;
begin
  if (select array_agg(id) from public.profile) is distinct from array[pa] then raise exception 'ÉCHEC: profil_a_soi (profile)'; end if;
  if (select array_agg(distinct profile_id) from public.profile_theme) is distinct from array[pa] then raise exception 'ÉCHEC: profil_a_soi (profile_theme)'; end if;
  if (select array_agg(distinct profile_id) from public.profile_job_role) is distinct from array[pa] then raise exception 'ÉCHEC: profil_a_soi (profile_job_role)'; end if;
  if (select array_agg(distinct profile_id) from public.profile_article) is distinct from array[pa] then raise exception 'ÉCHEC: profil_a_soi (profile_article)'; end if;
  raise notice 'ok: profil_a_soi';
end $$;

-- profil_en_lecture_seule : A ne se nomme pas admin, ne s'attribue pas d'article, n'écrit pas les tables de n8n.
do $$
declare n bigint;
begin
  update public.profile set role = 'admin' where auth_user_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  get diagnostics n = row_count;
  if n > 0 then raise exception 'ÉCHEC: profil_en_lecture_seule (update profile a touché % ligne)', n; end if;
  if (select role from public.profile) <> 'user' then raise exception 'ÉCHEC: profil_en_lecture_seule (role modifié)'; end if;
  delete from public.profile;
  get diagnostics n = row_count;
  if n > 0 then raise exception 'ÉCHEC: profil_en_lecture_seule (delete profile)'; end if;
  begin
    insert into public.profile (auth_user_id, email, role) values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a2@essai.fr', 'admin');
    raise exception 'ÉCHEC: profil_en_lecture_seule (insert profile accepté)';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.profile_article (profile_id, article_id) values (current_setting('test.prof_a')::bigint, current_setting('test.art2')::bigint);
    raise exception 'ÉCHEC: profil_en_lecture_seule (insert profile_article accepté)';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.profile_theme (profile_id, theme_id) values (current_setting('test.prof_b')::bigint, current_setting('test.theme')::bigint);
    raise exception 'ÉCHEC: profil_en_lecture_seule (insert profile_theme accepté)';
  exception when insufficient_privilege then null;
  end;
  update public.article set title = 'piraté';
  get diagnostics n = row_count;
  if n > 0 then raise exception 'ÉCHEC: profil_en_lecture_seule (update article)'; end if;
  begin
    insert into public.source (name, url) values ('pirate', 'https://pirate.fr');
    raise exception 'ÉCHEC: profil_en_lecture_seule (insert source accepté)';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.theme (slug, name) values ('pirate', 'Pirate');
    raise exception 'ÉCHEC: profil_en_lecture_seule (insert theme accepté)';
  exception when insufficient_privilege then null;
  end;
  raise notice 'ok: profil_en_lecture_seule';
end $$;

-- ecrire_ses_lignes : A écrit ses propres lignes, user_id rempli par la base.
do $$
declare a1 bigint := current_setting('test.art1')::bigint; pub bigint; n bigint;
begin
  insert into public.retours (texte) values ('retour de A');
  insert into public.mises_de_cote (article_id) values (a1);
  insert into public.ignores (jour, article_id) values (current_date, a1);
  insert into public.publications (article_id, brouillon) values (a1, 'brouillon de A') returning id into pub;
  update public.publications set statut = 'publie', publie_le = now(), visibilite = 'PUBLIC' where id = pub;
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'ÉCHEC: ecrire_ses_lignes (publication non passée en publie)'; end if;
  insert into public.publication_chiffres (publication_id, impressions, contacts) values (pub, 10, 1);
  insert into public.jeu_progression (points) values (5);
  update public.jeu_progression set points = 10;
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'ÉCHEC: ecrire_ses_lignes (jeu_progression non modifiée)'; end if;
  insert into public.jeu_cartes (article_id, rarete, vue_le) values (a1, 'doree', current_date);
  insert into public.jeu_decouvertes (jour, article_id) values (current_date, a1);
  insert into public.jeu_lectures (article_id, jour) values (a1, current_date);
  insert into public.jeu_titres (thematique, palier, depuis) values ('essai-p2', 3, current_date);
  if (select count(*) from public.retours) <> 1
     or (select count(*) from public.mises_de_cote) <> 1
     or (select count(*) from public.ignores) <> 1
     or (select count(*) from public.publications) <> 1
     or (select count(*) from public.publication_chiffres) <> 1
     or (select count(*) from public.jeu_progression) <> 1
     or (select count(*) from public.jeu_cartes) <> 1
     or (select count(*) from public.jeu_decouvertes) <> 1
     or (select count(*) from public.jeu_lectures) <> 1
     or (select count(*) from public.jeu_titres) <> 1 then
    raise exception 'ÉCHEC: ecrire_ses_lignes (relecture : A ne voit pas exactement sa ligne)';
  end if;
  delete from public.ignores where article_id = a1;
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'ÉCHEC: ecrire_ses_lignes (suppression de son ignore)'; end if;
  raise notice 'ok: ecrire_ses_lignes';
end $$;

-- lignes_des_autres : A ne voit, n'écrit, ne modifie ni ne supprime aucune ligne de B.
do $$
declare b uuid := 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'; a1 bigint := current_setting('test.art1')::bigint;
        t text; n bigint;
begin
  foreach t in array array['retours', 'mises_de_cote', 'ignores', 'publications', 'jeu_progression',
                           'jeu_cartes', 'jeu_decouvertes', 'jeu_lectures', 'jeu_titres'] loop
    execute format('select count(*) from public.%I where user_id = $1', t) into n using b;
    if n > 0 then raise exception 'ÉCHEC: lignes_des_autres (A voit % ligne de B dans %)', n, t; end if;
    execute format('update public.%I set user_id = user_id where user_id = $1', t) using b;
    get diagnostics n = row_count;
    if n > 0 then raise exception 'ÉCHEC: lignes_des_autres (A modifie une ligne de B dans %)', t; end if;
    execute format('delete from public.%I where user_id = $1', t) using b;
    get diagnostics n = row_count;
    if n > 0 then raise exception 'ÉCHEC: lignes_des_autres (A supprime une ligne de B dans %)', t; end if;
  end loop;
  begin
    insert into public.retours (user_id, texte) values (b, 'au nom de B');
    raise exception 'ÉCHEC: lignes_des_autres (insert retours pour B)';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.mises_de_cote (user_id, article_id) values (b, a1);
    raise exception 'ÉCHEC: lignes_des_autres (insert mises_de_cote pour B)';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.publications (user_id, article_id) values (b, a1);
    raise exception 'ÉCHEC: lignes_des_autres (insert publications pour B)';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.jeu_cartes (user_id, article_id, rarete, vue_le) values (b, a1, 'maillard', current_date);
    raise exception 'ÉCHEC: lignes_des_autres (insert jeu_cartes pour B)';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.mises_de_cote set user_id = b;
    raise exception 'ÉCHEC: lignes_des_autres (A donne sa ligne à B)';
  exception when insufficient_privilege then null;
  end;
  raise notice 'ok: lignes_des_autres';
end $$;

-- chiffres_des_autres : A ne voit ni n'ajoute de chiffres à la publication de B ; ne modifie ni ne supprime de chiffres.
do $$
declare pb bigint := current_setting('test.pub_b')::bigint; n bigint;
begin
  if exists (select 1 from public.publication_chiffres where publication_id = pb) then
    raise exception 'ÉCHEC: chiffres_des_autres (chiffres de B visibles)';
  end if;
  begin
    insert into public.publication_chiffres (publication_id, impressions) values (pb, 999999);
    raise exception 'ÉCHEC: chiffres_des_autres (insertion acceptée)';
  exception when insufficient_privilege then null;
  end;
  update public.publication_chiffres set impressions = 0;
  get diagnostics n = row_count;
  if n > 0 then raise exception 'ÉCHEC: chiffres_des_autres (update de chiffres accepté)'; end if;
  raise notice 'ok: chiffres_des_autres';
end $$;

-- ========== contrôle final en postgres : les lignes de B sont intactes ==========
reset role;
do $$
begin
  if (select role from public.profile where email = 'a@essai.fr') <> 'user' then raise exception 'ÉCHEC: controle_final (role de A)'; end if;
  if (select count(*) from public.profile_article where profile_id = current_setting('test.prof_a')::bigint) <> 1 then raise exception 'ÉCHEC: controle_final (profile_article de A)'; end if;
  if (select impressions from public.publication_chiffres where publication_id = current_setting('test.pub_b')::bigint) <> 42
     or (select count(*) from public.publication_chiffres where publication_id = current_setting('test.pub_b')::bigint) <> 1 then
    raise exception 'ÉCHEC: controle_final (chiffres de B)';
  end if;
  if (select brouillon from public.publications where id = current_setting('test.pub_b')::bigint) <> 'brouillon de B' then raise exception 'ÉCHEC: controle_final (publication de B)'; end if;
  if (select points from public.jeu_progression where user_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb') <> 100 then raise exception 'ÉCHEC: controle_final (points de B)'; end if;
  if (select count(*) from public.article where title = 'piraté') > 0 then raise exception 'ÉCHEC: controle_final (article modifié)'; end if;
  raise notice 'ok: controle_final';
end $$;

rollback;
