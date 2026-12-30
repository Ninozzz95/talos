import test from 'node:test'
import assert from 'node:assert/strict'
import { seminaGestione } from './aiuto/evoluzione-gestione-fixture.mjs'
import { creaAttrezzoCreazioni } from '../src/evoluzione/attrezzo.mjs'
import { creaOperazioni } from '../src/remoto/operazioni.mjs'

const impostazioni = 'gestione/impostazioni', limite = 'gestione/limite'
const id = 'crz_deploy01', spese = 'crz_spese001', server = 'crz_server01'
const remoto = { daFinestraPC: false, dispositivoId: 'mio-telefono' }
const target = ({ versione, impronta, revisione }) => ({ versione, impronta, revisione })
const globale = ({ revisione }, modifiche) => ({ revisione, modifiche })
const personale = (c, modifiche) => ({ ...target(c), modifiche })
const leggi = async (api, path = impostazioni) => {
  const r = await api(path)
  assert.equal(r.stato, 200, path)
  return r.dati.creazione ?? r.dati
}
async function banco(t, secondi = 300) {
  const b = await seminaGestione(t, { vuota: true })
  await b.aggiungi(id, { ordine: 0, intento: 'Deploy', icona: 'rocket', capacita: {
    legge: [{ id: 'api', capacita: 'web.get', dominio: 'https://api.example.com', aggiornaOgni: secondi }],
    fa: [], rete: ['https://api.example.com'],
  } })
  await b.aggiungi(spese, { ordine: 1, intento: 'Spese del mese', posti: [{ tipo: 'pagina' }, { tipo: 'home' }] })
  return { ...b, http: b.api() }
}

test('SETTINGS-01 · preferenze indipendenti, conteggio, riavvio e spegnimento conservativo', async t => {
  const { http, servizio, api, riapri, aggiungi } = await banco(t)
  await aggiungi(server, {}, false)
  const s = await leggi(http)
  assert.equal(s.schema, 'talos.evoluzione.preferenze.v1')
  assert.deepEqual([s.accesa, s.proposte, s.proposteEffettive, s.fermate], [true, true, true, 2])
  assert.deepEqual(s.preferenze.map(c => [c.id, c.aggiornaOgni, c.mostraHome]), [[id, 300, undefined], [spese, undefined, true]])
  const iniziale = servizio.magazzino.storia(id)
  const no = (await http(impostazioni, globale(s, { proposte: false }))).dati
  assert.ok(no.accesa && !no.proposte && !no.proposteEffettive)
  assert.equal((await http(impostazioni, globale(s, { proposte: true }))).stato, 409)
  await http(spese + '/gestione/spegni', target(s.preferenze[1]))
  const off = (await http(impostazioni, globale(no, { accesa: false }))).dati
  assert.deepEqual([off.accesa, off.proposte, off.proposteEffettive, off.fermate], [false, false, false, 1])
  assert.equal((await http('gestione')).stato, 403)
  const nuova = api(riapri())
  assert.deepEqual(await leggi(nuova), off)
  const on = (await nuova(impostazioni, globale(off, { accesa: true }))).dati
  assert.ok(on.accesa && !on.proposte && !on.proposteEffettive)
  assert.equal((await leggi(nuova, id + '/gestione')).stato, 'ACCESA')
  assert.equal((await leggi(nuova, spese + '/gestione')).stato, 'SPENTA')
  assert.equal((await leggi(nuova, server + '/gestione')).statoVisibile, 'DA_ATTIVARE')
  assert.deepEqual(servizio.magazzino.storia(id), iniziale)
  assert.equal(servizio.registro.verifica().ok, true)
})

test('SETTINGS-01 · stop poi riavvio durante il sì annulla il consenso precedente', async t => {
  const { http, servizio, aggiungi, politicaOra } = await banco(t)
  await aggiungi(server, {}, false)
  const attesa = Promise.withResolvers()
  const risposta = servizio.submit({ idCreazione: server, versione: 1, politicaOra, chiediApprovazioneFn: () => attesa.promise })
  const off = await http(impostazioni, globale(await leggi(http), { accesa: false }))
  assert.equal(off.stato, 200)
  assert.equal((await servizio.documento(id, 1)).ok, false)
  assert.equal((await servizio.controllaAzione(spese, { azione: 'vai', impronta: off.dati.preferenze[1].impronta })).ok, false)
  const fn = creaAttrezzoCreazioni({ servizio })
  assert.equal((await fn({ action: 'list' }, { sessionId: 'mia', livelloAccesso: 'accesso-pieno' })).ok, false)
  assert.equal((await http(impostazioni, globale(off.dati, { accesa: true }))).stato, 200)
  attesa.resolve(true)
  assert.equal((await risposta).ok, false)
  assert.equal(servizio.magazzino.puntatori(server).attiva, null)
})

