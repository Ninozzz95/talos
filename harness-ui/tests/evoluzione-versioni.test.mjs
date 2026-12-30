import { salvaV1 } from './aiuto/manifesto-v1.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { seminaGestione } from './aiuto/evoluzione-gestione-fixture.mjs'

const id = 'crz_deploy01'
const base = id + '/gestione'
const identita = ({ versione, impronta }) => ({ versione, impronta })
const target = c => ({ ...identita(c), revisione: c.revisione })
const torna = (c, a) => ({ ...target(c), destinazione: identita(c.versioni[a - 1]) })
const usa = (api, v, aperturaId, esito = 'errore', extra) =>
  api(base + '/uso', { ...identita(v), aperturaId, esito }, extra)
const dettaglio = async (api, extra) => (await api(base, undefined, extra)).dati.creazione
const passo = () => new Promise(resolve => setImmediate(resolve))
const altra = { politicaCreazione: () => ({ livelloAccesso: 'su-richiesta' }) }
const telefono = { daFinestraPC: false, dispositivoId: 'mio-telefono' }
const percorsoStoria = s => join(s.magazzino.cartella, 'creazioni', id, 'storia.jsonl')
const rovina = (s, imp) => writeFileSync(join(s.magazzino.cartella, 'oggetti', imp.replace(':', '-')), '{}')

async function banco(t, n = 2) {
  const b = await seminaGestione(t, { vuota: true })
  for (let i = 1; i <= n; i++) {
    await b.aggiungi(id, { intento: 'Deploy ' + i })
    b.avanza(1000)
  }
  return { ...b, f: b.api(), s: b.servizio }
}

test('UNDO-01 v4→v3→v4→v1→v4 oltre il riavvio senza nuovi sì o nuove versioni', async t => {
  const { api, riapri, s } = await banco(t, 4)
  for (const [da, a] of [[4, 3], [3, 4], [4, 1], [1, 4]]) {
    const f = api(riapri())
    const c = await dettaglio(f)
    const v = c.versioni[a - 1]
    assert.equal(v.puoTornare, true)
    assert.equal(v.richiedeCarta, false)
    assert.ok(v.attivataIl)
    const corpo = torna(c, a)
    const r = await f(base + '/torna', corpo)
    assert.equal(r.stato, 200)
    assert.deepEqual([r.dati.da, r.dati.a, r.dati.creazione.ritornoDisponibile], [da, a, da])
    assert.equal((await f(base + '/torna', corpo)).stato, 409)
    const dopo = await dettaglio(api(riapri()))
    assert.equal(dopo.attiva, a)
    assert.equal(dopo.versioni.length, 4)
    assert.equal((await s.controllaAzione(id, { ...v, azione: 'vai' })).ok, true)
  }
  const storia = s.magazzino.storia(id).voci
  assert.deepEqual(storia.filter(v => v.origine === 'ritorno').map(v => v.versione), [3, 4, 1, 4])
  assert.equal(s.registro.leggi().righe.filter(r => r.evento.tipo === 'creazione.attivata').length, 4)
  assert.ok(s.registro.verifica().ok)
})

test('UNDO-01 la prima attivazione torna in attesa, il telefono può solo spegnere', async t => {
  const { api, f, riapri, s } = await banco(t, 1)
  const c = await dettaglio(f)
  for (const comando of ['annulla-attivazione', 'torna', 'riprova', 'riaccendi', 'riprendi']) {
    assert.equal((await f(base + '/' + comando, target(c), telefono)).stato, 403)
  }
  assert.equal((await f(base + '/annulla-attivazione', target(c))).stato, 200)
  const attesa = await dettaglio(api(riapri()))
  assert.deepEqual([attesa.attiva, attesa.statoVisibile, attesa.inAttesa, attesa.puoRiprendere, attesa.puoRiaccendere],
    [null, 'DA_ATTIVARE', 1, true, false])
  assert.equal((await s.controllaAzione(id, { ...c, azione: 'vai' })).ok, false)
  assert.equal((await f(base + '/riaccendi', target(attesa))).stato, 409)
  const riprendi = { richiediRipresaCreazione: () => ({ ok: true, risposta: Promise.resolve(true) }) }
  assert.equal((await f(base + '/riprendi', target(attesa), riprendi)).stato, 202)
  await passo()
  const on = await dettaglio(f)
  assert.equal(on.stato, 'ACCESA')
  assert.equal((await f(base + '/spegni', target(on), telefono)).stato, 200)
  assert.equal(s.registro.leggi().righe.at(-1).evento.dispositivoId, telefono.dispositivoId)
})

