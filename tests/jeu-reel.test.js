// Lot 44, point 8 : jeu.js en mode réel vers les tables de D10 (jeu_progression, jeu_cartes, jeu_decouvertes,
// jeu_lectures, jeu_titres), par l'API REST de Supabase avec le jeton de l'abonné. Le mode démo ne change pas.
const test = require('node:test');
const assert = require('node:assert/strict');
const Jeu = require('../jeu.js');

const CFG = { supabaseUrl: 'https://p.supabase.co/', supabaseCleAnon: 'anon', delaiReseauMs: 1000 };
const CLE = 'lea@x.fr';
const AUJ = new Date(2026, 11, 7, 10);
const HIER = '2026-12-06';
const JOUR = '2026-12-07';
const R = Jeu.reel;

function stockage(init) {
  const m = Object.assign({}, init || {});
  return { getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, _m: m };
}
const th = (...slugs) => slugs.map(s => ({ theme: { slug: s } }));

const LIGNES = {
  progression: [{ actif: true, points: 185, points_jour: HIER, levain_jours: 4, levain_dernier: HIER, titre_affiche: 'automatisation' }],
  cartes: [
    { article_id: 12, rarete: 'maillard', fraicheur: 'hot', vue_le: '2026-12-02', cuite_le: '2026-12-03', gain: 75,
      article: { title: 'Un agent IA', axis: 'Axe 2', source: { name: 'The Decoder' }, article_theme: th('automatisation', 'ia-entreprise') } },
    { article_id: 13, rarete: 'mie', fraicheur: null, vue_le: HIER, cuite_le: null, gain: 0, article: null }
  ],
  decouvertes: [{ jour: HIER, article_id: 13 }, { jour: JOUR, article_id: 12 }],
  lectures: [{ article_id: 13, jour: HIER, article: { article_theme: th('llms') } }],
  titres: [{ thematique: 'automatisation', palier: 3, depuis: '2026-12-03' }, { thematique: 'inconnue', palier: 2, depuis: HIER }]
};

/* ---- Lecture : lignes des 5 tables vers le compte de jeu.js ---- */

test('réel : compteDepuisLignes reconstruit le compte au format de la démo', () => {
  const c = R.compteDepuisLignes(LIGNES, JOUR);
  assert.equal(c.actif, true);
  assert.equal(c.points, 185);
  assert.equal(c.pointsJour, HIER);
  assert.deepEqual(c.levain, { jours: 4, dernier: HIER });
  assert.deepEqual(c.decouvertes, { date: JOUR, refs: ['12'] }, 'seules les découvertes du jour comptent');
  assert.deepEqual(c.cartes['12'], { titre: 'Un agent IA', source: 'The Decoder', axe: 'Axe 2', rarete: 'maillard', fraicheur: 'hot', vue: '2026-12-02', cuite: '2026-12-03', gain: 75, thematiques: ['Automatisation et agents', 'IA en entreprise'] });
  assert.deepEqual(c.cartes['13'], { titre: '', source: '', axe: '', rarete: 'mie', fraicheur: '', vue: HIER, cuite: '', gain: 0 }, 'article illisible : carte gardée sans texte');
  assert.deepEqual(c.lectures, { 13: { jour: HIER, thematiques: ['LLMs'] } });
  assert.deepEqual(c.titres, { automatisation: { palier: 3, depuis: '2026-12-03' } }, 'slug inconnu écarté');
  assert.equal(c.titreAffiche, 'automatisation');
});

test('réel : sans ligne de progression, compte neuf et jeu actif', () => {
  const c = R.compteDepuisLignes({ progression: [], cartes: [], decouvertes: [], lectures: [], titres: [] }, JOUR);
  assert.equal(c.actif, true);
  assert.equal(c.points, 0);
  assert.deepEqual(c.cartes, {});
  assert.equal(c.titreAffiche, '');
});

test('réel : requetesLecture lit les 5 tables avec le jeton de l’abonné', () => {
  const r = R.requetesLecture(CFG, 'jwt', JOUR);
  assert.deepEqual(Object.keys(r), ['progression', 'cartes', 'decouvertes', 'lectures', 'titres']);
  for (const k of Object.keys(r)) {
    assert.equal(r[k].options.method, 'GET');
    assert.equal(r[k].options.headers.apikey, 'anon');
    assert.equal(r[k].options.headers.Authorization, 'Bearer jwt');
    assert.match(r[k].url, /^https:\/\/p\.supabase\.co\/rest\/v1\/jeu_/);
  }
  assert.match(r.cartes.url, /article\(title,axis,source\(name\),article_theme\(theme\(slug\)\)\)/);
  assert.match(r.decouvertes.url, /jour=eq\.2026-12-07/);
  assert.match(r.lectures.url, /article\(article_theme\(theme\(slug\)\)\)/);
});

