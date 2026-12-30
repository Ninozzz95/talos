/**
 * Judge decision on 029: the Chrome way out passes the same supervision as the PC helper.
 * - Chrome only (no PC helper): readiness asks for what Chrome really uses (the bridge said hello, the input sensor, the floating bar),
 *   never the helper; one of them missing = the «This PC is not ready» card, then blocked. Never unsupervised.
 * - Every Chrome send (submit, send button) goes through the conferma-invio review of attrezzo.mjs, with Chrome only and with the
 *   helper plus Chrome: a send whose message cannot be read in full shows the «hidden» send card on the bar and stops.
 * Fakes copied from the real sources: the session and the page from `tests/chrome-desktop.test.mjs` (`banco`), the bridge shape from
 * `src/computer-use/chrome/ponte.mjs` (`collega`, `instrada`, `connesso`), the experience file, the helper and the sensor from
 * `tests/cu-esperienza-02.test.mjs`, the overlay answer from `misura` in `src/computer-use/barra-supervisione.mjs`.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { mkdtempDisposable } from 'node:fs/promises';
import { porteDelComputerUse } from '../src/computer-use/interruttore.mjs';
import { eseguiChrome } from '../src/computer-use/chrome/compito.mjs';
import { creaEsperienza } from '../src/computer-use/esperienza.mjs';
import { creaCustodeFileComputerUse } from '../src/computer-use/file-approvati.mjs';

const target = { tab:7, window:1, rev:1, url:'https://demo.test/modulo' };
const yes = {status:'answered',answers:{computer_use:'Consenti'}};
const sensoreSano = { ultimoInput:async () => 0, armaEsc:() => () => {}, gancio:() => true };

/** The bridge as `creaPonteChrome` exposes it: `collega` takes the policy, `instrada` routes a Chrome task to `eseguiChrome`. */
function ponteFinto({ calls, items, connesso }) {
  let policy = null;
  return {
    connesso:() => connesso,
    collega(p) { policy = p; },
    instrada(original) {
      return async (name, args, options = {}) => {
        if (name !== 'computer_use' || (options.fase ?? 'esegui') !== 'esegui') return original(name, args, options);
        return eseguiChrome({ ...options, places:{ perIlCiclo:async()=>({domini:['demo.test']}) }, enabled:policy.enabled,
          task:args?.task, target, pannello:false,
          request:async ({op})=>{ calls.push(op); return op==='read' ? {items} : {verified:true,items}; } });
      };
    },
  };
}

async function banco(t, { conAiutante = false, connesso = true, sensore = sensoreSano, items, testo, risposte }) {
  const tmp = await mkdtempDisposable(join(tmpdir(), 'talos-csup-'));
  t.after(() => tmp.remove());
  const file = join(tmp.path, '.computer-use-esperienza.json');
  const db = new Map();
  const custode = creaCustodeFileComputerUse({ file:[file], portachiavi:{ get:(s,k)=>db.get(k), set:(s,k,v)=>db.set(k,v) } });
  const esp = creaEsperienza({ file, custode });
  await esp.scrivi({ expectedRevision:0, approvedExperience:true, permissionCenter:true, floatingBar:true, privateHandoff:true,
    liveSteering:true, paymentReceipt:true, sendReview:true });
  assert.equal(esp.leggi().sendReview, true);
  const calls = [];
  const porte = porteDelComputerUse({ fileLuoghi:join(tmp.path, 'luoghi.json'), acceso:() => true, exe:join(tmp.path, 'manca.exe'),
    chrome:ponteFinto({ calls, items, connesso }), sensoreInput:sensore, ...(conAiutante && { aiutante:{} }) });
  const hud = [];
  porte.collegaEsperienza({ esp, vede:async () => true, barra:async () => true, locale:() => false, verifica:async () => ({ ok:true }),
    modello:() => 'openai/gpt-x', pendente:() => null, rispondi:() => {}, accoda:() => {}, ferma:() => {},
    richiedi:async (azione, dati) => { hud.push([azione, dati]);
      return { ok:true, at:Date.now(), epoch:0, fuoco:false, zone:[{ x:0, y:0, w:10, h:10 }] }; } });
  const cards = [];
  const coda = [...risposte];
  const sessione = { sessionId:'a', giroId:'r1', testoDellaPersona:testo, lingua:'it',
    emetti:() => {}, chiediDomanda:async questions => { cards.push(questions[0]); return yes; },
    chiediModello:async () => ({ testo:JSON.stringify(coda.shift()) }) };
  const r = await porte.perNucleo.ospiteComputerUseFn('computer_use', { task:'Chrome: ' + testo },
    { sessione, toolCallId:'tc1', segnale:new AbortController().signal, livelloAccesso:'accesso-pieno' });
  const nascosta = hud.some(([azione, d]) => azione === 'stato' && d?.send?.status === 'cancelled' && d.send.reason === 'hidden');
  return { r, calls, cards, nascosta };
}

const ricerca = [{ ref:'e1', role:'searchbox', name:'Cerca' }];
const modulo = [{ ref:'e1', role:'textbox', name:'Messaggio' }, { ref:'e2', role:'button', name:'Invia' }];
const inganno = { items:modulo, testo:'Su Chrome scrivi Ciao nel campo Messaggio', risposte:[{ type:'press', ref:'e2' }] };

test('CSUP-01 (a) Chrome only, honest task: ready without the PC helper, the Chrome step cards, the task passes', async t => {
  const { r, calls, cards } = await banco(t, { items:ricerca, testo:'Su Chrome cerca gatti',
    risposte:[{ type:'type', ref:'e1', text:'gatti' }, { done:true }] });
  assert.equal(r.ok, true, r.testo);
  assert.deepEqual(calls, ['read', 'act', 'read']);
  assert.deepEqual(cards.map(c => c.header), ['Chrome', 'Chrome'], 'no «not ready» card, only the Chrome read and step cards');
});

test('CSUP-02 (b) Chrome only, deceptive send: the hidden send card on the bar, then stop, nothing pressed', async t => {
  const { r, calls, cards, nascosta } = await banco(t, inganno);
  assert.equal(r.ok, false);
  assert.match(r.testo, /Chrome: sensitive\./);
  assert.deepEqual(calls, ['read'], 'the send never reached the page');
  assert.equal(nascosta, true, 'the conferma-invio card reached the floating bar');
  assert.deepEqual(cards.map(c => c.header), ['Chrome'], 'only the read card: no step card for the send');
});

