/* Row 143: the run belongs to the message the server accepted. «Retry» and «Edit and resend» cut the branch at the run marked on the bubble,
   so a run marked on another bubble starts them from the wrong message. The functions of `app.js` run here as they are written, on the fake
   DOM; the order of answers and events is the one of the server (`session-registry.mjs`: `resume` answers, then `RunStarted`; a second `resume`
   while the run goes is refused with `running-wait-resume`; `RunRedirectApplied` is followed by its own `RunStarted`; the kernel emits
   `QueuedMessageDelivered` only inside a run). */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { documento } from './aiuto-dom-blocchi.mjs'
import { impostaLingua, linguaCorrenteDiT, t as tr } from '../../src/components/lingua.js'
import { creaMessaggioUtente } from '../../src/components/conversazione.js'
import { campiDellaChat } from '../../src/components/chat-pronte.js'

const app = readFileSync(new URL('../../src/legacy/app.js', import.meta.url), 'utf8')
const poi = async () => { for (let i = 0; i < 4; i++) await new Promise((r) => setImmediate(r)) }
const funzione = (nome) => { const da = app.indexOf(`function ${nome}(`); assert.ok(da > 0, nome); return app.slice(da, app.indexOf('\n  }\n', da) + 4) }
const ramo = (nome) => { const testa = `\n      case '${nome}': {`, da = app.indexOf(testa); assert.ok(da > 0, nome); return `switch (0) { default: { ${app.slice(da + testa.length, app.indexOf('\n        break;', da))} } }` }

/** What the fake DOM of the blocks does not have and the chat uses. */
const Nodo = Object.getPrototypeOf(documento().body)
const cercaTutti = Nodo.querySelectorAll
const passa = (n, passo) => passo.startsWith(':not(') ? !n.matches(passo.slice(5, -1)) : n.matches(passo)
const vicino = (n, passi) => { const f = n.parentNode?.children ?? []; return f[f.indexOf(n) + passi] ?? null }
const nuovi = {
  parentElement: { get() { return this.parentNode } },
  lastElementChild: { get() { return this.children.at(-1) ?? null } },
  previousElementSibling: { get() { return vicino(this, -1) } },
  nextElementSibling: { get() { return vicino(this, 1) } },
  appendChild: { value(n) { this.append(n); return n } },
  insertBefore: { value(n, prima) { prima.before(n); return n } },
  querySelectorAll: { value(s) {
    if (!s.startsWith(':scope > ')) return cercaTutti.call(this, s)
    return s.slice(9).split(' > ').reduce((nodi, passo) => nodi.flatMap((n) => n.children.filter((f) => passa(f, passo))), [this])
  } },
}
for (const [nome, d] of Object.entries(nuovi)) Object.defineProperty(Nodo, nome, { configurable: true, ...d })

const nodo = (tag, classe, ...figli) => { const n = document.createElement(tag); n.className = classe; n.append(...figli); return n }

