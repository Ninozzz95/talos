/*
 * ⛔ «Risparmia le finestre» (owner 19/12/2026, riga 155, PC 0.2.10): Stop chiude il comando ma NON le app con una finestra visibile
 *   che ha aperto (Chrome di `npm run dev --open`, Blocco note): la persona non perde schede né lavoro. I processi senza finestra
 *   restano raggiunti (R1, nipoti staccati). Lato exe: `native/lanciatore/src/main.rs`, `ferma_risparmiando_le_finestre`.
 * Prova rossa del giudice: `start "" <app con finestra> & ping -n 30 127.0.0.1`, poi Stop: l'app resta viva, ping muore.
 * ⛔ Niente finestre in primo piano sullo schermo della persona: l'app è `examples/finestra-di-prova.rs` (finestra mai attivata,
 *   SW_SHOWNOACTIVATE e in fondo alla pila, HWND_BOTTOM), copiata con un nome solo nostro e chiusa per nome alla fine.
 * L'exe: TALOS_LANCIATORE (costruito in locale); la finestra: TALOS_FINESTRA_DI_PROVA, o `examples/` accanto all'exe (cargo build
 *   --release --examples). Senza, la prova è SALTATA col motivo, mai verde.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdtempSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { randomBytes } from 'node:crypto'

const SU_WINDOWS = process.platform === 'win32'
const EXE = process.env.TALOS_LANCIATORE ?? ''
const EXE_PROVE = process.env.TALOS_LANCIATORE_PROVE ?? '' // con --features guasti-di-prova (FIN-8)
const FINESTRA = process.env.TALOS_FINESTRA_DI_PROVA || (EXE ? join(dirname(EXE), 'examples', 'finestra-di-prova.exe') : '')
const SISTEMA = join(process.env.SystemRoot || 'C:\\Windows', 'System32')
const cmd = join(SISTEMA, 'cmd.exe')
const pronta = { skip: !SU_WINDOWS ? 'solo Windows' : (EXE && existsSync(EXE) && existsSync(FINESTRA) ? false : 'SALTATA, non verde: servono TALOS_LANCIATORE e la finestra di prova (cargo build --release --examples)'), timeout: 60_000 }
const dormi = (ms) => new Promise((r) => setTimeout(r, ms))

function lancia(comando, { exe = EXE, shell = null, env } = {}) {
  const figlio = spawn(exe, [], {
    windowsHide: true, windowsVerbatimArguments: true, stdio: ['ignore', 'pipe', 'pipe', 'pipe', 'pipe'], env: env ?? process.env,
    argv0: shell ? `"${exe}" "${shell}" ${comando}` : `"${exe}" "${cmd}" ${cmd} /d /s /c "${comando}"`,
  })
  figlio.stdio[4].on('error', () => {})
  const righe = []
  let resto = ''
  figlio.stdio[3].setEncoding('utf8')
  figlio.stdio[3].on('data', (d) => {
    resto += d
    for (let a; (a = resto.indexOf('\n')) >= 0; resto = resto.slice(a + 1)) righe.push(JSON.parse(resto.slice(0, a)))
  })
  figlio.stdout.resume(); figlio.stderr.resume()
  return { figlio, righe }
}
const viva = (nome) => spawnSync(join(SISTEMA, 'tasklist.exe'), ['/FI', `IMAGENAME eq ${nome}`, '/NH'], { encoding: 'utf8', windowsHide: true }).stdout.toLowerCase().includes(nome.toLowerCase())
const chiudi = (nome) => spawnSync(join(SISTEMA, 'taskkill.exe'), ['/IM', nome, '/F'], { windowsHide: true, stdio: 'ignore' })

test('FIN-1: Stop risparmia l app con una finestra visibile e chiude il resto (ping muore, la shell esce)', pronta, async (t) => {
  const cartella = mkdtempSync(join(tmpdir(), 'talos-finestre-'))
  const nome = `tf-${randomBytes(4).toString('hex')}.exe` // corto: `tasklist` taglia i nomi oltre 25 caratteri
  const app = join(cartella, nome)
  copyFileSync(FINESTRA, app)
  const traccia = join(cartella, 'ping.txt')
  const l = lancia(`start "" "${app}" 50 & ping -n 30 127.0.0.1 > "${traccia}"`)
  t.after(() => { chiudi(nome); try { l.figlio.kill() } catch { /* già uscito */ } ; for (let i = 0; i < 20; i++) { try { rmSync(cartella, { recursive: true, force: true }); break } catch { spawnSync(cmd, ['/d', '/c', 'ping -n 2 127.0.0.1 >nul'], { windowsHide: true }) } } })
  for (const t0 = Date.now(); Date.now() - t0 < 10_000 && !(l.righe.some((r) => Number.isInteger(r.avvio)) && viva(nome) && existsSync(traccia) && statSync(traccia).size > 0); ) await dormi(100)
  assert.ok(viva(nome) && l.righe.some((r) => Number.isInteger(r.avvio)), 'premessa: la finestra e ping partiti, il lanciatore ha detto avvio')
  await dormi(700) // la finestra si mostra subito dopo la partenza
  l.figlio.stdio[4].write('ferma\n')
  for (const t0 = Date.now(); Date.now() - t0 < 8_000 && !l.righe.some((r) => typeof r.ferma === 'boolean'); ) await dormi(20)
  const risposta = l.righe.find((r) => typeof r.ferma === 'boolean')
  assert.deepEqual({ ...risposta, risparmiate: risposta.risparmiate?.map(({ exe, titolo }) => ({ exe, titolo })) }, { ferma: true, risparmiate: [{ exe: nome, titolo: 'talos-finestra-di-prova' }], sfondo: 0 }, 'la risposta dice il gruppo chiuso e QUALE app resta aperta')
  assert.ok(Number.isInteger(risposta.risparmiate[0].pid), 'col suo pid')
  // M2 (giro 3): la cartella dell'exe, e la riga la segna scrivibile (la copia sta in %TEMP%)
  assert.equal(risposta.risparmiate[0].cartella, cartella.toLowerCase())
  const { rigaRestanoAperte } = await import('../src/kernel/lanciatore-windows.mjs')
  assert.match(rigaRestanoAperte(risposta.risparmiate, { sfondo: risposta.sfondo }), /^\[TALOS\] Stop: still open: tf-[0-9a-f]{8}\.exe in .+ \(user-writable folder\), window title: "talos-finestra-di-prova"\n$/)
  for (const t0 = Date.now(); Date.now() - t0 < 5_000 && !l.righe.some((r) => Number.isInteger(r.uscita)); ) await dormi(20)
  assert.ok(l.righe.some((r) => r.uscita === 1), 'la shell è chiusa dallo Stop (codice 1)')
  const dopo = statSync(traccia).size
  await dormi(2_500)
  assert.equal(statSync(traccia).size, dopo, 'ping è morto: la sua traccia non cresce più')
  assert.ok(viva(nome), 'l app con la finestra è ancora viva dopo lo Stop')
  // il nucleo chiude il lanciatore 2 s dopo lo Stop se il Job non si svuota: l'app deve sopravvivere anche a quello
  l.figlio.kill()
  await dormi(800)
  assert.ok(viva(nome), 'l app con la finestra sopravvive anche al lanciatore chiuso (KILL_ON_JOB_CLOSE tolto prima del colpo)')
})