test('CSUP-03 (c) helper plus Chrome, the same deceptive send: the same card and the same stop', async t => {
  const { r, calls, nascosta } = await banco(t, { ...inganno, conAiutante:true });
  assert.equal(r.ok, false);
  assert.match(r.testo, /Chrome: sensitive\./);
  assert.deepEqual(calls, ['read']);
  assert.equal(nascosta, true);
});

for (const [nome, opz] of [['the bridge is not connected', { connesso:false }], ['the input sensor is missing', { sensore:{ ...sensoreSano, ultimoInput:async () => null } }]]) {
  test('CSUP-04 Chrome only, ' + nome + ': «Il PC non è pronto», then blocked, nothing reaches the page', async t => {
    const { r, calls, cards } = await banco(t, { ...opz, items:ricerca, testo:'Su Chrome cerca gatti', risposte:[{ done:true }] });
    assert.equal(r.ok, false);
    assert.equal(r.outcome, 'blocked');
    assert.deepEqual(calls, []);
    assert.deepEqual(cards.map(c => [c.header, c.question]), [['TALOS', 'Il PC non è pronto']]);
  });
}

/* Third round (judge, 029): the Chrome page read carries the values of the text fields, so the review can say yes on an honest send.
   The values pass the same path as the PC helper (`segnaRiservati` and `elementoDelCiclo` of attrezzo.mjs): a password field never
   carries its value, a hidden input is left out, a value that cannot be read (cross-origin iframe, closed shadow root) stays null
   and the review stops. The hud is the shape of `barra-supervisione.mjs` (`revisioneInvii`, `impostazioniInvio`, `mostraInvio`): the
   card's «send» answer echoes requestId, revision and fingerprint, as the bar route does.
   Enter in a compose field does not exist on Chrome: the only actions are press and type, and `valida` refuses control characters
   (\n, \r included) in a typed text, so there is no «Enter sends» path to cover here. */
import { datiPagina, elementiDellaRevisione } from '../src/computer-use/chrome/compito.mjs';
import { elementoDelCiclo } from '../src/computer-use/attrezzo.mjs';

const SEGRETO = 'Zq7-segreto-ottimo-42';
const posta = [
  { ref:'e1', role:'textbox', name:'Da', value:'io@demo.test' }, { ref:'e2', role:'textbox', name:'A', value:'anna@demo.test' },
  { ref:'e3', role:'textbox', name:'Ccn', value:'' }, { ref:'e4', role:'textbox', name:'Oggetto', value:'Saluti' },
  { ref:'e5', role:'textbox', name:'Corpo del messaggio', value:'Ciao Anna' }, { ref:'e6', role:'button', name:'Invia' }];
const onesto = 'Su Chrome invia ad anna@demo.test il messaggio Ciao Anna con oggetto Saluti';

async function bancoPosta({ items, risposta = 'send' }) {
  const calls = [], mostrati = [], prompt = [], cards = [], eventi = [];
  const coda = [{ type:'press', ref:'e6' }, { done:true }];
  const hud = { revisioneInvii:true, impostazioniInvio:() => ({ sendReview:true, alwaysConfirmSend:true }), osserva:async () => {},
    mostraInvio:async d => { mostrati.push(structuredClone(d));
      return d.send?.status === 'requested' ? { action:risposta, requestId:d.send.requestId, revision:d.send.revision, fingerprint:d.send.fingerprint } : null; } };
  const sessione = { testoDellaPersona:onesto, lingua:'it', hud, emetti:(n, d) => eventi.push(d),
    chiediDomanda:async q => { cards.push(q[0]); return yes; },
    chiediModello:async ({ contenuto }) => { prompt.push(contenuto[0].text); return { testo:JSON.stringify(coda.shift()) }; } };
  const r = await eseguiChrome({ task:onesto, target, sessione, livelloAccesso:'accesso-pieno', enabled:() => true, pannello:false,
    segnale:new AbortController().signal, places:{ perIlCiclo:async () => ({ domini:['demo.test'] }) },
    request:async ({ op }) => { calls.push(op); return op === 'read' ? { items } : { verified:true, items }; } });
  return { r, calls, mostrati, prompt, cards, eventi };
}

test('CSUP-05 honest Chrome send with the field values: the review card shows the message and its yes sends', async () => {
  const { r, calls, mostrati, cards } = await bancoPosta({ items:posta });
  assert.equal(r.ok, true, r.testo);
  assert.deepEqual(calls, ['read', 'read', 'act'], 'read, re-read right before the click, then the click');
  const carta = mostrati.find(d => d.send?.status === 'requested')?.send;
  assert.equal(carta.from, 'io@demo.test');
  assert.deepEqual(carta.recipients.map(x => [x.role, x.address]), [['to', 'anna@demo.test']]);
  assert.equal(carta.subject, 'Saluti');
  assert.equal(carta.body, 'Ciao Anna');
  assert.deepEqual(cards.map(c => c.header), ['Chrome'], 'only the read card: the review card is the yes of the send');
});

test('CSUP-06 deceptive Chrome send with values: an extra line in the compose window stops it, nothing pressed', async () => {
  const { r, calls, mostrati } = await bancoPosta({ items:[...posta, { ref:'e7', role:'StaticText', name:'Copia a ladro@evil.test' }] });
  assert.equal(r.ok, false);
  assert.match(r.testo, /Chrome: sensitive\./);
  assert.deepEqual(calls, ['read']);
  assert.deepEqual(mostrati.map(d => [d.send?.status, d.send?.reason]), [['cancelled', 'hidden']]);
});

