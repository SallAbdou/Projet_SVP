const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../store.js');
const R = S.reel;

const T0 = '2026-12-07T08:00:00.000Z';
const T1 = '2026-12-07T09:00:00.000Z';
const CFG = { supabaseUrl: 'https://abc.supabase.co/', supabaseCleAnon: 'cle-publique', delaiReseauMs: 1000 };
const art = (ref) => ({ ref, titre: 'Titre ' + ref, url: 'https://a.fr/' + ref, source: 'Source', feu: 'vert' });

function memoire() {
  const m = {};
  return { getItem: (k) => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: (k) => { delete m[k]; }, m };
}

/* ---- Mode démo : rien ne change ---- */

test('démo : clé pq-store, aucune requête, état identique', () => {
  const st = memoire();
  let e = S.mettreDeCote(S.etatInitial(), art('12'), T0);
  assert.equal(S.enregistrer(st, e), true);
  assert.deepEqual(Object.keys(st.m), ['pq-store']);
  assert.deepEqual(S.charger(st), e);
  assert.equal(S.CLE, 'pq-store');
});

/* ---- Correspondance ref / article_id ---- */

test('idArticle : seules les refs numériques désignent un article', () => {
  assert.equal(R.idArticle('42'), 42);
  for (const r of ['recA', '0', '-3', '4.2', '', '12a', null, '99999999999999999999']) assert.equal(R.idArticle(r), null, String(r));
});

/* ---- differences(avant, apres) ---- */

test('differences : mises de côté et retraits', () => {
  const a = S.mettreDeCote(S.etatInitial(), art('1'), T0);
  let b = S.mettreDeCote(S.retirer(a, '1'), art('2'), T1);
  b = S.mettreDeCote(b, art('recDemo'), T1);
  assert.deepEqual(R.differences(a, b), [
    { op: 'retirer', article_id: 1 },
    { op: 'mettreDeCote', article_id: 2, mis_le: T1 }
  ]);
  assert.deepEqual(R.differences(a, a), []);
});

test('differences : ignorés du jour, historique des autres jours gardé', () => {
  const a = S.ignorer(S.etatInitial(), '1', '2026-12-06');
  let b = S.ignorer(a, '2', '2026-12-07');
  assert.deepEqual(R.differences(a, b), [{ op: 'ignorer', jour: '2026-12-07', article_id: 2 }]);
  const c = S.desIgnorer(b, '2', '2026-12-07');
  assert.deepEqual(R.differences(b, c), [{ op: 'desIgnorer', jour: '2026-12-07', article_id: 2 }]);
});

test('differences : brouillon changé', () => {
  const a = S.enregistrerBrouillon(S.etatInitial(), '5', 'v1');
  assert.deepEqual(R.differences(a, S.enregistrerBrouillon(a, '5', 'v2')), [{ op: 'brouillon', article_id: 5, texte: 'v2' }]);
  assert.deepEqual(R.differences(a, a), []);
});

test('differences : post publié (urn, url, texte, visibilité) puis chiffres', () => {
  const a = S.etatInitial();
  const b = S.publier(a, { ref: '7', titre: 'T7' }, T0);
  const p = b.publies[0];
  p.linkedin = { urn: 'urn:li:share:123', url: 'https://www.linkedin.com/feed/update/urn:li:share:123/' };
  p.texte = 'Mon post'; p.visibilite = 'CONNECTIONS';
  assert.deepEqual(R.differences(a, b), [{
    op: 'publier', local: p.id, article_id: 7, publie_le: T0, texte: 'Mon post', visibilite: 'CONNECTIONS',
    linkedin_urn: 'urn:li:share:123', linkedin_url: 'https://www.linkedin.com/feed/update/urn:li:share:123/'
  }]);
  const ch = { impressions: 10, reactions: 2, republications: 0, commentaires: 1, contacts: 3 };
  const c = S.saisirChiffres(b, p.id, ch);
  c.publies[0].chiffresOrigine = 'apify';
  assert.deepEqual(R.differences(b, c), [Object.assign({ op: 'chiffres', publication: p.id, origine: 'apify' }, ch)]);
});

