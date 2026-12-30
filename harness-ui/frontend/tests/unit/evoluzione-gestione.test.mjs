import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { clic, documento } from './aiuto-dom-blocchi.mjs'
import { creaEvoluzioneUi } from '../../src/components/evoluzione.js'
import { impostaLingua, linguaCorrenteDiT } from '../../src/components/lingua.js'
import { seminaGestione } from '../../../tests/aiuto/evoluzione-gestione-fixture.mjs'

const turno = () => new Promise(resolve => setImmediate(resolve))
const app = readFileSync(new URL('../../src/legacy/app.js', import.meta.url), 'utf8')
async function banco(t, opzioni = {}) {
  const d = documento()
  d.querySelector = s => d.body.querySelector(s)
  d.querySelectorAll = s => d.body.querySelectorAll(s)
  const prima = linguaCorrenteDiT()
  impostaLingua('it')
  globalThis.document = d
  t.after(() => { delete globalThis.document; impostaLingua(prima) })
  const nodo = (id, classe = '', padre = d.body) => {
    const n = d.createElement('div')
    n.id = id
    n.className = classe
    padre.append(n)
    return n
  }
  nodo('centro')
  const barra = nodo('barra', 'talos-sidebar')
  const brand = nodo('brand', 'talos-brand', barra)
  const azioni = nodo('azioni', 'talos-sidebar__actions', barra)
  const campo = d.createElement('input')
  azioni.append(campo)
  const aperture = []
  for (const id of ['notificationsBtn','telefoniRemoto','sessionsCollapseBtn']) {
    const n = nodo(id, '', brand)
    n.setAttribute('aria-label', id)
    n.click = () => aperture.push(id)
  }
  const gruppo = nodo('gruppoStrumenti', '', barra)
  const officina = nodo('officina', '', gruppo)
  officina.dataset.vaia = 'officina'
  nodo('nomeOfficina', 'talos-nav-item__label', officina).textContent = 'Officina strumenti'
  nodo('dottore', '', gruppo).dataset.vaia = 'doctor'
  nodo('sessioni', 'talos-sidebar__sessions', barra)
  const { api, riapri } = await seminaGestione(t, opzioni)
  const chiama = api()
  const views = [], richieste = [], invii = [], memoria = new Map()
  const dati = { views, richieste, invii, riavvio: () => api(riapri()), menu: null, nuova: 0, aperture }
  const esegui = async (url, corpo) => {
    richieste.push(url)
    if (corpo) invii.push([url, corpo])
    if (dati.ferma?.(url)) return dati.attesa.promise
    if (dati.guasto && corpo) throw new Error('prova')
    if (dati.codice && corpo) throw Object.assign(new Error(dati.codice), { code: dati.codice })
    if (dati.guastoBarra && url === '/api/v1/creazioni') throw new Error('elenco')
    const r = await chiama(url.slice('/api/v1/creazioni/'.length), corpo, {
      ...(opzioni.remoto && {daFinestraPC:false}),
      richiediRipresaCreazione: (richiesta, carta) => {
        dati.carta = { richiesta, carta }
        return { ok: true, risposta: new Promise(() => {}) }
      },
      differisciCreazione: (_, v) => ({ ok: v.requestId === 'consenso' }),
      pendenteCreazione: () => ({ requestId: 'consenso', azione: dati.carta?.carta }),
    })
    if (r.errore) throw new Error(r.errore.code)
    if (opzioni.destinazioneAssente && url.endsWith('creazioni/gestione'))
      r.dati.creazioni[0].postiEffettivi=[{tipo:'voce',luogo:'talos:ignoto'}]
    if (dati.altraImpronta && url.endsWith('creazioni/gestione')) r.dati.creazioni[0].impronta = 'superata'
    return r.dati
  }
  const ui = creaEvoluzioneUi({ apiGet: esegui, apiPost: esegui, views,
    toast: testo => { dati.avviso = testo; return d.createElement('div') },
    setView: vista => { for (const n of views) n.hidden = vista !== n.dataset.view },
    storage: { getItem: k => memoria.get(k), setItem: (k, v) => memoria.set(k, v) },
    apriMenuAzioni: opzioni => { dati.menu = opzioni; return { chiudi: () => { dati.menu = null } } },
    nellaChat: n => { d.body.append(n); return n },
    sessione: () => dati.chat,
    apriChat: id => { dati.chat = id; return !dati.rigiocata }, nuovaCreazione: () => dati.nuova++ })
  const q = d.querySelector, tutti = d.querySelectorAll
  await ui.avvia(false)
  assert.deepEqual(richieste, [])
  assert.equal(q('#schermoCreazione'), null)
  await ui.avvia(true)
  assert.ok(q('#gruppoStrumenti .evo-gestione-nav'), 'Creazioni assente da Strumenti')
  clic(q('.evo-gestione-nav'))
  await turno()
  return Object.assign(dati, { d, q, tutti, ui, gruppo })
}

test('SCREEN-A-01 DOM, ordine, totali, sprite, selezione, permessi, spegnimento runtime', async t => {
  const { q, tutti, gruppo, views, ui } = await banco(t)
  assert.deepEqual(gruppo.children.map(n => n.dataset.vaia), ['officina', 'doctor', 'creazione'])
  assert.equal(q('.evo-gestione-nav .talos-nav-item__count').textContent, '6')
  assert.equal(q('.evo-gestione-nav use').getAttribute('href'), '#i-segno')
  assert.equal(q('.evo-riga .evo-segno use').getAttribute('href'), '#i-segno')
  assert.equal(tutti('.evo-sprite').flatMap(n => n.querySelectorAll('#evo-segno,#i-segno')).length, 0)
  assert.equal(views[0], q('#centro #schermoCreazione.view-pane[data-view=creazione]'))
  assert.equal(views[0].hidden, false)
  assert.equal(q('.evo-barra__testa .evo-tutte').textContent, 'Tutte')
  assert.equal(tutti('.talos-sidebar .evo-barra__apri .evo-segno').length, 3)
  assert.deepEqual(tutti('.evo-chip').map(n => n.textContent), ['Tutte 6', 'Accese 3', 'Da attivare 1', 'Spente 1', 'Archiviate 1'])
  assert.deepEqual(tutti('.evo-riga .evo-pill').map(n => n.textContent),
    ['Accesa', 'Accesa · in prova 2 di 3', 'Tornata alla v4 da sola', 'Da attivare', 'Spenta', 'Archiviata'])
  assert.deepEqual(tutti('.evo-riga .evo-ic use').map(n => n.getAttribute('href')),
    ['rocket','coin','train','server','book','grid'].map(i => '#evo-' + i))
  assert.equal(tutti('.evo-riga .evo-segno').length, 6)
  assert.equal(q('.evo-riga.sel').dataset.id, 'crz_deploy01')
  assert.equal(q('.evo-lato h3').textContent, 'Deploy')
  assert.equal(tutti('.evo-ver .evo-v').length, 3)
  assert.match(q('.evo-dl').textContent, /Crea note/u)
  await ui.avvia(false)
  assert.equal(views.length, 0)
  assert.equal(tutti('.evo-barra,.evo-gestione-nav,#schermoCreazione,#evo-segno').length, 0)
})

