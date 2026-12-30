import test from 'node:test'
import assert from 'node:assert/strict'
import { appendFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { seminaGestione } from './aiuto/evoluzione-gestione-fixture.mjs'
import { creaOperazioni } from '../src/remoto/operazioni.mjs'

const id = 'crz_deploy01', treni = 'crz_treni001', spese = 'crz_spese001'
const gestione = id + '/gestione', aspetto = gestione + '/aspetto', ordine = 'gestione/ordine'
const target = ({ versione, impronta, revisione }) => ({ versione, impronta, revisione })
const salva = (c, modifiche) => ({ ...target(c), revisioneAspetto: c.revisioneAspetto, modifiche })
const sposta = ({ revisioneOrdine }, voce, gruppo, primaDi = null) => ({ revisioneOrdine, voce, gruppo, primaDi })
const telefono = { daFinestraPC: false, dispositivoId: 'mio-telefono' }
const leggi = async (api, path = gestione) => {
  const r = await api(path)
  assert.equal(r.stato, 200, path)
  return r.dati.creazione ?? r.dati
}

test('FREEDOM-01 · aspetto personale, ricerca, riavvio e documenti immutati', async t => {
  const { api, servizio, riapri } = await seminaGestione(t)
  const chiama = api()
  const c = await leggi(chiama)
  assert.deepEqual(c.aspetto, { nome: 'Deploy', icona: 'rocket', posto: 'group' })
  const originale = servizio.magazzino.storia(id)
  const modifiche = { nome: '  Caffè ☕  ', icona: 'clock', posto: 'workspace' }
  const r = await chiama(aspetto, salva(c, modifiche))
  assert.equal(r.stato, 200)
  const dopo = r.dati.creazione
  assert.deepEqual(dopo.aspetto, { ...modifiche, nome: 'Caffè ☕' })
  assert.equal(dopo.nome, 'Caffè ☕')
  assert.equal(dopo.icona, 'clock')
  assert.equal(dopo.postiEffettivi[0].gruppo, 'workspace')
  assert.deepEqual(dopo.posti, c.posti)
  assert.deepEqual(dopo.versioni, c.versioni)
  assert.deepEqual(target(dopo), target(c))
  assert.notEqual(dopo.revisioneAspetto, c.revisioneAspetto)
  assert.deepEqual(servizio.magazzino.storia(id), originale)
  assert.deepEqual(await leggi(api(riapri())), dopo)
  const ricerca = await leggi(api(riapri()), 'gestione?q=caffe')
  assert.deepEqual(ricerca.creazioni.map(x => x.id), [id])
  assert.deepEqual(ricerca.ordine.workspace, [id])
  const evento = servizio.registro.leggi().righe.at(-1).evento
  assert.equal(evento.schema, 'talos.evoluzione.aspetto.v1')
  assert.equal(evento.idCreazione, id)
  assert.equal((await chiama(aspetto, salva(c, { nome: 'Vecchio' }))).stato, 409)
})

test('FREEDOM-02 · campi chiusi, controllo origine, politica e interruttore', async t => {
  const { api, servizio } = await seminaGestione(t)
  const chiamata = api()
  const c = await leggi(chiamata)
  const prima = servizio.registro.fotografia().ultima
  for (const modifiche of [{}, { icona: 'i-grid' }, { posto: 'tools' }, { nome: '<svg>' }, { nome: '  ' },
    { nome: 'a'.repeat(41) }, { nome: 'a\u202eb' }, { nome: '\ud800' }, { nome: 'Ok', capacita: [] }, { posto: ['group'] }]) {
    assert.equal((await chiamata(aspetto, salva(c, modifiche))).stato, 400, JSON.stringify(modifiche))
  }
  const ok = salva(c, { nome: 'A' })
  assert.equal((await chiamata(aspetto, { ...ok, impronta: 'sha256:' + 'b'.repeat(64) })).stato, 409)
  assert.equal((await chiamata(aspetto, { ...ok, dispositivoId: 'pc' })).stato, 400)
  assert.equal((await chiamata(aspetto + '?q=1', ok)).stato, 400)
  assert.equal((await chiamata(aspetto, ok, { daFinestraPC: false })).stato, 403)
  assert.equal((await chiamata(aspetto, ok, { politicaCreazione: () => null })).stato, 403)
  assert.equal((await api(servizio, () => false)(aspetto, ok)).stato, 404)
  assert.equal(servizio.registro.fotografia().ultima, prima)
  assert.equal((await chiamata(aspetto, ok, telefono)).stato, 200)
  const e = servizio.registro.leggi().righe.at(-1).evento
  assert.deepEqual([e.origine, e.dispositivoId], ['telefono', telefono.dispositivoId])
})

test('FREEDOM-01 · sposta voce, gruppo e ancora, persistenza anche a creazione spenta', async t => {
  const { api, riapri, servizio } = await seminaGestione(t)
  const chiamata = api()
  const catalogo = await leggi(chiamata, 'gestione')
  assert.deepEqual(catalogo.ordine, { group: [id, spese, treni], workspace: [], primaDi: 'sessions' })
  assert.deepEqual(catalogo.creazioni[1].postiEffettivi.map(p => p.tipo), ['voce', 'pagina', 'home'])
  assert.equal(catalogo.creazioni[1].buona, false)
  assert.equal(catalogo.creazioni[0].buona, true)
  const r = await chiamata(ordine, sposta(catalogo, treni, 'group', id))
  assert.equal(r.stato, 200)
  assert.deepEqual(r.dati.ordine.group, [treni, id, spese])
  assert.notEqual(r.dati.revisioneOrdine, catalogo.revisioneOrdine)
  const a = await chiamata(ordine, sposta(r.dati, id, 'workspace'), telefono)
  assert.equal(a.stato, 200)
  assert.deepEqual(a.dati.ordine.workspace, [id])
  const c = await leggi(api(riapri()))
  assert.equal(c.aspetto.posto, 'workspace')
  assert.equal(c.postiEffettivi[0].gruppo, 'workspace')
  const b = await chiamata(ordine, sposta(a.dati, 'group', 'sidebar', 'tools'))
  assert.equal(b.stato, 200)
  const attesa = { group: [treni, spese], workspace: [id], primaDi: 'tools' }
  assert.deepEqual((await leggi(api(riapri()), 'gestione?q=spese')).ordine, attesa)
  const spenta = (await chiamata(gestione + '/spegni', target(c))).dati.creazione
  assert.deepEqual((await leggi(chiamata, 'gestione')).ordine.workspace, [])
  assert.equal((await chiamata(gestione + '/riaccendi', target(spenta))).stato, 200)
  assert.deepEqual((await leggi(api(riapri()), 'gestione')).ordine, attesa)
  assert.equal(servizio.registro.verifica().ok, true)
})

test('FREEDOM-02 · né ancore estranee né duplicati, nessuno spostamento parziale', async t => {
  const { api, servizio, riapri } = await seminaGestione(t)
  const chiama = api()
  const c = await leggi(chiama, 'gestione')
  const comando = sposta(c, id, 'workspace')
  assert.equal((await chiama(ordine, comando, { daFinestraPC: false })).stato, 403)
  assert.equal((await chiama(ordine, comando, { politicaCreazione: () => null })).stato, 403)
  for (const dati of [{ ...comando, voce: [id, id] }, { ...comando, gruppo: 'tools' },
    { ...comando, primaDi: 'user' }, { ...comando, ordine: {} }, sposta(c, 'group', 'sidebar', 'group')]) {
    assert.equal((await chiama(ordine, dati)).stato, 400)
  }
  for (const dati of [sposta(c, id, 'group', id), sposta(c, id, 'workspace', treni), sposta(c, 'crz_server01', 'group')]) {
    assert.equal((await chiama(ordine, dati)).stato, 409)
  }
  appendFileSync(servizio.registro.file, '{"evento":{"schema":"talos.evoluzione.aspetto.v1"')
  assert.deepEqual((await leggi(api(riapri()), 'gestione')).ordine, c.ordine)
  assert.equal((await chiama(ordine, comando)).stato, 200)
  assert.equal((await chiama(ordine, sposta(c, treni, 'group'))).stato, 409)
  assert.deepEqual((await leggi(api(riapri()), 'gestione')).ordine.workspace, [id])
  assert.ok(servizio.registro.leggi().righe.at(-1).codaRecuperata)
})

test('PLACEMENT-01 · posto principale senza perdere Home, chat, pagina e provenienza', async t => {
  const { aggiungi, api } = await seminaGestione(t, { vuota: true })
  const posti = ['voce', 'home', 'chat', 'pagina'].map(tipo => ({ tipo }))
  await aggiungi(id, { posti })
  const chiama = api()
  for (const posto of ['workspace', 'homeOnly', 'chatTile', 'page', 'group']) {
    const r = await chiama(aspetto, salva(await leggi(chiama), { posto }))
    assert.equal(r.stato, 200)
    const c = (await leggi(chiama, 'gestione')).creazioni[0]
    assert.equal(c.aspetto.posto, posto)
    assert.deepEqual(c.posti, posti)
    assert.deepEqual(c.richiesta, { sessionId: 'mia', messageId: 'giro1' })
    assert.deepEqual(c.postiEffettivi.map(p => p.tipo).sort(), [
      ...['workspace', 'group'].includes(posto) ? ['voce'] : [], 'home', 'chat', 'pagina',
    ].sort())
  }
})

test('PLACEMENT-02 · ogni documento congelato è legato a proprietario, versione e nome', async t => {
  const { aggiungi, api, servizio } = await seminaGestione(t, { vuota: true })
  const { magazzino } = servizio
  const doc = surfaceId => ({ createSurface: { surfaceId, components: [{ id: 'root', component: 'Pagina', titolo: 'Titolo' }] } })
  const secondaria = doc(id + '.riepilogo.1.home.1')
  const documento = await magazzino.mettiJson(secondaria)
  const posti = [{ tipo: 'home', superficie: 'riepilogo', apre: { superficie: 'principale' } }]
  const superfici = [{ id: 'riepilogo', documento }]
  await aggiungi(id, { posti, superfici }, true, doc(id + '.principale.1.pagina.1'))
  const chiama = api()
  const rotta = id + '/versioni/1/documento'
  const r = await chiama(rotta)
  assert.deepEqual(r.dati.superfici?.riepilogo, secondaria)
  const casi = [
    { posti, superfici },
    { posti, superfici: [] },
    { posti: [{ tipo: 'voce', apre: { superficie: 'assente' } }] },
    { posti: [{ tipo: 'voce', apre: {} }] },
    { posti: [{ tipo: 'pagina', superficie: 'a.b' }] },
    { posti, superfici: [{ id: 'riepilogo', documento: await magazzino.mettiJson(doc(spese + '.riepilogo.99.home.1')) }] },
    { posti, superfici: [{ id: 'riepilogo', documento: await magazzino.mettiJson(doc(spese + '.altro.7.home.1')) }] },
  ]
  const rifiutati = { manifestoNonValido: 0, superficieDiUnAltraCreazione: 0, superficieNonValida: 0 }
  for (const f of casi) {
    // A place the v1 schema refuses, or a surface of another creation, never reaches the store (fail closed at save);
    // the others are not served.
    let v
    try { v = await aggiungi(spese, f, false) } catch (e) { assert.ok(Object.hasOwn(rifiutati, e.codice), e.codice); rifiutati[e.codice] += 1; continue }
    assert.equal((await chiama(spese + '/versioni/' + v.versione + '/documento')).stato, 404)
  }
  assert.equal(rifiutati.superficieDiUnAltraCreazione, 1, 'the secondary surface of another creation is refused at save')
  // Since the save-time check (B3) every bad place or surface is refused at save: nothing reaches the store to be served.
  assert.ok(rifiutati.manifestoNonValido >= 1 && rifiutati.superficieNonValida >= 1, JSON.stringify(rifiutati))
  assert.equal(rifiutati.manifestoNonValido + rifiutati.superficieDiUnAltraCreazione + rifiutati.superficieNonValida, casi.length,
    'all refused at save')
  await assert.rejects(aggiungi(treni, {}, false, doc(spese + '.principale.1.pagina.1')),
    e => e.codice === 'superficieDiUnAltraCreazione', 'a principale of another creation is refused at save')
  assert.equal((await chiama(treni + '/versioni/1/documento')).stato, 404)
  writeFileSync(join(magazzino.cartella, 'oggetti', documento.replace(':', '-')), 'alterata')
  assert.equal((await chiama(rotta)).stato, 404)
})

test('FREEDOM-02 · ponte autenticato, nessun accesso a versioni, capacità o sessioni', async () => {
  let acceso = true
  const chiamate = []
  const ponte = creaOperazioni({
    creazioniAcceseFn: () => acceso,
    chiama: async op => {
      chiamate.push(op)
      return { dati: { creazione: { id, nome: 'Vero', richiesta: {}, capacita: {}, versioni: [], revisioneAspetto: 'R' },
        ordine: { group: [id], workspace: [], primaDi: 'sessions', altro: 1 }, revisioneOrdine: 'S', segreto: true } }
    },
  })
  const contesto = { dispositivo: { id: 'mio-telefono' } }
  assert.ok(ponte.elenco().includes('creazioni.aspetto'))
  assert.ok(ponte.elenco().includes('creazioni.ordine'))
  await assert.rejects(ponte.esegui('creazioni.aspetto', { id, corpo: {} }, {}), { code: 'UNKNOWN_OPERATION' })
  assert.deepEqual(await ponte.esegui('creazioni.aspetto', { id, corpo: {} }, contesto), { id, nome: 'Vero', revisioneAspetto: 'R' })
  assert.deepEqual(await ponte.esegui('creazioni.ordine', { corpo: {} }, contesto),
    { ordine: { group: [id], workspace: [], primaDi: 'sessions' }, revisioneOrdine: 'S' })
  assert.deepEqual(chiamate.map(c => c.percorso), ['/api/v1/creazioni/' + aspetto, '/api/v1/creazioni/' + ordine])
  acceso = false
  assert.ok(!ponte.elenco().includes('creazioni.aspetto'))
  await assert.rejects(ponte.esegui('creazioni.ordine', { corpo: {} }, contesto), { code: 'UNKNOWN_OPERATION' })
})

test('FREEDOM-01 · richiesta verbale integra e solo nella conversazione di origine', async t => {
  const { api } = await seminaGestione(t)
  const chiama = api()
  const testo = '  aggiungi il campo «Durata»  '
  let invio
  const corpo = { ...target(await leggi(chiama)), testo }
  const r = await chiama(gestione + '/modifica', corpo, {
    modificaCreazione: (origine, dati) => { invio = { origine, dati }; return { ok: true } },
  })
  assert.equal(r.stato, 202)
  assert.deepEqual(r.dati, { id, sessionId: 'mia', versioneProssima: 4 })
  assert.deepEqual(invio, { origine: { sessionId: 'mia', messageId: 'giro1' }, dati: { id, ...corpo } })
})

test('PLACEMENT-FIX-01 quattro stati indipendenti e il messaggio autorizzato',async t=>{
  const {seminaGestione,seminaRilasci}=await import('./aiuto/evoluzione-gestione-fixture.mjs')
  for(const statoRiquadro of ['attiva','prova','spenta','bloccata']){
    const b=await seminaGestione(t,{pacco:5,statoRiquadro})
    for(const id of ['crz_spese001','crz_lettura1']){
      const {creazione:c}=b.servizio.gestione.dettaglio(id,b.politicaOra)
      assert.equal(c.statoVisibile,({attiva:'ACCESA',prova:'ACCESA',spenta:'SPENTA',bloccata:'GUASTA'})[statoRiquadro])
      if(statoRiquadro==='prova')assert.equal(c.apertureRiuscite,2)
    }
    await seminaRilasci(b)
    const {creazione:c}=b.servizio.gestione.dettaglio('crz_rilasci1',b.politicaOra)
    assert.equal((await b.servizio.controllaAzione(c.id,{impronta:c.impronta,azione:'manda'})).testo,'Riassumi i rilasci')
  }
})