test('FIN-2: senza app con finestra lo Stop resta quello di prima: il Job intero, risposta senza «finestre»', pronta, async (t) => {
  const cartella = mkdtempSync(join(tmpdir(), 'talos-finestre-'))
  const traccia = join(cartella, 'ping.txt')
  const l = lancia(`start "" /b ping -n 30 127.0.0.1 > "${traccia}" & ping -n 30 127.0.0.1 >nul`)
  t.after(() => { try { l.figlio.kill() } catch { /* già uscito */ } ; try { rmSync(cartella, { recursive: true, force: true }) } catch { /* resta in temp */ } })
  for (const t0 = Date.now(); Date.now() - t0 < 10_000 && !(existsSync(traccia) && statSync(traccia).size > 0); ) await dormi(100)
  l.figlio.stdio[4].write('ferma\n')
  for (const t0 = Date.now(); Date.now() - t0 < 8_000 && !l.righe.some((r) => r.albero === 'vuoto'); ) await dormi(20)
  assert.deepEqual(l.righe.find((r) => typeof r.ferma === 'boolean'), { ferma: true })
  assert.ok(l.righe.some((r) => r.albero === 'vuoto'), 'il Job intero è chiuso, nipote staccato compreso (R1)')
})

/* ⛔ Cura di sicurezza (rilettura avversaria ROSSA, 19/12/2026): si risparmia solo una finestra VERA (almeno 200x100 su un monitor,
   non trasparente, non velata, non degli attrezzi, nata prima dello Stop e vera anche 3 s dopo), mai la shell, e dei figli senza
   finestra solo quelli con lo stesso eseguibile. Ogni finestra di prova si mostra senza attivarsi, in fondo alla pila.
   Giro 3 (rilettura 2): una prova per filtro, ognuna col suo mutante (minimizzata, COLORKEY, regione vuota, fuori schermo, sul bordo,
   velata, degli attrezzi, nata dopo lo Stop, secondo sguardo dei 3 s). */
