const test = require('node:test');
const assert = require('node:assert/strict');
const { chargerWorkflow, noeud, executerCode, lireTout, problemesStructure } = require('./n8n-outils.js');

const REFERENTIELS = [{
  themes: [{ id: 1, name: 'LLMs' }, { id: 4, name: 'Automatisation et agents' }],
  job_roles: [
    { id: 10, name: 'Consultant' }, { id: 11, name: 'Entrepreneur' }, { id: 12, name: 'Étudiant' },
    { id: 13, name: 'Formateur' }, { id: 14, name: 'Influenceur' },
  ],
}];

const article = (k) => ({
  link: 'https://x/' + k, title: 'T' + k, isoDate: '2026-12-08T07:00:00Z',
  source_id: 3, tier: 1, extrait: 'E' + k,
});

const analyse = (n, autres = {}) => ({
  n, resume: 'R', axe: 'Axe 1', feu: 'vert', raison_feu: 'RF', durabilite: 4, propension: 3,
  thematiques: ['Automatisation et agents', 'Inconnue', 'LLMs'], metiers: ['Tous'],
  niveau: 'technique', sujet: 'Sujet', langue: 'en', ...autres,
});

test.describe('WF1', () => {
  const wf1 = chargerWorkflow('WF1_collecte.json');

  test('structure', () => {
    assert.deepEqual(problemesStructure(wf1), []);
  });

  test('filtrer-nouveaux', () => {
    const sortie = executerCode(wf1, 'Filtrer les nouveaux', {
      input: [
        { link: 'https://a/1', isoDate: '2026-12-08T08:00:00Z' },
        { link: 'https://a/2', isoDate: '2026-12-08T08:00:00Z' },
        { link: 'https://a/2', isoDate: '2026-12-08T08:00:00Z' },
        { link: 'https://a/3', isoDate: '2026-12-06T08:00:00Z' },
        { link: '', isoDate: '2026-12-08T08:00:00Z' },
      ],
      noeuds: {
        Configuration: [{ maintenant: '2026-12-08T09:00:00.000Z' }],
        'Articles connus': [{ url: 'https://a/1', subject: 'S' }],
      },
    });
    assert.deepEqual(sortie.map((a) => a.link), ['https://a/2']);
  });

  test('articles-connus-au-dela-de-1000', () => {
    const enBase = Array.from({ length: 2500 }, (_, i) => ({ url: 'https://a/' + i, subject: 'S' }));
    const connus = lireTout(wf1, 'Articles connus', enBase);
    assert.equal(connus.length, 2500);
    const sortie = executerCode(wf1, 'Filtrer les nouveaux', {
      input: [...enBase, { url: 'https://a/nouveau' }].map((a) => ({ link: a.url, isoDate: '2026-12-08T08:00:00Z' })),
      noeuds: { Configuration: [{ maintenant: '2026-12-08T09:00:00.000Z' }], 'Articles connus': connus },
    });
    assert.deepEqual(sortie.map((a) => a.link), ['https://a/nouveau']);
  });

  test('articles-connus-tri-stable', () => {
    // sans tri, deux pages peuvent se chevaucher ou laisser un trou
    assert.match(noeud(wf1, 'Articles connus').parameters.url, /[?&]order=id\.desc(&|$)/);
  });

  test('ecrire-article-sans-reessai', () => {
    // un réessai rejoue toute la série, donc réécrit les articles déjà enregistrés
    const n = noeud(wf1, "Écrire l'article");
    assert.notEqual(n.retryOnFail, true);
    assert.equal(n.onError, 'continueRegularOutput');
  });

  test('preparer-liens-article-en-echec', () => {
    const sortie = executerCode(wf1, 'Préparer les liens', {
      input: [{ id: 1 }, { error: { statusCode: 504 } }, { id: 3 }],
      noeuds: {
        "Préparer l'article": [4, 5, 6].map((t) => ({ article: {}, theme_ids: [t], job_role_ids: [] })),
      },
    });
    assert.deepEqual(sortie[0].article_theme.map((l) => [l.article_id, l.theme_id]), [[1, 4], [3, 6]]);
  });

  test('preparer-article', () => {
    const sortie = executerCode(wf1, "Préparer l'article", {
      input: [{ output: { analyses: [analyse(1), analyse(2, { axe: 'Hors axes' })] } }],
      noeuds: { Référentiels: REFERENTIELS, 'Paquet prêt': [{ articles: [article(1), article(2)] }] },
    });
    assert.equal(sortie.length, 2);
    assert.deepEqual(sortie[1], {
      article: {
        source_id: 3, title: 'T2', url: 'https://x/2', published_at: '2026-12-08T07:00:00Z',
        raw_payload: { axe_editorial: 'Hors axes', tier: 1, extrait: 'E2', rejete: 'hors axes' },
      },
      theme_ids: [], job_role_ids: [],
    });
    assert.deepEqual(sortie[0].article, {
      source_id: 3, title: 'T1', url: 'https://x/1', published_at: '2026-12-08T07:00:00Z',
      summary: 'R', axis: 'Automatisation et agents', feu: 'vert', feu_reason: 'RF',
      durability: 4, propension: 3, level: 'technique', subject: 'Sujet', language: 'en',
      raw_payload: { axe_editorial: 'Axe 1', tier: 1, extrait: 'E1' },
    });
    assert.deepEqual(sortie[0].theme_ids, [4, 1]);
    assert.deepEqual(sortie[0].job_role_ids, [10, 11, 12, 13, 14]);
  });

  test('preparer-article-n-invente', () => {
    const sortie = executerCode(wf1, "Préparer l'article", {
      input: [{ output: { analyses: [analyse(1), analyse(1, { resume: 'doublon' }), analyse(7)] } }],
      noeuds: { Référentiels: REFERENTIELS, 'Paquet prêt': [{ articles: [article(1), article(2)] }] },
    });
    assert.equal(sortie.length, 1);
    assert.equal(sortie[0].article.url, 'https://x/1');
    assert.equal(sortie[0].article.summary, 'R');
  });

  test('preparer-article-paquets', () => {
    const sortie = executerCode(wf1, "Préparer l'article", {
      input: [
        { output: { analyses: [] } },
        { output: { analyses: [analyse(1, { metiers: ['Consultant'] })] } },
      ],
      noeuds: {
        Référentiels: REFERENTIELS,
        'Paquet prêt': [{ articles: [article(1)] }, { articles: [article(5), article(6)] }],
      },
    });
    assert.equal(sortie.length, 1);
    assert.equal(sortie[0].article.url, 'https://x/5');
    assert.deepEqual(sortie[0].job_role_ids, [10]);
  });

  test('preparer-article-notes-invalides', () => {
    const sortie = executerCode(wf1, "Préparer l'article", {
      input: [{ output: { analyses: [analyse(1, { durabilite: 4.5 }), analyse(2, { feu: 'bleu' })] } }],
      noeuds: { Référentiels: REFERENTIELS, 'Paquet prêt': [{ articles: [article(1), article(2)] }] },
    });
    assert.deepEqual(sortie.map((s) => [s.article.url, s.article.feu, s.article.raw_payload.rejete]),
      [['https://x/1', undefined, 'notes invalides'], ['https://x/2', undefined, 'notes invalides']]);
  });

  test('gemini-en-echec-wf1', () => {
    const sortie = executerCode(wf1, "Préparer l'article", {
      input: [{ error: 'Output parser failed' }],
      noeuds: { Référentiels: REFERENTIELS, 'Paquet prêt': [{ articles: [article(1)] }] },
    });
    assert.deepEqual(sortie, []); // rien d'écrit : le paquet revient au passage suivant
    assert.equal(noeud(wf1, 'Analyser les articles').onError, 'continueRegularOutput');
  });

  test('preparer-liens', () => {
    const prepares = [
      { article: { url: 'https://x/1' }, theme_ids: [4, 1], job_role_ids: [10] },
      { article: { url: 'https://x/2' }, theme_ids: [], job_role_ids: [11] },
    ];
    const sortie = executerCode(wf1, 'Préparer les liens', {
      input: [{ id: 845 }, { id: 846 }],
      noeuds: { "Préparer l'article": prepares },
    });
    assert.deepEqual(sortie, [{
      article_theme: [
        { article_id: 845, theme_id: 4, origin: 'ai' },
        { article_id: 845, theme_id: 1, origin: 'ai' },
      ],
      article_job_role: [
        { article_id: 845, job_role_id: 10 },
        { article_id: 846, job_role_id: 11 },
      ],
    }]);
  });

  test('prompt-sans-lien-offre', () => {
    const texte = JSON.stringify(noeud(wf1, 'Analyser les articles').parameters)
      + JSON.stringify(noeud(wf1, 'Output Parser').parameters);
    assert.doesNotMatch(texte, /lien_offre/);
    assert.match(texte, /Feu tricolore/);
  });
});

