/*
 * 20/12/2026 — ogni regola dei messaggi del kernel è legata al testo VERO del dizionario, nelle due lingue. Il 02/11 «attrezzi» è
 *   diventato «strumenti» nel dizionario e non nella regola: la frase italiana di oggi non era più riconosciuta, e se n'è accorta
 *   solo una prova del telefono. Qui le frasi non si copiano: si leggono dal dizionario, così il prossimo cambio di parola è rosso subito.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { messaggioDelKernelNellaLingua, spiegaErrore } from '../../src/components/errori.js';
import { impostaLingua } from '../../src/components/lingua.js';
import testi from '../../src/i18n/testi/errori.js';

const PREFISSO = 'kernel.';
/** Pezzi che entrano dentro altre frasi: non sono messaggi, quindi non hanno una regola. */
const PEZZI = ['kernel.quantiToken', 'kernel.statoSconosciuto'];
const VALORI = { secondi: '90', stato: '503', dettaglio: 'Retry.', conversazione: '', finestra: '' };
const FRASI = Object.keys(testi.it).filter((c) => c.startsWith(PREFISSO) && !PEZZI.includes(c));
const riempi = (frase) => frase.replace(/\{(\w+)\}/gu, (_, nome) => {
  assert.ok(Object.hasOwn(VALORI, nome), `segnaposto nuovo senza valore di prova: {${nome}}`);
  return VALORI[nome];
});
const nella = (lingua, f) => { impostaLingua(lingua); try { return f(); } finally { impostaLingua('it'); } };

test('KRD-01 ogni frase del kernel nel dizionario è riconosciuta dalla sua regola, in italiano e in inglese', () => {
  assert.ok(FRASI.length > 40, `${FRASI.length} frasi`);
  const sbagliate = [];
  for (const chiave of FRASI) {
    for (const scritta of ['it', 'en']) {
      for (const letta of ['it', 'en']) {
        const detta = nella(letta, () => messaggioDelKernelNellaLingua(riempi(testi[scritta][chiave])));
        if (detta !== riempi(testi[letta][chiave]).trim() && detta !== riempi(testi[letta][chiave])) sbagliate.push(`${chiave} ${scritta}→${letta}: ${detta}`);
      }
    }
  }
  assert.deepEqual(sbagliate, []);
});

test('KRD-02 regole e dizionario hanno le stesse chiavi: nessuna regola senza testo, nessun testo senza regola', () => {
  const sorgente = readFileSync(new URL('../../src/components/errori.js', import.meta.url), 'utf8');
  const regole = [...sorgente.matchAll(/\{ chiave: 'errori\.(kernel\.\w+)'/gu)].map((m) => m[1]);
  assert.deepEqual([...regole].sort(), [...FRASI].sort());
  assert.deepEqual(Object.keys(testi.en).filter((c) => c.startsWith(PREFISSO)).sort(), [...FRASI, ...PEZZI].sort());
});

test('KRD-03 le chat salvate prima del 02/11 hanno ancora «attrezzi»: la frase vecchia si riconosce e si dice con le parole di oggi', () => {
  const vecchia = 'Il motore locale non ha accettato questa richiesta, nemmeno senza gli attrezzi.';
  assert.equal(messaggioDelKernelNellaLingua(vecchia), testi.it['kernel.motoreLocaleRifiuta']);
  assert.equal(nella('en', () => messaggioDelKernelNellaLingua(vecchia)), testi.en['kernel.motoreLocaleRifiuta']);
});

test('KRD-04 la risposta vuota si riconosce con la parola vecchia e con quella nuova, anche senza il codice', () => {
  for (const parola of ['attrezzi', 'strumenti']) {
    assert.equal(spiegaErrore(`Il modello ha risposto senza testo né ${parola} (3 volte).`).id, 'risposta-vuota-dopo-tentativi', parola);
  }
});
