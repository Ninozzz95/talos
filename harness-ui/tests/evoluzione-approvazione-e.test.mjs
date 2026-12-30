/**
 * EV-1, lotto E (forma `FORMA-CODICE-EV1-027-2026-12-06.md`, «Lotto E»): la carta «Attiva» di una creazione è SOLO della finestra
 * del PC. Il registro accetta il sì solo con `confermatoDa.daFinestraPC === true` (altrimenti 403 `SOLO_SU_QUESTO_PC` e la carta
 * resta), e a chi non è la finestra del PC la carta arriva ridotta (`daAttivareSulPC`, nome, senza `requestId`). I due eventi
 * `ActivitySnapshot` / `ActivityDelta` sono effimeri: mai nella storia, mai rigiocati.
 * Fonte: Hermes distingue il turno del visore locale (`hermes-agent-2026-12-02/approval/gate.py:1499-1509`).
 */
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

import { createSessionRegistry } from '../src/session-registry.mjs'
import { activityDelta, activitySnapshot } from '../src/agui-events.mjs'
import { cartaPerChiNonEFinestraPC, rifiutoDelSiFuoriDalPC, ACTIVITY_TYPE_COSTRUZIONE } from '../src/evoluzione/consegna.mjs'

const CARTA = Object.freeze({ tipo: 'creazione.attiva', idCreazione: 'crz_abcdef12', versione: 2, impronta: `sha256:${'a'.repeat(64)}`, nome: 'Diario', soloSuQuestoPC: true })

/** Waits for the event, not for a time: the check that follows says what is missing when it never comes. */
async function finche(condizione, ms = 10_000) {
  const fine = Date.now() + ms
  while (!condizione() && Date.now() < fine) await new Promise((r) => setTimeout(r, 5))
}
const carta = (eventi) => eventi.find((e) => e.type === 'ApprovalRequested')

async function scena(t, { riduci = true } = {}) {
  const runs = []
  const registry = createSessionRegistry({ cartellaStore: mkdtempSync(join(tmpdir(), 'talos-ev1e-')), modello: 'm', chiave: 'k', cartellaEsisteFn: () => true,
    preparaEsecuzioneFn: () => ({ cartella: 'C:/progetto', comandoProva: null, task: { id: 'task', consegna: 'x' } }),
    avviaSessioneFn: (input) => { input.onEvento({ type: 'RunStarted', threadId: 't', runId: 'r' }); runs.push(input); return new Promise(() => {}) },
    ...(riduci ? { riduciCartaFn: cartaPerChiNonEFinestraPC, rifiutoDelSiFn: rifiutoDelSiFuoriDalPC } : {}) })
  t.after(() => registry.chiudi?.())
  const { sessionId } = registry.avvia('task', { permessiScelto: 'Workspace write', modalitaOperativaScelta: 'normale' })
  return { registry, sessionId, run: runs[0] }
}

async function conCarta(t, opzioni) {
  const s = await scena(t, opzioni)
  const domanda = s.run.chiediApprovazioneFn({ ...CARTA })
  const inAttesa = () => s.registry.domandaInAttesa(s.sessionId, { daFinestraPC: true })?.requestId
  await finche(inAttesa)
  return { ...s, domanda, requestId: inAttesa() }
}

const aperta = (esito) => esito === true || esito?.approvato === true

test('EV1E-AP-01 a yes without daFinestraPC (the CLI, a script in process) is 403 SOLO_SU_QUESTO_PC and the card stays', async (t) => {
  const { registry, sessionId, requestId } = await conCarta(t)
  assert.ok(requestId, 'premise: the card is pending')
  const r = registry.rispondiApprovazione(sessionId, requestId, true)
  assert.equal(r.code, 'SOLO_SU_QUESTO_PC')
  assert.equal(registry.domandaInAttesa(sessionId, { daFinestraPC: true })?.requestId, requestId, 'the card stays pending')
})

