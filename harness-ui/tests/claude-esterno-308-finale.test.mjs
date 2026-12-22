// Cura 029, riga 308, giro finale (rilettura avversaria del giro 13): due vie per far partire il commento `#` restavano fuori dal
// confine di parola. 1) U+0085 (NEL) per PowerShell è uno spazio, per `\s` di JavaScript no: `gc a.txt<NEL>#'` a capo
// `gc -Delimiter x (gc list.txt) #'` leggeva nudo. 2) Un `#` subito dopo un apice che chiude apre il commento: `gc 'a.txt'#'`.
// Tutte e due stampavano il segreto dal vivo, anche con `#"`. Niente qui esegue i comandi: si classificano e basta.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

const WIN = process.platform === 'win32';
function progetto(t) {
  const radice = fs.mkdtempSync(join(tmpdir(), 'fin-308-'));
  const cartella = join(radice, 'proj');
  fs.mkdirSync(join(cartella, 'src'), { recursive: true });
  fs.mkdirSync(join(cartella, '.git'));
  fs.writeFileSync(join(cartella, '.git', 'config'), '[core]\n');
  fs.writeFileSync(join(cartella, 'a.txt'), 'a\n');
  fs.writeFileSync(join(cartella, 'list.txt'), 'a.txt\n');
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
const DOPO = q => `\ngc -Delimiter x (gc list.txt) #${q}`;

test('FIN-1 U+0085 (NEL) davanti al `#` apre il commento come uno spazio', { skip: !WIN }, async t => {
  const cartella = progetto(t);
  await maiNuda(cartella, [P(`gc a.txt\u0085#'${DOPO("'")}`), P(`gc a.txt\u0085#"${DOPO('"')}`),
    P(`gc a.txt\u0085#'\r${DOPO("'")}`)]);
});

test('FIN-2 un `#` subito dopo un apice che chiude apre il commento', { skip: !WIN }, async t => {
  const cartella = progetto(t);
  await maiNuda(cartella, [P(`gc 'a.txt'#'${DOPO("'")}`), P(`gc 'a.txt'#"${DOPO('"')}`),
    P(`gc "a.txt"#'${DOPO("'")}`), P(`gc "a.txt"#"${DOPO('"')}`)]);
});

test('FIN-3 comandi onesti restano senza carta', { skip: !WIN }, async t => {
  const cartella = progetto(t);
  await nude(cartella, [P('git log --format="%h #%s"'), P("echo 'a #b'"), P('ls # nota'), P('git status'),
    P('git log --oneline # nota'), P('gc a.txt # leggi il file')]);
});
