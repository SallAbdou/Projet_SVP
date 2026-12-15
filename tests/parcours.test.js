const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../parcours.js');

test('en-tête : logo vers l\'accueil et boutons de langue', () => {
  const fr = P.enteteHtml({ lang: 'fr' });
  assert.ok(fr.includes('href="/"'));
  assert.ok(fr.includes('aria-label="Langue"'));
  assert.ok(/data-lang="fr"[^>]*aria-pressed="true"/.test(fr));
  assert.ok(/data-lang="en"[^>]*aria-pressed="false"/.test(fr));
  const en = P.enteteHtml({ lang: 'en' });
  assert.ok(en.includes('aria-label="Language"'));
  assert.ok(/data-lang="en"[^>]*aria-pressed="true"/.test(en));
});

test('en-tête : lien de connexion optionnel', () => {
  assert.ok(!P.enteteHtml({ lang: 'fr' }).includes('/connexion'));
  assert.ok(/href="\/connexion"[^>]*>Se connecter</.test(P.enteteHtml({ lang: 'fr', connexion: true })));
  assert.ok(/href="\/connexion"[^>]*>Log in</.test(P.enteteHtml({ lang: 'en', connexion: true })));
});

test('en-tête : bouton QR code optionnel qui ouvre une fenêtre', () => {
  assert.ok(!P.enteteHtml({ lang: 'fr' }).includes('data-qr-ouvrir'));
  const fr = P.enteteHtml({ lang: 'fr', qr: true, connexion: true });
  assert.ok(/<button type="button"[^>]*data-qr-ouvrir[^>]*>/.test(fr));
  assert.ok(/data-qr-ouvrir[^>]*aria-haspopup="dialog"/.test(fr));
  assert.ok(/data-qr-ouvrir[^>]*data-focus="entete-qr"/.test(fr));
  assert.ok(/<svg[^>]*aria-hidden="true"/.test(fr.slice(fr.indexOf('data-qr-ouvrir'))));
  assert.ok(/<span class="entete-qr-texte">QR code<\/span>/.test(fr));
  assert.ok(fr.indexOf('data-qr-ouvrir') < fr.indexOf('/connexion'), 'le QR vient avant « Se connecter »');
  assert.ok(P.enteteHtml({ lang: 'en', qr: true }).includes('QR code'));
});

// Logo repris du site « Fournée pop » (styles dans logo.css) : logo dessiné : Miette seule, sans cadre, puis « Ton pAIn quotidien » sur une ligne,
// « pAIn » glacé comme le « tout chaud. » de l'accueil, « AI » en couleur.
test('en-tête : logo Miette + nom sur une ligne, nommé par le lien vers l’accueil', () => {
  for (const lang of ['fr', 'en']) {
    const h = P.enteteHtml({ lang });
    const lien = /<a class="logo" href="\/"[^>]*>([\s\S]*?)<\/a>/.exec(h);
    assert.ok(lien, lang);
    assert.match(lien[1], /^<svg class="logo-miette"[^>]*aria-hidden="true"[^>]*focusable="false">/);
    assert.match(lien[1], /class="lg-membre lg-bras-d lg-anime"/, 'bras qui fait coucou');
    assert.match(lien[1], /class="lg-membre lg-bras-g lg-anime"/, 'bras gauche levé');
    assert.doesNotMatch(lien[1], /lg-papier|lg-une|lg-lignes/, 'plus de journal');
    assert.doesNotMatch(lien[1], /<img/, 'Miette dessinée en SVG, pas en image');
    assert.match(lien[1], /<span class="logo-marque">Ton <span class="logo-pain">p<span class="logo-ia">AI<\/span>n<\/span> quotidien<\/span>$/);
    assert.doesNotMatch(h, /logo-cadre|logo-badge/, 'pas de cadre autour de Miette');
  }
  // Le nom accessible du lien reprend le texte visible du logo (WCAG 2.5.3).
  assert.match(P.enteteHtml({ lang: 'fr' }), /aria-label="Ton pAIn quotidien, accueil"/);
  assert.match(P.enteteHtml({ lang: 'en' }), /aria-label="Ton pAIn quotidien, home"/);
});