test('SETTINGS-01 · recovery PC dopo riavvio e politica revocata su tutte le letture', async t => {
  const { http, api, riapri } = await banco(t)
  const off = (await http(impostazioni, globale(await leggi(http), { accesa: false }))).dati
  const leggiAncora = api(riapri())
  assert.equal((await leggi(leggiAncora)).finestraPC, true)
  assert.equal((await leggiAncora(impostazioni, undefined, remoto)).dati.finestraPC, false)
  assert.equal((await leggiAncora(impostazioni, globale(off, { accesa: true }))).stato, 200)
  for (const politicaCreazione of [() => null, () => ({ livelloAccesso: 'su-richiesta' }), undefined]) {
    const extra = { politicaCreazione }
    assert.equal((await leggiAncora(id, undefined, extra)).dati.creazione.stato, 'SPENTA')
    assert.equal((await leggiAncora(id + '/gestione', undefined, extra)).dati.creazione.stato, 'SPENTA')
    assert.equal((await leggiAncora(id + '/versioni/1/documento', undefined, extra)).stato, 404)
    assert.ok((await leggiAncora('', undefined, { ...extra, daFinestraPC: false })).dati.creazioni.every(c => c.stato === 'SPENTA'))
  }
  assert.equal((await leggi(leggiAncora, id)).stato, 'ACCESA')
})

test('SETTINGS-OFF-01 · evento locale non vincolato o con campi estranei', async t => {
  for (const modifica of [{ extra: true }, { versione: 80 }, { origine: 'ignota' }]) {
    const { http, servizio } = await banco(t)
    const b = (await leggi(http)).preferenze[1]
    assert.equal((await http(spese + '/gestione/preferenze', personale(b, { mostraHome: false }))).stato, 200)
    const e = servizio.registro.leggi().righe.at(-1).evento
    await servizio.registro.aggiungi({ ...e, ...modifica })
    assert.equal((await http(impostazioni)).stato, 503)
  }
})

test('PHONE-REPLAY-R7 la rilettura rifiuta una frequenza scritta dal telefono nel registro', async t => {
  const { http, servizio, politicaOra, riapri } = await banco(t)
  const [c] = (await leggi(http)).preferenze
  const corpo = personale(c, { aggiornaOgni: 900 })
  assert.equal((await http(id + '/gestione/preferenze', corpo)).stato, 200)
  const rileggi = () => riapri().gestione.dettaglio(id, politicaOra).creazione.preferenze
  assert.equal(rileggi().aggiornaOgni, 900)
  const evento = servizio.registro.leggi().righe.at(-1).evento
  await servizio.registro.aggiungi({ ...evento, origine: 'telefono', dispositivoId: remoto.dispositivoId })
  assert.throws(rileggi, { code: 'REGISTRO_NON_DISPONIBILE' })
})

test('PHONE-SAVE-R7 lo spegnimento da telefono non scrive se la porta si è chiusa', async t => {
  const { servizio: { preferenze, registro } } = await seminaGestione(t, { vuota: true })
  const corpo = globale(preferenze.leggiPreferenze(), { accesa: false })
  const salva = async acceso => await preferenze.salvaPreferenze(corpo, { dispositivoId: remoto.dispositivoId, accesoOra: () => acceso })
  const prima = registro.leggi().righe
  await assert.rejects(async () => await salva(false), { code: 'POLITICA_CREAZIONI' })
  assert.deepEqual(registro.leggi().righe, prima)
  await salva(true)
  assert.equal(preferenze.leggiPreferenze().accesa, false)
})

test('SETTINGS-02 · Home e frequenza applicate solo al contratto autorizzato', async t => {
  const { http, api, riapri, servizio } = await banco(t, 900)
  const s = await leggi(http)
  const [a, b] = s.preferenze
  const path = id + '/gestione/preferenze'
  assert.equal((await http(path, personale(a, { aggiornaOgni: 300 }))).stato, 403)
  assert.equal((await http(path, personale(a, { mostraHome: true }))).stato, 403)
  const r = await http(path, personale(a, { aggiornaOgni: 3600 }))
  assert.equal(r.stato, 200)
  assert.equal(r.dati.preferenze[0].aggiornaOgni, 3600)
  assert.notEqual(r.dati.creazione.revisione, a.revisione)
  assert.equal((await http(path, personale(a, { aggiornaOgni: 900 }))).stato, 409)
  const h = await http(spese + '/gestione/preferenze', personale(b, { mostraHome: false }), remoto)
  assert.equal(h.stato, 200)
  assert.equal(h.dati.preferenze[1].mostraHome, false)
  const nuova = api(riapri())
  const dopo = await leggi(nuova, spese + '/gestione')
  assert.equal(dopo.postiEffettivi.some(p => p.tipo === 'home'), false)
  assert.ok(dopo.posti.some(p => p.tipo === 'home'))
  assert.ok(dopo.postiEffettivi.some(p => p.tipo === 'pagina'))
  assert.equal((await leggi(nuova)).preferenze[0].aggiornaOgni, 3600)
  assert.equal(servizio.magazzino.ispezionaVersione(id, 1).manifesto.capacita.legge[0].aggiornaOgni, 900)
  assert.equal((await nuova(spese + '/gestione/preferenze', personale(dopo, { mostraHome: true }), remoto)).stato, 200)
  assert.ok((await leggi(nuova, 'gestione')).creazioni[1].postiEffettivi.some(p => p.tipo === 'home'))
})