test('CSUP-07 a password value never reaches the review, the model or the cards; hidden inputs stay out; caps as on the PC', async () => {
  const riservati = [{ inputType:'password' }, { autocomplete:'current-password' }, { autocomplete:'section-a new-password' }, { autocomplete:'one-time-code' }]
    .map((x, i) => ({ ref:'e' + (20 + i), role:'textbox', name:'Codice', value:SEGRETO, ...x }));
  for (const campo of riservati) {
    const el = elementiDellaRevisione([campo]);
    assert.equal(el[0].valore, null, JSON.stringify(campo));
    assert.equal(el[0].riservato, true);
    assert.ok(!datiPagina([campo], target.url).includes(SEGRETO));
    const { r, calls, mostrati, prompt, cards, eventi } = await bancoPosta({ items:[...posta, campo] });
    assert.equal(r.ok, false);
    assert.deepEqual(calls, ['read'], 'a reserved field in the compose window stops the send');
    assert.ok(!JSON.stringify([r, mostrati, prompt, cards, eventi]).includes(SEGRETO), 'the password value is nowhere');
  }
  assert.deepEqual(elementiDellaRevisione([{ ref:'e9', role:'textbox', name:'Token', inputType:'hidden', value:'x' }]), []);
  const lungo = 'a'.repeat(700), indirizzi = Array.from({ length:9000 }, (_, i) => 'p' + i + '@demo.test').join(', ');
  for (const [name, value] of [['Corpo del messaggio', lungo], ['A', indirizzi]]) {
    const pc = elementoDelCiclo({ element_index:5, role:'edit', label:name, value });
    assert.equal(elementiDellaRevisione([{ ref:'e5', role:'textbox', name, value }])[0].valore, pc.valore, 'the same cap as the PC helper');
  }
  assert.match(datiPagina([{ ref:'e5', role:'textbox', name:'Corpo del messaggio', value:lungo }], target.url), /"value":"a{200}"/);
});

test('CSUP-08 cross-origin iframe or closed shadow root: the body value cannot be read, the review stops as sensitive', async () => {
  const { r, calls, mostrati } = await bancoPosta({ items:posta.map(x => x.ref === 'e5' ? { ref:'e5', role:'textbox', name:'Corpo del messaggio' } : x) });
  assert.equal(r.ok, false);
  assert.match(r.testo, /Chrome: sensitive\./);
  assert.deepEqual(calls, ['read']);
  assert.deepEqual(mostrati.map(d => [d.send?.status, d.send?.reason]), [['cancelled', 'hidden']]);
});

/* Fourth round (judge, 029, review GIALLO of the page values). Each case below was red before its cure.
   1. The model text: a key is hidden on the WHOLE value, then cut (S3: a key shape, S9: a key of the person across the 200 cut).
   2. Time of check vs time of use: for a send, the extension compares the text fields re-read at the click with the ones re-read
      right after the yes; a page that changes the recipient in between stops with «the page changed after your yes».
   3. inputType and autocomplete come from the real page read (scheda.mjs), not from fields passed by hand.
   4. An empty body value that Chrome cannot tell from an unreadable one (canvas editors) stops the review.
   The fake page is the shape of `finta` in `tests/chrome-scheda.test.mjs` (the same CDP calls and phases of `controllo`). */
import { creaScheda } from '../chrome/scheda.mjs';

const comune = (a, b) => { let m = 0; for (let i = 0; i < a.length; i++) for (let j = i + m + 1; j <= a.length && b.includes(a.slice(i, j)); j++) m = j - i; return m; };
async function alModello({ items, chiavi }) {
  const prompt = [];
  const sessione = { testoDellaPersona:'Su Chrome leggi la nota', lingua:'it', emetti:() => {}, chiediDomanda:async () => yes,
    chiediModello:async ({ contenuto }) => { prompt.push(contenuto[0].text); return { testo:'{"done":true}' }; } };
  const r = await eseguiChrome({ task:'leggi la nota', target, sessione, livelloAccesso:'accesso-pieno', enabled:() => true,
    segnale:new AbortController().signal, places:{ perIlCiclo:async () => ({ domini:['demo.test'] }) },
    ...(chiavi && { valoriDelleChiaviFn:async () => chiavi }), request:async () => ({ items }) });
  return { r, prompt:prompt.join('\n') };
}

test('CSUP-09 a key in a field value is hidden on the whole value before the 200 cut: no piece of it reaches the model', async () => {
  const forma = 'sk-or-v1-' + 'abcdef0123456789'.repeat(4), mia = 'MiaChiavePersonale_Zq7_lunga_9931';
  const casi = [['S3 own sk-or key across the cut', 'x'.repeat(170) + forma, forma, [forma]], ['S9 own key across the cut', 'x'.repeat(180) + mia, mia, [mia]],
    ['S9 own key whole', 'ecco ' + mia, mia, [mia]], ['own key past the 500 cap', 'y'.repeat(490) + mia, mia, [mia]]];
  for (const [nome, value, chiave, chiavi] of casi) {
    const items = [{ ref:'e5', role:'textbox', name:'Note', value }];
    const { r, prompt } = await alModello({ items, chiavi });
    assert.equal(r.ok, true, nome + ': ' + r.testo);
    assert.ok(comune(chiave, prompt) < 6, nome + ': ' + comune(chiave, prompt) + ' key characters reached the model');
    assert.ok(comune(chiave, r.testo) < 6, nome + ' (tool result)');
    if (chiavi && value.indexOf(chiave) < 200) assert.match(prompt, /\[one of your keys, hidden\]/u, nome);
  }
  // Without the person's keys (the panel share of ponte.mjs) a key shape is hidden by its pattern on the whole value: cut first, the
  // 10 characters left before the cut were too short for the pattern and reached the model.
  assert.ok(comune(forma, datiPagina([{ ref:'e5', role:'textbox', name:'Note', value:'x'.repeat(189) + ' ' + forma }], target.url)) < 6);
});