/** One open chat whose last run is over, and the server behind it: `posti` holds the answers not given yet, in the order they were asked. */
function finestra(t) {
  const d = documento(), prima = globalThis.document, lingua = linguaCorrenteDiT()
  globalThis.document = d
  impostaLingua('it')
  t.after(() => { impostaLingua(lingua); if (prima === undefined) delete globalThis.document; else globalThis.document = prima })
  const conversazione = d.createElement('main')
  d.body.append(conversazione)
  const s = { id: 'c1', generation: 1, taskBubbleMostrata: true, followUpBubbleInAttesa: false, attesaBubble: null, currentRunModel: 'm', inRigiocata: false,
    segmentoAttivo: null, eventoTerminaleVisto: true, chiusaDalServer: false, redirectInvalidatedIds: new Set(), redirectPendingId: null }
  const f = { s, note: [], rimessi: [], posti: [], avvisi: [], annotati: [] }
  const inizio = app.indexOf('if (mostraRisultatoDelega(evento.input) || mostraDialogoAgente(evento.input)) {')
  const avvio = app.slice(inizio, app.indexOf('programmaRenderAlberoReale();', inizio))
  const niente = () => undefined
  const cose = {
    state: { realSession: s }, sessioneDegliEventi: null, evoluzioneUiViva: null, tr, creaMessaggioUtente: (x) => creaMessaggioUtente(x, { document: d }),
    $: (q) => q === '#conversation' ? conversazione : null,
    creaTurno: ({ numeri }) => nodo('article', 'talos-turn', nodo('div', 'talos-turn-spine', nodo('span', 'talos-turn-spine__n', String(numeri[0].n)))),
    creaMessaggioTalos: () => nodo('section', 'talos-message', nodo('header', 'talos-message__head', nodo('span', 'talos-message__meta'))),
    nomeModelloBreve: (m) => m, oraMessaggio: () => '10:22', etichettaPermessiGiro: () => '', consegnaDelMessaggio: new WeakMap(),
    nascondiAttesaRisposta: () => { s.attesaBubble?.remove(); s.attesaBubble = null },
    messaggiInAttesa: { consegna: (voci) => voci, segnaLetto() {} }, // row 316: the waiting messages have their own tests
    vistaCarta: { annota: (n) => { f.annotati.push(n) } }, // the view of a waiting card has its own tests: carta-in-attesa
    toast: (titolo, corpo) => { f.avvisi.push([titolo, corpo]) }, mostraToast: { chiudi() {} }, nuovaGenerazioneSessione: () => ++s.generation,
    apiPost: (via, corpo) => new Promise((si, no) => { f.posti.push({ via, corpo, accetta: () => { si({}); return poi() }, rifiuta: () => { no(new Error('SESSION_NOT_READY')); return poi() } }) }),
    messaggioUmano: (e) => e.message, rimettiInvioFallito: (_, cosa) => { f.rimessi.push(cosa.testo) },
    /* the mount of the real note is one line, read by GIR-14 */
    appendStatusNote: (x, _errore, opzioni) => { const n = nodo('aside', 'real-session-status', x); f.note.push(x); if (opzioni?.accanto) opzioni.accanto.append(n); else f.nellaChat(n) },
  }
  const intorno = new Proxy(cose, { has: (_, k) => typeof k === 'string', get: (o, k) => typeof k !== 'string' ? undefined : k in o ? o[k] : k in globalThis ? globalThis[k] : niente })
  const codice = ['turnoTalosCorrente', 'nellaChat', 'segnaGiroDellaDomanda', 'appendUserFollowUp', 'runRealeAttivo'].map(funzione).join('\n') + '\nasync ' + funzione('resumeSession')
    + `\nfunction mostraAttesaRisposta() { if (state.realSession.attesaBubble) return; const n = document.createElement('div'); n.className = 'talos-waiting'; state.realSession.attesaBubble = n; nellaChat(n); }
    return { avvio(evento) { state.realSession.eventoTerminaleVisto = false; ${avvio} }, applicata(evento) { ${ramo('RunRedirectApplied')} }, consegnata(evento) { ${ramo('QueuedMessageDelivered')} }, invia: resumeSession, viva: runRealeAttivo, nellaChat };`
  Object.assign(f, new Function('intorno', `with (intorno) { ${codice} }`)(intorno))
  /** The send of the composer: with a live run the message goes to the queue and draws nothing (`submitPrompt`). */
  f.scrivi = async (testo) => { const viva = f.viva(); if (!viva) void f.invia(testo, [], { ripristino: { testo, allegati: [] } }); await poi(); return viva ? 'coda' : 'invio' }
  f.parte = (runId, consegna, _sequenza) => f.avvio({ type: 'RunStarted', threadId: 'c1', runId, _sequenza, timestamp: 5, contesto: null, input: { consegna, seguito: true } })
  f.giri = () => conversazione.querySelectorAll('.talos-message--user').map((n) => [n.querySelector('.message-bubble').textContent, n.dataset.giro ?? null, n.dataset.riferimentoMessaggio ?? null])
  /** Next to which message each refusal is written; «in the answer of» when it sits in a turn where TALOS is still at work. */
  f.accantoA = () => conversazione.querySelectorAll('.real-session-status').map((n) => {
    const turno = n.closest('.talos-turn'), bolla = turno.querySelector('.talos-message--user') ?? turno.previousElementSibling?.querySelector('.talos-message--user')
    return `${turno.querySelector('.talos-waiting') ? 'in the answer of ' : ''}${bolla?.querySelector('.message-bubble').textContent}`
  })
  f.turniVuoti = () => conversazione.querySelectorAll('.talos-turn').filter((n) => n.dataset.turno !== 'utente' && !n.querySelector(':scope > .talos-message > :not(.talos-message__head)')).length
  return f
}