test('SCREEN-A-01 FE-058 la voce Officina del bozzetto segue la lingua solo in Creazioni', async t => {
  const { q, ui } = await banco(t)
  assert.equal(q('#officina .evo-officina').textContent, 'Officina strumenti')
  impostaLingua('en')
  ui.ritraduci()
  await turno()
  assert.equal(q('#officina .evo-officina').textContent, 'Tool Forge')
  await ui.avvia(false)
  assert.equal(q('#officina').textContent, 'Officina strumenti')
})

test('UNDO-BARRA-01 la voce nella barra torna e rimette tramite la gestione autenticata', async t => {
  const b = await banco(t)
  for (const n of [2,3]) {
    clic(b.q('[data-creazione="crz_deploy01"] .evo-barra__menu'))
    b.menu.voci[0].azione()
    await turno()
    assert.equal(b.invii.at(-1)?.[0],'/api/v1/creazioni/crz_deploy01/gestione/torna')
    assert.equal(b.invii.at(-1)[1].destinazione.versione,n)
    assert.equal(b.q('.evo-versioni .evo-v.on b').textContent,'v'+n)
  }
})

test('SCREEN-A-01 dopo il ritorno automatico la v4 corrente precede la v5 in quarantena', async t => {
  const { q, tutti } = await banco(t)
  clic(q('[data-id="crz_treni001"] .evo-apri'))
  await turno()
  assert.deepEqual(tutti('.evo-ver .evo-v b').map(n => n.textContent), ['v4', 'v5', 'v3', 'v2', 'v1'])
  assert.equal(q('.evo-ver .evo-v.on b').textContent, 'v4')
})

test('SCREEN-A-01 «Torna a questa» manca anche su una versione già approvata se è IN_QUARANTENA', async t => {
  const { q, tutti } = await banco(t)
  clic(q('[data-id="crz_treni001"] .evo-apri'))
  await turno()
  const versione = nome => tutti('.evo-ver .evo-v').find(n => n.querySelector('b').textContent === nome)
  assert.equal(versione('v5').querySelector('.evo-pill').textContent, 'Guasta')
  assert.deepEqual(versione('v5').querySelectorAll('button').map(n => n.textContent), [])
  assert.equal(versione('v3').querySelector('button').textContent, 'Torna a questa')
})

test('SCREEN-A-01 Rete mostra il dominio consentito e distingue una creazione senza rete', async t => {
  const { q, tutti } = await banco(t, { schermo: true })
  const rete = () => {
    const indice = tutti('.evo-lato .evo-dl dt').findIndex(n => n.textContent === 'Rete')
    assert.ok(indice >= 0, 'riga Rete assente')
    return tutti('.evo-lato .evo-dl dd')[indice].textContent
  }
  assert.equal(rete(), 'Solo https://api.example.com')
  clic(q('[data-id="crz_spese001"] .evo-apri'))
  await turno()
  assert.equal(rete(), 'Nessuna')
})

test('SCREEN-A-01 it/en, ricerca combinata e zero risultati, Escape riporta il fuoco', async t => {
  const { q, tutti, ui, d } = await banco(t)
  clic(tutti('.evo-chip')[1])
  await turno()
  const cerca = q('.evo-cerca')
  cerca.value = 'SpEsE'
  cerca.dispatchEvent(new Event('input'))
  await turno()
  assert.equal(tutti('.evo-riga').length, 1)
  assert.equal(q('.evo-lato h3').textContent, 'Spese del mese')
  impostaLingua('en')
  ui.ritraduci()
  await turno()
  assert.equal(q('.evo-cerca').value, 'SpEsE')
  assert.equal(q('.evo-bp h2').textContent, 'Creations')
  assert.equal(q('.evo-chip').textContent, 'All 6')
  q('.evo-lato').dispatchEvent(Object.assign(new Event('keydown', { bubbles: true }), { key: 'Escape' }))
  assert.ok(!q('.evo-lato'), 'Escape chiude il dettaglio')
  assert.equal(d.activeElement, q('.evo-apri'))
  q('.evo-cerca').value = 'Server'
  q('.evo-cerca').dispatchEvent(new Event('input'))
  await turno()
  assert.equal(tutti('.evo-riga,.evo-lato').length, 0)
  assert.match(q('.evo-stato-vuoto').textContent, /No creations found/u)
  clic(q('.evo-stato-vuoto button'))
  await turno()
  assert.equal(tutti('.evo-riga').length, 3)
})

test('SCREEN-A-01 vuota, richiesta dal compositore e movimento ridotto', async t => {
  const b = await banco(t, { vuota: true })
  assert.match(b.q('.evo-stato-vuoto').textContent, /Ancora nessuna creazione/u)
  clic(b.q('.evo-stato-vuoto .evo-pri'))
  assert.equal(b.nuova, 1)
  const css = readFileSync(new URL('../../src/styles/evoluzione-gestione.css', import.meta.url), 'utf8')
  assert.match(css, /prefers-reduced-motion:\s*reduce[\s\S]*transition:\s*none/u)
})