test('EV1E-AP-02 a yes from a device (remote origin) or from the window without the PC header is 403', async (t) => {
  const { registry, sessionId, requestId } = await conCarta(t)
  for (const confermatoDa of [{ tipo: 'dispositivo', dispositivoId: 'tel' }, { tipo: 'finestra-pc' }, { tipo: 'finestra-pc', daFinestraPC: 'true' }, { tipo: 'dispositivo', daFinestraPC: 1 }]) {
    assert.equal(registry.rispondiApprovazione(sessionId, requestId, true, { confermatoDa }).code, 'SOLO_SU_QUESTO_PC', JSON.stringify(confermatoDa))
  }
})

test('EV1E-AP-03 the yes of the PC window opens the card; a no is accepted from anyone', async (t) => {
  const a = await conCarta(t)
  assert.deepEqual(a.registry.rispondiApprovazione(a.sessionId, a.requestId, true, { confermatoDa: { tipo: 'finestra-pc', daFinestraPC: true } }), { ok: true })
  assert.equal(aperta(await a.domanda), true)
  const b = await conCarta(t)
  assert.equal(b.registry.rispondiApprovazione(b.sessionId, b.requestId, false, { confermatoDa: { tipo: 'dispositivo', dispositivoId: 'tel' } }).ok, true)
  assert.equal(aperta(await b.domanda), false)
})

test('EV1E-AP-04 a listener that is not the PC window receives the reduced card, the PC window the whole one', async (t) => {
  const { registry, sessionId, run } = await scena(t)
  const remoto = []
  const pc = []
  registry.iscriviti(sessionId, (e) => remoto.push(e), 0)
  registry.iscriviti(sessionId, (e) => pc.push(e), 0, { daFinestraPC: true })
  run.chiediApprovazioneFn({ ...CARTA })
  await finche(() => carta(remoto) && carta(pc))
  const cartaRemota = remoto.find((e) => e.type === 'ApprovalRequested')
  const cartaPC = pc.find((e) => e.type === 'ApprovalRequested')
  assert.ok(cartaPC?.requestId, 'the PC window gets the requestId')
  assert.equal(cartaPC.azione.soloSuQuestoPC, true)
  assert.ok(cartaRemota, 'the remote listener gets a card')
  assert.equal('requestId' in cartaRemota, false, 'no requestId to the remote listener')
  assert.deepEqual(cartaRemota.azione, { tipo: 'creazione.attiva', daAttivareSulPC: true, nome: 'Diario' })
  /* the replay too */
  const tardi = []
  registry.iscriviti(sessionId, (e) => tardi.push(e), 0)
  const rigiocata = tardi.find((e) => e.type === 'ApprovalRequested')
  assert.ok(rigiocata && !('requestId' in rigiocata), 'the replay is reduced as well')
  const pending = registry.domandaInAttesa(sessionId)
  assert.equal(pending?.requestId, undefined, 'pending, read by someone else: no requestId')
  assert.equal(pending?.azione?.daAttivareSulPC, true)
})

test('EV1E-AP-05 the other cards are never reduced', async (t) => {
  const { registry, sessionId, run } = await scena(t)
  const remoto = []
  registry.iscriviti(sessionId, (e) => remoto.push(e), 0)
  run.chiediApprovazioneFn({ tipo: 'shell', comando: 'dir' })
  await finche(() => carta(remoto))
  assert.ok(remoto.find((e) => e.type === 'ApprovalRequested')?.requestId)
})

test('EV1E-AP-06 ActivitySnapshot and ActivityDelta are ephemeral: delivered live, never replayed', async (t) => {
  const { registry, sessionId, run } = await scena(t)
  const vivi = []
  registry.iscriviti(sessionId, (e) => vivi.push(e), 0, { daFinestraPC: true })
  run.onEvento(activitySnapshot({ messageId: 'm1', activityType: ACTIVITY_TYPE_COSTRUZIONE, content: { passo: 1 } }))
  run.onEvento(activityDelta({ messageId: 'm1', activityType: ACTIVITY_TYPE_COSTRUZIONE, patch: [{ op: 'replace', path: '/passo', value: 2 }] }))
  await finche(() => vivi.filter((e) => e.type.startsWith('Activity')).length >= 2)
  assert.deepEqual(vivi.filter((e) => e.type.startsWith('Activity')).map((e) => e.type), ['ActivitySnapshot', 'ActivityDelta'])
  const dopo = []
  registry.iscriviti(sessionId, (e) => dopo.push(e), 0, { daFinestraPC: true })
  assert.equal(dopo.filter((e) => e.type.startsWith('Activity')).length, 0, 'never replayed')
})

