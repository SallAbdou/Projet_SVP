'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Dictee = require('../dictee.js');

const RACINE = path.join(__dirname, '..');
const lire = f => fs.readFileSync(path.join(RACINE, f), 'utf8');

test('langue de reconnaissance : fr-FR, en-GB pour une page en anglais', () => {
  assert.equal(Dictee.langueReconnaissance('fr'), 'fr-FR');
  assert.equal(Dictee.langueReconnaissance('en'), 'en-GB');
  assert.equal(Dictee.langueReconnaissance(undefined), 'fr-FR');
});

test('inserer : au curseur, sans rien effacer, espaces ajoutés au besoin', () => {
  assert.deepEqual(Dictee.inserer('Bonjour monde', 7, 7, 'tout le'), { texte: 'Bonjour tout le monde', curseur: 15 });
  assert.deepEqual(Dictee.inserer('Bonjour ', 8, 8, 'à tous'), { texte: 'Bonjour à tous', curseur: 14 });
  assert.deepEqual(Dictee.inserer('Fin.', 4, 4, 'nouvelle phrase'), { texte: 'Fin. Nouvelle phrase', curseur: 20 });
  // Avant une ponctuation : pas d'espace ajoutée.
  assert.deepEqual(Dictee.inserer('Vous testez ?', 11, 11, 'déjà'), { texte: 'Vous testez déjà ?', curseur: 16 });
});

test('inserer : majuscule en début de texte, de phrase ou de ligne', () => {
  assert.equal(Dictee.inserer('', 0, 0, 'premier jet').texte, 'Premier jet');
  assert.equal(Dictee.inserer('Titre\n', 6, 6, 'suite').texte, 'Titre\nSuite');
  assert.equal(Dictee.inserer('Vraiment ? ', 11, 11, 'oui').texte, 'Vraiment ? Oui');
  assert.equal(Dictee.inserer('un mot', 6, 6, 'encore').texte, 'un mot encore');
});

test('inserer : une sélection est remplacée, curseur hors bornes ramené dans le texte', () => {
  assert.deepEqual(Dictee.inserer('Un vieux texte', 3, 8, 'nouveau'), { texte: 'Un nouveau texte', curseur: 10 });
  assert.equal(Dictee.inserer('abc', 99, 99, 'd').texte, 'abc d');
  assert.equal(Dictee.inserer('abc', -4, undefined, 'x').texte, 'X');
  assert.equal(Dictee.inserer(null, 0, 0, 'salut').texte, 'Salut');
  // Rien de dit : texte inchangé.
  assert.deepEqual(Dictee.inserer('Garde-moi', 4, 4, '  '), { texte: 'Garde-moi', curseur: 4 });
});

const FAQ = [
  { id: 'sources', q: 'D’où viennent les news ?', mots: 'source origine article' },
  { id: 'score', q: 'Comment est calculé le score sur 15 ?', mots: 'note critère calcul' },
  { id: 'publication', q: 'Mon post est-il publié sans moi ?', mots: 'publier automatique' },
  { id: 'donnees', q: 'Que deviennent mes données ?', mots: 'confidentialité vie privée' }
];

test('suggestionProche : la question la plus proche de la phrase dite', () => {
  assert.equal(Dictee.suggestionProche('d’où viennent les news', FAQ), 'sources');
  assert.equal(Dictee.suggestionProche('Miette, comment tu calcules le score ?', FAQ), 'score');
  assert.equal(Dictee.suggestionProche('est-ce que mes posts sont publiés tout seuls', FAQ), 'publication');
  assert.equal(Dictee.suggestionProche('et la confidentialité de mes données', FAQ), 'donnees');
  assert.equal(Dictee.suggestionProche('QUELLES SONT TES SOURCES', FAQ), 'sources');
});

test('suggestionProche : rien de proche, phrase vide ou liste absente donnent null', () => {
  assert.equal(Dictee.suggestionProche('raconte-moi une blague sur le pain', FAQ), null);
  assert.equal(Dictee.suggestionProche('bonjour Miette', FAQ), null);
  assert.equal(Dictee.suggestionProche('', FAQ), null);
  assert.equal(Dictee.suggestionProche('le score', null), null);
  // Seuil réglable : un mot sur trois ne suffit pas par défaut.
  assert.equal(Dictee.suggestionProche('score météo vacances', FAQ), null);
  assert.equal(Dictee.suggestionProche('score météo vacances', FAQ, 0.3), 'score');
});

test('mots : accents, apostrophes, pluriels et mots vides', () => {
  assert.deepEqual(Dictee.mots('D’où viennent les données ?'), ['viennent', 'donne']);
  assert.deepEqual(Dictee.mots('What do the states mean?'), ['stat', 'mean']);
});

test('codeErreur : micro refusé, silence, réseau ; arrêt volontaire sans message', () => {
  assert.equal(Dictee.codeErreur('not-allowed'), 'refuse');
  assert.equal(Dictee.codeErreur('service-not-allowed'), 'refuse');
  assert.equal(Dictee.codeErreur('no-speech'), 'silence');
  assert.equal(Dictee.codeErreur('network'), 'reseau');
  assert.equal(Dictee.codeErreur('audio-capture'), 'micro');
  assert.equal(Dictee.codeErreur('aborted'), null);
  assert.equal(Dictee.codeErreur('bizarre'), 'autre');
});

