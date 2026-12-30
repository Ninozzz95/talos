import test from 'node:test'
import assert from 'node:assert/strict'
import { clic, documento, orologio } from './aiuto-dom-blocchi.mjs'
import { creaCartaAttiva } from '../../src/components/evoluzione-carta.js'
import { creaRitardoAttivazione } from '../../src/components/evoluzione-ritardo.js'
import { impostaLingua, linguaCorrenteDiT } from '../../src/components/lingua.js'

function banco(t, opzioni = {}) {
  const d = globalThis.document = documento()
  const crea = d.createElement
  d.createElement = tag => {
    const n = crea(tag)
    if (tag === 'dialog') {
      n.showModal = () => { n.open = true }
      n.close = () => { n.open = false }
    }
    return n
  }
  const lingua = linguaCorrenteDiT()
  impostaLingua('it')
  t.after(() => { delete globalThis.document; impostaLingua(lingua) })
  const dati = {
    schema: 'talos.evoluzione.carta.v1', id: 'crz_server01', versione: 1, impronta: 'a'.repeat(64), revisione: 1,
    nome: 'Server di casa', icona: 'server', tipo: 'intera',
    origine: { sessionId: 'nas', messageId: 'quale', creataIl: new Date().toISOString() },
    posti: [{ tipo: 'voce' }, { tipo: 'pagina' }], differenze: { aggiunte: [], rimosse: [], modificate: [] },
    capacita: {
      legge: [{ id: 'nas', capacita: 'web.get', dominio: 'nas.local', aggiornaOgni: 300 }],
      fa: [{ id: 'azione', capacita: 'notes.create', conferma: true }], rete: ['nas.local'],
    },
    costo: { costruzione: 18400, uso: 0, esempio: true },
    controlli: { superati: 1, esiti: [{ id: 'schema', esito: 'ok' }, { id: 'integrita', esito: 'assente' }] },
    compatibilita: { pc: true, telefono: true, terminale: false }, avvisi: [], ritorno: { versione: null },
    ...opzioni.dati,
  }
  const invii = [], messaggi = [], contenuto = d.createElement('article')
  const ui = creaCartaAttiva({ requestId: 'consenso', contenuto, corrente: () => true,
    rispondi: async esito => { invii.push(esito) }, messaggio: m => messaggi.push(m), ...opzioni, dati })
  d.body.append(ui.nodo)
  ui.avvia()
  t.after(() => ui.smonta())
  return { ui, dati, contenuto, invii, messaggi, q: s => d.body.querySelector(s) }
}

test('CARD-B-01 adiacente, undici righe, origine esatta, prove mancanti e anteprima innocua', t => {
  const { ui, dati, contenuto, invii, messaggi, q } = banco(t)
  assert.deepEqual(ui.nodo.children, [q('.evo-anteprima'), ui.carta])
  assert.equal(q('.evo-anteprima .evo-cornice .evo-dentro article'), contenuto)
  assert.ok(q('.evo-striscia .evo-segno'))
  assert.ok(q('.real-approval-card[data-request-id=consenso]'))
  assert.deepEqual(q('.evo-carta__corpo .evo-dichiarazioni').children.map(n => n.children[0].textContent),
    ['Da dove viene','Cosa aggiunge','Cosa legge','Cosa fa','Mai','Rete','Costo','Controlli','Dove funziona','Avvisi','Tornare indietro'])
  assert.match(q('[data-riga=legge]').textContent, /nas\.local.*5 minuti, solo lettura/u)
  assert.match(q('[data-riga=fa] b').textContent, /permesso ogni volta/u)
  assert.match(q('[data-riga=costo]').textContent, /18\.400 token \(esempio\).*0 token/u)
  assert.doesNotMatch(q('[data-riga=controlli]').textContent, /Verde/u)
  clic(q('[data-riga=origine] button'))
  assert.deepEqual(messaggi, [dati.origine])
  ui.spiega({ servizio: '<backup>' })
  assert.match(q('.evo-avviso-prova').textContent, /<backup>/u)
  assert.equal(q('backup'), null)
  clic(q('.evo-carta__piede .evo-carta__attiva'))
  assert.deepEqual(invii, [])
  impostaLingua('en')
  ui.ritraduci()
  assert.equal(q('.evo-carta__attiva').textContent, 'Activate')
  assert.equal(q('.evo-dentro article'), contenuto)
  clic(q('.evo-carta__no'))
  clic(q('.evo-carta__no'))
  assert.deepEqual(invii, ['non-ora'])
})