test('UNDO-REVIEW-R7 riprendere la prima attivazione annullata riapre l’anteprima fino al nuovo sì', async t => {
  const { f, api, riapri, s } = await banco(t, 1)
  const c = await dettaglio(f)
  assert.equal((await f(base + '/annulla-attivazione', target(c))).stato, 200)
  const attesa = await dettaglio(f)
  assert.equal(attesa.versioni[0].statoVersione, 'IN_ATTESA')
  const gate = Promise.withResolvers()
  const riprendi = { richiediRipresaCreazione: () => ({ ok: true, risposta: gate.promise }) }
  assert.equal((await f(base + '/riprendi', target(attesa), riprendi)).stato, 202)
  const durante = await dettaglio(api(riapri()))
  assert.equal(durante.versioni[0].statoVersione, 'IN_ANTEPRIMA')
  assert.equal(durante.attiva, null)
  assert.equal((await s.controllaAzione(id, { ...c, azione: 'vai' })).ok, false)
  gate.resolve(true)
  await passo()
  assert.equal((await s.controllaAzione(id, { ...c, azione: 'vai' })).ok, true)
})

test('UNDO-DISCARD-01 Scarta dopo la prima attivazione annullata chiude la candidata conservando la storia',async t => {
  const { f, s } = await banco(t,1)
  await f(base+'/annulla-attivazione',target(await dettaglio(f)))
  const attesa = await dettaglio(f)
  const riprendi = { richiediRipresaCreazione: () => ({ ok:true, risposta:Promise.resolve(false) }) }
  assert.equal((await f(base+'/riprendi',target(attesa),riprendi)).stato,202)
  await passo()
  const scartata = await dettaglio(f)
  assert.equal(scartata.inAttesa,null)
  assert.equal(scartata.versioni[0].statoVersione,'SCARTATA')
  assert.equal(s.scheda(id).versioni.length,1)
})

test('UNDO-POLICY-01 politica cambiata, nuova carta e nessuna attivazione automatica o tardiva', async t => {
  const { f, s } = await banco(t)
  for (const fine of ['automatico', 'interrotta', 'scaduta', 'si']) {
    const c = await dettaglio(f, altra)
    assert.equal(c.versioni[0].richiedeCarta, true)
    const gate = Promise.withResolvers()
    let carta
    const r = await f(base + '/torna', torna(c, 1), { ...altra,
      richiediRipresaCreazione: (_, dati) => { carta = dati; return { ok: true, risposta: gate.promise } } })
    assert.equal(r.stato, 202)
    assert.equal(r.dati.richiedeCarta, true)
    assert.equal(carta.ripristino, true)
    assert.equal(s.scheda(id).attiva, 2)
    if (fine === 'scaduta') await f(base + '/spegni', target(await dettaglio(f)))
    gate.resolve({ approvato: true, [fine]: true })
    await passo()
    assert.equal(s.scheda(id).attiva, fine === 'si' ? 1 : 2)
    if (fine === 'scaduta') assert.equal((await f(base + '/riaccendi', target(await dettaglio(f)))).stato, 200)
  }
})

test('UNDO-POLICY-01 identità, schema stretto, sessione scomparsa o estranea, oggetto sostituito', async t => {
  const { f, s, aggiungi } = await banco(t)
  const c = await dettaglio(f)
  const corpo = torna(c, 1)
  const post = (body, extra) => f(base + '/torna', body, extra)
  assert.equal((await post({ ...corpo, destinazione: { ...corpo.destinazione, approvato: true } })).stato, 400)
  assert.equal((await post({ ...corpo, destinazione: { versione: 1, impronta: c.impronta } })).stato, 409)
  assert.equal((await post(corpo, { politicaCreazione: () => null })).stato, 403)
  rovina(s, c.versioni[0].impronta)
  assert.equal((await post(corpo)).stato, 409)
  await aggiungi(id, { richiesta: { sessionId: 'estranea', messageId: 'altro' } })
  assert.notEqual((await post(torna(await dettaglio(f), 2))).stato, 200)
  assert.equal(s.scheda(id).attiva, 3)
})