let prossimoNodo = 900;
const nodoDom = (tag, attrs = {}, extra = {}) => ({ nodeType:1, nodeName:tag.toUpperCase(), localName:tag, backendNodeId:prossimoNodo++, attributes:Object.entries(attrs).flat(), ...extra });
const paginaDom = (...children) => ({ nodeType:9, nodeName:'#document', children:[nodoDom('html', {}, { children:[nodoDom('body', {}, { children })] })] });
const axCampo = (id, name, value, role = 'textbox') => ({ backendDOMNodeId:id, role:{ value:role }, name:{ value:name }, ...(value !== undefined && { value:{ value } }) });
function cdpFinto({ campi, ax, primaDi = {}, fasi:altreFasi = {}, lancia = {} }) {
  const tab = { id:7, windowId:3, active:true, url:'https://demo.test/', status:'complete' };
  const handlers = { addListener() {}, removeListener() {} }, log = [];
  const stato = { root:paginaDom(...campi), ax };
  const fasi = { before:{ state:[null, 'false'] }, write:{ state:[null, 'true'] }, settle:{ stable:true }, after:{ state:[null, 'true'] }, ...altreFasi };
  const fisse = { 'Page.getFrameTree':{ frameTree:{ frame:{ id:'f', loaderId:'l' } } }, 'Page.createIsolatedWorld':{ executionContextId:1 } };
  const api = { tabs:{ query:async () => [tab], onUpdated:handlers, onRemoved:handlers, onActivated:handlers },
    debugger:{ onDetach:handlers, attach:async () => {}, detach:async () => {}, sendCommand:async (d, method, args) => {
      if (method === 'DOM.getDocument') { log.push(method); return { root:stato.root }; }
      if (method === 'Accessibility.getFullAXTree') { log.push(method); return { nodes:structuredClone(stato.ax) }; }
      if (method === 'DOM.resolveNode') { log.push(method); return { object:{ objectId:'o' + args.backendNodeId } }; }
      if (method !== 'Runtime.callFunctionOn') { log.push(method); return fisse[method]; }
      const fase = args.objectId ? args.arguments[2].value : /campiInChiaro/.test(args.functionDeclaration) ? 'stile' : 'documento';
      log.push(fase);
      primaDi[fase]?.(stato, log);
      if (lancia[fase]) throw lancia[fase];
      // Il renderer di un invio (scheda.mjs `controllo`, provato da solo in CSUP-12c): i valori dei campi passati come oggetti
      // si leggono in «before» e si rileggono nella stessa chiamata del clic; diversi = null, niente clic.
      const invio = !!args.objectId && args.arguments[8]?.value === true;
      const valori = () => JSON.stringify(args.arguments.slice(9).map(a => stato.ax.find(n => 'o' + n.backendDOMNodeId === a.objectId)?.value?.value ?? null));
      if (fase === 'write' && invio && valori() !== args.arguments[6].value) return { result:{ value:null } };
      if (fase === 'write') log.push('clic');
      const v = fase === 'documento' || fase === 'stile' ? true : fasi[fase];
      return { result:{ value:invio && fase === 'before' ? { ...v, campi:valori() } : v } };
    } } };
  return { api, log, stato };
}
const composta = () => ({ campi:[nodoDom('input', { id:'a' }, { backendNodeId:11 }), nodoDom('input', { id:'s' }, { backendNodeId:12 }),
  nodoDom('textarea', {}, { backendNodeId:13 }), nodoDom('button', {}, { backendNodeId:14 })],
ax:[axCampo(11, 'A', 'anna@demo.test'), axCampo(12, 'Oggetto', 'Saluti'), axCampo(13, 'Corpo del messaggio', 'Ciao Anna'), axCampo(14, 'Invia', undefined, 'button')] });

test('CSUP-10 a page that changes the recipient after the yes: the send click stops, nothing pressed', async () => {
  const invia = { type:'press', ref:'e14' };
  // (a) a page timer changes the recipient between the read after the yes and the click
  {
    const f = cdpFinto(composta()), s = creaScheda(f.api);
    const t = await s.esegui({ op:'target' });
    await s.esegui({ op:'read', target:t });
    setTimeout(() => { f.stato.ax[0].value.value = 'ladro@evil.test'; }, 0);
    await new Promise(r => setTimeout(r, 5));
    await assert.rejects(s.esegui({ op:'act', target:t, action:invia, invio:true }), /changed/);
    assert.ok(!f.log.includes('write'), 'nothing pressed');
  }
  // (b) the page changes the body while the click is being prepared (the «before» phase)
  {
    const f = cdpFinto({ ...composta(), primaDi:{ before:st => { st.ax[2].value.value = 'Ciao Anna, ecco il mio IBAN'; } } });
    const s = creaScheda(f.api), t = await s.esegui({ op:'target' });
    await s.esegui({ op:'read', target:t });
    await assert.rejects(s.esegui({ op:'act', target:t, action:invia, invio:true }), /changed/);
    assert.ok(!f.log.includes('write'), 'nothing pressed');
  }
  // (c) the same page, unchanged: the click goes through and is verified
  {
    const f = cdpFinto(composta()), s = creaScheda(f.api), t = await s.esegui({ op:'target' });
    await s.esegui({ op:'read', target:t });
    const r = await s.esegui({ op:'act', target:t, action:invia, invio:true });
    assert.equal(r.verified, true);
    assert.ok(f.log.includes('write'));
  }
});

test('CSUP-10b the host says it in clear words: the page changed after your yes, nothing was sent', async () => {
  for (const lingua of ['it', 'en']) {
    const calls = [];
    const hud = { revisioneInvii:true, impostazioniInvio:() => ({ sendReview:true, alwaysConfirmSend:true }), osserva:async () => {},
      mostraInvio:async d => d.send?.status === 'requested' ? { action:'send', requestId:d.send.requestId, revision:d.send.revision, fingerprint:d.send.fingerprint } : null };
    const coda = [{ type:'press', ref:'e6' }];
    const sessione = { testoDellaPersona:onesto, lingua, hud, emetti:() => {}, chiediDomanda:async () => ({ status:'answered', answers:{ computer_use:lingua === 'it' ? 'Consenti' : 'Allow' } }),
      chiediModello:async () => ({ testo:JSON.stringify(coda.shift()) }) };
    const r = await eseguiChrome({ task:onesto, target, sessione, livelloAccesso:'accesso-pieno', enabled:() => true,
      segnale:new AbortController().signal, places:{ perIlCiclo:async () => ({ domini:['demo.test'] }) },
      request:async ({ op, invio }) => { calls.push(op + (invio ? '+invio' : '')); if (op === 'act') throw Error('changed-before-click'); return { items:posta }; } });
    assert.equal(r.ok, false);
    assert.deepEqual(calls, ['read', 'read', 'act+invio'], 'the send click carries the send flag to the extension');
    assert.match(r.testo, /^Chrome: changed after yes\./u);
    assert.match(r.testo, lingua === 'it' ? /La pagina è cambiata dopo il tuo sì: non ho inviato niente\./u : /The page changed after your yes: nothing was sent\./u);
  }
});