test('CARD-EDIT-01 carta corta solo su proiezione esplicita, remoto senza simulatore né Attiva', t => {
  const { q, invii } = banco(t, { remoto: true, dati: { tipo: 'corta', versione: 2 } })
  assert.deepEqual(q('.evo-dichiarazioni').children.map(n => n.textContent),
    ['Letture e azioniInvariate', 'ReteInvariata'])
  assert.match(q('.evo-carta').textContent, /Da attivare sul PC/u)
  assert.equal(q('.evo-carta__attiva'), null)
  assert.doesNotMatch(q('.evo-carta').textContent, /simula/iu)
  clic(q('.evo-carta__no'))
  assert.deepEqual(invii, ['non-ora'])
})

test('CARD-PHONE-02 Non ora senza identificativo di consenso e senza Scarta remoto', t => {
  let menu
  const { q, invii } = banco(t, { remoto: true, requestId: undefined, apriMenuAzioni: dati => { menu = dati } })
  assert.equal(q('.evo-carta').hasAttribute('data-request-id'), false)
  clic(q('.evo-carta__altro'))
  assert.equal(menu.voci.some(v => v.etichetta === 'Scarta'), false)
  clic(q('.evo-carta__no'))
  assert.deepEqual(invii,['non-ora'])
})

function telefono(t, opzioni = {}) {
  const media = Object.assign(new EventTarget(), { matches: true })
  globalThis.matchMedia = () => media
  t.after(() => { delete globalThis.matchMedia })
  return { ...banco(t, { remoto: true, requestId: undefined, ...opzioni }), media }
}

test('CARD-PHONE-R2 modifica a parole, testo letterale e due sole dichiarazioni nel foglio', t => {
  const testo = 'Sposta <img> prima di «Quando»'
  const { ui, q, invii, media, contenuto } = telefono(t, { dati: {
    tipo: 'corta', versione: 4, nome: 'Deploy', origine: { testo }, esempioRitocco: true,
  } })
  const foglio = q('dialog')
  assert.ok(foglio?.open)
  assert.equal(foglio.getAttribute('aria-label'), 'Anteprima della modifica')
  assert.equal(q('dialog .evo-dentro').textContent, '«' + testo + '»')
  assert.equal(q('.evo-revisione--corta dialog'), foglio)
  assert.equal(q('img'), null)
  assert.equal(q('article'), null)
  assert.equal(q('dialog .evo-eyebrow').textContent, 'Carta corta · esempio di ritocco')
  assert.equal(q('dialog .real-approval-card'), ui.carta)
  assert.equal(ui.carta.hasAttribute('data-request-id'), false)
  assert.equal(q('.evo-carta__attiva'), null)
  assert.equal(q('.evo-carta__altro'), null)
  assert.deepEqual(q('.evo-dichiarazioni').children.map(n => n.textContent),
    ['Letture e azioniInvariate', 'ReteInvariata'])
  const prima = q('.evo-carta__no')
  impostaLingua('en')
  ui.ritraduci()
  assert.equal(foglio.open, false)
  assert.equal(q('dialog .evo-dentro').textContent, '“' + testo + '”')
  clic(prima)
  assert.deepEqual(invii, [])
  media.matches = false
  media.dispatchEvent(new Event('change'))
  assert.equal(q('dialog'), null)
  assert.equal(q('.evo-revisione--corta'), null)
  assert.equal(q('.evo-dentro article'), contenuto)
  assert.equal(q('.evo-carta__attiva'), null)
  clic(q('.evo-carta__no'))
  assert.deepEqual(invii, ['non-ora'])
})

