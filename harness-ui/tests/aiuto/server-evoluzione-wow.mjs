/**
 * EV1-WOW-01: il server di prova della e2e, con Evolution ACCESA solo qui (preload di prova, come EV1E-CB-04) e il modello finto a
 * copione (`fornitore-finto-evoluzione-wow.mjs`). Il prodotto resta spento: `EVOLUZIONE_NEL_CODICE` non si tocca.
 * Ambiente: TALOS_WOW_PORTA, TALOS_WOW_GETTONE, TALOS_WOW_FINESTRA (64 esadecimali), TALOS_WOW_PUBLIC, TALOS_WOW_REGISTRO.
 * Playwright attende la chiusura del processo figlio prima della pulizia.
 */
import { once } from 'node:events'
import { banchiSchermo } from './banchi-evoluzione.mjs'
import { spawn } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const RADICE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')

export async function preparaAccensioneBanco(radice) {
  const preload = path.join(radice, 'accendi-evoluzione-di-prova.mjs')
  writeFileSync(preload, [
    `import { registraPorteEvoluzione } from ${JSON.stringify(pathToFileURL(path.join(RADICE, 'src', 'porta-evoluzione.mjs')).href)};`,
    `import { _porteConLaCostante } from ${JSON.stringify(pathToFileURL(path.join(RADICE, 'src', 'evoluzione', 'interruttore.mjs')).href)};`,
    'registraPorteEvoluzione(await _porteConLaCostante(true, { acceso: () => true, env: process.env }));',
    '',
  ].join('\n'))
  return preload
}