test('UNDO-CRASH-01 una transizione privata del secondo append non concede autorità', async t => {
  const { f, s, riapri } = await banco(t)
  const c = await dettaglio(f)
  const prima = readFileSync(s.registro.file)
  assert.equal((await f(base + '/torna', torna(c, 1))).stato, 200)
  writeFileSync(s.registro.file, prima)
  const dopo = riapri()
  assert.equal(dopo.statoDi(id), 'SPENTA')
  assert.equal((await dopo.controllaAzione(id, { ...c.versioni[0], azione: 'vai' })).ok, false)
})

test('GOOD-01 terzo uso durevole e promozione interrotta, ripetizione idempotente', async t => {
  const { f, s, api, riapri } = await banco(t, 1)
  const c = await dettaglio(f)
  for (const k of ['a', 'b', 'b', 'c']) await usa(f, c, k, 'completa')
  assert.equal(s.magazzino.storia(id).voci.filter(v => v.tipo === 'buona').length, 1)
  const file = percorsoStoria(s)
  writeFileSync(file, readFileSync(file, 'utf8').slice(0, -4))
  const r = await usa(api(riapri()), c, 'c', 'completa')
  assert.deepEqual([r.dati.buona, r.dati.apertureRiuscite], [true, 3])
  assert.equal(s.magazzino.storia(id).voci.filter(v => v.tipo === 'buona').length, 1)
})

test('RECOVERY-01 nessuna buona con politica superata, finestra stretta e deduplica fra rotte', async t => {
  const { f, s, api, riapri, avanza } = await banco(t)
  await s.magazzino.segnaBuona(id, 1)
  const c = await dettaglio(f)
  await usa(f, c, 'prima')
  avanza(600000)
  await usa(f, c, 'a')
  await f(id + '/errori', { ...identita(c), aperturaId: 'a', tipo: 'disegnatore' })
  assert.equal((await usa(f, c, 'b')).dati.quarantena, false)
  const r = await usa(api(riapri()), c, 'c', 'errore', altra)
  assert.equal(r.dati.quarantena, true)
  const dopo = await dettaglio(api(riapri()))
  assert.deepEqual([dopo.attiva, dopo.statoVisibile], [null, 'GUASTA'])
  assert.deepEqual(dopo.recupero, r.dati.recupero)
  assert.equal(dopo.recupero.da, 2)
})

test('RECOVERY-01 una copia controllata attende il sì, la guasta resta in cronologia', async t => {
  const { f, api, riapri, s } = await banco(t)
  await s.magazzino.segnaBuona(id, 1)
  const v = await dettaglio(f)
  for (const k of ['a', 'b', 'c']) await usa(f, v, k)
  const c = await dettaglio(api(riapri()))
  assert.equal(c.recupero.puoRiprovare, true)
  assert.deepEqual([c.recupero.da, c.recupero.a], [2, 1])
  assert.equal((await f(base + '/torna', torna(c, 2))).stato, 409)
  const corpo = { ...target(c), guasta: identita(v) }
  const r = await f(base + '/riprova', corpo)
  assert.equal(r.stato, 202)
  assert.deepEqual(r.dati, { id, versioneProssima: 3, origine: 2 })
  assert.equal((await f(base + '/riprova', corpo)).stato, 409)
  const d = await dettaglio(api(riapri()))
  assert.deepEqual([d.attiva, d.inAttesa, d.quarantena], [1, 3, [2]])
  assert.equal(d.versioni[2].approvata, false)
  assert.notEqual(d.versioni[2].impronta, v.impronta)
  assert.deepEqual((await s.documento(id, 3)).documento, (await s.documento(id, 2)).documento)
  const gate = Promise.withResolvers()
  assert.equal((await f(base + '/riprendi', { ...identita(d.versioni[2]), revisione: d.revisione },
    { richiediRipresaCreazione: () => ({ ok: true, risposta: gate.promise }) })).stato, 202)
  assert.equal(s.scheda(id).attiva, 1)
  gate.resolve(true)
  await passo()
  const dopo = await dettaglio(api(riapri()))
  assert.deepEqual([dopo.attiva, dopo.quarantena, dopo.versioni.length], [3, [2], 3])
})

