'use strict';
// Bulle de Miette sur l'accueil (miette-chat.js) : réponses tirées de la FAQ, sans IA ni serveur.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const C = require('../miette-chat.js');
const Dictee = require('../dictee.js');

const RACINE = path.join(__dirname, '..');
const lire = f => fs.readFileSync(path.join(RACINE, f), 'utf8');

function memoire() {
  const m = {};
  return { getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: k => { delete m[k]; } };
}

function faqAccueil() {
  const html = lire('index.html').replace(/\r\n/g, '\n');
  const objet = html.split('var T = ')[1].split('\nclass Component')[0].trim().replace(/;$/, '');
  return JSON.parse(JSON.stringify(vm.runInNewContext('(' + objet + ')')));
}

test('FAQ de la bulle : mêmes questions et mêmes réponses que la FAQ de l’accueil, en FR et en EN', () => {
  const T = faqAccueil();
  for (const lang of ['fr', 'en']) {
    assert.deepEqual(C.FAQ[lang].map(f => [f[0], f[1], f[2]]), T[lang].faq.map(f => [f[0], f[1], f[2]]), lang);
    for (const f of C.FAQ[lang]) assert.ok(typeof f[3] === 'string' && f[3].length > 5, lang + ' ' + f[0] + ' : mots-clés');
  }
});

test('onglet « Questions fréquentes » : les 7 questions de la FAQ', () => {
  assert.equal(C.FAQ.fr.length, 7);
  assert.equal(C.FAQ.en.length, 7);
  assert.equal(C.TEXTES.fr.suggestionsNom, 'Questions fréquentes');
});

test('repondre : une question de la FAQ reçoit sa réponse telle quelle', () => {
  for (const lang of ['fr', 'en']) {
    for (const f of C.FAQ[lang]) {
      const r = C.repondre(f[1], lang, Dictee.suggestionProche);
      assert.equal(r.texte, [].concat(f[2]).join(' '), lang + ' ' + f[0]);
      assert.equal(r.faq, f[0]);
    }
  }
});

test('repondre : une question écrite ou dictée reçoit la réponse de la question la plus proche', () => {
  const r = C.repondre('comment vous calculez le score', 'fr', Dictee.suggestionProche);
  assert.equal(r.faq, 'score');
  assert.match(r.texte, /^La question la plus proche : « Comment est calculé le score sur 15 \? »\nTrois critères/);
  const en = C.repondre('where do your sources come from', 'en', Dictee.suggestionProche);
  assert.equal(en.faq, 'sources');
  // Chaque question lue à voix haute (sans « ? ») est retrouvée.
  for (const lang of ['fr', 'en']) {
    for (const f of C.FAQ[lang]) assert.equal(C.repondre(f[1].replace(/\?/g, ''), lang, Dictee.suggestionProche).faq, f[0], lang + ' ' + f[0]);
  }
});

test('repondre : rien de proche, Miette le dit et liste les questions qu’elle connaît', () => {
  const r = C.repondre('quelle heure est-il à Tokyo', 'fr', Dictee.suggestionProche);
  assert.equal(r.faq, null);
  assert.match(r.texte, /^Je n’ai pas de réponse toute prête à ça\./);
  for (const f of C.FAQ.fr) assert.ok(r.texte.includes('– ' + f[1]), f[0]);
  assert.match(r.texte, /Tout est aussi dans la FAQ de l’accueil\.$/);
  // Sans dictee.js : pas de rapprochement, la liste quand même.
  assert.equal(C.repondre('le score', 'fr').faq, null);
});

test('ajouter et mémoire de l’onglet : messages invalides ignorés, 40 gardés, un autre compte repart de zéro', () => {
  let fil = C.ajouter([], { role: 'toi', texte: 'A' });
  fil = C.ajouter(fil, { role: 'pirate', texte: 'B' });
  fil = C.ajouter(fil, { role: 'miette', texte: '  ' });
  assert.deepEqual(fil, [{ role: 'toi', texte: 'A' }]);
  for (let i = 0; i < 50; i++) fil = C.ajouter(fil, { role: 'toi', texte: 'n' + i });
  assert.equal(fil.length, C.GARDES);
  const m = memoire();
  assert.ok(C.ecrireMemoire(m, 'lea@exemple.fr', fil));
  assert.equal(C.lireMemoire(m, 'lea@exemple.fr').length, C.GARDES);
  assert.deepEqual(C.lireMemoire(m, '*'), []);
  assert.equal(C.cleCompte({ email: ' Lea@Exemple.fr ' }), 'lea@exemple.fr');
  assert.equal(C.cleCompte(null), '*');
});

test('onglet FAQ : ouvert d’office, replié gardé dans l’onglet du navigateur', () => {
  const m = memoire();
  assert.equal(C.lireFaq(m), true);
  C.ecrireFaq(m, false);
  assert.equal(C.lireFaq(m), false);
  C.ecrireFaq(m, true);
  assert.equal(C.lireFaq(m), true);
});

test('reste : caractères restants, au singulier comme au pluriel', () => {
  assert.equal(C.reste('', 'fr'), '600 caractères restants');
  assert.equal(C.reste('x'.repeat(599), 'fr'), '1 caractère restant');
  assert.equal(C.reste('', 'en'), '600 characters left');
});

test('textes FR et EN : mêmes clés, sans mention d’IA ni de Gemini', () => {
  assert.deepEqual(Object.keys(C.TEXTES.fr).sort(), Object.keys(C.TEXTES.en).sort());
  assert.deepEqual(Object.keys(C.TEXTES.fr.microErreurs).sort(), Object.keys(C.TEXTES.en.microErreurs).sort());
  const tout = lire('miette-chat.js');
  assert.doesNotMatch(tout, /gemini|fetch\(|\/api\//i, 'pas de serveur ni de modèle');
});

test('la bulle n’est chargée que par l’accueil, après dictee.js', () => {
  for (const f of fs.readdirSync(RACINE).filter(x => x.endsWith('.html'))) {
    const h = lire(f);
    if (f === 'index.html') assert.ok(h.indexOf('/dictee.js') < h.indexOf('/miette-chat.js') && h.indexOf('/miette-chat.js') > 0, f);
    else assert.ok(!h.includes('/miette-chat.js'), f);
  }
});