test('SETTINGS-02 · schema chiuso, privilegi PC, telefono solo spegnimento e Home', async t => {
  const { http } = await banco(t)
  const s = await leggi(http)
  for (const modifiche of [{}, { proposte: 'false' }, { accesa: 1 }, { capacita: [] }, { proposte: true, versione: 1 }])
    assert.equal((await http(impostazioni, globale(s, modifiche))).stato, 400)
  for (const modifiche of [{}, { aggiornaOgni: 301 }, { mostraHome: 'true' }, { nome: 'X' }])
    assert.equal((await http(id + '/gestione/preferenze', personale(s.preferenze[0], modifiche))).stato, 400)
  assert.equal((await http(impostazioni + '?q=1')).stato, 400)
  assert.equal((await http(limite, { revisione: s.revisione, limiteGB: 6 })).stato, 400)
  assert.equal((await http(limite, { revisione: s.revisione, limiteGB: 2 }, remoto)).stato, 403)
  assert.equal((await http(impostazioni, globale(s, { accesa: false }), { daFinestraPC: false })).stato, 403)
  assert.equal((await http(id + '/gestione/preferenze', personale(s.preferenze[0], { aggiornaOgni: 900 }), remoto)).stato, 403)
  const a = (await http(impostazioni, globale(s, { proposte: false }), remoto)).dati
  assert.ok(!a.proposte)
  assert.equal((await http(impostazioni, globale(a, { proposte: true }), remoto)).stato, 403)
  const b = (await http(impostazioni, globale(a, { accesa: false }), remoto)).dati
  assert.ok(!b.accesa)
  assert.equal((await http(impostazioni, globale(b, { accesa: true }), remoto)).stato, 403)
  assert.equal((await http(limite, { revisione: b.revisione, limiteGB: 2 })).stato, 403)
})

test('SETTINGS-OFF-01 · release indisponibile, preferenze corrotte e proposte inammissibili', async t => {
  const { api, servizio, http } = await banco(t)
  assert.equal((await api(servizio, () => false)(impostazioni)).stato, 404)
  const s = await leggi(http)
  const p = servizio.preferenze
  assert.equal(p.proposteConsentite({ giaProposta: false, letturaEsterna: false }), true)
  assert.equal(p.proposteConsentite({ giaProposta: true, letturaEsterna: false }), false)
  assert.equal(p.proposteConsentite({ giaProposta: false, letturaEsterna: true }), false)
  await http(impostazioni, globale(s, { accesa: false }))
  assert.equal(p.proposteConsentite({ giaProposta: false, letturaEsterna: false }), false)
  const e = servizio.registro.leggi().righe.at(-1).evento
  await servizio.registro.aggiungi({ ...e, modifiche: { accesa: 'true' } })
  assert.equal(p.creazioniOperative(), false)
  assert.equal((await http(impostazioni)).stato, 503)
})

test('SETTINGS-02 · quota binaria, solo i tre limiti e revisione persistente', async t => {
  const { http, riapri, api } = await banco(t)
  let s = await leggi(http)
  assert.equal(s.disco.tetto, 5 * 1024 ** 3)
  for (const limiteGB of [2, 10, 5]) {
    const richiesta = { revisione: s.revisione, limiteGB }
    s = (await http(limite, richiesta)).dati
    assert.equal(s.disco.tetto, limiteGB * 1024 ** 3)
    assert.equal((await http(limite, richiesta)).stato, 409)
    assert.deepEqual(await leggi(api(riapri())), s)
    assert.ok(s.disco.byte > 0 && s.disco.percentuale > 0)
  }
})

test('SETTINGS-02 · ponte legato al dispositivo, nessun accesso a quote o autorità', async () => {
  const chiamate = []
  const ponte = creaOperazioni({ creazioniAcceseFn: () => true, chiama: async op => {
    chiamate.push(op)
    return { dati: { revisione: 'r', accesa: false, disco: {}, creazione: { id, richiesta: {}, capacita: {} } } }
  } })
  assert.ok(ponte.elenco().includes('creazioni.impostazioni'))
  assert.ok(ponte.elenco().includes('creazioni.preferenze'))
  const contesto = { dispositivo: { id: 'mio' } }
  await assert.rejects(ponte.esegui('creazioni.impostazioni', { corpo: {} }, {}), { code: 'UNKNOWN_OPERATION' })
  const esito = await ponte.esegui('creazioni.impostazioni', { corpo: globale({ revisione: 'r' }, { accesa: false }) }, contesto)
  assert.deepEqual(esito, { revisione: 'r', accesa: false })
  const dati = await ponte.esegui('creazioni.preferenze', { id, corpo: { modifiche: { mostraHome: false } } }, contesto)
  assert.deepEqual(dati, { id })
  assert.deepEqual(chiamate.map(c => c.percorso), ['/api/v1/creazioni/' + impostazioni, '/api/v1/creazioni/' + id + '/gestione/preferenze'])
})
