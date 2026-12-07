-- Point 7, réponse à Q6 : limite Apify stricte, une lecture toutes les 10 minutes par abonné.
-- Version provisoire dans le nom : à renommer selon list_migrations après application.
-- La fonction serveur /api/linkedin/apify appelle apify_reserver() avec le jeton de l'abonné
-- (jamais la clé service_role). L'abonné peut lire et ajouter ses lignes, ni les modifier
-- ni les supprimer : il ne peut pas effacer son historique pour contourner la limite.

create table public.apify_lectures (
  id       bigint generated always as identity primary key,
  user_id  uuid not null default auth.uid() references auth.users (id) on delete cascade,
  lu_le    timestamptz not null default now()
);
create index apify_lectures_user on public.apify_lectures (user_id, lu_le desc);

alter table public.apify_lectures enable row level security;

create policy "lire ses lectures apify" on public.apify_lectures
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy "ajouter ses lectures apify" on public.apify_lectures
  for insert to authenticated
  with check (user_id = (select auth.uid()));

-- Réserve une lecture : renvoie 0 et l'enregistre, ou le nombre de secondes à attendre.
-- Le verrou par abonné (relâché en fin de transaction) rend la limite stricte face à deux appels simultanés.
-- security invoker : le RLS s'applique, la fonction ne peut rien faire que l'abonné ne puisse faire.
create function public.apify_reserver() returns integer
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  dernier timestamptz;
begin
  if uid is null then
    raise exception 'session requise' using errcode = '28000';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('apify_lectures:' || uid::text, 0));
  select max(l.lu_le) into dernier from public.apify_lectures l where l.user_id = uid;
  if dernier is not null and dernier > now() - interval '10 minutes' then
    return greatest(1, ceil(extract(epoch from (dernier + interval '10 minutes' - now())))::integer);
  end if;
  insert into public.apify_lectures (user_id) values (uid);
  return 0;
end;
$$;

revoke execute on function public.apify_reserver() from public, anon;
grant execute on function public.apify_reserver() to authenticated;
