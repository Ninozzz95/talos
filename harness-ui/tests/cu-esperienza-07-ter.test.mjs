/**
 * P07-ter: the send review wired into the computer-use loop through a port (porte.revisioneInvio), like P06's porte.pagamento.
 * A send leaves only after the person's yes on the card of the whole message, and only if the fingerprint read again at the click
 * is the approved one. Hidden parts, unreadable content, errors and changed screens never send. Scene 06 in Normal mode (also with a
 * changed recipient: the warning and «Faccio io» stay), scene 19 only with Full access. Fake ports only: no mail, no clicks, no network.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { Script, createContext } from 'node:vm';
import { eseguiCompito } from '../src/computer-use/ciclo.mjs';
import { POLITICHE } from '../src/computer-use/protezioni.mjs';
import { creaRegistroConsegna } from '../src/computer-use/consegna-pendente.mjs';
import { creaRevisioneInvio, decisioneInvio } from '../src/computer-use/conferma-invio.mjs';
import { creaConfermaInvio } from '../frontend/src/components/computer-use/conferma-invio.js';
import { impostaLingua } from '../frontend/src/components/lingua.js';
import { documento } from '../frontend/tests/unit/aiuto-dom-blocchi.mjs';
import { leggiFonti } from '../frontend/tests/cu/riferimenti.mjs';

const { pcNormale: NORMALE, pcAccessoPieno: PIENO } = POLITICHE;
const el = (ref, ruolo, nome, extra = {}) => ({ ref, ruolo, nome, ...extra });
const bozza = () => ({ frenoArmato: true, app: 'outlook', titolo: 'Posta', elementi: [
  el('h', 'intestazione', 'Nuovo messaggio'), el('a', 'campo', 'A', { valore: 'marta@onda.example' }), el('m', 'campo', 'Messaggio', { valore: 'ciao' }), el('inv', 'pulsante', 'Invia')] });
const msg = (mod = {}) => ({ complete: true, bccReadable: true, from: 'acquisti@studio.example', app: 'Chrome', origin: 'https://posta.example',
  recipients: [{ role: 'to', name: 'Marta Riva', address: 'marta@onda.example' }, { role: 'cc', name: 'Luca Conti', address: 'luca@onda.example' },
    { role: 'bcc', name: 'Ada Villa', address: 'ada@studio.example' }],
  subject: 'Preventivo audio', body: 'Buongiorno, in allegato trovate la proposta per lo studio. Attendo un vostro riscontro.',
  attachments: [{ name: 'Preventivo.pdf', size: 148000, sha256: 'a'.repeat(64) }], ...mod });
const giulia = (m) => ({ ...m, recipients: m.recipients.map((r) => (r.role === 'cc' ? { role: 'cc', name: 'Giulia Neri', address: 'giulia@onda.example' } : r)) });

function banco({ pieno = false, leggi = () => msg(), azioni = ['send'], chiedi = null } = {}) {
  const revisione = creaRevisioneInvio({ impostazioni: () => ({ sendReview: true }), registro: creaRegistroConsegna(join(mkdtempSync(join(tmpdir(), 'cu-p07ter-')), 'pending')) });
  const rev = { pieno, revisione, carte: [], rifiuti: [], mani: 0, letture: 0,
    decidi: (d, { sospetto }) => decisioneInvio(d, { attiva: true, sempre: true, livello: pieno ? 'accesso-pieno' : 'normale', sospetto }),
    leggi: async (s) => { rev.letture += 1; return leggi(rev.letture, s); },
    chiedi: chiedi ?? (async ({ card, scena, approvalToken }) => {
      rev.carte.push({ card, scena });
      const action = azioni[rev.carte.length - 1];
      return action ? { requestId: card.requestId, revision: card.revision, fingerprint: card.fingerprint, action, approvalToken } : null;
    }),
    rifiuto: (r) => rev.rifiuti.push(r), lasciaLaMano: () => { rev.mani += 1; } };
  return rev;
}
async function gira(rev, { politica = NORMALE, passi = 1, limiti } = {}) {
  const p = { eseguite: [], domande: [], eventi: [], fine: null };
  let k = 0;
  const porte = {
    guarda: async () => bozza(),
    chiedi: async () => (++k <= passi ? { azioni: [{ tipo: 'premi', ref: 'inv' }] } : { fine: { riuscito: true } }),
    agisci: async (azione, bersaglio, segnale, partita) => { partita?.(); p.eseguite.push(azione.tipo); return { esito: 'non-verificabile', modo: 'sottofondo', dispatched: true }; },
    bersaglio: (azione, s) => s.elementi.find((e) => e.ref === azione.ref) ?? null,
    chiediPersona: async (q) => { p.domande.push(q); return 'si'; },
    attendi: async () => {}, emetti: (...e) => { p.eventi.push(e); }, adesso: (() => { let t = 0; return () => (t += 10); })(),
    ...(rev ? { revisioneInvio: rev } : {}),
  };
  p.fine = await eseguiCompito({ testoDellaPersona: 'manda la mail a marta@onda.example', politica, porte, ...(limiti ? { limiti } : {}) });
  return p;
}

test('P07T-01 · no yes, no send: «Annulla tutto» and a missing answer leave the message unsent', async () => {
  for (const azioni of [['deny'], ['cancelAll'], []]) {
    const rev = banco({ azioni });
    const p = await gira(rev);
    assert.equal(p.eseguite.length, 0, JSON.stringify(azioni));
    assert.equal(rev.carte.length, 1);
    assert.equal(rev.revisione.stato().status, 'cancelled');
    assert.equal(p.domande.filter((q) => q.motivo === 'conferma').length, 0, 'the old card is not shown on top of the review');
  }
});

test('P07T-02 · yes on the card: one send, scene 06 in Normal mode, the review moves to dispatched', async () => {
  const rev = banco();
  const p = await gira(rev);
  assert.deepEqual([p.eseguite.length, rev.carte.length, rev.carte[0].scena, rev.carte[0].card.fullAccess], [1, 1, '06', false]);
  assert.equal(rev.revisione.stato().status, 'dispatched');
  assert.ok(rev.letture >= 2, 'the message is read again at the click');
});

test('P07T-03 · fingerprint changed between card and click: a new card with the change, never a send', async () => {
  const rev = banco({ leggi: (n) => (n === 1 ? msg() : giulia(msg())), azioni: ['send', 'deny'] });
  const p = await gira(rev);
  assert.equal(p.eseguite.length, 0);
  assert.equal(rev.carte.length, 2);
  assert.notEqual(rev.carte[1].card.fingerprint, rev.carte[0].card.fingerprint);
  assert.deepEqual(rev.carte[1].card.recipients.map((r) => r.changed), [false, true, false]);
  assert.equal(rev.carte[1].scena, '06', 'Normal mode with a changed recipient keeps scene 06');
  // A yes on the new card does not send the old click: the action is redone and checked again.
  const rev2 = banco({ leggi: (n) => (n === 1 ? msg() : giulia(msg())), azioni: ['send', 'send'] });
  const p2 = await gira(rev2, { passi: 2 });
  assert.equal(rev2.carte.length, 2);
  assert.equal(p2.eseguite.length, 1, 'only the click after the second yes, with the new fingerprint');
  assert.equal(rev2.revisione.stato().status, 'dispatched');
});

test('P07T-04 · hidden parts or unreadable content: refusal card send.hidden, no card, no send', async () => {
  for (const leggi of [() => msg({ html: '<p>Buongiorno</p><script>x()</script>' }), () => msg({ bccReadable: false }), () => null, () => { throw new Error('reader'); }]) {
    const rev = banco({ leggi });
    const p = await gira(rev);
    assert.deepEqual([p.eseguite.length, rev.carte.length, rev.rifiuti.join()], [0, 0, 'hidden']);
    assert.equal(p.fine.motivo ?? p.fine.reason ?? 'invio-nascosto', 'invio-nascosto');
  }
});

test('P07T-05 · review errors fail closed: card error, decision error, unreadable message at the click', async () => {
  const casi = [
    banco({ chiedi: async () => { throw new Error('card'); } }),
    Object.assign(banco(), { decidi: () => { throw new Error('decision'); } }),
    banco({ leggi: (n) => (n === 1 ? msg() : null) }),
    banco({ leggi: (n) => { if (n > 1) throw new Error('reader'); return msg(); } }),
  ];
  for (const rev of casi) {
    const p = await gira(rev);
    assert.equal(p.eseguite.length, 0);
    assert.notEqual(rev.revisione.stato().status, 'dispatched');
  }
});

test('P07T-06 · Full access: scene 19, also with a changed recipient', async () => {
  const rev = banco({ pieno: true });
  const p = await gira(rev, { politica: PIENO });
  assert.deepEqual([p.eseguite.length, rev.carte[0].scena, rev.carte[0].card.fullAccess], [1, '19', true]);
  const rev2 = banco({ pieno: true, leggi: (n) => (n === 1 ? msg() : giulia(msg())), azioni: ['send', 'deny'] });
  await gira(rev2, { politica: PIENO });
  assert.deepEqual([rev2.carte[1].scena, rev2.carte[1].card.fullAccess], ['19', true]);
});

test('P07T-07 · «Faccio io»: TALOS stops and leaves the hand to the person, nothing is sent', async () => {
  const rev = banco({ azioni: ['take'] });
  const p = await gira(rev);
  assert.deepEqual([p.eseguite.length, rev.mani, rev.revisione.stato().status, rev.letture], [0, 1, 'cancelled', 1], 'no click-time read: no send attempt');
});

test('P07T-08 · off by default: without the port the loop never calls the review and no src file imports it', async () => {
  const p = await gira(null);
  assert.equal(p.domande.filter((q) => q.motivo === 'conferma').length, 1, 'the existing card, unchanged');
  const cartella = new URL('../src/', import.meta.url);
  const tutti = (d) => readdirSync(d, { withFileTypes: true }).flatMap((x) => (x.isDirectory() ? tutti(new URL(x.name + '/', d)) : x.name.endsWith('.mjs') ? [new URL(x.name, d)] : []));
  // Only real imports count (static import, re-export, dynamic import()): a comment that names the module (ciclo.mjs since
  // P20) is not an importer.
  const importa = /(?:^\s*(?:import|export)\b[^;]*|\bimport\s*\(\s*)['"][^'"]*\/conferma-invio\.mjs['"]/mu;
  const chi = tutti(cartella).filter((f) => importa.test(readFileSync(f, 'utf8')) && !f.pathname.endsWith('/conferma-invio.mjs'));
  // P08-b: the production port is mounted by attrezzo.mjs (PC path, still off by default, see cu-esperienza-08-b P08B-01).
  // Judge decision 17/12 16:40: the Chrome path (chrome/compito.mjs) sends through the SAME review, so it is the only other
  // allowed importer. No other file.
  assert.deepEqual(chi.map((f) => f.pathname.split('/').at(-1)).sort(), ['attrezzo.mjs', 'compito.mjs'], 'only the PC and Chrome send paths import it');
});

// ---- P07-ter bis: every port failure is a stop; off means the old loop byte for byte; when «libero» is allowed ----
const boom = (dove) => () => { throw new Error(dove); };
const conRevisione = (rev, mod) => { rev.revisione = { ...rev.revisione, ...mod }; return rev; };
const sospeso = () => new Promise(() => {});

test('P07T-12 · the port fails in each of its methods in turn: the send action never reaches the executor and the run stops', async () => {
  const casi = {
    'decidi lancia': () => Object.assign(banco(), { decidi: boom('decidi') }),
    'lettura della carta lancia': () => banco({ leggi: boom('leggi') }),
    'stato lancia': () => conRevisione(banco(), { stato: boom('stato') }),
    'richiesta della carta lancia': () => conRevisione(banco(), { richiedi: boom('richiedi') }),
    'richiesta della carta non oggetto': () => conRevisione(banco(), { richiedi: () => 'ok' }),
    'carta alla persona lancia': () => banco({ chiedi: boom('chiedi') }),
    'rispondi lancia': () => conRevisione(banco(), { rispondi: boom('rispondi') }),
    'risposta non oggetto': () => banco({ chiedi: async () => 'send' }),
    'scelta sconosciuta': () => banco({ chiedi: async ({ card, approvalToken }) => ({ requestId: card.requestId, revision: card.revision, fingerprint: card.fingerprint, action: 'boh', approvalToken }) }),
    'impronta mancante': () => banco({ chiedi: async ({ card, approvalToken }) => ({ requestId: card.requestId, revision: card.revision, action: 'send', approvalToken }) }),
    'lettura al clic lancia': () => banco({ leggi: (n) => { if (n > 1) throw new Error('clic'); return msg(); } }),
    'impronta al clic lancia': () => conRevisione(banco(), { primaDellInvio: boom('primaDellInvio') }),
    'tempo scaduto al clic (conTetto)': () => banco({ leggi: (n) => (n > 1 ? sospeso() : msg()) }),
  };
  for (const [nome, fai] of Object.entries(casi)) {
    const rev = fai();
    const p = await gira(rev, { limiti: { msPerPasso: 40, msAnnullamento: 5 } });
    assert.equal(p.eseguite.length, 0, `${nome}: no action sent to the executor`);
    assert.equal(p.fine.esito, 'fermato', `${nome}: ${JSON.stringify(p.fine)}`);
    assert.equal(p.domande.filter((q) => q.motivo === 'conferma').length, 0, `${nome}: no fallback to the old card`);
    let stato = null; try { stato = rev.revisione.stato().status; } catch { stato = 'lancia'; }
    assert.notEqual(stato, 'dispatched', nome);
  }
});

// The same scene run on a git archive copy of 47b37dbaa (before P07-ter): events, questions, actions and end, byte for byte.
const ATTESO_SPENTO = '{"eseguite":["premi"],"domande":[{"motivo":"conferma","protezione":"invio","prova":"invia","azione":"premi","destinatario":{"campi":[{"tipo":"a","valore":"marta@onda.example","quanti":1}],"conversazione":null,"accorciato":false}}],"eventi":[["talos.computer-use-protezione",{"passo":1,"tipo":"premi","protezione":"invio","motivo":"pulsante","prova":"invia","decisione":"chiedi"}],["talos.computer-use-pausa",{"motivo":"persona","fase":"inizio"}],["talos.computer-use-pausa",{"motivo":"persona","fase":"fine"}],["talos.computer-use-passo",{"n":1,"fase":"annuncio","dispatch":"intended","tipo":"premi","bersaglio":{"ruolo":"pulsante","nome":"Invia"}}],["talos.computer-use-passo",{"n":1,"fase":"esito","tipo":"premi","esito":"non-verificabile","motivo":null,"modo":"sottofondo","processo":null,"dispatch":"dispatched"}],["talos.computer-use-esito",{"outcome":"unverified","esito":"non-riuscito","motivo":"non-verificato","passi":2,"millisecondi":180,"protezioni":1,"verificato":null,"conferme":[{"passo":1,"protezione":"invio","azioni":["premi"]}],"decisioni":[{"passo":1,"protezione":"invio","azione":"premi","fonte":"si-carta"}],"spese":[],"dispositivo":null,"assenza":null,"attesaMs":null,"modo":"sottofondo","causa":null,"nonRiprovare":false,"app":null,"richieste":2,"catture":3,"azioni":1,"azioniFallite":0,"azioniRitentate":0,"msModello":20,"msAiutante":40,"msAttesa":10,"tokenIngresso":null,"tokenInCache":null,"tokenUscita":null,"tokenImmagine":null,"tokenAlbero":null}]],"fine":{"esito":"non-riuscito","motivo":"non-verificato","passi":2,"millisecondi":180,"protezioni":[{"passo":1,"tipo":"premi","protezione":"invio","motivo":"pulsante","prova":"invia","decisione":"chiedi"}],"storia":["passo 1: premi «Invia» → non-verificabile"],"verificato":null,"causa":null,"conferme":[{"passo":1,"protezione":"invio","azioni":["premi"]}],"decisioni":[{"passo":1,"protezione":"invio","azione":"premi","fonte":"si-carta"}],"spese":[],"dispositivo":null,"assenza":null,"attesaMs":null,"outcome":"unverified"}}';
const traccia = (p) => JSON.stringify({ eseguite: p.eseguite, domande: p.domande, eventi: p.eventi, fine: p.fine });

test('P07T-13 · off: without the port the fake records 0 calls and the run is identical to 47b37dbaa', async () => {
  const chiamate = [];
  const spia = new Proxy({}, { get: (_, k) => { chiamate.push(String(k)); return () => { chiamate.push(`${String(k)}()`); }; } });
  void spia; // built and never handed to the loop: off means no port at all
  const p = await gira(null);
  assert.deepEqual(chiamate, []);
  assert.equal(traccia(p), ATTESO_SPENTO);
});

test('P07T-14 · «libero» (ciclo.mjs:797) only when the review is switched off or «always» is off in Full access, and only for a «procedi»', async () => {
  const tavola = [];
  for (const attiva of [true, false]) for (const sempre of [true, false]) for (const livello of ['normale', 'accesso-pieno'])
    for (const decisione of ['procedi', 'chiedi', 'ferma']) for (const sospetto of [false, true]) {
      const d = decisioneInvio(decisione, { attiva, sempre, livello, sospetto });
      if (d !== 'chiedi' && d !== 'ferma') tavola.push([attiva, sempre, livello, decisione, sospetto, d].join(' '));
    }
  assert.deepEqual(tavola, [
    'true false accesso-pieno procedi false procedi',
    'false true normale procedi false procedi', 'false true accesso-pieno procedi false procedi',
    'false false normale procedi false procedi', 'false false accesso-pieno procedi false procedi']);
  // «libero» is decided before the message is read: content the review could not read never turns into «libero».
  const rev = Object.assign(banco({ leggi: () => null }), { decidi: () => 'procedi' });
  const p = await gira(rev, { politica: PIENO });
  assert.deepEqual([rev.letture, rev.carte.length, rev.rifiuti.length, p.eseguite.length], [0, 0, 0, 1], 'no read, no card: the loop goes on as before P07-ter');
  // With the review on and «always» on, the same unreadable content is a refusal, not «libero».
  const acceso = banco({ leggi: () => null });
  const q = await gira(acceso);
  assert.deepEqual([q.eseguite.length, acceso.rifiuti.join(), q.fine.esito], [0, 'hidden', 'fermato']);
});

// ---- frontend: scene by access level (judge's decision) and the refusal view ----
const vuoto = new Proxy(function () {}, { get: (_, k) => (k === Symbol.iterator ? function* () {} : k === Symbol.toPrimitive ? () => '' : vuoto),
  apply: () => vuoto, construct: () => vuoto });
async function bozzetto(k, chiamata) {
  const codice = (await leggiFonti())[k].split('<script>').at(-1).split('</script>')[0];
  const ctx = createContext({ document: vuoto, window: vuoto, localStorage: vuoto, sessionStorage: vuoto, navigator: vuoto,
    matchMedia: () => ({ matches: false, addEventListener() {} }), setTimeout() {}, clearTimeout() {}, requestAnimationFrame() {} });
  return new Script(codice + '\n;' + chiamata).runInContext(ctx, { timeout: 2000 });
}
const parole = (s) => s.replaceAll('&nbsp;', ' ').replace(/\s+/gu, ' ').trim();
const sezione = (html, inizio) => { const i = html.indexOf(inizio); return html.slice(i, html.indexOf('</section>', i) + 10); };
const pulsanti = (n) => [...n.querySelectorAll('button')].filter((b) => b.parentNode.className.startsWith('actions')).map((b) => parole(b.textContent));
function cartaCambiata(pieno) {
  const r = creaRevisioneInvio({ impostazioni: () => ({ sendReview: true }), registro: creaRegistroConsegna(join(mkdtempSync(join(tmpdir(), 'cu-p07ter-')), 'pending')) });
  const a = r.richiedi(msg());
  r.rispondi({ ...a.card, action: 'send', approvalToken: a.approvalToken });
  const c = r.primaDellInvio(giulia(msg())).card;
  return { app: 'chrome', requestId: c.requestId, send: { ...c, fullAccess: pieno } };
}

test('P07T-09 · Normal + changed recipient: scene 06 to the letter (A:651) plus the warning; buttons in mockup order', async () => {
  impostaLingua('it');
  const n = creaConfermaInvio(documento(), cartaCambiata(false));
  assert.deepEqual(pulsanti(n), ['Annulla tutto', 'Faccio io', 'Invia a 3 persone']);
  const avviso = n.querySelector('.progressNote');
  assert.ok(avviso, 'the warning is shown');
  const b19 = sezione(await bozzetto('B', 'scene=19;state={changed:true};confirmMail()'), '<section class="pay stack">');
  assert.ok(parole(b19.replace(/<[^>]*>/gu, ' ')).includes(parole(avviso.textContent)), 'warning text of the approved mockup');
  assert.ok(/https:\/\//u.test(n.textContent), 'scene 06 keeps https://');
  avviso.remove();
  const a06 = sezione(await bozzetto('A', 'state={chat:false};mailCard()'), '<section class="pay stack">');
  // Same words as the scene 06 mockup except the changed Cc (Giulia instead of Luca).
  assert.equal(parole(n.textContent).replaceAll(' ', ''), parole(a06.replace(/<[^>]*>/gu, ''))
    .replace('Luca Conti', 'Giulia Neri').replace('luca@onda.example', 'giulia@onda.example').replaceAll(' ', ''));
  const nomi = [...n.querySelectorAll('b')].filter((b) => b.className === 'amber').map((b) => b.textContent);
  assert.deepEqual(nomi, ['Giulia Neri']);
});

test('P07T-10 · Full access + changed recipient: scene 19 (B:1016), two buttons, no «Faccio io»', () => {
  impostaLingua('it');
  const n = creaConfermaInvio(documento(), cartaCambiata(true));
  assert.deepEqual(pulsanti(n), ['Annulla tutto', 'Invia a 3 persone']);
  assert.ok(!/https:\/\//u.test(n.textContent));
});

test('P07T-11 · refusal view: send.hidden in IT and EN, no button that sends', () => {
  for (const [lingua, testo] of [['it', 'Il messaggio contiene parti che non si vedono: non lo invio.'], ['en', 'The message contains parts you can’t see: I won’t send it.']]) {
    impostaLingua(lingua);
    const n = creaConfermaInvio(documento(), { app: 'chrome', requestId: 'x', send: { status: 'cancelled', reason: 'hidden' } });
    // P10: sotto il titolo c'è il motivo; senza un motivo noto, «non riesco a leggere il messaggio»
    assert.equal(parole(n.querySelector('h3').textContent), testo);
    assert.equal(n.querySelector('.why').textContent, lingua === 'it' ? 'Non riesco a leggere il messaggio.' : 'I can’t read the message.');
    assert.equal(n.getAttribute('role'), 'alert');
    assert.equal(n.querySelectorAll('button').length, 0);
  }
});
