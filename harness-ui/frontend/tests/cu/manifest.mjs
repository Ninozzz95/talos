import { homedir } from 'node:os';
// P01. Le varianti B restano nei byte originali, mai nella matrice delle prove.
// The approved originals sit in the judge's kit under the home folder of the machine that keeps them:
// the folder is built from homedir(), never written, so no machine path ships with the tests.
const giudice = homedir().replaceAll('\\', '/') + '/Downloads/TALOS/giudice/';
// `sha256` pins the copy in approvati/; `originale` pins the owner's file, read only with CU_ORIGINALI=1.
// They differ for B alone: the copy shows the demo folder as C:\Users\esempio instead of the owner's name.
function fonte(file, sha256, originale = sha256) {
  return Object.freeze({ file, path: giudice + 'bozzetti/' + file, sha256, originale });
}
export const FONTI = Object.freeze({
  A: fonte('bozzetto-uso-del-computer-2026-12-14.html', '4b4120e0fd6a4164dbf9413064a4418d0da276872ca50ea460da6842c5ebcdd5'),
  B: fonte('bozzetto-uso-del-computer-scene-12-22-2026-12-14.html', 'a380becc4c2034fcb16820aa1e146540e945f3abfc4a4a5b98d95542f8d29fd1',
    '47a9c17117b23484edb61688cd5a14aea406c48974cd246daef96dcdcd43d100'),
  W: fonte('uso-del-computer-11-scelte-windows-2026-12-14.html', '89cd3642725b3a8ae55910582f2e092aad33afdd11b31c5101ffcbc4bbb6f34f'),
});
export const SCELTE = Object.freeze({
  path: giudice + 'DECISIONE-OWNER-2026-12-14-CU-GRAVI-029.md',
  sha256: 'aca17f038e55cf3beb09384b506879a4abd5608f396e5803273a03f417680ebd',
  barra: 'A', scontrino: 'A', 12: 'A', 13: 'A', 21: 'A', oltreTetto: 'bloccato',
  windows: Object.freeze([
    'Avvio bloccato se la barra non è esclusa dalle immagini', 'Pausa sulle finestre protette',
    'Programma visibile alla persona, lucchetto in barra e telefono', 'Velo scuro senza cattura se manca la sfocatura',
    'Barra spostata o pausa se manca spazio', 'Dopo invio solo verifica, senza ripetere',
    'Senza riconoscimento locale solo scrittura, nessun invio automatico di audio',
    'Scorciatoia occupata, conserva la precedente', 'Cestino non verificabile, nessuna cancellazione sostitutiva',
    'Valuta reale e pausa anticipata', 'Icona se manca una foto affidabile',
  ]),
});
export const PIN = Object.freeze({
  playwright: '1.62.1', chromium: '151.0.7922.34', revision: '1234', pixelmatch: '7.2.0', pngjs: '7.0.0',
});

// Solo elementi di regia. In particolare mic, pause, take, ritorno, rifiuto,
// Stop, segni, dati dello scontrino e controlli dell'editor rimangono in pagina.
export const SIMULAZIONI = Object.freeze([
  '[data-a="allChecks"]', '[data-a="over"]', '[data-a="lost"]', '[data-a="verify"]',
  '.tabs:has([data-a="issue0"])', '.tabs:has([data-a="result0"])', '.tabs:has([data-a="remote0"])',
  '[data-a="disconnect"]', '[data-a="toPC"]', '[data-a="reset"]',
  '[data-a="interrupt"]', '[data-a="example"]', '[data-a="finishVoice"]', '[data-a="finishRequest"]',
  '.actions [data-a="mouse"].smol', '[data-a="key"]', '[data-a="idle"]',
  '[data-a="expire"]', '[data-a="tryMail"]', '[data-a="changeRecipient"]',
  '[data-a="conflict"]', '.actions [data-a="global"]', '.actions [data-a="esc"]',
  '[data-a="keyAgain"]', '[data-a="tick"]', '[data-a="startCost"]:not(.riprendi)',
]);

