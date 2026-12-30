import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { creaServizioCreazioni } from '../../src/evoluzione/servizio.mjs'
import { creaRotteCreazioni } from '../../src/evoluzione/rotte.mjs'
import { registraRigaSync } from '../../src/session-store.mjs'
import { rimuoviCartellaDiProva } from './rimuovi-cartella-di-prova.mjs'
import { manifestoV1 } from './manifesto-v1.mjs'

const casi = [
  ['crz_deploy01', 'Deploy', 'rocket', ['voce', 'pagina'], 3, '12-14T12:40'],
  ['crz_spese001', 'Spese del mese', 'coin', ['pagina', 'home'], 1, '12-14T09:15'],
  ['crz_treni001', 'Orari treni', 'train', ['voce'], 5, '12-13T10:00'],
  ['crz_server01', 'Server di casa', 'server', ['voce', 'pagina'], 1, null],
  ['crz_lettura1', 'Lettura veloce', 'book', ['chat'], 2, '12-03T11:00'],
  ['crz_diario01', 'Diario palestra', 'grid', ['pagina'], 6, '11-02T15:00'],
]

// La sessantanovesima sessione è quella viva, aperta dal banco per la richiesta.
export function seminaSessioniSchermo(cartellaStore, conRiquadri = false) {
  const recenti = [
    ['Rata del mutuo', conRiquadri ? '2026-12-14T09:15Z' : '2026-12-14T11:00Z', 6],
    ['NAS di casa', '2026-12-14T09:00Z', 11],
    ...conRiquadri ? [['Redesign — 240 decisioni', '2026-12-13T16:00Z', 32]] : [],
    ['Spesa settimanale', '2026-12-07T10:00Z', 4],
  ]
  for (let i = 0; i < 68; i++) {
    const [nome, data, giri] = recenti[i] ?? ['Conversazione ' + (i + 1), Date.UTC(2026, 11, 7 - i), 1]
    const sessionId = 'storico-' + i
    const scrivi = record => registraRigaSync({ cartellaStore, sessionId, record })
    scrivi({ tipo: 'intestazione', sessionId, taskId: sessionId, cartella: cartellaStore,
      task: { consegna: nome }, modello: 'finto', avviataAlle: new Date(data).toISOString() })
    scrivi({ tipo: 'nome-sessione', nome })
    scrivi({ type: 'RunStarted', threadId: sessionId, runId: 'prima', _sequenza: 1 })
    scrivi({ type: 'StateDelta', delta: [{ op: 'add', path: '/usage', value: { giri } }], _sequenza: 2 })
    scrivi({ tipo: 'messaggi-finali', versioneGiro: 1, messaggiFinali: [{ role: 'user', content: nome }] })
    scrivi({ type: 'RunFinished', threadId: sessionId, runId: 'prima', _sequenza: 3 })
  }
}

// Solo il GET illustrativo di SCREEN-A-01. Il catalogo /1 non concede il riavvio
// di servizi. Gli identificativi demo non entrano in nessun manifesto o comando.
export function descrizioniSchermo(deploy, diario) {
  const esempi = new Map([
    [deploy.id, [deploy.impronta, 'demo.monitor', 'demo.restart', deploy.capacita.rete.map(url => new URL(url).host)]],
    [diario.id, [diario.impronta, 'demo.workouts', 'demo.week', []]],
  ])
  return creazione => {
    const esempio = esempi.get(creazione.id)
    if (!esempio || esempio[0] !== creazione.impronta) return creazione
    const [, legge, fa, rete] = esempio
    return { ...creazione, capacita: { legge: [{ capacita: legge }], fa: [{ capacita: fa }], rete } }
  }
}

