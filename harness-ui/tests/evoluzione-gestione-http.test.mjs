import { salvaV1 } from './aiuto/manifesto-v1.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { Readable } from 'node:stream'
import { existsSync, mkdtempSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createHttpApp } from '../src/http-app.mjs'
import { ORIGINE_REMOTA } from '../src/origine-remota.mjs'
import { creaChiamataInterna } from '../src/remoto/chiamata-interna.mjs'
import { creaOperazioni } from '../src/remoto/operazioni.mjs'
import { createSessionRegistry } from '../src/session-registry.mjs'
import { creaPorteDellEvoluzione } from '../src/evoluzione/servizio.mjs'
import { creaRotteCreazioni } from '../src/evoluzione/rotte.mjs'
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs'

const pc = 'a'.repeat(64)
const target = ({ versione, impronta, revisione }) => ({ versione, impronta, revisione })
const passo = () => new Promise(resolve => setImmediate(resolve))

// La richiesta attraversa createHttpApp e il registro vero senza aprire socket.
async function banco(t, rispondi) {
  const cartellaDati = mkdtempSync(join(tmpdir(), 'talos-gestione-http-'))
  let accesa = true, run, fine, giro = 0
  const porte = () => creaPorteDellEvoluzione({ cartellaDati, accesoOra: () => accesa })
  const p = porte()
  if (rispondi) p.perHttp.creazioni.rispondi = rispondi
  const sessionRegistry = createSessionRegistry({ ...p.perNucleo, cartellaStore: join(cartellaDati, 'sessioni'),
    guardaWorkspaceFn: () => () => {}, modello: 'finto', chiave: 'finta', cartellaEsisteFn: () => true,
    preparaEsecuzioneFn: () => ({ cartella: cartellaDati, comandoProva: null, task: { id: 'task', consegna: 'Crea la pagina Server di casa' } }),
    avviaSessioneFn: input => {
      run = input
      const runId = 'giro' + ++giro
      input.onEvento({ type: 'RunStarted', threadId: 't', runId })
      return new Promise(resolve => {
        fine = () => {
          input.onEvento({ type:'RunFinished', threadId:'t', runId, outcome:{ type:'success' }, result:{ detto:'ok' } })
          resolve({ ok:true, esito:{ detto:'ok', comeFinita:'concluso',
            messaggiFinali:[{ role:'user', content:'Crea la pagina Server di casa' },{ role:'assistant', content:'ok' }] } })
        }
      })
    } })
  t.after(async () => { await p.servizio.ferma(); await sessionRegistry.chiudi?.(); rimuoviCartellaDiProva(cartellaDati) })
  const { sessionId } = sessionRegistry.avvia('task', { permessiScelto: 'Full access', modalitaOperativaScelta: 'normale' })
  const crea = args => run.onCreazioniFn(args)
  const { id } = await crea({ action: 'propose', intento: 'Server di casa' })
  assert.ok(id)
  const scrivi = source => crea({ action: 'write', id, source })
  assert.equal((await scrivi('root = Pagina("Server di casa", [Testo("Stato")])')).ok, true)
  assert.equal((await crea({ action: 'submit', id })).ok, true)
  const pending = () => sessionRegistry.domandaInAttesa(sessionId, { daFinestraPC: true })
  // The «Activate» card now opens after the asynchronous lock wait: wait for it, bounded.
  const attendiCarta = async () => { for (let i = 0; i < 500 && !pending()?.requestId; i++) await new Promise(r => setTimeout(r, 2)); return pending() }
  assert.ok((await attendiCarta())?.requestId)
  const gestore = porte => createHttpApp({ senzaGettone: 'prove', staticHandler: async () => null, sessionRegistry,
    ...porte.perHttp, gettoneFinestraPC: pc })
  const app = (porte = p) => {
    const handler = gestore(porte)
    return async (path, corpo, { method = corpo === undefined ? 'GET' : 'POST', remoto, finestra = pc, origin = 'http://127.0.0.1:5182' } = {}) => {
      const body = typeof corpo === 'string' ? corpo : JSON.stringify(corpo)
      const req = Object.assign(Readable.from(body ? [Buffer.from(body)] : []), {
        method, url: '/api/v1/' + (path.startsWith('sessions/') ? path : 'creazioni/' + path),
        socket: { localPort: 5182, remoteAddress: '127.0.0.1' },
        headers: { host: '127.0.0.1:5182', origin, 'sec-fetch-site': 'same-origin', 'x-talos-finestra-pc': finestra,
          'content-type': 'application/json', 'content-length': String(Buffer.byteLength(body ?? '')) },
      })
      if (remoto) req[ORIGINE_REMOTA] = remoto === true ? { dispositivoId: 'altro' } : remoto
      const fine = Promise.withResolvers()
      const res = {
        setHeader() {},
        writeHead(status, headers) { this.status = status; this.headers = new Headers(headers) },
        end(bytes) { fine.resolve(JSON.parse(String(bytes))) },
      }
      handler(req, res)
      const json = await fine.promise
      return { status: res.status, headers: res.headers, ...json }
    }
  }
  const http = app()
  const approva = (requestId, approvato = true, extra) => http('sessions/' + sessionId + '/approve', { requestId, approvato }, extra)
  const path = id + '/gestione'
  const leggi = async () => {
    const r = await http(path)
    assert.equal(r.status, 200, JSON.stringify(r.error))
    return r.data.creazione
  }
  const ponte = () => creaOperazioni({ ...p.perRemoto, sessionRegistry, chiama: creaChiamataInterna({ httpApp: gestore(p), porta: 5182 }) })
  return { id, path, pending, attendiCarta, http, approva, leggi, scrivi, crea, sessionRegistry, sessionId, servizio: p.servizio, ponte,
    concludi: async () => { fine(); await passo(); await sessionRegistry.attendiAssestamento(sessionId) },
    ospite: () => run.onCreazioniFn,
    messaggio: () => run.messaggiIniziali?.at(-1)?.content,
    riavvia: () => app(porte()), spegni: () => { accesa = false } }
}

