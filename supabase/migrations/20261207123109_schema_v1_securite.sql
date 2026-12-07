-- Schéma v1, point 2 : sécurité (spec D8, D9, D10 ; guide docs/branchement-back.md, section 7).
-- Rien pour anon. Aucune écriture sur profile*, article*, source, theme, job_role, article_metric_snapshot :
-- ces tables sont remplies par n8n avec la clé service_role, qui contourne le RLS.
-- Version provisoire du nom de fichier : renommé selon list_migrations après application.

-- ---- Fonction : profile.id de l'abonné connecté, dans un schéma non exposé à l'API ----
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create or replace function private.current_profile_id()
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select p.id from public.profile p where p.auth_user_id = (select auth.uid())
$$;

revoke execute on function private.current_profile_id() from public, anon;
grant execute on function private.current_profile_id() to authenticated;

-- ---- D8 : référentiels, lisibles en entier ----
create policy "lire les sources" on public.source
  for select to authenticated using (true);
create policy "lire les thématiques" on public.theme
  for select to authenticated using (true);
create policy "lire les métiers" on public.job_role
  for select to authenticated using (true);

-- ---- D8 : articles, seulement ceux livrés à l'abonné (une ligne profile_article existe pour lui) ----
create policy "lire ses articles livrés" on public.article
  for select to authenticated
  using (exists (
    select 1 from public.profile_article pa
    where pa.article_id = article.id
      and pa.profile_id = (select private.current_profile_id())
  ));
create policy "lire les thématiques de ses articles livrés" on public.article_theme
  for select to authenticated
  using (exists (
    select 1 from public.profile_article pa
    where pa.article_id = article_theme.article_id
      and pa.profile_id = (select private.current_profile_id())
  ));
create policy "lire les métiers de ses articles livrés" on public.article_job_role
  for select to authenticated
  using (exists (
    select 1 from public.profile_article pa
    where pa.article_id = article_job_role.article_id
      and pa.profile_id = (select private.current_profile_id())
  ));

-- ---- D8 : ses propres lignes de profil, en lecture seule (jamais d'écriture : role n'est pas à lui) ----
create policy "lire son profil" on public.profile
  for select to authenticated
  using (auth_user_id = (select auth.uid()));
create policy "lire ses thématiques" on public.profile_theme
  for select to authenticated
  using (profile_id = (select private.current_profile_id()));
create policy "lire ses métiers" on public.profile_job_role
  for select to authenticated
  using (profile_id = (select private.current_profile_id()));
create policy "lire sa fournée" on public.profile_article
  for select to authenticated
  using (profile_id = (select private.current_profile_id()));

-- ---- D9, D10 : tables du front, l'abonné ne touche que ses lignes ----
do $$
declare t text;
begin
  foreach t in array array['mises_de_cote', 'ignores', 'publications', 'jeu_progression',
                           'jeu_cartes', 'jeu_decouvertes', 'jeu_lectures', 'jeu_titres'] loop
    execute format('create policy "lire ses lignes" on public.%I for select to authenticated using (user_id = (select auth.uid()))', t);
    execute format('create policy "ajouter ses lignes" on public.%I for insert to authenticated with check (user_id = (select auth.uid()))', t);
    execute format('create policy "modifier ses lignes" on public.%I for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t);
    execute format('create policy "supprimer ses lignes" on public.%I for delete to authenticated using (user_id = (select auth.uid()))', t);
  end loop;
end
$$;

-- publication_chiffres n'a pas de user_id : on vérifie que la publication visée est à l'abonné.
-- Ni modification ni suppression : chaque validation ajoute une ligne (historique, D9).
create policy "lire les chiffres de ses publications" on public.publication_chiffres
  for select to authenticated
  using (exists (
    select 1 from public.publications p
    where p.id = publication_chiffres.publication_id
      and p.user_id = (select auth.uid())
  ));
create policy "ajouter les chiffres de ses publications" on public.publication_chiffres
  for insert to authenticated
  with check (exists (
    select 1 from public.publications p
    where p.id = publication_chiffres.publication_id
      and p.user_id = (select auth.uid())
  ));

-- ---- retours : les 2 politiques du guide (section 7), texte exact ----
create policy "insérer ses propres retours"
on public.retours for insert
to authenticated
with check ((select auth.uid()) = user_id);

create policy "lire ses propres retours"
on public.retours for select
to authenticated
using ((select auth.uid()) = user_id);
