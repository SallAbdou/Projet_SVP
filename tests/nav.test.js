const test = require('node:test');
const assert = require('node:assert/strict');
const N = require('../nav.js');
const base = { page: 'fournee', lang: 'fr', compteurGardeManger: 0, prenom: 'Léa' };
const html = o => N.html(Object.assign({}, base, o));

test('les 5 liens sont présents', () => {
  const h = html({});
  for (const href of ['href="/comptoir"', 'href="/fournee"', 'href="/fournil"', 'href="/garde-manger"', 'href="/profil"']) assert.ok(h.includes(href), href);
  assert.ok(!h.includes('href="/"'));
  assert.ok(!h.includes('/preferences'));
});

test('utilisatrice connectée : prénom, initiale et déconnexion', () => {
  const h = html({ prenom: 'Sam' });
  assert.ok(h.includes('>Sam<'));
  assert.ok(h.includes('>S<'));
  assert.ok(/<button type="button"[^>]*data-focus="logout"[^>]*>[^<]*Se déconnecter/.test(h));
  assert.ok(/data-focus="logout"[^>]*>[^<]*Log out/.test(html({ lang: 'en' })));
});

test('aria-current seulement sur la page courante', () => {
  const h = html({ page: 'fournil' });
  assert.equal(h.split('aria-current="page"').length - 1, 1);
  assert.ok(/<a href="\/fournil" aria-current="page"/.test(h));
});

test('compteur du garde-manger', () => {
  assert.ok(!html({ compteurGardeManger: 0 }).includes('data-compteur'));
  assert.ok(/data-compteur[^>]*>3</.test(html({ compteurGardeManger: 3 })));
  // Lot 24 (m3) : pas d'aria-label sur un span sans rôle ; chiffre masqué, texte lu à la place.
  assert.ok(/data-compteur aria-hidden="true"[^>]*>1</.test(html({ compteurGardeManger: 1 })));
  assert.ok(html({ compteurGardeManger: 1 }).includes('<span class="pq-sr">, 1 article mis de côté</span>'));
  assert.ok(!/data-compteur[^>]*aria-label/.test(html({ compteurGardeManger: 2 })));
  assert.ok(html({ compteurGardeManger: 3 }).includes('<span class="pq-sr">, 3 articles mis de côté</span>'));
});

test('prénom échappé', () => {
  const h = html({ prenom: '<b>"Léa" & co</b>' });
  assert.ok(h.includes('&lt;b&gt;&quot;Léa&quot; &amp; co&lt;/b&gt;'));
  assert.ok(!h.includes('<b>"Léa"'));
});

test('libellés et boutons de langue', () => {
  const fr = html({});
  assert.ok(fr.includes('Le comptoir') && fr.includes('Mon profil'));
  assert.ok(/data-focus="lang-fr"[^>]*aria-pressed="true"/.test(fr));
  assert.ok(/data-focus="lang-en"[^>]*aria-pressed="false"/.test(fr));
  const en = html({ lang: 'en' });
  assert.ok(en.includes('The counter') && en.includes('My profile'));
  assert.ok(/data-focus="lang-en"[^>]*aria-pressed="true"/.test(en));
});

test('bouton menu mobile : disclosure fermée par défaut', () => {
  const h = html({});
  assert.ok(/<button type="button"[^>]*data-nav-menu[^>]*aria-expanded="false"/.test(h));
  assert.ok(/data-nav-menu[^>]*aria-controls="pq-nav-panneau"/.test(h));
  assert.ok(/data-nav-menu[^>]*data-focus="nav-menu"/.test(h));
  assert.ok(/data-nav-menu[^>]*>[\s\S]*?Menu[\s\S]*?<\/button>/.test(h));
  assert.ok(!h.includes('data-ouvert'));
});

test('bouton menu ouvert', () => {
  const h = html({ ouvert: true });
  assert.ok(/data-nav-menu[^>]*aria-expanded="true"/.test(h));
  assert.ok(h.includes('data-ouvert'));
});