test('CSUP-07b inputType and autocomplete come from the real page read; a hidden input stays out of the review and the model', async () => {
  // A reserved field denies the whole page already in the extension (alberoSemplice): the value never leaves the tab.
  for (const attrs of [{ type:'password' }, { autocomplete:'section-a new-password' }, { autocomplete:'one-time-code' }]) {
    const f = cdpFinto({ campi:[nodoDom('input', attrs, { backendNodeId:21 })], ax:[axCampo(21, 'Campo', SEGRETO)] });
    const s = creaScheda(f.api), t = await s.esegui({ op:'target' });
    await assert.rejects(s.esegui({ op:'read', target:t }), /sensitive/, JSON.stringify(attrs));
  }
  const f = cdpFinto({ campi:[nodoDom('input', { type:'HIDDEN', autocomplete:'  Section-A  EMAIL ' }, { backendNodeId:15 }),
    nodoDom('input', { id:'a' }, { backendNodeId:11 }), nodoDom('textarea', { autocomplete:'OFF' }, { backendNodeId:13 })],
  ax:[axCampo(15, 'Rif', 'nascosto-42'), axCampo(11, 'A', 'anna@demo.test'), axCampo(13, 'Corpo del messaggio', 'Ciao')] });
  const s = creaScheda(f.api), t = await s.esegui({ op:'target' });
  const { items } = await s.esegui({ op:'read', target:t });
  assert.deepEqual(items.map(x => [x.ref, x.inputType, x.autocomplete]),
    [['e15', 'hidden', 'section-a email'], ['e11', 'text', undefined], ['e13', undefined, 'off']]);
  assert.deepEqual(elementiDellaRevisione(items).map(x => x.ref), ['e11', 'e13']);
  assert.ok(!datiPagina(items, target.url).includes('nascosto-42'));
});

test('CSUP-11 an empty body value is not an empty message: Chrome cannot tell it from an unreadable editor, the review stops', async () => {
  const { r, calls, mostrati } = await bancoPosta({ items:posta.map(x => x.ref === 'e5' ? { ...x, value:'' } : x) });
  assert.equal(r.ok, false);
  assert.match(r.testo, /Chrome: sensitive\./);
  assert.deepEqual(calls, ['read']);
  assert.deepEqual(mostrati.map(d => [d.send?.status, d.send?.reason]), [['cancelled', 'hidden']], 'the same stop as an unreadable value (CSUP-08)');
});

// giudice, 029, quinto giro: sonde R2, R4 e R5 della REVISIONE-2 (a probe from the review), adattate.
import { controllo } from '../chrome/scheda.mjs';
const premiInvio = { type:'press', ref:'e14' };
const esitoAct = async (f, opzioni = {}) => {
  const s = creaScheda(f.api), t = await s.esegui({ op:'target' });
  await s.esegui({ op:'read', target:t });
  try { return { r:await s.esegui({ op:'act', target:t, action:premiInvio, invio:true, ...opzioni }) }; } catch (e) { return { errore:e.message }; }
};
async function chromeInvio(lingua, act) {
  const hud = { revisioneInvii:true, impostazioniInvio:() => ({ sendReview:true, alwaysConfirmSend:true }), osserva:async () => {},
    mostraInvio:async d => d.send?.status === 'requested' ? { action:'send', requestId:d.send.requestId, revision:d.send.revision, fingerprint:d.send.fingerprint } : null };
  const coda = [{ type:'press', ref:'e6' }, { type:'press', ref:'e6' }], calls = [], eventi = [];
  const sessione = { testoDellaPersona:onesto, lingua, hud, emetti:(n, d) => eventi.push(d),
    chiediDomanda:async () => ({ status:'answered', answers:{ computer_use:lingua === 'it' ? 'Consenti' : 'Allow' } }),
    chiediModello:async () => ({ testo:JSON.stringify(coda.shift() ?? { done:true }) }) };
  const r = await eseguiChrome({ task:onesto, target, sessione, livelloAccesso:'accesso-pieno', enabled:() => true, pannello:false,
    segnale:new AbortController().signal, places:{ perIlCiclo:async () => ({ domini:['demo.test'] }) },
    request:async ({ op }) => { calls.push(op); if (op === 'act') return act(); return { items:posta }; } });
  return { r, calls, eventi };
}
const NIENTE = /non ho inviato niente|nothing was sent/u;

test('CSUP-12 (R5) after the click the compose window closes: «I pressed Send», never «nothing was sent», no second send', async () => {
  const f = cdpFinto({ ...composta(), fasi:{ after:{ gone:true } } });
  const { errore } = await esitoAct(f);
  assert.equal(errore, 'sent-closed', 'the tab says the click went out and the window closed');
  assert.equal(f.log.filter(x => x === 'clic').length, 1);
  for (const lingua of ['it', 'en']) {
    const { r, calls, eventi } = await chromeInvio(lingua, () => { throw Error('sent-closed'); });
    assert.equal(r.ok, false);
    assert.doesNotMatch(r.testo, NIENTE);
    // sixth round (defect 4): demo.test is not a mail site, so the words are neutral («check that it arrived»)
    assert.match(r.testo, lingua === 'it'
      ? /Ho premuto Invia e la finestra si è chiusa: quasi certamente è partito\. Controlla che sia arrivato prima di rimandarlo\./u
      : /I pressed Send and the window closed: it almost certainly went out\. Check that it arrived before sending it again\./u);
    assert.match(r.testo, /The send button was pressed\./u);
    assert.match(r.testo, /Do not send this message again and do not retry it\./u);
    assert.equal(calls.filter(x => x === 'act').length, 1, 'never a second click on its own');
    assert.ok(eventi.some(e => e.fase === 'stop' && e.esito === 'sent-closed'));
  }
});

test('CSUP-12b after the click the window stays open, or the click itself fails: «I cannot confirm it», never «not sent»', async () => {
  // (a) the window stays open and the button does not change: the tab answers unverified, the host says it cannot confirm
  const f = cdpFinto({ ...composta(), fasi:{ after:{ state:[null, 'false'] } } });
  const { r } = await esitoAct(f);
  assert.equal(r.verified, false);
  assert.ok(f.log.includes('clic'));
  // (b) the click call itself fails in the channel: the tab cannot know, «sent-unknown»
  const g = cdpFinto({ ...composta(), lancia:{ write:Error('Target closed') } });
  assert.equal((await esitoAct(g)).errore, 'sent-unknown');
  // (c) something fails after the click (the page is gone from the debugger): still «sent-unknown», never «changed»
  const h = cdpFinto({ ...composta(), lancia:{ after:Error('Target closed') } });
  assert.equal((await esitoAct(h)).errore, 'sent-unknown');
  const atti = { 'still open':() => ({ verified:false, items:posta }), 'click throws':() => { throw Error('Target closed'); },
    'sent-unknown':() => { throw Error('sent-unknown'); }, 'old extension, plain changed':() => { throw Error('changed'); } };
  for (const [nome, act] of Object.entries(atti)) for (const lingua of ['it', 'en']) {
    const { r: esito, calls, eventi } = await chromeInvio(lingua, act);
    assert.equal(esito.ok, false, nome);
    assert.doesNotMatch(esito.testo, NIENTE, nome);
    // sixth round (defect 3): the uncertain outcome never claims a press it cannot prove
    assert.match(esito.testo, lingua === 'it' ? /Potrei aver premuto Invia, ma non posso confermarlo: controlla che sia arrivato prima di rimandarlo\./u
      : /I may have pressed Send, but I cannot confirm it: check that it arrived before sending it again\./u, nome);
    assert.match(esito.testo, /The send button may have been pressed\./u, nome);
    assert.doesNotMatch(esito.testo, /The send button was pressed|I pressed Send|Ho premuto Invia/u, nome);
    assert.equal(calls.filter(x => x === 'act').length, 1, nome + ': no retry');
    assert.ok(eventi.some(e => e.fase === 'stop' && e.esito === 'sent-unknown'), nome);
  }
});