test('CARD-PHONE-R2 senza richiesta leggibile il documento resta, nessun esempio implicito', t => {
  const { q, contenuto } = telefono(t, { dati: { tipo: 'corta', origine: { testo: '  ' } } })
  assert.equal(q('dialog .evo-dentro article'), contenuto)
  assert.equal(q('dialog .evo-eyebrow').textContent, 'Carta corta · permessi invariati')
  assert.doesNotMatch(q('dialog').textContent, /simula/iu)
})

test('CARD-PHONE-R2 una richiesta reale resta distinta dall’esempio e si può rinviare', t => {
  const { q, invii, ui } = telefono(t, { dati: { tipo: 'corta', origine: { testo: '  Ordina per data  ' } } })
  const foglio = q('dialog')
  assert.equal(q('dialog .evo-dentro').textContent, '«Ordina per data»')
  assert.equal(q('dialog .evo-eyebrow').textContent, 'Carta corta · permessi invariati')
  clic(q('dialog .evo-carta__no'))
  assert.deepEqual(invii, ['non-ora'])
  ui.smonta()
  assert.equal(foglio.open, false)
  assert.equal(q('dialog'), null)
})

test('CARD-PHONE-R2 sul PC stretto il consenso conserva documento, identità e attesa', t => {
  const { q, contenuto, invii } = telefono(t, { remoto: false, pcStretto: true, requestId: 'live',
    dati: { tipo: 'corta', origine: { testo: 'Questa frase non sostituisce il documento' } } })
  assert.equal(q('dialog .evo-dentro article'), contenuto)
  assert.ok(q('dialog .real-approval-card[data-request-id=live]'))
  assert.equal(q('.evo-carta__attiva').disabled, true)
  clic(q('.evo-carta__attiva'))
  assert.deepEqual(invii, [])
})

test('CARD-PHONE-R2 controlli compatti, dettaglio esiti disponibile e spiegazione inerte', t => {
  const { ui, q, invii } = telefono(t, { dati: { controlli: { superati: 2, esiti: [
    { id: 'schema', esito: 'ok' }, { id: 'stili', esito: 'ok' }, { id: 'integrita', esito: 'assente' },
  ] } } })
  clic(q('[data-riga=controlli] button'))
  const foglio = q('dialog')
  assert.ok(foglio?.open)
  assert.equal(foglio.getAttribute('aria-label'), 'Vedi i controlli')
  assert.equal(q('dialog summary .evo-pill.warn')?.textContent, '2 superati')
  assert.match(q('dialog details .evo-dl').textContent, /IntegritàNon eseguito/u)
  assert.equal(q('dialog .evo-sopra').textContent, 'Server di casa creazione')
  assert.match(q('dialog .evo-permessi').textContent, /Crea note\. Ti chiede il permesso ogni volta/u)
  assert.equal(q('dialog .evo-permessi b'), null)
  assert.match(q('dialog .evo-sotto').textContent, /azioni chiedono conferma/u)
  foglio.dispatchEvent(new Event('cancel', { cancelable: true }))
  assert.equal(q('dialog'), null)
  assert.equal(foglio.open, false)
  ui.spiega({ servizio: 'jellyfin' })
  assert.equal(q('.evo-avviso-prova').textContent,
    'In anteprima TALOS chiederebbe «Riavviare il servizio jellyfin sul NAS?» e aspetterebbe il tuo sì. Ora non succede niente.')
  assert.deepEqual(invii, [])
})

