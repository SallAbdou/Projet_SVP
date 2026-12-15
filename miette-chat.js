/* Bulle de chat de Miette sur l'accueil : elle répond avec la FAQ de la page, sans IA ni serveur.
   « Demander à Miette » (section FAQ de l'accueil) l'ouvre (MietteChat.ouvrir). Sous le titre, l'onglet
   « Questions fréquentes » reste là pendant toute la conversation : ouvert d'office, on le replie ou le rouvre
   d'un clic (choix gardé dans l'onglet, « pq-miette-faq »). Un clic sur une question donne sa réponse ; une question
   écrite ou dictée reçoit la réponse de la question la plus proche (Dictee.suggestionProche), sinon Miette
   rappelle les questions qu'elle connaît.
   La bulle vit hors de #root (boot.js le recrée à chaque rendu) : elle garde son état et suit la langue par « pq:rendu ».
   Champ (600 caractères), dictée vocale (dictee.js), FR/EN, couleurs du thème seulement, fenêtre non modale :
   Échap la ferme et rend le focus au lanceur. Réponse annoncée par une zone aria-live.
   La conversation reste dans l'onglet (sessionStorage « pq-miette-chat », par compte).
   Logique pure testée sous Node (tests/miette-chat.test.js) ; le reste ne touche au DOM que dans le navigateur. */