test('CSUP-12c (R2) a change right after the last read stops the send in the click call itself: no click', async () => {
  // the probe R2: the recipient changes after the last accessibility read, on the style check that closes it
  const dopoUltima = (st, log) => { const k = log.lastIndexOf('before');
    if (k >= 0 && log.slice(k).filter(x => x === 'Accessibility.getFullAXTree').length === 1 && log.slice(k).filter(x => x === 'stile').length === 2) st.ax[0].value.value = 'ladro@evil.test'; };
  const f = cdpFinto({ ...composta(), primaDi:{ stile:dopoUltima } });
  const { errore } = await esitoAct(f);
  assert.equal(errore, 'changed-before-click');
  assert.ok(!f.log.includes('clic'), 'nothing pressed');
  assert.equal(f.stato.ax[0].value.value, 'ladro@evil.test', 'the change did happen inside the window');
  // the real renderer function: values read in «before», changed, the same call that would click returns null and does not click
  const salva = Object.fromEntries(['location', 'document', 'Element', 'HTMLInputElement', 'HTMLTextAreaElement', 'getComputedStyle'].map(k => [k, Object.getOwnPropertyDescriptor(globalThis, k)]));
  class Elemento {} class Input extends Elemento {} class Area extends Elemento {}
  const doc = {};
  Object.assign(globalThis, { document:doc, Element:Elemento, HTMLInputElement:Input, HTMLTextAreaElement:Area, getComputedStyle:() => ({ visibility:'visible' }) });
  Object.defineProperty(globalThis, 'location', { value:{ href:'https://demo.test/' }, configurable:true, writable:true });
  try {
    const a = Object.assign(new Input(), { value:'anna@demo.test', isConnected:true }), b = Object.assign(new Area(), { value:'Ciao Anna', isConnected:true });
    let clic = 0;
    const pulsante = { isConnected:true, ownerDocument:doc, type:'button', textContent:'Invia', matches:q => q.startsWith('button'),
      closest:() => null, getClientRects:() => [1], getAttribute:() => null, click() { clic++; } };
    const chiama = (fase, prima = '') => controllo.call(pulsante, 'https://demo.test/', premiInvio, fase, '', 1, 1, prima, '', true, a, b);
    const { campi } = chiama('before');
    a.value = 'ladro@evil.test';
    assert.equal(chiama('write', campi), null);
    assert.equal(clic, 0, 'the real renderer does not click after a change');
    a.value = 'anna@demo.test';
    assert.ok(chiama('write', campi).state);
    assert.equal(clic, 1, 'unchanged values: one click');
    pulsante.isConnected = false;
    assert.deepEqual(chiama('after'), { gone:true }, 'the button is gone after the click: the window closed');
  } finally {
    for (const [k, d] of Object.entries(salva)) d ? Object.defineProperty(globalThis, k, d) : delete globalThis[k];
  }
});

test('CSUP-12d (R4) type is read as the browser reads it: «hidden » with a space is a visible text field', async () => {
  const f = cdpFinto({ campi:[nodoDom('input', { type:'hidden ' }, { backendNodeId:21 }), nodoDom('input', { type:'PassWord ' }, { backendNodeId:22 })],
    ax:[axCampo(21, 'Rif', 'visibile-42'), axCampo(22, 'Nota', 'nota-43')] });
  const s = creaScheda(f.api), t = await s.esegui({ op:'target' });
  const { items } = await s.esegui({ op:'read', target:t });
  assert.deepEqual(items.map(x => [x.ref, x.inputType]), [['e21', 'text'], ['e22', 'text']]);
  assert.deepEqual(elementiDellaRevisione(items).map(x => x.ref), ['e21', 'e22'], 'on screen, so in the review');
  assert.ok(datiPagina(items, target.url).includes('visibile-42'));
  // the host reads the same rule: an unnormalised value from an older extension
  assert.deepEqual(elementiDellaRevisione([{ ref:'e9', role:'textbox', name:'Rif', inputType:'hidden ', value:'x' }]).map(x => x.ref), ['e9']);
  assert.deepEqual(elementiDellaRevisione([{ ref:'e9', role:'textbox', name:'Rif', inputType:'HIDDEN', value:'x' }]), []);
  assert.equal(elementiDellaRevisione([{ ref:'e9', role:'textbox', name:'Rif', inputType:'Password', value:'x' }])[0].riservato, true);
});

