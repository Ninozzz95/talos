import test from 'node:test'
import assert from 'node:assert/strict'
import { clic, documento } from './aiuto-dom-blocchi.mjs'
import { impostaLingua, linguaCorrenteDiT } from '../../src/components/lingua.js'
import { creaGestioneUi } from '../../src/components/evoluzione-gestione.js'

const turno = () => new Promise(resolve => setImmediate(resolve))
const API = '/api/v1/creazioni'
const id = 'crz_deploy01', altro = 'crz_server01'
const target = { versione: 3, impronta: 'a'.repeat(64), revisione: 'b'.repeat(64) }
const revisioneAspetto = 'c'.repeat(64), revisioneOrdine = 'd'.repeat(64)
const evento = (n, nome, extra = {}) => n.dispatchEvent(Object.assign(new Event(nome, { bubbles: true, cancelable: true }), extra))
const tasto = (n, key, altKey = false) => evento(n, 'keydown', { key, altKey })

async function banco(t, { tel = false, remoto = false, posto = 'group', stato = 'ACCESA' } = {}) {
  const d = globalThis.document = documento()
  const crea = d.createElement
  const q = d.querySelector = s => d.body.querySelector(s)
  const tutti = d.querySelectorAll = s => d.body.querySelectorAll(s)
  d.createElement = tag => {
    const n = crea(tag)
    if (tag === 'dialog') {
      n.showModal = () => { n.open = true }
      n.close = () => { n.open = false }
    }
    return n
  }
  const media = Object.assign(new EventTarget(), { matches: tel })
  globalThis.matchMedia = () => media
  const prima = linguaCorrenteDiT()
  impostaLingua('it')
  t.after(() => { delete globalThis.document; delete globalThis.matchMedia; impostaLingua(prima) })
  function div(id, classe = '', padre = d.body) {
    const n = d.createElement('div')
    n.id = id
    n.className = classe
    padre.append(n)
    return n
  }
  div('centro')
  div('testataGruppoLavoro')
  const lavoro = div('gruppoLavoro')
  const strumenti = div('testataGruppoStrumenti')
  div('gruppoStrumenti')
  div('sessioni', 'talos-sidebar__sessions')
  const barra = div('barra', 'evo-barra')
  const testa = div('titolo', 'evo-barra__testa', barra)
  const richieste = [], avvisi = [], views = []
  const c = { id, ...target, nome: 'Deploy', icona: 'rocket', statoVisibile: stato, revisioneAspetto,
    aspetto: { nome: 'Deploy', icona: 'rocket', posto }, richiesta: { sessionId: 'origine' },
    posti: [{ tipo: 'voce' }, { tipo: 'pagina' }], postiEffettivi: [{ tipo: 'voce', gruppo: posto }, { tipo: 'pagina' }],
    versioni: [3, 5].map(versione => ({ versione, creataIl: '2026-12-10', buona: versione === 3 })),
  }
  const catalogo = { schema: 'talos.evoluzione.gestione.v1', creazioni: [c], conteggi: { tutte: 1 },
    ordine: { group: [id, altro], workspace: [], primaDi: 'sessions' }, revisioneOrdine }
  const b = { q, tutti, richieste, avvisi, c, media, lavoro, barra, testa, strumenti, catalogo }
  const ui = b.ui = creaGestioneUi({ views, setView: vista => { for (const n of views) n.hidden = vista !== n.dataset.view },
    apiGet: async url => url === API + '/gestione' ? catalogo : { creazione: structuredClone(c) },
    apiPost: async (url, corpo) => {
      richieste.push([url, corpo])
      if (b.errore) throw b.errore
      if (url.endsWith('/modifica')) return { id, sessionId: 'origine', versioneProssima: 6 }
      if (url.endsWith('/ordine')) {
        const { voce, gruppo, primaDi } = corpo
        const { ordine } = catalogo
        if (voce === 'group') ordine.primaDi = primaDi
        else {
          for (const g of ['group', 'workspace']) ordine[g] = ordine[g].filter(x => x !== voce)
          const lista = ordine[gruppo]
          lista.splice(primaDi ? lista.indexOf(primaDi) : lista.length, 0, voce)
        }
        return { ordine, revisioneOrdine }
      }
      Object.assign(c.aspetto, corpo.modifiche)
      Object.assign(c, { nome: c.aspetto.nome, icona: c.aspetto.icona })
      if (corpo.modifiche.posto) c.postiEffettivi[0].gruppo = corpo.modifiche.posto
      return { creazione: structuredClone(c) }
    },
    apriPerRipresa: async s => { b.chat = s; return true }, sessione: () => b.chat,
    soloPc: () => remoto, toast: testo => avvisi.push(testo), esciPagina() {},
    apriPagina: valore => { b.pagina = valore }, apriMenuAzioni: menu => { b.menu = menu },
    aggiornaBarra: async () => { b.letture++; if (b.collegata) collega(); await ui.aggiornaGestione(catalogo) },
  })
  b.letture = 0
  t.after(() => ui.smontaGestione())
  function collega() {
    b.collegata = true
    for (const [k, padre] of [['group', barra], ['workspace', lavoro]]) {
      for (const n of padre.querySelectorAll('.evo-barra__voce')) n.remove()
      for (const voce of catalogo.ordine[k]) {
        const riga = div('', 'evo-barra__voce', padre)
        riga.dataset.creazione = voce
        const pulsante = d.createElement('button')
        pulsante.className = 'evo-barra__apri'
        riga.append(pulsante)
      }
    }
    ui.collegaOrdine({ catalogo, barra, lavoro })
  }
  b.collega = collega
  b.voce = voce => q('[data-creazione=' + voce + '] .evo-barra__apri')
  b.punta = n => { d.elementFromPoint = () => n }
  await ui.apriGestione()
  if (tel) await ui.selezionaCreazione(id, true)
  return b
}