// ---------------------------------------------------------------- WF2

const CHAMPS_TALLY = [
  { label: 'Ton prénom', value: 'Léa' },
  { label: 'Ton email', value: 'Lea@Exemple.FR' },
  { label: 'Comment gagnes-tu ta vie ?', value: ['o1', 'o2'], options: [{ id: 'o1', text: 'Consultant' }, { id: 'o2', text: 'Formateur' }] },
  { label: 'Tes thématiques', value: ['t2', 't1'], options: [{ id: 't1', text: 'LLMs' }, { id: 't2', text: 'IA en entreprise' }] },
  { label: "Ta relation avec l'IA", value: ['r'], options: [{ id: 'r', text: 'En couple' }] },
  { label: 'Langue', value: ['l'], options: [{ id: 'l', text: 'English all the way' }] },
  { label: 'Inscris-moi à la newsletter', value: true },
];
const tally = (champs) => [{ body: { data: { submissionId: 'kbP1x5e', createdAt: '2026-12-08T10:00:00.000Z', fields: champs } } }];

const candidat = (n, autres = {}) => ({
  n, id: 100 + n, titre: 'T' + n, resume: 'R', feu: 'orange', langue: 'fr', date: '2026-12-08T05:00:00Z',
  niveau: 'accessible', sujet: 'S' + n, thematiques: ['LLMs'], metiers: [], score: 3, ...autres,
});
const dossier = (candidats) => [{ abonne: { id: 12, thematiques: ['LLMs'], metiers: ['Consultant'] }, candidats }];

