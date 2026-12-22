import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import * as registro from '../src/provider-registry.mjs';
import { createProviderCredentialStore } from '../src/provider-credential-store.mjs';
import { FONTI_MODELLO } from '../src/model-destination.mjs';

/*
 * ⛔ Riga 281 (owner v3058 punto 5, sì del giudice v3059 a toccare il pezzo condiviso): il segno «adatto al telefono» è un DATO
 *   IN PIÙ nel record. Il telefono lo legge (per scegliere i suoi 26 fornitori senza un elenco a mano); il PC e la CLI no.
 *   Questa prova lo dimostra in tre modi: gli elenchi del PC e la `listPublic` sono identici a quelli presi PRIMA del segno
 *   (`fixtures/fornitori-pc-prima-del-telefono.json`, f2f769298); nessun file del PC o della CLI legge il segno; il registro
 *   accetta un record senza segno (vale «non sul telefono»: giudice v3073, campo facoltativo), così un fornitore nuovo non arriva
 *   al telefono «per caso» e chi non conosce il segno si comporta come prima.
 */

const QUI = fileURLToPath(new URL('.', import.meta.url));
const PRIMA = JSON.parse(readFileSync(join(QUI, 'fixtures', 'fornitori-pc-prima-del-telefono.json'), 'utf8'));

// owner v3058: i 26 = i 31 del registro senza `esterno` e `local` (vivono sul PC) e senza azure/bedrock/vertex («dopo», punto 4)
const I_26 = [
  'openai', 'chatgpt', 'deepseek', 'kimi', 'minimax', 'qwen', 'zai', 'anthropic', 'gemini', 'openrouter', 'ollama', 'lmstudio',
  'groq', 'cerebras', 'mistral', 'together', 'fireworks', 'deepinfra', 'novita', 'nebius', 'xai', 'ollama-cloud', 'huggingface',
  'zai-anthropic', 'minimax-anthropic', 'locale-ospite',
];

test('TEL-01 i fornitori adatti al telefono sono i 26 scelti dall\'owner, nell\'ordine del registro', () => {
  assert.deepEqual([...registro.ID_ADATTI_AL_TELEFONO], I_26);
  assert.equal(registro.ID_ADATTI_AL_TELEFONO.length, 26);
  for (const id of ['esterno', 'local', 'azure', 'bedrock', 'vertex']) assert.equal(registro.REGISTRO_FORNITORI[id].telefono, false, id);
});

test('TEL-02 il segno è facoltativo: un record senza segno vale «non sul telefono» e il registro lo accetta; un segno che non è vero/falso no', () => {
  for (const id of registro.ID_ADATTI_AL_TELEFONO) assert.equal(registro.REGISTRO_FORNITORI[id].telefono, true, id);
  const senza = { ...registro.REGISTRO_FORNITORI.openai };
  delete senza.telefono;
  // giudice v3073: campo facoltativo e aggiuntivo; chi aggiunge un record (PC, CLI) senza conoscerlo si comporta come prima
  assert.equal(registro.verificaRegistro({ openai: senza }), true);
  for (const errato of ['si', 1, null]) {
    assert.throws(() => registro.verificaRegistro({ openai: { ...registro.REGISTRO_FORNITORI.openai, telefono: errato } }), /telefono must be true or false/u, String(errato));
  }
  assert.doesNotThrow(() => registro.verificaRegistro());
});

// Riga 286 (02/12): i fornitori nati DOPO la fotografia (f2f769298) non sono un cambio del segno: si tolgono prima del confronto.
const NATI_DOPO = new Set(['tencent']);
const senzaNatiDopo = (elenco) => elenco.filter((voce) => !NATI_DOPO.has(typeof voce === 'string' ? voce : voce?.id));

test('TEL-03 il PC non cambia: gli elenchi del registro e FONTI_MODELLO sono quelli di prima del segno', () => {
  for (const [nome, prima] of Object.entries(PRIMA.elenchi)) {
    const ora = nome === 'FONTI_MODELLO' ? FONTI_MODELLO : registro[nome];
    assert.deepEqual(senzaNatiDopo([...ora]), prima, nome);
  }
});

test('TEL-04 il PC e la CLI non cambiano: GET /api/v1/providers (listPublic) è byte per byte quello di prima, senza il segno', () => {
  const keyring = { get() { return null; }, set() {}, remove() {} };
  const ora = createProviderCredentialStore({ env: {}, keyring }).listPublic();
  assert.equal(JSON.stringify(senzaNatiDopo(ora)), JSON.stringify(PRIMA.listPublic));
  assert.equal(ora.some((riga) => 'telefono' in riga), false);
});

function fileDi(cartella) {
  return readdirSync(cartella).flatMap((nome) => {
    const pieno = join(cartella, nome);
    if (statSync(pieno).isDirectory()) return nome === 'node_modules' ? [] : fileDi(pieno);
    return /\.(m?js|ts)$/u.test(nome) && !/\.test\./u.test(nome) ? [pieno] : [];
  });
}

test('TEL-05 nessun file del PC o della CLI che usa il registro legge il segno: lo legge solo il telefono', () => {
  // «telefono» c'è già in altri file con un altro senso (il telefono collegato al PC, `remoto/`): contano solo quelli che leggono il registro
  const radici = [join(QUI, '..', 'src'), join(QUI, '..', 'frontend', 'src'), join(QUI, '..', '..', 'cli', 'src')];
  const delRegistro = radici.flatMap(fileDi).filter((f) => !f.endsWith(join('harness-ui', 'src', 'provider-registry.mjs')))
    .map((f) => [f, readFileSync(f, 'utf8')]).filter(([, testo]) => /provider-registry/u.test(testo));
  assert.ok(delRegistro.length >= 10, `letti ${delRegistro.length} file che usano il registro`);
  assert.deepEqual(delRegistro.filter(([, testo]) => /ID_ADATTI_AL_TELEFONO|\.telefono\b/u.test(testo)).map(([f]) => f), []);
});