test('FREEDOM-UI nome salvato su versione e revisione esatte, focus e bozza conservati', async t => {
  const { q, richieste, tutti } = await banco(t)
  const nome = q('input[aria-label=Nome]')
  assert.equal(nome.disabled, false)
  assert.equal(nome.maxLength, 40)
  assert.equal(tutti('select option').length, 3)
  const bozza = q('input.evo-richiesta-modifica')
  bozza.value = 'Cambia il titolo'
  evento(bozza, 'input')
  nome.focus()
  nome.value = '  Il mio rilascio 🚀  '
  evento(nome, 'input')
  tasto(nome, 'Enter')
  evento(nome, 'change')
  await turno()
  assert.deepEqual(richieste, [[API + '/' + id + '/gestione/aspetto',
    { ...target, revisioneAspetto, modifiche: { nome: 'Il mio rilascio 🚀' } }]])
  assert.equal(q('.evo-lato h3').textContent, 'Il mio rilascio 🚀')
  assert.equal(q('.evo-riga .evo-tronca').textContent, 'Il mio rilascio 🚀')
  assert.equal(document.activeElement, q('input[aria-label=Nome]'))
  assert.equal(q('.evo-richiesta-modifica').value, 'Cambia il titolo')
})

test('FREEDOM-UI il browser può togliere il focus quando il campo viene disabilitato', async t => {
  const { q } = await banco(t)
  const nome = q('input[aria-label=Nome]')
  nome.focus()
  Object.defineProperty(nome, 'disabled', { set(disabilitato) { if (disabilitato) document.body.focus() } })
  nome.value = 'Rilasci'
  tasto(nome, 'Enter')
  await turno()
  assert.ok(document.activeElement === q('input[aria-label=Nome]'))
})