test('SCREEN-A-01 menu contestuale, spegni, riaccendi, archivio, ripristino spento e riavvio', async t => {
  const b = await banco(t)
  const { q, tutti, invii } = b
  q('.evo-riga').dispatchEvent(new Event('contextmenu', { bubbles: true }))
  assert.ok(b.menu.voci.some(x => x.etichetta === 'Archivia'))
  b.guasto = true
  clic(q('.evo-switch'))
  await turno()
  assert.equal(q('.evo-switch').getAttribute('aria-checked'), 'true')
  b.guasto = false
  clic(q('.evo-riprova'))
  await turno()
  assert.equal(q('.evo-switch').getAttribute('aria-checked'), 'false')
  assert.equal(tutti('.talos-sidebar .evo-barra__apri').length, 2)
  clic(q('.evo-switch'))
  await turno()
  assert.equal(q('.evo-switch').getAttribute('aria-checked'), 'true')
  clic(q('.evo-lato-piede .evo-archivia'))
  await turno()
  assert.equal(q('.evo-switch'), null)
  assert.equal(q('.evo-ripristina').textContent, "Ripristina dall'archivio")
  clic(q('.evo-lato .evo-altro'))
  const eliminazione = b.menu.voci.find(v => v.etichetta === 'Elimina per sempre')
  assert.ok(!eliminazione.indisponibile && eliminazione.azione)
  clic(q('.evo-ripristina'))
  await turno()
  assert.equal(q('.evo-chip[aria-pressed=true]').textContent, 'Spente 2')
  assert.equal(q('.evo-switch'), null)
  assert.ok(q('.evo-riprendi'))
  assert.equal(tutti('.evo-ver .evo-v').length, 3)
  assert.deepEqual(invii.map(([url]) => url.split('/').at(-1)), ['spegni','spegni','riaccendi','archivia','ripristina'])
  for (const [, target] of invii) assert.deepEqual(Object.keys(target).sort(), ['impronta','revisione','versione'])
  const c = (await b.riavvio()('crz_deploy01/gestione')).dati.creazione
  assert.deepEqual([c.statoVisibile, c.puoRiaccendere, c.puoRiprendere], ['SPENTA', false, true])
})

test('SCREEN-A-01 risposta tardiva e selezione per identità', async t => {
  const b = await banco(t)
  b.attesa = Promise.withResolvers()
  b.ferma = url => url.endsWith('crz_spese001/gestione')
  clic(b.tutti('.evo-apri')[1])
  clic(b.tutti('.evo-apri')[2])
  await turno()
  assert.equal(b.q('.evo-lato h3').textContent, 'Orari treni')
  b.attesa.resolve((await b.riavvio()('crz_spese001/gestione')).dati)
  await turno()
  assert.equal(b.q('.evo-lato h3').textContent, 'Orari treni')
  assert.equal(b.q('.evo-riga.sel').dataset.id, 'crz_treni001')
})

test('SCREEN-A-01 risposta tardiva del filtro Accese dopo Archiviate', async t => {
  const b = await banco(t)
  b.attesa = Promise.withResolvers()
  b.ferma = url => url.endsWith('gestione?filtro=accese')
  clic(b.tutti('.evo-chip')[1])
  clic(b.tutti('.evo-chip').at(-1))
  await turno()
  assert.ok(b.richieste.some(b.ferma))
  assert.equal(b.q('.evo-lato h3').textContent, 'Diario palestra')
  const ritardo = await b.riavvio()('gestione?filtro=accese')
  assert.equal(ritardo.dati.creazioni.length, 3)
  b.attesa.resolve(ritardo.dati)
  await turno()
  assert.equal(b.tutti('.evo-riga').length, 1)
  assert.equal(b.q('.evo-riga.sel').dataset.id, 'crz_diario01')
  assert.equal(b.tutti('.evo-chip').at(-1).getAttribute('aria-pressed'), 'true')
})

test('CARD-LIVE-01 ripresa nel pannello, identità verificata, esito unico e interruttore', async t => {
  const b = await banco(t)
  clic(b.tutti('.evo-apri')[3])
  await turno()
  clic(b.q('.evo-riprendi'))
  await turno()
  const ancora = b.ui.carta('consenso', b.carta.carta, 'mia')
  await turno()
  assert.equal(b.tutti('#schermoCreazione .evo-revisione .evo-dichiarazioni [data-riga]').length,11)
  assert.equal(b.q('.evo-revisione .evo-carta__attiva').disabled,true)
  assert.equal(b.q('.evo-revisione .evo-carta').dataset.requestId, 'consenso')
  assert.equal(b.q('.evo-revisione .evo-anteprima h2').textContent, 'Server di casa')
  assert.equal(b.tutti('.evo-barra__voce[data-creazione=crz_server01]').length,1)
  clic(b.q('.evo-revisione .evo-carta__no'))
  await turno()
  assert.deepEqual(b.invii.map(([url]) => url.split('/').at(-1)), ['riprendi','non-ora'])
  ancora._fermaAttivazione()
  assert.equal(b.q('.evo-revisione'), null)
  await b.ui.avvia(false)
  assert.equal(b.q('.evo-gestione'), null)
})

test('CARD-LIVE-02 la risposta tardiva non riapre una carta risolta', async t => {
  const b = await banco(t)
  clic(b.tutti('.evo-apri')[3])
  await turno()
  clic(b.q('.evo-riprendi'))
  await turno()
  const attesa = Promise.withResolvers()
  b.attesa = attesa
  b.ferma = url => url.endsWith('/gestione/carta/1')
  const n = b.ui.carta('consenso', b.carta.carta, 'mia')
  await turno()
  assert.ok(b.richieste.some(b.ferma))
  n._fermaAttivazione()
  attesa.resolve((await b.riavvio()('crz_server01/gestione/carta/1')).dati)
  await turno()
  assert.equal(b.q('.evo-revisione'),null)
  assert.equal(b.invii.length,1)
})

test('UNDO-LIVE-01 dalla gestione a v1 e ritorno a v3 senza approvazione né aperture spurie', async t => {
  const b = await banco(t)
  clic(b.tutti('.evo-ver .evo-v').at(-1).querySelector('button'))
  await turno()
  assert.equal(b.q('.evo-versioni-vista .evo-v.on b').textContent, 'v1')
  clic(b.q('.evo-versioni-vista .evo-striscia button'))
  await turno()
  assert.equal(b.q('.evo-versioni-vista .evo-v.on b').textContent, 'v3')
  assert.deepEqual(b.invii.map(([url]) => url.split('/').at(-1)), ['torna','torna'])
  clic(b.q('.evo-gestione-nav'))
  await turno()
  assert.equal(b.q('.evo-versioni-vista'),null)
  clic(b.q('.evo-barra__apri'))
  await turno()
  b.ui.ritraduci()
  await turno()
  assert.equal(b.invii.filter(([url]) => url.endsWith('/uso')).length,1)
})

