// @ts-check
/*
 * EVV-LATO-01 (giudice v3601, 11/12): sulla 0.2.7 le guardie di Evolution confrontano l'unione di Evolution col suo primo genitore
 * (`LATO` contro `ORACOLO`, hash fissati). `blobDelLavoro` e `differenze` usavano già il LATO, ma `alberoDelRamo` copiava il lavoro di
 * adesso: ogni cambio al server venuto dopo (gli allegati) faceva diventare rossa la prova dal vivo. Qui: con un lato fissato l'albero
 * del ramo ha gli stessi file, byte per byte, del commit LATO.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { LATO, PERCORSI_DEL_SERVER, SALTA_SENZA_ORACOLO, alberoDelRamo, blobDellOracolo, git } from './aiuto/oracolo-evoluzione.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

test('EVV-LATO-01: con un lato fissato l albero del ramo è il commit LATO, non il lavoro di adesso', { skip: SALTA_SENZA_ORACOLO || (LATO ? false : 'nessun lato fissato: il ramo è il lavoro di adesso') }, (t) => {
  const dentro = mkdtempSync(path.join(tmpdir(), 'talos-evv-lato-'));
  t.after(() => rimuoviCartellaDiProva(dentro));
  const cartella = alberoDelRamo(dentro);
  const file = [];
  const giro = (d) => {
    for (const v of readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, v.name);
      if (v.isDirectory()) giro(p);
      else if (v.isFile() && !(d === cartella && v.name === '.completo')) file.push(p);
    }
  };
  giro(cartella);
  const r = git(['hash-object', '--no-filters', '--stdin-paths'], `${file.join('\n')}\n`);
  assert.equal(r.status, 0, r.stderr);
  const impronte = r.stdout.toString('utf8').trim().split('\n');
  const visti = new Map(file.map((f, i) => [path.relative(cartella, f).split(path.sep).join('/'), impronte[i]]));
  const attesi = blobDellOracolo(PERCORSI_DEL_SERVER, LATO);
  const diversi = [...new Set([...visti.keys(), ...attesi.keys()])].filter((p) => visti.get(p) !== attesi.get(p)).sort();
  assert.deepEqual(diversi.slice(0, 20), [], `${diversi.length} file diversi dal commit ${LATO}`);
  assert.ok(attesi.size > 100, `il commit ${LATO} porta i file del server (${attesi.size})`);
});
