import { salvaV1 } from './aiuto/manifesto-v1.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { seminaGestione } from './aiuto/evoluzione-gestione-fixture.mjs'
import { creaAttrezzoCreazioni } from '../src/evoluzione/attrezzo.mjs'
import { passaggioDellaCreazione } from '../src/evoluzione/stati.mjs'

const id = 'crz_deploy01'
const base = id + '/gestione'
const target = ({ versione, impronta, revisione }) => ({ versione, impronta, revisione })
const conteggi = { tutte: 6, accese: 3, daAttivare: 1, spente: 1, archiviate: 1 }
const leggi = async (api, path = base) => {
  const r = await api(path)
  assert.equal(r.stato, 200, path)
  assert.equal(r.dati.schema, 'talos.evoluzione.gestione.v1')
  return r.dati.creazione ?? r.dati
}
const usa = (api, v, aperturaId, esito = 'completa') => api(v.id + '/gestione/uso',
  { versione: v.versione, impronta: v.impronta, aperturaId, esito })

test('MANAGE-01 sei creazioni, posti, ordine, storico e riavvio', async t => {
  const { api, riapri } = await seminaGestione(t)
  const prima = await leggi(api(), 'gestione')
  assert.deepEqual(prima.conteggi, conteggi)
  assert.equal(prima.totaleTrovato, 6)
  assert.deepEqual(prima.creazioni.map(c => [c.nome, c.icona, c.posti.map(p => p.tipo).join('/'), c.statoVisibile, c.versione, c.ultimoUso]), [
    ['Deploy', 'rocket', 'voce/pagina', 'ACCESA', 3, '2026-12-14T11:40:00.000Z'],
    ['Spese del mese', 'coin', 'pagina/home', 'ACCESA', 1, '2026-12-14T08:15:00.000Z'],
    ['Orari treni', 'train', 'voce', 'ACCESA', 4, '2026-12-13T09:00:00.000Z'],
    ['Server di casa', 'server', 'voce/pagina', 'DA_ATTIVARE', 1, null],
    ['Lettura veloce', 'book', 'chat', 'SPENTA', 2, '2026-12-03T10:00:00.000Z'],
    ['Diario palestra', 'grid', 'pagina', 'ARCHIVIATA', 6, '2026-11-02T14:00:00.000Z'],
  ])
  const [deploy, spese, treni, server, lettura, diario] = prima.creazioni
  assert.deepEqual([spese.apertureRiuscite, spese.sogliaBuona, spese.ultimaBuona], [2, 3, null])
  assert.deepEqual(treni.quarantena, [5])
  assert.deepEqual([treni.ritornoAutomatico.da, treni.ritornoAutomatico.a], [5, 4])
  assert.ok(server.puoRiprendere && lettura.puoRiaccendere && diario.archiviataIl)
  assert.equal(server.stato, 'SPENTA')
  assert.ok(!('versioni' in deploy))
  const dettaglio = await leggi(api())
  assert.deepEqual(dettaglio.versioni.map(v => [v.versione, v.approvata, v.statoVersione]),
    [[1, true, 'SOSTITUITA'], [2, true, 'SOSTITUITA'], [3, true, 'ATTIVA']])
  assert.deepEqual(dettaglio.richiesta, { sessionId: 'mia', messageId: 'giro1' })
  assert.equal(dettaglio.capacita.fa[0].id, 'vai')
  const dopo = await leggi(api(riapri()), 'gestione')
  assert.deepEqual(dopo, prima)
  const ripetuta = await seminaGestione(t)
  assert.deepEqual(await leggi(ripetuta.api(), 'gestione'), prima, 'semina ripetibile, revisioni comprese')
  assert.deepEqual(await leggi(api(riapri())), dettaglio)
  if (process.env.TALOS_PROVA_SNAPSHOT_GESTIONE === '1') t.diagnostic(JSON.stringify({ prima, dopo }))
})