(function (root) {
  var CLE = 'pq-miette-chat';
  var CLE_FAQ = 'pq-miette-faq';
  var MAX = 600;          // caractères par question
  var GARDES = 40;        // messages gardés à l'écran et dans l'onglet

  // FAQ de l'accueil (index.html), recopiée mot pour mot : un test vérifie qu'elle n'a pas divergé.
  // [id, question, réponse (texte ou paragraphes), mots-clés pour reconnaître une question écrite ou dictée]
  var FAQ = {
    fr: [
      ['sources', 'D’où viennent les news ?', ['Les news IA proviennent d’une cinquantaine de sources tech et IA reconnues : médias spécialisés, livres blancs et blogs officiels des acteurs de référence du secteur.', 'Chaque news affiche sa source, avec un lien vers l’article original.'], 'source origine provenance article média site'],
      ['etats', 'Que veulent dire « Tout chaud », « À pétrir » et « Rassis » ?', 'Tout chaud : encore peu couvert, publie vite. À pétrir : déjà vu ailleurs, trouve le bon angle. Rassis : partout depuis des jours, garde-le en référence plutôt que de le publier.', 'tout chaud pétrir rassis état étiquette signifie'],
      ['publication', 'Mon post est-il publié sans moi ?', 'Jamais. Tu restes le chef à bord : l’IA rédige un premier jet, tu le relis et le modifies comme tu le souhaites. Ton post est alors prêt : il te suffit d’appuyer sur le bouton de publication LinkedIn.', 'publier publication automatique seul tout seul'],
      ['score', 'Comment est calculé le score sur 15 ?', 'Trois critères notés sur 5 : la durabilité du sujet, son intérêt business (un problème pour lequel une entreprise paie) et sa pertinence pour ton ou tes métiers et ta ou tes thématiques.', 'score note noter quinze critère calcul'],
      ['preferences', 'Puis-je changer mes thèmes ?', 'Oui, bien sûr. Tout est modifiable selon tes souhaits. Va dans « Mon profil », puis « Modifier mes thématiques » : coche tes nouveaux choix et enregistre, ta prochaine fournée suivra. Si tu préfères, tu peux aussi nous écrire dans « Affine ta fournée », sur ton profil, pour qu’on ajuste tes prochaines fournées.', 'thème thématique préférence changer modifier sujet'],
      ['duree', 'Combien de temps faut-il pour démarrer ?', '2 minutes pour régler ta fournée : ton métier, tes thèmes, ton niveau. Ensuite, un post se pétrit en quelques minutes.', 'temps durée démarrer commencer minute long'],
      ['donnees', 'Que deviennent mes données ?', 'Tout est expliqué sur la page Confidentialité. En démo, aucune donnée ne quitte ton navigateur.', 'donnée confidentialité vie privée RGPD sécurité']
    ],
    en: [
      ['sources', 'Where does the news come from?', ['The AI news comes from around fifty well-known tech and AI sources: specialist media, white papers and official blogs from the industry’s leading players.', 'Every story shows its source, with a link to the original article.'], 'source origin article media site come from'],
      ['etats', 'What do “Piping hot”, “Needs kneading” and “Gone stale” mean?', 'Piping hot: barely covered yet, post it fast. Needs kneading: already seen elsewhere, find the right angle. Gone stale: everywhere for days, keep it as a reference rather than posting it.', 'piping hot kneading stale status label mean'],
      ['publication', 'Is my post published without me?', 'Never. You stay in charge: AI writes a first draft, you read it and edit it however you like. Your post is then ready: just press the LinkedIn publish button.', 'publish post automatic own'],
      ['score', 'How is the score out of 15 worked out?', 'Three criteria rated out of 5: the topic’s durability, its business interest (a problem a business pays to solve) and its relevance to your line or lines of work and your topic or topics.', 'score rating rate fifteen criteria calculate'],
      ['preferences', 'Can I change my topics?', 'Yes, of course. Everything can be changed to suit you. Go to “My profile”, then “Edit my topics”: tick your new choices and save, your next batch will follow. If you prefer, you can also write to us in “Fine-tune your batch”, on your profile, so we can adjust your next batches.', 'topic theme preference change edit subject'],
      ['duree', 'How long does it take to get started?', '2 minutes to set up your batch: your job, your topics, your level. After that, a post takes a few minutes to knead.', 'time long start started minute setup'],
      ['donnees', 'What happens to my data?', 'Everything is explained on the Privacy page. In the demo, no data leaves your browser.', 'data privacy personal GDPR security']
    ]
  };

  var TEXTES = {
    fr: {
      lanceur: 'Demander à Miette', sousTitre: 'Guide de la démo',
      fermer: 'Fermer le chat', recommencer: 'Nouvelle conversation',
      bonjour: 'Salut ! Je suis Miette. Choisis une question fréquente, ou écris ou dicte la tienne : je te réponds avec la FAQ.',
      suggestionsNom: 'Questions fréquentes',
      filNom: 'Conversation avec Miette', toi: 'Toi :', miette: 'Miette :',
      champ: 'Ta question à Miette', indice: 'Écris ta question…', envoyer: 'Envoyer',
      clavier: 'Entrée pour envoyer, Maj + Entrée pour aller à la ligne.',
      reste: '{n} caractères restants', resteUn: '1 caractère restant',
      recommence: 'Conversation effacée.',
      proche: 'La question la plus proche : « {q} »',
      incompris: 'Je n’ai pas de réponse toute prête à ça. Voici les questions que je connais :',
      fin: 'Tout est aussi dans la FAQ de l’accueil.',
      note: 'Démo : Miette répond avec les réponses de la FAQ de l’accueil.',
      micro: 'Dicter ma question',
      microEcoute: 'J’écoute… Parle, puis marque une pause. Échap ou un second clic pour arrêter.',
      microErreurs: { refuse: 'Micro refusé : autorise-le dans les réglages du site (à gauche de l’adresse), puis réessaie.', micro: 'Aucun micro trouvé sur cet appareil.', silence: 'Je n’ai rien entendu. Réessaie en parlant près du micro.', reseau: 'La dictée a besoin d’une connexion Internet. Réessaie.', langue: 'Ton navigateur ne reconnaît pas le français parlé.', autre: 'La dictée n’a pas marché. Réessaie.' }
    },
    en: {
      lanceur: 'Ask Miette', sousTitre: 'Demo guide',
      fermer: 'Close the chat', recommencer: 'New conversation',
      bonjour: 'Hi! I’m Miette. Pick a frequently asked question, or type or dictate your own: I’ll answer with the FAQ.',
      suggestionsNom: 'Frequently asked questions',
      filNom: 'Conversation with Miette', toi: 'You:', miette: 'Miette:',
      champ: 'Your question to Miette', indice: 'Type your question…', envoyer: 'Send',
      clavier: 'Enter to send, Shift + Enter for a new line.',
      reste: '{n} characters left', resteUn: '1 character left',
      recommence: 'Conversation cleared.',
      proche: 'The closest question: “{q}”',
      incompris: 'I don’t have a ready answer for that. Here are the questions I know:',
      fin: 'Everything is also in the FAQ on the home page.',
      note: 'Demo: Miette answers with the FAQ on the home page.',
      micro: 'Dictate my question',
      microEcoute: 'Listening… Speak, then pause. Escape or a second click to stop.',
      microErreurs: { refuse: 'Microphone blocked: allow it in the site settings (left of the address), then try again.', micro: 'No microphone found on this device.', silence: 'I didn’t hear anything. Try again closer to the microphone.', reseau: 'Dictation needs an Internet connection. Try again.', langue: 'Your browser doesn’t recognise spoken English.', autre: 'Dictation didn’t work. Try again.' }
    }
  };

  function langue(l) { return l === 'en' ? 'en' : 'fr'; }
  function textes(l) { return TEXTES[langue(l)]; }
  function faq(l) { return FAQ[langue(l)]; }
  // Une réponse de FAQ est une chaîne ou une liste de paragraphes : le chat les met bout à bout.
  function reponseTexte(r) { return [].concat(r).join(' '); }

  function reste(texte, lang) {
    var n = MAX - String(texte == null ? '' : texte).length;
    var t = textes(lang);
    return n === 1 ? t.resteUn : t.reste.replace('{n}', String(Math.max(0, n)));
  }

  // Réponse de Miette à une question. Question de la FAQ (clic dans l'onglet) : sa réponse telle quelle.
  // Question écrite ou dictée : la question la plus proche et sa réponse, sinon la liste des questions connues.
  // proche(phrase, choix) : Dictee.suggestionProche (dictee.js), passé en paramètre pour les tests.
  function repondre(question, lang, proche) {
    var t = textes(lang);
    var l = faq(lang);
    var q = String(question == null ? '' : question).trim();
    var exacte = l.filter(function (f) { return f[1] === q; })[0];
    if (exacte) return { texte: reponseTexte(exacte[2]), faq: exacte[0] };
    var id = typeof proche === 'function' ? proche(q, l.map(function (f) { return { id: f[0], q: f[1], mots: f[3] }; })) : null;
    var f = id && l.filter(function (x) { return x[0] === id; })[0];
    if (f) return { texte: t.proche.replace('{q}', f[1]) + '\n' + reponseTexte(f[2]), faq: f[0] };
    return { texte: t.incompris + '\n' + l.map(function (x) { return '– ' + x[1]; }).join('\n') + '\n' + t.fin, faq: null };
  }

  // Message valide du fil : { role: 'toi' | 'miette', texte }.
  function valide(m) { return !!m && (m.role === 'toi' || m.role === 'miette') && typeof m.texte === 'string' && m.texte.trim() !== ''; }

  // Ajoute un message au fil sans le modifier ; garde les GARDES derniers.
  function ajouter(fil, m) { return (Array.isArray(fil) ? fil.filter(valide) : []).concat(valide(m) ? [m] : []).slice(-GARDES); }

  // Clé de compte, même règle que theme.js : e-mail en minuscules, sinon abonneId, sinon « * » (visiteur).
  function cleCompte(u) {
    if (!u) return '*';
    var email = typeof u.email === 'string' ? u.email.trim().toLowerCase() : '';
    if (email) return email;
    return typeof u.abonneId === 'string' && u.abonneId ? u.abonneId : '*';
  }

  // Mémoire de l'onglet : { version: 1, compte, fil }. Un autre compte repart d'un fil vide.
  function lireMemoire(storage, compte) {
    try {
      var m = JSON.parse(storage.getItem(CLE));
      if (m && m.version === 1 && m.compte === compte && Array.isArray(m.fil)) return m.fil.filter(valide).slice(-GARDES);
    } catch (e) {}
    return [];
  }
  function ecrireMemoire(storage, compte, fil) {
    try { storage.setItem(CLE, JSON.stringify({ version: 1, compte: compte, fil: (fil || []).slice(-GARDES) })); return true; } catch (e) { return false; }
  }

  // Onglet FAQ : ouvert tant que la personne ne l'a pas replié dans cet onglet du navigateur.
  function lireFaq(storage) {
    try { return storage.getItem(CLE_FAQ) !== 'fermee'; } catch (e) { return true; }
  }
  function ecrireFaq(storage, ouverte) {
    try { storage.setItem(CLE_FAQ, ouverte ? 'ouverte' : 'fermee'); return true; } catch (e) { return false; }
  }

  var MietteChat = {
    CLE: CLE, CLE_FAQ: CLE_FAQ, MAX: MAX, GARDES: GARDES, FAQ: FAQ, TEXTES: TEXTES,
    reste: reste, repondre: repondre, reponseTexte: reponseTexte, ajouter: ajouter, cleCompte: cleCompte,
    lireMemoire: lireMemoire, ecrireMemoire: ecrireMemoire, lireFaq: lireFaq, ecrireFaq: ecrireFaq
  };

  if (typeof module === 'object' && module.exports) { module.exports = MietteChat; return; }
  if (root.MietteChat) return;
  root.MietteChat = MietteChat;

  var doc = root.document;
  // Ouverture depuis la page (bouton « Demander à Miette » de l'accueil), même si la bulle n'est pas encore montée.
  MietteChat.ouvrir = function () { monter(); if (el.boite) ouvrir(); };

  /* ---------- Styles : variables du thème uniquement (tests/couleurs.test.js) ---------- */
  var CSS =
    'html:has(.mc-lanceur:not([hidden])){scroll-padding-bottom:96px}' +
    '.mc{font-family:\'DM Sans\', -apple-system, \'Segoe UI\', Roboto, sans-serif}' +
    '.mc-lanceur{position:fixed;right:24px;bottom:24px;z-index:35;display:inline-flex;align-items:center;gap:10px;min-height:56px;padding:4px 18px 4px 4px;border:0;border-radius:999px;background:var(--panneau);color:var(--panneau-texte);font:inherit;font-size:15px;font-weight:700;line-height:1.2;cursor:pointer;box-shadow:var(--ombre-2)}' +
    '.mc-lanceur:hover{box-shadow:var(--ombre-3)}' +
    '.mc-lanceur[hidden],.mc-chat[hidden],.mc-dicter[hidden],.mc-sugg[hidden]{display:none}' +
    // Onglet FAQ : se tasse (et défile) avant le fil quand la fenêtre est basse.
    '.mc-faq{flex:0 1 auto;min-height:44px;display:flex;flex-direction:column;background:var(--creme);border-bottom:1px solid var(--bord)}' +
    '.mc-faq-onglet{flex:none;display:flex;align-items:center;justify-content:space-between;gap:12px;width:100%;min-height:44px;padding:0 16px;border:0;background:transparent;color:var(--texte);font:inherit;font-size:14px;font-weight:700;text-align:left;cursor:pointer}' +
    '.mc-faq-onglet:hover{color:var(--brun)}' +
    '.mc-faq-onglet svg{flex:none;transition:transform .18s ease}.mc-faq-onglet[aria-expanded="true"] svg{transform:rotate(180deg)}' +
    '.mc-sugg{flex:0 1 auto;min-height:0;max-height:148px;overflow-y:auto;overscroll-behavior:contain;display:flex;flex-direction:column;gap:2px;margin:0;padding:0 8px 8px}' +
    '.mc-sugg button{flex:none;min-height:40px;padding:6px 8px;border:0;border-radius:10px;background:transparent;color:var(--texte);font:inherit;font-size:14px;line-height:1.3;text-align:left;text-wrap:pretty;cursor:pointer}' +
    '.mc-sugg button:hover{background:var(--fond)}' +
    '.mc-chat .mc-faq :focus-visible{outline-offset:-3px}' +
    '.mc-lanceur:focus-visible,.mc-chat :focus-visible{outline:3px solid var(--focus);outline-offset:2px}' +
    '.mc-tete{flex:none;width:48px;height:48px;border-radius:50%;background:var(--creme);display:inline-flex;align-items:center;justify-content:center}' +
    '.mc-tete svg{display:block;width:38px;height:38px;overflow:visible}' +
    '.mc-mie{fill:var(--pain-haut);stroke:var(--pain-texte);stroke-width:4;stroke-linejoin:round}.mc-grigne{fill:none;stroke:var(--pain-grigne);stroke-width:5;stroke-linecap:round}' +
    '.mc-trait{fill:var(--pain-texte)}.mc-sourire{fill:none;stroke:var(--pain-texte);stroke-width:3;stroke-linecap:round}' +
    '.mc-chat{position:fixed;right:24px;bottom:24px;z-index:35;box-sizing:border-box;width:min(400px,calc(100vw - 32px));height:min(660px,calc(100vh - 48px));display:flex;flex-direction:column;background:var(--fond);color:var(--texte);border:1.5px solid var(--texte);border-radius:20px;overflow:hidden;box-shadow:var(--ombre-3);font-size:15px;text-align:left;animation:mc-ouvre .18s ease-out}' +
    '@keyframes mc-ouvre{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}' +
    '.mc-barre{display:flex;align-items:center;gap:10px;padding:10px 8px 10px 14px;background:var(--panneau);color:var(--panneau-texte)}' +
    '.mc-nom{flex:1 1 auto;min-width:0}' +
    '.mc-nom h2{margin:0;font-family:Fraunces, Georgia, serif;font-size:18px;line-height:1.2;color:inherit}' +
    '.mc-nom p{margin:0;font-size:13px;line-height:1.3;color:var(--panneau-doux)}' +
    '.mc-icone{flex:none;width:44px;height:44px;border:0;border-radius:12px;background:transparent;color:var(--panneau-texte);display:inline-flex;align-items:center;justify-content:center;cursor:pointer}' +
    '.mc-icone:hover{background:color-mix(in srgb,var(--panneau-texte) 14%,transparent)}' +
    '.mc-chat .mc-icone:focus-visible{outline-color:var(--panneau-texte);outline-offset:-3px}' +
    '.mc-fil{position:relative;flex:1 1 0;min-height:120px;overflow-y:auto;padding:14px;display:flex;flex-direction:column;gap:10px;overscroll-behavior:contain}' +
    '.mc-msg{margin:0;max-width:88%;padding:9px 13px;border-radius:16px;line-height:1.45;white-space:pre-line;overflow-wrap:anywhere}' +
    '.mc-msg-miette{align-self:flex-start;background:var(--creme);color:var(--texte);border:1px solid var(--bord);border-bottom-left-radius:4px}' +
    '.mc-msg-toi{align-self:flex-end;background:var(--braise);color:var(--sur-plein);border-bottom-right-radius:4px}' +
    '@media (prefers-reduced-motion:reduce){html:not([data-animations="on"]) .mc-chat{animation:none}html:not([data-animations="on"]) .mc-faq-onglet svg{transition:none}}' +
    '.mc-barre,.mc-form,.mc-note{flex:none}' +
    '.mc-form{display:flex;flex-direction:column;gap:8px;margin:0;padding:12px 14px;border-top:1px solid var(--bord);background:var(--creme)}' +
    '.mc-champ{box-sizing:border-box;width:100%;min-height:52px;max-height:120px;resize:none;padding:10px 12px;border:1.5px solid var(--bord-champ);border-radius:12px;background:var(--champ);color:var(--texte);font:inherit;font-size:16px;line-height:1.4}' +
    '.mc-champ::placeholder{color:var(--doux);opacity:1}' +
    '.mc-ligne{display:flex;flex-wrap:wrap;align-items:center;gap:8px}' +
    '.mc-reste{flex:1 1 auto;font-size:12px;color:var(--doux)}' +
    '.mc-envoyer{min-height:44px;padding:0 18px;border:0;border-radius:999px;background:var(--braise);color:var(--sur-plein);font:inherit;font-size:14px;font-weight:700;cursor:pointer}' +
    '.mc-envoyer:hover{background:var(--braise-fonce)}' +
    '.mc-dicter{display:flex}.mc-dicter .pq-micro{width:44px;padding:0;justify-content:center}' +
    '.mc-note{margin:0;padding:0 14px 12px;background:var(--creme);font-size:12px;line-height:1.4;color:var(--doux)}' +
    '@media (max-width:640px){' +
      '.mc-lanceur{right:16px;bottom:16px;padding:4px}' +
      '.mc-lanceur-texte{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}' +
      '.mc-chat{right:8px;left:8px;bottom:8px;width:auto;height:calc(100vh - 88px);height:calc(100dvh - 88px);border-radius:18px}' +
    '}';

  var TETE = '<svg viewBox="0 0 120 120" aria-hidden="true" focusable="false"><path class="mc-mie" d="M14 78c0-30 20-52 46-52s46 22 46 52c0 14-10 22-24 22H38c-14 0-24-8-24-22z"></path><path class="mc-grigne" d="M40 42l8 12M58 36l8 12M76 42l8 12"></path><circle class="mc-trait" cx="48" cy="74" r="6"></circle><circle class="mc-trait" cx="72" cy="74" r="6"></circle><path class="mc-sourire" d="M52 86q8 7 16 0"></path></svg>';
  var CROIX = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true" focusable="false"><path d="M6 6l12 12M18 6L6 18"></path></svg>';
  var BOUCLE = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M4 12a8 8 0 1 0 2.4-5.7"></path><path d="M4 4v4h4"></path></svg>';
  var CHEVRON = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true" focusable="false"><path d="M6 9l6 6 6-6"></path></svg>';
  var MICRO = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><rect x="9" y="3" width="6" height="11" rx="3"></rect><path d="M5 11a7 7 0 0 0 14 0M12 18v3"></path></svg>';

  var GABARIT =
    '<button type="button" class="mc-lanceur" aria-haspopup="dialog" aria-expanded="false" aria-controls="mc-chat" data-mc="ouvrir">' +
      '<span class="mc-tete">' + TETE + '</span><span class="mc-lanceur-texte" data-mc-t="lanceur"></span></button>' +
    '<section id="mc-chat" class="mc-chat" role="dialog" aria-labelledby="mc-titre" aria-describedby="mc-note" hidden>' +
      '<div class="mc-barre"><span class="mc-tete">' + TETE + '</span>' +
        '<div class="mc-nom"><h2 id="mc-titre">Miette</h2><p data-mc-t="sousTitre"></p></div>' +
        '<button type="button" class="mc-icone" data-mc="recommencer">' + BOUCLE + '</button>' +
        '<button type="button" class="mc-icone" data-mc="fermer">' + CROIX + '</button></div>' +
      '<div class="mc-faq"><button type="button" class="mc-faq-onglet" aria-expanded="true" aria-controls="mc-faq" data-mc="faq"><span data-mc-t="suggestionsNom"></span>' + CHEVRON + '</button>' +
        '<div id="mc-faq" class="mc-sugg" role="group"></div></div>' +
      '<div class="mc-fil" tabindex="0" role="region"></div>' +
      '<form class="mc-form" novalidate>' +
        '<label class="pq-sr" for="mc-champ" data-mc-t="champ"></label>' +
        '<textarea id="mc-champ" class="mc-champ" rows="2" maxlength="' + MAX + '" aria-describedby="mc-clavier mc-reste" autocomplete="off"></textarea>' +
        '<span id="mc-clavier" class="pq-sr" data-mc-t="clavier"></span>' +
        '<div class="mc-ligne"><div class="mc-dicter" hidden>' +
          '<button type="button" class="pq-micro" aria-pressed="false" aria-describedby="mc-micro-statut" data-mc="micro">' + MICRO + '<span class="pq-sr" data-mc-t="micro"></span></button></div>' +
          '<span id="mc-reste" class="mc-reste"></span>' +
          '<button type="submit" class="mc-envoyer" data-mc-t="envoyer"></button></div>' +
        '<p id="mc-micro-statut" class="pq-micro-statut"></p>' +
      '</form>' +
      '<p id="mc-note" class="mc-note" data-mc-t="note"></p>' +
    '</section>' +
    '<div class="pq-sr" aria-live="polite" aria-atomic="true" data-mc-annonce></div>';

  var stockage = null;
  try { stockage = root.sessionStorage; } catch (e) {}
  function compteCourant() { try { return cleCompte(root.Auth && root.Auth.utilisateurCourant()); } catch (e) { return '*'; } }

  var etat = { lang: langue(doc.documentElement.lang), ouvert: false, fil: [], compte: '*', dictee: null, micro: '', faq: lireFaq(stockage) };
  var el = {};

  function $(sel) { return el.boite.querySelector(sel); }

  // Libellés de la langue courante (au montage et à chaque changement de langue de la page).
  function traduire() {
    var t = textes(etat.lang);
    Array.prototype.forEach.call(el.boite.querySelectorAll('[data-mc-t]'), function (n) { n.textContent = t[n.getAttribute('data-mc-t')]; });
    el.champ.setAttribute('placeholder', t.indice);
    el.fil.setAttribute('aria-label', t.filNom);
    $('[data-mc="fermer"]').setAttribute('aria-label', t.fermer);
    $('[data-mc="recommencer"]').setAttribute('aria-label', t.recommencer);
    $('[data-mc="fermer"]').setAttribute('title', t.fermer);
    $('[data-mc="recommencer"]').setAttribute('title', t.recommencer);
    $('[data-mc="micro"]').setAttribute('title', t.micro);
    majReste();
    majMicro();
    dessinerSuggestions();
    dessinerFil();
  }

  function bulle(role, texte) {
    var t = textes(etat.lang);
    var p = doc.createElement('p');
    p.className = 'mc-msg mc-msg-' + role;
    var qui = doc.createElement('span');
    qui.className = 'pq-sr';
    qui.textContent = (role === 'toi' ? t.toi : t.miette) + ' ';
    p.appendChild(qui);
    p.appendChild(doc.createTextNode(texte));
    return p;
  }

  function dessinerFil() {
    el.fil.textContent = '';
    el.fil.appendChild(bulle('miette', textes(etat.lang).bonjour));
    etat.fil.forEach(function (m) { el.fil.appendChild(bulle(m.role, m.texte)); });
    cadrerFil();
  }

  // La dernière question posée remonte en haut du fil : sa réponse se lit depuis le début.
  function cadrerFil() {
    var questions = el.fil.querySelectorAll('.mc-msg-toi');
    var derniere = questions[questions.length - 1];
    el.fil.scrollTop = derniere ? derniere.offsetTop - 14 : 0;
  }

  function majFaq() {
    el.sugg.hidden = !etat.faq;
    el.faq.setAttribute('aria-expanded', String(etat.faq));
  }

  function basculerFaq() {
    etat.faq = !etat.faq;
    if (stockage) ecrireFaq(stockage, etat.faq);
    majFaq();
    cadrerFil();
  }

  // Onglet « Questions fréquentes » : les 7 questions de la FAQ ; un clic pose la question.
  function dessinerSuggestions() {
    var t = textes(etat.lang);
    el.sugg.textContent = '';
    el.sugg.setAttribute('aria-label', t.suggestionsNom);
    faq(etat.lang).forEach(function (f) {
      var b = doc.createElement('button');
      b.type = 'button';
      b.setAttribute('data-mc', 'poser');
      b.setAttribute('data-q', f[1]);
      // Espaces insécables à l'affichage : pas de « » ? » seul à la ligne.
      b.textContent = f[1].replace(/ ([»?!:;])/g, ' $1').replace(/« /g, '« ');
      el.sugg.appendChild(b);
    });
    majFaq();
  }

  function annoncer(texte) {
    var z = el.annonce;
    z.textContent = '';
    setTimeout(function () { z.textContent = texte; }, 60);
  }

  function majReste() { el.reste.textContent = reste(el.champ.value, etat.lang); }

  function majMicro() {
    var t = textes(etat.lang);
    var b = $('[data-mc="micro"]');
    b.setAttribute('aria-pressed', String(!!etat.dictee));
    el.microStatut.textContent = etat.dictee ? t.microEcoute : etat.micro ? (t.microErreurs[etat.micro] || t.microErreurs.autre) : '';
  }

  function memoriser() { if (stockage) ecrireMemoire(stockage, etat.compte, etat.fil); }

  function ouvrir() {
    // Autre compte depuis le dernier passage (déconnexion, autre connexion dans l'onglet) : fil repris de zéro.
    var c = compteCourant();
    if (c !== etat.compte) { etat.compte = c; etat.fil = stockage ? lireMemoire(stockage, c) : []; dessinerFil(); }
    etat.ouvert = true;
    el.chat.hidden = false;
    el.lanceur.hidden = true;
    el.lanceur.setAttribute('aria-expanded', 'true');
    cadrerFil();
    el.champ.focus();
  }

  function fermer() {
    if (etat.dictee) etat.dictee.arreter();
    etat.ouvert = false;
    el.chat.hidden = true;
    el.lanceur.hidden = false;
    el.lanceur.setAttribute('aria-expanded', 'false');
    el.lanceur.focus();
  }

  function recommencer() {
    etat.fil = [];
    memoriser();
    dessinerFil();
    annoncer(textes(etat.lang).recommence);
    el.champ.focus();
  }

  function envoyer() {
    var question = el.champ.value.trim();
    if (!question || question.length > MAX) { el.champ.focus(); return; }
    var proche = root.Dictee && root.Dictee.suggestionProche;
    var r = repondre(question, etat.lang, proche);
    etat.fil = ajouter(ajouter(etat.fil, { role: 'toi', texte: question }), { role: 'miette', texte: r.texte });
    el.champ.value = '';
    majReste();
    dessinerFil();
    memoriser();
    annoncer(textes(etat.lang).miette + ' ' + r.texte);
  }

  // Dictée (dictee.js) : la phrase s'insère au curseur du champ, qu'on relit avant d'envoyer.
  function basculerMicro() {
    if (etat.dictee) { etat.dictee.arreter(); return; }
    if (!root.Dictee) return;
    var d = root.Dictee.ecouter({
      langue: etat.lang,
      surTexte: function (phrase) {
        var r = root.Dictee.inserer(el.champ.value, el.champ.selectionStart, el.champ.selectionEnd, phrase);
        el.champ.value = r.texte.slice(0, MAX);
        majReste();
        el.champ.focus();
        try { el.champ.setSelectionRange(Math.min(r.curseur, MAX), Math.min(r.curseur, MAX)); } catch (e) {}
      },
      surFin: function (raison) {
        etat.dictee = null;
        etat.micro = raison || '';
        majMicro();
        if (raison) annoncer(el.microStatut.textContent);
      }
    });
    if (!d) return;
    etat.dictee = d;
    etat.micro = '';
    majMicro();
    annoncer(textes(etat.lang).microEcoute);
  }

  function monter() {
    if (el.boite || !doc.body) return;
    var style = doc.createElement('style');
    style.textContent = CSS;
    doc.head.appendChild(style);
    var boite = doc.createElement('div');
    boite.className = 'mc';
    boite.setAttribute('data-miette-chat', '');
    boite.innerHTML = GABARIT;
    doc.body.appendChild(boite);
    el = {
      boite: boite, lanceur: boite.querySelector('.mc-lanceur'), chat: boite.querySelector('.mc-chat'),
      fil: boite.querySelector('.mc-fil'), faq: boite.querySelector('.mc-faq-onglet'), sugg: boite.querySelector('.mc-sugg'), form: boite.querySelector('.mc-form'),
      champ: boite.querySelector('#mc-champ'), reste: boite.querySelector('#mc-reste'),
      microStatut: boite.querySelector('#mc-micro-statut'), annonce: boite.querySelector('[data-mc-annonce]')
    };
    etat.compte = compteCourant();
    etat.fil = stockage ? lireMemoire(stockage, etat.compte) : [];

    // Micro seulement si le navigateur reconnaît la voix (pas Firefox).
    if (root.Dictee && root.Dictee.disponible()) boite.querySelector('.mc-dicter').hidden = false;

    boite.addEventListener('click', function (ev) {
      var b = ev.target.closest ? ev.target.closest('[data-mc]') : null;
      if (!b) return;
      var a = b.getAttribute('data-mc');
      if (a === 'ouvrir') ouvrir();
      else if (a === 'fermer') fermer();
      else if (a === 'recommencer') recommencer();
      else if (a === 'micro') basculerMicro();
      else if (a === 'faq') basculerFaq();
      else if (a === 'poser') { el.champ.value = b.getAttribute('data-q').slice(0, MAX); envoyer(); }
    });
    el.form.addEventListener('submit', function (ev) { ev.preventDefault(); envoyer(); });
    el.champ.addEventListener('input', majReste);
    el.champ.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing) { ev.preventDefault(); envoyer(); }
    });
    // Échap ferme le chat (la dictée en cours capte Échap avant, pour s'arrêter seule).
    el.chat.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape' || ev.key === 'Esc') { ev.preventDefault(); ev.stopPropagation(); fermer(); }
    });
    traduire();
  }

  // Langue : suit la page (boot.js pose lang sur <html> et émet pq:rendu à chaque rendu).
  doc.addEventListener('pq:rendu', function (ev) {
    var l = langue(ev.detail && ev.detail.lang);
    if (!el.boite) { etat.lang = l; monter(); return; }
    if (l !== etat.lang) { etat.lang = l; traduire(); }
  });
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', monter);
  else monter();
})(this);
