/* POST /api/linkedin/publier { texte, visibilite: 'PUBLIC' | 'CONNECTIONS', image?: { donnees, alt } } :
   publie vraiment le post sur le profil LinkedIn connecté (droit w_member_social). */
'use strict';
const L = require('../_linkedin.js');

// Vercel limite le corps d'une requête à 4,5 Mo ; le fournil réduit l'image avant l'envoi.
const CORPS_MAX = 4200000;
const IMAGE_MAX = 3 * 1024 * 1024;

// Data URL JPEG dont les octets commencent bien comme un JPEG, sinon null.
function lireImage(image) {
  const m = image && typeof image.donnees === 'string' && image.donnees.match(/^data:image\/jpeg;base64,([A-Za-z0-9+/]+={0,2})$/);
  if (!m) return null;
  const octets = Buffer.from(m[1], 'base64');
  if (octets.length > IMAGE_MAX || octets[0] !== 0xff || octets[1] !== 0xd8 || octets[2] !== 0xff) return null;
  return { octets, alt: typeof image.alt === 'string' ? image.alt.trim().slice(0, 300) : '' };
}

module.exports = async function (req, res) {
  const cfg = L.config(req);
  if (req.method !== 'POST') return L.json(res, 405, { erreur: 'methode' });
  if (!L.memeOrigine(req)) return L.json(res, 403, { erreur: 'origine' });
  if (!cfg.configure) return L.json(res, 503, { erreur: 'non-configure' });
  const s = L.session(req, cfg);
  if (!s || (s.exp && s.exp <= Date.now())) return L.json(res, 401, { erreur: 'expire' }, [L.effacerSession(cfg)]);
  if (!L.droits(s).publier || !s.sub) return L.json(res, 403, { erreur: 'droits' });

  const corps = await L.lireCorps(req, CORPS_MAX);
  const texte = corps && typeof corps.texte === 'string' ? corps.texte.trim() : '';
  if (!texte || texte.length > 3000) return L.json(res, 400, { erreur: 'texte' });
  const image = corps.image ? lireImage(corps.image) : null;
  if (corps.image && !image) return L.json(res, 400, { erreur: 'image' });

  try {
    const r = await L.publier(cfg, s, texte, corps.visibilite, image);
    L.json(res, 201, r);
  } catch (err) {
    if (err.expire) return L.json(res, 401, { erreur: 'expire' }, [L.effacerSession(cfg)]);
    console.error('[linkedin] publication :', err.message);
    L.json(res, 502, { erreur: err.code || 'linkedin' });
  }
};