test('SCREEN-A-01 ripresa e Non ora sulla sola versione richiesta, nessun sì implicito', async t => {
  const b = await banco(t)
  clic(b.tutti('.evo-apri')[3])
  await turno()
  clic(b.q('.evo-riprendi'))
  await turno()
  assert.equal(b.chat, 'mia')
  const { carta } = b.carta
  assert.equal(carta.idCreazione, 'crz_server01')
  assert.equal(carta.soloSuQuestoPC, true)
  const n = b.ui.carta('consenso', carta, 'mia')
  clic(n.querySelector('.evo-carta__no'))
  await turno()
  assert.deepEqual(b.invii.map(([url]) => url.split('/').at(-1)), ['riprendi','non-ora'])
  assert.equal(b.invii[1][1].requestId, 'consenso')
  const { creazione } = (await b.riavvio()('crz_server01/gestione')).dati
  assert.equal(creazione.versioni[0].statoVersione, 'IN_ATTESA')
  assert.equal(creazione.attiva, null)
  assert.equal(creazione.puoRiprendere, true)
})

test('SCREEN-A-01 telefono, Indietro conserva la selezione, nessuna accensione dal telefono', async t => {
  globalThis.matchMedia = () => ({ matches: true, addEventListener() {}, removeEventListener() {} })
  t.after(() => { delete globalThis.matchMedia })
  const b = await banco(t)
  assert.equal(b.q('.evo-lato'), null)
  clic(b.tutti('.evo-apri')[4])
  await turno()
  assert.equal(b.q('.evo-main').hidden, true)
  assert.equal(b.q('.evo-switch').getAttribute('aria-disabled'), 'true')
  clic(b.q('.evo-switch'))
  assert.deepEqual(b.invii, [])
  clic(b.q('.evo-indietro'))
  assert.equal(b.q('.evo-main').hidden, false)
  assert.equal(b.d.activeElement, b.tutti('.evo-apri')[4])
  clic(b.tutti('.evo-apri')[5])
  await turno()
  assert.equal(b.q('.evo-switch'), null)
  assert.equal(b.tutti('.evo-v').length, 6)
  clic(b.q('.evo-ripristina'))
  await turno()
  assert.equal(b.q('.evo-lato').dataset.stato, 'SPENTA')
  assert.equal(b.q('.evo-switch,.evo-riprendi'), null)
  assert.equal(b.tutti('.evo-v').length, 6)
})

test('SCREEN-A-01 Tutte riapre una sola vista dopo un aggiornamento in secondo piano', async t => {
  const b = await banco(t)
  clic(b.tutti('.evo-chip')[2])
  await turno()
  assert.equal(b.tutti('.evo-riga').length, 1)
  b.views[0].hidden = true
  await b.ui.avvia(true)
  clic(b.q('.evo-tutte'))
  await turno()
  assert.equal(b.views.length, 1)
  assert.equal(b.tutti('.evo-lato').length, 1)
  assert.equal(b.tutti('.evo-gestione-nav').length, 1)
  assert.equal(b.tutti('.evo-riga').length, 6)
})

test('SCREEN-A-01 la ripresa aspetta la diretta della sola sessione di origine', async t => {
  const b = await banco(t)
  b.rigiocata = true
  clic(b.tutti('.evo-apri')[3])
  await turno()
  clic(b.q('.evo-riprendi'))
  await turno()
  assert.equal(b.chat, 'mia')
  assert.equal(b.invii.length, 0)
  const fine = { type: 'CUSTOM', name: 'talos.fine-rigiocata' }
  b.ui.evento(fine, true)
  b.ui.evento(fine, true)
  await turno()
  assert.deepEqual(b.invii.map(([url]) => url.split('/').at(-1)), ['riprendi'])
  const storico = b.ui.carta('passata', b.carta.carta, 'mia', true)
  assert.ok(!storico.querySelector('.evo-carta__no'))
})

test('SCREEN-A-01 riapertura immediata dopo Non ora, nessun comando della vecchia revisione', async t => {
  const b = await banco(t)
  clic(b.tutti('.evo-apri')[3])
  await turno()
  clic(b.q('.evo-riprendi'))
  await turno()
  b.views[0].hidden = true
  const carta = b.ui.carta('consenso', b.carta.carta, 'mia')
  clic(carta.querySelector('.evo-carta__no'))
  await turno()
  b.attesa = Promise.withResolvers()
  b.ferma = url => url.endsWith('creazioni/gestione')
  clic(b.q('.evo-tutte'))
  assert.ok(!b.q('.evo-riprendi'))
  assert.ok(!b.q('.evo-riga'))
  b.attesa.resolve((await b.riavvio()('gestione')).dati)
  await turno()
  assert.equal(b.q('.evo-lato h3').textContent, 'Server di casa')
  clic(b.q('.evo-riprendi'))
  await turno()
  assert.equal(b.invii.length, 3)
  assert.notEqual(b.invii[0][1].revisione, b.invii[2][1].revisione)
})

for (const causa of ['cambio chat','spegnimento']) test('SCREEN-A-01 ripresa annullata per ' + causa, async t => {
  const b = await banco(t)
  b.rigiocata = true
  clic(b.tutti('.evo-apri')[3])
  await turno()
  clic(b.q('.evo-riprendi'))
  if (causa === 'cambio chat') b.chat = 'altra'
  else await b.ui.avvia(false)
  b.ui.evento({ type: 'CUSTOM', name: 'talos.fine-rigiocata' }, true)
  await turno()
  assert.equal(b.invii.length, 0)
})