test('liens, langue et déconnexion dans le panneau, prénom dans la barre', () => {
  const h = html({ prenom: 'Sam' });
  const i = h.indexOf('id="pq-nav-panneau"');
  assert.ok(i > 0);
  const barre = h.slice(0, i);
  const panneau = h.slice(i);
  for (const x of ['href="/comptoir"', 'data-lang="en"', 'data-logout']) assert.ok(panneau.includes(x), x);
  assert.ok(/class="pq-nav-prenom"[^>]*>Sam</.test(barre));
});

test('accroche sous le logo : « L’actu IA, pétrie pour toi. »', () => {
  assert.ok(html({}).includes('>L’actu IA, pétrie pour toi.<'));
  assert.ok(html({ lang: 'en' }).includes('>AI news, kneaded for you.<'));
  assert.ok(!html({}).includes('On pétrit'));
});

test('icône flamme pour la fournée du jour, même taille que les autres', () => {
  const lien = html({}).split('<a href="/fournee"')[1].split('</a>')[0];
  assert.match(lien, /<svg width="18" height="18"[^>]*data-icone="flamme"[^>]*stroke-width="2"/);
});

test('bloc marque (logo, accroche) centré dans la colonne, à gauche dans la barre mobile', () => {
  const src = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'nav.js'), 'utf8');
  assert.doesNotMatch(html({}), /pq-nav-nom/);
  // Le logo image reste en secours si parcours.js manque (recadrage conservé).
  assert.match(src, /'\.pq-nav-tete\{[^}]*justify-content:center/);
  assert.match(src, /'\.pq-nav-marque\{[^}]*align-items:center[^}]*text-align:center/);
  // Recadrage CSS sur la carte crème, comme dans l'en-tête public (parcours.css).
  assert.match(src, /'\.pq-nav-logo\{[^}]*overflow:hidden[^}]*width:100%[^}]*max-width:214px[^}]*aspect-ratio:1658\/720[^}]*border-radius:4\.9%\/11\.25%/);
  assert.match(src, /'\.pq-nav-logo img\{[^}]*width:calc\(100% \* 1774 \/ 1658\)[^}]*margin:calc\(-100% \* 82 \/ 1658\) 0 0 calc\(-100% \* 57 \/ 1658\)/);
  assert.match(src, /@media \(max-width:899\.98px\)\{'[\s\S]*'\.pq-nav-tete\{justify-content:flex-start\}'[\s\S]*'\.pq-nav-marque\{align-items:flex-start;text-align:left\}'/);
  assert.match(src, /@media \(max-width:899\.98px\)\{'[\s\S]*'\.pq-nav-logo\{width:auto;height:36px/);
});
test('toutes les pages : logo de l’accueil (Miette + « Ton pAIn quotidien »), sans lien, au-dessus de l’accroche', () => {
  const fs = require('node:fs'), path = require('node:path');
  const P = require('../parcours.js');
  for (const page of ['comptoir', 'fournee', 'fournil', 'garde-manger', 'profil', 'vitrine']) {
    for (const lang of ['fr', 'en']) {
      const h = html({ page, lang });
      assert.ok(h.includes('<div class="pq-nav-marque" style="display:flex;flex-direction:column;gap:6px;min-width:0"><span class="logo pq-nav-logo-pop" role="img" aria-label="Ton pAIn quotidien">' + P.logoHtml() + '</span><span class="pq-nav-tagline"'), page + ' ' + lang);
      assert.ok(!h.includes('logo-votre-pain-quotidien.webp'), page + ' ' + lang);
    }
    // parcours.js (qui porte le logo) est chargé avant nav.js.
    const fichier = fs.readFileSync(path.join(__dirname, '..', page + '.html'), 'utf8');
    assert.ok(fichier.indexOf('<script src="/parcours.js">') > -1 && fichier.indexOf('<script src="/parcours.js">') < fichier.indexOf('<script src="/nav.js">'), page);
  }
});