const conta = (nome) => spawnSync(join(SISTEMA, 'tasklist.exe'), ['/FI', `IMAGENAME eq ${nome}`, '/NH'], { encoding: 'utf8', windowsHide: true }).stdout.toLowerCase().split(nome.toLowerCase()).length - 1
function prepara(t, quanti = 2) {
  const cartella = mkdtempSync(join(tmpdir(), 'talos-finestre-'))
  const nomi = Array.from({ length: quanti }, () => `tf-${randomBytes(4).toString('hex')}.exe`)
  for (const n of nomi) copyFileSync(FINESTRA, join(cartella, n))
  const stato = { l: null }
  t.after(() => {
    for (const n of nomi) chiudi(n)
    try { stato.l?.figlio.kill() } catch { /* già uscito */ }
    for (let i = 0; i < 20; i++) { try { rmSync(cartella, { recursive: true, force: true }); break } catch { spawnSync(cmd, ['/d', '/c', 'ping -n 2 127.0.0.1 >nul'], { windowsHide: true }) } }
  })
  return { cartella, nomi, percorsi: nomi.map((n) => join(cartella, n)), traccia: join(cartella, 'ping.txt'), stato }
}
async function fermaDopo(l, primo) {
  for (const t0 = Date.now(); Date.now() - t0 < 10_000 && !(l.righe.some((r) => Number.isInteger(r.avvio)) && viva(primo)); ) await dormi(100)
  assert.ok(viva(primo) && l.righe.some((r) => Number.isInteger(r.avvio)), 'premessa: l app partita, il lanciatore ha detto avvio')
  await dormi(700)
  l.figlio.stdio[4].write('ferma\n')
  for (const t0 = Date.now(); Date.now() - t0 < 9_000 && !l.righe.some((r) => typeof r.ferma === 'boolean'); ) await dormi(20)
  await dormi(600)
  return l.righe.find((r) => typeof r.ferma === 'boolean')
}

test('FIN-3: una finestra 1x1 fuori schermo con un figlio nascosto non salva niente: tutto chiuso', pronta, async (t) => {
  const p = prepara(t)
  p.stato.l = lancia(`start "" "${p.percorsi[0]}" 50 piccola "${p.percorsi[1]}" & ping -n 30 127.0.0.1 > "${p.traccia}"`)
  for (const t0 = Date.now(); Date.now() - t0 < 10_000 && !viva(p.nomi[1]); ) await dormi(100)
  assert.deepEqual(await fermaDopo(p.stato.l, p.nomi[0]), { ferma: true })
  assert.ok(!viva(p.nomi[0]) && !viva(p.nomi[1]), 'la finestra finta e il suo figlio sono chiusi')
})

