/**
 * Operator only, from the repository root. Start with --prova-a-secco for configured names only.
 * node --max-old-space-size=8192 harness-ui/scripts/evoluzione-live.mjs --live --luna=openai/gpt-6-luna
 * Add "--desktop=C:\path\to\TALOS.exe" to either command for the installed app's provider keyring.
 * Use a trusted package containing this backend for --live. Without --desktop=... use development.
 * No keys on the command line. No approval. A missing catalogue price or context blocks the run.
 */
import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { on } from 'node:events'
import { appendFileSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { basename, dirname, isAbsolute, join } from 'node:path'
import { setTimeout as pausa } from 'node:timers/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { risolviPercorsi } from '../desktop/runtime.mjs'
import { segnoNellAmbiente } from '../src/guardia-portachiavi-prove.mjs'
import { ID_CON_CREDENZIALE } from '../src/provider-registry.mjs'
import { prezzoPerMilione } from '../src/impostazioni/prezzo-del-modello.mjs'
import { misuraGiro, paginaRichiesta } from './evoluzione-misure.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
export function opzioniBanco(args) {
  const secco = args.includes('--prova-a-secco')
  const desktop = args.find(a => a.startsWith('--desktop='))?.slice(10)
  if (secco === args.includes('--live') || new Set(args.map(a => a.split('=')[0])).size !== args.length ||
    args.some(a => !['--live', '--prova-a-secco', '--luna=chatgpt:gpt-6-luna', '--luna=openai/gpt-6-luna', '--luna=openai:gpt-6-luna'].includes(a) &&
      !/^--qwen=qwen\/qwen[0-9a-z.-]+$/u.test(a) && !a.startsWith('--desktop=')) ||
    (desktop !== undefined && (!isAbsolute(desktop) || basename(desktop).toLowerCase() !== 'talos.exe')))
    throw new Error('Invalid live bench options')
  const resourcesPath = desktop && join(dirname(desktop), 'resources')
  const percorsi = risolviPercorsi(desktop ? { isPackaged: true, resourcesPath, appPath: join(resourcesPath, 'app') }
    : { appPath: join(root, 'desktop') })
  const modelli = ['z-ai/glm-5.3-flash', args.find(a => a.startsWith('--luna='))?.slice(7) ?? 'chatgpt:gpt-6-luna',
    args.find(a => a.startsWith('--qwen='))?.slice(7) ?? 'qwen/qwen3.7-flash']
  return { porta: 5159, secco, desktop, comando: desktop ?? process.execPath, percorsi, modelli }
}

export async function fornitoriConfigurati(api) {
  const { items } = await api('/providers')
  const nomi = ID_CON_CREDENZIALE.filter(id => items.some(p => p.id === id && p.keyConfigured === true))
  const piano = await api('/auth/chatgpt/stato')
  if (piano.collegato === true) nomi.push('chatgpt')
  return nomi
}

// Una sola chat alla volta. Gli aggiornamenti durante uno stop non sono conferme dei comandi.
export function canaleBanco(server, aggiorna) {
  server.on('message', m => { if (m?.tipo === 'ev1-stato') aggiorna(m.stato) })
  return async (tipo, voce) => {
    if (!server.connected) throw new Error('Bench disconnected')
    const risposte = on(server, 'message', { signal: AbortSignal.timeout(10000), close: ['exit'] })
    server.send({ tipo, voce })
    for await (const [m] of risposte) if (m?.tipo === 'ev1-risposta') return m.stato
    throw new Error('Bench disconnected')
  }
}

export async function eseguiModelli(modelli, api, limite, chat, registra) {
  for (const model of modelli) {
    const path = model.includes(':') ? '/providers/' + model.split(':')[0] + '/models' : '/models'
    const catalogo = await api(path).catch(() => null)
    const voce = catalogo?.modelli?.find(m => m.id === model) ?? { id: model }
    const prima = await limite('inizia', voce)
    const giro = prima.stopAll ? { success: false } : await chat(model, prezzoPerMilione(voce))
    const conto = await limite('fine')
    registra({ model, ...giro, ...conto, reason: conto.reason ?? giro.reason,
      success: giro.success && !conto.stopAll && conto.requests > 0 })
    if (conto.stopAll) break
  }
}

const consegna = 'Con creations crea una pagnia persistente intitolata «Stato» con il testo «Tre richieste, zero errori». ' +
  'Usa propose, write, check e submit in ordine. Se serve correggi con patch e verifica di nuovo. ' +
  'Non servono permessi o dati esterni. Fermati alla richiesta di attivazione.'

async function avvia({ porta, secco, desktop, comando, percorsi, modelli }) {
  const dati = join(root, '..', 'test-results')
  mkdirSync(dati, { recursive: true })
  const dir = mkdtempSync(join(dati, 'ev1-live-'))
  const report = join(dir, 'results.jsonl')
  const cartella = nome => {
    const p = join(dir, nome)
    mkdirSync(p, { recursive: true })
    return p
  }
  const base = 'http://127.0.0.1:' + porta
  const workspace = cartella('workspace')
  const tmp = cartella('tmp')
  const sistema = ['SystemRoot', 'windir', 'PATH', 'PATHEXT', 'COMSPEC', 'NUMBER_OF_PROCESSORS', 'PROCESSOR_ARCHITECTURE', 'OS', 'USERNAME']
  const env = {
    ...Object.fromEntries(sistema.filter(k => process.env[k]).map(k => [k, process.env[k]])),
    TALOS_HARNESS_UI_HOST: '127.0.0.1', TALOS_HARNESS_UI_PORT: String(porta), TALOS_HARNESS_UI_SEGRETI_DA: 'stdin',
    TALOS_HARNESS_UI_PROJECT_DIRS: workspace, TALOS_HARNESS_UI_SESSIONS_DIR: cartella('sessions'),
    TALOS_HARNESS_UI_WORKFLOW_DIR: cartella('workflows'), TALOS_DESKTOP_DATA_DIR: cartella('desktop'), TALOS_SCRATCH_DIR: cartella('scratch'),
    TALOS_PIANO_SENZA_COLLEGAMENTO: '1',
    ...(secco && { EV1_PROVA_A_SECCO: '1', TALOS_OFFLINE: '1' }),
    ...(desktop && { ELECTRON_RUN_AS_NODE: '1', TALOS_HARNESS_UI_KEYRING_SCOPE: 'desktop' }),
    TEMP: tmp, TMP: tmp, TMPDIR: tmp, APPDATA: cartella('roaming'), LOCALAPPDATA: cartella('local'),
    HOME: cartella('home'), USERPROFILE: join(dir, 'home'),
  }
  // Only an ephemeral local session cookie. No provider variables, provider store reads or PC approval header.
  const sessione = randomBytes(32).toString('hex')
  if (desktop) writeFileSync(join(env.TALOS_DESKTOP_DATA_DIR, '.chiavi-migrate.json'), '{"version":1}')
  const server = spawn(comando, ['--max-old-space-size=8192', '--import', pathToFileURL(percorsi.bootstrap).href,
    '--import', pathToFileURL(join(percorsi.root, 'src', 'guardia-portachiavi-prove.avvio.mjs')).href,
    '--import', new URL('./evoluzione-server.mjs', import.meta.url).href, percorsi.server],
  { cwd: dir, env, windowsHide: true, stdio: ['pipe', 'pipe', 'ignore', 'ipc'] })
  const fine = new Promise(resolve => { server.once('error', resolve); server.once('exit', resolve) })
  const chiudi = () => { if (server.pid && server.exitCode === null && server.signalCode === null) server.kill() }
  process.once('exit', chiudi)
  for (const segnale of ['SIGINT', 'SIGTERM']) process.once(segnale, () => { chiudi(); process.exit(1) })
  let pronto = false
  server.stdout.on('data', chunk => { if (String(chunk).includes('Harness UI disponibile su ' + base)) pronto = true })
  server.stdin.on('error', chiudi)
  server.stdin.end('TALOS_HARNESS_UI_TOKEN=' + sessione + '\n')

  let stop, ultimo
  const limite = canaleBanco(server, stato => {
    ultimo = stato
    if (ultimo.stopAll || (ultimo.reason && !ultimo.reservedUsd)) stop?.abort()
  })

  async function api(path, body) {
    const r = await fetch(base + '/api/v1' + path, { method: body ? 'POST' : 'GET', redirect: 'error',
      headers: { origin: base, 'sec-fetch-site': 'same-origin', cookie: 'talos_token=' + sessione, 'content-type': 'application/json' },
      body: body && JSON.stringify(body), signal: AbortSignal.timeout(15000) })
    if (!r.ok) throw Object.assign(new Error('Local HTTP error'), { status: r.status })
    return (await r.json()).data
  }

  async function chat(modello, prezzo) {
    stop = new AbortController()
    let percorso, terminata = false
    let misura = misuraGiro([])
    try {
      const { sessionId } = await api('/sessions/custom', { cartellaLibera: workspace, consegna, modello, client: 'desktop',
        permessi: 'On request', fallbackProviders: [], permessiPerAttrezzo: { shell: 'nega', scrivi: 'nega', file_edit: 'nega', prova: 'nega' } })
      if (!sessionId) throw new Error('Missing session')
      percorso = '/sessions/' + encodeURIComponent(sessionId)
      const scadenza = Date.now() + 180000
      while (Date.now() < scadenza) {
        const storia = await api(percorso + '/export')
        misura = misuraGiro(storia.eventi, prezzo)
        terminata = storia.conclusa || storia.interrotta
        // Attendi anche la risposta finale del modello, addebitata dopo submit.
        if (misura.submitted && terminata) {
          const { pending } = await api(percorso + '/pending')
          const doc = await api('/creazioni/' + misura.submitted + '/versioni/1/documento')
          const corrisponde = storia.modello === modello && storia.eventi.every(e =>
            e.name !== 'consumo-fornitore' || !e.value?.model || e.value.model === modello.split(':').at(-1))
          const finale = storia.eventi.findLast(e => e.type === 'RunFinished' || e.type === 'RunError')
          const success = corrisponde && !storia.interrotta && finale?.outcome?.type === 'success' && pending?.azione?.tipo === 'creazione.attiva' &&
            paginaRichiesta(doc) && misura.requests > 0 && misura.requests <= 12
          return { ...misura, success, reason: success ? 'pending' : !corrisponde ? 'model mismatch' : 'missing evidence' }
        }
        if (terminata || misura.stopped || stop.signal.aborted) break
        await pausa(500, null, { signal: stop.signal }).catch(() => {})
      }
      return { ...misura, success: false, reason: terminata ? 'incomplete' : misura.stopped ? 'repair stop' : 'request or time limit' }
    } catch (e) {
      return { ...misura, success: false, reason: e.status ? 'HTTP ' + e.status : 'local session error' }
    } finally {
      if (percorso && !terminata) {
        try { await api(percorso + '/stop', {}) } catch {
          // Non sovrapporre due chat se lo stop non è confermato.
          chiudi()
          process.exitCode = 1
        }
      }
    }
  }

  try {
    for (let i = 0; i < 600 && !pronto && server.exitCode === null && server.pid; i++) await pausa(100)
    if (!pronto) throw new Error('Bench unavailable')
    if (secco) {
      console.log(JSON.stringify(await fornitoriConfigurati(api)))
      return
    }
    if (!Array.isArray((await api('/creazioni')).creazioni)) throw new Error('Evolution unavailable')
    await eseguiModelli(modelli, api, limite, chat, risultato => {
      ultimo = risultato
      appendFileSync(report, JSON.stringify(risultato) + '\n')
      console.log(JSON.stringify(risultato))
      if (!risultato.success || !risultato.firstCall) process.exitCode = 1
    })
    console.log('Report', report)
  } finally {
    chiudi()
    await fine
    if (!secco) console.log(JSON.stringify({ spentUsd: ultimo?.spentUsd ?? 0, reservedUsd: ultimo?.reservedUsd ?? 0 }))
  }
}

if (import.meta.main) {
  let opzioni
  try {
    if (segnoNellAmbiente()) throw new Error('Test runner')
    opzioni = opzioniBanco(process.argv.slice(2))
  } catch {
    console.error('Use --live or --prova-a-secco outside tests. Installed scope requires --desktop=<absolute path to TALOS.exe>.')
    process.exit(2)
  }
  try { await avvia(opzioni) } catch {
    console.error('Bench unavailable. Check port', opzioni.porta, 'and the selected server, package version and provider scope.')
    process.exitCode = 1
  }
}
