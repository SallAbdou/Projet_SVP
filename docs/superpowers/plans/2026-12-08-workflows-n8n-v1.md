# Workflows n8n sur le schéma v1 : plan de construction

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** livrer WF1, WF2 et WF4 en fichiers n8n importables qui écrivent dans les tables Supabase v1, avec la logique de leurs nœuds Code testée par `node --test`.

**Architecture:** chaque workflow est un export n8n (`n8n/*.json`). La logique de décision vit dans des nœuds Code en mode « Run Once for All Items », exécutés par les tests grâce à un petit harnais (`tests/n8n-outils.js`) qui simule `$input` et `$('Nœud')`. Les appels à Supabase sont des nœuds HTTP Request avec l'identifiant prédéfini `supabaseApi`.

**Tech Stack:** n8n (export JSON, `executionOrder: v1`), Node.js `node:test` en CommonJS (comme `tests/*.test.js`), API REST Supabase (PostgREST et Auth admin), Gemini par `@n8n/n8n-nodes-langchain`.

**Spec:** `docs/superpowers/specs/2026-12-08-workflows-n8n-v1-design.md` (à lire en entier avant de commencer). Sources des prompts et du code repris : les anciens exports, hors dépôt, dans `C:\Users\MAISON\AppData\Local\Temp\` : `S2cUkPf8E76OKt96-WF1_Collecte_articles_ttes_les_3h_v2.json` (WF1 actif), `4qA8IdFqCxUosSYe-WF2_Tri_des_articles_l_inscription.json`, `gB8rinW2cg05LvNC-WF4_S_lection_quotidienne.json`. Le guide `docs/branchement-back.md` (sections 2 bis à 4 bis, 7) donne chaque requête REST.

## Global Constraints

- Français partout (noms de nœuds, commentaires, messages). Jamais de tiret long.
- Aucun secret dans le dépôt. Identifiants n8n référencés par nom : `Supabase service_role` (type `supabaseApi`, sans `id`), `Gemini` (type `googlePalmApi`, `id` `9UfTn6wl0HXELJ7a` repris de l'export), `Tally webhook` (type `httpHeaderAuth`, sans `id`).
- Aucune référence à Airtable ni aux tables `test_*`.
- `settings` de chaque workflow : `{ "executionOrder": "v1", "binaryMode": "separate", "errorWorkflow": "EEPr2OtE9ZIlSU8f", "callerPolicy": "workflowsFromSameOwner" }`.
- Premier nœud après le déclencheur : Set « Configuration » avec `supabaseUrl` = `https://zrzclttzuejlefmcmuwe.supabase.co`, `maintenant` = `{{ $now.toISO() }}`, et pour WF2 `siteUrl` = `https://team42svp.vercel.app`. Toute adresse REST s'écrit `={{ $('Configuration').first().json.supabaseUrl }}/rest/v1/...`.
- Nœuds Code : mode `runOnceForAllItems`, n'utilisent que `$input.all()`, `$input.first()`, `$('Nœud').all()`, `$('Nœud').first()` (jamais `.item`, jamais `new Date()` sans argument : l'heure vient de `Configuration.maintenant`).
- Une requête HTTP qui renvoie un tableau produit un item par ligne ; un tableau vide n'en produit aucun. Toute lecture dont le résultat peut être vide porte `alwaysOutputData: true`, et les Code qui la lisent ignorent les items sans `id` (ou sans le champ attendu).
- Notes entières de 1 à 5 ; `feu` dans `vert|orange|rouge` ; `level` dans `accessible|intermédiaire|technique` ; ne jamais envoyer `id` dans un `POST`.
- Modèle `models/gemini-3.1-flash-lite` ; WF1 `temperature 0.2`, `maxOutputTokens 16384` ; WF2 et WF4 `temperature 0.3`, `maxOutputTokens 8192`.
- 5 articles par fournée. `delivered_at` = aujourd'hui 06:00 heure de Paris avec son décalage (`+01:00` ou `+02:00`).
- Tests : `node --test tests/n8n-workflows.test.js`, puis toute la suite `node --test tests/` (540 tests passent aujourd'hui, ils doivent toujours passer).
- Commits : Delio valide chaque commit ; aucun push sans son accord explicite.

## Review Focus

1. Gemini renvoie un numéro `n` inventé, en double, ou moins d'éléments que d'articles : l'article d'origine ne doit jamais être mélangé avec l'analyse d'un autre (Tâche 1, `preparer-article-n-invente`).
2. Une lecture Supabase vide (aucun abonné, aucun candidat, aucun retour) : le workflow s'arrête proprement sans écrire de ligne vide (Tâches 2 et 3, tests `dossiers-sans-candidat` et `preselection-vide`).
3. Fournée du jour un jour de changement d'heure : `delivered_at` doit tomber à 6 h heure de Paris le 29 mars et le 25 octobre 2026 (Tâche 2, `fournee-heure-paris`).
4. Réponse Tally sans e-mail, ou avec un e-mail en majuscules : arrêt en erreur dans le premier cas, minuscules dans le second (Tâche 2, `tally-sans-email`, `tally-email-minuscules`).
5. Gemini renvoie une pertinence hors bornes (`0`, `7`, `"4"`, `3.6`, absente) : la ligne livrée porte toujours un entier de 1 à 5 (Tâche 2, `fournee-pertinence-bornee`).

---

### Tâche 1 : harnais de test et WF1 (collecte)

**Files:**
- Create: `tests/n8n-outils.js`
- Create: `tests/n8n-workflows.test.js`
- Create: `n8n/WF1_collecte.json`

**Interfaces:**
- Produces (dans `tests/n8n-outils.js`, `module.exports`) :
  - `chargerWorkflow(nomFichier: string) -> object` : lit `n8n/<nomFichier>`, `JSON.parse`.
  - `noeud(wf: object, nom: string) -> object` : le nœud de ce nom, sinon `throw`.
  - `executerCode(wf: object, nomNoeud: string, { input: object[], noeuds?: Record<string, object[]> }) -> object[]` : exécute `parameters.jsCode` avec `new Function('$input', '$', code)` ; `$input.all()` et `$input.first()` rendent `{ json }` ; `$(nom).all()` et `.first()` idem depuis `noeuds[nom]` (`throw` si absent) ; renvoie la liste des `json` produits.
  - `problemesStructure(wf: object) -> string[]` : liste vide si tout va bien (règles de l'étape 1).
- Produces (WF1, noms de nœuds Code) : `Filtrer les nouveaux`, `Préparer l'article`, `Préparer les liens`.

- [ ] **Step 0 : créer la branche**

Run: `git switch main && git pull && git switch -c feat/lot46-workflows-n8n`
Expected: `Switched to a new branch 'feat/lot46-workflows-n8n'` (le design et ce plan, non suivis, suivent la branche).

- [ ] **Step 1 : écrire les tests qui échouent**

Dans `tests/n8n-workflows.test.js`, un bloc `describe('WF1')` :

- `structure` : `assert.deepEqual(problemesStructure(wf1), [])`. `problemesStructure` signale : une connexion vers un nœud inexistant ; un nœud non déclencheur qu'aucune connexion n'atteint (hors sous-nœuds IA reliés par `ai_languageModel` ou `ai_outputParser`) ; le texte du fichier qui contient `airtable`, `appFK1`, `test_`, `eyJ` ou `sb_secret_` (insensible à la casse pour `airtable`) ; un nœud `n8n-nodes-base.httpRequest` dont l'adresse contient `/rest/v1/` ou `/auth/v1/` et dont `parameters.nodeCredentialType` n'est pas `supabaseApi` ; un nœud Code dont `mode` n'est pas `runOnceForAllItems` ; `settings` qui ne contient pas toutes les clés et valeurs des contraintes globales (une clé en plus, comme `timezone`, est permise).
- `filtrer-nouveaux` : avec `Configuration` `{ maintenant: '2026-12-08T09:00:00.000Z' }`, `Articles connus` `[{ url: 'https://a/1', subject: 'S' }]`, entrée `[{link:'https://a/1', isoDate:'2026-12-08T08:00:00Z'}, {link:'https://a/2', isoDate:'2026-12-08T08:00:00Z'}, {link:'https://a/2', isoDate:'2026-12-08T08:00:00Z'}, {link:'https://a/3', isoDate:'2026-12-06T08:00:00Z'}, {link:'', isoDate:'2026-12-08T08:00:00Z'}]` : la sortie ne contient que `https://a/2`, une fois (connu, doublon, plus de 48 h, lien vide écartés).
- `preparer-article` : `Référentiels` `[{ themes: [{id:1,name:'LLMs'},{id:4,name:'Automatisation et agents'}], job_roles: [{id:10,name:'Consultant'},{id:11,name:'Entrepreneur'},{id:12,name:'Étudiant'},{id:13,name:'Formateur'},{id:14,name:'Influenceur'}] }]`, `Paquet prêt` `[{ articles: [A1, A2] }]` (A1 : `link 'https://x/1'`, `title 'T1'`, `isoDate '2026-12-08T07:00:00Z'`, `source_id 3`, `tier 1`, `extrait 'E1'` ; A2 idem en `/2`), entrée `[{ output: { analyses: [ analyse n=1 axe 'Axe 1' thematiques ['Automatisation et agents','Inconnue','LLMs'] metiers ['Tous'] feu 'vert' durabilite 4 propension 3 niveau 'technique' sujet 'Sujet' langue 'en' resume 'R' raison_feu 'RF', analyse n=2 axe 'Hors axes' ] } }]`. Attendu : une sortie ; `article` vaut exactement `{ source_id: 3, title: 'T1', url: 'https://x/1', published_at: '2026-12-08T07:00:00Z', summary: 'R', axis: 'Automatisation et agents', feu: 'vert', feu_reason: 'RF', durability: 4, propension: 3, level: 'technique', subject: 'Sujet', language: 'en', raw_payload: { axe_editorial: 'Axe 1', tier: 1, extrait: 'E1' } }` ; `theme_ids` `[4, 1]` ; `job_role_ids` `[10, 11, 12, 13, 14]`.
- `preparer-article-n-invente` : mêmes données, analyses `[n=1, n=1 (doublon), n=7]` : une seule sortie, celle de `https://x/1` avec les valeurs de la première analyse `n=1`.
- `preparer-article-paquets` : deux items d'entrée et deux items `Paquet prêt` : l'analyse `n=1` du 2e item est rattachée au 1er article du 2e paquet.
- `preparer-liens` : `Préparer l'article` `[{ article:{…}, theme_ids:[4,1], job_role_ids:[10] }]`, entrée `[{ id: 845 }]` : sortie `[{ article_theme: [{article_id:845, theme_id:4, origin:'ai'}, {article_id:845, theme_id:1, origin:'ai'}], article_job_role: [{article_id:845, job_role_id:10}] }]` (tout regroupé en un seul item, même avec plusieurs articles).

- [ ] **Step 2 : lancer, constater l'échec**

Run: `node --test tests/n8n-workflows.test.js`
Expected: FAIL, `ENOENT` sur `n8n/WF1_collecte.json`.

- [ ] **Step 3 : écrire `tests/n8n-outils.js` puis `n8n/WF1_collecte.json`**

Ossature (spec 6.3), dans l'ordre des connexions :
`Toutes les 3 h` (scheduleTrigger, 3 h) → `Configuration` → `Thématiques` (GET `theme?select=id,name`) et `Métiers` (GET `job_role?select=id,name`) → `Référentiels` (Code : `{ themes, job_roles }` en un item) → `Articles connus` (GET `article?select=url,subject&published_at=gte.<maintenant moins 4 jours, encodé>&limit=1000`, `alwaysOutputData`) → `Sources` (GET `source?select=id,name,url,tier&is_active=eq.true&access_type=eq.rss`) → `Une source à la fois` (splitInBatches) → boucle : `Pause 1 s` → `Lire le flux` (rssFeedRead, `onError: continueRegularOutput`, `alwaysOutputData`) → `Garder l'essentiel` (Set : `title`, `link`, `isoDate`, `extrait` comme l'ancien, `source_id`, `source`, `tier` depuis `$('Pause 1 s').item`) → retour à la boucle ; en parallèle, `Pause 1 s` mène aussi à `Source lue` (PATCH `source?id=eq.<id>` corps `{ last_fetched_at: maintenant }`, sans sortie), pour que les articles seuls reviennent à la boucle ; sortie « done » → `Filtrer les nouveaux` → `Paquets de 20` → `Regrouper le paquet` / `Paquet prêt` (comme l'ancien) → `Analyser les articles` (+ `Gemini`, `Output Parser`) → `Préparer l'article` → `Écrire l'article` (POST `article`, en-tête `Prefer: return=representation`, corps `={{ JSON.stringify($json.article) }}`) → `Préparer les liens` → `Écrire les thématiques` (POST `article_theme?on_conflict=article_id,theme_id`, `Prefer: resolution=merge-duplicates`) → `Écrire les métiers` (POST `article_job_role?on_conflict=article_id,job_role_id`, idem).

Prompt `Analyser les articles` : texte de l'ancien WF1 actif, sauf la section « Monétisation » réduite à `durabilite` et `propension` (la puce `lien_offre` et ses deux lignes supprimées) et la ligne de « Format de réponse » devenue « durabilite et propension sont des nombres entiers de 1 à 5. ». Message : celui de l'ancien, avec les sujets tirés de `$('Articles connus').all()`. Schéma du parser : celui de l'ancien sans `lien_offre` (propriété et `required`).

Règles de `Préparer l'article` non fixées par les tests : `axis` = premier nom de `thematiques` présent dans `themes`, sinon `null` ; analyses dont `feu`, `durabilite` ou `propension` sont invalides : écartées.

- [ ] **Step 4 : lancer, constater le succès**

Run: `node --test tests/n8n-workflows.test.js`
Expected: PASS, 6 tests.

- [ ] **Step 5 : commit (après accord de Delio)**

```bash
git add tests/n8n-outils.js tests/n8n-workflows.test.js n8n/WF1_collecte.json
git commit -m "feat(n8n): WF1 collecte sur le schéma v1"
```

### Tâche 2 : WF2 (inscription et première fournée) et nœuds communs

**Files:**
- Create: `n8n/WF2_inscription.json`
- Modify: `tests/n8n-workflows.test.js`

**Interfaces:**
- Consumes : `chargerWorkflow`, `noeud`, `executerCode`, `problemesStructure` (Tâche 1).
- Produces (noms de nœuds Code et formes, réutilisés à l'identique par WF4) :
  - `Constituer les dossiers` : lit `$('Abonnés').all()` (lignes `profile` avec `profile_theme(rank,theme(name))` et `profile_job_role(rank,job_role(name))`), `$('Articles candidats').all()` (lignes `article` avec `id,title,summary,feu,language,published_at,level,subject,article_theme(theme(name)),article_job_role(job_role(name))`), `$('Déjà livrés').all()` (`profile_id,article_id`), `$('Retours').all()` (`user_id,texte,cree_le`). Sort un item par abonné ayant au moins un candidat : `{ abonne: { id, auth_user_id, first_name, language, ai_relation, thematiques: string[] (par rang), metiers: string[] (par rang), retours: string[] (5 max, plus récent d'abord) }, articles: Candidat[] }` où `Candidat = { id, titre, resume, feu, langue, date, niveau, sujet, thematiques: string[], metiers: string[] }`, déjà livrés exclus.
  - `Présélection` : entrée = items de `Constituer les dossiers`. Sortie, par item : `{ abonne, candidats: (Candidat & { n: number, score: number })[] }`, 10 au plus.
  - `Préparer la fournée` : entrée = sorties de `Choisir pour l'abonné` (`{ output: { selection: { n, rang, pour_toi, pertinence }[] } }`), appariées par index à `$('Présélection').all()` ; `$('Configuration').first().json.maintenant`. Sortie : un item par abonné `{ lignes: { profile_id, article_id, rank, for_you, relevance, status: 'delivered', delivered_at }[] }`.
  - `Lire les réponses` (WF2 seulement) : sortie `{ profile: { legacy_id, email, first_name, main_activity, ai_interest, ai_relation, language, newsletter_opt_in, consent_at }, metiers: string[], thematiques: string[] }`.
  - `Préparer thématiques et métiers` (WF2) : lit `$('Profil').first().json.id`, `$('Lire les réponses').first().json`, `$('Thématiques').all()`, et l'entrée (`job_role` renvoyés par l'upsert). Sortie `{ profile_theme: { profile_id, theme_id, rank, origin: 'declared' }[], profile_job_role: { profile_id, job_role_id, rank }[] }`.

- [ ] **Step 1 : écrire les tests qui échouent** (bloc `describe('WF2')`)

- `structure` : `problemesStructure(wf2)` vide ; le nœud `Tally` est un webhook `POST`, chemin `tally-inscription`, `authentication: 'headerAuth'`, identifiant `Tally webhook`.
- `tally-lecture` : corps Tally `{ body: { data: { submissionId: 'kbP1x5e', createdAt: '2026-12-08T10:00:00.000Z', fields: [ {label:'Ton prénom', value:'Léa'}, {label:'Ton email', value:'Lea@Exemple.FR'}, {label:'Comment gagnes-tu ta vie ?', value:['o1','o2'], options:[{id:'o1',text:'Consultant'},{id:'o2',text:'Formateur'}]}, {label:'Tes thématiques', value:['t2','t1'], options:[{id:'t1',text:'LLMs'},{id:'t2',text:'IA en entreprise'}]}, {label:"Ta relation avec l'IA", value:['r'], options:[{id:'r',text:'En couple'}]}, {label:'Langue', value:['l'], options:[{id:'l',text:'English all the way'}]}, {label:'Inscris-moi à la newsletter', value:true} ] } } }`. Attendu `profile` : `{ legacy_id:'kbP1x5e', email:'lea@exemple.fr', first_name:'Léa', main_activity:'Consultant, Formateur', ai_interest:'IA en entreprise, LLMs', ai_relation:'En couple', language:'English all the way', newsletter_opt_in:true, consent_at:'2026-12-08T10:00:00.000Z' }`, `metiers` `['Consultant','Formateur']`, `thematiques` `['IA en entreprise','LLMs']`.
- `tally-sans-email` : même corps sans le champ e-mail : `executerCode` lève une erreur dont le message contient `e-mail`.
- `tally-sans-newsletter` : sans la case newsletter : `newsletter_opt_in === false`.
- `themes-metiers-rangs` : thématiques `['IA en entreprise','Inconnue','LLMs']`, `Thématiques` `[{id:1,name:'LLMs'},{id:10,name:'IA en entreprise'}]`, upsert métiers `[{id:13,name:'Formateur'},{id:10,name:'Consultant'}]` pour métiers `['Consultant','Formateur']` : `profile_theme` rangs `1 → 10`, `2 → 1` (l'inconnue ne consomme pas de rang) ; `profile_job_role` `[{job_role_id:10, rank:1}, {job_role_id:13, rank:2}]` (ordre déclaré, pas celui de la réponse).
- `dossiers` : un abonné `{id:12, auth_user_id:'u1', first_name:'Léa', language:'', ai_relation:'Timide', profile_theme:[{rank:2,theme:{name:'LLMs'}},{rank:1,theme:{name:'Vidéo'}}], profile_job_role:[{rank:1,job_role:{name:'Consultant'}}]}`, trois articles (ids 1, 2, 3), `Déjà livrés` `[{profile_id:12, article_id:2}]`, six `Retours` de `u1` : sortie `abonne.thematiques` `['Vidéo','LLMs']`, `articles` ids `[1,3]`, `retours.length === 5`.
- `dossiers-sans-candidat` : tous les articles déjà livrés, et `Abonnés` réduit à `[{}]` dans un second cas : sortie `[]` dans les deux cas.
- `preselection` : abonné thématiques `['LLMs']`, langue `Françaises uniquement` ; 12 articles dont un en `en` : l'article `en` est absent, 10 candidats au plus, numérotés `n` 1 à 10, triés par score puis date décroissante, score = 3 × communs + 1 si vert + 1 si anglais préféré et article `en`.
- `preselection-vide` : `articles: []` : sortie `[]`.
- `fournee` : 6 candidats, sélection Gemini `[{n:3,rang:2,pour_toi:'Pour toi : b',pertinence:4},{n:1,rang:1,pour_toi:'Pour toi : a',pertinence:5},{n:3,rang:3,pour_toi:'x',pertinence:2},{n:9,rang:4,pour_toi:'y',pertinence:2}]`, `maintenant` `'2026-12-08T09:00:00.000Z'` : 5 lignes ; rangs `1..5` ; les deux premières sont les candidats 1 puis 3 avec `for_you` `'Pour toi : a'` et `'Pour toi : b'` ; les trois suivantes sont les meilleurs candidats restants, `for_you: ''` ; `delivered_at === '2026-12-08T06:00:00+01:00'`, `status === 'delivered'`.
- `fournee-pertinence-bornee` : pertinences `0`, `7`, `"4"`, `3.6`, absente : `relevance` vaut respectivement la valeur de secours, la valeur de secours, `4`, `4`, la valeur de secours ; secours = `Math.min(5, 1 + 2 * thématiques communes + (métier commun ? 1 : 0))`.
- `fournee-heure-paris` : `maintenant` `'2026-03-29T05:00:00.000Z'` donne `'2026-03-29T06:00:00+02:00'` ; `'2026-10-25T04:30:00.000Z'` donne `'2026-10-25T06:00:00+01:00'`.

- [ ] **Step 2 : lancer, constater l'échec**

Run: `node --test tests/n8n-workflows.test.js`
Expected: FAIL, `ENOENT` sur `n8n/WF2_inscription.json` ; les tests WF1 passent toujours.

- [ ] **Step 3 : écrire `n8n/WF2_inscription.json`**

Ossature (spec 6.4) :
`Tally` → `Configuration` → `Lire les réponses` → `Chercher le profil` (GET `profile?select=id,auth_user_id&email=eq.<email encodé>`, `alwaysOutputData`) → `Profil existe ?` (If sur `id` non vide) → `Créer le profil` (POST `profile`, `return=representation`) ou `Mettre à jour le profil` (PATCH `profile?id=eq.<id>`, `return=representation`, ajoute `updated_at`) → `Profil` (Set, un item `{ id, auth_user_id }` de la branche suivie) → `Thématiques` (GET `theme?select=id,name`) → `Métiers` (POST `job_role?on_conflict=name`, `Prefer: resolution=merge-duplicates,return=representation`, corps `metiers.map(name => ({ name }))`) → `Préparer thématiques et métiers` → `Effacer les thématiques déclarées` (DELETE `profile_theme?profile_id=eq.<id>&origin=eq.declared`) → `Écrire les thématiques` (POST `profile_theme?on_conflict=profile_id,theme_id`, merge-duplicates) → `Effacer les métiers` (DELETE `profile_job_role?profile_id=eq.<id>`) → `Écrire les métiers` (POST `profile_job_role`) → `Déjà un compte ?` (If `auth_user_id` non vide) ; non : `Inviter dans Supabase` (POST `/auth/v1/invite?redirect_to=<siteUrl>/creer-mot-de-passe`, corps du guide section 3 étape 3) → `Fixer app_metadata` (PUT `/auth/v1/admin/users/<id>`) → `Relier le profil` (PATCH `profile`, `auth_user_id`, `status: 'active'`, `updated_at`) ; les deux branches rejoignent `Abonnés` (GET `profile?select=id,auth_user_id,first_name,language,ai_relation,profile_theme(rank,theme(name)),profile_job_role(rank,job_role(name))&id=eq.<id>`) → `Articles candidats` (GET `article?select=id,title,summary,feu,language,published_at,level,subject,article_theme(theme(name)),article_job_role(job_role(name))&published_at=gte.<il y a 7 jours>&feu=not.is.null&durability=not.is.null&propension=not.is.null&order=published_at.desc&limit=200`, `alwaysOutputData`) → `Déjà livrés` (GET `profile_article?select=profile_id,article_id&profile_id=eq.<id>`, `alwaysOutputData`) → `Retours` (GET `retours?select=user_id,texte,cree_le&user_id=eq.<auth_user_id>&cree_le=gte.<il y a 30 jours>&order=cree_le.desc&limit=5`, `alwaysOutputData`) → `Constituer les dossiers` → `Présélection` → `Choisir pour l'abonné` (+ `Gemini`, `Output Parser`) → `Préparer la fournée` → `Livrer la fournée` (POST `profile_article?on_conflict=profile_id,article_id`, merge-duplicates, corps `={{ JSON.stringify($json.lignes) }}`).

Prompt `Choisir pour l'abonné` : celui de l'ancien WF4 (« Tu choisis les 5 articles du jour… »), plus la règle de la spec 6.6 sur `pertinence`, et, à la fin du message, le paragraphe sur les retours (guide section 7) si `abonne.retours` n'est pas vide. Schéma : celui de l'ancien WF4 avec `pertinence` (`integer`, 1 à 5) ajouté aux propriétés et à `required`. `Choisir pour l'abonné` : `batching.batchSize 1`, `delayBetweenBatches 1000`, `retryOnFail`, 3 essais, 5000 ms.

- [ ] **Step 4 : lancer, constater le succès**

Run: `node --test tests/n8n-workflows.test.js`
Expected: PASS, tous les tests WF1 et WF2.

- [ ] **Step 5 : commit (après accord de Delio)**

```bash
git add n8n/WF2_inscription.json tests/n8n-workflows.test.js
git commit -m "feat(n8n): WF2 inscription et première fournée sur le schéma v1"
```

### Tâche 3 : WF4 (sélection du matin)

**Files:**
- Create: `n8n/WF4_selection_du_matin.json`
- Modify: `tests/n8n-workflows.test.js`

**Interfaces:**
- Consumes : nœuds `Constituer les dossiers`, `Présélection`, `Préparer la fournée`, prompt et schéma de `Choisir pour l'abonné` (Tâche 2), copiés à l'identique.

- [ ] **Step 1 : écrire les tests qui échouent** (bloc `describe('WF4')`)

- `structure` : `problemesStructure(wf4)` vide ; déclencheur `scheduleTrigger` à `triggerAtHour: 6` ; `settings.timezone === 'Europe/Paris'`.
- `noeuds-communs-identiques` : pour `Constituer les dossiers`, `Présélection`, `Préparer la fournée`, `assert.equal(noeud(wf4, n).parameters.jsCode, noeud(wf2, n).parameters.jsCode)` ; pour `Choisir pour l'abonné` et `Output Parser`, `assert.deepEqual` des `parameters`.
- `dossiers-plusieurs-abonnes` : deux abonnés, les articles 1 et 2, l'article 1 déjà livré au premier seulement : le premier reçoit `[2]`, le second `[1, 2]` ; un abonné sans `auth_user_id` a `retours: []`.

- [ ] **Step 2 : lancer, constater l'échec**

Run: `node --test tests/n8n-workflows.test.js`
Expected: FAIL, `ENOENT` sur `n8n/WF4_selection_du_matin.json`.

- [ ] **Step 3 : écrire `n8n/WF4_selection_du_matin.json`**

`Chaque matin à 6 h` (scheduleTrigger `triggerAtHour: 6` ; le fuseau du workflow est réglé par `settings.timezone: "Europe/Paris"`, à ajouter aux `settings` de WF4 seulement) → `Configuration` → `Abonnés` (GET de WF2 avec `status=eq.active` au lieu de `id=eq.`, `alwaysOutputData`) → `Articles candidats` (GET de WF2, fenêtre `published_at` 24 h) → `Déjà livrés` (GET `profile_article?select=profile_id,article_id&delivered_at=gte.<il y a 7 jours>`, `alwaysOutputData`) → `Retours` (GET `retours?select=user_id,texte,cree_le&cree_le=gte.<il y a 30 jours>&order=cree_le.desc&limit=1000`, `alwaysOutputData`) → `Constituer les dossiers` → `Présélection` → `Choisir pour l'abonné` (+ `Gemini`, `Output Parser`) → `Préparer la fournée` → `Livrer la fournée` (un POST par item, donc par abonné). Ces quatre lectures s'exécutent une seule fois (`executeOnce: true` sur `Articles candidats`, `Déjà livrés`, `Retours`).

- [ ] **Step 4 : lancer, constater le succès**

Run: `node --test tests/n8n-workflows.test.js`
Expected: PASS, tous les tests WF1, WF2, WF4.

- [ ] **Step 5 : commit (après accord de Delio)**

```bash
git add n8n/WF4_selection_du_matin.json tests/n8n-workflows.test.js
git commit -m "feat(n8n): WF4 sélection du matin sur le schéma v1"
```

### Tâche 4 : README d'import et mise à jour du guide

**Files:**
- Create: `n8n/README.md`
- Modify: `docs/branchement-back.md` (sections 2 ter, 3, 4 bis « Pertinence », 7 quater, 10)
- Modify: `tests/n8n-workflows.test.js`

- [ ] **Step 1 : écrire le test qui échoue**

`readme` : `n8n/README.md` existe et contient les chaînes `Supabase service_role`, `Tally webhook`, `Gemini`, `WF1_collecte.json`, `WF2_inscription.json`, `WF4_selection_du_matin.json` et `désactiver` (les anciens workflows).

- [ ] **Step 2 : lancer, constater l'échec**

Run: `node --test tests/n8n-workflows.test.js`
Expected: FAIL sur `readme`.

- [ ] **Step 3 : écrire le README et mettre le guide à jour**

`n8n/README.md`, en sections numérotées : 1. créer les identifiants (`Supabase service_role` : hôte `https://zrzclttzuejlefmcmuwe.supabase.co` et clé `service_role` du tableau de bord ; `Tally webhook` : nom d'en-tête `X-Tally-Secret` et une valeur longue au hasard ; `Gemini` existe déjà) ; 2. importer les trois fichiers ; 3. dans Tally, webhook vers l'adresse de production de `tally-inscription` avec l'en-tête `X-Tally-Secret` ; 4. essai de bout en bout (lancer WF1 à la main, vérifier des lignes dans `article` ; envoyer une réponse Tally de test, vérifier `profile`, l'e-mail reçu et 5 lignes `profile_article` ; lancer WF4 à la main) ; 5. activer les nouveaux, désactiver les anciens WF1 à WF4 ; 6. prévenir Delio pour le point 9 (`test_*`).

Guide : Q3 marquée tranchée le 8/12 (cas A, `pertinence` dans la réponse de « Choisir pour l'abonné ») ; section 10 question 3 répondue (libellé Tally contenant « gagne ») ; 7 quater : n8n envoie le nom de la 1re thématique dans `axis`, l'axe éditorial va dans `raw_payload.axe_editorial` ; renvoi vers `n8n/README.md` en tête des sections 2 ter, 3 et 4 bis.

- [ ] **Step 4 : lancer toute la suite**

Run: `node --test tests/`
Expected: PASS, 540 tests existants plus les nouveaux, 0 échec.

- [ ] **Step 5 : commit (après accord de Delio)**

```bash
git add n8n/README.md docs/branchement-back.md tests/n8n-workflows.test.js docs/superpowers/specs/2026-12-08-workflows-n8n-v1-design.md docs/superpowers/plans/2026-12-08-workflows-n8n-v1.md
git commit -m "docs(n8n): import des workflows v1 et guide à jour"
```
