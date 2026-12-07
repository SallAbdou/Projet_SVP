// /api/linkedin/apify : limite stricte d'une lecture toutes les 10 minutes (Q6, point 7).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execSync } = require('node:child_process');

const ENV = { LINKEDIN_CLIENT_ID: 'id-essai', LINKEDIN_CLIENT_SECRET: 'secret-essai', APIFY_TOKEN: 'apify-essai' };
for (const k of Object.keys(ENV)) process.env[k] = ENV[k];
const L = require('../api/_linkedin.js');
const apify = require('../api/linkedin/apify.js');

const PROFIL = 'https://www.linkedin.com/in/lea-essai';
let nSub = 0;

function requete(opts) {
  const o = opts || {};
  const cfg = L.config({ headers: { host: 'localhost:4174' } });
  const sub = o.sub || 'sub-' + (++nSub);
  const cookie = 'pq_li=' + encodeURIComponent(L.chiffrer(cfg, { t: 'jeton-li', sub, exp: Date.now() + 3600000 }));
  const headers = { host: 'localhost:4174', cookie };
  if (o.jeton) headers.authorization = 'Bearer ' + o.jeton;
  return { method: 'POST', headers, body: { profil: PROFIL } };
}
function reponse() {
  return { statusCode: 0, entetes: {}, corps: null, setHeader(k, v) { this.entetes[k] = v; }, end(c) { this.corps = c ? JSON.parse(c) : null; } };
}
function rep(status, corps) { return { ok: status >= 200 && status < 300, status, json: () => Promise.resolve(corps) }; }

// fetch simulé : Supabase (rpc) et Apify.
function simuler(rpc) {
  const appels = [];
  global.fetch = (url, o) => {
    appels.push({ url, o });
    if (/\/rest\/v1\/rpc\/apify_reserver$/.test(url)) return Promise.resolve(typeof rpc === 'function' ? rpc(url, o) : rpc);
    if (/api\.apify\.com/.test(url)) return Promise.resolve(rep(200, [{ type: 'post', shareUrn: 'urn:li:share:1', engagement: { likes: 2 } }]));
    return Promise.reject(new Error('inattendu ' + url));
  };
  return appels;
}
function avecSupabase(actif) {
  if (actif) { process.env.SUPABASE_URL = 'https://abc.supabase.co'; process.env.SUPABASE_ANON_KEY = 'cle-publique'; }
  else { delete process.env.SUPABASE_URL; delete process.env.SUPABASE_ANON_KEY; }
}
async function appeler(req) { const r = reponse(); await apify(req, r); return r; }

test('sans Supabase sur le serveur : limite en mémoire, comme avant', async () => {
  avecSupabase(false);
  const appels = simuler(rep(500, null));
  assert.equal((await appeler(requete({ sub: 'memoire-1' }))).statusCode, 200);
  const r2 = await appeler(requete({ sub: 'memoire-1' }));
  assert.equal(r2.statusCode, 429);
  assert.equal(r2.corps.erreur, 'attente');
  assert.equal(appels.filter((a) => /rpc/.test(a.url)).length, 0);
});

test('avec Supabase : sans jeton de l abonné, 401 session et Apify jamais appelé', async () => {
  avecSupabase(true);
  const appels = simuler(rep(200, 0));
  const r = await appeler(requete());
  assert.equal(r.statusCode, 401);
  assert.deepEqual(r.corps, { erreur: 'session' });
  assert.equal(appels.length, 0);
});

test('avec Supabase : réservation acceptée, appel de la fonction avec le jeton de l abonné puis Apify', async () => {
  avecSupabase(true);
  const appels = simuler(rep(200, 0));
  const r = await appeler(requete({ jeton: 'jwt.abonne.signature' }));
  assert.equal(r.statusCode, 200);
  assert.equal(r.corps.posts.length, 1);
  const rpc = appels[0];
  assert.equal(rpc.url, 'https://abc.supabase.co/rest/v1/rpc/apify_reserver');
  assert.equal(rpc.o.method, 'POST');
  assert.equal(rpc.o.headers.apikey, 'cle-publique');
  assert.equal(rpc.o.headers.Authorization, 'Bearer jwt.abonne.signature');
  assert.match(appels[1].url, /api\.apify\.com/);
});

test('avec Supabase : lecture récente, 429 attente et Apify jamais appelé, même sur une autre instance', async () => {
  avecSupabase(true);
  const appels = simuler(rep(200, 420));
  const r = await appeler(requete({ jeton: 'jwt.abonne.signature' }));
  assert.equal(r.statusCode, 429);
  assert.deepEqual(r.corps, { erreur: 'attente', reessayerDans: 420 });
  assert.equal(appels.filter((a) => /apify\.com/.test(a.url)).length, 0);
});

test('avec Supabase : jeton refusé par Supabase, 401 session ; panne, 503 sans appel à Apify', async () => {
  avecSupabase(true);
  simuler(rep(401, { message: 'JWT expired' }));
  assert.equal((await appeler(requete({ jeton: 'jwt.perime.signature' }))).statusCode, 401);
  const appels = simuler(() => { throw new Error('panne'); });
  const r = await appeler(requete({ jeton: 'jwt.abonne.signature' }));
  assert.equal(r.statusCode, 503);
  assert.deepEqual(r.corps, { erreur: 'limite-indisponible' });
  assert.equal(appels.filter((a) => /apify\.com/.test(a.url)).length, 0);
});

test('avec Supabase : en-tête Authorization mal formé, 401 session', async () => {
  avecSupabase(true);
  simuler(rep(200, 0));
  assert.equal((await appeler(requete({ jeton: 'a b' }))).statusCode, 401);
});

test('clé service_role : jamais lue par la fonction ni présente dans le dépôt', () => {
  avecSupabase(false);
  const src = fs.readFileSync(path.join(__dirname, '..', 'api', 'linkedin', 'apify.js'), 'utf8');
  assert.doesNotMatch(src, /process\.env\.[A-Z_]*SERVICE|SERVICE_ROLE_KEY/);
  for (const [, nom] of src.matchAll(/process\.env\.([A-Z_]+)/g)) assert.ok(['APIFY_TOKEN', 'SUPABASE_URL', 'SUPABASE_ANON_KEY'].includes(nom), nom);
  const jwt = execSync('git grep -lE "eyJ[A-Za-z0-9_-]{20,}\\." -- . || true', { cwd: path.join(__dirname, '..'), encoding: 'utf8' }).trim();
  assert.equal(jwt, '', 'jeton JWT trouvé dans : ' + jwt);
});

test('fournil.html : jeton Supabase envoyé à Apify et écritures réelles seulement en mode réel', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'fournil.html'), 'utf8');
  assert.match(html, /function lireApify\(profil\) \{\r?\nif \(window\.PQ_MODE !== 'reel'\) return Api\.chiffresApify\(profil\);/);
  assert.match(html, /lireApify\(a\.profil\)\.then\(/);
  assert.doesNotMatch(html, /Api\.chiffresApify\(a\.profil\)/);
  assert.match(html, /if \(window\.PQ_MODE === 'reel'\) Object\.assign\(store\.publies\[store\.publies\.length - 1\], \{ texte:/);
  assert.match(html, /if \(window\.PQ_MODE === 'reel'\) store\.publies\.forEach\(function \(p\) \{ if \(p\.id === id\) p\.chiffresOrigine/);
  assert.match(html, /window\.addEventListener\('pq-store'/);
});
