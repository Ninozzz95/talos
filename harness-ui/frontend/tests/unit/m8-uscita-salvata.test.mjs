/*
 * M8 (13/12/2026) — «Output intero salvato · Apri». La riga nasce SOLO dal campo tipato `uscitaSalvata`; l'avviso per il modello si
 * toglie dal testo a schermo con una COPIA della regola del kernel, tenuta uguale da questa prova; l'esito di un comando con l'avviso
 * dopo la testata si riconosce ancora (`exit N` in testa).
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { FORMA_AVVISO_USCITA_SALVATA, leggiEsitoComando, rigaEsitoDaMostrare, senzaAvvisoUscitaSalvata, senzaIntestazione, uscitaSalvataDaMostrare } from '../../src/components/esito-comando.js';
import { segnaUscitaSalvata } from '../../src/components/uscita-salvata.js';
import { impostaLingua } from '../../src/components/lingua.js';
import { RE_USCITA_SALVATA, RE_NOME_USCITA_SALVATA, nomeDellUscitaSalvata } from '../../../src/kernel/uscita-su-file.mjs';

const AVVISO = '[TALOS saved this output: 50000 characters, 900 lines. Shown here: lines 1-40 and 861-900. Full output: "C:\\s\\uscite\\abc\\shell-0123456789ab.txt". Read the omitted middle with leggi, or search it with cerca; do not re-run the command to see it.]\n';
const RIFERIMENTO = '[TALOS output reference: 11111111-2222-3333-4444-555555555555; retained 10 of 10 bytes.] Read retained bytes with process_output({"outputId":"11111111-2222-3333-4444-555555555555"}); follow nextOffset, and select stderr separately.\n';

test('M8-UI-01: la copia della regola dell avviso è UGUALE a quella del kernel, e il nome accettato pure', () => {
  assert.equal(FORMA_AVVISO_USCITA_SALVATA, RE_USCITA_SALVATA.source);
  const sorgente = readFileSync(fileURLToPath(new URL('../../src/components/esito-comando.js', import.meta.url)), 'utf8');
  const nome = /const NOME_USCITA_SALVATA = \/(.+)\/u;/u.exec(sorgente)?.[1];
  assert.equal(nome, RE_NOME_USCITA_SALVATA.source);
  assert.ok(RE_NOME_USCITA_SALVATA.test(nomeDellUscitaSalvata('shell', 'contenuto')), 'il kernel produce nomi che la riga accetta');
});

test('M8-UI-02 (M8-24 sul PC): un comando con l avviso dopo la testata resta un ESITO — `exit N` si legge, l avviso si toglie', () => {
  impostaLingua('it');
  const grezzo = `exit 2 [sandbox: none]\n${RIFERIMENTO}${AVVISO}riga 1\nriga 2\n`;
  const esito = leggiEsitoComando(grezzo);
  assert.equal(esito.uscita, 2);
  assert.equal(esito.riuscito, false);
  assert.ok(rigaEsitoDaMostrare(grezzo), 'la riga d esito di un comando fallito si mostra ancora');
  assert.equal(senzaAvvisoUscitaSalvata(senzaIntestazione(grezzo)), 'riga 1\nriga 2\n');
  for (const forma of ['could not save this output: 1 characters', 'did not save this output: too large. 1 characters']) {
    assert.equal(senzaAvvisoUscitaSalvata(`[TALOS ${forma}]\ncorpo`), 'corpo');
  }
});

test('M8-UI-03: si toglie solo la forma esatta e solo vicino alla testa', () => {
  assert.equal(senzaAvvisoUscitaSalvata('niente avviso\n'), 'niente avviso\n');
  assert.equal(senzaAvvisoUscitaSalvata(`  ${AVVISO}`), `  ${AVVISO}`, 'non all inizio di riga: resta');
  const lontano = `${'x'.repeat(5000)}\n${AVVISO}`;
  assert.equal(senzaAvvisoUscitaSalvata(lontano), lontano, 'in fondo a un output lungo: resta');
  assert.equal(senzaAvvisoUscitaSalvata(`${AVVISO}${AVVISO}`), AVVISO, 'una volta sola');
});

test('M8-UI-04: il campo tipato si valida — nome dal percorso solo della forma del kernel, motivi conosciuti', () => {
  assert.deepEqual(uscitaSalvataDaMostrare({ percorso: 'C:\\s\\uscite\\abc\\shell-0123456789ab.txt', caratteri: 50000, righe: 900 }),
    { salvata: true, nome: 'shell-0123456789ab.txt', caratteri: 50000, righe: 900 });
  assert.deepEqual(uscitaSalvataDaMostrare({ motivo: 'chat-piena', caratteri: 5, righe: 1 }), { salvata: false, motivo: 'chat-piena', caratteri: 5, righe: 1 });
  for (const cattivo of [null, 'x', {}, { percorso: '/a/b.exe', caratteri: 1, righe: 1 }, { percorso: '/a/shell-0123456789ab.txt', caratteri: -1, righe: 1 },
    { percorso: '/a/shell-0123456789ab.txt', caratteri: 1 }, { motivo: 'altro', caratteri: 1, righe: 1 }, { percorso: '/a/..', caratteri: 1, righe: 1 }]) {
    assert.equal(uscitaSalvataDaMostrare(cattivo), null, JSON.stringify(cattivo));
  }
});

function corpoFinto() {
  const doc = {
    createElement: (tag) => {
      const n = { tag, figli: [], dataset: {}, attributi: {}, textContent: '', title: '', className: '', ascoltatori: {},
        append: (...x) => n.figli.push(...x), setAttribute: (k, v) => { n.attributi[k] = String(v); },
        addEventListener: (k, f) => { n.ascoltatori[k] = f; } };
      return n;
    },
  };
  const corpo = doc.createElement('div');
  corpo.ownerDocument = doc;
  return corpo;
}

test('M8-UI-05: la riga «Output intero salvato · Apri» — Apri passa solo il NOME; una volta sola; non salvata = niente bottone', () => {
  impostaLingua('it');
  const corpo = corpoFinto();
  const aperti = [];
  const riga = segnaUscitaSalvata({ corpo, uscitaSalvata: { percorso: 'C:\\s\\uscite\\abc\\shell-0123456789ab.txt', caratteri: 50000, righe: 900 }, apri: (n) => aperti.push(n) });
  assert.ok(riga);
  const [frase, bottone] = riga.figli;
  assert.equal(`${frase.textContent}${bottone.textContent}`, 'Output intero salvato · Apri');
  bottone.ascoltatori.click({ stopPropagation() {} });
  assert.deepEqual(aperti, ['shell-0123456789ab.txt']);
  assert.equal(segnaUscitaSalvata({ corpo, uscitaSalvata: { percorso: 'C:\\x\\shell-0123456789ab.txt', caratteri: 1, righe: 1 }, apri: () => {} }), null, 'una volta sola');
  assert.equal(corpo.figli.length, 1);

  const nonSalvata = corpoFinto();
  const r2 = segnaUscitaSalvata({ corpo: nonSalvata, uscitaSalvata: { motivo: 'troppo-grande', caratteri: 40000000, righe: 3 }, apri: () => {} });
  assert.match(r2.textContent, /^Output intero non salvato: troppo grande · /u);
  assert.equal(r2.figli.length, 0, 'niente bottone');
  assert.equal(segnaUscitaSalvata({ corpo: corpoFinto(), uscitaSalvata: null, apri: () => {} }), null, 'senza campo, nessuna riga');

  impostaLingua('en');
  const en = segnaUscitaSalvata({ corpo: corpoFinto(), uscitaSalvata: { percorso: '/s/uscite/abc/shell-0123456789ab.txt', caratteri: 1, righe: 1 }, apri: () => {} });
  assert.equal(`${en.figli[0].textContent}${en.figli[1].textContent}`, 'Full output saved · Open');
  impostaLingua('it');
});

test('M8-UI-06: l app disegna la riga SOLO dal campo tipato e toglie l avviso solo con quel campo', () => {
  const app = readFileSync(fileURLToPath(new URL('../../src/legacy/app.js', import.meta.url)), 'utf8');
  assert.match(app, /const testoBlocco = evento\.uscitaSalvata \? senzaAvvisoUscitaSalvata\(testoGrezzoDelBlocco\) : testoGrezzoDelBlocco;/u);
  assert.match(app, /if \(info\?\.detail && evento\.uscitaSalvata\) \{/u);
  assert.match(app, /segnaUscitaSalvata\(\{ corpo: info\.detail, uscitaSalvata: evento\.uscitaSalvata,/u);
  assert.match(app, /\/saved-outputs\/\$\{encodeURIComponent\(nome\)\}\/apri`/u);
});