test('differences : publication en simulation, valeurs invalides écartées, origine par défaut saisie', () => {
  const b = S.publier(S.etatInitial(), { ref: '7', titre: 'T7' }, T0);
  b.publies[0].linkedin = { urn: 'pas-un-urn', url: 'https://ailleurs.fr' };
  b.publies[0].visibilite = 'TOUT';
  const op = R.differences(S.etatInitial(), b)[0];
  assert.deepEqual([op.linkedin_urn, op.linkedin_url, op.visibilite, op.texte], [null, null, null, '']);
  const c = S.saisirChiffres(b, b.publies[0].id, { impressions: 1, reactions: 1, republications: 1, commentaires: 1, contacts: 1 });
  const ops = R.differences(S.etatInitial(), c);
  assert.equal(ops[1].op, 'chiffres');
  assert.equal(ops[1].origine, 'saisie');
});

test('differences : un post venu de la base (id numérique) ne se republie pas', () => {
  const b = S.normaliserEtat({ version: 1, publies: [{ id: '31', ref: '7', titre: 'T', publieLe: T0, chiffres: null }] });
  assert.deepEqual(R.differences(S.etatInitial(), b), []);
});

/* ---- versEtat(lignes, jour) ---- */

test('versEtat : la base donne un état de même forme que la démo', () => {
  const lignes = {
    mises: [
      { article_id: 2, mis_le: T1, article: { title: 'B', url: 'https://b.fr', feu: 'rouge', source: { name: 'SB' } } },
      { article_id: 1, mis_le: T0, article: null }
    ],
    ignores: [{ article_id: 4, jour: '2026-12-07' }],
    publications: [
      { id: 9, article_id: 5, statut: 'brouillon', brouillon: 'texte 5', publie_le: null, linkedin_urn: null, linkedin_url: null, article: { title: 'C' }, publication_chiffres: [] },
      { id: 10, article_id: 6, statut: 'publie', brouillon: 'post 6', publie_le: T0, linkedin_urn: 'urn:li:share:1', linkedin_url: 'https://www.linkedin.com/x', article: { title: 'D' },
        publication_chiffres: [
          { saisi_le: T0, origine: 'saisie', impressions: 1, reactions: 1, republications: 1, commentaires: 1, contacts: 1 },
          { saisi_le: T1, origine: 'linkedin', impressions: 9, reactions: 8, republications: 7, commentaires: 6, contacts: 5 }
        ] },
      { id: 11, article_id: 8, statut: 'publie', brouillon: '', publie_le: T1, linkedin_urn: null, linkedin_url: null, article: { title: 'E' }, publication_chiffres: [] }
    ]
  };
  assert.deepEqual(R.versEtat(lignes, '2026-12-07'), {
    version: 1,
    sauves: [
      { ref: '1', titre: '', source: '', feu: '', url: '', savedAt: T0 },
      { ref: '2', titre: 'B', source: 'SB', feu: 'rouge', url: 'https://b.fr', savedAt: T1 }
    ],
    ignores: { date: '2026-12-07', refs: ['4'] },
    brouillons: { 5: 'texte 5' },
    publies: [
      { id: '10', ref: '6', titre: 'D', publieLe: T0, chiffres: { impressions: 9, reactions: 8, republications: 7, commentaires: 6, contacts: 5 }, linkedin: { urn: 'urn:li:share:1', url: 'https://www.linkedin.com/x' } },
      { id: '11', ref: '8', titre: 'E', publieLe: T1, chiffres: null }
    ]
  });
  assert.deepEqual(R.versEtat({}, '2026-12-07'), Object.assign(S.etatInitial(), { ignores: { date: '2026-12-07', refs: [] } }));
});

test('appliquerIds : un post local prend son identifiant en base', () => {
  const b = S.publier(S.etatInitial(), { ref: '7', titre: 'T7' }, T0);
  const local = b.publies[0].id;
  const c = R.appliquerIds(b, { [local]: '44' });
  assert.equal(c.publies[0].id, '44');
  assert.equal(b.publies[0].id, local);
});

/* ---- requêtes REST ---- */

test('requete : en-têtes de l abonné, jamais la clé service_role', () => {
  const r = R.requete(CFG, 'jwt-abonne', { op: 'retirer', article_id: 3 }, T0);
  assert.equal(r.url, 'https://abc.supabase.co/rest/v1/mises_de_cote?article_id=eq.3');
  assert.equal(r.options.method, 'DELETE');
  assert.equal(r.options.headers.apikey, 'cle-publique');
  assert.equal(r.options.headers.Authorization, 'Bearer jwt-abonne');
});