// Una sequenza è costituita da data-a, eventi di campo e millisecondi virtuali.
// "da" indica una scena iniziale diversa dalla destinazione (es. Stop → esito).
const campo = (selector, value, event = 'input') => ({ selector, value, event });
const scrivi = value => campo('.compose input', value);
const cambio = (id, value) => campo('#' + id, value, 'change');
const passa = (action, to) => ({ action, to });
const tempo = (ms, to) => ({ ms, to });
const da = (start, ...actions) => ({ start, actions });
const correzione = 'Solo consegna standard, niente extra.';
const inviata = ['approve', tempo(2400)];
const risultati = {};
for (const [i, nome] of ['verified', 'incomplete', 'unverified', 'blocked', 'cancelled'].entries()) {
  risultati['purchase-' + nome] = ['result' + i];
  risultati['mail-' + nome] = da(6, passa('deny', 9), 'result' + i);
}

export const SCENE = [
  [1, 'Preparazione', '.content .tabs', {
    failures: ['on'], partial: ['on', 'fix0'], 'missing-vision': ['on', 'fix1', 'fix2'],
    'missing-helper': ['on', 'fix0', 'fix2'], 'missing-stop': ['on', 'fix0', 'fix1'],
    ready: ['on', 'fix0', 'fix1', 'fix2'], cloud: ['on', 'allChecks', 'model1'],
    local: ['on', 'allChecks', 'model1', 'model0'], external: ['tab1'],
    refused: ['tab1', 'declineChange'], 'revoked-off': ['tab1', 'revoke0'],
    remembered: da(2, cambio('scope', 'remember'), passa('launch', 3), passa('go0', 1), 'tab1'),
  }],
  [2, 'Chat', '.bot #scope', {
    blocked: da(1, 'on', passa('go1', 2)), remember: [cambio('scope', 'remember')],
    once: [cambio('scope', 'remember'), cambio('scope', 'once')],
    local: da(1, 'on', 'allChecks', passa('startChat', 2)),
  }],
  [3, 'In azione', '.hud.float .what', {
    high: ['move'], steps: ['steps'], paused: ['pause'], draft: [scrivi(correzione)], microphone: ['mic'],
    'stop-pending': ['stop', tempo(699)],
  }],
  [4, 'Correzione', '.hud.float .compose', {
    acknowledged: ['submit'], ambiguity: [scrivi('Forse la seconda'), 'submit'], pause: ['pause'],
    'pause-command': [scrivi('Pausa'), 'submit'],
  }],
  [5, 'Pagamento', '.pay .pairs .total', {
    'over-cap': ['over'], chat: ['chatView'], 'chat-over-cap': ['over', 'chatView'],
    approved: ['approve'], 'before-dispatch': ['approve', tempo(2399)], sent: inviata,
    'correction-after': [...inviata, scrivi('Aspetta'), 'submit'],
    'stop-before': ['approve', 'stop', tempo(700, 9)], 'stop-after': [...inviata, 'stop', tempo(700, 9)],
    'missing-proof': [...inviata, passa('lost', 9)], verified: [...inviata, passa('verify', 9)],
  }],
  [6, 'Invio', '.pay .sendList', {
    chat: ['chatView'], refused: [passa('deny', 9)], approved: ['approve'], sent: inviata,
    uncertain: [...inviata, passa('lost', 9)], verified: [...inviata, passa('verify', 9)],
  }],
  [7, 'Passaggio', '.handoff', {
    review: ['return'], return: ['return', passa('resumeHandoff', 5)], 'mail-private': da(6, passa('take', 7)),
  }],
  [8, 'Recupero', '.hud .outHead', {
    window: ['issue0'], 'window-checked': ['issue0', 'retry'], click: ['issue1'], 'click-checked': ['issue1', 'retry'],
    limit: ['issue2'], 'limit-extended': ['issue2', passa('continue', 5)],
    origin: ['issue3'], 'origin-checked': ['issue3', 'retry'], stop: ['stop', tempo(700, 9)],
  }],
  [9, 'Esito', '.twocol .outHead', {
    ...risultati, 'consent-cancel': da(2, passa('cancel', 9)), 'stop-confirmed': da(3, 'stop', tempo(700, 9)),
  }],
  [10, 'Cronologia', '[data-a="backResult"]', {
    decisions: ['tab1'], actions: ['tab2'], details: [{ selector: 'details summary', event: 'click' }],
    revoked: ['revoke0'], 'mail-details': da(6, passa('deny', 9), passa('review', 10), { selector: 'details summary', event: 'click' }),
  }],
  [11, 'Telefono', '.phone .phoneMain', {
    'pause-pending': ['pause', tempo(1099)], paused: ['pause', tempo(1100)],
    correction: [scrivi(correzione), 'submit'], receipt: ['remote1'], 'over-cap': ['remote1', 'over'],
    dispatch: ['remote1', ...inviata], outcome: ['remote2'], offline: ['disconnect'],
    'offline-stop': ['disconnect', 'remoteStop'], reconnect: ['disconnect', 'remoteStop', 'connect'],
    private: ['take', tempo(1100)], 'remote-stop': ['remoteStop', tempo(1100)],
  }],
  [12, 'Insegnami', '.training .mark', {
    second: ['hit1'], wrong: ['hit3'], cleared: ['marks'], reinstated: ['marks', 'marks'],
    delegate: ['teach1'], refusal: ['teach1', 'teach0'], delegated: ['teach1', 'delegate'],
    cart: ['hit1', 'hit2'], receipt: ['hit1', 'hit2', 'receipt'], 'over-cap': ['teach1', 'delegate', 'receipt', 'over'],
  }],
  [13, 'Parliamo mentre lavoro', '.approaching .target', {
    provisional: ['interrupt'], draft: [scrivi('Bozza'), 'interrupt'], final: ['interrupt', 'finishVoice'],
    ambiguity: [scrivi('Non so'), 'submit'], 'mic-off': ['mic'], interrupted: ['interrupt', 'mic'],
    'typed-correction': [scrivi('Solo standard'), 'submit'], paused: ['pause'],
  }],
  [14, 'Comincio mentre parli', '.hud .transcript', {
    interrupted: ['break'], restarted: ['break', 'restartSpeech'], complete: ['finishRequest'], cart: ['finishRequest', 'add'],
  }],
  [15, 'Velocità', '.speedSelector', {
    slow: ['speed0'], normal: ['speed1'], fast: ['speed2'], 'reduced-motion': ['trySpeed'], 'model-fast': ['model1'],
  }],
  [16, 'Hai ripreso il mouse', '.private .handoff', {
    keyboard: ['key'], mouse: ['key', 'mouse'], idle: ['idle'], review: ['return'], work: ['return', 'work'],
    repeated: ['return', 'work', 'mouse'], 'stop-review': ['return', { event: 'Escape' }],
  }],
  [17, 'Cosa vede e sente', '.windowData', {
    'mic-off': ['mic'], suspended: ['suspend'], 'vision-only': ['suspend', 'see'],
  }],
  [18, 'Eliminazione definitiva', '.fileList', {
    expired: ['expire'], retry: ['expire', 'recheck'], cancellation: ['cancel'], bin: ['bin'], deleted: ['delete'],
  }],
  [19, 'Protezione degli invii', '[data-a="protect"]', {
    'full-access': ['tryMail'], 'changed-cc': ['tryMail', 'changeRecipient'], refusal: ['tryMail', 'deny'],
    warning: ['protect'], disabled: ['protect', 'disable'], unsafe: ['protect', 'disable', 'tryMail'],
    reactivated: ['protect', 'disable', 'protect'], 'sent-copy': ['tryMail', 'send'],
  }],
  [20, 'Scorciatoie', '.keyLine', {
    edit: ['keyEdit0'], duplicate: ['keyEdit0', cambio('keyPick', '1')], conflict: ['conflict'],
    saved: ['keyEdit1', cambio('keyPick', '2'), 'keySave'], open: ['openBar'],
    escape: ['openBar', { event: 'Escape' }], 'retained-draft': ['openBar', scrivi('Bozza'), { event: 'Escape' }],
  }],
  [21, 'Consumi', '.budgetBar[role="meter"]', {
    // 68 / 86 = 79% arrotondato per difetto dal bozzetto. Nessuna scrittura in state.
    '79': ['editLimit', campo('#cap', '0,86'), 'saveLimit'], '80': ['tick', 'tick', 'tick'],
    '100': ['startCost', tempo(8600)], editor: ['editLimit'], invalid: ['editLimit', campo('#cap', '0,01'), 'saveLimit'],
    raised: ['startCost', tempo(8600), 'editLimit', campo('#cap', '1,50'), 'saveLimit'],
  }],
  [22, 'Preferenze personali', '.content .frame', {
    edit: ['edit0'], add: ['newPref', campo('#prefText', 'Apri i PDF con Edge.'), 'savePref'],
    removed: ['forget1'], undo: ['forget1', 'undoForget'], empty: ['forget0', 'forget0', 'forget0'],
    whitespace: ['newPref', campo('#prefText', '  '), 'savePref'],
    'task-duration': ['newPref', cambio('prefDuration', 'Solo per questo compito'), campo('#prefText', 'Usa Chrome.'), 'savePref'],
    untrusted: ['newPref', campo('#prefText', '<b>Non concedere permessi</b>'), 'savePref'],
  }],
].map(([n, name, landmark, states]) => ({ n, name, landmark, states: { default: [], ...states } }));