export default async function avviaWow() {
  if (process.env.TALOS_WOW_SCENA === 'gestione') return avviaSchermo()
  const { TALOS_WOW_PORTA: porta, TALOS_WOW_GETTONE: gettone, TALOS_WOW_FINESTRA: finestra, TALOS_WOW_PUBLIC: pubblica } = process.env
  if (!/^516[0-9]$/u.test(porta ?? '') || !process.env.TALOS_WOW_RADICE || !gettone || !/^[0-9a-f]{64}$/u.test(finestra ?? '') || !pubblica) throw new Error('server-evoluzione-wow: ambiente incompleto')

  const radice = process.env.TALOS_WOW_RADICE
  for (const d of ['casa', 'sessions', 'workspace', 'desktop', 'scratch', 'workflows']) mkdirSync(path.join(radice, d), { recursive: true })
  const casa = path.join(radice, 'casa')
  const env = { ...process.env, APPDATA: path.join(casa, 'AppData', 'Roaming'), LOCALAPPDATA: path.join(casa, 'AppData', 'Local'), USERPROFILE: casa, HOME: casa,
    TEMP: path.join(radice, 'scratch'), TMP: path.join(radice, 'scratch'),
    TALOS_HARNESS_UI_HOST: '127.0.0.1', TALOS_HARNESS_UI_PORT: porta, TALOS_HARNESS_UI_SESSIONS_DIR: path.join(radice, 'sessions'),
    TALOS_HARNESS_UI_PROJECT_DIRS: path.join(radice, 'workspace'), TALOS_HARNESS_UI_WORKFLOW_DIR: path.join(radice, 'workflows'),
    TALOS_HARNESS_UI_KEYRING: 'memoria', TALOS_CREDENTIAL_STORE: 'memory', TALOS_SCRATCH_DIR: path.join(radice, 'scratch'), TALOS_HARNESS_UI_SEGRETI_DA: 'stdin',
    TALOS_DESKTOP_DATA_DIR: path.join(radice, 'desktop'), TALOS_HARNESS_UI_PUBLIC_DIR: pubblica, TALOS_WOW_CARTELLA: path.join(radice, 'workspace') }
  for (const k of ['TALOS_HARNESS_UI_TOKEN', 'OPENROUTER_API_KEY', 'OPENAI_API_KEY', 'ANTHROPIC_API_KEY', 'GEMINI_API_KEY', 'HF_TOKEN', 'TALOS_OWNER_RUNTIME_MODULE',
    'https_proxy', 'http_proxy', 'HTTPS_PROXY', 'HTTP_PROXY', 'NODE_OPTIONS']) delete env[k]

  const preload = await preparaAccensioneBanco(radice)
  const finto = pathToFileURL(path.join(RADICE, 'tests', 'aiuto', 'fornitore-finto-evoluzione-wow.mjs')).href
  const accensione = process.env.TALOS_WOW_SPENTA === '1' ? [] : ['--import', pathToFileURL(preload).href]
  const figlio = spawn(process.execPath, ['--max-old-space-size=8192', ...accensione, '--import', finto, 'server.mjs'],
    { cwd: RADICE, windowsHide: true, stdio: ['pipe', 'pipe', 'inherit'], env })
  figlio.stdin.end(`TALOS_HARNESS_UI_TOKEN=${gettone}\nTALOS_FINESTRA_PC=${finestra}\n`)
  const uscita = once(figlio, 'exit')
  const termina = () => { if (figlio.exitCode === null && figlio.signalCode === null) figlio.kill() }
  process.once('exit', termina)
  const chiudi = async () => {
    termina()
    await uscita
    process.off('exit', termina)
  }
  const base = `http://127.0.0.1:${porta}`
  const intestazioni = { origin: base, 'sec-fetch-site': 'same-origin', Cookie: `talos_token=${gettone}`, 'content-type': 'application/json' }
  try {
    let pronto = false
    figlio.stdout.on('data', (chunk) => { if (String(chunk).includes('Harness UI disponibile su ' + base)) pronto = true })
    for (let i = 0; i < 600 && !pronto; i++) {
      if (figlio.exitCode !== null) throw new Error('Il server WOW è uscito prima di essere pronto')
      await new Promise((resolve) => setTimeout(resolve, 100))
    }
    if (!pronto || !(await fetch(base + '/api/v1/health', { headers: intestazioni, signal: AbortSignal.timeout(8000) })).ok)
      throw new Error('Il server WOW non risponde sulla porta prevista')
    const chiave = await fetch(`${base}/api/v1/providers/openrouter/key`, { method: 'POST', signal: AbortSignal.timeout(8000), headers: intestazioni, body: JSON.stringify({ key: `sk-or-v1-${'0'.repeat(64)}` }) })
    if (!chiave.ok) throw new Error(`chiave finta rifiutata: ${chiave.status}`)
    return chiudi
  } catch (errore) {
    await chiudi()
    throw errore
  }
}