// Fotografie del banco. I comandi illustrativi non hanno id né esecutore.
function superficieBanco(server, durata) {
  const stato = (testo, errore) => ({ tipo:'stato', testo, errore })
  const azione = { tipo:'azione', testo:'Riavvia' }
  const righe = server
    ? [['jellyfin',stato('fermo',true),'12:51'],['backup notturno',stato('attivo',false),'3 giorni'],
      ['condivisione file',stato('attivo',false),'3 giorni']]
    : [['sito',stato('riuscito',false),'2 min 10 s','12:31'],['api',stato('fallito',true),'48 s','11:02'],
      ['app telefono',stato('riuscito',false),'6 min 03 s','ieri']]
  const titoli = server ? ['Servizio','Stato','Da quando',''] : ['Progetto','Stato','Durata','Quando','']
  if (!server && !durata) {
    titoli.splice(2,1)
    for (const r of righe) r.splice(2,1)
  }
  const metriche = [['Servizi attivi','7 di 8'],['Processore','23%'],['Ultimo controllo','13:04']]
    .map(([etichetta,valore],i) => ({ id:'m'+i, component:'Metrica', etichetta, valore }))
  return { createSurface: { ...(!server && { sottotitolo:'i tuoi ultimi rilasci' }), components: [
    { id:'root', component:'Pagina', titolo:server ? 'Server di casa' : 'Deploy', figli:server ? ['misure','tabella'] : ['tabella'] },
    ...server ? [{ id:'misure', component:'Griglia', colonne:3, figli:metriche.map(m => m.id) }, ...metriche] : [],
    { id:'tabella', component:'Tabella', colonne:titoli.map(titolo => ({ id:titolo || 'azione', titolo })),
      righe:righe.map(r => [...r,azione]) },
  ] } }
}

// Controlli eseguiti solo sulla fotografia statica del NAS. Nel prodotto gli
// esiti vengono esclusivamente dal validatore del sorgente e dal magazzino.
function controllaBanco(documento, manifesto) {
  const nodi = documento.createSurface.components
  const nomi = new Set(nodi.map(n => n.id))
  const verifiche = {
    sintassi: JSON.stringify(JSON.parse(JSON.stringify(documento))) === JSON.stringify(documento),
    schema: nomi.size === nodi.length && nomi.has('root') && nodi.every(n => !n.figli || n.figli.every(id => nomi.has(id))),
    gradino: nodi.every(n => ['Pagina','Griglia','Metrica','Tabella'].includes(n.component)),
    capacita: Object.values(manifesto.capacita).every(a => a.length === 0) && !nodi.some(n => n.azione),
    provenienza: !!manifesto.richiesta.sessionId && !!manifesto.richiesta.messageId && !documento.createSurface.dataModel,
    posti: manifesto.posti.map(p => p.tipo).join() === 'voce,pagina',
    stili: nodi.every(n => !n.stile && !n.css),
  }
  for (const [k,v] of Object.entries(verifiche)) assert.equal(v,true,k)
  const esiti = Object.keys(verifiche).map(id => ({ id, esito:'ok' }))
  return { esiti, esito:'verde', superati:esiti.length, avvisi:[] }
}