test('CARD-EDIT-HTTP-01 richiesta a parole, stesso id, nuova rete, rifiuto e seguito indipendente', async t => {
  const { id, http, path, pending, approva, leggi, concludi, crea, scrivi, messaggio, sessionRegistry, sessionId } = await banco(t)
  await approva(pending().requestId)
  await passo()
  await concludi()
  const testo = 'Mostarmi ance lo stato da https://example.org'
  const r = await http(path+'/modifica',{ ...target(await leggi()), testo })
  assert.equal(r.status,202)
  await passo()
  assert.equal(messaggio(),testo)
  const proposta = { action:'propose', intento:'Server di casa', capacita:{
    legge:[{ id:'sito', capacita:'web.get', dominio:'https://example.org', aggiornaOgni:300 }], rete:['https://example.org'] } }
  assert.equal((await crea(proposta)).id,id)
  assert.ok((await scrivi('root = Pagina("Server di casa", [Testo("Stato nuovo")])')).ok)
  assert.ok((await crea({ action:'submit', id })).ok)
  const d = (await http(path+'/carta/2')).data
  assert.equal(d.tipo,'intera')
  assert.equal(d.origine.messageId,'giro2')
  assert.deepEqual(d.capacita.rete,['https://example.org'])
  await approva(d.requestId,false)
  await passo()
  assert.equal((await leggi()).attiva,1)
  await concludi()
  sessionRegistry.resume(sessionId,'Ora crea una pagina separata')
  await passo()
  const altra = await crea(proposta)
  assert.ok(altra.id)
  assert.notEqual(altra.id,id)
})

test('CARD-PHONE-02 il catalogo distingue la finestra autenticata dal ponte e dalle secondarie', async t => {
  const { http } = await banco(t)
  assert.equal((await http('gestione')).data.finestraPC, true)
  const ponte = await http('gestione',undefined,{ remoto:true })
  assert.equal(ponte.status, 403)
  assert.equal(ponte.data, undefined)
  assert.equal((await http('gestione',undefined,{ finestra:'altra' })).data.finestraPC, false)
})

// Il parser scarta i nomi sconosciuti. Esponiamo la funzione successiva solo in questa istanza.
async function gestioneSenzaParser() {
  const originale = new URL('../src/evoluzione/rotte.mjs', import.meta.url).href
  const istanza = originale + '?senza-parser'
  const gancio = registerHooks({ load(url, contesto, next) {
    if (url !== istanza) return next(url, contesto)
    const modulo = next(originale, contesto)
    return { ...modulo, source: Buffer.from(modulo.source).toString('utf8') + '\nexport { gestisci }\n' }
  } })
  try { return (await import(istanza)).gestisci }
  finally { gancio.deregister() }
}

