import { salvaV1 } from './aiuto/manifesto-v1.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { seminaGestione } from './aiuto/evoluzione-gestione-fixture.mjs'
import { creaAttrezzoCreazioni } from '../src/evoluzione/attrezzo.mjs'

const id = 'crz_carta001'
const base = id + '/gestione'
const turno = () => new Promise(resolve => setImmediate(resolve))
const nome = 'Rilasci'
const source = 'root = Pagina("Rilasci", [Testo("Ciao")])'
const identita = ({ versione, impronta, revisione }) => ({ id, versione, impronta, revisione })
const proposta = { action: 'propose', intento: nome, posti: [{ tipo: 'pagina' }] }
const capacita = { legge: [{ id:'sito', capacita:'web.get', dominio:'https://example.org', aggiornaOgni:300 }],
  fa: [], rete:['https://example.org'] }

test('CARD-B-BANCO documenti congelati e controlli misurati senza esecutore NAS',async t => {
  for (const pacco of [6,7]) {
    const b = await seminaGestione(t,{ schermo:true, richiesta:{ sessionId:'mia',messageId:'giro1' }, pacco })
    const d = (await b.api()('crz_deploy01/gestione')).dati.creazione
    assert.equal(d.versione,pacco === 7 ? 4 : 3)
    if (pacco === 7) {
      assert.equal(d.ritornoDisponibile,3)
      assert.equal(Date.parse(d.versioni[3].attivataIl), Date.parse('2026-12-14T12:05Z'))
      assert.equal((await b.api()('crz_treni001/gestione')).dati.creazione.recupero.puoRiprovare,true)
    } else {
      const s = (await b.api()('crz_server01/gestione/carta/1')).dati
      assert.equal(s.controlli.superati,9)
      assert.deepEqual(s.capacita.fa,[])
      assert.equal((await b.api()('crz_deploy01/gestione/carta/4')).dati.tipo,'corta')
    }
  }
})

async function avvia(t) {
  const b = await seminaGestione(t, { vuota:true })
  const contesto = { sessionId:'mia', livelloAccesso:'accesso-pieno', politicaOra:b.politicaOra,
    messaggioDelGiro: () => 'primo', chiediApprovazione: async () => true }
  const fn = creaAttrezzoCreazioni({ servizio:b.servizio, idNuovo: () => id })
  for (const arg of [proposta, {action:'write',id,source}, {action:'submit',id}]) assert.equal((await fn(arg,contesto)).ok,true)
  await turno()
  const attiva = (await b.api()(base)).dati.creazione
  const contesto2 = { ...contesto, messaggioDelGiro: () => 'seguito', modificaCreazione: identita(attiva),
    chiediApprovazione: () => new Promise(() => {}) }
  return { ...b, attiva, contesto2, fn: (x, ctx = contesto2) => fn(x, ctx) }
}

test('CARD-B-01 proiezione verificata, esiti documentati e nessun dato di costo fittizio', async t => {
  const { api, attiva, riapri } = await avvia(t)
  const r = await api(riapri())(base+'/carta/1')
  assert.equal(r.stato,200)
  const d = r.dati
  assert.deepEqual([d.schema,d.id,d.tipo,d.nome],['talos.evoluzione.carta.v1',id,'intera',nome])
  assert.deepEqual(identita(d),identita(attiva))
  assert.equal(d.controlli.superati,9)
  assert.equal(d.controlli.esiti.filter(e => e.esito === 'ok').length,9)
  assert.equal(d.costo.costruzione,null)
  assert.deepEqual(d.avvisi,[])
  assert.equal(d.compatibilita.terminale,false)
  assert.equal((await api()(base+'/carta/1',undefined,{politicaCreazione:()=>null})).stato,403)
})