/** I dati iniziali passano dalle stesse scritture di un PC. Nessun puntatore sintetico. */
export async function seminaGestione(t, { vuota = false, cartellaDati, richiesta, politica, schermo = false, pacco, statoRiquadro, corta = true } = {}) {
  if (!cartellaDati) {
    cartellaDati = mkdtempSync(join(tmpdir(), 'talos-gestione-'))
    t.after(() => rimuoviCartellaDiProva(cartellaDati))
  }
  let adesso = Date.parse('2026-10-01T10:00Z')
  const oraMs = () => adesso
  const politicaOra = () => politica ?? { livelloAccesso: 'accesso-pieno' }
  const riapri = () => creaServizioCreazioni({ cartellaDati, oraMs })
  const servizio = riapri()
  const { magazzino, registro } = servizio
  const api = (s = servizio, accesoOra = () => true) => {
    const rispondi = creaRotteCreazioni({ servizio: s, accesoOra })
    return (path, corpo, extra = {}) => {
      const [percorso, query] = path.split('?')
      return rispondi({ method: corpo === undefined ? 'GET' : 'POST', percorso: '/api/v1/creazioni' + (percorso ? '/' + percorso : ''),
        query: new URLSearchParams(query), corpo, daFinestraPC: true, politicaCreazione: politicaOra, ...extra })
    }
  }
  const aggiungi = async (id, campi = {}, attiva = true, superficie) => {
    const intento = campi.intento ?? 'Prova'
    const documento = superficie ?? { createSurface: { components: [{ id: 'root', component: 'Pagina', titolo: intento }] } }
    const manifesto = manifestoV1({ richiesta: richiesta ?? { sessionId: 'mia', messageId: 'giro1' }, intento, posti: [{ tipo: 'pagina' }],
      capacita: { legge: [], fa: [{ id: 'vai', capacita: 'notes.create' }], rete: [] }, ...campi }, documento)
    const v = await magazzino.aggiungiVersione(id, { manifesto, documento })
    if (attiva) assert.equal((await servizio.submit({ idCreazione: id, versione: v.versione, politicaOra,
      chiediApprovazioneFn: async () => true })).ok, true)
    return v
  }
  if (!vuota) {
    for (const [ordine, [id, intento, icona, posti, numero, uso]] of casi.entries()) {
      const rilasci = (pacco === 7 || pacco === 6 && corta) && ordine === 0
      const server = pacco === 6 && ordine === 3
      const n = rilasci ? 4 : numero
      let v
      for (let i = 1; i <= n; i++) {
        adesso = ordine === 2 && i === 5 ? Date.parse('2026-12-13T10:00Z') : Date.parse('2026-10-01T10:00Z') + i * 1000
        const deploy = richiesta && ordine === 0
        if (deploy) adesso = Date.parse('2026-12-01T10:00Z') + (5 + 2 * i) * 86400000
        if (rilasci && i === 4) adesso = Date.parse('2026-12-14T11:30Z')
        if (server) adesso = Date.parse('2026-12-14T12:02Z')
        const campi = {}
        if (schermo && id === 'crz_deploy01') campi.capacita = {
          legge: [{ id: 'attivita', capacita: 'tasks.list' },
            { id: 'deploy_api', capacita: 'web.get', dominio: 'https://api.example.com', aggiornaOgni: 300 }],
          fa: [], rete: ['https://api.example.com'],
        }
        if (schermo && id === 'crz_diario01') campi.capacita = { legge: [], fa: [], rete: [] }
        if (server) campi.capacita = { legge:[], fa:[], rete:[] }
        const riquadro = statoRiquadro && (ordine === 1 || ordine === 4)
        if (riquadro) campi.capacita = { legge:[], fa:[], rete:[] }
        const superficie = riquadro ? superficieRiquadro(ordine, intento)
          : server || rilasci ? superficieBanco(server, i === 4) : undefined
        const quarta = rilasci && i === 4
        const bozza = !uso || (quarta && pacco === 6)
        v = await aggiungi(id, { ordine, intento, icona, posti: posti.map(tipo => ({ tipo })),
          ...campi,
          ...(quarta ? { descrizione:'colonna «Durata»', variazioni:['una colonna in più'] } : {}),
          ...(deploy && i < 3 && (!rilasci || pacco === 6) ? { descrizione: i === 1 ? 'la prima' : 'una colonna in meno' } : {}) },
        !bozza && !quarta, superficie)
        if (quarta && !bozza) {
          adesso = Date.parse('2026-12-14T12:05Z')
          assert.ok((await servizio.submit({ idCreazione:id, versione:i, politicaOra, chiediApprovazioneFn:async () => true })).ok)
        }
        if (bozza) {
          await registro.aggiungi({ tipo: 'creazione.controllata', schema: 'talos.evoluzione.gestione.evento.v1',
            ...(server && { controlli:controllaBanco(superficie, magazzino.ispezionaVersione(id,i).manifesto) }),
            idCreazione: id, versione: i, impronta: v.impronta, operazioneId: 'controllo' })
        }
        if (uso && i === (ordine === 2 ? 4 : rilasci ? 3 : n)) {
          adesso = Date.parse('2026-' + uso + ':00+01:00')
          for (let j = 0; j < ((riquadro ? statoRiquadro === 'prova' : ordine === 1) ? 2 : 3); j++) {
            const aperturaId = id + '-' + j
            await registro.aggiungi({ schema: 'talos.evoluzione.gestione.evento.v1', tipo: 'creazione.uso', idCreazione: id,
              versione: i, impronta: v.impronta, operazioneId: aperturaId, aperturaId, esito: 'completa' })
          }
          if (riquadro ? ['attiva','spenta'].includes(statoRiquadro) : ordine !== 1) await magazzino.segnaBuona(id, i)
        }
      }
      if (ordine === 2) await magazzino.quarantena(id, 5, 'errori-del-disegnatore', politicaOra)
      if (statoRiquadro && (ordine === 1 || ordine === 4)) {
        if (statoRiquadro === 'spenta') await servizio.spegni(id)
        if (statoRiquadro === 'bloccata') await magazzino.quarantena(id,n,'errori-del-disegnatore',politicaOra)
      } else if (ordine >= 4) await servizio.spegni(id)
      if (ordine === 5) await registro.aggiungi({ schema: 'talos.evoluzione.gestione.evento.v1', tipo: 'creazione.archiviata',
        idCreazione: id, versione: n, impronta: v.impronta, operazioneId: 'archivio' })
    }
  }
  adesso = Date.parse('2026-12-14T14:00Z')
  return { servizio, api, riapri, aggiungi, politicaOra, avanza: ms => { adesso += ms } }
}

