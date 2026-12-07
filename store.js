/* État partagé entre les pages : articles mis de côté, sujets ignorés, brouillons, posts publiés.
   Logique pure (aucun accès au DOM), sauvegardée en localStorage sous la clé pq-store.
   Utilisable dans le navigateur (window.Store) et sous Node (tests). */
(function (root) {
  var CLE = 'pq-store';
  var CLES_DEMO = ['pq-store', 'pq-layout', 'pq-lang', 'pq-auth', 'pq-questionnaire', 'pq-retours', 'pq-theme', 'pq-animations', 'pq-visite', 'pq-jeu'];
  var CHAMPS_CHIFFRES = ['impressions', 'reactions', 'republications', 'commentaires', 'contacts'];

  function estObjet(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
  function copie(v) { return JSON.parse(JSON.stringify(v)); }

  function etatInitial() {
    return { version: 1, sauves: [], ignores: { date: '', refs: [] }, brouillons: {}, publies: [] };
  }

  function normaliserEtat(raw) {
    var e = etatInitial();
    if (!estObjet(raw) || raw.version !== 1) return e;
    if (Array.isArray(raw.sauves)) e.sauves = raw.sauves.filter(function (s) { return estObjet(s) && typeof s.ref === 'string'; });
    if (estObjet(raw.ignores) && typeof raw.ignores.date === 'string' && Array.isArray(raw.ignores.refs)) {
      e.ignores = { date: raw.ignores.date, refs: raw.ignores.refs.filter(function (r) { return typeof r === 'string'; }) };
    }
    if (estObjet(raw.brouillons)) {
      Object.keys(raw.brouillons).forEach(function (k) {
        if (typeof raw.brouillons[k] === 'string') e.brouillons[k] = raw.brouillons[k];
      });
    }
    if (Array.isArray(raw.publies)) e.publies = raw.publies.filter(function (p) { return estObjet(p) && typeof p.id === 'string'; });
    return copie(e);
  }

  function charger(storage) {
    if (reel.actif) return reel.actif.charger();
    try {
      var raw = storage.getItem(CLE);
      return raw == null ? etatInitial() : normaliserEtat(JSON.parse(raw));
    } catch (err) {
      return etatInitial();
    }
  }

  function enregistrer(storage, etat) {
    if (reel.actif) return reel.actif.enregistrer(etat);
    try {
      storage.setItem(CLE, JSON.stringify(etat));
      return true;
    } catch (err) {
      return false;
    }
  }

  function estDeCote(etat, ref) {
    return etat.sauves.some(function (s) { return s.ref === ref; });
  }

  function mettreDeCote(etat, article, maintenantIso) {
    var e = copie(etat);
    if (estDeCote(e, article.ref)) return e;
    e.sauves.push({ ref: article.ref, titre: article.titre, source: article.source, feu: article.feu, url: article.url, savedAt: maintenantIso });
    return e;
  }

  function retirer(etat, ref) {
    var e = copie(etat);
    e.sauves = e.sauves.filter(function (s) { return s.ref !== ref; });
    return e;
  }

  // Annule un « Retirer » : remet l'article tel qu'il était (même savedAt, donc même place et même fraîcheur).
  function remettre(etat, sauve) {
    var e = copie(etat);
    if (!estObjet(sauve) || typeof sauve.ref !== 'string' || estDeCote(e, sauve.ref)) return e;
    e.sauves.push(copie(sauve));
    return e;
  }

  // Un sujet ignoré ne l'est que pour la fournée du jour : changer de date repart de zéro.
  function ignorer(etat, ref, dateFournee) {
    var e = copie(etat);
    if (e.ignores.date !== dateFournee) e.ignores = { date: dateFournee, refs: [] };
    if (e.ignores.refs.indexOf(ref) === -1) e.ignores.refs.push(ref);
    return e;
  }

  function refsIgnorees(etat, dateFournee) {
    return etat.ignores.date === dateFournee ? etat.ignores.refs.slice() : [];
  }

  // Annule un « Ignorer » de la fournée du jour ; sans effet sur une autre date.
  function desIgnorer(etat, ref, dateFournee) {
    var e = copie(etat);
    if (e.ignores.date === dateFournee) e.ignores.refs = e.ignores.refs.filter(function (r) { return r !== ref; });
    return e;
  }

  // Date de la fournée en heure locale (WF3 n'en renvoie pas) : YYYY-MM-DD.
  function dateDuJour(d) {
    function deux(n) { return (n < 10 ? '0' : '') + n; }
    return d.getFullYear() + '-' + deux(d.getMonth() + 1) + '-' + deux(d.getDate());
  }

  function enregistrerBrouillon(etat, ref, texte) {
    var e = copie(etat);
    e.brouillons[ref] = String(texte);
    return e;
  }

  function publier(etat, article, maintenantIso) {
    var e = copie(etat);
    e.publies.push({ id: article.ref + '-' + maintenantIso, ref: article.ref, titre: article.titre, publieLe: maintenantIso, chiffres: null });
    return e;
  }

  function saisirChiffres(etat, id, chiffres) {
    var e = copie(etat);
    var post = e.publies.filter(function (p) { return p.id === id; })[0];
    if (!post || !estObjet(chiffres)) return e;
    var propres = {};
    for (var i = 0; i < CHAMPS_CHIFFRES.length; i++) {
      var v = chiffres[CHAMPS_CHIFFRES[i]];
      if (!(typeof v === 'number' && Number.isInteger(v) && v >= 0)) return e;
      propres[CHAMPS_CHIFFRES[i]] = v;
    }
    post.chiffres = propres;
    return e;
  }

  function reinitialiserDemo(storage) {
    CLES_DEMO.forEach(function (k) {
      try { storage.removeItem(k); } catch (err) {}
    });
  }

  // Renvoie la nouvelle chaîne de recherche sans demo=reset, ou null si le paramètre est absent.
  function retirerParamDemo(search) {
    var parts = String(search || '').replace(/^\?/, '').split('&').filter(Boolean);
    var reste = parts.filter(function (p) { return p !== 'demo=reset'; });
    if (reste.length === parts.length) return null;
    return reste.length ? '?' + reste.join('&') : '';
  }

  /* ======== Mode réel : tables de D9 (mises_de_cote, ignores, publications, publication_chiffres) ========
     Même forme d'état qu'en démo. Les pages écrivent toujours par Store.enregistrer ; en mode réel l'état part
     dans un cache local à part (pq-store-reel, lié au compte), et la différence avec le dernier état connu
     de la base est envoyée à l'API REST de Supabase avec le jeton de l'abonné. Le mode démo n'est pas touché. */
  var CLE_REEL = 'pq-store-reel';
  var URN = /^urn:li:(share|ugcPost):[0-9]+$/;
  var URL_LI = /^https:\/\/(www\.)?linkedin\.com\//;
  var ORIGINES = ['saisie', 'linkedin', 'apify'];

  // En mode réel, ref = String(article.id). Toute autre ref (exemples de la démo) n'est jamais envoyée.
  function idArticle(ref) {
    if (typeof ref !== 'string' || !/^[1-9][0-9]{0,15}$/.test(ref)) return null;
    var n = Number(ref);
    return Number.isSafeInteger(n) ? n : null;
  }
  function estIdBase(id) { return typeof id === 'string' && /^[1-9][0-9]{0,15}$/.test(id); }

  function differences(avant, apres) {
    var a = normaliserEtat(avant), b = normaliserEtat(apres), ops = [];
    var refsA = a.sauves.map(function (s) { return s.ref; }), refsB = b.sauves.map(function (s) { return s.ref; });
    a.sauves.forEach(function (s) { var id = idArticle(s.ref); if (id && refsB.indexOf(s.ref) === -1) ops.push({ op: 'retirer', article_id: id }); });
    b.sauves.forEach(function (s) { var id = idArticle(s.ref); if (id && refsA.indexOf(s.ref) === -1) ops.push({ op: 'mettreDeCote', article_id: id, mis_le: s.savedAt }); });
    var jour = b.ignores.date, ignA = a.ignores.date === jour ? a.ignores.refs : [];
    if (jour) {
      ignA.forEach(function (r) { var id = idArticle(r); if (id && b.ignores.refs.indexOf(r) === -1) ops.push({ op: 'desIgnorer', jour: jour, article_id: id }); });
      b.ignores.refs.forEach(function (r) { var id = idArticle(r); if (id && ignA.indexOf(r) === -1) ops.push({ op: 'ignorer', jour: jour, article_id: id }); });
    }
    Object.keys(b.brouillons).forEach(function (r) {
      var id = idArticle(r);
      if (id && a.brouillons[r] !== b.brouillons[r]) ops.push({ op: 'brouillon', article_id: id, texte: b.brouillons[r] });
    });
    var postsA = {};
    a.publies.forEach(function (p) { postsA[p.id] = p; });
    b.publies.forEach(function (p) {
      var id = idArticle(p.ref);
      if (!id) return;
      var avantP = postsA[p.id];
      if (!avantP && !estIdBase(p.id)) {
        var li = estObjet(p.linkedin) ? p.linkedin : {};
        ops.push({ op: 'publier', local: p.id, article_id: id, publie_le: p.publieLe, texte: typeof p.texte === 'string' ? p.texte : '',
          visibilite: p.visibilite === 'PUBLIC' || p.visibilite === 'CONNECTIONS' ? p.visibilite : null,
          linkedin_urn: typeof li.urn === 'string' && URN.test(li.urn) ? li.urn : null,
          linkedin_url: typeof li.url === 'string' && URL_LI.test(li.url) ? li.url : null });
      }
      if (estObjet(p.chiffres) && JSON.stringify(p.chiffres) !== JSON.stringify(avantP ? avantP.chiffres : null)) {
        var op = { op: 'chiffres', publication: p.id, origine: ORIGINES.indexOf(p.chiffresOrigine) > -1 ? p.chiffresOrigine : 'saisie' };
        CHAMPS_CHIFFRES.forEach(function (c) { op[c] = p.chiffres[c]; });
        ops.push(op);
      }
    });
    return ops;
  }

  function texte(v) { return typeof v === 'string' ? v : ''; }
  function parDate(cle) { return function (x, y) { return x[cle] < y[cle] ? -1 : x[cle] > y[cle] ? 1 : 0; }; }

  // Lignes lues dans la base -> état au format de la démo.
  function versEtat(lignes, jour) {
    var l = estObjet(lignes) ? lignes : {};
    var e = etatInitial();
    e.ignores = { date: jour, refs: [] };
    (Array.isArray(l.mises) ? l.mises : []).slice().sort(parDate('mis_le')).forEach(function (m) {
      var a = estObjet(m.article) ? m.article : {};
      e.sauves.push({ ref: String(m.article_id), titre: texte(a.title), source: estObjet(a.source) ? texte(a.source.name) : '', feu: texte(a.feu), url: texte(a.url), savedAt: m.mis_le });
    });
    (Array.isArray(l.ignores) ? l.ignores : []).forEach(function (i) { if (i.jour === jour) e.ignores.refs.push(String(i.article_id)); });
    var pubs = (Array.isArray(l.publications) ? l.publications : []);
    pubs.forEach(function (p) { if (p.statut === 'brouillon') e.brouillons[String(p.article_id)] = texte(p.brouillon); });
    pubs.filter(function (p) { return p.statut === 'publie'; }).sort(parDate('publie_le')).forEach(function (p) {
      var ch = (Array.isArray(p.publication_chiffres) ? p.publication_chiffres : []).slice().sort(parDate('saisi_le')).pop();
      var post = { id: String(p.id), ref: String(p.article_id), titre: estObjet(p.article) ? texte(p.article.title) : '', publieLe: p.publie_le, chiffres: null };
      if (ch) { post.chiffres = {}; CHAMPS_CHIFFRES.forEach(function (c) { post.chiffres[c] = Number(ch[c]) || 0; }); }
      if (p.linkedin_urn) post.linkedin = { urn: p.linkedin_urn, url: texte(p.linkedin_url) };
      e.publies.push(post);
    });
    return e;
  }

  function appliquerIds(etat, ids) {
    var e = copie(etat);
    e.publies.forEach(function (p) { if (ids && Object.prototype.hasOwnProperty.call(ids, p.id)) p.id = String(ids[p.id]); });
    return e;
  }

  function racine(config) { return String(config.supabaseUrl || '').replace(/\/+$/, '') + '/rest/v1/'; }
  function entetes(config, jeton, prefer) {
    var h = { apikey: config.supabaseCleAnon, Authorization: 'Bearer ' + jeton, 'Content-Type': 'application/json' };
    if (prefer) h.Prefer = prefer;
    return h;
  }
  function envoi(config, jeton, methode, chemin, corps, prefer) {
    var o = { method: methode, headers: entetes(config, jeton, prefer), keepalive: true };
    if (corps !== undefined) o.body = JSON.stringify(corps);
    return { url: racine(config) + chemin, options: o };
  }

  // Requête REST d'une opération ; ids : identifiants en base des posts publiés dans le même envoi.
  function requete(config, jeton, op, maintenantIso, ids) {
    var minimal = 'return=minimal', sansDoublon = 'resolution=ignore-duplicates,return=minimal';
    switch (op.op) {
      case 'mettreDeCote': return envoi(config, jeton, 'POST', 'mises_de_cote?on_conflict=user_id,article_id', { article_id: op.article_id, mis_le: op.mis_le }, sansDoublon);
      case 'retirer': return envoi(config, jeton, 'DELETE', 'mises_de_cote?article_id=eq.' + op.article_id, undefined, minimal);
      case 'ignorer': return envoi(config, jeton, 'POST', 'ignores?on_conflict=user_id,jour,article_id', { jour: op.jour, article_id: op.article_id }, sansDoublon);
      case 'desIgnorer': return envoi(config, jeton, 'DELETE', 'ignores?jour=eq.' + encodeURIComponent(op.jour) + '&article_id=eq.' + op.article_id, undefined, minimal);
      case 'brouillon': return envoi(config, jeton, 'PATCH', 'publications?article_id=eq.' + op.article_id + '&statut=eq.brouillon&select=id', { brouillon: op.texte, maj_le: maintenantIso }, 'return=representation');
      case 'nouveauBrouillon': return envoi(config, jeton, 'POST', 'publications', { article_id: op.article_id, brouillon: op.texte }, minimal);
      case 'publier': return envoi(config, jeton, 'POST', 'publications?select=id', { article_id: op.article_id, statut: 'publie', brouillon: op.texte, publie_le: op.publie_le, visibilite: op.visibilite, linkedin_urn: op.linkedin_urn, linkedin_url: op.linkedin_url }, 'return=representation');
      case 'chiffres': {
        var pid = ids && ids[op.publication] ? ids[op.publication] : op.publication;
        var corps = { publication_id: Number(pid), origine: op.origine };
        CHAMPS_CHIFFRES.forEach(function (c) { corps[c] = op[c]; });
        return envoi(config, jeton, 'POST', 'publication_chiffres', corps, minimal);
      }
    }
    return null;
  }

  function requetesLecture(config, jeton, jour) {
    function lire(chemin) { return { url: racine(config) + chemin, options: { method: 'GET', headers: entetes(config, jeton) } }; }
    return {
      mises: lire('mises_de_cote?select=article_id,mis_le,article(title,url,feu,source(name))&order=mis_le.asc'),
      ignores: lire('ignores?select=article_id,jour&jour=eq.' + encodeURIComponent(jour)),
      publications: lire('publications?select=id,article_id,statut,brouillon,publie_le,linkedin_urn,linkedin_url,article(title),' +
        'publication_chiffres(saisi_le,origine,impressions,reactions,republications,commentaires,contacts)&statut=in.(brouillon,publie)&order=id.asc')
    };
  }

  function Echec(code) { this.code = code; }
  function verifier(rep) {
    if (rep.status === 401 || rep.status === 403) throw new Echec('session');
    if (!rep.ok) throw new Echec('reseau');
    return rep;
  }
  function codeDe(err) { return err instanceof Echec ? err.code : 'reseau'; }

  /* deps = { fetch, jeton: () => Promise<string|null>, maintenant: () => iso } */
  function avecSupabase(config, deps) {
    var delai = config.delaiReseauMs || 8000;
    var Cfg = typeof module === 'object' && module.exports ? require('./config.js') : root.Config;
    function appeler(req) {
      return (Cfg && Cfg.fetchAvecDelai ? Cfg.fetchAvecDelai(deps.fetch, req.url, req.options, delai) : deps.fetch(req.url, req.options)).then(verifier);
    }
    function jeton() {
      return Promise.resolve().then(deps.jeton).then(function (j) { if (!j) throw new Echec('session'); return j; });
    }
    return {
      lire: function (jour) {
        return jeton().then(function (j) {
          var q = requetesLecture(config, j, jour);
          return Promise.all(['mises', 'ignores', 'publications'].map(function (k) {
            return appeler(q[k]).then(function (rep) { return rep.json(); });
          })).then(function (r) {
            return { ok: true, etat: versEtat({ mises: r[0], ignores: r[1], publications: r[2] }, jour) };
          });
        }).catch(function (err) { return { ok: false, erreur: codeDe(err) }; });
      },
      // Envoie les opérations une à une, dans l'ordre ; s'arrête au premier échec.
      pousser: function (avant, apres) {
        var ops = differences(avant, apres), ids = {};
        return jeton().then(function (j) {
          return ops.reduce(function (p, op) {
            return p.then(function () {
              var maintenant = deps.maintenant();
              if (op.op === 'brouillon') {
                return appeler(requete(config, j, op, maintenant)).then(function (rep) { return rep.json(); }).then(function (l) {
                  if (Array.isArray(l) && l.length) return null;
                  return appeler(requete(config, j, { op: 'nouveauBrouillon', article_id: op.article_id, texte: op.texte }, maintenant));
                });
              }
              if (op.op === 'publier') {
                return appeler(requete(config, j, op, maintenant)).then(function (rep) { return rep.json(); }).then(function (l) {
                  if (!Array.isArray(l) || !l[0] || l[0].id == null) throw new Echec('reseau');
                  ids[op.local] = String(l[0].id);
                });
              }
              if (op.op === 'chiffres' && !ids[op.publication] && !estIdBase(op.publication)) return null;
              return appeler(requete(config, j, op, maintenant, ids));
            });
          }, Promise.resolve());
        }).then(function () { return { ok: true, erreur: null, ids: ids }; }, function (err) { return { ok: false, erreur: codeDe(err), ids: ids }; });
      }
    };
  }

  /* Cache local du mode réel : { compte, etat }. Un autre compte (ou un cache illisible) repart de zéro. */
  function lireCache(storage, compte) {
    try {
      var o = JSON.parse(storage.getItem(CLE_REEL));
      return estObjet(o) && o.compte === compte && compte ? normaliserEtat(o.etat) : etatInitial();
    } catch (err) { return etatInitial(); }
  }
  function ecrireCache(storage, compte, etat) {
    try { storage.setItem(CLE_REEL, JSON.stringify({ compte: compte, etat: etat })); return true; } catch (err) { return false; }
  }

  /* o = { adaptateur, storage, compte: () => string, jour: () => 'YYYY-MM-DD', delaiMs, signaler: ({ erreur }) => void }
     Les écritures rapprochées (frappe d'un brouillon) partent ensemble après delaiMs. */
  function synchroniseur(o) {
    var base = null, minuteur = null, file = Promise.resolve(), relireApres = false;
    function cache() { return lireCache(o.storage, o.compte()); }
    function relireMaintenant() {
      var avantLecture = JSON.stringify(cache());
      return o.adaptateur.lire(o.jour()).then(function (r) {
        // Écriture faite pendant la lecture : elle part d'abord (diff depuis l'ancien état), la relecture suit.
        if (r.ok && JSON.stringify(cache()) !== avantLecture) { relireApres = true; return; }
        if (r.ok) { ecrireCache(o.storage, o.compte(), r.etat); base = r.etat; }
        o.signaler({ erreur: r.ok ? null : r.erreur });
      });
    }
    function pousserMaintenant() {
      var cible = cache(), avant = base || cible;
      return o.adaptateur.pousser(avant, cible).then(function (r) {
        if (!r.ok) {
          o.signaler({ erreur: r.erreur });
          return r.erreur === 'session' ? null : relireMaintenant();
        }
        base = appliquerIds(cible, r.ids);
        if (Object.keys(r.ids).length) ecrireCache(o.storage, o.compte(), appliquerIds(cache(), r.ids));
        if (relireApres) { relireApres = false; return relireMaintenant(); }
        o.signaler({ erreur: null });
      });
    }
    function enFile(f) { file = file.then(f, f); return file; }
    return {
      charger: cache,
      relire: function () { return enFile(relireMaintenant); },
      enregistrer: function (etat) {
        if (base === null) base = cache();
        var ok = ecrireCache(o.storage, o.compte(), etat);
        clearTimeout(minuteur);
        minuteur = setTimeout(function () { minuteur = null; enFile(pousserMaintenant); }, o.delaiMs);
        return ok;
      },
      // Envoie tout de suite ce qui attend (départ de la page, tests).
      vider: function () {
        if (minuteur !== null) { clearTimeout(minuteur); minuteur = null; enFile(pousserMaintenant); }
        return file;
      }
    };
  }

  var reel = {
    CLE: CLE_REEL, idArticle: idArticle, differences: differences, versEtat: versEtat, appliquerIds: appliquerIds,
    requete: requete, requetesLecture: requetesLecture, avecSupabase: avecSupabase,
    lireCache: lireCache, ecrireCache: ecrireCache, synchroniseur: synchroniseur, actif: null
  };

  var Store = {
    CLE: CLE, CLES_DEMO: CLES_DEMO, reel: reel,
    etatInitial: etatInitial, normaliserEtat: normaliserEtat, charger: charger, enregistrer: enregistrer,
    mettreDeCote: mettreDeCote, estDeCote: estDeCote, retirer: retirer, remettre: remettre,
    ignorer: ignorer, refsIgnorees: refsIgnorees, desIgnorer: desIgnorer, dateDuJour: dateDuJour,
    enregistrerBrouillon: enregistrerBrouillon,
    publier: publier, saisirChiffres: saisirChiffres,
    reinitialiserDemo: reinitialiserDemo, retirerParamDemo: retirerParamDemo
  };

  if (typeof module === 'object' && module.exports) module.exports = Store;
  else {
    root.Store = Store;
    // Mode réel seulement (config.js chargé avant) : synchronisation avec Supabase. En démo, rien ne change.
    if (root.PQ_MODE === 'reel' && root.PQ_CONFIG) {
      var st = null;
      try { st = root.localStorage; } catch (err) {}
      var compte = function () { try { var u = root.Auth.utilisateurCourant(); return u && u.email ? String(u.email) : ''; } catch (err) { return ''; } };
      reel.actif = synchroniseur({
        adaptateur: avecSupabase(root.PQ_CONFIG, {
          fetch: function (u, o) { return root.fetch(u, o); },
          jeton: function () { return root.Auth && root.Auth.jetonValide ? root.Auth.jetonValide() : null; },
          maintenant: function () { return new Date().toISOString(); }
        }),
        storage: st || { getItem: function () { return null; }, setItem: function () { throw new Error('stockage'); } },
        compte: compte, jour: function () { return dateDuJour(new Date()); }, delaiMs: 800,
        // Les pages écoutent « pq-store » pour se réafficher (detail.erreur : null, 'session' ou 'reseau').
        signaler: function (s) { try { root.dispatchEvent(new root.CustomEvent('pq-store', { detail: s })); } catch (err) {} }
      });
      root.addEventListener('DOMContentLoaded', function () { reel.actif.relire(); });
      root.addEventListener('pagehide', function () { reel.actif.vider(); });
    }
  }
})(this);