for (const modalita of ['aspetto','autorità','revoca','rete','rifiuto','origine']) test('CARD-EDIT-01 riavvio e ' + modalita, async t => {
  const { riapri, api, contesto2 } = await avvia(t)
  const s = riapri()
  const chiama = creaAttrezzoCreazioni({ servizio:s, idNuovo: () => 'crz_diversa0' })
  const fn = x => chiama(x,contesto2)
  if (modalita === 'origine') {
    contesto2.origineDelMessaggio = () => ({tipo:'creazione'})
    assert.equal((await fn({action:'write',id,source})).ok,false)
    return
  }
  if (modalita === 'rifiuto') {
    for (const extra of [{richiesta:{}},{deltaDiAutorita:'nessuno'},{capacita:{rete:['http://no']}}])
      assert.equal((await fn({...proposta,...extra})).ok,false)
    contesto2.modificaCreazione.revisione = 'obsoleta'
    assert.equal((await fn(proposta)).ok,false)
    return
  }
  if (modalita === 'autorità' || modalita === 'rete') {
    const p = await fn({...proposta,capacita:modalita === 'rete' ? {...capacita,legge:[]} : capacita})
    assert.equal(p.id,id)
  }
  assert.equal((await fn({ action:'write', id, source:source.replace('Ciao','Ciao!') })).ok,true)
  assert.equal((await fn({ action:'submit',id })).ok,true)
  const a = api(s)
  const r = await a(base+'/carta/2',undefined,modalita === 'revoca' ? {politicaCreazione:()=>({livelloAccesso:'su-richiesta'})} : {})
  assert.equal(r.stato,200)
  assert.equal(r.dati.origine.messageId,'seguito')
  assert.equal(r.dati.tipo,modalita === 'aspetto' ? 'corta' : 'intera')
  if (modalita === 'autorità') assert.equal(r.dati.capacita.legge[0].aggiornaOgni,300)
  assert.equal(s.scheda(id).attiva,1)
})

test('CARD-EDIT-02 una firma su una ricevuta legacy non accorcia la carta',async t => {
  const { api, servizio, aggiungi } = await seminaGestione(t,{vuota:true})
  await aggiungi(id)
  const { versione, impronta, improntaPolitica } = servizio.registro.leggi().righe.at(-1).evento
  await servizio.registro.aggiungi({ tipo:'creazione.attivata', idCreazione:id, versione, impronta, improntaPolitica, operazioneId:'legacy' })
  await aggiungi(id,{},false)
  assert.equal((await api()(base+'/carta/2')).dati.tipo,'intera')
})

test('CARD-EDIT-01 testo letterale, frequenza, bersaglio, ordine dei permessi e prova assente',async t => {
  const {api,servizio} = await seminaGestione(t,{vuota:true})
  const fa = [{id:'manda',capacita:'chat.send'}]
  const congela = async (testo,legge,reseau,attiva=false) => {
    const v = await salvaV1(servizio.magazzino, id,{manifesto:{intento:nome,richiesta:{sessionId:'mia',messageId:'giro1'},
      posti:[{tipo:'pagina'}],capacita:{legge,fa,rete:reseau}},documento:{createSurface:{components:[
        {id:'root',component:'Pagina',titolo:nome,figli:['azione']},
        {id:'azione',component:'Pulsante',azione:{event:{name:'talos_chat_send',context:{testo}}}},
      ]}}})
    if(attiva) await servizio.submit({idCreazione:id,versione:v.versione,politicaOra:()=>({livelloAccesso:'accesso-pieno'}),chiediApprovazioneFn:async()=>true})
    return (await api()(base+'/carta/'+v.versione)).dati
  }
  const legge=[...capacita.legge,{id:'note',capacita:'notes.list'}]
  const a=await congela('Riassumi',legge,capacita.rete,true)
  assert.equal(a.controlli.superati,2)
  assert.equal(a.costo.uso,null)
  assert.equal((await congela('Riassumi',[...legge].reverse(),capacita.rete)).tipo,'corta')
  const b=await congela('Invia',legge,capacita.rete)
  assert.equal(b.tipo,'intera')
  assert.equal(b.capacita.fa[0].testo,'Invia')
  assert.equal((await congela('Riassumi',[{...legge[0],aggiornaOgni:60},legge[1]],capacita.rete)).tipo,'intera')
  assert.equal((await congela('Riassumi',[],[])).tipo,'intera')
})

test('CARD-ORIGIN-R2 la carta corta riporta la richiesta umana letterale anche dopo riavvio', async t => {
  const b = await avvia(t)
  const testo = 'Spsota la durata «prima»'
  b.contesto2.modificaCreazione.testo = testo
  assert.ok((await b.fn({ action:'write', id, source:source.replace('Ciao','Ciao!') })).ok)
  assert.ok((await b.fn({ action:'submit',id })).ok)
  const r = await b.api(b.riapri())(base+'/carta/2')
  assert.equal(r.dati.origine.testo,testo)
  assert.equal((await b.api()(base+'/carta/1')).dati.origine.testo,undefined)
})

test('CARD-EDIT-NOTES-R2 la carta corta conserva lo storico illustrato nel dettaglio', async t => {
  const b = await seminaGestione(t,{ schermo:true, richiesta:{ sessionId:'mia',messageId:'giro1' }, pacco:6 })
  const d = (await b.api()('crz_deploy01/gestione')).dati.creazione
  assert.deepEqual(d.versioni.slice(0,2).map(v=>v.descrizione),['la prima','una colonna in meno'])
})
