// Revisore giro 3 (giudice v3181): prove in più, SOLO nella copia del revisore. Registro vero, ospite finto.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { NOME_COMPUTER_USE } from '../src/computer-use/attrezzo.mjs';
import { verificaPermessoScrittura } from '../src/kernel/talosHarness.mjs';
import { createSessionRegistry } from '../src/session-registry.mjs';
import { attendiScritture } from '../src/session-store.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';
import { giriAperti, uscitaCerta } from './aiuto/giri-aperti.mjs'; // uscita 0.2.6: il processo del file esce sempre (PR 118)

uscitaCerta();

const CARTELLA = mkdtempSync(join(tmpdir(), 'talos-revpp3-progetto-'));
test.after(() => rimuoviCartellaDiProva(CARTELLA));
async function carte(comando, consensiSessione, livello = 'scrittura-progetto') {
  const c = [];
  await verificaPermessoScrittura({ tipo: 'shell', comando }, { livelloAccesso: livello, cartella: CARTELLA, consensiSessione,
    chiediApprovazioneFn: async (x) => { c.push(x); return false; } });
  return c.length;
}
const consensiDi = (run) => (typeof run.consensiSessione === 'function' ? run.consensiSessione() : run.consensiSessione);
function nuovoRegistro(t) {
  const cartellaStore = mkdtempSync(join(tmpdir(), 'talos-revpp3-store-'));
  const runs = []; const sessioni = []; const aperti = giriAperti();
  const registro = createSessionRegistry({ cartellaStore, modello: 'm', chiave: 'k', cartellaEsisteFn: () => true,
    avviaSessioneFn: (input) => { runs.push(input); input.onEvento({ type: 'RunStarted', threadId: `t${runs.length}`, runId: `r${runs.length}` }); return aperti.resta(input, `t${runs.length}`); },
    preparaEsecuzioneFn: () => ({ cartella: CARTELLA, comandoProva: 'npm test', task: { id: 'task', consegna: 'delega un lavoro' } }),
    attrezziKernelFn: async () => ({ base: [], estesi: [NOME_COMPUTER_USE].map((nome) => ({ nome, descrizione: nome, tokenSchemaStimati: 1 })) }),
    ricercaWebFn: () => ({ ricercaWeb: null }), ospiteLuoghiFn: async () => ({ ok: true, testo: 'luoghi' }),
    ospiteComputerUseFn: async (_n, _a, opzioni) => { sessioni.push(opzioni.sessione); return { ok: true, testo: 'fatto' }; } });
  t.after(async () => { await aperti.chiudiTutti(registro); try { await attendiScritture({ cartellaStore }); } catch { /* */ } await rimuoviCartellaDiProva(cartellaStore); });
  registro.avvia('task', { permessiScelto: 'Workspace write', modalitaOperativaScelta: 'normale' });
  const giro = async (id) => { await runs[0].onComputerUseFn(NOME_COMPUTER_USE, { task: id }, { fase: 'esegui', toolCallId: id, segnale: new AbortController().signal }); return sessioni.at(-1); };
  return { runs, giro };
}

test('REV3-A tre app di fila: tutte e tre restano, nell ordine, e chiedono; dopo un riuscito nessuna', async (t) => {
  const { runs, giro } = nuovoRegistro(t);
  for (const app of ['chrome', 'winword', 'excel']) (await giro(`a-${app}`)).primoPianoNegato(app);
  assert.deepEqual(consensiDi(runs[0]).appSenzaPrimoPiano, ['chrome', 'winword', 'excel']);
  for (const c of ['start chrome', 'start winword', 'start excel', 'taskkill /IM excel.exe', 'taskkill /IM chrome.exe /F', 'spps -Name winword']) {
    assert.equal(await carte(c, consensiDi(runs[0])), 1, c);
  }
  (await giro('ok')).primoPianoNegato(null);
  for (const c of ['start chrome', 'start winword', 'start excel', 'spps -Id 12']) assert.equal(await carte(c, consensiDi(runs[0])), await carte(c, {}), c);
});

test('REV3-B due rifiuti sulla stessa app: una voce sola; poi un altra app si somma', async (t) => {
  const { runs, giro } = nuovoRegistro(t);
  (await giro('b1')).primoPianoNegato('chrome');
  (await giro('b2')).primoPianoNegato('chrome');
  assert.deepEqual(consensiDi(runs[0]).appSenzaPrimoPiano, ['chrome']);
  (await giro('b3')).primoPianoNegato('winword');
  (await giro('b4')).primoPianoNegato('chrome');
  assert.deepEqual(consensiDi(runs[0]).appSenzaPrimoPiano, ['chrome', 'winword']);
  assert.equal(await carte('start chrome', consensiDi(runs[0])), 1);
});

test('REV3-C dopo un riuscito, un nuovo rifiuto riparte da una voce sola', async (t) => {
  const { runs, giro } = nuovoRegistro(t);
  (await giro('c1')).primoPianoNegato('chrome');
  (await giro('c2')).primoPianoNegato(null);
  (await giro('c3')).primoPianoNegato('winword');
  assert.deepEqual(consensiDi(runs[0]).appSenzaPrimoPiano, ['winword']);
  assert.equal(await carte('start chrome', consensiDi(runs[0])), 0);
  assert.equal(await carte('start winword', consensiDi(runs[0])), 1);
});

test('REV3-D Accesso pieno: il segno non chiede (come prima)', async () => {
  const segno = { appSenzaPrimoPiano: ['chrome', 'winword'] };
  assert.equal(await carte('start chrome', segno, 'accesso-pieno'), await carte('start chrome', {}, 'accesso-pieno'));
});