test('MANAGE-02 ricerca letterale, accenti, filtri e conteggi globali', async t => {
  const { api } = await seminaGestione(t)
  for (const [q, nomi] of [['q=server', ['Server di casa']], ['q=SPESE', ['Spese del mese']], ['q=%20%20', null],
    ['q=spèse&filtro=accese', ['Spese del mese']], ['q=server&filtro=spente', []], ['q=.*', []], ['filtro=archiviate', ['Diario palestra']]]) {
    const r = await leggi(api(), 'gestione?' + q)
    assert.deepEqual(r.conteggi, conteggi)
    assert.equal(r.totaleTrovato, nomi?.length ?? 6)
    if (nomi) assert.deepEqual(r.creazioni.map(c => c.nome), nomi)
  }
})

test('MANAGE-02 prova al terzo uso, retry dopo riavvio e letture pure', async t => {
  const { servizio, api, riapri, avanza } = await seminaGestione(t)
  const path = 'crz_spese001/gestione'
  const spese = await leggi(api(), path)
  const primo = await usa(api(), spese, 'terza')
  assert.deepEqual(primo.dati, { ultimoUso: '2026-12-14T14:00:00.000Z', apertureRiuscite: 3, buona: true, quarantena: false })
  avanza(1000)
  assert.deepEqual(await usa(api(riapri()), spese, 'terza'), primo)
  assert.equal((await leggi(api(riapri()), path)).ultimaBuona, 1)
  assert.equal(servizio.magazzino.storia(spese.id).voci.filter(v => v.tipo === 'buona').length, 1)
  assert.equal(servizio.registro.leggi().righe.filter(r => r.evento.aperturaId === 'terza').length, 1)
})

test('MANAGE-02 spegni, riaccendi, doppio comando e archivio concorrente', async t => {
  const { servizio, api, riapri } = await seminaGestione(t)
  const chiamata = api()
  const d = await leggi(chiamata)
  assert.equal((await servizio.controllaAzione(id, { ...d, azione: 'vai' })).ok, true)
  const off = (await chiamata(base + '/spegni', target(d))).dati.creazione
  assert.equal(off.stato, 'SPENTA')
  assert.equal((await chiamata(base + '/spegni', target(d))).errore.code, 'VERSIONE_CAMBIATA')
  const cambiata = await chiamata(base + '/riaccendi', target(off), { politicaCreazione: () => ({ livelloAccesso: 'su-richiesta' }) })
  assert.equal(cambiata.stato, 409)
  assert.equal(cambiata.errore?.code, 'NUOVA_APPROVAZIONE_RICHIESTA')
  assert.equal((await chiamata(base + '/riaccendi', target(off), { politicaCreazione: () => null })).errore.code, 'POLITICA_CREAZIONI')
  const on = (await api(riapri())(base + '/riaccendi', target(off))).dati.creazione
  assert.equal(on.stato, 'ACCESA')
  assert.equal(servizio.statoDi(id), 'ACCESA')
  const esiti = await Promise.all([chiamata, api(riapri())].map(f => f(base + '/archivia', target(on))))
  assert.deepEqual(esiti.map(r => r.stato).sort(), [200, 409])
  const arch = await leggi(api(riapri()))
  assert.equal(arch.versioni.length, 3)
  assert.equal(arch.ultimoUso, d.ultimoUso)
  assert.equal(arch.stato, 'ARCHIVIATA')
  assert.equal(arch.puoRiaccendere, false)
  assert.deepEqual((await leggi(chiamata, 'gestione')).conteggi, { ...conteggi, accese: 2, archiviate: 2 })
  assert.ok(!(await servizio.elenco()).some(c => c.id === id && c.stato === 'ACCESA'))
  assert.equal((await servizio.controllaAzione(id, { ...d, azione: 'vai' })).ok, false)
  assert.equal((await chiamata(base + '/riaccendi', target(arch))).stato, 409)
  assert.equal((await usa(chiamata, d, 'arch')).stato, 409)
  assert.equal((await servizio.submit({ idCreazione: id, versione: 3, chiediApprovazioneFn: async () => true })).ok, false)
  const righe = servizio.registro.leggi().righe.map(r => r.evento).filter(e => e.idCreazione === id && e.tipo.startsWith('creazione.'))
  assert.deepEqual(righe.slice(-3).map(e => e.tipo), ['creazione.riaccesa', 'creazione.spenta', 'creazione.archiviata'])
  for (const e of righe.slice(-3)) {
    assert.equal(e.schema, 'talos.evoluzione.gestione.evento.v1')
    assert.ok(e.operazioneId)
    assert.equal(e.impronta, d.impronta)
    assert.match(e.improntaPolitica, /^sha256:[0-9a-f]{64}$/u)
  }
  const lettura = 'crz_lettura1/gestione'
  const spenta = await leggi(chiamata, lettura)
  const prima = servizio.registro.leggi().righe.length
  assert.equal((await chiamata(lettura + '/archivia', target(spenta))).dati.creazione.stato, 'ARCHIVIATA')
  assert.deepEqual(servizio.registro.leggi().righe.slice(prima).map(r => r.evento.tipo), ['creazione.archiviata'])
})