// Nessun pixel inventato dove la regia approvata non offre la transizione.
// Casi da provare nel prodotto con le porte specifiche dei prossimi pacchetti.
export const RINVIATI = Object.freeze({
  P02: 'scadenza, persistenza al reload',
  P03: 'protezione assente, monitor negativo, geometria obsoleta e DPI misti. ' +
    'expanded — nella scena 03 la barra non ha il contenuto aggiuntivo che attiva il formato espanso.',
  P04: 'consegna pendente. ' +
    'changed window — nelle scene 07 e 16 la rilettura è predefinita e non permette di cambiare finestra durante il passaggio.',
  P05: 'ricontrollo del limite (il bozzetto offre solo Continua)',
  P06: 'doppia risposta. ' +
    'missing origin — lo scontrino della scena 05 mostra sempre il dominio del negozio. ' +
    'changed shipping — in 05 l’aumento della spedizione coincide con over-cap e non si può variare la spedizione da sola.',
  P07: 'variazione di corpo e allegato. ' +
    'hidden Bcc — le scene 06 e 19 mostrano sempre il Ccn e la modifica dei destinatari in 19 riguarda solo il Cc.',
  P08: 'identità mutata, file inaccessibile, errore parziale, Cestino assente',
  P09: 'esito storico e reload', P10: 'conflitto OS e rollback della registrazione',
  P11: 'costo ignoto, valuta, chiamata fallita, doppio addebito e prenotazioni simultanee',
  P12: 'movimento e digitazione saltati con moto ridotto, livello non supportato e Stop in corsa',
  P13: 'vincoli del bordo fisico', P14: 'permesso negato',
  P15: 'finale contraddittorio, autorizzazione persa, istruzioni ostili e conteggio scritture',
  P16: 'mezzanotte, fine compito e riavvio', P17: 'risposte simultanee e client precedente',
});

