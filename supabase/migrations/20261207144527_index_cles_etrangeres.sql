-- Lot 45 : index couvrant les 8 clés étrangères signalées par l'advisor de performance
-- (unindexed_foreign_keys). Sans eux, supprimer un article, une thématique ou un métier
-- oblige Postgres à parcourir toute la table enfant pour la cascade, et les jointures sont plus lentes.
-- Les clés primaires de ces tables commencent par user_id : elles ne couvrent pas la colonne visée.
-- Aucune donnée ni règle n'est modifiée.

create index ignores_article_id          on public.ignores (article_id);
create index jeu_decouvertes_article_id  on public.jeu_decouvertes (article_id);
create index jeu_lectures_article_id     on public.jeu_lectures (article_id);
create index jeu_progression_titre_affiche on public.jeu_progression (titre_affiche);
create index jeu_titres_thematique       on public.jeu_titres (thematique);
create index mises_de_cote_article_id    on public.mises_de_cote (article_id);
create index profile_job_role_job_role_id on public.profile_job_role (job_role_id);
create index profile_theme_theme_id      on public.profile_theme (theme_id);
