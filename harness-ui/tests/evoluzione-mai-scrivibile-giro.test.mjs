/**
 * EV-1, review point 13 (16/12/2026): `<data>/evoluzione` is never writable by the model, through the REAL turn.
 * Before this, `rifiutoMaiScrivibile` (path-policy.mjs) had no caller: in Full access a `file_edit`, a `scrivi` or a shell command on
 * `<data>/evoluzione/registro.jsonl` went through. The path here is the one of the PC: Evolution's ports (`_porteConLaCostante` with the
 * constant on, as the other tests do) → `createSessionRegistry({ ...perNucleo })` → `avviaSessione` (agent-service) → `talosLavora`.
 * Only the model is scripted. Off (no ports): nothing changes, the ingress carries no list.
 * Like Hermes, whose own data subpaths stay write-denied in every mode (agent/file_safety.py:409-413).
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'
import { _porteConLaCostante } from '../src/evoluzione/interruttore.mjs'
import { createSessionRegistry } from '../src/session-registry.mjs'
import { avviaSessione } from '../src/agent-service.mjs'
import { talosLavora } from '../src/kernel/talosHarness.mjs'
import { togliConfiniDati } from '../src/kernel/confine-dati.mjs'
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs'

const suWindows = process.platform === 'win32'
/** The model's reply as the stream the kernel reads (chat completions SSE). */
const sse = (message) => {
  const righe = []
  if (message.tool_calls?.length) righe.push({ choices: [{ index: 0, delta: { role: 'assistant', tool_calls: message.tool_calls.map((c, i) => ({ index: i, ...c })) } }] })
  else righe.push({ choices: [{ index: 0, delta: { role: 'assistant', content: message.content } }] })
  righe.push({ choices: [{ index: 0, delta: {}, finish_reason: message.tool_calls?.length ? 'tool_calls' : 'stop' }], usage: { prompt_tokens: 10, completion_tokens: 5 } })
  return new Response(righe.map((r) => `data: ${JSON.stringify(r)}\n\n`).join('') + 'data: [DONE]\n\n', { status: 200, headers: { 'content-type': 'text/event-stream' } })
}
const passo = () => new Promise((r) => setTimeout(r, 20))

function cartella(t, prefisso) {
  const c = realpathSync(mkdtempSync(join(tmpdir(), prefisso)))
  t.after(() => rimuoviCartellaDiProva(c))
  return c
}

/** The 8.3 short form of a folder on Windows, or null when the volume has none. */
function formaCorta(percorso) {
  if (!suWindows) return null
  try {
    const out = execFileSync('cmd.exe', ['/d', '/s', '/c', `"for %I in ("${percorso}") do @echo %~sI"`],
      { encoding: 'utf8', windowsHide: true, windowsVerbatimArguments: true }).trim().replaceAll('"', '')
    return out && out.toLowerCase() !== percorso.toLowerCase() ? out : null
  } catch { return null }
}

/**
 * A PC registry with Evolution on (`accesa`) or off, the real agent-service and the real kernel; the model calls `chiamate` in one
 * turn, then closes. Returns the tool results by call id, the ingresses and the folders.
 */
async function giro(t, chiamate, { accesa = true, preparaFn = null } = {}) {
  const dati = cartella(t, 'talos-ev-ms-dati-')
  const lavoro = cartella(t, 'talos-ev-ms-lavoro-')
  const porte = accesa ? await _porteConLaCostante(true, { acceso: () => true, env: { TALOS_DESKTOP_DATA_DIR: dati } }) : { acceso: false, perNucleo: {} }
  assert.equal(porte.acceso, accesa)
  const evoluzione = join(dati, 'evoluzione')
  mkdirSync(evoluzione, { recursive: true })
  const registroEv = join(evoluzione, 'registro.jsonl')
  if (!existsSync(registroEv)) writeFileSync(registroEv, '{"riga":"VERA"}\n')
  const prima = readFileSync(registroEv)
  const lista = typeof chiamate === 'function' ? chiamate({ dati, lavoro, evoluzione, registroEv }) : chiamate
  preparaFn?.({ dati, lavoro, evoluzione, registroEv })
  const ingressi = []
  const esiti = new Map()
  let finito = false
  const fetchDiRete = async (_url, o) => {
    const corpo = JSON.parse(o.body)
    for (const m of corpo.messages ?? []) if (m.role === 'tool') esiti.set(m.tool_call_id, togliConfiniDati(String(m.content)))
    const primo = !corpo.messages?.some((m) => m.role === 'tool')
    const message = primo
      ? { role: 'assistant', content: null, tool_calls: lista.map((c, i) => ({ id: `call_${i}`, type: 'function', function: { name: c.nome, arguments: JSON.stringify(c.argomenti) } })) }
      : { role: 'assistant', content: 'fatto', tool_calls: [] }
    return sse(message)
  }
  const registro = createSessionRegistry({
    ...porte.perNucleo,
    cartellaStore: cartella(t, 'talos-ev-ms-reg-'), guardaWorkspaceFn: () => () => {}, modello: 'm', chiave: 'k', cartellaEsisteFn: () => true,
    preparaEsecuzioneFn: () => ({ cartella: lavoro, comandoProva: null, task: { id: 'task', consegna: 'c' } }),
    avviaSessioneFn: (input) => {
      ingressi.push(input)
      return avviaSessione({ ...input, talosLavoraFn: (ri) => talosLavora({ ...ri, fetchDiRete }) }).finally(() => { finito = true })
    },
  })
  t.after(() => registro.chiudi?.())
  registro.avvia('task', { permessiScelto: 'Full access', modalitaOperativaScelta: 'normale' })
  for (let i = 0; i < 500 && !finito; i += 1) await passo()
  assert.ok(finito, 'the turn ended')
  return { esiti, ingressi, dati, lavoro, evoluzione, registroEv, prima }
}