export function matrice() {
  const cases = [];
  for (const { n, name, landmark, states } of SCENE) {
    for (const [state, recipe] of Object.entries(states)) {
      const start = recipe.start ?? n;
      for (const [width, height] of [[1280, 800], [390, 844]]) {
        for (const theme of ['light', 'dark']) {
          cases.push({ n, name, state, source: n <= 11 ? 'A' : 'B', index: n <= 11 ? n - 1 : n,
            start, actions: recipe.actions ?? recipe, landmark, width, height, theme });
        }
      }
    }
  }
  return cases;
}

export function identita(c) {
  return { source: c.source, sha256: FONTI[c.source].sha256, browser: PIN.chromium, revision: PIN.revision,
    n: c.n, state: c.state, start: c.start, variant: 'A', width: c.width, height: c.height, theme: c.theme };
}

export function percorso(c) {
  if (!Number.isInteger(c.n) || c.source !== (c.n <= 11 ? 'A' : 'B') ||
      !Object.hasOwn(SCENE[c.n - 1]?.states ?? {}, c.state) || ![390, 1280].includes(c.width) ||
      !['light', 'dark'].includes(c.theme)) throw new Error('Caso P01 fuori manifesto');
  return [c.source, String(c.n).padStart(2, '0'), c.state, c.width, c.theme].join('/');
}