/* ---- Écriture : écart entre deux comptes vers des upserts PostgREST ---- */

const corps = req => JSON.parse(req.options.body);
const parTable = reqs => Object.fromEntries(reqs.map(q => [q.url.split('/rest/v1/')[1].split('?')[0], q]));

test('réel : rien de changé, aucune requête', () => {
  const c = R.compteDepuisLignes(LIGNES, JOUR);
  assert.deepEqual(R.requetesEcriture(CFG, 'jwt', c, JSON.parse(JSON.stringify(c)), 'X'), []);
});

test('réel : progression, cartes, découvertes, lectures et titres envoyés en upsert', () => {
  const avant = R.compteDepuisLignes(LIGNES, JOUR);
  const apres = JSON.parse(JSON.stringify(avant));
  apres.points = 260; apres.pointsJour = JOUR; apres.levain = { jours: 5, dernier: JOUR }; apres.titreAffiche = '';
  apres.cartes['14'] = { titre: 'T', source: 'S', axe: '', rarete: 'doree', fraicheur: '', vue: JOUR, cuite: '', gain: 0 };
  apres.cartes['13'].cuite = JOUR; apres.cartes['13'].gain = 15;
  apres.cartes['titre-llms-analyste'] = { titre: 'x', source: '', axe: '', rarete: 'mie', fraicheur: '', vue: JOUR, cuite: JOUR, gain: 40 };
  apres.decouvertes.refs.push('14');
  apres.lectures['12'] = { jour: JOUR, thematiques: [] };
  apres.titres.llms = { palier: 2, depuis: JOUR };
  const reqs = R.requetesEcriture(CFG, 'jwt', avant, apres, '2026-12-07T09:00:00.000Z');
  assert.deepEqual(reqs.map(q => q.url.split('/rest/v1/')[1].split('?')[0]), ['jeu_progression', 'jeu_cartes', 'jeu_decouvertes', 'jeu_lectures', 'jeu_titres'], 'ordre fixe');
  const t = parTable(reqs);
  for (const q of reqs) {
    assert.equal(q.options.method, 'POST');
    assert.equal(q.options.headers.Authorization, 'Bearer jwt');
    assert.equal(q.options.headers['Content-Type'], 'application/json');
  }
  assert.match(t.jeu_progression.url, /on_conflict=user_id$/);
  assert.match(t.jeu_progression.options.headers.Prefer, /resolution=merge-duplicates/);
  assert.deepEqual(corps(t.jeu_progression), { actif: true, points: 260, points_jour: JOUR, levain_jours: 5, levain_dernier: JOUR, titre_affiche: null, maj_le: '2026-12-07T09:00:00.000Z' });
  assert.match(t.jeu_cartes.url, /on_conflict=user_id,article_id$/);
  assert.deepEqual(corps(t.jeu_cartes), [
    { article_id: 13, rarete: 'mie', fraicheur: null, vue_le: HIER, cuite_le: JOUR, gain: 15 },
    { article_id: 14, rarete: 'doree', fraicheur: null, vue_le: JOUR, cuite_le: null, gain: 0 }
  ], 'ref non numérique jamais envoyée');
  assert.match(t.jeu_decouvertes.options.headers.Prefer, /resolution=ignore-duplicates/);
  assert.deepEqual(corps(t.jeu_decouvertes), [{ jour: JOUR, article_id: 14 }]);
  assert.match(t.jeu_lectures.options.headers.Prefer, /resolution=ignore-duplicates/);
  assert.deepEqual(corps(t.jeu_lectures), [{ article_id: 12, jour: JOUR }]);
  assert.match(t.jeu_titres.url, /on_conflict=user_id,thematique$/);
  assert.deepEqual(corps(t.jeu_titres), [{ thematique: 'llms', palier: 2, depuis: JOUR }]);
});