test('PHONE-COMMAND-R7 dopo il parser il telefono può spegnere ma non inviare comandi sconosciuti', async () => {
  const gestisci = await gestioneSenzaParser()
  const gestione = { comando: (_, nome) => ({ nome }) }
  const corpo = { versione: 1, impronta: 'sha256:' + pc, revisione: 'sha256:' + pc }
  const porte = { method: 'POST', daFinestraPC: false, dispositivoId: 'mio-telefono' }
  const invia = comando => gestisci(gestione, { id: 'crz_deploy01', comando }, corpo, undefined, porte)
  assert.deepEqual(await invia('spegni'), { stato: 200, dati: { nome: 'spegni' } })
  for (const nome of ['riavvia', 'attiva', 'rimuovi']) {
    assert.deepEqual(await invia(nome), { stato: 403, errore: { code: 'SOLO_SU_QUESTO_PC' } }, nome)
  }
})

test('PHONE-VALUES-R7 la rotta respinge ogni accensione prima di delegare le impostazioni', async () => {
  const ricevute = []
  const gestione = { impostazioni: (_, corpo) => { ricevute.push(corpo.modifiche); return corpo.modifiche } }
  const rispondi = creaRotteCreazioni({ servizio: { gestione }, accesoOra: () => true })
  const invia = modifiche => rispondi({ method: 'POST', percorso: '/api/v1/creazioni/gestione/impostazioni',
    daFinestraPC: false, dispositivoId: 'mio-telefono', corpo: { revisione: 'sha256:' + pc, modifiche } })
  assert.equal((await invia({ accesa: false })).stato, 200)
  for (const modifiche of [{ accesa: true }, { accesa: false, proposte: true }]) {
    assert.deepEqual(await invia(modifiche), { stato: 403, errore: { code: 'SOLO_SU_QUESTO_PC' } })
  }
  assert.deepEqual(ricevute, [{ accesa: false }])
})

test('PHONE-HTTP-R7 HTTP inoltra lo spegnimento solo con un identificativo di dispositivo valido', async t => {
  const ricevuti = []
  const { http } = await banco(t, ({ dispositivoId }) => {
    ricevuti.push(dispositivoId)
    return { stato: 200, dati: {} }
  })
  const corpo = { revisione: 'sha256:' + pc, modifiche: { accesa: false } }
  const invia = remoto => http('gestione/impostazioni', corpo, { remoto, finestra: '' })
  assert.equal((await invia({ dispositivoId: 'mio-telefono' })).status, 200)
  for (const origine of [{}, { dispositivoId: 7 }, { dispositivoId: '' }]) {
    const r = await invia(origine)
    assert.deepEqual([r.status, r.error?.code], [403, 'SOLO_SU_QUESTO_PC'])
  }
  assert.deepEqual(ricevuti, ['mio-telefono'])
})

test('CARD-HTTP-01 sola richiesta viva del PC, rifiuto, cache e disattivazione', async t => {
  const { http, path, pending, approva, leggi, sessionId, spegni } = await banco(t)
  const carta = path + '/carta/1'
  const r = await http(carta)
  assert.equal(r.status, 200)
  assert.equal(r.headers.get('cache-control'), 'private, no-store')
  assert.equal(r.data.requestId, pending().requestId)
  assert.equal(r.data.origine.sessionId, sessionId)
  assert.equal(r.data.origine.messageId, 'giro1')
  assert.equal(r.data.controlli.superati, 9)
  assert.equal(JSON.stringify(r.data).includes('root ='), false)
  assert.equal((await http(carta, undefined, { finestra: '' })).data?.requestId, undefined)
  assert.equal((await http(carta, undefined, { remoto: true })).status, 403)
  assert.equal((await http(carta + '?x=1')).status, 400)
  assert.equal((await http(path + '/carta/2')).status, 404)
  await approva(r.data.requestId, false)
  await passo()
  assert.equal((await leggi()).versioni[0].statoVersione, 'SCARTATA')
  assert.equal((await http(carta)).data?.requestId, undefined)
  spegni()
  assert.equal((await http(carta)).status, 404)
})