test('MANAGE-02 una carta aperta non sostituisce una nuova attiva, aggiornamento in attesa contato una volta', async t => {
  const { servizio, api, aggiungi } = await seminaGestione(t, { vuota: true })
  await aggiungi(id)
  const vecchia = await leggi(api())
  await aggiungi(id, {}, false)
  const gate = Promise.withResolvers()
  const inCorso = servizio.submit({ idCreazione: id, versione: 2, chiediApprovazioneFn: () => gate.promise })
  const r = await leggi(api())
  assert.deepEqual([r.attiva, r.inAttesa, r.stato], [1, 2, 'ACCESA'])
  assert.deepEqual((await leggi(api(), 'gestione')).conteggi, { tutte: 1, accese: 1, daAttivare: 0, spente: 0, archiviate: 0 })
  await aggiungi(id)
  gate.resolve(true)
  assert.equal((await inCorso).ok, false)
  assert.equal(servizio.scheda(id).attiva, 3)
  assert.equal((await api()(base + '/spegni', target(vecchia))).stato, 409)
  assert.equal((await usa(api(), vecchia, 'troppo-tardi')).stato, 409)
})

test('MANAGE-LEGACY-01 MIG-GESTIONE-01 idempotente, ricevuta mancante, vecchia politica assente, candidata verificabile', async t => {
  const { servizio: s, api, aggiungi } = await seminaGestione(t, { vuota: true })
  const v = await aggiungi(id, {}, false)
  assert.equal((await leggi(api())).puoRiprendere, true)
  await s.magazzino.segnaAttiva(id, 1)
  const senza = await leggi(api())
  assert.equal(senza.puoRiaccendere, false)
  assert.ok(senza.problema)
  assert.equal(senza.versioni[0].approvata, false)
  assert.equal((await api()(base + '/riaccendi', target(senza))).stato, 409)
  await s.registro.aggiungi({ tipo: 'creazione.attivata', idCreazione: id, versione: 1, impronta: v.impronta })
  await s.registro.aggiungi({ tipo: 'creazione.spenta', idCreazione: id })
  const prima = readFileSync(s.registro.file)
  const spenta = await leggi(api())
  assert.equal(spenta.versioni[0].approvata, true)
  assert.equal(spenta.ultimoUso, null)
  assert.equal(spenta.puoRiaccendere, false)
  assert.equal((await api()(base + '/riaccendi', target(spenta))).errore.code, 'NUOVA_APPROVAZIONE_RICHIESTA')
  assert.deepEqual(readFileSync(s.registro.file), prima)
  await s.registro.aggiungi({ tipo: 'creazione.attivata', idCreazione: id, versione: 1, impronta: 'sha256:' + '0'.repeat(64) })
  const falsa = await leggi(api())
  assert.ok(falsa.problema)
  assert.equal((await s.controllaAzione(id, { impronta: v.impronta, azione: 'vai' })).ok, false)
  assert.equal((await api()(base + '/archivia', target(falsa))).stato, 409)
})