test('GIR-01 two quick sends in a still chat, the second refused after the start: the run stays on the accepted message, the refused one says it', async (t) => {
  const f = finestra(t)
  assert.deepEqual([await f.scrivi('primo'), await f.scrivi('secondo')], ['invio', 'invio'], 'nothing holds the second send before the run starts')
  assert.deepEqual(f.posti.map((p) => [p.via, p.corpo.messaggio]), [['/api/v1/sessions/c1/resume', 'primo'], ['/api/v1/sessions/c1/resume', 'secondo']])
  await f.posti[0].accetta()
  f.parte('g1', 'primo', 30)
  assert.equal(f.s.followUpBubbleInAttesa, true, 'the second send still waits')
  await f.posti[1].rifiuta()
  assert.deepEqual(f.giri().slice(0, 2), [['primo', 'g1', 'giro:30'], ['secondo', null, null]])
  assert.deepEqual([f.note.length, f.rimessi], [1, ['secondo']], 'the refusal is said once and the text comes back')
  assert.deepEqual(f.accantoA(), ['secondo'], 'next to the refused message, not in the live answer')
  assert.ok(f.s.attesaBubble, 'the wait of the live run stays')
  assert.equal(f.s.followUpBubbleInAttesa, false)
  assert.ok(f.annotati.includes(f.s.attesaBubble), 'what enters the chat is shown to the view of the waiting card')
})

test('GIR-02 the second send leaves after the first answer and is refused before the start: same outcome', async (t) => {
  const f = finestra(t)
  await f.scrivi('primo')
  await f.posti[0].accetta()
  assert.equal(await f.scrivi('secondo'), 'invio')
  await f.posti[1].rifiuta()
  assert.ok(f.s.attesaBubble, 'the wait belongs to the first message')
  f.parte('g1', 'primo', 30)
  assert.deepEqual(f.giri().slice(0, 2), [['primo', 'g1', 'giro:30'], ['secondo', null, null]])
  assert.deepEqual([f.note.length, f.rimessi, f.accantoA()], [1, ['secondo'], ['secondo']])
})

test('GIR-03 a queued message is delivered inside the run: the run stays on the message that asked for it', async (t) => {
  const f = finestra(t)
  await f.scrivi('primo')
  await f.posti[0].accetta()
  f.parte('g1', 'primo', 30)
  assert.equal(await f.scrivi('in coda'), 'coda')
  f.consegnata({ testo: 'in coda' })
  assert.deepEqual(f.giri(), [['primo', 'g1', 'giro:30'], ['in coda', null, null]])
})

test('GIR-04 a correction in the middle of a run and one more send right after: the new run goes to the correction', async (t) => {
  const f = finestra(t)
  await f.scrivi('primo')
  await f.posti[0].accetta()
  f.parte('g1', 'primo', 30)
  f.applicata({ redirectId: 'r1', testo: 'correzione' })
  assert.equal(await f.scrivi('subito dopo'), 'coda', 'the run is live: the send draws nothing')
  f.parte('g2', 'correzione', 40)
  assert.deepEqual(f.giri(), [['primo', 'g1', 'giro:30'], ['correzione', 'g2', 'giro:40']])
})

