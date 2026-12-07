/* POST /api/linkedin/apify { profil: 'https://www.linkedin.com/in/…' } :
   vrais chiffres des 5 derniers posts du profil, lus par l'acteur Apify harvestapi/linkedin-profile-posts.
   Garde-fous (le jeton Apify paie chaque appel) :
   - réservé à un compte LinkedIn connecté, requête venant du site lui-même ;
   - jeton APIFY_TOKEN lu côté serveur uniquement, jamais renvoyé ;
   - 5 posts au plus et plafond de dépense par lancement (maxTotalChargeUsd) imposé à Apify ;
   - une actualisation toutes les 10 minutes par compte. Si SUPABASE_URL et SUPABASE_ANON_KEY sont posées
     (mode réel), la limite est stricte : la fonction public.apify_reserver() (table apify_lectures) est appelée
     avec le jeton Supabase de l'abonné (en-tête Authorization), jamais avec la clé service_role ; une lecture
     réservée reste comptée même si Apify échoue. Sinon (démo), mémoire de l'instance : stricte en local,
     au mieux par instance sur Vercel ; le plafond de dépense, lui, s'applique toujours. */
'use strict';
const L = require('../_linkedin.js');

const ACTEUR = 'harvestapi~linkedin-profile-posts';
const MAX_POSTS = 5;
const PLAFOND_USD = '0.02';
const ATTENTE_MS = 10 * 60 * 1000;
const DELAI_APIFY_MS = 90000;
const PROFIL = /^https:\/\/(www\.)?linkedin\.com\/in\/[A-Za-z0-9\-_%]{3,100}\/?$/;
const derniers = new Map();

