/*
 * Telefono 0.1.52 (giudice v3112, punto 4): le 6 righe di nucleo-eccezioni.json con fonte git:4d41edc14 vivono SOLO sul ramo del
 *   telefono, il cui PC di riferimento è lo 0.2.5 uscito (mobile/nucleo-del-pc-uscito.json, ee2d44803). In r4 la riga «pc»/«cli» su
 *   modelli-ritirati.mjs renderebbe cieco il cancello del PC proprio dove il PC quel file lo ha.
 * Dove scatta: in r4 si entra solo dalla coda di unione (`desktop/script/coda-unione.mjs`), che unisce SOPRA la testa di r4 e lancia
 *   le prove che raggiungono i file toccati (`scegliProve`: una prova toccata, o una che nomina un file toccato). Le righe e questa prova
 *   viaggiano nello stesso commit, quindi un'unione o un cherry-pick le porta insieme e la prova gira; nomina anche il file delle
 *   eccezioni, quindi gira pure se un'unione cambia solo quello. Il segno di r4 è la versione del PC nell'albero
 *   (harness-ui/desktop/package.json): 0.2.5 sul ramo del telefono, 0.2.6 o dopo in r4.
 */
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const RADICE = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const ECCEZIONI = join(RADICE, 'harness-ui', 'scripts', 'cancello', 'nucleo-eccezioni.json');
const VERSIONE_PC = join(RADICE, 'harness-ui', 'desktop', 'package.json');
const RIFERIMENTO = join(RADICE, 'mobile', 'nucleo-del-pc-uscito.json');
const PC_025 = 'ee2d44803049b608620b7117f139b258849c1aff';
const FONTE_0152 = '4d41edc14';

/** Perché le righe del telefono 0.1.52 non possono stare in questo albero (vuoto: possono, o non ci sono). */
export function fuoriPosto({ eccezioni, versionePc, riferimento }) {
  const righe = eccezioni.eccezioni.filter((r) => String(r.fonte).includes(FONTE_0152));
  if (!righe.length) return [];
  const motivi = [];
  if (versionePc !== '0.2.5') motivi.push(`il PC di questo albero è ${versionePc ?? 'sconosciuto'}, non lo 0.2.5: questo è r4 (o un ramo nato da r4)`);
  if (riferimento?.commit !== PC_025) motivi.push(`il riferimento del telefono non è il PC 0.2.5 uscito (${String(riferimento?.commit ?? 'assente').slice(0, 9)})`);
  return motivi.map((m) => `${righe.length} righe di nucleo-eccezioni.json con fonte git:${FONTE_0152} (telefono 0.1.52) fuori posto: ${m}. Toglile dall'unione: vivono solo sul ramo del telefono.`);
}

const leggiJson = (file) => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null);

test('ECC-R4-01 le eccezioni del telefono 0.1.52 non stanno in r4: in questo albero il PC è lo 0.2.5 e il telefono ci punta', () => {
  const eccezioni = leggiJson(ECCEZIONI);
  assert.ok(eccezioni, 'harness-ui/scripts/cancello/nucleo-eccezioni.json manca');
  const motivi = fuoriPosto({ eccezioni, versionePc: leggiJson(VERSIONE_PC)?.version, riferimento: leggiJson(RIFERIMENTO) });
  assert.deepEqual(motivi, []);
});

test('ECC-R4-02 al contrario: le stesse righe in un albero col PC 0.2.6 (r4) o senza riferimento del telefono sono rosse; senza righe niente', () => {
  const eccezioni = { eccezioni: [{ file: 'harness-ui/src/modelli-ritirati.mjs', prodotto: 'pc', motivo: 'x', fonte: `git:${FONTE_0152}` }] };
  const telefono = { commit: PC_025 };
  assert.deepEqual(fuoriPosto({ eccezioni, versionePc: '0.2.5', riferimento: telefono }), []);
  assert.match(fuoriPosto({ eccezioni, versionePc: '0.2.6', riferimento: telefono }).join('\n'), /il PC di questo albero è 0\.2\.6, non lo 0\.2\.5/u);
  assert.match(fuoriPosto({ eccezioni, versionePc: '0.2.5', riferimento: null }).join('\n'), /riferimento del telefono non è il PC 0\.2\.5 uscito \(assente\)/u);
  assert.deepEqual(fuoriPosto({ eccezioni: { eccezioni: [] }, versionePc: '0.2.6', riferimento: null }), []);
});
