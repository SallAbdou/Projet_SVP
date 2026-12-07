-- Point 1 : contraintes. Chaque bloc tente une écriture interdite et lève « ÉCHEC: <nom> » si elle passe.
-- Local seulement (postgres:17 + stub_auth.sql), jamais en production : il écrit puis annule.
-- Jouer avec psql -v ON_ERROR_STOP=1 : s'arrête au premier échec. Tout est annulé à la fin.
begin;

-- Jeu d'essai : 2 utilisateurs, 2 thématiques, 1 source, 2 articles.
insert into auth.users (id) values
  ('11111111-1111-1111-1111-111111111111'),
  ('22222222-2222-2222-2222-222222222222');
insert into public.theme (slug, name) values ('essai-a', 'Essai A'), ('essai-b', 'Essai B');
insert into public.source (name, url) values ('Source essai', 'https://exemple.fr');
insert into public.article (source_id, title, url)
select id, 'Article essai 1', 'https://exemple.fr/1' from public.source where name = 'Source essai';
insert into public.article (source_id, title, url)
select id, 'Article essai 2', 'https://exemple.fr/2' from public.source where name = 'Source essai';

-- notes_bornees : durability 0 et 6 refusés.
do $$
declare v int;
begin
  foreach v in array array[0, 6] loop
    begin
      update public.article set durability = v where title = 'Article essai 1';
      raise exception 'ÉCHEC: notes_bornees (durability = % acceptée)', v;
    exception when check_violation then null;
    end;
  end loop;
  raise notice 'ok: notes_bornees';
end $$;

-- feu_valide : 'bleu' refusé.
do $$
begin
  begin
    update public.article set feu = 'bleu' where title = 'Article essai 1';
    raise exception 'ÉCHEC: feu_valide';
  exception when check_violation then null;
  end;
  raise notice 'ok: feu_valide';
end $$;

-- email_insensible_casse : Lea@x.fr puis lea@x.fr, le second refusé.
do $$
begin
  insert into public.profile (email, auth_user_id) values ('Lea@x.fr', '11111111-1111-1111-1111-111111111111');
  begin
    insert into public.profile (email) values ('lea@x.fr');
    raise exception 'ÉCHEC: email_insensible_casse';
  exception when unique_violation then null;
  end;
  raise notice 'ok: email_insensible_casse';
end $$;

-- un_seul_brouillon : deux brouillons pour le même abonné et le même article, le second refusé.
do $$
declare a bigint := (select id from public.article where title = 'Article essai 1');
begin
  insert into public.publications (user_id, article_id) values ('11111111-1111-1111-1111-111111111111', a);
  begin
    insert into public.publications (user_id, article_id) values ('11111111-1111-1111-1111-111111111111', a);
    raise exception 'ÉCHEC: un_seul_brouillon';
  exception when unique_violation then null;
  end;
  raise notice 'ok: un_seul_brouillon';
end $$;

-- publie_sans_date : statut publie sans publie_le, refusé.
do $$
declare a bigint := (select id from public.article where title = 'Article essai 2');
begin
  begin
    insert into public.publications (user_id, article_id, statut) values ('11111111-1111-1111-1111-111111111111', a, 'publie');
    raise exception 'ÉCHEC: publie_sans_date';
  exception when check_violation then null;
  end;
  raise notice 'ok: publie_sans_date';
end $$;

-- urn_linkedin : 'abc' refusé, 'urn:li:share:123' accepté.
do $$
declare a bigint := (select id from public.article where title = 'Article essai 2');
begin
  begin
    insert into public.publications (user_id, article_id, statut, publie_le, linkedin_urn)
    values ('22222222-2222-2222-2222-222222222222', a, 'publie', now(), 'abc');
    raise exception 'ÉCHEC: urn_linkedin (abc accepté)';
  exception when check_violation then null;
  end;
  insert into public.publications (user_id, article_id, statut, publie_le, linkedin_urn)
  values ('22222222-2222-2222-2222-222222222222', a, 'publie', now(), 'urn:li:share:123');
  raise notice 'ok: urn_linkedin';
end $$;

-- article_publie_protege : supprimer un article qui a une publication est refusé.
do $$
begin
  begin
    delete from public.article where title = 'Article essai 1';
    raise exception 'ÉCHEC: article_publie_protege';
  exception when foreign_key_violation then null;
  end;
  raise notice 'ok: article_publie_protege';
end $$;

-- cascade_compte : supprimer l'utilisateur Auth efface profile, publications et jeu_cartes.
do $$
declare
  u uuid := '11111111-1111-1111-1111-111111111111';
  a bigint := (select id from public.article where title = 'Article essai 2');
  n int;
begin
  insert into public.jeu_cartes (user_id, article_id, rarete, vue_le) values (u, a, 'mie', current_date);
  delete from auth.users where id = u;
  select (select count(*) from public.profile where auth_user_id = u)
       + (select count(*) from public.publications where user_id = u)
       + (select count(*) from public.jeu_cartes where user_id = u)
    into n;
  if n <> 0 then
    raise exception 'ÉCHEC: cascade_compte (% lignes restantes)', n;
  end if;
  raise notice 'ok: cascade_compte';
end $$;

rollback;