test('PHONE-OFF-01 ponte autenticato spegne senza poter cambiare versione, permessi o dare un sì', async t => {
  const { id, path, http, pending, approva, leggi, ponte, spegni } = await banco(t)
  await approva(pending().requestId)
  await passo()
  const remoto = ponte()
  const corpo = target(await leggi())
  for (const op of ['modifica','torna','riprova','annulla-attivazione','riaccendi','spegni']) {
    assert.equal((await http(path + '/' + op, corpo, { finestra: '' })).status, 403)
    if (op !== 'spegni') assert.equal((await http(path + '/' + op, corpo, { remoto: true })).status, 403)
  }
  assert.equal((await http(path + '/modifica', { ...corpo, testo: '  ' })).status, 400)
  assert.equal((await http(path + '/modifica', { ...corpo, testo: 'prova', id })).status, 400)
  const op = 'creazioni.spegni'
  assert.ok(remoto.elenco().includes(op))
  await assert.rejects(remoto.esegui(op, { id, corpo }, {}), { code: 'UNKNOWN_OPERATION' })
  const r = await remoto.esegui(op, { id, corpo }, { dispositivo: { id: 'mio-telefono' } })
  assert.equal(r.stato, 'SPENTA')
  assert.equal((await leggi()).stato, 'SPENTA')
  spegni()
  assert.equal(remoto.elenco().includes(op), false)
})

test('MANAGE-01 HTTP buste, origine, 4 KiB, campi chiusi, query solo sul catalogo', async t => {
  const { http, path, leggi } = await banco(t)
  const r = await http('gestione?q=server')
  assert.equal(r.status, 200)
  assert.equal(r.ok, true)
  assert.equal(r.headers.get('cache-control'), 'private, no-store')
  assert.equal(r.data.totaleTrovato, 1)
  assert.equal((await http('gestione?q=' + '😀'.repeat(120))).status, 200)
  const c = target(await leggi())
  for (const [url, body] of [['gestione?x=1'], ['gestione?q=a&q=b'], ['gestione?filtro=tutte&filtro=tutte'],
    ['gestione?filtro=all'], ['gestione?q=' + '😀'.repeat(121)], [path + '?q=a'], [path + '/archivia?x=1', c],
    ...['{', { ...c, v: 1 }, { ...c, versione: 0 }, { ...c, versione: 1.1 }, { ...c, impronta: 'abc' },
      { ...c, revisione: 'A'.repeat(64) }, { ...c, sessionId: 'altra' }, [], null].map(b => [path + '/archivia', b])]) {
    const no = await http(url, body)
    assert.equal(no.status, 400, url)
    assert.equal(no.error.code, 'GESTIONE_NON_VALIDA', url)
    assert.equal(no.headers.get('cache-control'), 'private, no-store')
  }
  assert.equal((await http(path + '/archivia', { ...c, x: 'x'.repeat(4096) })).status, 413)
  assert.equal((await http('crz_x/gestione')).status, 404)
  const metodo = await http(path + '/archivia')
  assert.equal(metodo.status, 405)
  assert.equal(metodo.headers.get('allow'), 'POST')
  for (const opzioni of [{ finestra: 'b'.repeat(64) }, { remoto: true }, { origin: 'https://other.invalid' }]) {
    const r = await http(path + '/archivia', c, opzioni)
    assert.equal(r.status, 403)
    assert.equal(r.error.code, 'SOLO_SU_QUESTO_PC')
  }
})

test('MANAGE-02 HTTP Non ora, riavvio del servizio, nuova carta nella chat di origine e consenso PC', async t => {
  const { http, path, pending, approva, leggi, riavvia, sessionRegistry, id, sessionId } = await banco(t)
  const prima = await leggi()
  assert.equal(prima.versioni[0].statoVersione, 'IN_ANTEPRIMA')
  assert.equal(prima.controlli.esito, 'verde')
  assert.equal(prima.richiesta.sessionId, sessionId)
  assert.equal(prima.richiesta.messageId, 'giro1')
  assert.equal(sessionRegistry.politicaCreazione({ sessionId, messageId: 'inesistente' }), null)
  const { requestId } = pending()
  assert.equal((await http(path + '/riprendi', target(prima))).error.code, 'APPROVAZIONE_PENDENTE')
  assert.equal((await http(path + '/non-ora', { ...target(prima), requestId: 'altro' })).status, 409)
  assert.equal(pending().requestId, requestId)
  const r = await http(path + '/non-ora', { ...target(prima), requestId })
  assert.equal(r.status, 200)
  assert.equal(r.data.creazione.inAttesa, 1)
  assert.ok(!pending()?.requestId)
  const dopo = riavvia()
  const c = (await dopo(path)).data.creazione
  assert.equal(c.versioni[0].statoVersione, 'IN_ATTESA')
  assert.equal(c.puoRiprendere, true)
  const nuova = await dopo(path + '/riprendi', target(c))
  assert.equal(nuova.status, 202)
  assert.deepEqual(nuova.data, { id, versione: 1, statoVersione: 'IN_ANTEPRIMA' })
  const carta = pending()
  assert.notEqual(carta.requestId, requestId)
  assert.equal(carta.azione.impronta, prima.impronta)
  assert.equal(sessionRegistry.domandaInAttesa(sessionId).requestId, undefined)
  assert.equal((await approva(requestId)).status, 409)
  assert.equal((await approva(carta.requestId, true, { finestra: '' })).status, 403)
  assert.equal((await leggi()).attiva, null)
  assert.equal((await approva(carta.requestId)).status, 200)
  await passo()
  const attiva = await leggi()
  assert.equal(attiva.attiva, 1)
  assert.equal(attiva.inAttesa, null)
  const off = (await http(path + '/spegni', target(attiva))).data.creazione
  assert.equal((await dopo(path + '/riaccendi', target(off))).data.creazione.stato, 'ACCESA')
})