test('CARD-PHONE-R2 controlli verdi non inventano conferme per azioni assenti', t => {
  const { q, invii } = telefono(t, { dati: { capacita: { legge: [], fa: [], rete: [] },
    controlli: { superati: 2, esiti: [{ id: 'schema', esito: 'ok' }, { id: 'stili', esito: 'ok' }] } } })
  clic(q('[data-riga=controlli] button'))
  assert.equal(q('dialog summary .evo-pill.ok')?.textContent, '2 superati')
  assert.equal(q('dialog .evo-sotto').textContent, 'I controlli non concedono permessi.')
  clic(q('dialog .evo-bp button'))
  assert.equal(q('dialog'), null)
  assert.deepEqual(invii, [])
})

test('CARD-B-01 nessuna stima inventata, domini e testo di chat letterale', t => {
  const { q } = banco(t, { dati: { costo: { costruzione: null, uso: null, esempio: false },
    capacita: { legge: [], fa: [{ id: 'invia', capacita: 'chat.send', testo: '<b>testo</b>', conferma: false }],
      rete: ['uno.test', 'due.test'] }, avvisi: ['<img>'] } })
  assert.doesNotMatch(q('[data-riga=costo]').textContent, /\d/u)
  assert.match(q('[data-riga=rete]').textContent, /uno\.test.*due\.test/u)
  assert.match(q('[data-riga=fa]').textContent, /«<b>testo<\/b>»/u)
  assert.equal(q('[data-riga=fa] b'), null)
  assert.equal(q('img'), null)
})

function tempo(t) {
  const d = documento(), clock = orologio()
  const w = d.defaultView = Object.assign(new EventTarget(), clock.timer, {
    innerWidth: 700, innerHeight: 600, performance: { now: clock.adesso },
    requestAnimationFrame: fn => clock.timer.setTimeout(fn, 16), cancelAnimationFrame: clock.timer.clearTimeout,
  })
  let coperta = false, valido = true
  const scatola = (top, bottom) => ({ top, bottom, left: 0, right: 200, width: 200, height: bottom - top })
  function elemento(padre, top, bottom) {
    const n = d.createElement('div')
    n.getBoundingClientRect = () => scatola(top, bottom)
    padre.append(n)
    return n
  }
  const carta = elemento(d.body, 0, 500), corpo = elemento(carta, 10, 390)
  const permessi = [elemento(corpo, 20, 50), elemento(corpo, 50, 90)]
  const bottone = elemento(carta, 400, 440), messaggio = elemento(carta, 440, 470)
  d.hidden = false
  d.hasFocus = () => true
  d.elementFromPoint = (_, y) => coperta ? d.body : y >= 400 ? bottone : y >= 50 ? permessi[1] : permessi[0]
  const timer = creaRitardoAttivazione({ carta, corpo, permessi, bottone, messaggio, corrente: () => valido })
  t.after(() => timer.smonta())
  return { d, w, bottone, timer, clock, copri: v => { coperta = v }, invalida: () => { valido = false } }
}

test('CARD-TIME-01 0, 999, 1000 ms, blur prima e dopo, copertura, scorrimento, resize, identità e smontaggio', t => {
  const { d, w, bottone, timer, clock, copri, invalida } = tempo(t)
  assert.equal(bottone.disabled, true)
  clock.avanza(999)
  assert.equal(timer.pronto(), false)
  assert.equal(bottone.disabled, true)
  w.dispatchEvent(new Event('blur'))
  clock.avanza(1000)
  assert.equal(bottone.disabled, true)
  w.dispatchEvent(new Event('focus'))
  clock.avanza(999)
  assert.equal(bottone.disabled, true)
  clock.avanza(1)
  assert.equal(timer.pronto(), true)
  assert.equal(bottone.disabled, false)
  w.dispatchEvent(new Event('blur'))
  assert.equal(bottone.disabled, true)
  w.dispatchEvent(new Event('focus'))
  clock.avanza(1000)
  copri(true)
  clock.avanza(17)
  assert.equal(bottone.disabled, true)
  copri(false)
  d.dispatchEvent(new Event('scroll'))
  clock.avanza(1000)
  assert.equal(timer.pronto(), true)
  w.dispatchEvent(new Event('resize'))
  assert.equal(bottone.disabled, true)
  clock.avanza(999)
  d.hidden = true
  d.dispatchEvent(new Event('visibilitychange'))
  clock.avanza(1000)
  assert.equal(bottone.disabled, true)
  d.hidden = false
  d.dispatchEvent(new Event('visibilitychange'))
  clock.avanza(1000)
  assert.equal(timer.pronto(), true)
  invalida()
  assert.equal(timer.pronto(), false)
  timer.smonta()
  assert.equal(clock.attese(), 0)
  w.dispatchEvent(new Event('focus'))
  assert.equal(clock.attese(), 0)
})