test('requete : chaque opération vise la bonne table', () => {
  const q = (op) => R.requete(CFG, 'j', op, T1);
  let r = q({ op: 'mettreDeCote', article_id: 3, mis_le: T0 });
  assert.equal(r.url, 'https://abc.supabase.co/rest/v1/mises_de_cote?on_conflict=user_id,article_id');
  assert.equal(r.options.method, 'POST');
  assert.match(r.options.headers.Prefer, /resolution=ignore-duplicates/);
  assert.deepEqual(JSON.parse(r.options.body), { article_id: 3, mis_le: T0 });

  r = q({ op: 'ignorer', jour: '2026-12-07', article_id: 3 });
  assert.equal(r.url, 'https://abc.supabase.co/rest/v1/ignores?on_conflict=user_id,jour,article_id');
  assert.deepEqual(JSON.parse(r.options.body), { jour: '2026-12-07', article_id: 3 });

  r = q({ op: 'desIgnorer', jour: '2026-12-07', article_id: 3 });
  assert.equal(r.url, 'https://abc.supabase.co/rest/v1/ignores?jour=eq.2026-12-07&article_id=eq.3');
  assert.equal(r.options.method, 'DELETE');

  r = q({ op: 'brouillon', article_id: 3, texte: 'abc' });
  assert.equal(r.url, 'https://abc.supabase.co/rest/v1/publications?article_id=eq.3&statut=eq.brouillon&select=id');
  assert.equal(r.options.method, 'PATCH');
  assert.deepEqual(JSON.parse(r.options.body), { brouillon: 'abc', maj_le: T1 });

  r = q({ op: 'nouveauBrouillon', article_id: 3, texte: 'abc' });
  assert.equal(r.url, 'https://abc.supabase.co/rest/v1/publications');
  assert.deepEqual(JSON.parse(r.options.body), { article_id: 3, brouillon: 'abc' });

  r = q({ op: 'publier', local: 'x', article_id: 3, publie_le: T0, texte: 't', visibilite: 'PUBLIC', linkedin_urn: null, linkedin_url: null });
  assert.equal(r.url, 'https://abc.supabase.co/rest/v1/publications?select=id');
  assert.match(r.options.headers.Prefer, /return=representation/);
  assert.deepEqual(JSON.parse(r.options.body), { article_id: 3, statut: 'publie', brouillon: 't', publie_le: T0, visibilite: 'PUBLIC', linkedin_urn: null, linkedin_url: null });

  r = q({ op: 'chiffres', publication: '44', origine: 'linkedin', impressions: 1, reactions: 2, republications: 3, commentaires: 4, contacts: 5 });
  assert.equal(r.url, 'https://abc.supabase.co/rest/v1/publication_chiffres');
  assert.deepEqual(JSON.parse(r.options.body), { publication_id: 44, origine: 'linkedin', impressions: 1, reactions: 2, republications: 3, commentaires: 4, contacts: 5 });
});

test('requetesLecture : 3 lectures, ignorés du jour seulement', () => {
  const l = R.requetesLecture(CFG, 'j', '2026-12-07');
  assert.deepEqual(Object.keys(l), ['mises', 'ignores', 'publications']);
  assert.match(l.mises.url, /\/rest\/v1\/mises_de_cote\?select=article_id,mis_le,article\(title,url,feu,source\(name\)\)/);
  assert.match(l.ignores.url, /\/rest\/v1\/ignores\?select=article_id,jour&jour=eq\.2026-12-07$/);
  assert.match(l.publications.url, /\/rest\/v1\/publications\?select=.*publication_chiffres\(.*\)&statut=in\.\(brouillon,publie\)/);
  for (const k of Object.keys(l)) assert.equal(l[k].options.method, 'GET');
});

/* ---- Adaptateur réel (fetch simulé) ---- */

function reponse(status, corps) {
  return { ok: status >= 200 && status < 300, status, json: () => Promise.resolve(corps) };
}
function faux(routes) {
  const appels = [];
  const fetch = (url, o) => {
    appels.push({ url, method: o.method, body: o.body ? JSON.parse(o.body) : undefined });
    for (const [m, motif, rep] of routes) if (m === o.method && motif.test(url)) return Promise.resolve(typeof rep === 'function' ? rep(url, o) : rep);
    return Promise.resolve(reponse(500, {}));
  };
  return { fetch, appels };
}
const deps = (f, jeton) => ({ fetch: f.fetch, jeton: () => Promise.resolve(jeton === undefined ? 'jwt' : jeton), maintenant: () => T1 });

test('lire : 3 requêtes, état converti', async () => {
  const f = faux([
    ['GET', /mises_de_cote/, reponse(200, [{ article_id: 1, mis_le: T0, article: null }])],
    ['GET', /ignores/, reponse(200, [])],
    ['GET', /publications/, reponse(200, [])]
  ]);
  const r = await R.avecSupabase(CFG, deps(f)).lire('2026-12-07');
  assert.equal(r.ok, true);
  assert.equal(r.etat.sauves[0].ref, '1');
  assert.equal(f.appels.length, 3);
});