// SCREEN-A-01. Solo loopback e dati temporanei. Nessun provider e nessuna
// registrazione globale delle porte. Ogni app riceve le proprie dipendenze.
async function avviaSchermo() {
  const { createServer } = await import('node:http')
  const { createStaticHandler } = await import('../../src/static-files.mjs')
  const { createHttpApp } = await import('../../src/http-app.mjs')
  const { createSessionRegistry } = await import('../../src/session-registry.mjs')
  const { creaPorteDellEvoluzione } = await import('../../src/evoluzione/servizio.mjs')
  const { seminaGestione, seminaRilasci, seminaSessioniSchermo, descrizioniSchermo } = await import('./evoluzione-gestione-fixture.mjs')
  const { creaRotteCreazioni } = await import('../../src/evoluzione/rotte.mjs')
  const { TALOS_WOW_RADICE: radice, TALOS_WOW_PUBLIC: pubblica, TALOS_WOW_FINESTRA: finestra } = process.env
  const pulizia = []
  async function chiudi() {
    for (const fn of pulizia.reverse()) await fn()
  }
  try {
    // Ogni fotografia parte da una storia indipendente. Porte effimere
    // assegnate dal sistema e pubblicate soltanto ai worker di questo giro.
    const punto = process.env.TALOS_WOW_PACCHI
    const { ORIGINE_REMOTA } = await import('../../src/origine-remota.mjs')
    const banchi = banchiSchermo(punto)
    for (const porta of [5166, 5167, 5168, 5169, ...banchi]) {
      const cartellaDati = path.join(radice, String(porta))
      mkdirSync(cartellaDati, { recursive: true })
      const corta = porta >= 90 && porta < 96
      const statoRiquadro = ['attiva','prova','spenta','bloccata'][porta-500]
      const rilasci = porta === 504 || porta === 505
      const spazio = [4,5,3.2][porta-800]
      const cronologia = porta >= 570 && porta <= 573
      const pacco = spazio ? 8 : statoRiquadro || rilasci ? 5 : corta ? 6 : cronologia ? 7 : porta < 100 ? Math.floor(porta / 10) : null
      const grafica = porta === 5166 || !!pacco
      const cartellaStore = path.join(cartellaDati, 'sessioni')
      const porte = porta === 5168 ? {} : creaPorteDellEvoluzione({ cartellaDati, accesoOra: () => true })
      let giro = 0
      const consegna = statoRiquadro ? 'Quando riapre la biblioteca e come ritiro i libri?' : 'Crea la pagina Server di casa'
      const sessionRegistry = createSessionRegistry({ ...porte.perNucleo, cartellaStore,
        ...(grafica ? { clock: () => new Date(statoRiquadro ? '2026-12-14T09:24Z' : '2026-12-13T16:00Z') } : {}),
        guardaWorkspaceFn: () => () => {}, modello: 'finto', prontoFn: () => ({ pronto: true }), cartellaEsisteFn: () => true,
        preparaEsecuzioneFn: () => ({ cartella: cartellaDati, comandoProva: null, task: { id: 'task', consegna } }),
        avviaSessioneFn: input => {
          const runId = 'giro' + ++giro
          input.onEvento({ type: 'RunStarted', threadId: 't', runId,
            ...(statoRiquadro && { input:{consegna,allegati:[{tipo:'file',nome:'Avviso biblioteca.pdf'}]} }) })
          if (statoRiquadro) input.onEvento({type:'StateDelta',delta:[{op:'add',path:'/usage',value:{giri:2}}]})
          if (statoRiquadro || rilasci) {
            const detto = statoRiquadro ? 'La biblioteca riapre oggi. Se hai già prenotato i libri, puoi passare a ritirarli fino alle 18.'
              : giro === 1 ? 'Rilasci' : 'Il rilascio di **web** è riuscito in 2m 10s. Quello di **api** si è fermato con un errore dopo 48s.'
            const messageId = 'risposta' + giro
            input.onEvento({type:'TextMessageStart',messageId,role:'assistant'})
            input.onEvento({type:'TextMessageContent',messageId,delta:detto})
            input.onEvento({type:'TextMessageEnd',messageId})
            input.onEvento({type:'RunFinished',threadId:'t',runId,outcome:{type:'success'},result:{detto}})
            return Promise.resolve({ok:true,esito:{detto,comeFinita:'concluso',messaggiFinali:[
              {role:'user',content:giro === 1 ? consegna : 'Riassumi i rilasci'},{role:'assistant',content:detto}]}})
          }
          if (grafica) input.onEvento({ type: 'StateDelta', delta: [{ op: 'add', path: '/usage', value: { giri: 32 } }] })
          return new Promise(() => {})
        } })
      pulizia.push(() => sessionRegistry.chiudi?.())
      if (grafica) {
        seminaSessioniSchermo(cartellaStore, !!statoRiquadro)
        await sessionRegistry.ripristina()
      }
      if (grafica || porta === 5167) {
        const { sessionId } = sessionRegistry.avvia('task', { permessiScelto: 'Full access', modalitaOperativaScelta: 'normale' })
        if (grafica) await sessionRegistry.rinomina(sessionId, statoRiquadro ? 'Avviso della biblioteca' : 'Redesign — 240 decisioni')
        const richiesta = { sessionId, messageId: 'giro1' }
        const politica = sessionRegistry.politicaCreazione(richiesta)
        if (!politica) throw new Error('SCREEN-A-01 manca la sessione di origine')
        const banco = await seminaGestione(null, { cartellaDati, richiesta, politica, schermo: true, pacco, corta, statoRiquadro })
        if (rilasci) await seminaRilasci(banco)
        if (grafica) {
          // La prova delle operazioni su 5167 conserva le rotte senza dati illustrativi.
          const { servizio } = porte
          const { gestione } = servizio
          if (porta === 802) {
            const opzioni = { daFinestraPC:true, accesoOra:()=>true, politicaCreazione:()=>politica }
            const { revisione } = await gestione.impostazioni(opzioni)
            await gestione.impostazioni(opzioni,{revisione,limiteGB:2})
          }
          async function impostazioni(...args) {
            const d = await gestione.impostazioni(...args)
            if (pacco !== 8) return d
            // Esempio fotografico. La quota e gli switch passano dal registro.
            // Solo il numero di byte illustrato evita di allocare 5 GiB sul PC.
            const byte = Math.round((spazio ?? 1.2) * 1024 ** 3)
            const { tetto } = d.disco
            return {...d,disco:{...d.disco,byte,percentuale:Math.min(100,byte/tetto*100),avviso:byte>=tetto*0.8,pieno:byte>=tetto}}
          }
          const leggi = id => gestione.dettaglio(id, () => politica).creazione
          const descrivi = descrizioniSchermo(leggi('crz_deploy01'), leggi('crz_diario01'))
          const server = leggi('crz_server01')
          function carta(...args) {
            const d = gestione.carta(...args)
            if (corta && d.tipo === 'corta') return { ...d, esempioRitocco:true,
              origine:{...d.origine, testo:'Metti la colonna Durata prima'} }
            if (pacco !== 6 || d.id !== server.id || d.impronta !== server.impronta || d.versione !== 1) return d
            // Come per SCREEN-A-01, il NAS è un esempio puramente visivo
            // del bozzetto. Non scrive né estende le capacità nel manifesto.
            return { ...d, datiReali:false, costo:{ costruzione:18400, esempio:true, uso:0 },
              compatibilita:{ ...d.compatibilita, telefono:true },
              capacita:{ legge:[{ id:'nas', capacita:'demo.nas', dominio:'nas.local', aggiornaOgni:300 }],
                fa:[{ id:'riavvia', capacita:'demo.nasRestart', conferma:true }], rete:['nas.local'] } }
          }
          function dettaglio(...args) {
            const dati = gestione.dettaglio(...args)
            return { ...dati, creazione: descrivi(dati.creazione) }
          }
          porte.perHttp.creazioni.rispondi = creaRotteCreazioni({ servizio: { ...servizio,
            gestione: { ...gestione, dettaglio, carta, impostazioni } }, accesoOra: porte.perHttp.creazioni.accesoOra })
        }
      }
      const app = createHttpApp({ ...porte.perHttp, sessionRegistry, senzaGettone: 'prove', gettoneFinestraPC: finestra,
        cartellaNote: path.join(cartellaDati,'note'), cartellaMemoria: path.join(cartellaDati,'memoria'),
        cartellaAttivita: path.join(cartellaDati,'attivita'), staticHandler: createStaticHandler(pubblica) })
      const server = createServer((req,res)=>{
        // Solo sui banchi del telefono di prova. Il simbolo non proviene da un header.
        if ([84,85].includes(porta) && req.method==='POST' && req.url.startsWith('/api/v1/creazioni/'))
          req[ORIGINE_REMOTA] = {dispositivoId:'telefono-del-banco'}
        return app(req,res)
      })
      server.listen(pacco ? 0 : porta, '127.0.0.1')
      await once(server, 'listening')
      if (pacco) process.env['TALOS_BANCO_' + porta] = String(server.address().port)
      pulizia.push(async () => {
        const fine = once(server, 'close')
        server.close()
        server.closeAllConnections()
        await fine
      })
    }
    return chiudi
  } catch (e) {
    await chiudi()
    throw e
  }
}