test('réel : premier compte (aucun envoi encore) : seul ce qui diffère d’un compte neuf part', () => {
  const apres = R.compteDepuisLignes({ progression: [], cartes: [], decouvertes: [], lectures: [], titres: [] }, JOUR);
  apres.actif = false;
  const reqs = R.requetesEcriture(CFG, 'jwt', null, apres, 'X');
  assert.equal(reqs.length, 1);
  assert.equal(corps(reqs[0]).actif, false);
});

/* ---- Magasin réel branché dans jeu.js (fetch simulé) ---- */

function faux(reponses) {
  const appels = [];
  const fetch = (url, o) => {
    appels.push({ url, o });
    const table = url.split('/rest/v1/')[1].split('?')[0];
    const r = typeof reponses === 'function' ? reponses(url, o) : null;
    if (r) return r;
    if (o.method === 'GET') return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(LIGNES[{ jeu_progression: 'progression', jeu_cartes: 'cartes', jeu_decouvertes: 'decouvertes', jeu_lectures: 'lectures', jeu_titres: 'titres' }[table]]) });
    return Promise.resolve({ ok: true, status: 201 });
  };
  return { fetch, appels };
}

function magasin(f, opts) {
  return Jeu.avecSupabase(CFG, Object.assign({ fetch: f.fetch, jeton: () => Promise.resolve('jwt'), cle: () => CLE, cache: stockage(), maintenant: () => AUJ }, opts || {}));
}

test('réel : avant charger(), le jeu n’écrit rien et ne touche pas au stockage de la page', async () => {
  const f = faux();
  const m = magasin(f);
  const page = stockage();
  Jeu.brancher(m);
  try {
    const r = Jeu.decouvrir(page, CLE, [{ ref: '20', titre: 'A' }], AUJ);
    assert.equal(r.ok, false);
    assert.equal(Jeu.lireCompte(page, CLE, AUJ).points, 0);
    await m.attendre();
    assert.equal(f.appels.length, 0);
    assert.deepEqual(page._m, {}, 'localStorage pq-jeu intact');
  } finally { Jeu.debrancher(); }
});

test('réel : charger() puis découvrir, cuire, lire, choisir un titre et couper le jeu', async () => {
  const f = faux();
  const cache = stockage();
  const m = magasin(f, { cache });
  const page = stockage();
  Jeu.brancher(m);
  try {
    assert.deepEqual(await m.charger(), { ok: true, erreur: null });
    assert.equal(f.appels.length, 5);
    assert.ok(f.appels.every(a => a.o.headers.Authorization === 'Bearer jwt'));
    const c = Jeu.lireCompte(page, CLE, AUJ);
    assert.equal(c.points, 185);
    assert.equal(Jeu.estCachee(c, '12', JOUR), false);
    assert.equal(Jeu.estCachee(c, '20', JOUR), true);
    assert.ok(JSON.parse(cache.getItem(R.CLE_CACHE)).compte.cartes['12'], 'cache rempli');
    f.appels.length = 0;

    const d = Jeu.decouvrir(page, CLE, [{ ref: '20', titre: 'A', feu: 'vert', durabilite: 5, propension: 5, lienOffre: 5, thematiques: ['LLMs'] }], AUJ);
    assert.equal(d.ok, true);
    assert.equal(d.gain, 10);
    await m.attendre();
    assert.deepEqual(f.appels.map(a => a.url.split('/rest/v1/')[1].split('?')[0]), ['jeu_progression', 'jeu_cartes', 'jeu_decouvertes']);
    assert.equal(JSON.parse(f.appels[0].o.body).points, 195);
    assert.deepEqual(JSON.parse(f.appels[1].o.body), [{ article_id: 20, rarete: 'maillard', fraicheur: 'hot', vue_le: JOUR, cuite_le: null, gain: 0 }]);
    f.appels.length = 0;

    const k = Jeu.cuire(page, CLE, { ref: '20', thematiques: ['LLMs'] }, 'hot', AUJ);
    assert.equal(k.gain, 75);
    await m.attendre();
    const t = parTable(f.appels.map(a => ({ url: a.url, options: a.o })));
    assert.equal(corps(t.jeu_progression).points, 270);
    assert.deepEqual(corps(t.jeu_cartes), [{ article_id: 20, rarete: 'maillard', fraicheur: 'hot', vue_le: JOUR, cuite_le: JOUR, gain: 75 }]);
    // LLMs : 75 (cuisson) + 5 (lecture d'hier) ; IA en entreprise : 75 (carte 12 cuite) : Analyste toutes les deux.
    assert.deepEqual(corps(t.jeu_titres), [{ thematique: 'llms', palier: 2, depuis: JOUR }, { thematique: 'ia-entreprise', palier: 2, depuis: JOUR }]);
    f.appels.length = 0;

    const l = Jeu.lire(page, CLE, { ref: '12' }, AUJ);
    assert.equal(l.ok, true);
    await m.attendre();
    assert.deepEqual(corps(parTable(f.appels.map(a => ({ url: a.url, options: a.o }))).jeu_lectures), [{ article_id: 12, jour: JOUR }]);
    f.appels.length = 0;

    assert.equal(Jeu.choisirTitre(page, CLE, 'llms', AUJ), true);
    assert.equal(Jeu.activer(page, CLE, false), true);
    await m.attendre();
    const p = f.appels.map(a => JSON.parse(a.o.body)).pop();
    assert.equal(p.titre_affiche, 'llms');
    assert.equal(p.actif, false);
    assert.deepEqual(page._m, {}, 'jamais de localStorage pq-jeu en mode réel');
    assert.deepEqual(m.etat(), { pret: true, erreur: null });
  } finally { Jeu.debrancher(); }
});