test('MANAGE-CRASH-01 coda interrotta, prova del recupero, catena danneggiata', async t => {
  const { servizio: s, api, riapri, aggiungi } = await seminaGestione(t, { vuota: true })
  await aggiungi(id)
  const d = await leggi(api())
  appendFileSync(s.registro.file, '{"evento":')
  assert.equal((await api(riapri())(base + '/spegni', target(d))).stato, 200)
  assert.equal(s.registro.verifica().ok, true)
  assert.equal(s.registro.leggi().righe.at(-1).codaRecuperata, true)
  const spenta = await leggi(api())
  writeFileSync(s.registro.file, readFileSync(s.registro.file, 'utf8').replace('creazione.spenta', 'creazione.riaccesa'))
  const catalogo = await api()('gestione')
  assert.equal(catalogo.stato, 503)
  assert.equal(catalogo.errore?.code, 'REGISTRO_NON_DISPONIBILE')
  assert.equal((await api()(base + '/riaccendi', target(spenta))).stato, 503)
  assert.equal((await api()(id + '/spegni', {})).stato, 503)
  assert.equal((await s.controllaAzione(id, { ...d, azione: 'vai' })).ok, false)
})

test('MANAGE-CRASH-01 manifesto sostituito dopo lo spegnimento', async t => {
  const { servizio: s, api, aggiungi } = await seminaGestione(t, { vuota: true })
  const v = await aggiungi(id)
  await s.spegni(id)
  const off = await leggi(api())
  writeFileSync(join(s.magazzino.cartella, 'oggetti', v.impronta.replace(':', '-')), '{}')
  assert.equal((await api()(base + '/riaccendi', target(off))).stato, 409)
  assert.ok((await leggi(api())).problema)
})

test('MANAGE-HEALTH-01 finestre per versione, dati esclusi, ritorno solo alla buona approvata', async t => {
  const { servizio: s, api, riapri, aggiungi } = await seminaGestione(t, { vuota: true })
  await aggiungi(id)
  const uno = await leggi(api())
  for (let i = 0; i < 3; i++) await usa(api(), uno, 'ok' + i)
  await s.segnalaErrore(id)
  await s.segnalaErrore(id)
  await aggiungi(id)
  const due = await leggi(api())
  for (let i = 0; i < 3; i++) await s.segnalaErrore(id, { tipo: 'dati' })
  for (const k of ['e1', 'e1', 'e2']) assert.equal((await usa(api(), due, k, 'errore')).dati.quarantena, false)
  assert.equal((await usa(api(riapri()), due, 'e3', 'errore')).dati.quarantena, true)
  const dopo = await leggi(api())
  assert.equal(dopo.attiva, 1)
  assert.equal(dopo.ritornoAutomatico.da, 2)
  assert.equal(dopo.versioni[1].statoVersione, 'IN_QUARANTENA')
  assert.equal((await api()(base + '/riprendi', { ...target(due), revisione: dopo.revisione })).stato, 409)
  await s.segnalaErrore(id)
  const guasta = await leggi(api())
  assert.equal(guasta.statoVisibile, 'GUASTA')
  assert.equal(guasta.puoRiaccendere, false)
  assert.equal((await leggi(api(), 'gestione')).conteggi.spente, 1)
})