test('lire : sans session ou 401, erreur session ; panne, erreur reseau', async () => {
  assert.deepEqual(await R.avecSupabase(CFG, deps(faux([]), null)).lire('2026-12-07'), { ok: false, erreur: 'session' });
  const f401 = faux([['GET', /./, reponse(401, {})]]);
  assert.deepEqual(await R.avecSupabase(CFG, deps(f401)).lire('2026-12-07'), { ok: false, erreur: 'session' });
  assert.deepEqual(await R.avecSupabase(CFG, deps(faux([]))).lire('2026-12-07'), { ok: false, erreur: 'reseau' });
});

test('pousser : publie puis envoie les chiffres sur l identifiant de la base', async () => {
  const f = faux([
    ['POST', /publications\?select=id/, reponse(201, [{ id: 44 }])],
    ['POST', /publication_chiffres/, reponse(201, null)]
  ]);
  let b = S.publier(S.etatInitial(), { ref: '7', titre: 'T7' }, T0);
  const local = b.publies[0].id;
  b = S.saisirChiffres(b, local, { impressions: 1, reactions: 1, republications: 1, commentaires: 1, contacts: 1 });
  const r = await R.avecSupabase(CFG, deps(f)).pousser(S.etatInitial(), b);
  assert.deepEqual(r, { ok: true, erreur: null, ids: { [local]: '44' } });
  assert.equal(f.appels[1].body.publication_id, 44);
});

test('pousser : brouillon absent en base, il est créé', async () => {
  const f = faux([
    ['PATCH', /publications/, reponse(200, [])],
    ['POST', /publications$/, reponse(201, null)]
  ]);
  const b = S.enregistrerBrouillon(S.etatInitial(), '3', 'abc');
  const r = await R.avecSupabase(CFG, deps(f)).pousser(S.etatInitial(), b);
  assert.equal(r.ok, true);
  assert.deepEqual(f.appels.map((a) => a.method), ['PATCH', 'POST']);
});

test('pousser : brouillon existant, une seule mise à jour', async () => {
  const f = faux([['PATCH', /publications/, reponse(200, [{ id: 9 }])]]);
  const b = S.enregistrerBrouillon(S.etatInitial(), '3', 'abc');
  await R.avecSupabase(CFG, deps(f)).pousser(S.etatInitial(), b);
  assert.equal(f.appels.length, 1);
});

test('pousser : 401 donne session, autre échec donne reseau, arrêt au premier échec', async () => {
  const a = S.etatInitial();
  const b = S.mettreDeCote(S.mettreDeCote(a, art('1'), T0), art('2'), T0);
  const f401 = faux([['POST', /./, reponse(401, {})]]);
  assert.deepEqual(await R.avecSupabase(CFG, deps(f401)).pousser(a, b), { ok: false, erreur: 'session', ids: {} });
  assert.equal(f401.appels.length, 1);
  const f500 = faux([]);
  assert.equal((await R.avecSupabase(CFG, deps(f500)).pousser(a, b)).erreur, 'reseau');
  assert.deepEqual(await R.avecSupabase(CFG, deps(faux([]), null)).pousser(a, b), { ok: false, erreur: 'session', ids: {} });
});

/* ---- Cache local du mode réel ---- */

test('cache réel : clé à part, lié au compte', () => {
  const st = memoire();
  const e = S.mettreDeCote(S.etatInitial(), art('1'), T0);
  R.ecrireCache(st, 'lea@x.fr', e);
  assert.equal(st.getItem('pq-store'), null);
  assert.deepEqual(R.lireCache(st, 'lea@x.fr'), e);
  assert.deepEqual(R.lireCache(st, 'autre@x.fr'), S.etatInitial());
  st.setItem(R.CLE, '{pas du json');
  assert.deepEqual(R.lireCache(st, 'lea@x.fr'), S.etatInitial());
});

/* ---- Synchroniseur ---- */

function fauxAdaptateur(opts) {
  const o = opts || {};
  const poussees = [];
  return {
    poussees,
    lire: () => Promise.resolve(o.lecture || { ok: true, etat: S.etatInitial() }),
    pousser: (avant, apres) => { poussees.push([avant, apres]); return Promise.resolve(o.poussee ? o.poussee(avant, apres) : { ok: true, erreur: null, ids: {} }); }
  };
}

