/* Dictée vocale (Web Speech API : SpeechRecognition, ou webkitSpeechRecognition dans Chrome, Edge et Safari).
   Logique pure testée sous Node : langue de reconnaissance, insertion au curseur, question de FAQ la plus proche.
   Contrôleur navigateur (Dictee.ecouter) : une phrase à la fois, arrêt au second clic, à Échap ou en fin de phrase.
   Chrome envoie l'audio à Google pour la reconnaissance : c'est écrit sur confidentialite.html.
   Firefox ne gère pas la reconnaissance : Dictee.disponible() renvoie false et les pages cachent le bouton micro. */
(function (root) {
  function langueReconnaissance(lang) { return lang === 'en' ? 'en-GB' : 'fr-FR'; }

  function borne(n, min, max) {
    var v = typeof n === 'number' && isFinite(n) ? Math.round(n) : max;
    return Math.min(max, Math.max(min, v));
  }

  // Insère la phrase dictée à la place de la sélection [debut, fin] sans rien effacer d'autre.
  // Ajoute les espaces qui manquent autour et une majuscule en début de texte ou de phrase.
  // Renvoie le nouveau texte et la position du curseur juste après la phrase dictée.
  function inserer(texte, debut, fin, dicte) {
    var t = typeof texte === 'string' ? texte : '';
    var a = borne(debut, 0, t.length);
    var b = borne(fin, a, t.length);
    var d = String(dicte == null ? '' : dicte).replace(/\s+/g, ' ').trim();
    if (!d) return { texte: t, curseur: b };
    var avant = t.slice(0, a), apres = t.slice(b);
    if (/(^|[.!?…]|\n)\s*$/.test(avant)) d = d.charAt(0).toUpperCase() + d.slice(1);
    var gauche = avant && !/\s$/.test(avant) ? ' ' : '';
    var droite = apres && !/^[\s.,;:!?…)\]»]/.test(apres) ? ' ' : '';
    return { texte: avant + gauche + d + droite + apres, curseur: avant.length + gauche.length + d.length };
  }

  // Mots vides (français et anglais) ignorés pour comparer une phrase dite aux questions proposées.
  var VIDES = {};
  ('a au aux avec ce ces c ca cela celle comment d de des du dans donc elle en est et etc eu il ils j je l la le les leur lui m ma mais me mes moi mon n ne ni nous on ou par pas peu peut pour qu que quel quelle quels quelles qui quoi s sa se ses si son sont sur t ta te tes toi ton tu un une vos votre vous y ' +
   'miette dis explique parle raconte veux voudrais aimerais savoir sais est-ce stp svp merci bonjour salut ' +
   'about an and any are as at be by can could do does did for from how i if in into is it its me my of on or so tell that the their them there this to us was we what when where which who why will with would you your please hello hi').split(' ')
    .forEach(function (m) { if (m) VIDES[m] = true; });

  function sansAccents(s) { return String(s == null ? '' : s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); }
  function racine(m) { return m.length > 4 ? m.replace(/(es|s|x)$/, '') : m; }

  function mots(s) {
    return sansAccents(s).split(/[^a-z0-9]+/).filter(function (m) { return m && !VIDES[m]; }).map(racine);
  }
  function uniques(l) { return l.filter(function (m, i) { return l.indexOf(m) === i; }); }
  // Mêmes mots, ou même début sur cinq lettres (calcul / calculé, publier / publication).
  function voisins(a, b) { return a === b || (a.length >= 5 && b.length >= 5 && a.slice(0, 5) === b.slice(0, 5)); }

  // choix : [{ id, q, mots? }] (mots : mots-clés en plus de la question). Renvoie l'id le plus proche, ou null
  // si moins de la moitié des mots utiles de la phrase se retrouvent dans une question (seuil réglable).
  function suggestionProche(phrase, choix, seuil) {
    var p = uniques(mots(phrase));
    if (!p.length || !Array.isArray(choix)) return null;
    var meilleur = null;
    choix.forEach(function (c) {
      if (!c || !c.id) return;
      var cible = uniques(mots(c.q).concat(mots([].concat(c.mots || []).join(' '))));
      var trouves = p.filter(function (m) { return cible.some(function (x) { return voisins(m, x); }); }).length;
      if (!trouves) return;
      var score = trouves / p.length;
      var dice = 2 * trouves / (p.length + cible.length);
      if (!meilleur || score > meilleur.score || (score === meilleur.score && dice > meilleur.dice)) meilleur = { id: c.id, score: score, dice: dice };
    });
    return meilleur && meilleur.score >= (typeof seuil === 'number' ? seuil : 0.5) ? meilleur.id : null;
  }

  // Code d'erreur de l'API vers un message de la page (null : arrêt volontaire, rien à dire).
  function codeErreur(e) {
    var c = { 'not-allowed': 'refuse', 'service-not-allowed': 'refuse', 'audio-capture': 'micro', 'no-speech': 'silence', network: 'reseau', aborted: null, 'language-not-supported': 'langue' };
    return Object.prototype.hasOwnProperty.call(c, e) ? c[e] : 'autre';
  }

  function disponible(w) {
    var g = w || (typeof window === 'object' ? window : null);
    return !!(g && (g.SpeechRecognition || g.webkitSpeechRecognition));
  }

  // o : { langue: 'fr' | 'en', surTexte(phrase), surFin(raison) }. raison : null (phrase reçue ou arrêt volontaire),
  // ou 'refuse', 'micro', 'silence', 'reseau', 'langue', 'autre'. Renvoie { arreter() }, ou null sans reconnaissance.
  function ecouter(o, w) {
    var g = w || window;
    var R = g.SpeechRecognition || g.webkitSpeechRecognition;
    if (!R) return null;
    var r = new R();
    r.lang = langueReconnaissance(o.langue);
    r.continuous = false;
    r.interimResults = false;
    r.maxAlternatives = 1;
    var entendu = false, volontaire = false, erreur = null, fini = false;
    var doc = g.document;
    function clavier(e) {
      if (e.key !== 'Escape') return;
      // Échap arrête l'écoute sans fermer le chat ni la fenêtre autour (phase de capture).
      e.preventDefault();
      e.stopPropagation();
      arreter();
    }
    function finir(raison) {
      if (fini) return;
      fini = true;
      if (doc) doc.removeEventListener('keydown', clavier, true);
      if (o.surFin) o.surFin(raison);
    }
    function arreter() {
      volontaire = true;
      try { r.stop(); } catch (e) { finir(null); }
    }
    r.onresult = function (e) {
      var t = '';
      for (var i = e.resultIndex || 0; i < e.results.length; i++) if (e.results[i].isFinal) t += e.results[i][0].transcript;
      t = t.trim();
      if (t) { entendu = true; o.surTexte(t); }
    };
    r.onerror = function (e) { erreur = codeErreur(e && e.error); };
    r.onend = function () {
      if (erreur === 'silence' && volontaire) erreur = null;
      finir(erreur || (entendu || volontaire ? null : 'silence'));
    };
    if (doc) doc.addEventListener('keydown', clavier, true);
    try { r.start(); } catch (e) { finir('autre'); return null; }
    return { arreter: arreter };
  }

  var Dictee = {
    langueReconnaissance: langueReconnaissance, inserer: inserer, mots: mots, suggestionProche: suggestionProche,
    codeErreur: codeErreur, disponible: disponible, ecouter: ecouter
  };

  if (typeof module === 'object' && module.exports) module.exports = Dictee;
  else root.Dictee = Dictee;
})(this);
