// Cura 029, riga 308, giro 13 (rilettura avversaria del giro 12): un apice dentro un commento `#` restava aperto fino alla riga dopo
// e nascondeva la parentesi (`gc a.txt #'` a capo `gc -Delimiter x (gc list.txt) #'`): per la shell l'apice sta nel commento e la
// seconda riga gira davvero, in pwsh 7 e in 5.1. Ora un `#` in testa a una parola, con un apice nel resto della riga, avvisa.
// Niente qui esegue i comandi: si classificano e basta.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

const WIN = process.platform === 'win32';
function progetto(t) {
  const radice = fs.mkdtempSync(join(tmpdir(), 'g13-308-'));
  const cartella = join(radice, 'proj');
  fs.mkdirSync(join(cartella, 'src'), { recursive: true });
  fs.mkdirSync(join(cartella, '.git'));
  fs.writeFileSync(join(cartella, '.git', 'config'), '[core]\n');
  fs.writeFileSync(join(cartella, 'a.txt'), 'a\n');
  fs.writeFileSync(join(cartella, 'list.txt'), 'a.txt\n');
  fs.writeFileSync(join(cartella, 'src', 'a.txt'), 'b\n');
  t.after(() => rimuoviCartellaDiProva(radice));
  return cartella;
}
async function esito(cartella, nome, command) {
  const { shellScriveFuori, comandoFuori } = await import('../src/abbonamento-claude.mjs');
  const input = { command };
  const rifiuto = await shellScriveFuori(cartella, nome, input);
  return { rifiuto, avviso: rifiuto ? null : await comandoFuori(cartella, nome, input) };
}
async function maiNuda(cartella, casi) {
  const nude = [];
  for (const [n, c] of casi) {
    const { rifiuto, avviso } = await esito(cartella, n, c);
    if (!rifiuto && !avviso) nude.push(`${n} ${JSON.stringify(c)}`);
  }
  assert.deepEqual(nude, [], 'la carta non può essere nuda');
}
async function nude(cartella, casi) {
  const avvisate = [];
  for (const [n, c] of casi) {
    const { rifiuto, avviso } = await esito(cartella, n, c);
    if (rifiuto || avviso) avvisate.push(`${n} ${JSON.stringify(c)} -> ${JSON.stringify(rifiuto || avviso)}`);
  }
  assert.deepEqual(avvisate, [], 'comandi onesti: senza carta');
}
const P = c => ['PowerShell', c];

test("G13-1 un apice singolo nel commento `#'` non nasconde la riga dopo", { skip: !WIN }, async t => {
  const cartella = progetto(t);
  await maiNuda(cartella, [P("gc a.txt #'\ngc -Delimiter x (gc list.txt) #'"), P("gc a.txt #'\r\ngc -Delimiter x (gc list.txt) #'"),
    P("gc a.txt;#'\ngc -Delimiter x (gc list.txt) #'"), P("gc a.txt # nota'\ngc -Delimiter x (gc list.txt) #'")]);
});

test('G13-2 un apice doppio nel commento `#"` non nasconde la riga dopo', { skip: !WIN }, async t => {
  const cartella = progetto(t);
  await maiNuda(cartella, [P('gc a.txt #"\ngc -Delimiter x (gc list.txt) #"'), P('gc a.txt #"\r\ngc -Delimiter x (gc list.txt) #"')]);
});

test('G13-3 comandi onesti restano senza carta', { skip: !WIN }, async t => {
  const cartella = progetto(t);
  await nude(cartella, [P('git log --oneline # nota'), P('git diff --stat # nota'),P('git status'), P('gc a.txt # leggi il file'),
    P('git log --format="%h #%s"'), P("echo 'a #b'")]);
});