test('FREEDOM-UI il posto non esprimibile su PC rimane tale finché non viene scelto esplicitamente', async t => {
  const { q, richieste, tutti } = await banco(t, { posto: 'chatTile' })
  const campo = q('select')
  assert.deepEqual(tutti('select option').map(n => n.value), ['group', 'workspace', 'homeOnly'])
  assert.equal(campo.selectedIndex, -1)
  assert.deepEqual(richieste, [])
  campo.value = 'workspace'
  evento(campo, 'change')
  await turno()
  assert.deepEqual(richieste[0], [API + '/' + id + '/gestione/aspetto',
    { ...target, revisioneAspetto, modifiche: { posto: 'workspace' } }])
  assert.match(q('.evo-dv').textContent, /Spazi di lavoro/u)
})

test('FREEDOM-UI nome invalido, annullamento e salvataggio concorrente non falsificano il titolo', async t => {
  const b = await banco(t)
  const nome = b.q('input[aria-label=Nome]')
  for (const valore of ['  ', 'a'.repeat(41), '<b>nome', 'x\u202Ey']) {
    nome.value = valore
    evento(nome, 'change')
    assert.equal(nome.getAttribute('aria-invalid'), 'true')
  }
  tasto(nome, 'Escape')
  assert.equal(nome.value, 'Deploy')
  assert.ok(b.q('.evo-lato'))
  assert.deepEqual(b.richieste, [])
  b.errore = { status: 409 }
  nome.value = 'Nuovo nome'
  evento(nome, 'change')
  await turno()
  assert.equal(b.q('.evo-lato h3').textContent, 'Deploy')
  assert.ok(b.q('.evo-avvertimento').textContent)
})

test('FREEDOM-UI telefono, otto icone in ordine, annullamento e selezione senza consensi', async t => {
  const { q, tutti, richieste } = await banco(t, { tel: true, remoto: true })
  assert.equal(tutti('select option').length, 5)
  assert.equal(q('select').disabled, false)
  assert.equal(q('.evo-richiesta-modifica').disabled, true)
  const icona = q('.evo-coppia button')
  clic(icona)
  assert.equal(q('dialog').getAttribute('aria-label'), 'Scegli un’icona')
  assert.equal(q('.evo-lato').contains(q('dialog')),false,'il foglio non copre il proprio contenitore semantico')
  assert.equal(q('select').dataset.calmNative,'')
  assert.deepEqual(tutti('dialog [data-ic]').map(n => n.dataset.ic), ['rocket','coin','book','server','train','calc','grid','clock'])
  assert.equal(q('dialog [data-ic=rocket]').getAttribute('aria-pressed'), 'true')
  tasto(q('dialog'), 'Escape')
  evento(q('dialog'), 'cancel')
  assert.equal(q('dialog'), null)
  assert.equal(document.activeElement, icona)
  assert.deepEqual(richieste, [])
  clic(icona)
  clic(q('dialog [data-ic=book]'))
  await turno()
  assert.deepEqual(richieste[0][1].modifiche, { icona: 'book' })
  assert.ok(tutti('.evo-lato-testa use').some(n => n.getAttribute('href') === '#evo-book'))
  assert.equal(document.activeElement, q('.evo-coppia button'))
})

test('FREEDOM-UI ritocco verbale nella sola chat di origine, bozza conservata al cambio lingua', async t => {
  const b = await banco(t)
  const testo = '  Inserisci una colonna «data»  '
  const campo = b.q('.evo-richiesta-modifica')
  campo.value = testo
  evento(campo, 'input')
  const nome = b.q('input[aria-label=Nome]')
  nome.value = 'Bozza'
  evento(nome, 'input')
  impostaLingua('en')
  b.ui.ritraduci()
  await turno()
  assert.equal(b.q('input[aria-label=Name]').value, 'Bozza')
  assert.equal(b.q('.evo-richiesta-modifica').value, testo)
  assert.match(b.q('.evo-spiegazione').textContent, /6/u)
  tasto(b.q('.evo-richiesta-modifica'), 'Enter')
  await turno()
  assert.equal(b.chat, 'origine')
  assert.deepEqual(b.richieste, [[API + '/' + id + '/gestione/modifica', { ...target, testo }]])
})