test('MANAGE-02 HTTP rifiuto esplicito distinto da Non ora', async t => {
  const { pending, approva, leggi } = await banco(t)
  assert.equal((await approva(pending().requestId, false)).status, 200)
  await passo()
  const c = await leggi()
  assert.equal(c.inAttesa, null)
  assert.equal(c.versioni[0].statoVersione, 'SCARTATA')
  assert.equal(c.puoRiprendere, false)
})

test('MANAGE-02 HTTP aggiornamento in attesa, Non ora solo sulla versione esatta, poi ripresa', async t => {
  const { id, pending, approva, leggi, http, path, crea, scrivi, servizio } = await banco(t)
  assert.equal((await approva(pending().requestId)).status, 200)
  await passo()
  assert.equal((await scrivi('root = Pagina("Server nuovo", [Testo("Aggiornato")])')).ok, true)
  assert.equal((await crea({ action: 'submit', id })).ok, true)
  await servizio.svuota({ fermaAllaCarta: true }) // the person sees the card only once it is open: read the revision then
  const c = await leggi()
  assert.deepEqual([c.attiva, c.inAttesa, c.statoVisibile], [1, 2, 'ACCESA'])
  const { requestId } = pending()
  assert.equal((await http(path + '/non-ora', { ...target(c), requestId })).status, 409)
  const seconda = { versione: 2, impronta: c.versioni[1].impronta, revisione: c.revisione }
  assert.equal((await http(path + '/non-ora', { ...seconda, requestId })).status, 200)
  const differita = await leggi()
  assert.equal(differita.attiva, 1)
  assert.equal(differita.versioni[1].statoVersione, 'IN_ATTESA')
  assert.equal((await http(path + '/riprendi', { ...seconda, revisione: differita.revisione })).status, 202)
  assert.equal((await approva(pending().requestId)).status, 200)
  await passo()
  assert.equal((await leggi()).attiva, 2)
})

test('MANAGE-OFF-01 HTTP chiusura durante la ripresa', async t => {
  const { pending, approva, leggi, path, http, spegni, servizio, id } = await banco(t)
  await http(path + '/non-ora', { ...target(await leggi()), requestId: pending().requestId })
  assert.equal((await http(path + '/riprendi', target(await leggi()))).status, 202)
  spegni()
  await approva(pending().requestId)
  await passo()
  assert.equal(servizio.scheda(id).attiva, null)
  assert.equal((await http('gestione')).status, 404)
})