test('RECOVERY-REVIEW-R7 dopo il ripristino la ricevuta della buona non autorizza la copia della guasta', async t => {
  const { f, s, api, riapri } = await banco(t)
  await s.magazzino.segnaBuona(id, 1)
  const v2 = await dettaglio(f)
  for (const k of ['a', 'b', 'c']) await usa(f, v2, k)
  const prima = await dettaglio(f)
  assert.deepEqual([prima.recupero.da, prima.recupero.a, prima.recupero.puoRiprovare], [2, 1, true])
  const archivio = await f(base + '/archivia', target(prima))
  assert.equal(archivio.stato, 200)
  const ripristino = await f(base + '/ripristina', target(archivio.dati.creazione))
  assert.equal(ripristino.dati.creazione.stato, 'SPENTA')
  // Una ricevuta storica senza transizione riattiva solo v1 e conserva il ritorno automatico.
  await s.registro.aggiungi({ tipo: 'creazione.attivata', idCreazione: id, ...identita(prima.versioni[0]) })
  const dopo = await dettaglio(api(riapri()))
  assert.deepEqual([dopo.stato, dopo.attiva, dopo.quarantena], ['ACCESA', 1, [2]])
  assert.deepEqual([dopo.recupero.da, dopo.recupero.a], [2, 1])
  assert.equal(dopo.recupero.puoRiprovare, false)
})

test('RECOVERY-01 GET di gestione puro, caricamento attivo mette in quarantena un oggetto alterato', async t => {
  const { f, s, riapri } = await banco(t)
  await s.magazzino.segnaBuona(id, 1)
  const c = await dettaglio(f)
  rovina(s, (await s.documento(id, 2)).manifesto.improntaDocumento)
  assert.equal((await dettaglio(f)).statoVisibile, 'GUASTA')
  assert.deepEqual(s.magazzino.puntatori(id).quarantena, [])
  assert.equal((await f(id + '/versioni/2/documento')).stato, 404)
  assert.deepEqual(riapri().scheda(id).quarantena, [2])
})

test('RECOVERY-START-01 alla partenza il PC verifica anche una attiva già proiettata guasta', async t => {
  const { f, s } = await banco(t)
  await s.magazzino.segnaBuona(id,1)
  rovina(s,(await s.documento(id,2)).manifesto.improntaDocumento)
  await f('gestione')
  assert.deepEqual(s.magazzino.puntatori(id).quarantena,[])
  const elenco = (await f('')).dati.creazioni
  assert.deepEqual(elenco.find(x => x.id === id).quarantena,[2])
  assert.equal((await dettaglio(f)).attiva,1)
})

