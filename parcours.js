/* En-tête commun des écrans du parcours d'entrée (logo, langue, lien de connexion optionnel).
   enteteHtml() est pur et testé ; dans le navigateur, remplit [data-entete] après chaque rendu
   (événement « pq:rendu » de boot.js). Attribut data-connexion : affiche « Se connecter ».
   piedHtml() remplit de même [data-pied] : liens Confidentialité et Accessibilité (lot 26). */
(function (root) {
  var TEXTES = {
    fr: { langue: 'Langue', accueil: 'Ton pAIn quotidien, accueil', logoAlt: 'Votre pAIn quotidien', connexion: 'Se connecter', confidentialite: 'Confidentialité', accessibilite: 'Accessibilité',
      adieu: 'Ton compte a bien été supprimé, ainsi que tes données dans ce navigateur. À bientôt peut-être !' },
    en: { langue: 'Language', accueil: 'Ton pAIn quotidien, home', logoAlt: 'Votre pAIn quotidien', connexion: 'Log in', confidentialite: 'Privacy', accessibilite: 'Accessibility',
      adieu: 'Your account has been deleted, along with your data in this browser. Hope to see you again!' }
  };

  var LIENS_PIED = [{ id: 'confidentialite', href: '/confidentialite' }, { id: 'accessibilite', href: '/accessibilite' }];

  // Liens du pied de page ; o.chemin (location.pathname) marque la page courante (aria-current).
  function piedHtml(o) {
    var t = TEXTES[o.lang === 'en' ? 'en' : 'fr'];
    var chemin = String(o.chemin || '').replace(/\.html$/, '').replace(/\/+$/, '');
    return LIENS_PIED.map(function (l) {
      return '<a href="' + l.href + '"' + (chemin === l.href ? ' aria-current="page"' : '') + '>' + esc(t[l.id]) + '</a>';
    }).join('');
  }

  function esc(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }

  // Lot 41 : après « Supprimer mon compte », message affiché une fois sous l'en-tête (accueil).
  function adieuHtml(lang) { return '<p class="adieu" role="status">' + esc(TEXTES[lang === 'en' ? 'en' : 'fr'].adieu) + '</p>'; }
  var adieu = false, adieuDit = false;
  try { if (root.sessionStorage && root.sessionStorage.getItem('pq-adieu')) { adieu = true; root.sessionStorage.removeItem('pq-adieu'); } } catch (err) {}

  // Logo : Miette de l'accueil (bras et jambes fins à l'encre) qui saute et fait coucou, puis le nom
  // sur une ligne en Sniglet, « pAIn » glacé comme le « tout chaud. » de l'accueil. Le nom accessible vient de
  // l'aria-label du lien. Animation en CSS (pop.css, classes lg-anime) ; en mode accessibilité, seulement au survol ou au focus.
  // Debout, Miette saute en baskets (vues de profil, bout vers l'extérieur, semelle orange).
  // Pose assise (classes lg-assise, visibles sous html[data-miette="assise"]) : bras au repos, yeux fermés, « z »,
  // jambes au trait comme les bras, et les mêmes baskets vues par en dessous (semelles orange rainurées).
  var SEMELLE = function (cx, rot) {
    return '<g transform="rotate(' + rot + ' ' + cx + ' 103)">' +
      '<path class="lg-basket" d="M' + cx + ' 89c6 0 10 4 10 10c0 4-2 6-2 9c0 5-3 9-8 9s-8-4-8-9c0-3-2-5-2-9c0-6 4-10 10-10z"></path>' +
      '<path class="lg-semelle-dessous" d="M' + cx + ' 92c4 0 7 3 7 7c0 3-2 5-2 8c0 4-2 7-5 7s-5-3-5-7c0-3-2-5-2-8c0-4 3-7 7-7z"></path>' +
      '<path class="lg-rainures" d="M' + (cx - 5) + ' 97h10M' + (cx - 5.5) + ' 101h11M' + (cx - 3.5) + ' 108h7M' + (cx - 3) + ' 111.5h6"></path></g>';
  };
  var LOGO = '<svg class="logo-miette" viewBox="0 22 124 98" aria-hidden="true" focusable="false">' +
    '<ellipse class="lg-ombre lg-anime" cx="60" cy="114" rx="30" ry="4"></ellipse>' +
    '<g class="lg-saut lg-anime">' +
    '<path class="lg-membre lg-jambes" d="M46 100v7M74 100v7"></path>' +
    '<g class="lg-baskets">' +
    '<path class="lg-basket" d="M51 106H44C40 106 36 109 34 112C33 114 34 116 36 116H51C52 116 52 115 52 114V107C52 106.4 51.6 106 51 106ZM69 106H76C80 106 84 109 86 112C87 114 86 116 84 116H69C68 116 68 115 68 114V107C68 106.4 68.4 106 69 106Z"></path>' +
    '<path class="lg-semelle" d="M51 116H36M69 116H84"></path>' +
    '<path class="lg-lacets" d="M45 108.5l-2 2.4M42 108.5l-2 2.4M75 108.5l2 2.4M78 108.5l2 2.4"></path>' +
    '</g>' +
    '<path class="lg-membre lg-bras-d lg-anime" d="M105 80c8-1 13-9 13-20"></path>' +
    '<path class="lg-membre lg-bras-g lg-anime" d="M14 76c-9-3-13-12-9-20"></path>' +
    '<path class="lg-membre lg-assise" d="M16 86c-6 2-9 8-8 14M104 86c6 2 9 8 8 14"></path>' +
    '<path class="lg-mie" d="M14 78c0-30 20-52 46-52s46 22 46 52c0 14-10 22-24 22H38c-14 0-24-8-24-22z"></path>' +
    '<path class="lg-grigne" d="M40 42l8 12M58 36l8 12M76 42l8 12"></path>' +
    '<g class="lg-oeil lg-anime"><circle class="lg-trait" cx="48" cy="74" r="5"></circle><circle class="lg-reflet" cx="49.8" cy="72.2" r="1.6"></circle></g>' +
    '<g class="lg-oeil lg-anime"><circle class="lg-trait" cx="72" cy="74" r="5"></circle><circle class="lg-reflet" cx="73.8" cy="72.2" r="1.6"></circle></g>' +
    '<path class="lg-dort lg-assise" d="M42 74q6 5 12 0M66 74q6 5 12 0"></path>' +
    '<path class="lg-sourire" d="M51 84q9 8 18 0"></path>' +
    '<circle class="lg-joue" cx="38" cy="85" r="5.5"></circle><circle class="lg-joue" cx="82" cy="85" r="5.5"></circle>' +
    '<text class="lg-z lg-assise" x="100" y="42">z</text><text class="lg-z lg-z2 lg-assise" x="111" y="30">z</text>' +
    '</g>' +
    '<path class="lg-membre lg-assise" d="M54 102c-7 3-12 6-18 10M66 102c7 3 12 6 18 10"></path>' +
    '<g class="lg-assise">' + SEMELLE(32, -10) + SEMELLE(88, 10) + '</g>' +
    '</svg>' +
    '<span class="logo-marque">Ton <span class="logo-pain">p<span class="logo-ia">AI</span>n</span> quotidien</span>';

  function enteteHtml(o) {
    var lang = o.lang === 'en' ? 'en' : 'fr';
    var t = TEXTES[lang];
    return '<a class="logo" href="/" aria-label="' + esc(t.accueil) + '">' +
      LOGO + '</a>' +
      '<div class="entete-droite">' +
      (o.qr ? '<button type="button" class="entete-qr" data-qr-ouvrir aria-haspopup="dialog" data-focus="entete-qr">' +
        '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1"></rect><rect x="14" y="3" width="7" height="7" rx="1"></rect><rect x="3" y="14" width="7" height="7" rx="1"></rect><path d="M14 14h3v3h-3zM18 18h3v3h-3zM14 20h1M20 14h1"></path></svg>' +
        '<span class="entete-qr-texte">QR code</span></button>' : '') +
      (o.connexion ? '<a class="lien" href="/connexion" data-focus="entete-connexion">' + esc(t.connexion) + '</a>' : '') +
      '<div class="langues" role="group" aria-label="' + esc(t.langue) + '">' +
      '<button type="button" data-lang="fr" data-focus="lang-fr" aria-pressed="' + (lang === 'fr') + '">FR</button>' +
      '<button type="button" data-lang="en" data-focus="lang-en" aria-pressed="' + (lang === 'en') + '">EN</button>' +
      '</div></div>';
  }

  function monter(e) {
    var rootEl = e.detail && e.detail.root;
    var pied = rootEl && rootEl.querySelector('[data-pied]');
    if (pied) pied.innerHTML = piedHtml({ lang: e.detail.lang, chemin: root.location && root.location.pathname });
    var el = rootEl && rootEl.querySelector('[data-entete]');
    if (!el) return;
    el.innerHTML = enteteHtml({ lang: e.detail.lang, connexion: el.hasAttribute('data-connexion'), qr: el.hasAttribute('data-qr') });
    if (adieu) {
      el.insertAdjacentHTML('afterend', adieuHtml(e.detail.lang));
      // Premier rendu : boot.js n'annonce pas l'état initial, on passe donc par son relais une fois.
      if (!adieuDit && root.annoncer) { adieuDit = true; root.annoncer(TEXTES[e.detail.lang === 'en' ? 'en' : 'fr'].adieu); }
    }
    var qr = el.querySelector('[data-qr-ouvrir]');
    if (qr) qr.addEventListener('click', function () { if (root.__app && root.__app.ouvrirQr) root.__app.ouvrirQr(); });
    el.querySelectorAll('[data-lang]').forEach(function (b) {
      b.addEventListener('click', function () { root.__app.setState({ lang: b.getAttribute('data-lang') }); });
    });
  }

  // Focus déplacé par une page (champ en erreur, titre d'étape) : curseur placé en fin de saisie.
  function focaliser(el) {
    if (!el) return;
    el.focus();
    try { if (typeof el.value === 'string' && el.setSelectionRange) el.setSelectionRange(el.value.length, el.value.length); } catch (err) {}
  }

  function focalisables(el) {
    return Array.prototype.filter.call(el.querySelectorAll('a[href],button'), function (x) { return x.offsetParent !== null; });
  }

  // Fenêtre modale (onKeydown de la boîte) : Tab et Maj+Tab bouclent dans la boîte, Échap ferme.
  function clavierModale(e, fermer) {
    if (e.key === 'Escape') { e.preventDefault(); fermer(); return; }
    if (e.key !== 'Tab') return;
    var els = focalisables(e.currentTarget);
    if (!els.length) return;
    var premier = els[0], dernier = els[els.length - 1];
    if (e.shiftKey && document.activeElement === premier) { e.preventDefault(); dernier.focus(); }
    else if (!e.shiftKey && document.activeElement === dernier) { e.preventDefault(); premier.focus(); }
  }

  // Miette du logo s'assoit au bout d'une minute, seulement si les animations tournent (même règle que pop.css :
  // « on » choisi, ou rien de coupé et pas de réduction demandée par le système).
  var ASSISE_MS = 60000;
  function assiseAutorisee(animations, reduit) { return animations === 'on' || (animations !== 'off' && !reduit); }

  // État porté par <html data-miette="assise"> : il survit aux rendus qui remplacent le logo.
  // Clic sur le logo (en-tête ou colonne de navigation) quand elle est assise : elle se relève, sans changer de page.
  function veiller() {
    var html = document.documentElement, minuterie = null;
    function asseoir() {
      var reduit = !!(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches);
      if (assiseAutorisee(html.getAttribute('data-animations'), reduit)) html.setAttribute('data-miette', 'assise');
    }
    function relancer() { clearTimeout(minuterie); minuterie = setTimeout(asseoir, ASSISE_MS); }
    document.addEventListener('click', function (e) {
      var logo = e.target && e.target.closest && e.target.closest('.logo');
      if (!logo) return;
      if (html.getAttribute('data-miette') === 'assise') { e.preventDefault(); html.removeAttribute('data-miette'); }
      relancer();
    }, true);
    relancer();
  }

  var Parcours = { logoHtml: function () { return LOGO; }, assiseAutorisee: assiseAutorisee, ASSISE_MS: ASSISE_MS, enteteHtml: enteteHtml, adieuHtml: adieuHtml, piedHtml: piedHtml, focaliser: focaliser, focalisables: focalisables, clavierModale: clavierModale };
  if (typeof module === 'object' && module.exports) module.exports = Parcours;
  else {
    root.Parcours = Parcours;
    document.addEventListener('pq:rendu', monter);
    veiller();
  }
})(this);