test('MANAGE-DELETE-01 archivio, conferma separata PC, oggetto condiviso e traccia dopo riavvio', async t => {
  const { id, path, pending, approva, leggi, http, servizio, riavvia, scrivi } = await banco(t)
  await approva(pending().requestId)
  await passo()
  const prima = await leggi()
  const { magazzino: m } = servizio
  const doc = (await servizio.documento(id, 1)).documento
  const altro = 'crz_condivisa'
  // v1: another creation cannot save this creation's surface (refused at save, nothing written), so no lawful
  // record shares a surface document across creations. Another creation keeps its own objects through the delete.
  await assert.rejects(async () => await salvaV1(m, altro, { manifesto: { superfici: [] }, documento: doc }),
    e => e.codice === 'superficieDiUnAltraCreazione')
  assert.equal(existsSync(join(m.cartella, 'creazioni', altro, 'storia.jsonl')), false)
  const suo = { createSurface: { surfaceId: altro + '.principale.1.pagina.1', components: doc.createSurface.components } }
  const proprio = await salvaV1(m, altro, { manifesto: {}, documento: suo })
  assert.equal((await http(path + '/elimina-per-sempre', target(prima))).status, 409)
  assert.equal((await http(path + '/archivia', target(prima))).status, 200)
  assert.equal((await scrivi('root = Pagina("Nuova", [Testo("X")])')).ok, false)
  const c = await leggi()
  const elimina = () => http(path + '/elimina-per-sempre', target(c))
  assert.equal((await elimina()).status, 202)
  assert.equal(pending().azione.tipo, 'creazione.elimina')
  assert.equal(pending().azione.cancellazioneCritica, true)
  await approva(pending().requestId, false)
  await passo()
  assert.equal((await leggi()).stato, 'ARCHIVIATA')
  assert.equal((await elimina()).status, 202)
  assert.equal((await approva(pending().requestId, true, { finestra: 'altro' })).status, 403)
  await approva(pending().requestId)
  await passo()
  assert.equal((await riavvia()(path)).status, 404)
  assert.equal((await riavvia()(path + '/ripristina', target(c))).status, 404)
  assert.equal((await http(id + '/versioni/1/documento')).status, 404)
  assert.equal(servizio.scheda(id), null)
  assert.equal(existsSync(join(m.cartella, 'creazioni', id, 'storia.jsonl')), false)
  assert.throws(() => m.prendi(c.impronta), { code: 'oggettoMancante' })
  assert.deepEqual(m.ispezionaVersione(altro, 1).documento, suo, 'the objects another creation names survive')
  assert.equal(m.ispezionaVersione(altro, 1).impronta, proprio.impronta)
  assert.equal(servizio.registro.leggi().righe.at(-1).evento.tipo, 'creazione.eliminata')
  assert.equal(servizio.registro.verifica().ok, true)
})

test('MANAGE-RESTORE-06 HTTP un nuovo sì sul PC, anche dopo rifiuto, riavvio e secondo archivio', async t => {
  const { http, path, approva, pending, leggi, riavvia, servizio, id } = await banco(t)
  const vecchia = pending().requestId
  await approva(vecchia)
  await passo()
  const prima = await leggi()
  const arch = (await http(path + '/archivia', target(prima))).data.creazione
  const ripristino = await http(path + '/ripristina', target(arch))
  assert.equal(ripristino.status, 200)
  const dopo = riavvia()
  const c = (await dopo(path)).data.creazione
  assert.deepEqual(c.versioni, prima.versioni)
  assert.equal(c.puoRiaccendere, false)
  assert.equal(c.puoRiprendere, true)
  assert.ok(!pending()?.requestId)
  assert.equal((await dopo(path + '/riaccendi', target(c))).error.code, 'NUOVA_APPROVAZIONE_RICHIESTA')
  assert.equal((await dopo(path + '/riprendi', target(c))).status, 202)
  const carta = pending()
  assert.notEqual(carta.requestId, vecchia)
  assert.equal(carta.azione.impronta, prima.impronta)
  assert.equal(carta.azione.soloSuQuestoPC, true)
  assert.equal((await approva(vecchia)).status, 409)
  assert.equal((await approva(carta.requestId, true, { remoto: true })).status, 403)
  assert.equal((await leggi()).stato, 'SPENTA')
  await approva(carta.requestId, false)
  await passo()
  assert.deepEqual((await leggi()).versioni, prima.versioni)
  assert.equal((await dopo(path + '/riprendi', target(await leggi()))).status, 202)
  assert.notEqual(pending().requestId, carta.requestId)
  assert.equal((await approva(pending().requestId)).status, 200)
  await passo()
  const on = await leggi()
  assert.equal(on.stato, 'ACCESA')
  assert.deepEqual(on.versioni, prima.versioni)
  const off = (await http(path + '/spegni', target(on))).data.creazione
  assert.equal(off.puoRiaccendere, true)
  const seconda = (await http(path + '/archivia', target(off))).data.creazione
  const bis = (await http(path + '/ripristina', target(seconda))).data.creazione
  assert.equal(bis.puoRiaccendere, false)
  assert.equal(servizio.statoDi(id), 'SPENTA')
})