const JETON_ABONNE = /^Bearer ([A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+)$/;
const DELAI_SUPABASE_MS = 8000;

// Projet Supabase du mode réel (URL et clé publique anon), ou null : la limite reste en mémoire.
function supabase() {
  const url = String(process.env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const cle = String(process.env.SUPABASE_ANON_KEY || '').trim();
  return /^https:\/\/[^\s/]+$/.test(url) && cle ? { url, cle } : null;
}

// Réserve la lecture dans la base : { ok } | { attente: secondes } | { erreur: 'session' | 'indisponible' }.
async function reserver(sb, jeton) {
  const stop = new AbortController();
  const minuteur = setTimeout(function () { stop.abort(); }, DELAI_SUPABASE_MS);
  try {
    const r = await fetch(sb.url + '/rest/v1/rpc/apify_reserver', {
      method: 'POST',
      headers: { apikey: sb.cle, Authorization: 'Bearer ' + jeton, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: '{}',
      signal: stop.signal
    });
    if (r.status === 401 || r.status === 403) return { erreur: 'session' };
    const n = r.ok ? await r.json().catch(function () { return null; }) : null;
    if (!r.ok || !Number.isInteger(n) || n < 0) { console.error('[apify] réservation ' + r.status); return { erreur: 'indisponible' }; }
    return n === 0 ? { ok: true } : { attente: n };
  } catch (err) {
    console.error('[apify] réservation :', err.name === 'AbortError' ? 'délai dépassé' : err.message);
    return { erreur: 'indisponible' };
  } finally {
    clearTimeout(minuteur);
  }
}

function entier(n) { const v = Number(n); return Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0; }
function texteCourt(t) { const s = typeof t === 'string' ? t.trim() : ''; return s.length > 160 ? s.slice(0, 157) + '…' : s; }
function urlLinkedIn(u) { return typeof u === 'string' && /^https:\/\/(www\.)?linkedin\.com\//.test(u) ? u : ''; }

// Ne garde que les champs utiles, au bon type : rien de la réponse brute d'Apify ne passe tel quel.
function nettoyer(p) {
  const e = p && typeof p.engagement === 'object' && p.engagement ? p.engagement : {};
  const urn = typeof p.shareUrn === 'string' && /^urn:li:(share|ugcPost):\d+$/.test(p.shareUrn) ? p.shareUrn : '';
  const date = p.postedAt && typeof p.postedAt.date === 'string' && !isNaN(Date.parse(p.postedAt.date)) ? new Date(p.postedAt.date).toISOString() : '';
  return {
    urn, url: urlLinkedIn(p.linkedinUrl), date, texte: texteCourt(p.content),
    reactions: entier(e.likes), commentaires: entier(e.comments), republications: entier(e.shares),
    parType: (Array.isArray(e.reactions) ? e.reactions : [])
      .filter(function (r) { return r && typeof r.type === 'string' && /^[A-Z_]{2,30}$/.test(r.type); })
      .map(function (r) { return { type: r.type, nombre: entier(r.count) }; })
  };
}

module.exports = async function (req, res) {
  const cfg = L.config(req);
  if (req.method !== 'POST') return L.json(res, 405, { erreur: 'methode' });
  if (!L.memeOrigine(req)) return L.json(res, 403, { erreur: 'origine' });
  if (!cfg.configure) return L.json(res, 503, { erreur: 'non-configure' });
  const s = L.session(req, cfg);
  if (!s || (s.exp && s.exp <= Date.now()) || !s.sub) return L.json(res, 401, { erreur: 'expire' }, [L.effacerSession(cfg)]);
  const jeton = String(process.env.APIFY_TOKEN || '').trim();
  if (!jeton) return L.json(res, 503, { erreur: 'apify-non-configure' });

  const corps = await L.lireCorps(req);
  const profil = corps && typeof corps.profil === 'string' ? corps.profil.trim() : '';
  if (!PROFIL.test(profil)) return L.json(res, 400, { erreur: 'profil' });

  const sb = supabase();
  if (sb) {
    const m = JETON_ABONNE.exec(String((req.headers || {}).authorization || ''));
    if (!m) return L.json(res, 401, { erreur: 'session' });
    const r = await reserver(sb, m[1]);
    if (r.erreur === 'session') return L.json(res, 401, { erreur: 'session' });
    if (r.erreur) return L.json(res, 503, { erreur: 'limite-indisponible' });
    if (r.attente) return L.json(res, 429, { erreur: 'attente', reessayerDans: r.attente });
  } else {
    const avant = derniers.get(s.sub) || 0;
    const reste = avant + ATTENTE_MS - Date.now();
    if (reste > 0) return L.json(res, 429, { erreur: 'attente', reessayerDans: Math.ceil(reste / 1000) });
    derniers.set(s.sub, Date.now());
  }

  const stop = new AbortController();
  const minuteur = setTimeout(function () { stop.abort(); }, DELAI_APIFY_MS);
  try {
    const r = await fetch('https://api.apify.com/v2/acts/' + ACTEUR + '/run-sync-get-dataset-items?maxTotalChargeUsd=' + PLAFOND_USD, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + jeton, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ targetUrls: [profil], maxPosts: MAX_POSTS }),
      signal: stop.signal
    });
    const brut = await r.json().catch(function () { return null; });
    if (!r.ok || !Array.isArray(brut)) {
      console.error('[apify] réponse ' + r.status);
      if (!sb) derniers.delete(s.sub);
      return L.json(res, 502, { erreur: 'apify' });
    }
    const posts = brut.filter(function (p) { return p && p.type === 'post'; }).slice(0, MAX_POSTS).map(nettoyer);
    L.json(res, 200, { profil, recupereLe: new Date().toISOString(), posts, prochaineDans: Math.ceil(ATTENTE_MS / 1000) });
  } catch (err) {
    console.error('[apify] appel :', err.name === 'AbortError' ? 'délai dépassé' : err.message);
    if (!sb) derniers.delete(s.sub);
    L.json(res, 504, { erreur: 'apify-delai' });
  } finally {
    clearTimeout(minuteur);
  }
};
