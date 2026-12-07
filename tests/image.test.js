'use strict';
const test = require('node:test');
const assert = require('node:assert');
const Fournil = require('../fournil.js');
const L = require('../api/_linkedin.js');
const publier = require('../api/linkedin/publier.js');

test('image : types et poids acceptés', () => {
  assert.strictEqual(Fournil.validerImage({ type: 'image/png', size: 1000 }), null);
  assert.strictEqual(Fournil.validerImage({ type: 'image/gif', size: 1000 }), 'type');
  assert.strictEqual(Fournil.validerImage({ type: 'image/jpeg', size: 16 * 1024 * 1024 }), 'poids');
});

test('image : réduction sans agrandir', () => {
  assert.deepStrictEqual(Fournil.dimensionsImage(4000, 3000), { largeur: 2048, hauteur: 1536 });
  assert.deepStrictEqual(Fournil.dimensionsImage(800, 600), { largeur: 800, hauteur: 600 });
});

// Appelle la fonction serveur avec un fetch simulé : rien ne part vers LinkedIn.
async function appeler(corps, uploadUrl) {
  const env = { ...process.env }, vraiFetch = global.fetch, appels = [];
  process.env.LINKEDIN_CLIENT_ID = 'id';
  process.env.LINKEDIN_CLIENT_SECRET = 'secret';
  global.fetch = async (url, o) => {
    appels.push({ url, o });
    if (url.includes('initializeUpload')) return new Response(JSON.stringify({ value: { image: 'urn:li:image:1', uploadUrl: uploadUrl || 'https://www.linkedin.com/dms-uploads/x' } }));
    return new Response(null, { status: 201, headers: { 'x-restli-id': 'urn:li:share:9' } });
  };
  const cfg = L.config({ headers: { host: 'localhost' } });
  const jeton = L.chiffrer(cfg, { t: 'jeton', sub: 'abc', scopes: ['w_member_social'], exp: Date.now() + 60000 });
  const res = { statusCode: 0, setHeader() {}, end(c) { this.corps = JSON.parse(c); } };
  try {
    await publier({ method: 'POST', headers: { host: 'localhost', cookie: L.COOKIE + '=' + jeton }, body: corps }, res);
  } finally { global.fetch = vraiFetch; process.env = env; }
  return { res, appels };
}

const JPEG = 'data:image/jpeg;base64,' + Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2]).toString('base64');

test('publier avec image : initialisation, envoi puis post avec content.media', async () => {
  const { res, appels } = await appeler({ texte: 'Salut', image: { donnees: JPEG, alt: ' Un pain ' } });
  assert.strictEqual(res.statusCode, 201);
  assert.strictEqual(appels.length, 3);
  assert.strictEqual(appels[1].o.method, 'PUT');
  assert.deepStrictEqual(JSON.parse(appels[2].o.body).content, { media: { id: 'urn:li:image:1', altText: 'Un pain' } });
});

test('publier sans image : un seul appel, sans content', async () => {
  const { res, appels } = await appeler({ texte: 'Salut' });
  assert.strictEqual(res.statusCode, 201);
  assert.strictEqual(appels.length, 1);
  assert.ok(!('content' in JSON.parse(appels[0].o.body)));
});

test('publier : image invalide refusée avant tout appel', async () => {
  const { res, appels } = await appeler({ texte: 'Salut', image: { donnees: 'data:image/jpeg;base64,AAAA' } });
  assert.strictEqual(res.statusCode, 400);
  assert.strictEqual(res.corps.erreur, 'image');
  assert.strictEqual(appels.length, 0);
});

test('publier : adresse d’envoi hors LinkedIn, rien n’est publié', async () => {
  const { res, appels } = await appeler({ texte: 'Salut', image: { donnees: JPEG } }, 'https://exemple.test/x');
  assert.strictEqual(res.statusCode, 502);
  assert.strictEqual(appels.length, 1);
});
