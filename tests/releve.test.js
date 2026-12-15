// Démo soutenance : le fournil présente tout le relevé du matin, onglets par thématique et filtres de cuisson.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const F = require('../fournil.js');
const A = require('../api.js');
const Q = require('../questionnaire.js');

const RACINE = path.join(__dirname, '..');
const lire = f => fs.readFileSync(path.join(RACINE, f), 'utf8');
const json = f => JSON.parse(lire(path.join('data', f)));
const fournee = json('fournee.json');
const reste = json('releve.json');
const tout = A.fusionnerReleve(fournee, reste).articles;
const LEA = ['Automatisation et agents', 'IA en entreprise', 'LLMs'];
const art = (ref, feu, th, d, rang) => ({ ref, rang: rang || 1, titre: 'T ' + ref, feu, thematiques: th, durabilite: d, propension: 3, lienOffre: 3 });

test('releve.json : le reste du relevé respecte le contrat, sans doublon avec la fournée', () => {
  assert.equal(reste.articles.length, 11);
  assert.equal(A.estReponseValide({ etat: 'pret', prenom: 'L', articles: reste.articles }), true);
  assert.deepEqual(reste.articles.map(a => a.rang), [8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18]);
  assert.equal(new Set(tout.map(a => a.ref)).size, 18);
  for (const a of reste.articles) {
    assert.ok(/^https:\/\//.test(a.url), a.ref);
    assert.ok(a.resume && a.raisonFeu && a.pourToi.startsWith('Pour toi :'), a.ref);
    for (const t of a.thematiques) assert.ok(Q.CHOIX.thematiques.includes(t), a.ref + ' : ' + t);
  }
});

test('relevé de démo : 18 news qui couvrent les 12 thématiques du Tally, chacune en tête d’au moins une news', () => {
  assert.equal(tout.length, 18);
  const premieres = new Set(tout.map(a => a.thematiques[0]));
  for (const t of Q.CHOIX.thematiques) assert.ok(premieres.has(t), t);
  const feux = tout.reduce((m, a) => (m[a.feu] = (m[a.feu] || 0) + 1, m), {});
  assert.deepEqual(feux, { vert: 5, orange: 8, rouge: 5 });
});

test('fusionnerReleve : fournée d’abord, reste sans doublon ni article invalide ; attente inchangée', () => {
  const f = { etat: 'pret', prenom: 'L', articles: [art('a', 'vert', [], 4)] };
  const r = A.fusionnerReleve(f, { articles: [art('a', 'rouge', [], 1), art('b', 'orange', [], 3), { ref: 'c' }] });
  assert.deepEqual(r.articles.map(a => a.ref), ['a', 'b']);
  assert.equal(r.articles[0].feu, 'vert');
  assert.deepEqual(A.fusionnerReleve({ etat: 'attente' }, reste), { etat: 'attente' });
  assert.deepEqual(A.fusionnerReleve(f, null).articles.length, 1);
});

test('releve : onglet Tout, thématiques du profil d’abord puis ordre du Tally, une news par groupe', () => {
  const r = F.releve(tout, { profil: LEA });
  assert.equal(r.onglet, 'tout');
  assert.equal(r.total, 18);
  assert.deepEqual(r.onglets.slice(0, 4).map(o => o.id), ['tout'].concat(LEA));
  assert.deepEqual(r.onglets.slice(4).map(o => o.id), Q.CHOIX.thematiques.filter(t => !LEA.includes(t)));
  assert.equal(r.onglets[0].n, 18);
  assert.equal(r.groupes.reduce((s, g) => s + g.articles.length, 0), 18, 'chaque news une seule fois sur Tout');
  assert.equal(r.groupes[0].theme, 'Automatisation et agents');
  assert.equal(r.groupes[0].articles[0].ref, 'recDemo01', 'n°1 du jour en tête pour la visite');
});

test('releve : tri par cuisson, score puis rang ; onglet d’une thématique = news qui la portent', () => {
  const l = [art('r', 'rouge', ['LLMs'], 5), art('o1', 'orange', ['Image', 'LLMs'], 2, 3), art('o2', 'orange', ['LLMs'], 4), art('v', 'vert', ['Vidéo', 'LLMs'], 1)];
  const r = F.releve(l, { onglet: 'LLMs' });
  assert.equal(r.onglet, 'LLMs');
  assert.deepEqual(r.groupes.map(g => g.theme), ['LLMs']);
  assert.deepEqual(r.groupes[0].articles.map(a => a.ref), ['v', 'o2', 'o1', 'r']);
  assert.deepEqual(r.feux.map(f => [f.id, f.n]), [['vert', 1], ['orange', 2], ['rouge', 1]]);
  assert.equal(F.releve(l, { onglet: 'Inconnu' }).onglet, 'tout', 'onglet absent : retour sur Tout');
});

test('releve : filtre de cuisson, compteurs des onglets à jour, onglet vide gardé', () => {
  const r = F.releve(tout, { profil: LEA, feux: ['vert'], onglet: 'Cybersécurité' });
  assert.equal(r.total, 0);
  assert.equal(r.onglets.find(o => o.id === 'Cybersécurité').n, 0);
  assert.equal(r.onglets.find(o => o.id === 'Image').n, 1, 'la news vidéo porte aussi Image');
  assert.equal(r.onglets[0].n, 5);
  assert.deepEqual(r.feux.find(f => f.id === 'vert'), { id: 'vert', n: 0, actif: true });
  assert.deepEqual(F.releve(tout, { feux: ['bleu'] }).total, 18, 'filtre inconnu ignoré');
});

test('releve : axe WF3 sans thématiques (N-ième thème du profil), sans thème rangé à la fin, doublons écartés', () => {
  const l = [{ ref: 'x', rang: 1, feu: 'vert', axe: 'Axe 2' }, { ref: 'y', rang: 2, feu: 'vert', axe: 'Axe 9' }, { ref: 'x', rang: 3, feu: 'rouge' }, null];
  const r = F.releve(l, { profil: LEA });
  assert.deepEqual(r.groupes.map(g => [g.theme, g.articles.map(a => a.ref)]), [['IA en entreprise', ['x']], ['', ['y']]]);
  assert.deepEqual(F.releve(null, {}).onglets, [{ id: 'tout', n: 0 }]);
});

test('libelleTheme : anglais pour les 12 thématiques, comme le questionnaire', () => {
  for (const t of Q.CHOIX.thematiques) assert.equal(F.libelleTheme(t, 'en'), Q.LIBELLES_EN[t], t);
  assert.equal(F.libelleTheme('Vidéo', 'fr'), 'Vidéo');
  assert.equal(F.libelleTheme('Autre chose', 'en'), 'Autre chose');
});

test('fournil.html : relevé en onglets accessibles et filtres à bascule, données du relevé', () => {
  const h = lire('fournil.html');
  assert.match(h, /Api\.chargerReleve\(\)/);
  assert.match(h, /<div role="tablist" aria-label="\{\{t\.ongletsLabel\}\}" class="fo-onglets" onKeydown="\{\{clavierOnglets\}\}">/);
  assert.match(h, /<button type="button" role="tab" id="fo-onglet-\{\{o\.cle\}\}"[^>]*aria-selected="\{\{o\.sel\}\}" aria-controls="fo-panneau" tabindex="\{\{o\.tab\}\}"/);
  assert.match(h, /<div role="tabpanel" id="fo-panneau" aria-labelledby="\{\{panneauLabel\}\}"/);
  assert.match(h, /<div role="group" aria-labelledby="fo-filtres-l" class="fo-filtres">/);
  assert.match(h, /class="fo-filtre"[^>]*aria-pressed="\{\{f\.presse\}\}"/);
  assert.match(h, /<p role="status" class="fo-releve-compte">/);
  assert.match(h, /ArrowRight: i \+ 1, ArrowLeft: i - 1, Home: 0, End: onglets\.length - 1/);
  assert.match(h, /\.fo-onglet\{position:relative;/, 'textes masqués contenus dans l’onglet (pas de débordement)');
  assert.match(h, /\.fo-onglet:focus-visible,\.fo-filtre:focus-visible\{outline:3px solid var\(--focus\)/);
  assert.match(h, /@media \(max-width:1180px\)\{/);
  assert.match(h, /sessionStorage/);
  for (const k of ['releveSur', 'ongletsLabel', 'filtresLabel', 'effacer', 'compte', 'compte1', 'releveVide', 'themesSr', 'score']) {
    assert.equal((h.match(new RegExp('\\b' + k + ": '", 'g')) || []).length, 2, k + ' en FR et EN');
  }
  assert.doesNotMatch(h, /choixJour/);
});