// rilettura del 19/12/2026: la misura minima ha la sua prova (il mutante con LATO_MIN a 0 passava FIN-3, fuori schermo per altro)
test('FIN-9: una finestra 150x60 sullo schermo (sotto 200x100) non salva niente', pronta, async (t) => {
  const p = prepara(t, 1)
  p.stato.l = lancia(`start "" "${p.percorsi[0]}" 50 minuscola & ping -n 30 127.0.0.1 > "${p.traccia}"`)
  assert.deepEqual(await fermaDopo(p.stato.l, p.nomi[0]), { ferma: true })
  assert.ok(!viva(p.nomi[0]), 'la finestra minuscola è chiusa')
})

test('FIN-4: una finestra trasparente (alfa 0) non salva niente', pronta, async (t) => {
  const p = prepara(t, 1)
  p.stato.l = lancia(`start "" "${p.percorsi[0]}" 50 trasparente & ping -n 30 127.0.0.1 > "${p.traccia}"`)
  assert.deepEqual(await fermaDopo(p.stato.l, p.nomi[0]), { ferma: true })
  assert.ok(!viva(p.nomi[0]), 'la finestra trasparente è chiusa')
})

test('FIN-5: la shell del comando non si risparmia mai, nemmeno con una finestra vera: shell e figli chiusi', pronta, async (t) => {
  const p = prepara(t)
  p.stato.l = lancia(`"${p.percorsi[0]}" 50 vera "${p.percorsi[1]}"`, { shell: p.percorsi[0] })
  for (const t0 = Date.now(); Date.now() - t0 < 10_000 && !viva(p.nomi[1]); ) await dormi(100)
  assert.deepEqual(await fermaDopo(p.stato.l, p.nomi[0]), { ferma: true })
  for (const t0 = Date.now(); Date.now() - t0 < 5_000 && !p.stato.l.righe.some((r) => Number.isInteger(r.uscita)); ) await dormi(20)
  assert.ok(p.stato.l.righe.some((r) => r.uscita === 1), 'la shell con la finestra è chiusa dallo Stop')
  assert.ok(!viva(p.nomi[0]) && !viva(p.nomi[1]), 'shell e figlio chiusi')
})

test('FIN-6: dei figli senza finestra resta solo quello con lo stesso eseguibile dell app', pronta, async (t) => {
  const p = prepara(t)
  p.stato.l = lancia(`start "" "${p.percorsi[0]}" 50 vera "${p.percorsi[0]}" "${p.percorsi[1]}" & ping -n 30 127.0.0.1 > "${p.traccia}"`)
  for (const t0 = Date.now(); Date.now() - t0 < 10_000 && !(viva(p.nomi[1]) && conta(p.nomi[0]) === 2); ) await dormi(100)
  const r = await fermaDopo(p.stato.l, p.nomi[0])
  assert.deepEqual(r.risparmiate?.map((x) => x.exe), [p.nomi[0]], 'una sola app risparmiata')
  assert.equal(r.sfondo, 1, 'M2: il figlio senza finestra risparmiato si conta')
  assert.equal(conta(p.nomi[0]), 2, 'l app e il figlio con lo stesso eseguibile restano')
  assert.ok(!viva(p.nomi[1]), 'il figlio con un altro eseguibile è chiuso')
})

// giro 3 (B4): il figlio nato dopo lo Stop ha lo STESSO eseguibile e nessuna finestra: lo chiude solo `nato < t_stop`
test('FIN-7: un figlio con lo stesso eseguibile nato dopo la richiesta di Stop non si risparmia', pronta, async (t) => {
  const p = prepara(t, 1)
  p.stato.l = lancia(`start "" "${p.percorsi[0]}" 50 tardi "${p.percorsi[0]}" & ping -n 30 127.0.0.1 > "${p.traccia}"`)
  const r = await fermaDopo(p.stato.l, p.nomi[0])
  assert.deepEqual(r.risparmiate?.map((x) => x.exe), [p.nomi[0]], 'resta solo l app nata prima')
  assert.equal(r.sfondo, 0, 'nessun figlio risparmiato')
  await dormi(1_000)
  assert.equal(conta(p.nomi[0]), 1, 'il figlio nato dopo lo Stop è chiuso, l app resta')
})

