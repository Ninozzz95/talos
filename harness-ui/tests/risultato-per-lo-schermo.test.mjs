/* Il risultato di un attrezzo come si MOSTRA: coperto prima del taglio, con la maschera giusta, senza falsi allarmi sulle uscite oneste. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mascheraDelRisultato, mostraCoperto, copriPemAperti, trattieniVivo, codaVivaCoperta, esitoCoperto } from '../src/risultato-per-lo-schermo.mjs';
import { percorsoDaCoprire } from '../src/percorsi-segreti.mjs';
import { eUnFileSegreto, PERCORSI_SEGRETI } from '../src/path-policy.mjs';

const TOKEN = `ghp_${'A1b2C3d4E5'.repeat(3)}abcdef`; // finto, forma GitHub (36 dopo il prefisso)
const AWS = 'AKIAIOSFODNN7' + 'EXAMPLQ';
const PEM = ['-----BEGIN RSA ' + 'PRIVATE KEY-----', ...Array.from({ length: 6 }, (_, i) => `MIIEowIBAAKCAQEA${String(i).repeat(48)}`), '-----END RSA PRIVATE KEY-----'].join('\n');
const CONOSCIUTI = new Set(['shell', 'leggi', 'cerca', 'web_search', 'time_now']);
const m = (nome, args = {}) => mascheraDelRisultato(nome, JSON.stringify(args), { conosciuto: CONOSCIUTI });

test('prova rossa: un\'uscita con segreti finti, mostrata com\'era, li fa vedere; coperta no', () => {
  const uscita = `export GITHUB_TOKEN=${TOKEN}\nAWS_ACCESS_KEY_ID=${AWS}\n${PEM}\nfatto`;
  assert.ok(uscita.includes(TOKEN)); // ciò che oggi il PC mette nel <pre>
  const visto = m('shell', { comando: 'cat x' })(uscita);
  for (const s of [TOKEN, AWS, 'MIIEowIBAAKCAQEA']) assert.ok(!visto.includes(s), s);
  assert.match(visto, /fatto$/u);
});

test('il file segreto usa la maschera piena, il codice normale la prosa; un attrezzo sconosciuto la piena', () => {
  /* Una forma che SOLO la piena copre (la prosa la lascia): `password: …` lo coprono tutte e due, non distingue le maschere; dalla 0.2.10
     anche `Authorization: Basic …` (prova sotto), quindi qui la password di uno strumento di pubblicazione sulla riga di comando. */
  const testo = 'twine upload --password aHVudGVyMjpodW50ZXIy dist/*';
  const corpo = 'aHVudGVyMjpodW50ZXIy';
  assert.ok(!m('leggi', { percorso: 'C:\\app\\.env' })(testo).includes(corpo));
  assert.ok(!m('leggi', { percorso: 'config/db-credentials.txt' })(testo).includes(corpo));
  assert.equal(m('leggi', { percorso: 'src/app.js' })(testo), testo);
  assert.ok(!mascheraDelRisultato('attrezzo_nuovo', '{}')(testo).includes(corpo));
  assert.ok(!m('leggi', 'non json')(testo).includes(corpo));
  assert.equal(m('cerca', { cosa: 'x' })(testo), testo);
  /* e la password dopo il suo nome la coprono tutte e due le maschere, anche in un file di codice normale */
  for (const vista of [m('leggi', { percorso: 'src/app.js' }), m('shell')]) assert.ok(!vista('password:\nhunter2hunter2').includes('hunter2'));
});

test('percorsi: stessa lista di path-policy, nessuna seconda copia', () => {
  for (const p of ['.env', 'C:\\Users\\a\\.ssh\\id_rsa', '/home/a/.aws/credentials', 'k/server.pem', 'service-account.json']) {
    assert.equal(percorsoDaCoprire(p), true, p);
    assert.equal(eUnFileSegreto(p.split(/[\\/]/u).at(-1)) || percorsoDaCoprire(p), true);
  }
  for (const p of ['src/app.js', 'README.md', '.env.example', 'https://x.org/.env', 'id_rsa.pub']) assert.equal(percorsoDaCoprire(p), false, p);
  assert.ok(Object.isFrozen(PERCORSI_SEGRETI));
});