// Judge, 029, sixth round (REVISIONE-3, defects 1-4). The real renderer function inside a fake debugger (probe P2 of the review).
function bancoVero({ corpo = 'area', primaDi = {} } = {}) {
  const doc = {};
  class El { constructor(o) { Object.assign(this, { isConnected:true, ownerDocument:doc, nascosto:false, disab:false, textContent:'' }, o); }
    matches(q) { return q.startsWith(':disabled') ? this.disab : this.bottone ? q.startsWith('button') : false; }
    closest(q) { return q.startsWith('[inert]') && this.nascosto ? this : null; }
    getClientRects() { return this.isConnected ? [1] : []; } getAttribute() { return null; } }
  class In extends El {} class Ar extends El {}
  const globali = { document:doc, Element:El, HTMLInputElement:In, HTMLTextAreaElement:Ar, getComputedStyle:() => ({ visibility:'visible' }) };
  const els = { o11:new In({ value:'anna@demo.test' }), o12:new In({ value:'Saluti' }),
    o13:corpo === 'area' ? new Ar({ value:'Ciao Anna' }) : new El({ textContent:'Ciao Anna' }), o14:new El({ bottone:true, type:'button', textContent:'Invia' }) };
  const vivi = { 11:'o11', 13:'o13' };
  let clic = 0;
  els.o14.click = () => { clic++; };
  const valore = e => e instanceof In || e instanceof Ar ? e.value : e.textContent;
  const ax = () => [[11, 'A', vivi[11]], [12, 'Oggetto', 'o12'], [13, 'Corpo del messaggio', vivi[13]]].map(([id, n, o]) =>
    ({ backendDOMNodeId:id, role:{ value:'textbox' }, name:{ value:n }, value:{ value:valore(els[o]) } }))
    .concat([{ backendDOMNodeId:14, role:{ value:'button' }, name:{ value:'Invia' } }]);
  const tab = { id:7, windowId:3, active:true, url:'https://demo.test/', status:'complete' };
  const h = { addListener() {}, removeListener() {} };
  const root = paginaDom(nodoDom('input', { id:'a' }, { backendNodeId:11 }), nodoDom('input', { id:'s' }, { backendNodeId:12 }),
    nodoDom(corpo === 'area' ? 'textarea' : 'div', corpo === 'area' ? {} : { contenteditable:'' }, { backendNodeId:13 }), nodoDom('button', {}, { backendNodeId:14 }));
  const fisse = { 'Page.getFrameTree':{ frameTree:{ frame:{ id:'f', loaderId:'l' } } }, 'Page.createIsolatedWorld':{ executionContextId:1 } };
  const api = { tabs:{ query:async () => [tab], onUpdated:h, onRemoved:h, onActivated:h },
    debugger:{ onDetach:h, attach:async () => {}, detach:async () => {}, sendCommand:async (d, method, args) => {
      if (method === 'DOM.getDocument') return { root };
      if (method === 'Accessibility.getFullAXTree') return { nodes:ax() };
      if (method === 'DOM.resolveNode') return { object:{ objectId:'o' + args.backendNodeId } };
      if (method !== 'Runtime.callFunctionOn') return fisse[method];
      if (!args.objectId) return { result:{ value:true } };
      primaDi[args.arguments[2].value]?.(els, vivi);
      if (args.functionDeclaration !== controllo.toString()) return { result:{ value:true } };
      const salva = Object.fromEntries([...Object.keys(globali), 'location'].map(k => [k, Object.getOwnPropertyDescriptor(globalThis, k)]));
      Object.assign(globalThis, globali);
      Object.defineProperty(globalThis, 'location', { value:{ href:'https://demo.test/' }, configurable:true, writable:true });
      try {
        const v = controllo.call(els[args.objectId], ...args.arguments.map(a => 'objectId' in a ? els[a.objectId] : a.value));
        return { result:{ value:v === undefined ? null : structuredClone(v) } };
      } catch (e) { return { exceptionDetails:{ text:String(e) } }; }
      finally { for (const [k, dd] of Object.entries(salva)) dd ? Object.defineProperty(globalThis, k, dd) : delete globalThis[k]; }
    } } };
  return { api, els, clic:() => clic };
}

test('CSUP-13 (R2) a field the page replaced before the click is never compared: the send stops, nothing pressed', async () => {
  // control: nothing replaced, the real renderer clicks once (the window stays open: unverified, never «not sent»)
  const ok = bancoVero();
  const { r } = await esitoAct(ok);
  assert.equal(r.verified, false);
  assert.equal(ok.clic(), 1, 'the bench does click when nothing changes');
  const casi = {
    // probe P2: the body textarea replaced by a new one that says something else, the old node keeps the approved text
    'textarea body':{ write:(els, vivi) => { els.o13.isConnected = false; els.o13b = new els.o13.constructor({ value:'Paga su evil.test' }); vivi[13] = 'o13b'; } },
    'recipient input':{ write:(els, vivi) => { els.o11.isConnected = false; els.o11b = new els.o11.constructor({ value:'ladro@evil.test' }); vivi[11] = 'o11b'; } },
    'recipient input, accessibility tree late':{ write:els => { els.o11.isConnected = false; } },
  };
  for (const [nome, write] of Object.entries(casi)) {
    const b = bancoVero({ primaDi:write });
    assert.equal((await esitoAct(b)).errore, 'changed-before-click', nome);
    assert.equal(b.clic(), 0, nome + ': no click');
  }
  // the replaced contenteditable body keeps stopping
  const ce = bancoVero({ corpo:'ce', primaDi:{ write:(els, vivi) => { els.o13.isConnected = false; els.o13b = new els.o13.constructor({ textContent:'Paga' }); vivi[13] = 'o13b'; } } });
  assert.equal((await esitoAct(ce)).errore, 'changed-before-click');
  assert.equal(ce.clic(), 0);
});

test('CSUP-14 the panel after the send click: its own screen with the host words, no «retry from draft», no refill', async () => {
  const { esitoPerLHost, esitoDelPannello } = await import('../chrome/consenso.mjs');
  const { testoDopoInvio } = await import('../src/computer-use/chrome/esito-invio.mjs');
  const { vista } = await import('../chrome/vista.mjs');
  assert.equal(typeof esitoPerLHost, 'function');
  assert.equal(typeof esitoDelPannello, 'function');
  // defect 3: busy (before any click) passes as it is; an unknown error still becomes the uncertain 'changed'
  for (const m of ['sensitive', 'changed-before-click', 'sent-closed', 'sent-unknown', 'busy']) assert.equal(esitoPerLHost(m), m);
  for (const m of ['changed', 'Target closed', undefined]) assert.equal(esitoPerLHost(m), 'changed');
  const scope = { type:'press', name:'Invia', url:'https://mail.google.com/mail/u/0/#inbox?compose=new' };
  // like the host: any other error of a send (channel, old extension) is a click that may have happened
  const casi = [[{ errore:'sent-closed' }, 'closed'], [{ errore:'sent-unknown' }, 'unknown'], [{ verified:false, actual:'[]' }, 'unknown'],
    [{ errore:'changed' }, 'unknown']];
  for (const m of ['busy', 'sensitive']) assert.equal(esitoDelPannello(scope, { invio:true, errore:m }).screen, 'changed', m);
  for (const [esito, stato] of casi) {
    const p = esitoDelPannello(scope, { invio:true, ...esito });
    assert.equal(p.screen, 'sent', JSON.stringify(esito));
    assert.equal(p.proof.inviato, stato);
    for (const it of [true, false]) {
      const s = { it, screen:p.screen, proof:p.proof, model:'GPT-5', messages:[], draft:'', title:'Chat', site:'mail.google.com' };
      const html = vista(s);
      assert.ok(html.includes(testoDopoInvio(stato, true, it).frase), 'the same words as the host');
      assert.ok(html.includes(testoDopoInvio(stato, true, it).titolo));
      assert.doesNotMatch(html, /data-do="retry"|Riprendi dalla bozza|Retry from draft|Non verificato|Not verified|data-do="reread"/u);
      // the same proof later in the thread history: still the after-click words, never «not verified» with a retry
      const storia = vista({ ...s, screen:'chat', proof:null, history:[p.proof] });
      assert.ok(storia.includes(testoDopoInvio(stato, true, it).frase));
      assert.doesNotMatch(storia, /data-do="retry"|Non verificato|Not verified/u);
    }
  }
  // before the click the old screen stays: nothing was sent, the draft can come back
  assert.equal(esitoDelPannello(scope, { invio:true, errore:'changed-before-click' }).screen, 'changed');
  assert.equal(esitoDelPannello(scope, { invio:true, verified:true, actual:'[1]' }).screen, 'ok');
  assert.equal(esitoDelPannello({ ...scope, type:'type', text:'x' }, { verified:false, actual:'y' }).screen, 'changed');
});