test('FIN-7b: una finestra nata dopo la richiesta di Stop non si risparmia', pronta, async (t) => {
  const p = prepara(t)
  p.stato.l = lancia(`start "" "${p.percorsi[0]}" 50 tardi-vera "${p.percorsi[1]}" & ping -n 30 127.0.0.1 > "${p.traccia}"`)
  const r = await fermaDopo(p.stato.l, p.nomi[0])
  assert.deepEqual(r.risparmiate?.map((x) => x.exe), [p.nomi[0]], 'resta solo l app nata prima')
  await dormi(1_000)
  assert.ok(viva(p.nomi[0]), 'l app di prima resta')
  assert.ok(!viva(p.nomi[1]), 'la finestra nata dopo lo Stop è chiusa')
})

const conGuasti = { ...pronta, skip: pronta.skip || (EXE_PROVE && existsSync(EXE_PROVE) ? false : 'SALTATA, non verde: serve TALOS_LANCIATORE_PROVE (--features guasti-di-prova)') }
test('FIN-8: un processo che non muore fa scattare TerminateJobObject: le finestre si sacrificano e la risposta lo dice', conGuasti, async (t) => {
  const p = prepara(t, 1)
  p.stato.l = lancia(`start "" "${p.percorsi[0]}" 50 vera & ping -n 30 127.0.0.1 > "${p.traccia}"`, { exe: EXE_PROVE, env: { ...process.env, TALOS_LANCIATORE_GUASTI: 'immortale' } })
  assert.deepEqual(await fermaDopo(p.stato.l, p.nomi[0]), { ferma: true, sacrificate: true, motivo: 'colpi' })
  for (const t0 = Date.now(); Date.now() - t0 < 5_000 && !p.stato.l.righe.some((r) => r.albero === 'vuoto'); ) await dormi(20)
  assert.ok(p.stato.l.righe.some((r) => r.albero === 'vuoto') && !viva(p.nomi[0]), 'il Job intero è chiuso, finestra compresa')
})

// giro 3 (B5): Windows rifiuta di riaccendere «muore con me» all'inizio dello Stop: si chiude tutto, finestre comprese, e si dice
test('FIN-18: «muore con me» rifiutato all inizio dello Stop: tutto chiuso e la risposta dice perché', conGuasti, async (t) => {
  const p = prepara(t, 1)
  p.stato.l = lancia(`start "" "${p.percorsi[0]}" 50 vera & ping -n 30 127.0.0.1 > "${p.traccia}"`, { exe: EXE_PROVE, env: { ...process.env, TALOS_LANCIATORE_GUASTI: 'riaccendi' } })
  assert.deepEqual(await fermaDopo(p.stato.l, p.nomi[0]), { ferma: true, sacrificate: true, motivo: 'appoggio' })
  assert.ok(!viva(p.nomi[0]), 'la finestra è chiusa')
})

/* Giro 3 (rilettura 2, M1 e B4): ogni finestra che la persona non vede chiude tutto. `velata` senza DWM esce col codice 5: la prova
   lo vede (processo morto prima dello Stop) e SALTA col motivo, mai verde. */
for (const [id, modo, cosa] of [
  ['FIN-11', 'fuori', 'una finestra 300x200 tutta fuori dallo schermo'],
  ['FIN-12', 'bordo', 'una finestra 300x200 con solo 50 pixel nell area di lavoro'],
  ['FIN-13', 'velata', 'una finestra velata (DWMWA_CLOAK)'],
  ['FIN-14', 'attrezzi', 'una finestra degli attrezzi (WS_EX_TOOLWINDOW)'],
  ['FIN-16', 'colorkey', 'una finestra LWA_COLORKEY'],
  ['FIN-17', 'regione', 'una finestra con la regione vuota'],
  ['FIN-10', 'sparisce', 'una finestra vera al primo sguardo e nascosta prima del secondo (3 s)'],
]) {
  test(`${id}: ${cosa} non salva niente`, pronta, async (t) => {
    const p = prepara(t, 1)
    p.stato.l = lancia(`start "" "${p.percorsi[0]}" 50 ${modo} & ping -n 30 127.0.0.1 > "${p.traccia}"`)
    if (modo === 'velata') {
      await dormi(1_500)
      if (!viva(p.nomi[0])) return t.skip('SALTATA, non verde: DwmSetWindowAttribute(DWMWA_CLOAK) rifiutato, niente DWM')
    }
    assert.deepEqual(await fermaDopo(p.stato.l, p.nomi[0]), { ferma: true })
    assert.ok(!viva(p.nomi[0]), `chiusa: ${modo}`)
  })
}

