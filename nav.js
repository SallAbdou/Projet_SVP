/* Nav latérale commune à toutes les pages de l'application.
   Nav.html() produit le contenu (logique pure, testée) ; dans le navigateur, nav.js remplit
   l'élément [data-nav data-page="…"] après chaque rendu (événement « pq:rendu » de boot.js). */
(function (root) {
  var TEXTES = {
    fr: {
      tagline: 'L’actu IA, pétrie pour toi.', logoAlt: 'Votre pAIn quotidien', logoPopAlt: 'Ton pAIn quotidien', langLabel: 'Langue', role: 'Consultante IA · solopreneuse',
      liens: { comptoir: 'Le comptoir', fournee: 'La fournée du jour', fournil: 'Le fournil', 'garde-manger': 'Le garde-manger', vitrine: 'La vitrine', profil: 'Mon profil' },
      compteur: ['article mis de côté', 'articles mis de côté'], logout: 'Se déconnecter', menu: 'Menu',
      titreLien: 'Ton titre, voir ta vitrine'
    },
    en: {
      tagline: 'AI news, kneaded for you.', logoAlt: 'Votre pAIn quotidien', logoPopAlt: 'Ton pAIn quotidien', langLabel: 'Language', role: 'AI consultant · solopreneur',
      liens: { comptoir: 'The counter', fournee: 'Today’s batch', fournil: 'The kitchen', 'garde-manger': 'The pantry', vitrine: 'The showcase', profil: 'My profile' },
      compteur: ['saved article', 'saved articles'], logout: 'Log out', menu: 'Menu',
      titreLien: 'Your title, see your showcase'
    }
  };

  var PAGES = [
    { id: 'comptoir', href: '/comptoir', icone: '<path d="M3 10h18v10H3z"></path><path d="M5 10l2-5h10l2 5"></path>' },
    { id: 'fournee', href: '/fournee', nom: 'flamme', icone: '<path d="M12 3c.6 3.4 5 5.6 5 10.5a5 5 0 0 1-10 0c0-2.4 1.3-3.9 2.6-5.1.3 1.7 1.2 2.8 2.3 3.1C11.3 9 11 6 12 3z"></path>' },
    { id: 'fournil', href: '/fournil', icone: '<rect x="3" y="4" width="18" height="16" rx="3"></rect><rect x="7" y="9" width="10" height="7" rx="2"></rect>' },
    { id: 'garde-manger', href: '/garde-manger', icone: '<path d="M6 3h12v18l-6-4-6 4z"></path>' },
    // Lot 35 : seulement quand le jeu est actif (o.vitrine), ou sur la page elle-même.
    { id: 'vitrine', href: '/vitrine', jeu: true, icone: '<circle cx="12" cy="9" r="5"></circle><path d="M9 13.5L7.5 21l4.5-2.5 4.5 2.5-1.5-7.5"></path>' },
    { id: 'profil', href: '/profil', icone: '<circle cx="12" cy="8" r="4"></circle><path d="M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8"></path>' }
  ];

  var LIEN = 'display:flex;align-items:center;gap:10px;min-height:44px;padding:0 12px;border-radius:10px;color:var(--texte-2);text-decoration:none';
  var LIEN_ACTIF = 'display:flex;align-items:center;gap:10px;min-height:44px;padding:0 12px;border-radius:10px;background:var(--creme);color:var(--brun-fonce);font-weight:700;text-decoration:none;box-shadow:inset 3px 0 0 var(--braise),inset 0 0 0 1px var(--bord)';
  var LANG_ON = 'min-height:44px;min-width:52px;padding:0 14px;border-radius:999px;border:0;background:var(--braise);color:var(--sur-plein);font:inherit;font-weight:700;cursor:pointer';
  var LANG_OFF = 'min-height:44px;min-width:52px;padding:0 14px;border-radius:999px;border:0;background:transparent;color:var(--brun-fonce);font:inherit;font-weight:600;cursor:pointer';

  var DECO = 'min-height:44px;padding:0 14px;border-radius:10px;border:1px solid var(--bord-fort);background:transparent;color:var(--brun-fonce);font:inherit;font-weight:600;cursor:pointer;align-self:flex-start';

  // Lot 26 : lien discret vers la déclaration d'accessibilité, sous « Se déconnecter ».

  function esc(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }

  // Logo de l'accueil (Miette + « Ton pAIn quotidien », parcours.js) ; logo image si parcours.js manque.
  var Parcours = typeof module === 'object' && module.exports ? require('./parcours.js') : root.Parcours;

  function html(o) {
    var t = TEXTES[o.lang === 'en' ? 'en' : 'fr'];
    var liens = PAGES.filter(function (p) { return !p.jeu || o.vitrine || p.id === o.page; }).map(function (p) {
      var actif = p.id === o.page;
      var compteur = p.id === 'garde-manger' && o.compteurGardeManger > 0
        ? '<span data-compteur aria-hidden="true" style="margin-left:auto;font-size:12px;font-weight:700;padding:1px 8px;border-radius:999px;background:var(--miel);color:var(--brun-fonce)">' + o.compteurGardeManger + '</span>' +
          '<span class="pq-sr">, ' + esc(o.compteurGardeManger + ' ' + t.compteur[o.compteurGardeManger > 1 ? 1 : 0]) + '</span>'
        : '';
      return '<a href="' + p.href + '"' + (actif ? ' aria-current="page"' : '') + ' style="' + (actif ? LIEN_ACTIF : LIEN) + '">' +
        '<svg width="18" height="18"' + (p.nom ? ' data-icone="' + p.nom + '"' : '') + ' viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + p.icone + '</svg>' +
        esc(t.liens[p.id]) + compteur + '</a>';
    }).join('');
    var fr = o.lang !== 'en';
    var prenom = o.prenom || '';
    var role = o.role != null ? o.role : t.role;
    // Lot 35 : le titre choisi dans la vitrine remplace le métier sous le prénom ; c'est un lien vers la vitrine.
    var sousPrenom = o.titre
      ? '<a href="/vitrine" data-nav-titre aria-label="' + esc(o.titre + ', ' + t.titreLien) + '" style="display:inline-block;align-self:flex-start;max-width:100%;padding:4px 9px;border-radius:8px;background:var(--croute);color:var(--chaud-texte);font-size:11px;font-weight:700;line-height:1.3;text-decoration:none"><span aria-hidden="true">★ </span>' + esc(o.titre) + '</a>'
      : '<span style="font-size:12px;color:var(--doux)">' + esc(role) + '</span>';
    return '<div class="pq-nav"' + (o.ouvert ? ' data-ouvert' : '') + '>' +
      '<div class="pq-nav-tete">' +
      '<div class="pq-nav-marque" style="display:flex;flex-direction:column;gap:6px;min-width:0">' +
      (Parcours && Parcours.logoHtml
        ? '<span class="logo pq-nav-logo-pop" role="img" aria-label="' + esc(t.logoPopAlt) + '">' + Parcours.logoHtml() + '</span>'
        : '<span class="pq-nav-logo"><img src="/assets/logo-votre-pain-quotidien.webp" width="1774" height="887" alt="' + esc(t.logoAlt) + '"></span>') +
      '<span class="pq-nav-tagline" style="font-size:13px;color:var(--doux)">' + esc(t.tagline) + '</span></div>' +
      '<span class="pq-nav-prenom">' + esc(prenom) + '</span>' +
      '<button type="button" class="pq-nav-menu" data-nav-menu data-focus="nav-menu" aria-expanded="' + !!o.ouvert + '" aria-controls="pq-nav-panneau">' +
      '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"></path></svg>' + esc(t.menu) + '</button>' +
      '</div>' +
      '<div id="pq-nav-panneau" class="pq-nav-panneau">' +
      '<div data-nav-liens style="display:flex;flex-direction:column;gap:4px">' + liens + '</div>' +
      '<div style="margin-top:auto;display:flex;flex-direction:column;gap:14px">' +
      '<div role="group" aria-label="' + esc(t.langLabel) + '" style="display:flex;gap:4px;padding:4px;border-radius:999px;background:var(--miel);align-self:flex-start">' +
      '<button type="button" data-lang="fr" data-focus="lang-fr" aria-pressed="' + fr + '" style="' + (fr ? LANG_ON : LANG_OFF) + '">FR</button>' +
      '<button type="button" data-lang="en" data-focus="lang-en" aria-pressed="' + !fr + '" style="' + (fr ? LANG_OFF : LANG_ON) + '">EN</button></div>' +
      '<div style="border-top:1px solid var(--bord);padding-top:14px;display:flex;align-items:center;gap:10px">' +
      '<span aria-hidden="true" style="width:36px;height:36px;border-radius:50%;background:var(--brun);color:var(--sur-plein);display:inline-flex;align-items:center;justify-content:center;font-weight:700">' + esc(prenom.charAt(0)) + '</span>' +
      '<div style="display:flex;flex-direction:column;align-items:flex-start;min-width:0"><span style="font-weight:700;font-size:14px">' + esc(prenom) + '</span>' + (o.titre ? '' : sousPrenom) + '</div></div>' + (o.titre ? sousPrenom : '') +
      '<button type="button" data-logout data-focus="logout" style="' + DECO + '">' + esc(t.logout) + '</button></div></div></div>';
  }

  // Sous 900 px, la nav latérale devient une barre en haut avec un bouton Menu (modèle disclosure).
  var CSS = '.pq-nav{display:flex;flex-direction:column;gap:26px;flex:1 1 auto}' +
    // Bloc marque (logo image du lot 41, accroche) centré dans la colonne latérale ; à gauche dans la barre mobile.
    '.pq-nav-tete{display:flex;align-items:center;justify-content:center;gap:10px}' +
    '.pq-nav-marque{align-items:center;text-align:center;width:100%}' +
    // Logo recadré sur sa carte crème (sans la marge presque blanche de l'image), comme dans parcours.css.
    '.pq-nav-logo{display:block;overflow:hidden;width:100%;max-width:214px;aspect-ratio:1658/720;border-radius:4.9%/11.25%}' +
    // Logo de l'accueil (logo.css : Miette animée, « pAIn » glacé) : le nom passe sur deux lignes dans la colonne.
    '.pq-nav-logo-pop{display:flex;align-items:center;justify-content:center;gap:10px;align-self:stretch;min-height:44px;color:var(--texte)}' +
    '.pq-nav-logo-pop .logo-miette{width:58px}' +
    '.pq-nav-logo-pop .logo-marque{font-size:24px;line-height:1.05;white-space:normal;text-align:left}' +
    '.pq-nav-logo img{display:block;width:calc(100% * 1774 / 1658);max-width:none;height:auto;margin:calc(-100% * 82 / 1658) 0 0 calc(-100% * 57 / 1658)}' +
    '.pq-nav-menu,.pq-nav-prenom{display:none}' +
    '.pq-nav-panneau{display:flex;flex-direction:column;gap:26px;flex:1 1 auto}' +
    '[data-nav] a:focus-visible,[data-nav] button:focus-visible{outline:3px solid var(--braise);outline-offset:2px}' +
    '@media (max-width:899.98px){' +
    // Barre collante : le défilement vers un élément focalisé s'arrête sous elle (WCAG 2.4.11).
    'html{scroll-padding-top:var(--pq-barre-nav)}' +
    '[data-nav]{position:sticky;top:0;z-index:40;flex:1 1 100%!important;padding:10px 16px!important;border-right:0!important;border-bottom:1px solid var(--bord);gap:0!important}' +
    '.pq-nav{gap:0;position:relative}' +
    '.pq-nav-tete{justify-content:flex-start}' +
    '.pq-nav-marque{align-items:flex-start;text-align:left}' +
    '.pq-nav-tagline{display:none}' +
    '.pq-nav-logo{width:auto;height:36px;max-width:none}' +
    '.pq-nav-logo-pop{align-self:auto;min-height:36px;gap:8px}' +
    '.pq-nav-logo-pop .logo-miette{width:38px}' +
    '.pq-nav-logo-pop .logo-marque{font-size:18px;white-space:nowrap}' +
    '.pq-nav-marque{width:auto;flex:none}' +
    '.pq-nav-prenom{display:block;margin-left:auto;flex:0 1 auto;max-width:30%;font-weight:700;font-size:14px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}' +
    '.pq-nav-menu{display:inline-flex;align-items:center;gap:6px;flex:none;min-height:44px;padding:0 14px;border-radius:999px;border:1px solid var(--bord-fort);background:var(--creme);color:var(--brun-fonce);font:inherit;font-weight:700;cursor:pointer}' +
    '.pq-nav-panneau{display:none;position:absolute;left:-16px;right:-16px;top:calc(100% + 10px);padding:16px;background:var(--sable);border-bottom:1px solid var(--bord);box-shadow:var(--ombre-2);max-height:calc(100vh - 64px);overflow:auto;gap:18px}' +
    '.pq-nav[data-ouvert] .pq-nav-panneau{display:flex}}';

  var ouvert = false;

  function navCourante() { return document.querySelector('[data-nav]'); }

  function basculer(etat, rendreFocus) {
    ouvert = etat;
    var nav = navCourante();
    if (!nav) return;
    var boite = nav.querySelector('.pq-nav');
    var bouton = nav.querySelector('[data-nav-menu]');
    if (boite) { if (etat) boite.setAttribute('data-ouvert', ''); else boite.removeAttribute('data-ouvert'); }
    if (bouton) {
      bouton.setAttribute('aria-expanded', String(etat));
      if (rendreFocus) bouton.focus();
    }
  }

  function monter(e) {
    var rootEl = e.detail && e.detail.root;
    var nav = rootEl && rootEl.querySelector('[data-nav]');
    if (!nav) return;
    var compteur = 0;
    try { compteur = root.Store.charger(window.localStorage).sauves.length; } catch (err) {}
    var u = null;
    try { u = root.Auth.utilisateurCourant(); } catch (err) {}
    // Lot 35 : jeu actif → entrée Vitrine et titre affiché ; jeu coupé ou jeu.js absent → le métier, comme avant.
    var vitrine = false, titre = '';
    try {
      var cle = root.Jeu.cleDuCompte(u);
      var compte = root.Jeu.lireCompte(window.localStorage, cle, new Date());
      vitrine = !!cle && compte.actif;
      titre = vitrine ? root.Jeu.titreAffiche(compte, e.detail.lang) : '';
    } catch (err) {}
    nav.innerHTML = html({
      page: nav.getAttribute('data-page'), lang: e.detail.lang, compteurGardeManger: compteur,
      prenom: u ? u.prenom : '', role: u ? u.profil.metiers.join(', ') : '', ouvert: ouvert, vitrine: vitrine, titre: titre
    });
    nav.querySelector('[data-nav-menu]').addEventListener('click', function () { basculer(!ouvert, false); });
    nav.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape' && ouvert) { ev.preventDefault(); basculer(false, true); }
    });
    nav.addEventListener('focusout', function (ev) {
      if (ouvert && ev.relatedTarget && !nav.contains(ev.relatedTarget)) basculer(false, false);
    });
    nav.querySelectorAll('[data-lang]').forEach(function (b) {
      b.addEventListener('click', function () { root.__app.setState({ lang: b.getAttribute('data-lang') }); });
    });
    var sortie = nav.querySelector('[data-logout]');
    if (sortie) sortie.addEventListener('click', function () {
      try { root.Auth.seDeconnecter(); } catch (err) {}
      root.location.href = '/';
    });
  }

  var Nav = { html: html };
  // Lot 28 : la visite guidée ouvre puis referme le menu mobile pour son étape « menu ».
  Nav.ouvrirMenu = function (etat) { basculer(!!etat, false); };
  if (typeof module === 'object' && module.exports) module.exports = Nav;
  else {
    root.Nav = Nav;
    var style = document.createElement('style');
    style.textContent = CSS;
    document.head.appendChild(style);
    document.addEventListener('pq:rendu', monter);
    // Clic hors de la nav : le panneau se ferme.
    document.addEventListener('click', function (ev) {
      var nav = navCourante();
      // Cible retirée du document par un rendu (bouton de langue) : ce n'est pas un clic extérieur.
      if (ouvert && nav && document.contains(ev.target) && !nav.contains(ev.target)) basculer(false, false);
    });
  }
})(this);