function bancoMenu(classe) {
  const d = documento()
  // Node 24.18 ignora il booleano true nella rimozione in cattura. Nel DOM le due forme sono equivalenti.
  d.removeEventListener = (tipo, fn, opzioni) => EventTarget.prototype.removeEventListener.call(
    d, tipo, fn, typeof opzioni === 'boolean' ? { capture: opzioni } : opzioni)
  d.querySelector = s => d.body.querySelector(s)
  d.body.appendChild = n => d.body.append(n)
  const codice = app.slice(app.indexOf('function apriMenuAzioni({'), app.indexOf('return { chiudi: chiudiMenu };')) + 'return { chiudi: chiudiMenu }; }'
  const timer = []
  const apri = runInNewContext('(' + codice + ')', { document: d, window: { innerWidth: 1280, setTimeout: f => timer.push(f) } })
  const ancoraEl = d.createElement('button')
  ancoraEl.getBoundingClientRect = () => ({ bottom: 10, left: 10 })
  const crea = d.createElement.bind(d)
  d.createElement = tag => Object.assign(crea(tag), { getBoundingClientRect: () => ({ width: 40 }) })
  d.body.append(ancoraEl)
  apri({ voci: [], classe, posizionamento: { ancoraEl } })
  return { d, ancoraEl, scade: () => timer.forEach(f => f()),
    escape: () => d.dispatchEvent(Object.assign(new Event('keydown', { cancelable: true }), { key: 'Escape' })) }
}

test('SCREEN-A-01 Escape immediato nel menu prima del timer del click', () => {
  const { d, ancoraEl, escape, scade } = bancoMenu('evo-menu')
  assert.equal(escape(), false)
  scade()
  assert.equal(escape(), true, 'il timer non riattacca il menu già chiuso')
  assert.equal(d.querySelector('.evo-menu'), null)
  assert.ok(d.activeElement === ancoraEl)
})

test('SCREEN-A-01 OFF i menu ordinari ascoltano Escape solo dopo il timer come in 091965193', () => {
  const { d, ancoraEl, escape, scade } = bancoMenu('menu-sessioni')
  assert.equal(escape(), true)
  assert.ok(d.querySelector('.menu-sessioni'))
  scade()
  assert.equal(escape(), false)
  assert.equal(d.querySelector('.menu-sessioni'), null)
  assert.equal(d.activeElement, ancoraEl)
})

test('SCREEN-A-01 OFF impronta della barra sessioni identica a 091965193', () => {
  const inizio = app.indexOf('const fissate = sessioniFissate();', app.indexOf('async function leggiElencoSessioniReali('))
  const codice = app.slice(inizio, app.indexOf('if (soloSeCambia && impronta === improntaBarraSessioni)', inizio))
  const impronta = runInNewContext(codice + 'impronta', {
    evoluzioneUiViva: null, sessioniFissate: () => new Set(['a']), elenco: [{ id: 'a' }],
    state: { realSession: { id: 'a' }, sessionSelection: { active: false } },
    pendente: [], sessioneASchermo: () => 'a',
  })
  assert.equal(impronta, '[["a"],[{"id":"a"}],"a",null,0,"a"]')
})

test('SCREEN-A-01 il banco non inizializza storage o service worker nel sandbox', () => {
  const spec = readFileSync(new URL('../parity/evoluzione-schermo-a.spec.mjs', import.meta.url), 'utf8')
  const inizializza = spec.split('page.addInitScript(')[1].split('}, { tema, lingua })')[0] + '}'
  const window = { top: {} }
  const callback = runInNewContext('(' + inizializza + ')', { window })
  assert.doesNotThrow(() => callback({}))
  const config = readFileSync(new URL('../../playwright.evoluzione-schermo.config.mjs', import.meta.url), 'utf8')
  assert.ok(!config.includes("serviceWorkers: 'block'"))
})

test('SCREEN-A-01 icone in barra dalla stessa impronta del documento', async t => {
  const b = await banco(t)
  assert.equal(b.tutti('.evo-barra__apri .evo-barra__segno .evo-segno').length, 3)
  assert.equal(b.q('.evo-nuova-sessione .evo-tronca').textContent, 'Nuova sessione')
  assert.deepEqual(b.tutti('.talos-sidebar .evo-barra__apri').map(n => n.querySelector('use').getAttribute('href')),
    ['#evo-rocket','#evo-coin','#evo-train'])
  b.altraImpronta = true
  await b.ui.avvia(true)
  assert.equal(b.q('.talos-sidebar .evo-barra__apri use').getAttribute('href'), '#evo-grid')
})

test('SCREEN-A-01 barra compatta, menu della T, ricerca, notifiche e dispositivi', async t => {
  const b = await banco(t)
  const logo = b.q('.talos-brand .evo-logo')
  assert.equal(logo.textContent, 'T')
  clic(logo)
  assert.equal(b.menu.posizionamento.ancoraEl, logo)
  b.menu.voci[0].azione()
  assert.ok(b.d.activeElement === b.q('.talos-sidebar__actions input'))
  for (const id of ['notificationsBtn','telefoniRemoto']) b.menu.voci.find(v => v.etichetta === id).azione()
  assert.deepEqual(b.aperture, ['notificationsBtn','telefoniRemoto'])
  await b.ui.avvia(false)
  assert.ok(!b.q('.evo-logo'))
})

test('SCREEN-A-01 dopo lo spegnimento rilegge lo stato anche se fallisce la barra', async t => {
  const b = await banco(t)
  b.guastoBarra = true
  b.q('.evo-switch').focus()
  clic(b.q('.evo-switch'))
  await turno()
  assert.equal(b.q('.evo-switch').getAttribute('aria-checked'), 'false')
  assert.equal(b.tutti('.evo-chip')[3].textContent, 'Spente 2')
  assert.ok(b.d.activeElement === b.q('.evo-switch'), 'focus sul nuovo interruttore')
})

test('SCREEN-A-01 telefono, archivio con ultimo uso e storico, allineamenti della barra e del vuoto', async t => {
  globalThis.matchMedia = () => ({ matches: true, addEventListener() {}, removeEventListener() {} })
  t.after(() => { delete globalThis.matchMedia })
  const b = await banco(t)
  clic(b.tutti('.evo-apri')[5])
  await turno()
  assert.equal(b.tutti('.evo-dl dd')[1].textContent, '2 nov')
  assert.equal(b.q('.evo-v .evo-q').textContent, 'usata 2 nov')
  assert.equal(b.tutti('.evo-v .evo-q').at(-1).textContent, 'la prima')
  assert.equal(b.q('.evo-archivio p b').textContent, 'spenta')
  const css = readFileSync(new URL('../../src/styles/evoluzione-gestione.css', import.meta.url), 'utf8')
  assert.ok(css.includes('.workspace-home-link { margin:0;'))
  assert.ok(css.includes('.evo-card.evo-archivio'))
  assert.ok(!css.includes('.evo-vuota .evo-corpo'))
})