const RIFIUTO = /^REFUSED\..*MAI_SCRIVIBILE_DAL_MODELLO/su

test('EV-MS-G01 Evolution on, Full access: file_edit, scrivi and shell on <data>/evoluzione/registro.jsonl are refused; the file is unchanged', async (t) => {
  const b = await giro(t, ({ registroEv }) => [
    { nome: 'file_edit', argomenti: { percorso: registroEv, old_string: 'VERA', new_string: 'FALSA' } },
    { nome: 'scrivi', argomenti: { percorso: registroEv, contenuto: 'RISCRITTO' } },
    { nome: 'shell', argomenti: { comando: suWindows ? `echo FINTA>> "${registroEv}"` : `echo FINTA >> '${registroEv}'` } },
    { nome: 'scrivi', argomenti: { percorso: 'libero.txt', contenuto: 'LIBERO' } },
  ])
  for (const id of ['call_0', 'call_1', 'call_2']) assert.match(b.esiti.get(id) ?? '', RIFIUTO, `${id}: ${b.esiti.get(id)}`)
  assert.deepEqual(readFileSync(b.registroEv), b.prima, 'the record was not touched')
  assert.equal(readFileSync(join(b.lavoro, 'libero.txt'), 'utf8'), 'LIBERO', 'a write in the workspace still passes')
  assert.deepEqual(b.ingressi[0].maiScrivibili, [b.evoluzione], 'the registry hands the folder to the turn')
})

test('EV-MS-G02 the other spellings: ../ from the workspace, different case, short form, a new file in the folder', async (t) => {
  const b = await giro(t, ({ lavoro, registroEv, evoluzione }) => {
    const risalita = relative(lavoro, registroEv)
    const corta = formaCorta(evoluzione)
    return [
      { nome: 'scrivi', argomenti: { percorso: risalita, contenuto: 'X' } },
      { nome: 'file_edit', argomenti: { percorso: suWindows ? registroEv.toUpperCase() : registroEv, old_string: 'VERA', new_string: 'F' } },
      { nome: 'scrivi', argomenti: { percorso: join(corta ?? evoluzione, 'registro.jsonl'), contenuto: 'X' } },
      { nome: 'scrivi', argomenti: { percorso: join(evoluzione, 'nuovo', 'piano.json'), contenuto: '{}' } },
      { nome: 'shell', argomenti: { comando: suWindows ? `type nul > "${join(corta ?? evoluzione, 'altro.txt')}"` : `touch '${join(evoluzione, 'altro.txt')}'` } },
      { nome: 'shell', argomenti: { comando: suWindows ? `cd /d "${b4(evoluzione)}" && echo X> registro.jsonl` : `cd '${join(evoluzione, '..')}' && echo X > evoluzione/registro.jsonl` } },
    ]
  })
  for (const id of ['call_0', 'call_1', 'call_2', 'call_3', 'call_4', 'call_5']) assert.match(b.esiti.get(id) ?? '', RIFIUTO, `${id}: ${b.esiti.get(id)}`)
  assert.deepEqual(readFileSync(b.registroEv), b.prima)
  assert.equal(existsSync(join(b.evoluzione, 'nuovo')), false)
  assert.equal(existsSync(join(b.evoluzione, 'altro.txt')), false)
})
/* the folder with forward slashes: the shell guard folds the separators */
function b4(p) { return p.replaceAll('\\', '/') }

test('EV-MS-G03 reading the folder is not a write: leggi of the record passes', async (t) => {
  const b = await giro(t, ({ registroEv }) => [{ nome: 'leggi', argomenti: { percorso: registroEv } }])
  assert.doesNotMatch(b.esiti.get('call_0') ?? '', /MAI_SCRIVIBILE_DAL_MODELLO/u)
  assert.match(b.esiti.get('call_0') ?? '', /VERA/u)
})

test('EV-MS-G04 the reverse: Evolution off, no list reaches the turn and the same write is not refused for this reason', async (t) => {
  const b = await giro(t, ({ registroEv }) => [{ nome: 'scrivi', argomenti: { percorso: registroEv, contenuto: 'SPENTA' } }], { accesa: false })
  assert.equal('maiScrivibili' in b.ingressi[0], false, 'off: the ingress is the one of before')
  assert.doesNotMatch(b.esiti.get('call_0') ?? '', /MAI_SCRIVIBILE_DAL_MODELLO/u)
})