test('MANAGE-RESTORE-07 HTTP il telefono ripristina dal ponte, senza carta né accensione', async t => {
  const { id, http, path, approva, pending, leggi, ponte, servizio, spegni } = await banco(t)
  await approva(pending().requestId)
  await passo()
  const arch = (await http(path + '/archivia', target(await leggi()))).data.creazione
  const corpo = target(arch)
  const remoto = ponte()
  const op = 'creazioni.ripristina'
  assert.ok(remoto.elenco().includes(op))
  const telefono = { dispositivo: { id: 'mio-telefono' } }
  await assert.rejects(remoto.esegui(op, { id, corpo }, {}), { code: 'UNKNOWN_OPERATION' })
  await assert.rejects(remoto.esegui(op, { id: '../altro', corpo }, telefono), { code: 'BAD_MESSAGE' })
  await assert.rejects(remoto.esegui(op, { id, corpo: { ...corpo, approvato: true } }, telefono), { code: 'GESTIONE_NON_VALIDA' })
  assert.equal((await http(path + '/ripristina', corpo, { finestra: '' })).status, 403)
  const r = await remoto.esegui(op, { id, corpo }, telefono)
  const c = await leggi()
  assert.deepEqual(r, { id, stato: 'SPENTA', ...target(c) })
  assert.equal(c.statoVisibile, 'SPENTA')
  assert.deepEqual(c.versioni, arch.versioni)
  assert.equal(servizio.statoDi(id), 'SPENTA')
  assert.ok(!pending()?.requestId)
  const e = servizio.registro.leggi().righe.at(-1).evento
  assert.deepEqual([e.tipo, e.origine, e.dispositivoId], ['creazione.ripristinata', 'telefono', 'mio-telefono'])
  for (const azione of ['riaccendi', 'riprendi', 'archivia', 'elimina-per-sempre']) {
    assert.equal((await http(path + '/' + azione, target(c), { remoto: true })).status, 403)
  }
  assert.equal((await leggi()).stato, 'SPENTA')
  spegni()
  assert.equal(remoto.elenco().includes(op), false)
  await assert.rejects(remoto.esegui(op, { id, corpo }, telefono), { code: 'UNKNOWN_OPERATION' })
})

test('MANAGE-RESTORE-08 HTTP una versione mai accesa torna in Spente e richiede la carta', async t => {
  const { http, path, approva, pending, leggi } = await banco(t)
  await http(path + '/non-ora', { ...target(await leggi()), requestId: pending().requestId })
  const arch = (await http(path + '/archivia', target(await leggi()))).data.creazione
  const r = await http(path + '/ripristina', target(arch))
  assert.equal(r.status, 200)
  const c = r.data.creazione
  assert.deepEqual([c.statoVisibile, c.attiva, c.puoRiprendere], ['SPENTA', null, true])
  assert.equal((await http(path + '/riprendi', target(c))).status, 202)
  await approva(pending().requestId)
  await passo()
  assert.equal((await leggi()).stato, 'ACCESA')
})

test('MANAGE-RESTORE-11 HTTP differimento e sì tardivo dopo un secondo ripristino', async t => {
  const { http, path, approva, pending, leggi } = await banco(t)
  await approva(pending().requestId)
  await passo()
  const ripristina = async () => {
    const arch = await http(path + '/archivia', target(await leggi()))
    assert.equal(arch.status, 200)
    const r = await http(path + '/ripristina', target(arch.data.creazione))
    assert.equal(r.status, 200)
    return r.data.creazione
  }
  const spenta = await ripristina()
  assert.equal((await http(path + '/riprendi', target(spenta))).status, 202)
  const differita = await http(path + '/non-ora', { ...target(await leggi()), requestId: pending().requestId })
  assert.equal(differita.status, 200)
  assert.equal(differita.data.creazione.puoRiaccendere, false)
  assert.equal((await http(path + '/riprendi', target(differita.data.creazione))).status, 202)
  const carta = pending()
  await ripristina()
  await approva(carta.requestId)
  await passo()
  const c = await leggi()
  assert.equal(c.stato, 'SPENTA')
  assert.equal(c.puoRiaccendere, false)
  assert.equal(c.puoRiprendere, true)
  assert.deepEqual(c.versioni, spenta.versioni)
})