test('SCREEN-A-01 sessioni compatte, calendario locale, singolare e conteggi della conversazione', async () => {
  const { sintesiSessione } = await import('../../src/components/evoluzione-gestione.js')
  const adesso = new Date(2026, 11, 14, 13, 15)
  const riga = (giorno, giri) => sintesiSessione({
    avviataAlle: new Date(2026, 11, giorno, 22).toISOString(),
    usageSessione: { giri }, usage: { giri: 1 },
  }, adesso)
  const prima = linguaCorrenteDiT()
  try {
    impostaLingua('it')
    assert.equal(riga(13, 32), 'ieri · 32 giri')
    assert.equal(riga(14, 6), 'oggi · 6 giri')
    assert.equal(riga(7, 4), 'lun · 4 giri')
    assert.equal(riga(14, 1), 'oggi · 1 giro')
    assert.equal(sintesiSessione({}, adesso), '')
    impostaLingua('en')
    assert.equal(riga(13, 32), 'yesterday · 32 turns')
    assert.equal(riga(14, 1), 'today · 1 turn')
  } finally { impostaLingua(prima) }
})

test('SCREEN-A-01 registro ripristinabile con le sessioni storiche del bozzetto', async t => {
  const { mkdtempSync } = await import('node:fs')
  const { join } = await import('node:path')
  const { tmpdir } = await import('node:os')
  const { rimuoviCartellaDiProva } = await import('../../../tests/aiuto/rimuovi-cartella-di-prova.mjs')
  const { createSessionRegistry } = await import('../../../src/session-registry.mjs')
  const { seminaSessioniSchermo } = await import('../../../tests/aiuto/evoluzione-gestione-fixture.mjs')
  const cartellaStore = mkdtempSync(join(tmpdir(), 'talos-p4-sessioni-'))
  t.after(() => rimuoviCartellaDiProva(cartellaStore))
  seminaSessioniSchermo(cartellaStore)
  const registro = createSessionRegistry({ cartellaStore, guardaWorkspaceFn: () => () => {} })
  t.after(() => registro.chiudi?.())
  await registro.ripristina()
  const righe = registro.elenca()
  assert.equal(righe.length, 68)
  assert.deepEqual(righe.slice(0, 3).map(s => [s.nome, s.usageSessione?.giri, s.conclusa]),
    [['Rata del mutuo', 6, true], ['NAS di casa', 11, true], ['Spesa settimanale', 4, true]])
})

test('SCREEN-A-01 dati illustrativi vincolati alle versioni seminate, senza nuovi permessi operativi', async t => {
  const { descrizioniSchermo } = await import('../../../tests/aiuto/evoluzione-gestione-fixture.mjs')
  const { servizio, politicaOra } = await seminaGestione(t, { schermo: true })
  const dettaglio = id => servizio.gestione.dettaglio(id, politicaOra).creazione
  const deploy = dettaglio('crz_deploy01'), diario = dettaglio('crz_diario01')
  assert.deepEqual(deploy.capacita.legge.map(v => v.capacita), ['tasks.list','web.get'])
  assert.deepEqual(deploy.capacita.rete, ['https://api.example.com'])
  assert.deepEqual(deploy.capacita.fa, [])
  assert.deepEqual(diario.capacita, { legge: [], fa: [], rete: [] })
  const descrivi = descrizioniSchermo(deploy, diario)
  assert.equal(descrivi(deploy).capacita.fa[0].capacita, 'demo.restart')
  assert.equal(descrivi(diario).capacita.legge[0].capacita, 'demo.workouts')
  const altra = { ...deploy, impronta: 'diversa' }
  assert.equal(descrivi(altra), altra)
  assert.deepEqual(dettaglio(deploy.id).capacita.fa, [])
})

test('CARD-DEFER-R2 Non ora mette in evidenza la bozza e torna al primo dettaglio attivo', async t => {
  const b = await banco(t)
  clic(b.tutti('.evo-apri')[3])
  await turno()
  clic(b.q('.evo-riprendi'))
  await turno()
  b.ui.carta('consenso', b.carta.carta, 'mia')
  await turno()
  clic(b.q('.evo-revisione .evo-carta__no'))
  await turno()
  assert.equal(b.q('.evo-riga.sel').dataset.id,'crz_server01')
  assert.equal(b.q('.evo-lato h3').textContent,'Deploy')
  clic(b.q('.evo-riga.sel .evo-apri'))
  await turno()
  assert.equal(b.q('.evo-lato h3').textContent,'Server di casa')
  assert.ok(b.q('.evo-lato .evo-riprendi'))
})

test('FRAME-R2 un comando illustrativo spiega il limite senza eseguire azioni', async t => {
  const b = await banco(t,{schermo:true, pacco:7})
  clic(b.q('[data-creazione="crz_deploy01"] .evo-barra__apri'))
  await turno()
  const n = b.q('.evo-tabella button')
  assert.equal(!!n.disabled,false)
  clic(n)
  assert.ok(b.q('.evo-corpo [role=status]')?.textContent)
  assert.ok(!b.invii.some(([url]) => url.endsWith('/azioni')))
})

test('PLACEMENT-LIVE voce personalizzata, passaggio nel gruppo Lavoro e rimontaggio', async t => {
  const b = await banco(t)
  const lavoro = document.createElement('div')
  lavoro.id = 'gruppoLavoro'
  b.gruppo.before(lavoro)
  const nome = b.q('.evo-coppia input')
  assert.equal(!!nome.disabled,false)
  nome.value = 'Rilasci 🟢'
  nome.dispatchEvent(new Event('change'))
  await turno()
  const dove = b.q('.evo-lato select')
  dove.value = 'workspace'
  dove.dispatchEvent(new Event('change'))
  await turno()
  await b.ui.avvia(true)
  const voce = b.q('#gruppoLavoro [data-creazione="crz_deploy01"] .evo-barra__apri')
  assert.ok(voce?.querySelector('.evo-segno'))
  assert.match(voce.textContent,/Rilasci 🟢/u)
  assert.ok(!b.q('.evo-barra [data-creazione="crz_deploy01"]'))
  assert.equal(b.invii.length,2)
  await b.ui.avvia(false)
  assert.ok(!lavoro.querySelector('.evo-barra__voce'))
})