test('RECOVERY-CHECK-03 la copia ricompila il sorgente, verifica il documento e ripete i controlli', async t => {
  const { validaCreazione } = await import('../src/evoluzione/validatore.mjs')
  const { f, s, politicaOra } = await banco(t, 1)
  await s.magazzino.segnaBuona(id, 1)
  const sorgente = 'root = Pagina("Orari", [Testo("Treni")])'
  const manifesto = { sorgente, gradino: 'L0', intento: 'Orari', richiesta: { sessionId: 'mia', messageId: 'giro2' },
    posti: [{ tipo: 'pagina' }], capacita: { legge: [], fa: [], rete: [] } }
  const compila = versione => validaCreazione({ sorgente, manifesto, superficie: { idCreazione: id, id: 'principale', versione } })
  const v = await salvaV1(s.magazzino, id, { manifesto, documento: compila(2).compilato.documento })
  await s.submit({ idCreazione: id, versione: 2, politicaOra, chiediApprovazioneFn: async () => true })
  for (const k of ['a', 'b', 'c']) await usa(f, v, k)
  assert.equal((await f(base + '/riprova', { ...target(await dettaglio(f)), guasta: identita(v) })).stato, 202)
  const carta = await f(base + '/carta/3')
  assert.equal(carta.dati.controlli.superati, 9)
  assert.deepEqual((await s.documento(id, 3)).documento, compila(3).compilato.documento)
  const eventi = s.registro.leggi().righe.map(r => r.evento)
  const approvata = eventi.find(e => e.tipo === 'creazione.attivata' && e.versione === 2)
  const controllo = eventi.find(e => e.tipo === 'creazione.controllata' && e.versione === 3)
  assert.equal(controllo.improntaPolitica, approvata.improntaPolitica, 'il controllo si riferisce alla richiesta della copia')
  assert.equal(s.scheda(id).attiva, 1)
})

test('RECOVERY-CHECK-04 un sorgente incoerente con il documento approvato non genera una copia', async t => {
  const { f, s, aggiungi } = await banco(t, 1)
  await s.magazzino.segnaBuona(id, 1)
  const v = await aggiungi(id, { sorgente: 'root = Pagina("Altro", [Testo("Differente")])' })
  for (const k of ['a', 'b', 'c']) await usa(f, v, k)
  const r = await f(base + '/riprova', { ...target(await dettaglio(f)), guasta: identita(v) })
  assert.equal(r.stato, 409)
  assert.equal(s.scheda(id).versioni.length, 2)
  assert.equal(s.scheda(id).attiva, 1)
})

test('UNDO-POLICY-02 una firma di politica copiata su una ricevuta legacy non permette il ritorno immediato', async t => {
  const { f, s, aggiungi } = await banco(t, 1)
  const { versione, impronta, improntaPolitica } = s.registro.leggi().righe.at(-1).evento
  await s.registro.aggiungi({ tipo: 'creazione.attivata', idCreazione: id, versione, impronta, improntaPolitica })
  await aggiungi(id, { intento: 'Nuova' })
  const c = await dettaglio(f)
  assert.equal(c.versioni[0].richiedeCarta, true)
  assert.notEqual((await f(base + '/torna', torna(c, 1))).stato, 200)
  assert.equal(s.scheda(id).attiva, 2)
})

test('RECOVERY-CRASH-02 copia interrotta prima dei controlli, buona al sicuro e nuova prova possibile', async t => {
  const { f, api, riapri, s, politicaOra } = await banco(t)
  await s.magazzino.segnaBuona(id, 1)
  const v = await dettaglio(f)
  for (const k of ['a', 'b', 'c']) await usa(f, v, k)
  const prima = readFileSync(s.registro.file)
  const prova = async () => f(base + '/riprova', { ...target(await dettaglio(f)), guasta: identita(v) })
  assert.equal((await prova()).stato, 202)
  writeFileSync(s.registro.file, prima)
  const b = riapri()
  const c = await dettaglio(api(b))
  assert.deepEqual([c.attiva, c.inAttesa, c.puoRiprendere, c.recupero.puoRiprovare], [1, null, false, true])
  assert.equal((await b.submit({ idCreazione: id, versione: 3, politicaOra, chiediApprovazioneFn: async () => true })).ok, false)
  const r = await prova()
  assert.equal(r.dati.versioneProssima, 4)
  assert.equal(s.scheda(id).attiva, 1)
})

test('UNDO-TIME-R2 il ritorno conserva anche la prima attivazione dopo riavvio', async t => {
  const b = await banco(t)
  const prima = (await dettaglio(b.f)).versioni.at(-1).attivataIl
  b.avanza(600000)
  for (const n of [1,2]) assert.equal((await b.f(base+'/torna', torna(await dettaglio(b.f),n))).stato,200)
  const v = (await dettaglio(b.api(b.riapri()))).versioni.at(-1)
  assert.notEqual(v.attivataIl,prima)
  assert.equal(v.primaAttivataIl,prima)
})
