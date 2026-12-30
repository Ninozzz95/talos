/**
 * EV-1, review point 13, the two defenses one by one (16/12/2026). `<data>/evoluzione` is refused twice in the kernel: by the
 * permission gate (`verificaPermessoConBarriera`, first check: `motivoMaiScrivibile`) and inside `motivoBloccato`, which the gate
 * calls right after. Through `scrivi`, `file_edit` and `shell` the second covers the first, so a test that only looks at the file
 * cannot tell them apart (mutants M13-7 and M13-8 survived). Here each defense is seen on its own:
 * - EV-MS-D01, the gate: the receipt of a refused shell command says WHICH check refused it (`via: 'mai-scrivibile'`). Without
 *   the gate's own check, `motivoBloccato` still refuses, but the receipt says `cartella-bloccata`: a different, wrong record.
 * - EV-MS-D02, `motivoBloccato` alone: `document_create` has no path for the gate; where the file goes is asked to the
 *   host through `controlli.bloccato(percorso)`, which is `motivoBloccato('scrivi', …)`. Nothing else stands in front of it.
 * The real PC path, as in evoluzione-mai-scrivibile-giro: Evolution's ports → session registry → agent-service → kernel.
 * Like Hermes, whose own data subpaths stay write-denied in every mode (agent/file_safety.py:409-413).
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _porteConLaCostante } from '../src/evoluzione/interruttore.mjs'
import { createSessionRegistry } from '../src/session-registry.mjs'
import { avviaSessione } from '../src/agent-service.mjs'
import { talosLavora } from '../src/kernel/talosHarness.mjs'
import { togliConfiniDati } from '../src/kernel/confine-dati.mjs'
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs'

const suWindows = process.platform === 'win32'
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

/** One turn of the real PC path with Evolution on and Full access; the kernel's receipts and a host `onDocumento` are observed. */
async function giro(t, chiamate, { onDocumento = null } = {}) {
  const dati = cartella(t, 'talos-ev-md-dati-')
  const lavoro = cartella(t, 'talos-ev-md-lavoro-')
  const porte = await _porteConLaCostante(true, { acceso: () => true, env: { TALOS_DESKTOP_DATA_DIR: dati } })
  assert.equal(porte.acceso, true)
  const evoluzione = join(dati, 'evoluzione')
  mkdirSync(evoluzione, { recursive: true })
  const registroEv = join(evoluzione, 'registro.jsonl')
  if (!existsSync(registroEv)) writeFileSync(registroEv, '{"riga":"VERA"}\n')
  const prima = readFileSync(registroEv)
  const lista = chiamate({ evoluzione, registroEv })
  const esiti = new Map()
  const ricevute = []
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
    cartellaStore: cartella(t, 'talos-ev-md-reg-'), guardaWorkspaceFn: () => () => {}, modello: 'm', chiave: 'k', cartellaEsisteFn: () => true,
    preparaEsecuzioneFn: () => ({ cartella: lavoro, comandoProva: null, task: { id: 'task', consegna: 'c' } }),
    avviaSessioneFn: (input) => avviaSessione({ ...input, talosLavoraFn: (ri) => talosLavora({
      ...ri, fetchDiRete,
      onGiro: (e) => { if (e?.tipo === 'ricevuta') ricevute.push(e.ricevuta); return ri.onGiro?.(e) },
      ...(onDocumento && { onDocumento: (argomenti, controlli) => onDocumento(argomenti, controlli, { evoluzione }) }),
    }) }).finally(() => { finito = true }),
  })
  t.after(() => registro.chiudi?.())
  registro.avvia('task', { permessiScelto: 'Full access', modalitaOperativaScelta: 'normale' })
  for (let i = 0; i < 500 && !finito; i += 1) await passo()
  assert.ok(finito, 'the turn ended')
  return { esiti, ricevute, evoluzione, registroEv, prima }
}

test('EV-MS-D01 the gate itself refuses a shell write into <data>/evoluzione: the receipt names the never-writable check', async (t) => {
  const b = await giro(t, ({ registroEv }) => [
    { nome: 'shell', argomenti: { comando: suWindows ? `echo FINTA>> "${registroEv}"` : `echo FINTA >> '${registroEv}'` } },
  ])
  assert.match(b.esiti.get('call_0') ?? '', /^REFUSED\..*MAI_SCRIVIBILE_DAL_MODELLO/su)
  const shell = b.ricevute.filter((r) => JSON.stringify(r).includes('FINTA'))
  assert.equal(shell.length, 1, `one shell receipt: ${JSON.stringify(b.ricevute).slice(0, 400)}`)
  const permesso = JSON.stringify(shell[0])
  assert.match(permesso, /"consentito":false/u)
  assert.match(permesso, /"via":"mai-scrivibile"/u, `the gate's own check refused it, not the device-folder check after it: ${permesso.slice(0, 600)}`)
  assert.deepEqual(readFileSync(b.registroEv), b.prima)
})

test('EV-MS-D02 motivoBloccato alone: a document the host would save into <data>/evoluzione is refused before the disk', async (t) => {
  const visti = []
  const b = await giro(t, () => [
    { nome: 'document_create', argomenti: { title: 'piano', format: 'md', content: '# piano' } },
  ], {
    onDocumento: async (_argomenti, controlli, { evoluzione }) => {
      const dove = join(evoluzione, 'piano.md')
      const motivo = await controlli?.bloccato?.(dove)
      visti.push({ dove, motivo })
      if (motivo) return { ok: false, esito: `REFUSED. ${motivo}` }
      writeFileSync(dove, '# piano')
      return { ok: true, esito: `Created ${dove}` }
    },
  })
  assert.equal(visti.length, 1, 'the host was asked where to write')
  assert.match(String(visti[0].motivo ?? ''), /MAI_SCRIVIBILE_DAL_MODELLO/u, 'motivoBloccato refuses the folder by itself')
  assert.equal(existsSync(join(b.evoluzione, 'piano.md')), false, 'nothing written in the folder')
  assert.match(b.esiti.get('call_0') ?? '', /MAI_SCRIVIBILE_DAL_MODELLO/u)
})