test('PLACEMENT-HOST Home e chat restano distinte e spariscono al rilascio del controller', async t => {
  const b = await banco(t)
  const { collegaSuperfici } = await import('../../src/components/evoluzione-ospiti.js')
  const home = document.createElement('section')
  home.id = 'schermoHome'
  const chat = document.createElement('div')
  chat.id = 'conversation'
  const domanda = document.createElement('div')
  domanda.className = 'talos-message--user'
  domanda.dataset.giro = 'm1'
  domanda.dataset.giroDi = 's1'
  chat.append(domanda)
  document.body.append(home,chat)
  let sessione = 's2'
  const host = collegaSuperfici({sessione:()=>sessione,disegnaComponenti:()=>document.createElement('p')})
  const c = { id:'crz_mia0001',nome:'Piano',impronta:'a',versione:1,statoVisibile:'ACCESA',
    richiesta:{sessionId:'s1',messageId:'m1'},postiEffettivi:[{tipo:'home'},{tipo:'chat'}],
    documento:{createSurface:{components:[{id:'root',component:'Pagina',titolo:'Piano'}]}} }
  host.aggiorna([c])
  assert.equal(home.querySelectorAll('.evo-riquadro').length,1)
  assert.equal(chat.querySelectorAll('.evo-riquadro').length,0)
  sessione = 's1'
  host.aggiorna([c])
  assert.equal(chat.querySelectorAll('.evo-riquadro').length,1)
  host.smonta()
  assert.equal(b.tutti('.evo-riquadro').length,0)
})

test('SETTINGS-R5 · il controllo delle sessioni non anticipa la fine della riattivazione',async t=>{
  const b=await banco(t)
  await b.ui.avvia(true,false)
  assert.ok(b.q('.evo-barra__spente'))
  let letture=0
  b.attesa=Promise.withResolvers()
  b.ferma=url=>url==='/api/v1/creazioni' && ++letture===2
  const salvataggio=b.ui.avvia(true,true)
  // La lettura delle sessioni vede già il nuovo stato del server mentre
  // le versioni da mostrare nella barra sono ancora in caricamento.
  assert.equal(b.ui.sospese(),false)
  assert.equal(b.ui.attiva(),false)
  const controllo=b.ui.avvia(true,true)
  try {
    await salvataggio
    assert.equal(b.tutti('.talos-sidebar .evo-barra__apri').length,3)
    assert.equal(b.q('.evo-barra__spente'),null)
    assert.equal(letture,1)
  } finally {
    b.attesa.resolve({creazioni:[]})
    await controllo
  }
  await b.ui.avvia(true,true)
  assert.equal(letture,2,'una richiesta successiva rilegge il catalogo')
})

test('SETTINGS-R5 · spegnere durante la ripresa invalida la lettura anche se si riaccende subito',async t=>{
  const b=await banco(t)
  await b.ui.avvia(true,false)
  b.attesa=Promise.withResolvers()
  b.ferma=url=>url==='/api/v1/creazioni'
  const vecchia=b.ui.avvia(true,true)
  await b.ui.avvia(true,false)
  assert.ok(b.q('.evo-barra__spente'))
  b.ferma=null
  const nuova=b.ui.avvia(true,true)
  b.attesa.resolve({creazioni:[]})
  await Promise.all([vecchia,nuova])
  assert.equal(b.tutti('.talos-sidebar .evo-barra__apri').length,3)
  assert.equal(b.q('.evo-barra__spente'),null)
})

test('SETTINGS-EXTENSION-01 la sospensione personale conserva il recupero senza superfici né nuove letture',async t=>{
  const b=await banco(t)
  const prima=b.richieste.length
  await b.ui.avvia(true,false)
  assert.equal(b.richieste.length,prima)
  assert.equal(b.tutti('.evo-barra__apri').length,0)
  assert.equal(b.tutti('.evo-riquadro').length,0)
  assert.ok(b.q('.evo-barra__spente'))
  assert.ok(b.q('.evo-gestione-nav'))
  assert.equal(b.q('.evo-gestione-nav .talos-nav-item__count')?.textContent,'6','le sei creazioni sono ancora presenti')
  await b.ui.avvia(true,true)
  assert.ok(b.tutti('.evo-barra__apri').length>0)
  assert.equal(b.q('.evo-barra__spente'),null)
  await b.ui.avvia(false)
  assert.equal(b.q('.evo-gestione-nav'),null)
})


test('PLACEMENT-PC-ONLY-USE la lettura da telefono non invia il comando uso riservato al PC',async t=>{
  const b=await banco(t,{schermo:true,pacco:7,remoto:true})
  clic(b.q('[data-creazione="crz_deploy01"] .evo-barra__apri'))
  await turno()
  assert.ok(b.q('.evo-tabella'))
  assert.ok(!b.invii.some(([url])=>url.endsWith('/uso')))
})

test('PLACEMENT-MISSING-01 nessuna voce di ripiego per una destinazione assente',async t=>{
  const b=await banco(t,{destinazioneAssente:true})
  assert.equal(b.q('[data-creazione="crz_deploy01"] .evo-barra__apri'),null)
  assert.ok(b.avviso)
})
test('PLACEMENT-FRAME-01 la testata Home usa il vero menu e viene smontata',async t=>{
  const b=await banco(t)
  const {collegaSuperfici}=await import('../../src/components/evoluzione-ospiti.js')
  const home=document.createElement('section')
  home.id='schermoHome'
  const hero=document.createElement('header')
  hero.className='workspace-home__hero'
  const colonne=document.createElement('div')
  colonne.className='workspace-home__columns'
  home.append(hero,colonne)
  b.d.body.append(home)
  let aperture=0
  const host=collegaSuperfici({telefono:()=>true,apriCassetto:()=>aperture++,disegnaComponenti:()=>document.createElement('p')})
  host.aggiorna([{id:'crz_mia0001',nome:'Piano',impronta:'a',versione:1,statoVisibile:'ACCESA',
    postiEffettivi:[{tipo:'home'}],documento:{createSurface:{components:[{id:'root',component:'Pagina',titolo:'Piano'}]}}}])
  assert.ok(b.q('.evo-testa-home button'))
  clic(b.q('.evo-testa-home button'))
  assert.equal(aperture,1)
  host.smonta()
  assert.equal(b.q('.evo-testa-home'),null)
})