test('MANAGE-RESTORE-12 HTTP la nuova carta della versione ripristinata non approva un aggiornamento differito', async t => {
  const { id, http, path, approva, pending, leggi, scrivi, crea, servizio } = await banco(t)
  await approva(pending().requestId)
  await passo()
  await scrivi('root = Pagina("Server nuovo", [Testo("Aggiornato")])')
  assert.equal((await crea({ action: 'submit', id })).ok, true)
  await servizio.svuota({ fermaAllaCarta: true }) // the person sees the card only once it is open: read the revision then
  const prima = await leggi()
  const seconda = { versione: 2, impronta: prima.versioni[1].impronta, revisione: prima.revisione }
  assert.equal((await http(path + '/non-ora', { ...seconda, requestId: pending().requestId })).status, 200)
  const arch = (await http(path + '/archivia', target(await leggi()))).data.creazione
  const c = (await http(path + '/ripristina', target(arch))).data.creazione
  assert.deepEqual([c.statoVisibile, c.versione, c.inAttesa], ['SPENTA', 1, 2])
  const errata = await http(path + '/riprendi', { ...target(c), impronta: seconda.impronta })
  assert.equal(errata.status, 409)
  assert.ok(!pending()?.requestId)
  assert.equal((await http(path + '/riprendi', target(c))).status, 202)
  assert.equal(pending().azione.impronta, prima.impronta)
  await approva(pending().requestId)
  await passo()
  const on = await leggi()
  assert.deepEqual([on.stato, on.attiva, on.inAttesa, on.versioni[1].approvata], ['ACCESA', 1, 2, false])
  assert.equal((await http(path + '/riprendi', { ...seconda, revisione: on.revisione })).status, 202)
  assert.equal(pending().azione.impronta, seconda.impronta)
  await approva(pending().requestId, false)
  await passo()
  assert.equal((await leggi()).attiva, 1)
})

test('FREEDOM-BRIDGE-01 aspetto dal dispositivo associato, niente cambi di autorità', async t => {
  const b = await banco(t)
  await b.approva(b.pending().requestId)
  await passo()
  const c = await b.leggi()
  const corpo = { ...target(c), revisioneAspetto:c.revisioneAspetto, modifiche:{nome:'Casa'} }
  assert.equal((await b.http(b.path+'/aspetto',corpo,{finestra:''})).status,403)
  const dispositivo = { dispositivo:{id:'mio-telefono'} }
  const op = b.ponte()
  assert.ok(op.elenco().includes('creazioni.aspetto'))
  const r = await op.esegui('creazioni.aspetto',{id:b.id,corpo},dispositivo)
  assert.equal((r.creazione ?? r).nome,'Casa')
  assert.equal((await b.leggi()).impronta,c.impronta)
  assert.equal((await b.http(b.path+'/aspetto',{...corpo,modifiche:{rete:[]}},{remoto:true})).status,400)
})

test('SETTINGS-BRIDGE-01 un dispositivo spegne, il PC recupera senza riesumare il consenso',async t=>{
  const b=await banco(t)
  const {requestId}=b.pending()
  const url='gestione/impostazioni'
  const lettura=await b.http(url)
  assert.equal(lettura.status,200)
  const spegni={revisione:lettura.data.revisione,modifiche:{accesa:false}}
  assert.equal((await b.http(url,spegni,{finestra:''})).status,403)
  const esito=await b.http(url,spegni,{remoto:true,finestra:''})
  assert.equal(esito.status,200)
  assert.equal(esito.data.accesa,false)
  await passo()
  assert.ok(!b.pending())
  const riaccendi={revisione:esito.data.revisione,modifiche:{accesa:true}}
  assert.equal((await b.http(url,riaccendi,{remoto:true,finestra:''})).status,403)
  assert.equal((await b.http(url,riaccendi)).status,200)
  assert.notEqual((await b.approva(requestId)).status,200)
  assert.notEqual((await b.leggi()).statoVisibile,'ACCESA')
})


test('SETTINGS-SESSION-01 un nuovo giro a interruttore spento non espone il creatore',async t=>{
  const b=await banco(t)
  const url='gestione/impostazioni'
  const {revisione}=(await b.http(url)).data
  assert.equal((await b.http(url,{revisione,modifiche:{accesa:false}})).status,200)
  await b.concludi()
  const esito=b.sessionRegistry.resume(b.sessionId,'Cosa possiamo fare ora?')
  assert.ok(!esito?.erroreAvvio)
  assert.equal(b.ospite(),undefined)
})