test('MANAGE-OFF-01 chiusura prima della mutazione e durante la carta', async t => {
  const { servizio: s, api, aggiungi } = await seminaGestione(t, { vuota: true })
  await aggiungi(id)
  const d = await leggi(api())
  let n = 0
  const chiusa = api(s, () => ++n === 1)
  assert.notEqual((await chiusa(base + '/spegni', target(d))).stato, 200)
  assert.equal(s.statoDi(id), 'ACCESA')
  assert.equal((await api(s, () => false)('gestione')).stato, 404)
  const fn = creaAttrezzoCreazioni({ servizio: s, accesoOra: () => n > 0 })
  const r = await fn({ action: 'request_rollback', id, versione: 1 }, { livelloAccesso: 'accesso-pieno', sessionId: 'mia',
    chiediApprovazione: async () => { n = 0; return true } })
  assert.ok(r.ok)
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(s.magazzino.storia(id).voci.filter(v => v.tipo === 'attiva').length, 1)
})

test('MANAGE-HEALTH-01 una buona senza ricevuta non è un ripiego', async t => {
  const { servizio: s, api, aggiungi } = await seminaGestione(t, { vuota: true })
  await aggiungi(id, {}, false)
  await s.magazzino.segnaBuona(id, 1)
  await aggiungi(id)
  for (let i = 0; i < 3; i++) await s.segnalaErrore(id)
  assert.equal(s.scheda(id).attiva, null)
  assert.equal((await leggi(api())).statoVisibile, 'GUASTA')
})

test('MANAGE-CRASH-02 terza apertura durevole, puntatore buona interrotto, retry idempotente', async t => {
  const { servizio: s, api, riapri, aggiungi } = await seminaGestione(t, { vuota: true })
  await aggiungi(id)
  const v = await leggi(api())
  for (const k of ['a', 'b', 'c']) assert.equal((await usa(api(), v, k)).stato, 200)
  const path = join(s.magazzino.cartella, 'creazioni', id, 'storia.jsonl')
  const intera = readFileSync(path, 'utf8')
  assert.match(intera.split('\n').at(-2), /"tipo":"buona"/u)
  writeFileSync(path, intera.slice(0, -4))
  const ripresa = api(riapri())
  assert.equal((await leggi(ripresa)).ultimaBuona, 1)
  assert.equal(readFileSync(path, 'utf8'), intera.slice(0, -4), 'la lettura non ripara sul disco')
  assert.equal((await usa(ripresa, v, 'c')).dati.apertureRiuscite, 3)
  const buone = s.magazzino.storia(id).voci.filter(v => v.tipo === 'buona')
  assert.equal(buone.length, 1)
  assert.equal(buone[0].codaRecuperata, true)
})

test('MANAGE-HEALTH-02 una versione di un’altra chat non prende il posto della guasta', async t => {
  const { servizio: s, api, aggiungi } = await seminaGestione(t, { vuota: true })
  await aggiungi(id, { richiesta: { sessionId: 'altra', messageId: 'giro2' } })
  await s.magazzino.segnaBuona(id, 1)
  await aggiungi(id)
  for (let i = 0; i < 3; i++) await s.segnalaErrore(id)
  assert.equal(s.scheda(id).attiva, null)
  assert.equal((await leggi(api())).statoVisibile, 'GUASTA')
})

test('MANAGE-DISPLAY-01 il nome risolto della pagina, anche con titolo nello stato, guida la ricerca', async t => {
  const { servizio: s, api } = await seminaGestione(t, { vuota: true })
  const titolo = { '@path': '/stato/nome~1lista' }
  await salvaV1(s.magazzino, id, {
    manifesto: { richiesta: { sessionId: 'mia', messageId: 'uno' }, intento: 'Fammi un riepilogo', posti: [{ tipo: 'pagina', icona: 'i-book' }] },
    documento: { createSurface: { dataModel: { stato: { 'nome/lista': 'Caffè e tè' } }, components: [{ id: 'root', component: 'Pagina', titolo }] } },
  })
  const lista = await leggi(api(), 'gestione?q=CAFFE')
  assert.equal(lista.totaleTrovato, 1)
  assert.equal(lista.creazioni[0].nome, 'Caffè e tè')
  assert.equal(lista.creazioni[0].icona, 'book')
})

