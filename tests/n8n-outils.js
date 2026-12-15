// Outils de test des workflows n8n (dossier workflows/).
// executerCode simule $input et $('Nœud') pour exécuter un nœud Code
// en mode « Run Once for All Items » avec des données d'exemple.
const fs = require('node:fs');
const path = require('node:path');

const DOSSIER = path.join(__dirname, '..', 'workflows');

const REGLAGES = {
  executionOrder: 'v1',
  binaryMode: 'separate',
  errorWorkflow: 'EEPr2OtE9ZIlSU8f',
  callerPolicy: 'workflowsFromSameOwner',
};

function chargerWorkflow(nomFichier) {
  return JSON.parse(fs.readFileSync(path.join(DOSSIER, nomFichier), 'utf8'));
}

function noeud(wf, nom) {
  const n = wf.nodes.find((x) => x.name === nom);
  if (!n) throw new Error('Nœud introuvable : ' + nom);
  return n;
}

function enItems(liste) {
  const items = (liste || []).map((json) => ({ json }));
  return { all: () => items, first: () => items[0] };
}

function executerCode(wf, nomNoeud, { input = [], noeuds = {} } = {}) {
  const code = noeud(wf, nomNoeud).parameters.jsCode;
  const $input = enItems(input);
  const $ = (nom) => {
    if (!(nom in noeuds)) throw new Error('Données absentes pour le nœud : ' + nom);
    return enItems(noeuds[nom]);
  };
  const sortie = new Function('$input', '$', code)($input, $);
  return (sortie || []).map((i) => (i && i.json !== undefined ? i.json : i));
}

// Rejoue la lecture paginée d'un nœud HTTP Request sur une table simulée. Comme Supabase,
// rend au plus 1000 lignes par requête. Comme n8n, $pageCount vaut 0 à la première page.
function lireTout(wf, nomNoeud, lignes) {
  const p = noeud(wf, nomNoeud).parameters;
  const limite = Math.min(1000, Number((/[?&]limit=(\d+)/.exec(p.url) || [])[1] || 1000));
  const page = (debut) => lignes.slice(debut, debut + limite);
  const reglage = p.options && p.options.pagination && p.options.pagination.pagination;
  if (!reglage || reglage.paginationMode === 'off') return page(0);
  if (reglage.paginationMode !== 'updateAParameterInEachRequest' || reglage.paginationCompleteWhen !== 'responseIsEmpty') {
    throw new Error('Pagination non simulée : ' + nomNoeud);
  }
  const decalage = reglage.parameters.parameters.find((x) => x.type === 'qs' && x.name === 'offset');
  const calcul = new Function('$pageCount', 'return ' + /^=\{\{(.+)\}\}$/.exec(decalage.value)[1]);
  const max = reglage.limitPagesFetched ? reglage.maxRequests : 100;
  const sortie = [];
  for (let n = 0; n < max; n++) {
    const recu = page(calcul(n));
    if (!recu.length) break;
    sortie.push(...recu);
  }
  return sortie;
}

const DECLENCHEUR = /trigger|webhook/i;
const INTERDITS = [/airtable/i, /appFK1/, /test_/, /eyJ/, /sb_secret_/];

function problemesStructure(wf) {
  const pbs = [];
  const noms = new Set(wf.nodes.map((n) => n.name));
  const atteints = new Set();
  const sousNoeuds = new Set();
  for (const [source, sorties] of Object.entries(wf.connections || {})) {
    if (!noms.has(source)) pbs.push('connexion depuis un nœud inconnu : ' + source);
    for (const [type, branches] of Object.entries(sorties)) {
      for (const branche of branches || []) {
        for (const c of branche || []) {
          if (!noms.has(c.node)) pbs.push('connexion vers un nœud inconnu : ' + c.node);
          atteints.add(c.node);
          if (type.startsWith('ai_')) sousNoeuds.add(source);
        }
      }
    }
  }
  for (const n of wf.nodes) {
    if (!DECLENCHEUR.test(n.type) && !atteints.has(n.name) && !sousNoeuds.has(n.name)) {
      pbs.push('nœud jamais atteint : ' + n.name);
    }
    if (n.type === 'n8n-nodes-base.code' && n.parameters.mode !== 'runOnceForAllItems') {
      pbs.push('nœud Code hors mode runOnceForAllItems : ' + n.name);
    }
    if (n.type === 'n8n-nodes-base.httpRequest') {
      const url = String(n.parameters.url || '');
      if (/\/(rest|auth)\/v1\//.test(url) && n.parameters.nodeCredentialType !== 'supabaseApi') {
        pbs.push('appel Supabase sans identifiant supabaseApi : ' + n.name);
      }
    }
  }
  const texte = JSON.stringify(wf);
  for (const motif of INTERDITS) {
    if (motif.test(texte)) pbs.push('texte interdit : ' + motif);
  }
  for (const [cle, valeur] of Object.entries(REGLAGES)) {
    if (!wf.settings || wf.settings[cle] !== valeur) pbs.push('réglage manquant : ' + cle);
  }
  return pbs;
}

module.exports = { chargerWorkflow, noeud, executerCode, lireTout, problemesStructure };