test('FREEDOM-UI pagina raggiungibile dal dettaglio attivo e ritorno al dettaglio sul telefono', async t => {
  const b = await banco(t, { tel: true })
  clic(b.q('.evo-lato .evo-altro'))
  const apri = b.menu.voci.find(v => v.icona === 'i-eye')
  assert.ok(apri)
  apri.azione()
  assert.equal(b.pagina, id)
  b.ui.mostraPagina(document.createElement('section'))
  await b.ui.apriGestione({ creazioneId: id, dettaglio: true })
  assert.equal(b.q('.evo-lato h3').textContent, 'Deploy')
  assert.deepEqual(b.richieste, [])
})

test('FREEDOM-UI Alt e frecce riordinano voce e gruppo, con ripristino del focus', async t => {
  const b = await banco(t)
  b.collega()
  tasto(b.voce(id), 'ArrowDown', true)
  await turno()
  assert.deepEqual(b.richieste[0], [API + '/gestione/ordine', { revisioneOrdine, voce: id, gruppo: 'group', primaDi: null }])
  assert.equal(document.activeElement, b.voce(id))
  tasto(b.voce(id), 'ArrowRight', true)
  await turno()
  assert.deepEqual(b.richieste[1][1], { revisioneOrdine, voce: id, gruppo: 'workspace', primaDi: null })
  assert.ok(b.lavoro.contains(document.activeElement))
  tasto(b.testa, 'ArrowUp', true)
  await turno()
  assert.deepEqual(b.richieste[2][1], { revisioneOrdine, voce: 'group', gruppo: 'sidebar', primaDi: 'tools' })
  assert.equal(document.activeElement, b.testa)
})

test('FREEDOM-UI riordino concorrente, rilegge senza reinviare e non anticipa lo spostamento', async t => {
  const b = await banco(t)
  b.collega()
  b.errore = { status: 409 }
  tasto(b.voce(id), 'ArrowDown', true)
  await turno()
  assert.equal(b.richieste.length, 1)
  assert.equal(b.letture, 1)
  assert.deepEqual(b.catalogo.ordine.group, [id, altro])
  assert.ok(document.activeElement === b.voce(id))
  assert.equal(b.avvisi.length, 1)
})

test('FREEDOM-UI trascinamento mouse e tocco, annullamento, smontaggio e ancore esterne', async t => {
  const b = await banco(t)
  b.collega()
  function trascina(da, a, pointerType, fine = 'pointerup') {
    const p = { pointerId: 7, clientX: 20, clientY: 40, button: 0, pointerType }
    b.punta(a)
    evento(da, 'pointerdown', p)
    p.clientY = 0
    evento(da, 'pointermove', p)
    if (fine === 'Escape') tasto(da, 'Escape')
    evento(da, fine === 'pointercancel' ? fine : 'pointerup', p)
  }
  trascina(b.voce(altro), b.voce(id), 'touch', 'Escape')
  trascina(b.voce(altro), b.voce(id), 'touch', 'pointercancel')
  trascina(b.voce(altro), b.q('#centro'), 'mouse')
  assert.deepEqual(b.richieste, [])
  trascina(b.voce(altro), b.voce(id), 'touch')
  await turno()
  assert.deepEqual(b.richieste[0][1], { revisioneOrdine, voce: altro, gruppo: 'group', primaDi: id })
  trascina(b.testa, b.strumenti, 'mouse')
  await turno()
  assert.deepEqual(b.richieste[1][1], { revisioneOrdine, voce: 'group', gruppo: 'sidebar', primaDi: 'tools' })
  b.ui.smontaGestione()
  tasto(b.voce(id), 'ArrowRight', true)
  assert.equal(b.richieste.length, 2)
})