test('colori ANSI dentro al segreto: coperto; senza segreti i colori restano', () => {
  const colorato = `\x1b[32mtoken\x1b[0m: \x1b[1m${TOKEN.slice(0, 10)}\x1b[22m${TOKEN.slice(10)}\n`;
  const visto = m('shell')(colorato);
  assert.ok(!visto.includes(TOKEN.slice(10)) && !visto.replace(/\x1b\[[0-9;]*m/gu, '').includes(TOKEN));
  const onesto = '\x1b[32m✔ 12 passed\x1b[0m\n';
  assert.equal(m('shell')(onesto), onesto);
});

test('taglio a 200 righe e a 4000 caratteri: si copre PRIMA di tagliare', () => {
  const righe = Array.from({ length: 198 }, (_, i) => `riga ${i}`).join('\n');
  const fuori = mostraCoperto(`${righe}\n${PEM}\ncoda`, 200, m('shell'), { caratteri: 4000 });
  assert.ok(!fuori.testo.includes('MIIEowIBAAKCAQEA'), fuori.testo.slice(-200));
  for (let taglio = 3990; taglio < 4040; taglio += 1) {
    const testo = `${'a '.repeat(Math.floor((taglio - 30) / 2))}x GITHUB_TOKEN=${TOKEN} fine`;
    const visto = mostraCoperto(testo, 200, m('shell'), { caratteri: 4000 }).testo;
    assert.ok(!visto.includes(TOKEN.slice(0, 12)), String(taglio));
  }
});

test('segreto spezzato a ogni carattere: la maschera sul testo intero lo copre sempre', () => {
  const testo = `prima\nOPENAI_API_KEY=sk-proj-${'Zx9'.repeat(16)}\ndopo`;
  const intero = m('shell')(testo);
  assert.ok(!intero.includes('Zx9Zx9Zx9'));
  for (let i = 1; i < testo.length; i += 1) assert.equal(m('shell')(testo.slice(0, i) + testo.slice(i)), intero);
});

test('venti e più uscite oneste restano identiche (hash git, UUID, base64 di immagini, codice, prove)', () => {
  const png = `data:image/png;base64,${'iVBORw0KGgoAAAANSUhEUgAA'.repeat(40)}`;
  const oneste = [
    'commit 37dc9ffce8a1b2c3d4e5f60718293a4b5c6d7e8f\nAuthor: A <a@b.c>\n\n    fix: tetto',
    '37dc9ff fix: tetto\n7326614 feat: maschera',
    'diff --git a/x.mjs b/x.mjs\nindex 0a1b2c3..4d5e6f7 100644',
    'id: 3f2504e0-4f89-11d3-9a0c-0305e82c3301', 'request 550e8400-e29b-41d4-a716-446655440000 done',
    png, `<img src="${png}">`,
    'ℹ tests 12\nℹ pass 12\nℹ fail 0', '# pass 12\n# fail 0', '✔ 1824 passing (3s)',
    'tokens: 1234 in, 567 out', 'key: value', 'function somma(a, b) {\n  return a + b;\n}',
    'import { readFile } from "node:fs/promises";', 'npm warn deprecated glob@7.2.3',
    'sha256: e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    'total 24\ndrwxr-xr-x 2 a a 4096 Dec 20 20:00 src', 'On branch main\nnothing to commit, working tree clean',
    'Cargo.lock: checksum = "a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2"',
    'PID 4821 listening on http://127.0.0.1:5173/', 'https://github.com/org/repo/blob/main/README.md',
    '-----BEGIN PUBLIC KEY-----\nMFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAE\n-----END PUBLIC KEY-----',
    'Version: 1.2.3\nHash: abc',
  ];
  assert.ok(oneste.length >= 20);
  for (const u of oneste) {
    assert.equal(m('shell')(u), u, u.slice(0, 60));
    assert.equal(m('leggi', { percorso: 'src/x.js' })(u), u, u.slice(0, 60));
  }
  /* il SOLO titolo di un PEM privato lo copre il nucleo (comune al telefono) con tutte e due le maschere: scelta del nucleo, non un'uscita onesta */
  const titolo = 'const PEM_TITLE = "-----BEGIN ' + 'PRIVATE KEY-----";';
  for (const vista of [m('shell'), m('leggi', { percorso: 'src/x.js' })]) assert.equal(vista(titolo), 'const PEM_TITLE = "[redacted]";');
});

/** Il migliore di tre: una pausa della macchina non è il costo del codice. */
const migliore = (lavoro) => Math.min(...[0, 1, 2].map(() => { const da = performance.now(); lavoro(); return performance.now() - da; }));

test('1 MB di uscita: un aggiornamento non ha costo quadratico', () => {
  const riga = 'compilazione del modulo 37dc9ffce ok 3f2504e0-4f89-11d3-9a0c-0305e82c3301\n';
  // Le prime 250 righe sono quelle mostrate; le altre sono corte, così un costo per riga pesa cinque volte di più e si stacca dal tetto.
  const mega = riga.repeat(250) + 'compilazione ok\n'.repeat(Math.ceil((1_048_576 - riga.length * 250) / 16));
  const maschera = m('shell');
  mostraCoperto(mega, 200, maschera, { caratteri: 4000 });
  const msVista = migliore(() => mostraCoperto(mega, 200, maschera, { caratteri: 4000 }));
  const chiave = `-----BEGIN ${'PRIVATE'} KEY-----\n${'A'.repeat(1_000_000)}`;
  const msPem = migliore(() => copriPemAperti(chiave));
  console.log(`misura: 1 MB a 200 righe/4000 caratteri ${msVista.toFixed(1)} ms; PEM da 1 MB ${msPem.toFixed(1)} ms`);
  // Misurati 1 ms e 1,2 ms (22/12/2026); il difetto, un costo quadratico su un milione di caratteri, vale molti secondi.
  assert.ok(msVista < 1_500, `${msVista.toFixed(1)} ms`);
  assert.ok(msPem < 1_500,`${msPem.toFixed(1)} ms PEM`);
});

const CORPO = PEM.split('\n').slice(1, -1).join('\n');
const FINE = '-----END RSA PRIVATE KEY-----';

test('0.2.10: il corpo di una chiave senza il titolo (tail, sed -n 2,30p, cat -n, JSON) si copre all indietro dall END', () => {
  const forme = [`${CORPO}\n${FINE}\n`, `${CORPO}\n${FINE}\nfatto`, `${CORPO}\n${FINE}`.split('\n').map((r, i) => `${String(i + 2).padStart(6)}\t${r}`).join('\n'),
    JSON.stringify({ out: `${CORPO}\n${FINE}` }), `${CORPO}\n${FINE}`.replace(/\n/gu, '\r\n')];
  for (const t of forme) for (const maschera of [m('shell'), m('leggi', { percorso: 'note.txt' })]) {
    assert.ok(!maschera(t).includes('MIIEow'), JSON.stringify(t.slice(0, 40)));
  }
  assert.ok(m('shell')(`${CORPO}\n${FINE}\nfatto`).endsWith('\nfatto'));
  assert.ok(m('shell')(`Ecco la chiave:\n${CORPO}\n${FINE}`).startsWith('Ecco la chiave:\n'));
  const immagine = Array.from({ length: 8 }, () => 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk').join('\n');
  assert.equal(m('shell')(immagine), immagine); // senza END: base64 d immagine intatto
});

test('0.2.10: uscita viva, la parola lunga ancora aperta aspetta lo spazio; il finale resta intero', () => {
  const shell = m('shell');
  const tutto = `riga\ntoken ${TOKEN} fine\n`;
  let grezzo = '';
  for (const c of tutto) {
    grezzo = trattieniVivo(grezzo + c, 40);
    const visto = codaVivaCoperta(grezzo, 40, shell);
    assert.ok(!visto.includes(TOKEN.slice(0, 8)), visto);
  }
  assert.ok(codaVivaCoperta('scarico Downloading ', 40, shell).includes('Downloading'));
  assert.ok(!codaVivaCoperta('scarico Downloadi', 40, shell).includes('Downloadi'));
  assert.equal(codaVivaCoperta('fatto 45%', 40, shell), 'fatto 45%');
  assert.equal(esitoCoperto('scarico Downloading', shell, 4000), 'scarico Downloading');
});

test('0.2.10: il tetto del vivo scarta la prima parola spezzata dal taglio (Terminale dell agente, 256.000)', () => {
  const tutto = `x ${TOKEN}${' parola'.repeat(2_000)}`;
  for (let da = 3; da < 3 + TOKEN.length - 8; da += 3) {
    const t = tutto.slice(da);
    const tenuto = trattieniVivo(t, Infinity, { caratteri: t.length - 4_000 - 1 });
    assert.ok(!tenuto.includes(TOKEN.slice(da - 2, da + 6)) && tenuto.startsWith(' parola'), tenuto.slice(0, 20));
  }
});

test('0.2.10: vivo da 1 MB a pezzi da 4 KB (righe, barre con \\r, nessun a capo): a ogni pezzo si tiene poco, quindi il costo non cresce', () => {
  const shell = m('shell');
  assert.ok(trattieniVivo('45% |###|\r'.repeat(5_000), 1).length <= 10 * 202, '\\r chiude la riga');
  const prove = ['lorem ipsum dolor sit amet '.repeat(40_000), ' 45% |##########| 12.3 MB/s\r'.repeat(36_000), 'x'.repeat(1_000_000)];
  for (const mega of prove) {
    const t0 = performance.now();
    let grezzo = ''; let massimo = 0;
    for (let i = 0; i < mega.length; i += 4096) {
      grezzo = trattieniVivo(grezzo + mega.slice(i, i + 4096), 40);
      massimo = Math.max(massimo, grezzo.length);
      codaVivaCoperta(grezzo, 40, shell);
    }
    const ms = performance.now() - t0;
    console.log(`misura: vivo 1 MB/4 KB ${JSON.stringify(mega.slice(0, 6))} ${ms.toFixed(0)} ms, tenuti ${massimo}`);
    // Il controllo che conta: il testo tenuto non cresce coi pezzi. Il tempo (100 ms il caso peggiore, 22/12/2026) ferma solo una maschera
    // quadratica sui 12.000 caratteri tenuti: 256 pezzi da 144 milioni di passi, molti secondi.
    assert.ok(massimo <= 12_000, `tenuti ${massimo}`);
    assert.ok(ms < 1_500, `${ms.toFixed(0)} ms`);
  }
});