test('en-tête : Miette fixe en mode accessibilité, animée au survol ou au focus du logo', () => {
  const fs = require('node:fs'), path = require('node:path');
  const css = fs.readFileSync(path.join(__dirname, '..', 'logo.css'), 'utf8');
  assert.match(css, /\.lg-membre\{[^}]*stroke:var\(--encre\);stroke-width:5\.5/, 'bras et jambes fins comme la Miette de l’accueil');
  assert.match(css, /\.lg-anime\{animation:var\(--lg-anim\)\}/);
  assert.match(css, /html\[data-animations="off"\] \.logo:is\(:hover,:focus-visible\) \.lg-anime\{animation:var\(--lg-anim\)!important\}/);
  assert.match(css, /@media \(prefers-reduced-motion:reduce\)\{\s*html:not\(\[data-animations="on"\]\) \.logo:not\(:hover\):not\(:focus-visible\) \.lg-anime\{animation:none\}/);
});

test('logo : Miette s’assoit au bout d’une minute (animations actives), pieds visibles, un clic la relève', () => {
  const fs = require('node:fs'), path = require('node:path');
  assert.equal(P.ASSISE_MS, 60000);
  assert.equal(P.assiseAutorisee('on', true), true, 'animations choisies malgré le système');
  assert.equal(P.assiseAutorisee('off', false), false, 'mode accessibilité : elle reste debout');
  assert.equal(P.assiseAutorisee(null, true), false, 'réduction demandée par le système');
  assert.equal(P.assiseAutorisee(null, false), true);
  const logo = P.logoHtml();
  assert.match(logo, /class="lg-membre lg-assise"[^>]*><\/path><g class="lg-assise">(<g transform="rotate\([^"]+\)"><path class="lg-basket"[^>]*><\/path><path class="lg-semelle-dessous"[^>]*><\/path><path class="lg-rainures"[^>]*><\/path><\/g>){2}<\/g>/,
    'jambes au trait des bras, puis les deux semelles des baskets');
  assert.match(logo, /class="lg-dort lg-assise"/, 'yeux fermés');
  assert.doesNotMatch(logo, /<image/, 'tout en SVG, pas d’image');
  const css = fs.readFileSync(path.join(__dirname, '..', 'logo.css'), 'utf8');
  assert.match(css, /\.lg-assise\{display:none\}/);
  assert.match(css, /html\[data-miette="assise"\] \.lg-assise\{display:inline\}/);
  assert.match(css, /html\[data-miette="assise"\] :is\(\.lg-bras-g,\.lg-bras-d,\.lg-jambes,\.lg-baskets,\.lg-oeil\)\{display:none\}/);
});

test('logo : Miette saute en baskets à semelle orange, cachées quand elle est assise', () => {
  const fs = require('node:fs'), path = require('node:path');
  const saut = /<g class="lg-saut lg-anime">([\s\S]*?)<path class="lg-mie"/.exec(P.logoHtml());
  assert.ok(saut);
  assert.match(saut[1], /<path class="lg-membre lg-jambes"[^>]*><\/path><g class="lg-baskets"><path class="lg-basket"[^>]*><\/path><path class="lg-semelle"[^>]*><\/path><path class="lg-lacets"/,
    'baskets sur les jambes, dans le groupe qui saute');
  const css = fs.readFileSync(path.join(__dirname, '..', 'logo.css'), 'utf8');
  assert.match(css, /\.lg-basket\{fill:var\(--creme\);stroke:var\(--encre\)/);
  assert.match(css, /\.lg-semelle\{stroke:var\(--braise-vive\)/);
  assert.match(css, /\.lg-semelle-dessous\{fill:var\(--braise-vive\)\}/);
});

test('toutes les pages avec le logo chargent logo.css et la police Sniglet', () => {
  const fs = require('node:fs'), path = require('node:path');
  const racine = path.join(__dirname, '..');
  for (const p of fs.readdirSync(racine).filter(f => f.endsWith('.html'))) {
    const h = fs.readFileSync(path.join(racine, p), 'utf8');
    if (!/<script src="\/(parcours|nav)\.js"><\/script>/.test(h)) continue;
    assert.match(h, /<link rel="stylesheet" href="\/logo\.css">/, p);
    assert.match(h, /family=Sniglet:wght@(\d+;)*800/, p);
  }
});

test('toutes les pages à en-tête commun chargent parcours.js (donc le logo)', () => {
  const fs = require('node:fs'), path = require('node:path');
  const racine = path.join(__dirname, '..');
  const pages = fs.readdirSync(racine).filter(f => f.endsWith('.html') && !f.includes('copy'));
  const avecEntete = pages.filter(p => fs.readFileSync(path.join(racine, p), 'utf8').includes('data-entete'));
  assert.ok(avecEntete.length >= 11, avecEntete.join(','));
  for (const p of avecEntete) assert.match(fs.readFileSync(path.join(racine, p), 'utf8'), /<script src="\/parcours\.js"><\/script>/, p);
});