test('MANAGE-LEGACY-02 ultima buona e ricevuta non bastano con puntatore attivo sostituito', async t => {
  const { servizio: s, api, aggiungi } = await seminaGestione(t, { vuota: true })
  const prima = await aggiungi(id)
  await s.magazzino.segnaBuona(id, 1)
  await aggiungi(id)
  await s.magazzino.segnaAttiva(id, 1, { origine: 'carta' })
  const c = await leggi(api())
  assert.equal(c.statoVisibile, 'GUASTA')
  assert.equal((await s.controllaAzione(id, { ...prima, azione: 'vai' })).ok, false)
  assert.equal((await api()(base + '/riaccendi', target(c))).stato, 409)
})

test('MANAGE-LEGACY-03 il documento non vincolato resta indisponibile', async t => {
  const { servizio: s, api, aggiungi } = await seminaGestione(t, { vuota: true })
  const v = await aggiungi(id, {}, false)
  const file = join(s.magazzino.cartella, 'creazioni', id, 'storia.jsonl')
  const vecchia = await s.magazzino.mettiJson({ id, richiesta: { sessionId: 'mia', messageId: 'uno' } })
  writeFileSync(file, readFileSync(file, 'utf8').replace(v.impronta, vecchia))
  const c = await leggi(api())
  assert.equal(c.problema, 'manifestoNonVincolato')
  assert.equal(c.inAttesa, null)
  assert.equal(c.puoRiprendere, false)
  assert.equal((await api()(base + '/riprendi', target(c))).stato, 409)
})

test('MANAGE-02 il fallimento della carta non è un differimento o uno scarto', async t => {
  const { servizio: s, api, aggiungi } = await seminaGestione(t, { vuota: true })
  await aggiungi(id, {}, false)
  const risultato = await s.submit({ idCreazione: id, versione: 1, chiediApprovazioneFn: async () => { throw new Error('prova') } })
  assert.equal(risultato.codice, 'APPROVAZIONE_FALLITA')
  assert.equal((await leggi(api())).versioni[0].statoVersione, 'CONTROLLATA')
  assert.equal(s.scheda(id).erroreApprovazione, 'APPROVAZIONE_FALLITA')
})

test('MANAGE-PROOF-01 ricevuta di spegnimento riferita a un altro manifesto', async t => {
  const { servizio: s, api, aggiungi } = await seminaGestione(t, { vuota: true })
  await aggiungi(id)
  await s.spegni(id)
  const off = s.registro.leggi().righe.at(-1).evento
  await s.registro.aggiungi({ ...off, impronta: 'sha256:' + 'f'.repeat(64), operazioneId: 'altra' })
  const c = await leggi(api())
  assert.equal(c.puoRiaccendere, false)
  assert.equal(c.problema, 'RICEVUTA_NON_VALIDA')
  assert.equal((await api()(base + '/riaccendi', target(c))).stato, 409)
})