test('EV1E-AP-07 the two AG-UI builders are pure and shaped like the AG-UI schemas', () => {
  assert.deepEqual(activitySnapshot({ messageId: 'm', activityType: 't', content: { a: 1 } }), { type: 'ActivitySnapshot', messageId: 'm', activityType: 't', content: { a: 1 } })
  assert.deepEqual(activityDelta({ messageId: 'm', activityType: 't', patch: [] }), { type: 'ActivityDelta', messageId: 'm', activityType: 't', patch: [] })
})

test('EV1E-AP-08 without the reducer (Evolution off) nothing changes for a listener', async (t) => {
  const { registry, sessionId, run } = await scena(t, { riduci: false })
  const remoto = []
  registry.iscriviti(sessionId, (e) => remoto.push(e), 0)
  run.chiediApprovazioneFn({ ...CARTA })
  await finche(() => carta(remoto))
  assert.ok(remoto.find((e) => e.type === 'ApprovalRequested')?.requestId, 'off: the card is as it was')
})

test('WOW-BIND-01 pending', { timeout: 30_000 }, async (t) => {
  const { registry, sessionId, requestId, run, domanda } = await conCarta(t)
  const altro = run.chiediApprovazioneFn({ ...CARTA, versione: 3 })
  assert.equal(registry.domandaInAttesa(sessionId, { daFinestraPC: true }).requestId, requestId)
  assert.equal((await altro).code, 'APPROVAZIONE_PENDENTE')
  assert.equal(registry.rispondiApprovazione(sessionId, requestId, false).ok, true)
  assert.equal(aperta(await domanda), false)
})

test('EV1-POLICY-01 reduced disable', () => {
  const x = cartaPerChiNonEFinestraPC({ type: 'ApprovalRequested', requestId: 'r', azione: { ...CARTA, tipo: 'creazione.spegni' } })
  assert.equal(x.azione.tipo, 'creazione.spegni')
  assert.equal(x.requestId, undefined)
  assert.equal(x.azione.impronta, undefined)
})

/* Revisione della fusione 029, punto 3 (16/12/2026): il rifiuto di una seconda carta mentre una aspetta è nato con Evolution
   (WOW-BIND-01) e vale solo a Evolution accesa. Spenta (nessun ospite delle creazioni, nessun riduttore), la seconda carta prende
   il posto della prima come nella candidata fa2075d79, dove il ramo non esisteva. */
test('EVV-AP-PEND-01 Evolution off: a second card is asked as before the merge, never refused as pending', { timeout: 30_000 }, async (t) => {
  const { registry, sessionId, run } = await scena(t, { riduci: false })
  run.chiediApprovazioneFn({ ...CARTA })
  const inAttesa = () => registry.domandaInAttesa(sessionId, { daFinestraPC: true })?.requestId
  await finche(inAttesa)
  const prima = inAttesa()
  assert.ok(prima)
  let esitoSeconda = 'in attesa'
  run.chiediApprovazioneFn({ ...CARTA, versione: 3 }).then((e) => { esitoSeconda = e })
  await finche(() => esitoSeconda !== 'in attesa' || (inAttesa() && inAttesa() !== prima))
  assert.equal(esitoSeconda, 'in attesa', 'off: no APPROVAZIONE_PENDENTE refusal')
  const seconda = inAttesa()
  assert.ok(seconda && seconda !== prima, 'off: the second card is the one waiting, as before the merge')
})
