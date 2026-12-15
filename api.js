/* Adaptateur des données : fichiers locaux en démo, fonction Supabase ma_fournee() en réel.
   Le reste du front ne connaît que ces fonctions, qui renvoient le format { etat, prenom, articles }
   (celui de l'ancien webhook WF3, repris tel quel par ma_fournee). */
(function (root) {
  var ETATS = ['pret', 'attente', 'invalide'];
  var FEUX = ['vert', 'orange', 'rouge'];

  function note(v) { return typeof v === 'number' && v % 1 === 0 && v >= 1 && v <= 5; }

  function articleValide(a) {
    return !!a && typeof a === 'object' &&
      typeof a.ref === 'string' && a.ref !== '' &&
      typeof a.rang === 'number' && a.rang % 1 === 0 && a.rang >= 1 &&
      typeof a.titre === 'string' &&
      FEUX.indexOf(a.feu) !== -1 &&
      note(a.durabilite) && note(a.propension) && note(a.lienOffre);
  }

  function estReponseValide(r) {
    if (!r || typeof r !== 'object' || Array.isArray(r) || ETATS.indexOf(r.etat) === -1) return false;
    if (r.etat !== 'pret') return true;
    return typeof r.prenom === 'string' && Array.isArray(r.articles) && r.articles.every(articleValide);
  }

  function lireJson(url) {
    return fetch(url).then(function (res) {
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.json();
    });
  }

  var Cfg = typeof module === 'object' && module.exports ? require('./config.js') : root.Config;

  function marquerExemple(r) { r.source = 'exemple'; return r; }

  // Appel RPC PostgREST de ma_fournee(), comme retours.js : clé anon + jeton de l'abonné.
  function requeteFournee(config, jeton) {
    return {
      url: String(config.supabaseUrl || '').replace(/\/+$/, '') + '/rest/v1/rpc/ma_fournee',
      options: {
        method: 'POST',
        headers: { apikey: config.supabaseCleAnon, Authorization: 'Bearer ' + jeton, 'Content-Type': 'application/json' },
        body: '{}'
      }
    };
  }

  // Mode réel : ma_fournee() avec le jeton de session. Lenteur, panne, erreur HTTP ou réponse invalide :
  // fournée d'exemple marquée source: 'exemple'. Plus de session : { etat: 'invalide' }, sans appel réseau.
  // deps = { fetch, jeton: () => Promise<string|null>, config: { supabaseUrl, supabaseCleAnon }, delaiMs, lireExemple: () => Promise }
  function chargerFourneeReelle(deps) {
    function exemple() { return deps.lireExemple().then(marquerExemple); }
    return Promise.resolve().then(deps.jeton).then(function (jeton) {
      if (!jeton) return { etat: 'invalide' };
      var req = requeteFournee(deps.config, jeton);
      return Cfg.fetchAvecDelai(deps.fetch, req.url, req.options, deps.delaiMs).then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      }).then(function (r) {
        if (!estReponseValide(r)) throw new Error('réponse de fournée invalide');
        return r;
      });
    }).catch(exemple);
  }

  function lireExemple() {
    return lireJson('/data/fournee.json').then(function (r) {
      if (!estReponseValide(r)) throw new Error('réponse de fournée invalide');
      return r;
    });
  }

  // Démo : juste après l'inscription, la sélection n'est pas encore écrite : on simule « attente » quelques secondes.
  function chargerFournee() {
    if (root.PQ_MODE === 'reel' && root.PQ_CONFIG && root.Auth) {
      return chargerFourneeReelle({
        fetch: function (u, o) { return root.fetch(u, o); },
        jeton: root.Auth.jetonValide,
        config: root.PQ_CONFIG,
        delaiMs: root.PQ_CONFIG.delaiReseauMs || 8000,
        lireExemple: lireExemple
      });
    }
    try {
      if (root.Auth && root.Auth.ouvrirFour) root.Auth.ouvrirFour();
      if (root.Auth && root.Auth.fourneeAuFour(root.Auth.charger(), new Date().toISOString())) {
        return Promise.resolve({ etat: 'attente' });
      }
    } catch (err) {}
    return lireExemple();
  }

  // Le relevé complet du matin, pour le fournil. La fournée du jour (les news les mieux
  // classées) plus le reste du relevé (data/releve.json), sans doublon. En mode réel, ma_fournee() ne renvoie
  // que la sélection du jour : le relevé se limite alors à la fournée.
  function fusionnerReleve(fournee, reste) {
    if (!fournee || fournee.etat !== 'pret' || !Array.isArray(fournee.articles)) return fournee;
    var refs = fournee.articles.map(function (a) { return a.ref; });
    var plus = (reste && Array.isArray(reste.articles) ? reste.articles : []).filter(function (a) {
      if (!articleValide(a) || refs.indexOf(a.ref) !== -1) return false;
      refs.push(a.ref);
      return true;
    });
    return Object.assign({}, fournee, { articles: fournee.articles.concat(plus) });
  }

  function chargerReleve() {
    if (root.PQ_MODE === 'reel') return chargerFournee();
    var reste = lireJson('/data/releve.json').catch(function () { return { articles: [] }; });
    return Promise.all([chargerFournee(), reste]).then(function (r) { return fusionnerReleve(r[0], r[1]); });
  }

  var CHIFFRES = ['impressions', 'reactions', 'republications', 'commentaires', 'contacts'];
  function entierPositif(v) { return typeof v === 'number' && v % 1 === 0 && v >= 0; }

  // Post de l'historique d'exemple (data/posts.json), daté relativement à aujourd'hui.
  function postExempleValide(p) {
    return !!p && typeof p === 'object' && !Array.isArray(p) &&
      typeof p.ref === 'string' && p.ref !== '' &&
      typeof p.titre === 'string' && typeof p.label === 'string' &&
      FEUX.indexOf(p.feu) !== -1 && entierPositif(p.ilYaJours) &&
      !!p.chiffres && typeof p.chiffres === 'object' &&
      CHIFFRES.every(function (c) { return entierPositif(p.chiffres[c]); });
  }

  // Les posts d'exemple invalides sont écartés, un seul mauvais post ne vide pas le comptoir.
  function chargerPosts() {
    return lireJson('/data/posts.json').then(function (p) {
      if (!Array.isArray(p)) throw new Error('posts invalides');
      return p.filter(postExempleValide);
    });
  }

  /* LinkedIn : les fonctions serveur /api/linkedin/* gardent le jeton (cookie HttpOnly) ;
     la page ne voit que l'état de la connexion, le profil et les chiffres. */
  function reponseJson(res) {
    return res.json().catch(function () { return {}; }).then(function (j) {
      if (!res.ok) { var e = new Error(j.erreur || 'HTTP ' + res.status); e.code = j.erreur || 'reseau'; throw e; }
      return j;
    });
  }

  // Pas de fonction serveur (site statique, autre serveur) : 404, on dit « non configuré ».
  // urns : posts publiés depuis le fournil dont on veut les chiffres.
  function lireLinkedIn(urns) {
    var q = urns && urns.length ? '?posts=' + encodeURIComponent(urns.join(',')) : '';
    return fetch('/api/linkedin/session' + q, { credentials: 'same-origin', headers: { Accept: 'application/json' } }).then(function (res) {
      if (res.status === 404) return { configure: false, connecte: false };
      return reponseJson(res);
    });
  }

  function exempleLinkedIn() { return lireJson('/data/linkedin.json'); }

  function publierLinkedIn(texte, visibilite, image) {
    return fetch('/api/linkedin/publier', {
      method: 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ texte: texte, visibilite: visibilite, image: image ? { donnees: image.dataUrl, alt: image.alt } : undefined })
    }).then(reponseJson);
  }

  // Vrais chiffres des derniers posts via Apify (fonction serveur : le jeton Apify n'arrive jamais ici).
  function chiffresApify(profil) {
    return fetch('/api/linkedin/apify', {
      method: 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ profil: profil })
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (j) {
        if (!res.ok) { var e = new Error(j.erreur || 'HTTP ' + res.status); e.code = res.status === 404 ? 'apify-non-configure' : j.erreur || 'reseau'; e.reessayerDans = Number(j.reessayerDans) || 0; throw e; }
        return j;
      });
    });
  }

  function deconnecterLinkedIn() {
    return fetch('/api/linkedin/deconnexion', { method: 'POST', credentials: 'same-origin' }).then(reponseJson);
  }

  var Api = { estReponseValide: estReponseValide, postExempleValide: postExempleValide, chargerFournee: chargerFournee, chargerReleve: chargerReleve, fusionnerReleve: fusionnerReleve, chargerFourneeReelle: chargerFourneeReelle, requeteFournee: requeteFournee, chargerPosts: chargerPosts,
    lireLinkedIn: lireLinkedIn, exempleLinkedIn: exempleLinkedIn, publierLinkedIn: publierLinkedIn, deconnecterLinkedIn: deconnecterLinkedIn, chiffresApify: chiffresApify };

  if (typeof module === 'object' && module.exports) module.exports = Api;
  else root.Api = Api;
})(this);
