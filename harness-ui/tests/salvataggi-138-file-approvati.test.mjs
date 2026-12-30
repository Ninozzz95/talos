/*
 * Riga 138, cura 2: mettere da parte un file del computer use cambiato da fuori era un `rename` senza ritento. Un antivirus che
 * tiene il file per qualche millesimo bastava a lasciare il file estraneo al suo posto, con un errore. Rifiuti sempre finti.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { rename } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { accountDelleImpronte, creaCustodeFileComputerUse, SERVIZIO_IMPRONTE_COMPUTER_USE } from '../src/computer-use/file-approvati.mjs';
import { creaAdattatorePortachiaviInMemoria } from '../src/adattatore-keyring.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

const APPROVATA = '{"schema":"talos.computer-use-settings.v1","acceso":false}\n';
const ESTRANEA = '{"acceso":true}\n';

function banco(deps, { registrato = APPROVATA } = {}) {
  const cartella = mkdtempSync(join(tmpdir(), 'talos-138-'));
  const file = join(cartella, '.computer-use-impostazione.json');
  writeFileSync(file, APPROVATA);
  const portachiavi = creaAdattatorePortachiaviInMemoria();
  portachiavi.set(SERVIZIO_IMPRONTE_COMPUTER_USE, accountDelleImpronte([file]), `v1:${createHash('sha256').update(registrato, 'utf8').digest('hex')}`);
  const custode = creaCustodeFileComputerUse({ file: [file], portachiavi, deps });
  const copie = () => readdirSync(cartella).filter((nome) => nome.includes('.changed-')).map((nome) => readFileSync(join(cartella, nome), 'utf8'));
  return { file, custode, copie, chiudi: () => rimuoviCartellaDiProva(cartella) };
}
const negato = () => Object.assign(new Error('EPERM: operation not permitted, rename'), { code: 'EPERM' });

test('138 file approvati: EPERM due volte e poi libero, il file cambiato va da parte e l approvato torna, senza errori', async () => {
  const attese = [];
  let rifiuti = 2;
  const b = banco({ rename: async (da, a) => { if (rifiuti > 0) { rifiuti -= 1; throw negato(); } return rename(da, a); }, attendi: async (ms) => { attese.push(ms); } });
  try {
    writeFileSync(b.file, ESTRANEA);
    const esito = await b.custode.controlla();
    assert.deepEqual(esito.errori, []);
    assert.deepEqual(b.copie(), [ESTRANEA], 'la copia del file cambiato');
    assert.equal(readFileSync(b.file, 'utf8'), APPROVATA);
    assert.deepEqual(attese, [20, 40]);
  } finally { b.chiudi(); }
});

test('138 file approvati: il contenuto cambia durante l attesa del ritento, e quando il testo vecchio ricompare va da parte anche lui', async () => {
  const SALVATA_DOPO = '{"acceso":true,"nota":"salvata durante l attesa"}\n';
  let rifiuti = 1;
  const b = banco({ rename: async (da, a) => { if (rifiuti > 0) { rifiuti -= 1; throw negato(); } return rename(da, a); }, attendi: async () => { writeFileSync(b.file, SALVATA_DOPO); } });
  try {
    writeFileSync(b.file, ESTRANEA);
    assert.deepEqual((await b.custode.controlla()).errori, []);
    assert.deepEqual(b.copie(), [SALVATA_DOPO], 'la copia tiene il testo salvato durante l attesa');
    writeFileSync(b.file, ESTRANEA);
    assert.deepEqual((await b.custode.controlla()).errori, []);
    assert.deepEqual(b.copie().sort(), [ESTRANEA, SALVATA_DOPO].sort(), 'il testo vecchio non era in nessuna copia: mai sovrascritto senza');
    assert.equal(readFileSync(b.file, 'utf8'), APPROVATA);
    writeFileSync(b.file, SALVATA_DOPO);
    await b.custode.controlla();
    assert.equal(b.copie().length, 2, 'un testo che ha già la sua copia non ne fa un altra');
  } finally { b.chiudi(); }
});

test('138 file approvati: sempre EPERM, dopo l ultimo tentativo il file non si tocca e l errore si dice; un altro errore non si ritenta', async () => {
  for (const [errore, attesi] of [[negato(), 10], [Object.assign(new Error('full'), { code: 'ENOSPC' }), 1]]) {
    let tentativi = 0;
    const b = banco({ rename: async () => { tentativi += 1; throw errore; }, attendi: async () => {} });
    try {
      writeFileSync(b.file, ESTRANEA);
      const esito = await b.custode.controlla();
      assert.deepEqual(esito.errori, [{ file: b.file, fase: 'da-parte', codice: errore.code }]);
      assert.equal(readFileSync(b.file, 'utf8'), ESTRANEA);
      assert.equal(tentativi, attesi, errore.code);
    } finally { b.chiudi(); }
  }
});