// M1: minimizzata = invisibile alla persona. Prezzo scritto: Chrome vero minimizzato si chiude, e la risposta lo dice
test('FIN-15: una finestra minimizzata non salva niente, e la risposta dice quale app è stata chiusa', pronta, async (t) => {
  const p = prepara(t, 1)
  p.stato.l = lancia(`start "" "${p.percorsi[0]}" 50 minimizzata & ping -n 30 127.0.0.1 > "${p.traccia}"`)
  const r = await fermaDopo(p.stato.l, p.nomi[0])
  assert.deepEqual(r, { ferma: true, minimizzate: [p.nomi[0]] })
  assert.ok(!viva(p.nomi[0]), 'la minimizzata è chiusa')
  const { rigaRestanoAperte } = await import('../src/kernel/lanciatore-windows.mjs')
  assert.equal(rigaRestanoAperte(r.risparmiate, { minimizzate: r.minimizzate }), `[TALOS] Stop: closed with a minimized window (a minimized window does not count as open): ${p.nomi[0]}\n`)
})

test('FIN-V: la riga leggibile dello Stop dice le app rimaste, con cartella, titoli coperti INTERI e puliti, e i figli senza finestra', async () => {
  const { rigaRestanoAperte } = await import('../src/kernel/lanciatore-windows.mjs')
  const segreto = 'sk-ant-api03-' + 'Q7xK2mPz9LwT4vRb8NcY'.repeat(4)
  const ambiente = { TEMP: 'C:\\U\\a\\Local\\Temp', APPDATA: 'C:\\U\\a\\Roaming', LOCALAPPDATA: 'C:\\U\\a\\Local', USERPROFILE: 'C:\\U\\a' }
  const riga = rigaRestanoAperte([
    { pid: 1, exe: 'chrome.exe', cartella: 'c:\\program files\\google\\chrome\\application', titolo: `Docs ${segreto}` },
    { pid: 2, exe: 'notepad.exe', cartella: 'c:\\u\\a\\downloads\\x', titolo: 'a\u001b[31mb\u202e\u200bc\ufeffd\u061ce' },
    { pid: 3, exe: 'evil.exe', cartella: 'c:\\u\\a\\roaming\\z', titolo: '' },
  ], { sfondo: 2, ambiente })
  assert.match(riga, /^\[TALOS\] Stop: still open: chrome\.exe in c:\\program files\\google\\chrome\\application, window title: ".*"; notepad\.exe in c:\\u\\a\\downloads\\x \(user-writable folder\), window title: "a \[31mb  c d e"; evil\.exe in c:\\u\\a\\roaming\\z \(user-writable folder\); \+2 background processes\n$/)
  assert.ok(!riga.includes(segreto) && !riga.includes('\u001b'), 'niente segreti né caratteri di controllo')
  assert.ok(!/[\u061c\u200b-\u200d\ufeff]/.test(riga), 'B3: niente caratteri invisibili')
  // B2: un segreto a cavallo degli 80 caratteri: prima si tagliava e poi si copriva, e il pezzo restava
  const lungo = rigaRestanoAperte([{ pid: 1, exe: 'a.exe', titolo: `${'x'.repeat(70)} ${segreto}` }], { ambiente })
  assert.ok(!lungo.includes('sk-ant'), `B2: nemmeno un pezzo del segreto (${lungo})`)
  assert.equal(rigaRestanoAperte([{ pid: 1, exe: 'a.exe', titolo: 't' }], { sfondo: 1, ambiente }), '[TALOS] Stop: still open: a.exe, window title: "t"; +1 background process\n')
  assert.equal(rigaRestanoAperte([]), '')
  assert.equal(rigaRestanoAperte(undefined), '')
})