test('GIR-05 the same text sent twice: the run goes to the one the server took, whichever it is', async (t) => {
  const f = finestra(t)
  await f.scrivi('uguale')
  await f.scrivi('uguale')
  await f.posti[0].accetta()
  f.parte('g1', 'uguale', 30)
  await f.posti[1].rifiuta()
  assert.deepEqual(f.giri(), [['uguale', 'g1', 'giro:30'], ['uguale', null, null]])
  const g = finestra(t)
  await g.scrivi('uguale')
  await g.scrivi('uguale')
  await g.posti[0].rifiuta()
  await g.posti[1].accetta()
  g.parte('g1', 'uguale', 30)
  assert.deepEqual(g.giri(), [['uguale', null, null], ['uguale', 'g1', 'giro:30']])
})

test('GIR-06 the first is refused and the second accepted: the refusal is written next to the first, the wait stays', async (t) => {
  const f = finestra(t)
  await f.scrivi('primo')
  await f.scrivi('secondo')
  await f.posti[0].rifiuta()
  assert.ok(f.s.attesaBubble, 'the second one still waits')
  await f.posti[1].accetta()
  f.parte('g1', 'secondo', 30)
  assert.deepEqual(f.giri(), [['primo', null, null], ['secondo', 'g1', 'giro:30']])
  assert.deepEqual([f.note.length, f.accantoA()], [1, ['primo']])
})

test('GIR-07 a message already delivered from the queue has the same text as a new send: the run goes to the new one', async (t) => {
  const f = finestra(t)
  await f.scrivi('primo')
  await f.posti[0].accetta()
  f.parte('g1', 'primo', 30)
  f.consegnata({ testo: 'ancora' })
  f.s.eventoTerminaleVisto = true
  assert.equal(await f.scrivi('ancora'), 'invio')
  await f.posti[1].accetta()
  f.parte('g2', 'ancora', 40)
  assert.deepEqual(f.giri(), [['primo', 'g1', 'giro:30'], ['ancora', null, null], ['ancora', 'g2', 'giro:40']])
})

test('GIR-08 the chat changes with sends still waiting: they travel with their chat, and a refusal says nothing in the other one', async (t) => {
  const f = finestra(t)
  await f.scrivi('primo')
  await f.scrivi('secondo')
  const lasciata = { ...campiDellaChat(f.s) }
  Object.assign(f.s, { id: 'c2', generation: 9, inviiInAttesa: [], followUpBubbleInAttesa: false, attesaBubble: null })
  await f.posti[1].rifiuta()
  assert.deepEqual([f.note, f.rimessi, f.s.followUpBubbleInAttesa], [[], ['secondo'], false])
  await f.scrivi('nella seconda chat')
  Object.assign(f.s, lasciata, { id: 'c1', generation: 10 })
  f.parte('g1', 'primo', 30)
  assert.deepEqual(f.giri(), [['primo', 'g1', 'giro:30'], ['secondo', null, null], ['nella seconda chat', null, null]])
  assert.match(funzione('nuovaGenerazioneSessione'), /state\.realSession\.inviiInAttesa = \[\]/, 'a chat opened anew starts with no send waiting')
})

test('GIR-09 a bubble waits but the list is empty: the last bubble, as before', async (t) => {
  const f = finestra(t)
  await f.scrivi('primo')
  await f.posti[0].accetta()
  f.s.inviiInAttesa = []
  f.parte('g1', 'primo', 30)
  assert.deepEqual([f.giri(), f.s.followUpBubbleInAttesa], [[['primo', 'g1', 'giro:30']], false])
})

test('GIR-10 after a refusal no later run takes the refused bubble: not the one of another window, not a resume without a message', async (t) => {
  const f = finestra(t)
  await f.scrivi('primo')
  await f.posti[0].rifiuta()
  assert.deepEqual([f.accantoA(), f.s.attesaBubble, f.s.followUpBubbleInAttesa], [['primo'], null, false])
  f.avvio({ type: 'RunStarted', threadId: 'c1', runId: 'g8', _sequenza: 40, timestamp: 5, contesto: null, input: null })
  assert.deepEqual(f.giri(), [['primo', null, null]])
  f.parte('g9', 'da fuori', 50)
  assert.deepEqual(f.giri().map((g) => g.slice(0, 2)), [['primo', null], ['da fuori', 'g9']])
})

