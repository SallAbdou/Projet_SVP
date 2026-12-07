-- Point 7 : limite Apify stricte (Q6). Lève « ÉCHEC: <nom> » si une règle est violée.
-- Local seulement (postgres:17 + stub_auth.sql + migrations), jamais en production : il écrit puis annule.
-- Jouer avec psql -v ON_ERROR_STOP=1 : s'arrête au premier échec. Tout est annulé à la fin.
begin;

-- Droits de table de Supabase sur public : seul le RLS arrête anon et authenticated.
grant usage on schema public to anon, authenticated, service_role;
grant all on all tables in schema public to anon, authenticated, service_role;
grant all on all sequences in schema public to anon, authenticated, service_role;

insert into auth.users (id) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb');

do $$
begin
  if not (select relrowsecurity from pg_class where oid = 'public.apify_lectures'::regclass) then
    raise exception 'ÉCHEC: rls_active';
  end if;
  if not exists (select 1 from pg_indexes where schemaname = 'public' and tablename = 'apify_lectures'
                 and indexdef like '%(user_id, lu_le DESC)%') then
    raise exception 'ÉCHEC: index';
  end if;
  raise notice 'ok: rls_active, index';
end
$$;

-- anon : rien à lire, ni lecture ni réservation possibles.
set local role anon;
do $$
begin
  begin
    perform public.apify_reserver();
    raise exception 'ÉCHEC: anon_refuse (réservation acceptée)';
  exception when insufficient_privilege then null;
  end;
  if (select count(*) from public.apify_lectures) <> 0 then raise exception 'ÉCHEC: anon_refuse (lecture)'; end if;
  raise notice 'ok: anon_refuse';
end
$$;
reset role;

-- Abonné A.
set local role authenticated;
select set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', true);
do $$
declare r integer;
begin
  r := public.apify_reserver();
  if r <> 0 then raise exception 'ÉCHEC: premiere_lecture (renvoie %)', r; end if;
  if (select count(*) from public.apify_lectures) <> 1 then raise exception 'ÉCHEC: premiere_lecture (lignes)'; end if;
  raise notice 'ok: premiere_lecture';

  r := public.apify_reserver();
  if r < 1 or r > 600 then raise exception 'ÉCHEC: deuxieme_refusee (renvoie %)', r; end if;
  if (select count(*) from public.apify_lectures) <> 1 then raise exception 'ÉCHEC: deuxieme_refusee (lignes)'; end if;
  raise notice 'ok: deuxieme_refusee (% s)', r;

  delete from public.apify_lectures;
  update public.apify_lectures set lu_le = now() - interval '1 hour';
  if (select count(*) from public.apify_lectures where lu_le = now()) <> 1 then
    raise exception 'ÉCHEC: pas_d_effacement';
  end if;
  raise notice 'ok: pas_d_effacement';
end
$$;
reset role;

-- B ne voit pas les lignes de A et ne peut pas en écrire pour A.
set local role authenticated;
select set_config('request.jwt.claim.sub', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', true);
do $$
begin
  if (select count(*) from public.apify_lectures) <> 0 then raise exception 'ÉCHEC: lignes_des_autres (lecture)'; end if;
  begin
    insert into public.apify_lectures (user_id) values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa');
    raise exception 'ÉCHEC: lignes_des_autres (insertion pour A acceptée)';
  exception when insufficient_privilege then null;
  end;
  if public.apify_reserver() <> 0 then raise exception 'ÉCHEC: lignes_des_autres (B bloqué par A)'; end if;
  raise notice 'ok: lignes_des_autres';
end
$$;
reset role;

-- Dix minutes plus tard (ligne vieillie en postgres), A peut relire.
update public.apify_lectures set lu_le = now() - interval '11 minutes'
where user_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
set local role authenticated;
select set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', true);
do $$
begin
  if public.apify_reserver() <> 0 then raise exception 'ÉCHEC: apres_dix_minutes'; end if;
  if (select count(*) from public.apify_lectures) <> 2 then raise exception 'ÉCHEC: apres_dix_minutes (lignes)'; end if;
  raise notice 'ok: apres_dix_minutes';
end
$$;
reset role;

-- Le compte supprimé emporte ses lectures.
delete from auth.users where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
do $$
begin
  if exists (select 1 from public.apify_lectures where user_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa') then
    raise exception 'ÉCHEC: cascade_compte';
  end if;
  raise notice 'ok: cascade_compte';
end
$$;

rollback;