function superficieRiquadro(ordine, titolo) {
  const riquadro = ordine === 1
    ? { tipo:'spese', titolo:'Dicembre 2026', periodo:'1–15 dicembre', aggiornato:'Oggi alle 09:15',
      voci:[['Casa',480],['Alimentari',264],['Trasporti',120]] }
    : { tipo:'lettura', titolo:'Riapre la biblioteca', periodo:'Da martedì 15 dicembre', fonte:'Avviso biblioteca.pdf',
      voci:[['Orari','Da martedì a sabato, dalle 9 alle 18.'],['Prestiti','Puoi ritirare i libri prenotati al banco d’ingresso.'],
        ['Restituzioni','La cassetta esterna resta aperta anche di sera.']] }
  return { createSurface:{ dataModel:{riquadro}, components:[
    { id:'root',component:'Pagina',titolo,figli:['voci'] },
    { id:'voci',component:'Tabella',colonne:[{id:'nome',titolo:'Voce'},{id:'valore',titolo:riquadro.titolo}],righe:riquadro.voci },
  ] } }
}

export async function seminaRilasci({aggiungi}) {
  await aggiungi('crz_rilasci1',{ intento:'Rilasci', icona:'rocket', posti:[{tipo:'voce'},{tipo:'pagina'}],
    capacita:{legge:[],fa:[{id:'manda',capacita:'chat.send'}],rete:[]} },true,
  {createSurface:{components:[
    {id:'root',component:'Pagina',titolo:'Rilasci',figli:['tabella','comando']},
    {id:'tabella',component:'Tabella',colonne:['Nome','Stato','Durata'].map(titolo=>({id:titolo,titolo})),
      righe:[['web',{tipo:'stato',testo:'ok',errore:false},'2m 10s'],['api',{tipo:'stato',testo:'errore',errore:true},'48s']]},
    {id:'comando',component:'Pulsante',testo:'Chiedi un riepilogo',
      azione:{event:{name:'talos_chat_send',context:{testo:'Riassumi i rilasci'}}}},
  ]}})
}
