-- Schéma v1, point 4 : ma_fournee() (spec D3, D8 ; contrat : estReponseValide dans api.js).
-- Fournée du jour de l'abonné connecté, au format de WF3 : { etat, prenom, articles }.
-- security invoker : la fonction ne lit que ce que les politiques du point 2 laissent lire à l'abonné
-- (son profil, sa fournée, les articles qui lui ont été livrés, leurs thématiques, les référentiels).
-- Appliquée le 7/12 (version 20261207132309).
--
-- Réponses :
--   compte connecté sans profil            -> {"etat": "invalide"}
--   aucun article noté livré aujourd'hui   -> {"etat": "attente", "prenom": ...}
--   sinon                                  -> {"etat": "pret", "prenom": ..., "articles": [...]}
-- « Aujourd'hui » : la journée en cours à l'heure de Paris. Un article sans feu ou sans l'une des trois
-- notes n'est pas servi (D3 : noté après la collecte). Rangs renumérotés 1, 2, 3… dans l'ordre de rank.

create or replace function public.ma_fournee()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with moi as (
    select p.id, coalesce(p.first_name, '') as prenom
    from public.profile p
    where p.id = (select private.current_profile_id())
  ),
  jour as (
    select (date_trunc('day', now() at time zone 'Europe/Paris') at time zone 'Europe/Paris') as debut,
           ((date_trunc('day', now() at time zone 'Europe/Paris') + interval '1 day') at time zone 'Europe/Paris') as fin
  ),
  livres as (
    select a.id, a.title, a.url, s.name as source_nom, a.feu, a.feu_reason, a.axis, a.summary,
           a.durability, a.propension, pa.for_you, pa.relevance,
           row_number() over (order by pa.rank nulls last, a.id) as rang
    from moi
    cross join jour
    join public.profile_article pa on pa.profile_id = moi.id
    join public.article a on a.id = pa.article_id
    join public.source s on s.id = a.source_id
    where pa.status <> 'queued'
      and pa.delivered_at >= jour.debut
      and pa.delivered_at < jour.fin
      and a.feu is not null
      and a.durability is not null
      and a.propension is not null
      and pa.relevance is not null
  ),
  articles as (
    select jsonb_agg(jsonb_build_object(
      'ref',         l.id::text,
      'rang',        l.rang,
      'titre',       l.title,
      'url',         l.url,
      'source',      l.source_nom,
      'feu',         l.feu,
      'raisonFeu',   coalesce(l.feu_reason, ''),
      'axe',         coalesce(l.axis, ''),
      'resume',      coalesce(l.summary, ''),
      'pourToi',     coalesce(l.for_you, ''),
      'durabilite',  l.durability,
      'propension',  l.propension,
      'lienOffre',   l.relevance,
      'thematiques', coalesce((
        select jsonb_agg(t.slug order by t.slug)
        from public.article_theme art
        join public.theme t on t.id = art.theme_id
        where art.article_id = l.id
      ), '[]'::jsonb)
    ) order by l.rang) as liste
    from livres l
  )
  select case
    when not exists (select 1 from moi) then jsonb_build_object('etat', 'invalide')
    when (select liste from articles) is null
      then jsonb_build_object('etat', 'attente', 'prenom', (select prenom from moi))
    else jsonb_build_object('etat', 'pret', 'prenom', (select prenom from moi), 'articles', (select liste from articles))
  end
$$;

comment on function public.ma_fournee() is
  'Fournée du jour de l''abonné connecté, au format de WF3 ({ etat, prenom, articles }). Appel : POST /rest/v1/rpc/ma_fournee.';

revoke execute on function public.ma_fournee() from public, anon;
grant execute on function public.ma_fournee() to authenticated;