function fournee(wf, selection, maintenant = '2026-12-08T09:00:00.000Z', candidats = [1, 2, 3, 4, 5, 6].map((n) => candidat(n))) {
  return executerCode(wf, 'Préparer la fournée', {
    input: [{ output: { selection } }],
    noeuds: { Présélection: dossier(candidats), Configuration: [{ maintenant }] },
  });
}

test.describe('WF2', () => {
  const wf2 = chargerWorkflow('WF2_inscription.json');

  test('structure', () => {
    assert.deepEqual(problemesStructure(wf2), []);
    const t = noeud(wf2, 'Tally');
    assert.equal(t.type, 'n8n-nodes-base.webhook');
    assert.equal(t.parameters.httpMethod, 'POST');
    assert.equal(t.parameters.path, 'tally-inscription');
    assert.equal(t.parameters.authentication, 'headerAuth');
    assert.equal(t.credentials.httpHeaderAuth.name, 'Tally webhook');
  });

  test('tally-lecture', () => {
    const [r] = executerCode(wf2, 'Lire les réponses', { input: tally(CHAMPS_TALLY) });
    assert.deepEqual(r.profile, {
      legacy_id: 'kbP1x5e', email: 'lea@exemple.fr', first_name: 'Léa', main_activity: 'Consultant, Formateur',
      ai_interest: 'IA en entreprise, LLMs', ai_relation: 'En couple', language: 'English all the way',
      newsletter_opt_in: true, consent_at: '2026-12-08T10:00:00.000Z',
    });
    assert.deepEqual(r.metiers, ['Consultant', 'Formateur']);
    assert.deepEqual(r.thematiques, ['IA en entreprise', 'LLMs']);
  });

  test('tally-sans-email', () => {
    const champs = CHAMPS_TALLY.filter((c) => !/email/i.test(c.label));
    assert.throws(() => executerCode(wf2, 'Lire les réponses', { input: tally(champs) }), /e-mail/);
  });

  test('tally-sans-newsletter', () => {
    const champs = CHAMPS_TALLY.filter((c) => !/newsletter/i.test(c.label));
    const [r] = executerCode(wf2, 'Lire les réponses', { input: tally(champs) });
    assert.equal(r.profile.newsletter_opt_in, false);
  });

  test('themes-metiers-rangs', () => {
    const [r] = executerCode(wf2, 'Préparer thématiques et métiers', {
      input: [{ id: 13, name: 'Formateur' }, { id: 10, name: 'Consultant' }],
      noeuds: {
        Profil: [{ id: 12 }],
        'Lire les réponses': [{ thematiques: ['IA en entreprise', 'Inconnue', 'LLMs'], metiers: ['Consultant', 'Formateur'] }],
        Thématiques: [{ id: 1, name: 'LLMs' }, { id: 10, name: 'IA en entreprise' }],
      },
    });
    assert.deepEqual(r.profile_theme, [
      { profile_id: 12, theme_id: 10, rank: 1, origin: 'declared' },
      { profile_id: 12, theme_id: 1, rank: 2, origin: 'declared' },
    ]);
    assert.deepEqual(r.profile_job_role, [
      { profile_id: 12, job_role_id: 10, rank: 1 },
      { profile_id: 12, job_role_id: 13, rank: 2 },
    ]);
  });

  const ABONNE = {
    id: 12, auth_user_id: 'u1', first_name: 'Léa', language: '', ai_relation: 'Timide',
    profile_theme: [{ rank: 2, theme: { name: 'LLMs' } }, { rank: 1, theme: { name: 'Vidéo' } }],
    profile_job_role: [{ rank: 1, job_role: { name: 'Consultant' } }],
  };
  const ART = (id) => ({
    id, title: 'T' + id, summary: 'R', feu: 'vert', language: 'fr', published_at: '2026-12-08T05:00:00Z',
    level: 'accessible', subject: 'S', article_theme: [{ theme: { name: 'LLMs' } }],
    article_job_role: [{ job_role: { name: 'Consultant' } }],
  });
  const RETOURS = [1, 2, 3, 4, 5, 6].map((i) => ({ user_id: 'u1', texte: 'r' + i, cree_le: `2026-12-0${i}T10:00:00Z` }));

  test('dossiers', () => {
    const sortie = executerCode(wf2, 'Constituer les dossiers', {
      noeuds: {
        Abonnés: [ABONNE], 'Articles candidats': [ART(1), ART(2), ART(3)],
        'Déjà livrés': [{ profile_id: 12, article_id: 2 }], Retours: RETOURS, "Servis aujourd'hui": [{}],
      },
    });
    assert.equal(sortie.length, 1);
    assert.deepEqual(sortie[0].abonne.thematiques, ['Vidéo', 'LLMs']);
    assert.deepEqual(sortie[0].abonne.metiers, ['Consultant']);
    assert.deepEqual(sortie[0].abonne.retours, ['r6', 'r5', 'r4', 'r3', 'r2']);
    assert.deepEqual(sortie[0].articles.map((a) => a.id), [1, 3]);
    assert.deepEqual(sortie[0].articles[0], {
      id: 1, titre: 'T1', resume: 'R', feu: 'vert', langue: 'fr', date: '2026-12-08T05:00:00Z',
      niveau: 'accessible', sujet: 'S', thematiques: ['LLMs'], metiers: ['Consultant'],
    });
  });

  test('dossiers-sans-candidat', () => {
    const tousLivres = executerCode(wf2, 'Constituer les dossiers', {
      noeuds: {
        Abonnés: [ABONNE], 'Articles candidats': [ART(1)],
        'Déjà livrés': [{ profile_id: 12, article_id: 1 }], Retours: [{}], "Servis aujourd'hui": [{}],
      },
    });
    assert.deepEqual(tousLivres, []);
    const sansAbonne = executerCode(wf2, 'Constituer les dossiers', {
      noeuds: { Abonnés: [{}], 'Articles candidats': [ART(1)], 'Déjà livrés': [{}], Retours: [{}], "Servis aujourd'hui": [{}] },
    });
    assert.deepEqual(sansAbonne, []);
  });

  test('preselection', () => {
    const articles = Array.from({ length: 12 }, (_, k) => {
      const i = k + 1;
      return {
        id: i, titre: 'T' + i, langue: i === 5 ? 'en' : 'fr', feu: i % 3 === 0 ? 'vert' : 'orange',
        thematiques: i % 2 === 0 ? ['LLMs'] : ['Vidéo'], metiers: [],
        date: `2026-12-08T${String(i).padStart(2, '0')}:00:00Z`,
      };
    });
    const [r] = executerCode(wf2, 'Présélection', {
      input: [{ abonne: { id: 12, thematiques: ['LLMs'], language: 'Françaises uniquement' }, articles }],
    });
    assert.equal(r.candidats.length, 10);
    assert.ok(!r.candidats.some((c) => c.id === 5));
    assert.deepEqual(r.candidats.map((c) => c.n), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    for (let k = 1; k < r.candidats.length; k++) {
      const [a, b] = [r.candidats[k - 1], r.candidats[k]];
      assert.ok(a.score > b.score || (a.score === b.score && a.date >= b.date));
    }
    assert.equal(r.candidats[0].id, 12); // LLMs et vert : 3 + 1
    assert.equal(r.candidats[0].score, 4);
  });

  test('preselection-anglais', () => {
    const articles = [
      { id: 1, langue: 'fr', feu: 'orange', thematiques: [], date: '2026-12-08T09:00:00Z' },
      { id: 2, langue: 'en', feu: 'orange', thematiques: [], date: '2026-12-08T08:00:00Z' },
    ];
    const [r] = executerCode(wf2, 'Présélection', {
      input: [{ abonne: { id: 12, thematiques: [], language: 'English all the way' }, articles }],
    });
    assert.deepEqual(r.candidats.map((c) => [c.id, c.score]), [[2, 1], [1, 0]]);
  });

  test('preselection-vide', () => {
    const sortie = executerCode(wf2, 'Présélection', { input: [{ abonne: { id: 12, thematiques: [] }, articles: [] }] });
    assert.deepEqual(sortie, []);
  });

  test('fournee', () => {
    const [r] = fournee(wf2, [
      { n: 3, rang: 2, pour_toi: 'Pour toi : b', pertinence: 4 },
      { n: 1, rang: 1, pour_toi: 'Pour toi : a', pertinence: 5 },
      { n: 3, rang: 3, pour_toi: 'x', pertinence: 2 },
      { n: 9, rang: 4, pour_toi: 'y', pertinence: 2 },
    ]);
    const base = { profile_id: 12, status: 'delivered', delivered_at: '2026-12-08T06:00:00+01:00' };
    assert.deepEqual(r.lignes, [
      { ...base, article_id: 101, rank: 1, for_you: 'Pour toi : a', relevance: 5 },
      { ...base, article_id: 103, rank: 2, for_you: 'Pour toi : b', relevance: 4 },
      { ...base, article_id: 102, rank: 3, for_you: '', relevance: 3 },
      { ...base, article_id: 104, rank: 4, for_you: '', relevance: 3 },
      { ...base, article_id: 105, rank: 5, for_you: '', relevance: 3 },
    ]);
  });

  test('fournee-pertinence-bornee', () => {
    const [r] = fournee(wf2, [
      { n: 1, rang: 1, pour_toi: 'a', pertinence: 0 },
      { n: 2, rang: 2, pour_toi: 'b', pertinence: 7 },
      { n: 3, rang: 3, pour_toi: 'c', pertinence: '4' },
      { n: 4, rang: 4, pour_toi: 'd', pertinence: 3.6 },
      { n: 5, rang: 5, pour_toi: 'e' },
    ], undefined, [1, 2, 3, 4, 5].map((n) => candidat(n, n === 2 ? { metiers: ['Consultant'] } : {})));
    // secours : 1 + 2 × 1 thématique commune (+ 1 si métier commun)
    assert.deepEqual(r.lignes.map((l) => l.relevance), [3, 4, 4, 4, 3]);
  });

  test('fournee-heure-paris', () => {
    assert.equal(fournee(wf2, [], '2026-03-29T05:00:00.000Z')[0].lignes[0].delivered_at, '2026-03-29T06:00:00+02:00');
    assert.equal(fournee(wf2, [], '2026-10-25T04:30:00.000Z')[0].lignes[0].delivered_at, '2026-10-25T06:00:00+01:00');
    assert.equal(fournee(wf2, [], '2026-12-07T23:30:00.000Z')[0].lignes[0].delivered_at, '2026-12-08T06:00:00+01:00');
  });

  test('gemini-en-echec-wf2', () => {
    const [r] = executerCode(wf2, 'Préparer la fournée', {
      input: [{ error: 'Output parser failed' }],
      noeuds: { Présélection: dossier([1, 2, 3, 4, 5, 6].map((n) => candidat(n))), Configuration: [{ maintenant: '2026-12-08T09:00:00.000Z' }] },
    });
    assert.deepEqual(r.lignes.map((l) => [l.article_id, l.for_you, l.relevance]),
      [[101, '', 3], [102, '', 3], [103, '', 3], [104, '', 3], [105, '', 3]]);
    assert.equal(noeud(wf2, "Choisir pour l'abonné").onError, 'continueRegularOutput');
  });

  test('deja-servi-aujourd-hui', () => {
    const sortie = executerCode(wf2, 'Constituer les dossiers', {
      noeuds: {
        Abonnés: [ABONNE], 'Articles candidats': [ART(1)], 'Déjà livrés': [{}], Retours: [{}],
        "Servis aujourd'hui": [{ profile_id: 12 }],
      },
    });
    assert.deepEqual(sortie, []);
    assert.match(noeud(wf2, "Servis aujourd'hui").parameters.url, /delivered_at=gte\./);
  });

  test('prompt-pertinence', () => {
    const p = noeud(wf2, "Choisir pour l'abonné").parameters;
    assert.match(p.text, /pertinence : une note entière de 1 à 5/);
    const schema = JSON.parse(noeud(wf2, 'Output Parser').parameters.inputSchema);
    assert.ok(schema.properties.selection.items.required.includes('pertinence'));
  });
});

// ---------------------------------------------------------------- WF4

test.describe('WF4', () => {
  const wf2 = chargerWorkflow('WF2_inscription.json');
  const wf4 = chargerWorkflow('WF4_selection_du_matin.json');

  test('structure', () => {
    assert.deepEqual(problemesStructure(wf4), []);
    const d = wf4.nodes.find((n) => n.type === 'n8n-nodes-base.scheduleTrigger');
    assert.equal(d.parameters.rule.interval[0].triggerAtHour, 6);
    assert.equal(wf4.settings.timezone, 'Europe/Paris');
    assert.equal(noeud(wf4, "Choisir pour l'abonné").onError, 'continueRegularOutput');
    assert.match(noeud(wf4, "Servis aujourd'hui").parameters.url, /delivered_at=gte\./);
  });

  test('noeuds-communs-identiques', () => {
    for (const n of ['Constituer les dossiers', 'Présélection', 'Préparer la fournée']) {
      assert.equal(noeud(wf4, n).parameters.jsCode, noeud(wf2, n).parameters.jsCode, n);
    }
    for (const n of ["Choisir pour l'abonné", 'Output Parser', 'Gemini']) {
      assert.deepEqual(noeud(wf4, n).parameters, noeud(wf2, n).parameters, n);
    }
  });

  test('dossiers-plusieurs-abonnes', () => {
    const art = (id) => ({ id, title: 'T' + id, feu: 'vert', article_theme: [], article_job_role: [] });
    const sortie = executerCode(wf4, 'Constituer les dossiers', {
      noeuds: {
        Abonnés: [{ id: 1, auth_user_id: 'u1' }, { id: 2, auth_user_id: null }],
        'Articles candidats': [art(1), art(2)],
        'Déjà livrés': [{ profile_id: 1, article_id: 1 }],
        Retours: [{ user_id: 'u1', texte: 'bien', cree_le: '2026-12-07T10:00:00Z' }],
        "Servis aujourd'hui": [{ profile_id: 3 }],
      },
    });
    assert.deepEqual(sortie.map((d) => [d.abonne.id, d.articles.map((a) => a.id)]), [[1, [2]], [2, [1, 2]]]);
    assert.deepEqual(sortie[0].abonne.retours, ['bien']);
    assert.deepEqual(sortie[1].abonne.retours, []);
  });
});

test('readme', () => {
  const texte = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'workflows', 'README.md'), 'utf8');
  for (const attendu of ['Supabase service_role', 'Tally webhook', 'Gemini', 'WF1_collecte.json',
    'WF2_inscription.json', 'WF4_selection_du_matin.json', 'désactiver']) {
    assert.ok(texte.includes(attendu), attendu);
  }
});