test('CARD-TIME-02 permessi lunghi, salto di una parte e ultimo secondo col riepilogo', t => {
  const d = documento(), clock = orologio()
  d.defaultView = Object.assign(new EventTarget(), clock.timer, {
    innerWidth: 700, innerHeight: 600, performance: { now: clock.adesso },
    requestAnimationFrame: fn => clock.timer.setTimeout(fn, 16), cancelAnimationFrame: clock.timer.clearTimeout,
  })
  const nodo = (padre, top, height) => {
    const n = d.createElement('div')
    n.getBoundingClientRect = () => ({ top: top(), left: 0, bottom: top() + height, right: 200, width: 200, height })
    padre.append(n)
    return n
  }
  let scroll = 0
  const carta = nodo(d.body, () => 0, 500)
  const corpo = nodo(carta, () => 0, 200)
  const permessi = [nodo(corpo, () => -scroll, 600)]
  const riepilogo = nodo(carta, () => 210, 40)
  riepilogo.hidden = true
  const bottone = nodo(carta, () => 300, 40), messaggio = nodo(carta, () => 350, 50)
  d.hasFocus = () => true
  d.elementFromPoint = (_, y) => y < 200 ? permessi[0] : y < 300 ? riepilogo : bottone
  const r = creaRitardoAttivazione({ carta, corpo, permessi, bottone, messaggio, riepilogo, corrente: () => true })
  t.after(() => r.smonta())
  assert.equal(bottone.hidden, true)
  const vai = y => { scroll = y; d.dispatchEvent(new Event('scroll')) }
  vai(400)
  clock.avanza(1200)
  assert.equal(riepilogo.hidden, true)
  assert.equal(r.pronto(), false)
  vai(180)
  vai(360)
  vai(400)
  assert.equal(riepilogo.hidden, false)
  assert.equal(bottone.hidden, false)
  clock.avanza(999)
  assert.equal(r.pronto(), false)
  clock.avanza(1)
  assert.equal(r.pronto(), true)
})

test('NAS-R3 · senza lettura autorizzata nessun dato è presentato come reale, né comandi attivi', async t => {
  const { disegnaComponenti } = await import('../../src/components/evoluzione.js')
  const { q } = banco(t,{dati:{capacita:{legge:[],fa:[],rete:[]}, datiReali:true}})
  assert.equal(q('.evo-striscia .evo-piccolo').textContent,'· versione 1 · anteprima')
  const eventi = []
  const albero = disegnaComponenti([{id:'root',component:'Tabella',colonne:[{titolo:'Servizio'},{titolo:''}],
    righe:[['jellyfin',{tipo:'azione',testo:'Riavvia'}]]}],{
    fa:[], suClic:()=>assert.fail('Riavvio non autorizzato'),spiega:x=>eventi.push(x),
  })
  const tasto = albero.querySelector('button')
  assert.equal(tasto.getAttribute('aria-disabled'),'true')
  clic(tasto)
  assert.deepEqual(eventi,[{servizio:'jellyfin'}])
})
