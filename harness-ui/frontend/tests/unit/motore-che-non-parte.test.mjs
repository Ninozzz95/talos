/*
 * Cure B of 0.2.6 (judge v3122, 03/12/2026): the packaged local engine cannot start on this PC (a clean Windows without the
 * Visual C++ runtime) and TALOS opened without it. The two surfaces that already speak of the local engine say so, in English and
 * in Italian, with what to do: the engine card of Settings → Model lab (`runtime-modelli.js`, fed by `motoreLocale` of
 * GET /api/v1/runtime) and the Doctor's «Local engine» row (`doctor.js`, fed by `motoreLocale` of GET /api/v1/doctor or by the
 * engine test). The controls: with a working engine, or no reason given, both surfaces read exactly as before.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { aggiornaElencoRuntime, datiRuntimeModello } from '../../src/components/runtime-modelli.js';
import { vociDelDoctor, voceMotoreLocale } from '../../src/components/doctor.js';
import { impostaLingua } from '../../src/components/lingua.js';
import { documento } from './aiuto-dom-blocchi.mjs';

const VC = Object.freeze({ disponibile: false, causa: 'runtime-visual-c', codice: 3221225781 });
const SONDA = Object.freeze({ disponibile: false, causa: 'sonda', codice: 1 });
const conDocumento = (fai) => {
  const prima = globalThis.document;
  globalThis.document = documento();
  try { return fai(globalThis.document); } finally { globalThis.document = prima; }
};
const elencoCon = (runtimes, opzioni) => conDocumento((doc) => {
  const list = doc.createElement('div');
  aggiornaElencoRuntime(list, runtimes, opzioni);
  return list;
});
test.afterEach(() => impostaLingua('it'));

test('MOTORE-NON-PARTE-CARTA — the engine card says the engine cannot start here and what to do, English then Italian', () => {
  impostaLingua('en');
  const en = datiRuntimeModello({ runtimeId: 'llama.cpp', state: 'unavailable', models: [], nonDisponibile: VC });
  assert.equal(en.nome, 'llama.cpp');
  assert.equal(en.stato, "Can't start on this PC");
  assert.equal(en.tono, 'warning');
  assert.match(en.modelli, /Microsoft Visual C\+\+ Redistributable/);
  assert.match(en.avvisoMotore, /^Install the Microsoft Visual C\+\+ Redistributable \(x64\).*update TALOS/);
  assert.doesNotMatch(en.avvisoMotore, /[«»]/, 'English text, English quotes: the Italian « » stay in Italian (cure B review, list item)');
  assert.equal(en.riprovaGrafica, false);
  const enSonda = datiRuntimeModello({ runtimeId: 'llama.cpp', nonDisponibile: SONDA });
  assert.equal(enSonda.modelli, "The local engine can't start on this PC.");
  assert.doesNotMatch(enSonda.avvisoMotore + enSonda.modelli, /Visual C/);
  impostaLingua('it');
  const it = datiRuntimeModello({ runtimeId: 'llama.cpp', nonDisponibile: VC });
  assert.equal(it.stato, 'Non parte su questo PC');
  assert.match(it.modelli, /manca un componente di Windows/);
  assert.match(it.avvisoMotore, /^Installa «Microsoft Visual C\+\+ Redistributable»/);
  for (const d of [en, enSonda, it]) assert.doesNotMatch(JSON.stringify(d), /3221225781|0xC0000135|runtime-visual-c|sonda|STATUS_/, 'no codes on screen');
});

test('MOTORE-NON-PARTE-ELENCO — the card comes first in the engine list, only while no local engine is listed', () => {
  impostaLingua('it');
  const ollama = { runtimeId: 'ollama', state: 'unavailable', models: [] };
  const conCarta = elencoCon([ollama], { motoreLocale: VC });
  assert.equal(conCarta.childNodes.length, 2);
  assert.match(conCarta.childNodes[0].textContent, /^llama\.cppNon parte su questo PC/);
  assert.equal(conCarta.childNodes[0].querySelectorAll('[data-runtime-value]').length, 0, 'no address/check rows for an engine that never started');
  assert.equal(conCarta.childNodes[0].querySelectorAll('[data-runtime-engine-notice]').length, 1);
  // Nothing else listed: the card, not «No engine configured on the server».
  const solo = elencoCon([], { motoreLocale: VC });
  assert.equal(solo.childNodes.length, 1);
  assert.doesNotMatch(solo.textContent, /Nessun motore configurato/);
  // Controls: no reason, or an engine already in the list, and the list is what it was.
  assert.equal(elencoCon([ollama], {}).childNodes.length, 1);
  assert.match(elencoCon([], {}).textContent, /Nessun motore configurato/);
  const llama = { runtimeId: 'llama.cpp', state: 'observed', runtimeState: 'ready', models: [] };
  const conMotore = elencoCon([llama], { motoreLocale: VC });
  assert.equal(conMotore.childNodes.length, 1);
  assert.doesNotMatch(conMotore.textContent, /Non parte/);
  assert.equal(elencoCon([ollama], { motoreLocale: { disponibile: true } }).childNodes.length, 1);
});

test('MOTORE-NON-PARTE-DOCTOR — the «Local engine» row says it at once, from the Doctor result or from the engine test', () => {
  impostaLingua('en');
  const risultato = { chiaveApi: true, git: true, naviga: true, shell: 'desktop' }; // the smallest Doctor result `controlliDoctor` accepts
  const daRisultato = vociDelDoctor({ ...risultato, motoreLocale: VC }, {}, { esito: 'nonProvato' }).find((v) => v.id === 'motore');
  // Control: the same Doctor result without the reason keeps the row it had.
  assert.equal(vociDelDoctor(risultato, {}, { esito: 'nonProvato' }).find((v) => v.id === 'motore').gravita, 'info');
  assert.equal(daRisultato.gravita, 'warning');
  assert.match(daRisultato.riga, /^The local engine cannot start on this PC: .*Microsoft Visual C\+\+ Redistributable/);
  assert.match(daRisultato.dettaglio.join(' '), /^Install the Microsoft Visual C\+\+ Redistributable \(x64\)/);
  assert.doesNotMatch(daRisultato.dettaglio.join(' '), /[«»]/);
  assert.deepEqual(daRisultato.azioni, [], 'testing the engine would change nothing');
  assert.ok(!daRisultato.limite, 'no «what this check does not prove»: there is no test here (photo of 03/12, right panel)');
  impostaLingua('it');
  const daProva = voceMotoreLocale({ esito: 'nessunMotore', causa: 'sonda', codice: 1 });
  assert.equal(daProva.riga, 'Il motore locale non può partire su questo PC.');
  assert.match(daProva.dettaglio.join(' '), /apri il registro \(menu ⋯ › Apri il registro\)/, 'the menu said as the existing texts say it (varie.js updates.reason.notStarted)');
  assert.match(daProva.nienteDaFare, /TALOS riprova il motore locale ogni volta che si apre/);
  // While a test runs, or when it could not be sent, the row says that, as before.
  assert.equal(voceMotoreLocale({ esito: 'inCorso' }, VC).gravita, 'info');
  assert.equal(voceMotoreLocale({ esito: 'nonRiuscita' }, VC).riga, voceMotoreLocale({ esito: 'nonRiuscita' }).riga);
  // Controls: without a reason every outcome reads as before (the engine works, or there simply is none).
  for (const esito of ['nonProvato', 'risponde', 'nessunMotore', 'nessunModello']) {
    const prima = voceMotoreLocale({ esito, nome: 'Qwen3 4B', ms: 800 });
    assert.deepEqual(voceMotoreLocale({ esito, nome: 'Qwen3 4B', ms: 800 }, null), prima);
    assert.deepEqual(voceMotoreLocale({ esito, nome: 'Qwen3 4B', ms: 800 }, { disponibile: true }), prima);
    assert.doesNotMatch(prima.riga, /non può partire/);
  }
});
