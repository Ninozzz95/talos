/*
 * Riga 138, cura 3: il file provvisorio che porta una chiave restava sul disco quando il salvataggio cadeva. Ora se ne va in ogni
 * caduta, scrittura compresa. Il registro del TPM NO: contiene chiavi pubbliche, e il suo `.tmp` senza registro è la traccia che
 * vieta il ripiego (giro 5, F4). Cadute sempre finte, passate come dipendenza.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmdirSync, writeFileSync, writeSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { creaFirmatoreSoftware, creaFirmatoreTpm, statoRegistroTpm } from '../src/evoluzione/firmatore.mjs';
import { scriviChiaveProtetta } from '../src/llama-router-supervisor.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

const errore = (code) => Object.assign(new Error(code), { code });
const cartella = (t) => { const c = mkdtempSync(join(tmpdir(), 'talos-138-')); t.after(() => rimuoviCartellaDiProva(c)); return c; };
const protettore = async () => ({ ok: true, valore: 'cGFjY28tcHJvdGV0dG8=' });

test('138 firmatore software: rinomina o scrittura che cadono, nessun provvisorio con la chiave e l errore vero a chi chiama', async (t) => {
  const cadute = {
    EPERM: { rinomina: () => { throw errore('EPERM'); } },
    // la scrittura cade DOPO i primi byte: la chiave è già sul disco
    ENOSPC: { scrivi: (fd, testo) => { writeSync(fd, testo); throw errore('ENOSPC'); } },
  };
  for (const [code, disco] of Object.entries(cadute)) {
    const dati = cartella(t);
    await assert.rejects(creaFirmatoreSoftware({ cartellaDati: dati, esegui: protettore, disco }), { code });
    assert.deepEqual(readdirSync(join(dati, 'evoluzione')), [], code);
  }
  const dati = cartella(t);
  assert.equal((await creaFirmatoreSoftware({ cartellaDati: dati, esegui: protettore })).custodia, 'software');
  assert.deepEqual(readdirSync(join(dati, 'evoluzione')), ['firmatore-software.json'], 'controllo: senza cadute si salva');
});

test('138 registro del TPM: il provvisorio di una scrittura interrotta RESTA, è la traccia che vieta il ripiego', async (t) => {
  const dati = cartella(t);
  const registro = join(dati, 'evoluzione', 'chiavi-tpm-di-questo-pc.json');
  mkdirSync(registro, { recursive: true }); // una cartella al posto del registro: la rinomina cade davvero
  const { x, y } = generateKeyPairSync('ec', { namedCurve: 'P-256' }).publicKey.export({ format: 'jwk' });
  const testa = Buffer.alloc(8);
  testa.write('ECS1', 'latin1');
  testa.writeUInt32LE(32, 4);
  const pubblica = Buffer.concat([testa, Buffer.from(x, 'base64url'), Buffer.from(y, 'base64url')]).toString('base64');
  await assert.rejects(creaFirmatoreTpm({ cartellaDati: dati, attesaMs: 0, esegui: async () => ({ ok: true, pubblica }) }), (e) => ['EPERM', 'EACCES', 'EBUSY'].includes(e.code));
  rmdirSync(registro);
  assert.equal(statoRegistroTpm(dati).motivo, 'registro-tpm-interrotto');
});

test('138 chiave del router: rinomina o scrittura che cadono, nessun provvisorio, la chiave di prima intatta', (t) => {
  const cadute = {
    EPERM: { rinomina: () => { throw errore('EPERM'); } },
    ENOSPC: { scrivi: (...a) => { writeFileSync(...a); throw errore('ENOSPC'); } },
  };
  for (const [code, disco] of Object.entries(cadute)) {
    const dati = cartella(t);
    const file = join(dati, 'router.key');
    writeFileSync(file, 'prima\n');
    assert.throws(() => scriviChiaveProtetta(file, 'segreta\n', { piattaforma: 'linux', ...disco }), { code });
    assert.deepEqual(readdirSync(dati), ['router.key'], code);
    assert.equal(readFileSync(file, 'utf8'), 'prima\n');
  }
});