test('MANAGE-RESTORE-01 ripristina dall’archivio in stato spento, sei versioni intatte dopo riavvio', async t => {
  const { api, servizio, riapri } = await seminaGestione(t)
  const path = 'crz_diario01/gestione'
  const prima = await leggi(api(), path)
  const storia = servizio.magazzino.storia(prima.id)
  const documenti = await Promise.all(prima.versioni.map(v => servizio.documento(prima.id, v.versione)))
  const n = servizio.registro.leggi().righe.length
  const r = await api()(path + '/ripristina', target(prima))
  assert.equal(r.stato, 200)
  const c = r.dati.creazione
  assert.deepEqual([c.stato, c.statoVisibile, c.archiviataIl, c.puoRiaccendere, c.puoRiprendere],
    ['SPENTA', 'SPENTA', null, false, true])
  assert.notEqual(c.revisione, prima.revisione)
  assert.equal(c.versioni.length, 6)
  assert.deepEqual(c.versioni, prima.versioni)
  assert.equal(c.ultimoUso, prima.ultimoUso)
  const dopo = riapri()
  assert.deepEqual(await leggi(api(dopo), path), c)
  assert.deepEqual(dopo.magazzino.storia(c.id), storia)
  assert.deepEqual(await Promise.all(c.versioni.map(v => dopo.documento(c.id, v.versione))), documenti)
  const lista = await leggi(api(dopo), 'gestione?filtro=spente')
  assert.deepEqual(lista.conteggi, { ...conteggi, spente: 2, archiviate: 0 })
  assert.deepEqual(lista.creazioni.map(x => x.nome), ['Lettura veloce', 'Diario palestra'])
  assert.equal(dopo.scheda(c.id).stato, 'SPENTA')
  assert.equal((await usa(api(dopo), c, 'precoce')).stato, 409)
  const no = await api(dopo)(path + '/riaccendi', target(c))
  assert.equal(no.stato, 409)
  assert.equal(no.errore.code, 'NUOVA_APPROVAZIONE_RICHIESTA')
  const nuove = dopo.registro.leggi().righe.slice(n)
  assert.equal(nuove.length, 1)
  const { evento: e, ora } = nuove[0]
  assert.deepEqual([e.tipo, e.schema, e.idCreazione, e.versione, e.impronta, e.origine, ora],
    ['creazione.ripristinata', 'talos.evoluzione.gestione.evento.v1', c.id, 6, c.impronta, 'pc', '2026-12-14T14:00:00.000Z'])
  for (const hash of [e.operazioneId, e.improntaPolitica]) assert.match(hash, /^sha256:[0-9a-f]{64}$/u)
  assert.equal(dopo.registro.verifica().ok, true)
  assert.equal((await dopo.controllaAzione(c.id, { ...c, azione: 'vai' })).ok, false)
})

test('MANAGE-RESTORE-02 solo la persona da ARCHIVIATA può ripristinare, mai accendere', () => {
  assert.deepEqual(passaggioDellaCreazione('ARCHIVIATA', 'ripristina', 'persona'), { ok: true, stato: 'SPENTA' })
  for (const attore of ['modello', 'server', 'nucleo']) assert.equal(passaggioDellaCreazione('ARCHIVIATA', 'ripristina', attore).ok, false)
  for (const stato of ['ACCESA', 'SPENTA']) assert.equal(passaggioDellaCreazione(stato, 'ripristina', 'persona').ok, false)
})

test('MANAGE-RESTORE-03 doppia richiesta, stato, politica e revisione del nuovo archivio', async t => {
  const { api, servizio, riapri, aggiungi } = await seminaGestione(t, { vuota: true })
  await aggiungi(id)
  const f = api()
  const path = base + '/ripristina'
  const on = await leggi(f)
  assert.equal((await f(path, target(on))).stato, 409)
  const arch = (await f(base + '/archivia', target(on))).dati.creazione
  assert.equal((await f(path, { ...target(arch), approvato: true })).stato, 400)
  assert.equal((await f(path, target(arch), { politicaCreazione: () => null })).stato, 403)
  assert.equal((await f(path, target(arch), { daFinestraPC: false })).stato, 403)
  assert.equal((await api(servizio, () => false)(path, target(arch))).stato, 404)
  const risultati = await Promise.all([f, api(riapri())].map(api => api(path, target(arch))))
  assert.deepEqual(risultati.map(r => r.stato).sort(), [200, 409])
  const off = await leggi(f)
  assert.equal((await f(path, target(off))).errore.code, 'STATO_NON_VALIDO')
  const seconda = (await f(base + '/archivia', target(off))).dati.creazione
  assert.equal((await f(path, target(arch))).errore.code, 'VERSIONE_CAMBIATA')
  assert.deepEqual(await leggi(api(riapri())), seconda)
  assert.equal(servizio.registro.leggi().righe.filter(r => r.evento.tipo === 'creazione.ripristinata').length, 1)
})