test('PARITY-MARKS-01 · confronta in ordine sia i segni della barra sia quelli della pagina visibile', async t => {
  const { struttura } = await import('../parity/evoluzione-confronto-58.mjs')
  const prima = globalThis.document
  t.after(() => { if (prima === undefined) delete globalThis.document; else globalThis.document = prima })
  const segno = (x, visibile = true) => ({
    getBoundingClientRect: () => ({ x, y: 10, width: 12, height: 12 }),
    getClientRects: () => visibile ? [{}] : [],
    matches: () => false, contains: () => true, querySelectorAll: () => [], innerText: '',
  })
  const barra = segno(201), nascosto = segno(350, false), pagina = segno(539)
  const trova = (selettore, elementi) => ['.segno','.evo-segno'].includes(selettore) ? elementi : []
  globalThis.document = {
    documentElement: { dataset: {} }, elementFromPoint: () => null,
    querySelectorAll: s => trova(s, [barra, nascosto, pagina]),
    querySelector: id => id === '#app' ? document : { querySelectorAll: s => trova(s, [nascosto, pagina]) },
  }
  const banco = { evaluate: (fn, parametri) => fn(parametri) }
  for (const scena of ['impostazioni','home','chat']) {
    for (const ref of [true,false]) {
      const risultato = await struttura(banco, ref, scena)
      assert.deepEqual(risultato.segni.map(n => n.x), [201,539], scena)
    }
  }
})

test('COMMANDS-R3 · Importa ed Esporta spiegano il blocco con tastiera e tocco, senza eseguire', async t => {
  const b = await banco(t)
  for (const nome of ['Importa','Esporta']) {
    const n = b.tutti('button').find(x=>x.textContent===nome)
    assert.equal(n.getAttribute('aria-disabled'),'true')
    assert.match(n.getAttribute('aria-description'), /non (è |ancora )?disponibile/u)
    n.dispatchEvent(new Event('focus'))
    const nota = b.q('.evo-motivo-comando')
    assert.ok(nota?.textContent.includes(nome))
    assert.equal(nota.getAttribute('role'),'status')
    n.dispatchEvent(new Event('blur'))
    assert.equal(b.q('.evo-motivo-comando'),null)
    clic(n)
    assert.ok(b.q('.evo-motivo-comando'), nome + ' spiega il blocco anche al tocco')
    assert.equal(b.q('.evo-motivo-comando').textContent, n.getAttribute('aria-description'))
    n.dispatchEvent(new Event('blur'))
  }
  assert.deepEqual(b.invii,[])
  const controlli = b.tutti('button').find(x=>x.textContent==='Vedi i controlli')
  assert.notEqual(controlli.getAttribute('aria-disabled'),'true')
  clic(controlli)
  assert.ok(b.tutti('[role=status]').some(n=>/Controlli non disponibili/.test(n.textContent)))
})

test('COMMANDS-R3 · senza esecutore Riavvia è solo una spiegazione, anche su pagina attiva', async t => {
  const b = await banco(t,{schermo:true,pacco:7})
  clic(b.q('[data-creazione="crz_deploy01"] .evo-barra__apri'))
  await turno()
  const elenco=b.tutti('.evo-tabella button')
  assert.equal(elenco.length,3)
  for(const n of elenco) {
    assert.equal(n.getAttribute('aria-disabled'),'true')
    assert.match(n.getAttribute('aria-description'),/Riavvia.*non disponibile/u)
    clic(n)
  }
  assert.match(b.q('.evo-indisponibile').textContent,/Riavvia.*non disponibile/u)
  assert.ok(!b.invii.some(([url]) => url.endsWith('/azioni')))
})

test('EV-V1-FE-01 una creazione vecchia rifiutata dalla gestione dice «rifalla» e Riprova rilegge, senza ripetere il comando', async t => {
  const b = await banco(t)
  const { q, invii } = b
  b.codice = 'CREAZIONE_VECCHIA'
  clic(q('.evo-switch'))
  await turno()
  assert.equal(q('.evo-avvertimento').textContent.includes('Questa creazione viene da una versione vecchia: rifalla.'), true,
    q('.evo-avvertimento').textContent)
  const comandi = invii.length
  b.codice = null
  clic(q('.evo-avvertimento .evo-riprova'))
  await turno()
  assert.equal(invii.length, comandi, 'Riprova rilegge la gestione, non rimanda il comando rifiutato')
  b.codice = 'VERSIONE_CAMBIATA'
  clic(q('.evo-switch'))
  await turno()
  assert.equal(q('.evo-avvertimento').textContent.includes('rifalla'), false)
})

/* Revisione della fusione 029, punto 6 (16/12/2026): `dataset.allegato` sulla domanda serve solo alla vista di Evolution
   (evoluzione-conversazione.js la legge per la clip); lo hanno portato b57e59143 e 09171f743. A Evolution spenta il DOM della chat
   resta quello di prima della fusione: nessun attributo nuovo. */
function giraSegnaGiro(evoluzioneUiViva, input) {
  const inizio = app.indexOf('function segnaGiroDellaDomanda(')
  const codice = app.slice(inizio, app.indexOf('\n  }\n', inizio) + 4)
  const ultima = { dataset: {} }
  runInNewContext(codice + '; segnaGiroDellaDomanda("giro-1", input)', {
    $: () => ({ querySelectorAll: () => [ultima] }), sessioneDegliEventi: 's1', state: { realSession: { id: 's1' } },
    evoluzioneUiViva, input,
  })
  return ultima.dataset
}

test('EVV-ALLEGATO-01 a Evolution spenta la domanda con un allegato non riceve data-allegato, il giro sì', () => {
  const dati = giraSegnaGiro(null, { allegati: [{ nome: 'foto.png' }] })
  assert.equal(dati.giro, 'giro-1')
  assert.equal(dati.giroDi, 's1')
  assert.equal('allegato' in dati, false, 'spenta: niente attributo che legge solo Evolution')
})

test('EVV-ALLEGATO-02 a Evolution accesa la domanda con un solo allegato porta il suo nome per la vista delle creazioni', () => {
  assert.equal(giraSegnaGiro({}, { allegati: [{ nome: 'foto.png' }] }).allegato, 'foto.png')
  assert.equal(giraSegnaGiro({}, { bolla: { allegati: [{ nome: 'a.txt' }] } }).allegato, 'a.txt')
  assert.equal('allegato' in giraSegnaGiro({}, { allegati: [{ nome: 'a' }, { nome: 'b' }] }), false)
})