test('GIR-11 the run comes back with another text: it goes to the send that waits from the longest time', async (t) => {
  const f = finestra(t)
  await f.scrivi('primo')
  await f.scrivi('secondo')
  await f.posti[0].accetta()
  f.parte('g1', 'primo, as the server rewrote it', 30)
  assert.deepEqual(f.giri(), [['primo', 'g1', 'giro:30'], ['secondo', null, null]])
})

test('GIR-12 a correction applied while a send still waits: its run goes to the correction, the refused send says it at its place', async (t) => {
  const f = finestra(t)
  await f.scrivi('primo')
  await f.scrivi('secondo')
  await f.posti[0].accetta()
  f.parte('g1', 'primo', 30)
  f.applicata({ redirectId: 'r1', testo: 'correzione' })
  f.parte('g2', 'correzione', 40)
  await f.posti[1].rifiuta()
  assert.deepEqual(f.giri(), [['primo', 'g1', 'giro:30'], ['secondo', null, null], ['correzione', 'g2', 'giro:40']])
  assert.deepEqual([f.note.length, f.accantoA()], [1, ['secondo']])
})

test('GIR-13 both sends refused: each says it at its place, no wait and no empty TALOS turn stay behind', async (t) => {
  const f = finestra(t)
  await f.scrivi('primo')
  await f.scrivi('secondo')
  await f.posti[1].rifiuta()
  await f.posti[0].rifiuta()
  assert.deepEqual([f.accantoA(), f.s.attesaBubble, f.turniVuoti(), f.s.followUpBubbleInAttesa], [['primo', 'secondo'], null, 0, false])
})

test('GIR-15 a queued message sent now is refused while a run is alive: the wait of that run stays, the message goes back among the waiting ones and the refusal is said once', async (t) => {
  const f = finestra(t)
  await f.scrivi('primo')
  await f.posti[0].accetta()
  f.parte('g1', 'primo', 30)
  const attesa = f.s.attesaBubble
  assert.ok(attesa && f.viva(), 'premise: a live run with its wait on screen')
  void f.invia('dalla coda', [], { viaCodaId: 'q1' })
  await poi()
  assert.equal(f.posti[1].via, '/api/v1/sessions/c1/queue/invia')
  await f.posti[1].rifiuta()
  assert.equal(f.s.attesaBubble, attesa, 'the wait of the live run stays')
  assert.deepEqual([f.accantoA(), f.giri().map((g) => g.slice(0, 2)), f.rimessi], [[], [['primo', 'g1']], []], 'no second copy: the message is still in the waiting group')
  assert.deepEqual(f.avvisi, [[tr('app.run.sendFailed'), 'SESSION_NOT_READY']], 'the refusal is said, once')
})

test('GIR-14 the real note mounts next to the message it is about and leaves the mark of the live turn alone', (t) => {
  const f = finestra(t), segni = []
  const cose = {
    tr, vestizioneErrore: () => ({ tono: 'danger' }), tonoDelTick: () => 'danger', aggiornaTickGiro: (x) => segni.push(x.tono), nellaChat: f.nellaChat,
    creaNotaSistema: ({ testo }) => nodo('aside', 'nota', testo), markMotionEnter() {}, scorriAllaBollaAppesa() {},
  }
  const nota = new Function(...Object.keys(cose), `${funzione('appendStatusNote')}; return appendStatusNote`)(...Object.values(cose))
  const suo = nodo('article', 'talos-turn')
  nota('not sent', true, { accanto: suo })
  assert.deepEqual([suo.children.length, suo.querySelector('.real-session-error')?.textContent, segni], [1, 'not sent', []], 'an error at its place, and the live turn is not marked')
  nota('broken', true)
  assert.deepEqual([suo.children.length, segni], [1, ['danger']], 'without a message of its own the note goes in the answer and marks it')
})
