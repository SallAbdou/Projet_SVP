/* Logique pure du fournil : choix du sujet, checklist du post, aperçu dans le fil,
   variantes de brouillon et validation des chiffres reportés.
   Aucun accès au DOM, utilisable dans le navigateur (window.Fournil) et sous Node (tests). */
(function (root) {
  var MAX = 3000;
  var ACCROCHE_MAX = 120;
  var APERCU_MAX = 210;
  var LETTRE = 'a-zà-öø-ÿ';
  var PDV_FR_MOT = new RegExp('(^|[^' + LETTRE + '])(je|mon|mes)(?![' + LETTRE + '])', 'i');
  var PDV_FR_ELISION = new RegExp('(^|[^' + LETTRE + '])j[\'’]', 'i');

  function liste(v) { return Array.isArray(v) ? v : []; }
  function texteDe(v) { return typeof v === 'string' ? v : ''; }

  function trouverSujet(ref, articles, sauves) {
    if (typeof ref !== 'string' || ref === '') return null;
    var a = liste(articles).filter(function (x) { return x && x.ref === ref; })[0];
    if (a) return { article: a, origine: 'fournee' };
    var s = liste(sauves).filter(function (x) { return x && x.ref === ref; })[0];
    return s ? { article: s, origine: 'garde-manger' } : null;
  }

  function listeChoix(articles, sauves) {
    var jour = liste(articles).filter(Boolean).slice().sort(function (a, b) { return a.rang - b.rang; });
    var refs = jour.map(function (a) { return a.ref; });
    var cotes = liste(sauves).filter(function (s) { return s && refs.indexOf(s.ref) === -1; }).slice()
      .sort(function (a, b) { return String(b.savedAt || '').localeCompare(String(a.savedAt || '')); });
    return { jour: jour, cotes: cotes };
  }

  // Le fournil présente tout le relevé du matin, rangé par thématique.
  // Les 12 thématiques du questionnaire Tally, dans son ordre, avec leur libellé anglais (affichage seulement).
  var THEMATIQUES = [['LLMs', 'LLMs'], ['Vidéo', 'Video'], ['Image', 'Image'], ['Automatisation et agents', 'Automation and agents'],
    ['Cybersécurité', 'Cybersecurity'], ['Actualité des grandes firmes', 'Big tech news'], ['Monétisation', 'Monetisation'],
    ['Finance et spéculation', 'Finance and speculation'], ['Hardware', 'Hardware'], ['IA en entreprise', 'AI at work'],
    ['Ecosystèmes', 'Ecosystems'], ['Ingénierie R&D', 'R&D engineering']];
  var FEUX = ['vert', 'orange', 'rouge'];
  var TOUT = 'tout';

  function libelleTheme(nom, lang) {
    if (lang !== 'en') return nom;
    var t = THEMATIQUES.filter(function (x) { return x[0] === nom; })[0];
    return t ? t[1] : nom;
  }

  // Thématiques d'un article : sa liste, sinon son axe WF3 (« Axe N » = N-ième thématique du profil, ou un nom).
  function themesArticle(a, profil) {
    var l = liste(a.thematiques).filter(function (x) { return typeof x === 'string' && x.trim(); }).map(function (x) { return x.trim(); });
    l = l.filter(function (x, i) { return l.indexOf(x) === i; });
    if (l.length) return l;
    var axe = typeof a.axe === 'string' ? a.axe.trim() : '';
    var m = /^axe\s*(\d+)$/i.exec(axe);
    var t = m ? liste(profil)[Number(m[1]) - 1] : axe;
    return typeof t === 'string' && t.trim() ? [t.trim()] : [];
  }

  function scoreTotal(a) { return (a.durabilite || 0) + (a.propension || 0) + (a.lienOffre || 0); }

  // opts = { onglet: 'tout' | thématique, feux: ['vert', ...] (vide = tous), profil: thématiques de l'abonné }.
  // Onglets : Tout, puis les thématiques présentes (celles du profil d'abord, puis l'ordre du Tally) ; leur nombre
  // tient compte du filtre de cuisson. Les news se trient par cuisson (tout chaud d'abord), score, puis rang.
  // Sur l'onglet Tout, chaque news est rangée une fois, sous sa première thématique.
  function releve(articles, opts) {
    var o = opts || {};
    var profil = liste(o.profil);
    var feux = liste(o.feux).filter(function (f) { return FEUX.indexOf(f) !== -1; });
    var vus = [];
    var tous = liste(articles).filter(function (a) {
      if (!a || typeof a.ref !== 'string' || vus.indexOf(a.ref) !== -1) return false;
      vus.push(a.ref);
      return true;
    }).map(function (a) { return { article: a, themes: themesArticle(a, profil) }; });
    var presents = [];
    tous.forEach(function (x) { x.themes.forEach(function (t) { if (presents.indexOf(t) === -1) presents.push(t); }); });
    var ordreTally = THEMATIQUES.map(function (x) { return x[0]; });
    var rangTheme = function (t) {
      var p = profil.indexOf(t);
      if (p !== -1) return p;
      var k = ordreTally.indexOf(t);
      return profil.length + (k !== -1 ? k : ordreTally.length);
    };
    presents.sort(function (a, b) { return rangTheme(a) - rangTheme(b) || a.localeCompare(b); });
    var filtre = tous.filter(function (x) { return !feux.length || feux.indexOf(x.article.feu) !== -1; });
    var compte = function (t) { return filtre.filter(function (x) { return x.themes.indexOf(t) !== -1; }).length; };
    var onglet = presents.indexOf(o.onglet) !== -1 ? o.onglet : TOUT;
    var tri = function (x, y) {
      var a = x.article, b = y.article;
      return FEUX.indexOf(a.feu) - FEUX.indexOf(b.feu) || scoreTotal(b) - scoreTotal(a) || a.rang - b.rang;
    };
    var groupes;
    if (onglet === TOUT) {
      groupes = presents.map(function (t) {
        return { theme: t, articles: filtre.filter(function (x) { return x.themes[0] === t; }).sort(tri).map(function (x) { return x.article; }) };
      });
      var sans = filtre.filter(function (x) { return !x.themes.length; }).sort(tri).map(function (x) { return x.article; });
      if (sans.length) groupes.push({ theme: '', articles: sans });
      groupes = groupes.filter(function (g) { return g.articles.length; });
    } else {
      groupes = [{ theme: onglet, articles: filtre.filter(function (x) { return x.themes.indexOf(onglet) !== -1; }).sort(tri).map(function (x) { return x.article; }) }];
    }
    var dansOnglet = tous.filter(function (x) { return onglet === TOUT || x.themes.indexOf(onglet) !== -1; });
    return {
      onglet: onglet,
      onglets: [{ id: TOUT, n: filtre.length }].concat(presents.map(function (t) { return { id: t, n: compte(t) }; })),
      feux: FEUX.map(function (f) { return { id: f, n: dansOnglet.filter(function (x) { return x.article.feu === f; }).length, actif: feux.indexOf(f) !== -1 }; }),
      groupes: groupes,
      total: groupes.reduce(function (s, g) { return s + g.articles.length; }, 0),
      themes: function (a) { return themesArticle(a, profil); }
    };
  }

  function pointDeVue(t, langue) {
    if (langue === 'en') return /\bI\b/.test(t) || /\bmy\b/i.test(t);
    return PDV_FR_MOT.test(t) || PDV_FR_ELISION.test(t);
  }

  function checklist(texte, langue) {
    var t = texteDe(texte);
    var net = t.trim();
    var premier = net.split(/\n[ \t]*\n/)[0].trim();
    return {
      accroche: premier.length > 0 && premier.length <= ACCROCHE_MAX,
      chiffre: /\d/.test(t),
      pointDeVue: pointDeVue(t, langue),
      question: /\?$/.test(net),
      longueur: t.length,
      max: MAX,
      enTrop: Math.max(0, t.length - MAX)
    };
  }

  function apercu(texte, limite) {
    var t = texteDe(texte).trim();
    var max = limite || APERCU_MAX;
    if (t.length <= max) return { texte: t, coupe: false };
    var debut = t.slice(0, max + 1);
    var esp = Math.max(debut.lastIndexOf(' '), debut.lastIndexOf('\n'));
    var coupe = esp >= max - 60 ? t.slice(0, esp) : t.slice(0, max);
    return { texte: coupe.trim(), coupe: true };
  }

  function texteModifie(texte, propose) {
    return texteDe(texte).trim() !== texteDe(propose).trim();
  }

  var TONS = ['expert', 'retour', 'provoc'];
  var LANGUES = ['fr', 'en'];
  // Gabarits des variantes générées : aucun chiffre inventé, toujours un point de vue et une question finale.
  var GABARITS = {
    expert: {
      fr: {
        accroches: ['Un sujet IA à suivre de près cette semaine.', 'Ce qui vient de changer, expliqué simplement.', 'Une info qui concerne directement les petites entreprises.'],
        intro: 'Ce que j’en retiens :',
        puces: ['Ce que ça change concrètement pour une PME.', 'Les questions à se poser avant de s’y mettre.', 'Ce qu’il vaut mieux attendre avant d’investir.'],
        questions: ['Vous avez déjà testé ce type d’outil ?', 'Qu’est-ce qui vous freine encore pour vous lancer ?', 'Quel usage voyez-vous dans votre activité ?']
      },
      en: {
        accroches: ['An AI topic worth watching this week.', 'What just changed, explained simply.', 'News that directly affects small businesses.'],
        intro: 'My take:',
        puces: ['What it changes in practice for a small business.', 'The questions to ask before getting started.', 'What is worth waiting for before investing.'],
        questions: ['Have you tried this kind of tool yet?', 'What is still holding you back?', 'Which use do you see in your business?']
      }
    },
    retour: {
      fr: {
        accroches: ['Je l’ai vu chez mes clients avant de le lire dans la presse.', 'Petit retour du terrain sur un sujet qui monte.', 'Ce sujet, je le croise tous les jours en mission.'],
        intro: 'Ce que j’ai appris avec mes clients :',
        puces: ['Le plus dur n’est pas l’outil, c’est l’habitude à changer.', 'Commencer petit rassure tout le monde.', 'Mesurer avant et après évite les débats sans fin.'],
        questions: ['Et chez vous, ça se passe comment ?', 'Vous avez vécu la même chose ?', 'Quel a été votre premier essai ?']
      },
      en: {
        accroches: ['I saw this with my clients before reading it in the news.', 'A quick field report on a rising topic.', 'I run into this topic every day on client work.'],
        intro: 'What I learned with my clients:',
        puces: ['The hard part is not the tool, it is the habit to change.', 'Starting small reassures everyone.', 'Measuring before and after avoids endless debates.'],
        questions: ['How does it go on your side?', 'Have you been through the same thing?', 'What was your first try?']
      }
    },
    provoc: {
      fr: {
        accroches: ['On en fait trop sur ce sujet. Ou pas assez.', 'Personne ne veut le dire, alors je le dis.', 'Arrêtons de faire semblant sur ce sujet.'],
        intro: 'Mon avis, sans filtre :',
        puces: ['Attendre que ce soit mûr, c’est déjà être en retard.', 'Ce ne sont pas les outils qui manquent, c’est le courage.', 'Les petites structures ont ici un vrai avantage.'],
        questions: ['Vous êtes d’accord, ou je vais trop loin ?', 'Qui ose me contredire ?', 'Battage médiatique ou vrai tournant, vous en pensez quoi ?']
      },
      en: {
        accroches: ['We overhype this topic. Or underrate it.', 'Nobody wants to say it, so I will.', 'Let us stop pretending about this topic.'],
        intro: 'My honest take:',
        puces: ['Waiting until it is mature already means being late.', 'Tools are not missing, courage is.', 'Small businesses have a real edge here.'],
        questions: ['Do you agree, or am I going too far?', 'Who dares to disagree?', 'Hype or real turning point, what do you think?']
      }
    }
  };

  function tonValide(ton) { return TONS.indexOf(ton) === -1 ? 'expert' : ton; }
  function langueValide(langue) { return LANGUES.indexOf(langue) === -1 ? 'fr' : langue; }
  function modulo(n, m) { var k = (Number(n) || 0) % m; return k < 0 ? k + m : k; }

  function pourToiSeul(v) {
    var t = texteDe(v).replace(/^\s*(pour toi|for you)\s*:\s*/i, '').trim();
    return t ? t.charAt(0).toUpperCase() + t.slice(1) : '';
  }

  function brouillonGenerique(article, ton, langue, n) {
    var a = article || {};
    var g = GABARITS[tonValide(ton)][langueValide(langue)];
    var k = modulo(n, 3);
    var puces = g.puces.slice();
    var perso = pourToiSeul(a.pourToi);
    if (perso) puces[0] = perso;
    var blocs = [g.accroches[k], texteDe(a.titre).trim()];
    if (texteDe(a.resume).trim()) blocs.push(texteDe(a.resume).trim());
    blocs.push(g.intro + '\n' + puces.map(function (p) { return '→ ' + p; }).join('\n'));
    blocs.push(g.questions[k]);
    return blocs.filter(Boolean).join('\n\n');
  }

  function ecrit(ref, ton, langue, ecrits) {
    var e = ecrits && typeof ecrits === 'object' ? ecrits[ref] : null;
    var t = e && e[ton] ? e[ton][langue] : null;
    return typeof t === 'string' ? t : null;
  }

  function nbVariantes(ref, ecrits) {
    return ecrits && typeof ecrits === 'object' && ecrits[ref] ? 4 : 3;
  }

  // Pour un sujet écrit à la main : texte écrit (n = 0) puis les 3 variantes générées ; sinon les 3 générées.
  function proposerVariante(article, ton, langue, n, ecrits) {
    var a = article || {};
    var to = tonValide(ton), la = langueValide(langue);
    var main = ecrit(a.ref, to, la, ecrits);
    if (main === null) return brouillonGenerique(a, to, la, n);
    var k = modulo(n, 4);
    return k === 0 ? main : brouillonGenerique(a, to, la, k - 1);
  }

  // Après un rechargement : quelle variante a produit ce brouillon (null s'il a été retouché).
  function retrouverVariante(article, texte, ecrits) {
    var nb = nbVariantes((article || {}).ref, ecrits);
    for (var t = 0; t < TONS.length; t++) {
      for (var l = 0; l < LANGUES.length; l++) {
        for (var n = 0; n < nb; n++) {
          if (!texteModifie(texte, proposerVariante(article, TONS[t], LANGUES[l], n, ecrits))) return { ton: TONS[t], langue: LANGUES[l], n: n };
        }
      }
    }
    return null;
  }

  var CHAMPS = ['impressions', 'reactions', 'republications', 'commentaires', 'contacts'];

  // Entier positif ou nul ; les séparateurs de milliers (espaces, espaces insécables) sont tolérés.
  function validerChiffres(saisie) {
    var s = saisie && typeof saisie === 'object' ? saisie : {};
    var chiffres = {}, erreurs = {};
    CHAMPS.forEach(function (c) {
      var v = s[c];
      var brut = typeof v === 'number' ? String(v) : texteDe(v).replace(/[\s  ]/g, '');
      if (brut === '') { erreurs[c] = 'requis'; return; }
      var n = /^\d+$/.test(brut) ? parseInt(brut, 10) : NaN;
      if (!Number.isSafeInteger(n)) { erreurs[c] = 'entier'; return; }
      chiffres[c] = n;
    });
    return { chiffres: Object.keys(erreurs).length ? null : chiffres, erreurs: erreurs };
  }

  // Image jointe au post : formats lus par le navigateur (le GIF perdrait son animation).
  var IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
  var IMAGE_OCTETS_MAX = 15 * 1024 * 1024;
  var IMAGE_COTE_MAX = 2048;

  function validerImage(fichier) {
    if (!fichier || IMAGE_TYPES.indexOf(fichier.type) === -1) return 'type';
    return fichier.size > IMAGE_OCTETS_MAX ? 'poids' : null;
  }

  // Dimensions après réduction (proportions gardées, jamais d'agrandissement).
  function dimensionsImage(largeur, hauteur, max) {
    var k = Math.min(1, (max || IMAGE_COTE_MAX) / Math.max(largeur, hauteur));
    return { largeur: Math.max(1, Math.round(largeur * k)), hauteur: Math.max(1, Math.round(hauteur * k)) };
  }

  var Fournil = {
    IMAGE_TYPES: IMAGE_TYPES, validerImage: validerImage, dimensionsImage: dimensionsImage,
    MAX: MAX, TONS: TONS, LANGUES: LANGUES, CHAMPS: CHAMPS, validerChiffres: validerChiffres,
    trouverSujet: trouverSujet, listeChoix: listeChoix, releve: releve, libelleTheme: libelleTheme, THEMATIQUES: THEMATIQUES, checklist: checklist,
    apercu: apercu, texteModifie: texteModifie,
    brouillonGenerique: brouillonGenerique, nbVariantes: nbVariantes, proposerVariante: proposerVariante,
    retrouverVariante: retrouverVariante
  };

  if (typeof module === 'object' && module.exports) module.exports = Fournil;
  else root.Fournil = Fournil;
})(this);