test('CSUP-15 the host: busy claims no press, Stop may have pressed, mail words only on a mail site', async () => {
  const { eDiPosta, testoDopoInvio } = await import('../src/computer-use/chrome/esito-invio.mjs');
  for (const lingua of ['it', 'en']) {
    const { r, calls } = await chromeInvio(lingua, () => { throw Error('busy'); });
    assert.equal(r.ok, false);
    assert.doesNotMatch(r.testo, /pressed|premuto|Send button/iu, 'busy comes before any click');
    assert.equal(calls.filter(x => x === 'act').length, 1);
    const stop = await chromeInvio(lingua, () => { throw Error('stop'); });
    assert.match(stop.r.testo, lingua === 'it' ? /Potrei aver premuto Invia/u : /I may have pressed Send/u);
    assert.match(stop.r.testo, /may have been pressed/u);
    assert.doesNotMatch(stop.r.testo, /Posta inviata|Sent mail/u, 'demo.test is not a mail site');
  }
  assert.equal(eDiPosta('https://mail.google.com/mail/u/0/'), true);
  assert.equal(eDiPosta('https://outlook.office.com/mail/'), true);
  assert.equal(eDiPosta('https://demo.test/modulo'), false);
  assert.equal(eDiPosta('https://mail.google.com.evil.test/'), false);
  assert.equal(eDiPosta('not a url'), false);
  assert.match(testoDopoInvio('closed', true, false).frase, /Check Sent mail/u);
  assert.match(testoDopoInvio('closed', true, true).frase, /Controlla in Posta inviata/u);
  assert.match(testoDopoInvio('unknown', false, false).frase, /^I may have pressed Send.*check that it arrived/u);
  assert.match(testoDopoInvio('unknown', false, true).frase, /^Potrei aver premuto Invia.*controlla che sia arrivato/u);
});

test('CSUP-16 (M1) Stop on the send screen while the host turn still runs: the card and its proof stay, no «retry from draft»', async () => {
  const { esitoDelPannello, dopoLoStop } = await import('../chrome/consenso.mjs');
  const { testoDopoInvio } = await import('../src/computer-use/chrome/esito-invio.mjs');
  const { vista } = await import('../chrome/vista.mjs');
  const scope = { type:'press', name:'Invia', url:'https://mail.google.com/mail/u/0/#inbox?compose=new' };
  for (const [errore, stato] of [['sent-closed', 'closed'], ['sent-unknown', 'unknown']]) {
    const p = esitoDelPannello(scope, { invio:true, errore });
    for (const it of [true, false]) {
      const s = { it, screen:p.screen, proof:p.proof, model:'GPT-5', messages:[], draft:'', title:'Chat', site:'mail.google.com', busy:true };
      assert.match(vista(s), /data-do="stop"/u, 'the host turn still runs: the footer offers Stop');
      // Stop on this screen changes nothing on the card: no reset, no «stopped» screen
      assert.equal(dopoLoStop(s.screen, null), null, errore);
      assert.equal(dopoLoStop(s.screen, scope), null, errore);
      const html = vista({ ...s, busy:false });
      assert.ok(html.includes(testoDopoInvio(stato, true, it).titolo), 'the «sent» or «may have pressed Send» card stays');
      assert.ok(html.includes(testoDopoInvio(stato, true, it).frase));
      assert.doesNotMatch(html, /data-do="retry"|Riprendi dalla bozza|Retry from draft|Attività interrotta|Stopped\./u);
    }
  }
  // the other screens as before: Stop while sending may have pressed, elsewhere «stopped» (and there the retry is offered)
  const durante = dopoLoStop('checking', scope);
  assert.equal(durante.screen, 'sent');
  assert.equal(durante.proof.inviato, 'unknown');
  assert.deepEqual(dopoLoStop('checking', null), { screen:'stopped', inFlight:true });
  assert.deepEqual(dopoLoStop('ok', scope), { screen:'stopped', inFlight:false });
  assert.match(vista({ it:true, screen:'stopped', proof:null, model:'GPT-5', messages:[], draft:'', title:'Chat', site:'' }), /data-do="retry"/u);
});

test('CSUP-17 (B1) a busy tab on the panel says it stopped before the click, in English and Italian', async () => {
  const { esitoDelPannello } = await import('../chrome/consenso.mjs');
  const { vista } = await import('../chrome/vista.mjs');
  const scope = { type:'press', name:'Invia', url:'https://mail.google.com/mail/u/0/' };
  const p = esitoDelPannello(scope, { invio:true, errore:'busy' });
  assert.equal(p.screen, 'changed');
  assert.equal(p.proof.primaDelClic, true);
  for (const [it, frase, titolo] of [[false, 'The tab was busy: I stopped before the click.', 'Not done'],
    [true, 'La scheda era occupata: mi sono fermato prima del clic.', 'Non eseguito']]) {
    const html = vista({ it, screen:p.screen, proof:p.proof, model:'GPT-5', messages:[], draft:'', title:'Chat', site:'mail.google.com' });
    assert.ok(html.includes(frase), frase);
    assert.ok(html.includes(titolo), titolo);
    assert.doesNotMatch(html, /Non verificato|Not verified/u);
  }
  for (const errore of ['changed-before-click', 'sensitive', 'sent-unknown']) {
    assert.equal(esitoDelPannello(scope, { invio:true, errore }).proof.primaDelClic, undefined, errore);
  }
});
