# Point 6 : front, fournée lue par `ma_fournee()`

**Branche :** `feat/lot44-front-fournee` (depuis `feat/lot44-schema-supabase`), worktree `wt-p6-fournee`.

**But :** en mode réel, `api.js` lit la fournée par la fonction Supabase `ma_fournee()` au lieu du webhook WF3. Même forme de réponse `{ etat, prenom, articles }`, même validation (`estReponseValide`), même repli. Mode démo inchangé.

## Plan court

1. Tests rouges dans `tests/api.test.js` : requête RPC (URL, méthode, corps, en-têtes `apikey` et `Authorization`), barre oblique finale de `supabaseUrl` tolérée, repli inchangé.
2. `api.js` : nouvelle fonction pure `requeteFournee(config, jeton)` sur le modèle de `retours.js` ; `chargerFourneeReelle` reçoit `config` au lieu de `url` ; `chargerFournee` passe `PQ_CONFIG`.
3. `config.js` : `webhookFournee` n'est plus exigé pour le mode réel. Le champ reste dans `PQ_CONFIG` (vide, marqué obsolète) pour ne casser aucune config existante ; il n'est plus lu.
4. Tests `config.test.js` adaptés, puis `node --test` complet.

## Contrat d'appel

```
POST {supabaseUrl}/rest/v1/rpc/ma_fournee
apikey: <supabaseCleAnon>
Authorization: Bearer <jeton de l'abonné>
Content-Type: application/json
corps : {}
```

## Comportements gardés tels quels

- Réponse HTTP non 2xx, panne, délai dépassé, réponse refusée par `estReponseValide`, jeton en panne : fournée d'exemple marquée `source: 'exemple'`.
- Plus de session (jeton `null`) : `{ etat: 'invalide' }` sans appel réseau, comme avant (c'est le comportement actuel, pas un repli sur l'exemple).
- Mode démo : aucun changement de code sur ce chemin.

## Hors périmètre

- `docs/branchement-back.md` décrit encore le webhook ; il est réécrit par le point 5 (autre branche), donc pas touché ici pour éviter un conflit.
- `store.js`, `fournil.html`, `api/linkedin/*`, `jeu.js` : points 7 et 8.

## Tâches

- [x] Tests RPC rouges
- [x] `api.js` vert
- [x] `config.js` : `webhookFournee` facultatif, tests adaptés
- [x] `node --test` complet au vert, commit