test('disponible : faux sans SpeechRecognition (Firefox), vrai avec le préfixe webkit', () => {
  assert.equal(Dictee.disponible({}), false);
  assert.equal(Dictee.disponible({ webkitSpeechRecognition: function () {} }), true);
  assert.equal(Dictee.disponible({ SpeechRecognition: function () {} }), true);
});

// Fausse reconnaissance : on pilote ses événements à la main.
function faux() {
  const ecouteurs = [];
  const fen = {
    instances: [],
    document: { addEventListener: (t, f, c) => ecouteurs.push({ t, f, c }), removeEventListener: (t, f) => { const i = ecouteurs.findIndex(e => e.f === f); if (i >= 0) ecouteurs.splice(i, 1); } },
    ecouteurs
  };
  fen.webkitSpeechRecognition = function () { this.arrete = 0; fen.instances.push(this); };
  fen.webkitSpeechRecognition.prototype.start = function () { this.lance = true; };
  fen.webkitSpeechRecognition.prototype.stop = function () { this.arrete++; this.onend(); };
  return fen;
}
const resultat = t => ({ resultIndex: 0, results: [Object.assign([{ transcript: t }], { isFinal: true })] });

test('ecouter : une phrase, langue de la page, fin de phrase puis arrêt', () => {
  const fen = faux(), dits = [], fins = [];
  const d = Dictee.ecouter({ langue: 'en', surTexte: t => dits.push(t), surFin: r => fins.push(r) }, fen);
  const r = fen.instances[0];
  assert.ok(d && r.lance);
  assert.equal(r.lang, 'en-GB');
  assert.equal(r.continuous, false);
  assert.equal(fen.ecouteurs.length, 1, 'Échap écouté pendant la dictée');
  r.onresult(resultat(' how is the score calculated '));
  r.onend();
  assert.deepEqual(dits, ['how is the score calculated']);
  assert.deepEqual(fins, [null]);
  assert.equal(fen.ecouteurs.length, 0, 'écouteur Échap retiré');
});

test('ecouter : Échap arrête sans fermer le chat, second appel à arreter sans effet', () => {
  const fen = faux(), fins = [];
  const d = Dictee.ecouter({ langue: 'fr', surTexte() {}, surFin: r => fins.push(r) }, fen);
  const e = { key: 'Escape', evite: 0, stop: 0, preventDefault() { this.evite++; }, stopPropagation() { this.stop++; } };
  assert.equal(fen.ecouteurs[0].c, true, 'phase de capture');
  fen.ecouteurs[0].f(e);
  assert.equal(e.evite, 1);
  assert.equal(e.stop, 1);
  assert.deepEqual(fins, [null], 'arrêt volontaire : pas de « rien entendu »');
  d.arreter();
  assert.deepEqual(fins, [null]);
});

test('ecouter : micro refusé et silence signalés', () => {
  let fen = faux(), fins = [];
  Dictee.ecouter({ langue: 'fr', surTexte() {}, surFin: r => fins.push(r) }, fen);
  fen.instances[0].onerror({ error: 'not-allowed' });
  fen.instances[0].onend();
  assert.deepEqual(fins, ['refuse']);
  fen = faux(); fins = [];
  Dictee.ecouter({ langue: 'fr', surTexte() {}, surFin: r => fins.push(r) }, fen);
  fen.instances[0].onend();
  assert.deepEqual(fins, ['silence']);
  assert.equal(Dictee.ecouter({ langue: 'fr', surTexte() {} }, {}), null, 'sans reconnaissance : rien ne démarre');
});

test('fournil : micro du brouillon, photos JPG, PNG ou WebP seulement', () => {
  const html = lire('fournil.html');
  assert.match(html, /class="pq-micro" aria-pressed="\{\{micro\.presse\}\}" aria-describedby="brouillon-micro-statut"/);
  assert.match(html, /<p id="brouillon-micro-statut" class="pq-micro-statut" role="status">/);
  assert.match(html, /accept="image\/jpeg,image\/png,image\/webp"/);
  assert.ok(html.indexOf('<script src="/dictee.js"></script>') > 0);
  assert.equal((html.match(/microMessages: \{ ajoute: '/g) || []).length, 2, 'messages du micro en FR et en EN');
  for (const cle of ['refuse', 'silence', 'reseau', 'micro', 'autre']) assert.equal((html.match(new RegExp('[{,] ' + cle + ": '", 'g')) || []).length >= 2, true, cle + ' en FR et en EN');
});

test('confidentialité : la dictée envoie la voix au service du navigateur, dit en FR et en EN', () => {
  const html = lire('confidentialite.html');
  assert.match(html, /<h2>\{\{t\.dicteeT\}\}<\/h2><p>\{\{t\.dictee\}\}<\/p>/);
  assert.match(html, /dictee: '[^']*Google[^']*'/);
  assert.equal((html.match(/dictee: '/g) || []).length, 2);
});