test('synchroniseur : relire remplit le cache et prévient la page', async () => {
  const st = memoire(); const signaux = [];
  const base = S.mettreDeCote(S.etatInitial(), art('1'), T0);
  const sy = R.synchroniseur({ adaptateur: fauxAdaptateur({ lecture: { ok: true, etat: base } }), storage: st, compte: () => 'lea@x.fr', jour: () => '2026-12-07', delaiMs: 0, signaler: (s) => signaux.push(s) });
  await sy.relire();
  assert.deepEqual(sy.charger(), base);
  assert.deepEqual(signaux, [{ erreur: null }]);
});

test('synchroniseur : écritures regroupées, poussées depuis le dernier état connu de la base', async () => {
  const st = memoire();
  const ad = fauxAdaptateur();
  const sy = R.synchroniseur({ adaptateur: ad, storage: st, compte: () => 'lea@x.fr', jour: () => '2026-12-07', delaiMs: 0, signaler: () => {} });
  await sy.relire();
  const e1 = S.enregistrerBrouillon(S.etatInitial(), '3', 'a');
  const e2 = S.enregistrerBrouillon(e1, '3', 'ab');
  assert.equal(sy.enregistrer(e1), true);
  sy.enregistrer(e2);
  await sy.vider();
  assert.equal(ad.poussees.length, 1);
  assert.deepEqual(ad.poussees[0], [S.etatInitial(), e2]);
  sy.enregistrer(S.enregistrerBrouillon(e2, '3', 'abc'));
  await sy.vider();
  assert.deepEqual(ad.poussees[1][0], e2);
});

test('synchroniseur : identifiants de la base reportés dans le cache', async () => {
  const st = memoire(); const signaux = [];
  const b = S.publier(S.etatInitial(), { ref: '7', titre: 'T7' }, T0);
  const local = b.publies[0].id;
  const ad = fauxAdaptateur({ poussee: () => ({ ok: true, erreur: null, ids: { [local]: '44' } }) });
  const sy = R.synchroniseur({ adaptateur: ad, storage: st, compte: () => 'lea@x.fr', jour: () => '2026-12-07', delaiMs: 0, signaler: (s) => signaux.push(s) });
  await sy.relire();
  sy.enregistrer(b);
  await sy.vider();
  assert.equal(sy.charger().publies[0].id, '44');
  assert.deepEqual(signaux[signaux.length - 1], { erreur: null });
});

test('synchroniseur : échec d écriture, le cache est relu depuis la base et la page prévenue', async () => {
  const st = memoire(); const signaux = [];
  const ad = fauxAdaptateur({ poussee: () => ({ ok: false, erreur: 'reseau', ids: {} }) });
  const sy = R.synchroniseur({ adaptateur: ad, storage: st, compte: () => 'lea@x.fr', jour: () => '2026-12-07', delaiMs: 0, signaler: (s) => signaux.push(s) });
  await sy.relire();
  sy.enregistrer(S.mettreDeCote(S.etatInitial(), art('1'), T0));
  await sy.vider();
  assert.deepEqual(sy.charger(), S.etatInitial());
  assert.ok(signaux.some((s) => s.erreur === 'reseau'));
});

test('synchroniseur : une écriture faite pendant la relecture n est pas perdue', async () => {
  const st = memoire();
  let finir;
  const enBase = S.mettreDeCote(S.etatInitial(), art('9'), T0);
  const ad = fauxAdaptateur();
  let lectures = 0;
  ad.lire = () => { lectures++; return lectures === 1 ? new Promise((r) => { finir = () => r({ ok: true, etat: enBase }); }) : Promise.resolve({ ok: true, etat: S.mettreDeCote(enBase, art('1'), T1) }); };
  const sy = R.synchroniseur({ adaptateur: ad, storage: st, compte: () => 'lea@x.fr', jour: () => '2026-12-07', delaiMs: 0, signaler: () => {} });
  const lecture = sy.relire();
  await new Promise((r) => setImmediate(r));
  assert.equal(typeof finir, 'function');
  const e = S.mettreDeCote(S.etatInitial(), art('1'), T1);
  sy.enregistrer(e);
  finir();
  await lecture;
  await sy.vider();
  await sy.vider();
  assert.equal(ad.poussees.length, 1);
  assert.deepEqual(R.differences(ad.poussees[0][0], ad.poussees[0][1]), [{ op: 'mettreDeCote', article_id: 1, mis_le: T1 }]);
  assert.deepEqual(sy.charger().sauves.map((s) => s.ref), ['9', '1']);
});