test('MANAGE-RESTORE-04 la quarantena dopo un nuovo sì non riattiva una buona approvata prima del ripristino', async t => {
  const { api, servizio: s, aggiungi, politicaOra } = await seminaGestione(t, { vuota: true })
  await aggiungi(id)
  await s.magazzino.segnaBuona(id, 1)
  await aggiungi(id)
  const arch = (await api()(base + '/archivia', target(await leggi(api())))).dati.creazione
  assert.equal((await api()(base + '/ripristina', target(arch))).stato, 200)
  assert.equal((await s.submit({ idCreazione: id, versione: 2, politicaOra, chiediApprovazioneFn: async () => true })).ok, true)
  for (let i = 0; i < 3; i++) await s.segnalaErrore(id)
  assert.equal(s.scheda(id).attiva, null)
  assert.equal((await leggi(api())).statoVisibile, 'GUASTA')
})

test('MANAGE-RESTORE-05 cancellazione registrata prima della pulizia, la storia superstite non basta', async t => {
  const { api, servizio, riapri, aggiungi } = await seminaGestione(t, { vuota: true })
  await aggiungi(id)
  const arch = (await api()(base + '/archivia', target(await leggi(api())))).dati.creazione
  await servizio.gestione.scrivi(servizio.gestione.fotografia(id), 'eliminata', arch)
  const riavviata = riapri()
  assert.equal(riavviata.magazzino.puntatori(id).versioni.length, 1)
  assert.equal((await api(riavviata)(base + '/ripristina', target(arch))).stato, 404)
  assert.equal(riavviata.registro.leggi().righe.at(-1).evento.tipo, 'creazione.eliminata')
})

test('MANAGE-RESTORE-09 un vecchio puntatore di ritorno automatico non concede autorità dopo il riavvio', async t => {
  const { api, servizio: s, aggiungi, riapri } = await seminaGestione(t, { vuota: true })
  const v1 = await aggiungi(id)
  await s.magazzino.segnaBuona(id, 1)
  const arch = (await api()(base + '/archivia', target(await leggi(api())))).dati.creazione
  assert.equal((await api()(base + '/ripristina', target(arch))).stato, 200)
  await aggiungi(id)
  await s.magazzino.quarantena(id, 2, 'errori-del-disegnatore')
  // Storia prodotta da un lettore precedente che conosceva soltanto la vecchia ricevuta.
  await s.magazzino.segnaAttiva(id, 1, { origine: 'ritorno-automatico' })
  const dopo = riapri()
  assert.equal(dopo.statoDi(id), 'SPENTA')
  assert.equal((await leggi(api(dopo))).problema, 'RICEVUTA_NON_VALIDA')
  assert.equal((await dopo.controllaAzione(id, { impronta: v1.impronta, azione: 'vai' })).ok, false)
})

test('MANAGE-RESTORE-10 la riaccensione precedente non vale neanche durante la lettura del registro', async t => {
  const { api, servizio: s, aggiungi, riapri } = await seminaGestione(t, { vuota: true })
  await aggiungi(id)
  await s.spegni(id)
  const on = (await api()(base + '/riaccendi', target(await leggi(api())))).dati.creazione
  const vecchia = s.registro.leggi().righe.at(-1).evento
  const arch = (await api()(base + '/archivia', target(on))).dati.creazione
  assert.equal((await api()(base + '/ripristina', target(arch))).stato, 200)
  await s.registro.aggiungi(vecchia)
  const c = await leggi(api(riapri()))
  assert.equal(c.stato, 'SPENTA')
  assert.equal(c.problema, 'RICEVUTA_NON_VALIDA')
})
