# Workflows n8n sur le schéma Supabase v1

Trois workflows à importer dans n8n. Ils remplacent les anciens WF1, WF2, WF3 et WF4, qui écrivaient dans Airtable.

| Fichier | Rôle | Déclencheur |
| --- | --- | --- |
| `WF1_collecte.json` | lit les flux RSS des sources actives, fait analyser les nouveaux articles par Gemini, écrit `article`, `article_theme`, `article_job_role` | toutes les 3 h |
| `WF2_inscription.json` | reçoit une réponse Tally, écrit le profil, ses thématiques et ses métiers, invite l'abonné dans Supabase Auth, livre sa première fournée | webhook `tally-inscription` |
| `WF4_selection_du_matin.json` | choisit les 5 articles du jour de chaque abonné actif et les livre dans `profile_article` | chaque jour à 6 h, heure de Paris |

WF3 n'a pas de successeur : le site lit la fournée directement avec la fonction Supabase `ma_fournee()`. Les requêtes et les tables sont décrites dans `docs/branchement-back.md`.

## 1. Créer les identifiants

Dans n8n, menu « Credentials » :

1. **`Supabase service_role`**, de type « Supabase API ».
   - Host : `https://zrzclttzuejlefmcmuwe.supabase.co`
   - Service Role Secret : la clé `service_role` (tableau de bord Supabase, « Project Settings », « API Keys »).
   - Cette clé contourne toutes les règles d'accès : elle ne sort jamais de n8n.
2. **`Tally webhook`**, de type « Header Auth ».
   - Name : `X-Tally-Secret`
   - Value : une longue chaîne au hasard (par exemple 40 caractères), à recopier dans Tally à l'étape 3.
3. **`Gemini`** existe déjà (celui des anciens workflows). S'il n'est pas reconnu à l'import, le sélectionner dans les nœuds `Gemini`.

## 2. Importer

Pour chaque fichier : « Workflows », « Add workflow », menu « … », « Import from File ». Ouvrir ensuite chaque nœud signalé en rouge et y choisir l'identifiant du même nom.

Chaque workflow commence par un nœud « Configuration ». C'est le seul endroit où figurent l'adresse du projet Supabase et celle du site.

## 3. Régler Tally

Dans le formulaire, « Integrations », « Webhooks » :
- adresse : l'URL de production du nœud `Tally` de WF2 (elle finit par `/webhook/tally-inscription`) ;
- en-tête HTTP : `X-Tally-Secret`, avec la valeur choisie à l'étape 1.

Sans cet en-tête, n8n refuse la réponse : personne d'autre que Tally ne peut créer d'inscription.

## 4. Essayer de bout en bout

1. **WF1** : l'ouvrir et cliquer « Execute workflow ». Vérifier dans Supabase que de nouvelles lignes apparaissent dans `article` (avec `feu`, `durability`, `propension`), `article_theme` et `article_job_role`.
2. **WF2** : désactiver l'ancien WF2 (même adresse de webhook), activer le nouveau, puis envoyer une réponse de test au Tally avec une adresse e-mail à vous. Vérifier : une ligne `profile` avec `auth_user_id` rempli et `status = active`, ses lignes `profile_theme` et `profile_job_role`, l'e-mail d'invitation reçu, et 5 lignes `profile_article` livrées aujourd'hui à 6 h.
3. **WF4** : l'exécuter à la main. Chaque abonné actif reçoit jusqu'à 5 nouveaux articles, jamais un article déjà livré.
4. Se connecter sur le site avec le compte de test : la fournée affiche les articles, la phrase « Pour toi » et la pertinence.

En cas d'échec, `WF - Alerte erreur` envoie un e-mail à l'équipe (il est branché sur les trois workflows).

## 5. Basculer

Quand l'essai est bon : activer WF1 et WF4, puis désactiver les anciens WF1, WF2, WF3 et WF4 (ils ne doivent plus écrire dans Airtable). Ne les supprimez pas tout de suite : gardez-les une semaine, au cas où.

## 6. Prévenir Delio

Dès que plus rien n'écrit dans Airtable ni dans les tables `test_*`, prévenir Delio : il pourra lancer leur suppression (point 9 du plan), après une nouvelle sauvegarde.

## À savoir

- **Doublons** : WF1 compare chaque lien aux articles des 4 derniers jours déjà en base, lus par pages de 1000 (Supabase n'en rend jamais plus par requête). Si l'appel à Gemini échoue pour un paquet, rien n'est écrit : ces articles reviennent au passage suivant.
- **Écriture d'un article en échec** : « Écrire l'article » ne réessaie pas, car n8n rejouerait toute la série et créerait des doublons. Les autres articles sont écrits normalement. Celui en échec revient au passage suivant ; s'il a quand même été enregistré (réponse 504), il reste sans thématique ni métier. Cet échec n'envoie pas d'alerte : il se voit dans l'exécution.
- **Articles écartés** : un article « Hors axes » ou mal noté par Gemini est écrit sans notes (`feu` vide, motif dans `raw_payload.rejete`). Il n'est donc plus renvoyé à Gemini, et il n'est jamais livré (WF2 et WF4 ne lisent que les articles notés).
- **Une fournée par jour** : WF2 et WF4 sautent un abonné déjà servi aujourd'hui. Une inscription faite la nuit n'est donc pas suivie d'une seconde fournée à 6 h, et un Tally refait le même jour ne relivre rien.
- **Gemini en échec pour un abonné** : sa fournée est quand même livrée, avec les 5 meilleurs candidats, sans phrase « Pour toi » et avec la pertinence de secours. Les autres abonnés ne sont pas touchés.
- **Thème affiché** (`axis`) : WF1 y met le nom de la première thématique de l'article. L'ancien « Axe 1 » ou « Axe 2 » est gardé dans `raw_payload.axe_editorial`.
- **Pertinence** : calculée par abonné, dans le même appel Gemini que « Pour toi ». Si Gemini propose moins de 5 articles, WF2 et WF4 complètent avec les meilleurs candidats restants et une pertinence calculée sur les thématiques et métiers communs.
- **Volume** : WF4 lit en une fois les livraisons et les retours de tous les abonnés (1000 lignes au plus par lecture). Au-delà d'environ 200 abonnés, il faudra paginer ces lectures.
- **Thématiques du Tally** : leurs libellés doivent être exactement les noms de la table `theme` (« IA en entreprise », « LLMs »…). Un libellé inconnu est ignoré, et visible dans l'exécution.
- **Code des nœuds** : les nœuds Code sont testés dans le dépôt (`node --test tests/n8n-workflows.test.js`). Si vous les modifiez dans n8n, réexportez le workflow dans ce dossier et relancez les tests. Les nœuds `Constituer les dossiers`, `Présélection`, `Préparer la fournée` et `Choisir pour l'abonné` doivent rester identiques dans WF2 et WF4.