test('réel : panne puis reprise, l’écart non envoyé repart au prochain envoi', async () => {
  let panne = true;
  const f = faux((url, o) => (o.method === 'POST' && panne ? Promise.reject(new TypeError('Failed to fetch')) : null));
  const m = magasin(f);
  const page = stockage();
  Jeu.brancher(m);
  try {
    await m.charger();
    Jeu.decouvrir(page, CLE, [{ ref: '20', titre: 'A' }], AUJ);
    await m.attendre();
    assert.equal(m.etat().erreur, 'reseau');
    assert.equal(Jeu.lireCompte(page, CLE, AUJ).points, 195, 'le jeu continue en mémoire');
    panne = false;
    f.appels.length = 0;
    Jeu.activer(page, CLE, true);
    await m.attendre();
    assert.ok(f.appels.some(a => a.url.includes('jeu_decouvertes')), 'la découverte manquée repart');
    assert.equal(m.etat().erreur, null);
  } finally { Jeu.debrancher(); }
});

test('réel : 401 à la lecture ou sans jeton : session, rien n’est écrit', async () => {
  const f = faux(() => Promise.resolve({ ok: false, status: 401, json: () => Promise.resolve({}) }));
  const m = magasin(f);
  assert.deepEqual(await m.charger(), { ok: false, erreur: 'session' });
  const sans = magasin(faux(), { jeton: () => Promise.resolve(null) });
  assert.deepEqual(await sans.charger(), { ok: false, erreur: 'session' });
  Jeu.brancher(m);
  try { assert.equal(Jeu.decouvrir(stockage(), CLE, [{ ref: '20' }], AUJ).ok, false); } finally { Jeu.debrancher(); }
});

test('réel : le cache d’un autre compte n’est jamais lu', () => {
  const cache = stockage({ [R.CLE_CACHE]: JSON.stringify({ cle: 'autre@x.fr', compte: { points: 999 } }) });
  const m = magasin(faux(), { cache });
  Jeu.brancher(m);
  try { assert.equal(Jeu.lireCompte(stockage(), CLE, AUJ).points, 0); } finally { Jeu.debrancher(); }
  const mien = magasin(faux(), { cache: stockage({ [R.CLE_CACHE]: JSON.stringify({ cle: CLE, compte: { points: 42 } }) }) });
  Jeu.brancher(mien);
  try { assert.equal(Jeu.lireCompte(stockage(), CLE, AUJ).points, 42, 'cache du même compte affiché avant chargement'); } finally { Jeu.debrancher(); }
});

test('démo : débranché, jeu.js écrit comme avant dans localStorage pq-jeu', () => {
  Jeu.debrancher();
  const page = stockage();
  const r = Jeu.decouvrir(page, CLE, [{ ref: 'r1', titre: 'A' }], AUJ);
  assert.equal(r.ok, true);
  assert.equal(JSON.parse(page._m['pq-jeu']).comptes[CLE].points, 10);
  assert.equal(Jeu.lireCompte(stockage(), Jeu.COMPTE_DEMO, AUJ).points, 185, 'exemple de Léa inchangé');
});
