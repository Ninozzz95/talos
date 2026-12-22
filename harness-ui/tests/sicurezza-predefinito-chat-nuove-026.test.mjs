/*
 * ⛔⛔ Cura di sicurezza 0.2.6 (03/12/2026, revisione REV-SIC-01, ordine del giudice v3116 punto 4) — la difesa nel NUCLEO, qualunque mappa
 *   arrivi dal client (un client vecchio, un predefinito della 0.2.5 con la shell «sempre»):
 *   · «Sola lettura» non scrive mai senza carta: un «sempre» per strumento sugli strumenti che scrivono vale come se non ci fosse e decide
 *     il livello (un no, senza carta); un comando che SOLO legge passa come prima; «chiedi» resta una carta; uno strumento di un connettore
 *     dichiarato di sola lettura resta «sempre» (owner 13:50, «Come Claude Code»);
 *   · «Chiede prima» con un «sempre»: dentro il progetto passa, FUORI chiede con la carta «fuori dal progetto» (e il suo «per questa
 *     cartella»); col pieno dell'ospite (la CLI) niente cambia;
 *   · «Scrive nel progetto» e «Accesso pieno» come prima.
 * ⛔ NESSUNA PROVA ESEGUE UN COMANDO: le stringhe sono testo per il cancello.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, realpathSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join, sep } from 'node:path';
import { verificaPermessoScrittura, rifiutoPrimaDelDisco, sempreSospesoDallaSolaLettura, talosLavora, cartaForzataPrevista } from '../src/kernel/talosHarness.mjs';
import { soloLetture, scrittureDelComando } from '../src/kernel/scritture-della-shell.mjs';
import { __lettoreDeiComandi as L } from '../src/kernel/cancellazioni-critiche.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

function radice(t) {
  const r = realpathSync.native(mkdtempSync(join(tmpdir(), 'talos-sic026-')));
  const progetto = join(r, 'lavori', 'progetto');
  const fuori = join(r, 'lavori', 'fuori');
  const casa = join(r, 'casa');
  const temporanea = join(r, 'tmp');
  for (const d of [progetto, join(progetto, 'src'), fuori, casa, temporanea]) mkdirSync(d, { recursive: true });
  const era = { TEMP: process.env.TEMP, TMP: process.env.TMP, TMPDIR: process.env.TMPDIR, HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE };
  Object.assign(process.env, { TEMP: temporanea, TMP: temporanea, TMPDIR: temporanea, HOME: casa, USERPROFILE: casa });
  t.after(() => {
    for (const [k, v] of Object.entries(era)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
    return rimuoviCartellaDiProva(r);
  });
  return { progetto, fuori, casa };
}

async function cancello(azione, { risposta = false, ...opzioni } = {}) {
  const domande = [];
  const esito = await verificaPermessoScrittura(azione, { chiediApprovazioneFn: async (d) => { domande.push(d); return risposta; }, ...opzioni });
  return { esito, domande };
}
const shell = (comando) => ({ tipo: 'shell', comando });
/* Rete sicura 0.2.6 (giudice v3174): col «sempre», dentro il progetto un comando passa senza carta se è una lettura; altrimenti UNA carta,
   quella del comando che scrive, mai la carta fuori */
async function dentroColSempre(comando, livelloAccesso, cartella) {
  const { esito, domande } = await cancello(shell(comando), { livelloAccesso, cartella, permessiPerAttrezzo: { shell: 'sempre' } });
  return esito.consentito ? domande.length === 0 : domande.length === 1 && esito.via === 'shell-che-scrive' && !domande[0].fuoriDalProgetto;
}
const SEMPRE = { shell: 'sempre', scrivi: 'sempre', file_edit: 'sempre', prova: 'sempre', document_create: 'sempre', generate_image: 'sempre' };

test('SIC026-01 «Sola lettura» con la shell «sempre»: scrivere dentro e fuori è un no SENZA carta (prima passava)', async (t) => {
  const { progetto } = radice(t);
  /* `echo` e `ls` sono letture per l'elenco chiuso: la redirezione no (prima della cura del WIP `echo x > note.txt` passava ancora) */
  /* K5 (revisore mutanti): un bersaglio che il lettore non sa leggere (`~altro`, `cd -`) non è una lettura */
  for (const comando of ['echo x > note.txt', 'echo x > ../fuori/x.txt', 'ls -la > list.txt', 'cat a.txt >> ~/note.txt', 'rm -rf src', 'npm install', 'git commit -m "x"',
    'echo x > ~altro/a.txt', 'cd - && ls > a.txt']) {
    const { esito, domande } = await cancello(shell(comando), { livelloAccesso: 'lettura', cartella: progetto, permessiPerAttrezzo: { shell: 'sempre' } });
    assert.deepEqual([esito.consentito, esito.via, domande.length], [false, 'livello-lettura', 0], comando);
  }
  /* anche con la parola della politica, come la manda il client */
  const parola = await cancello(shell('echo x > note.txt'), { livelloAccesso: 'Read only', cartella: progetto, permessiPerAttrezzo: { shell: 'sempre' } });
  assert.deepEqual([parola.esito.consentito, parola.esito.via], [false, 'livello-lettura']);
});

test('SIC026-02 «Sola lettura» con la shell «sempre»: un comando che SOLO legge passa senza carta, come prima', async (t) => {
  const { progetto } = radice(t);
  for (const comando of ['git status', 'ls -la', 'git diff', 'cat package.json']) {
    const { esito, domande } = await cancello(shell(comando), { livelloAccesso: 'lettura', cartella: progetto, permessiPerAttrezzo: { shell: 'sempre' } });
    assert.deepEqual([esito.consentito, esito.via, domande.length], [true, 'permesso-per-attrezzo-sempre', 0], comando);
  }
});

test('SIC026-03 «Sola lettura»: ogni strumento che scrive con «sempre» è un no senza carta; «chiedi» resta una carta; «nega» resta un no', async (t) => {
  const { progetto } = radice(t);
  for (const tipo of ['scrivi', 'file_edit', 'prova', 'document_create', 'generate_image']) {
    const azione = { tipo, percorso: join(progetto, 'a.txt'), comando: 'npm test' };
    const { esito, domande } = await cancello(azione, { livelloAccesso: 'lettura', cartella: progetto, permessiPerAttrezzo: SEMPRE });
    assert.deepEqual([esito.consentito, esito.via, domande.length], [false, 'livello-lettura', 0], tipo);
    const prima = await rifiutoPrimaDelDisco(azione, { livelloAccesso: 'lettura', permessiPerAttrezzo: SEMPRE, cartella: progetto });
    assert.equal(prima?.via, 'livello-lettura', `${tipo}: il no prima del disco`);
  }
  const chiedi = await cancello(shell('echo x > note.txt'), { livelloAccesso: 'lettura', cartella: progetto, permessiPerAttrezzo: { shell: 'chiedi' }, risposta: true });
  assert.deepEqual([chiedi.esito.consentito, chiedi.domande.length], [true, 1], '«chiedi» scelto dalla persona: una carta, e il sì vale');
  const nega = await cancello(shell('git status'), { livelloAccesso: 'lettura', cartella: progetto, permessiPerAttrezzo: { shell: 'nega' } });
  assert.deepEqual([nega.esito.consentito, nega.esito.via], [false, 'permesso-per-attrezzo-nega']);
});

test('SIC026-04 «Sola lettura»: lo strumento di un connettore dichiarato di sola lettura resta «sempre»; letture e altri livelli non si toccano', async () => {
  assert.equal(sempreSospesoDallaSolaLettura({ tipo: 'mcp__docs__cerca' }, 'lettura', { mcp__docs__cerca: 'sempre' }), false);
  const mcp = await verificaPermessoScrittura({ tipo: 'mcp__docs__cerca' }, { livelloAccesso: 'lettura', permessiPerAttrezzo: { mcp__docs__cerca: 'sempre' }, chiediApprovazioneFn: async () => false });
  assert.deepEqual([mcp.consentito, mcp.via], [true, 'permesso-per-attrezzo-sempre']);
  assert.equal(sempreSospesoDallaSolaLettura({ tipo: 'leggi' }, 'lettura', { leggi: 'sempre' }), false);
  for (const livello of ['su-richiesta', 'scrittura-progetto', 'accesso-pieno', undefined]) {
    assert.equal(sempreSospesoDallaSolaLettura({ tipo: 'shell', comando: 'echo x > a' }, livello, { shell: 'sempre' }), false, String(livello));
  }
  assert.equal(sempreSospesoDallaSolaLettura({ tipo: 'shell', comando: 'echo x > a' }, 'lettura', { shell: 'chiedi' }), false, 'solo il «sempre»');
});

test('SIC026-05 «Chiede prima» con la shell «sempre»: dentro una scrittura chiede (rete sicura), FUORI chiede con la carta «fuori dal progetto» (prima passava)', async (t) => {
  const { progetto, fuori } = radice(t);
  const dentro = await cancello(shell('echo x > note.txt'), { livelloAccesso: 'su-richiesta', cartella: progetto, permessiPerAttrezzo: { shell: 'sempre' } });
  assert.deepEqual([dentro.esito.consentito, dentro.esito.via, dentro.domande.length], [false, 'shell-che-scrive', 1]); // rete sicura (giudice v3174)
  for (const comando of ['echo x > ../fuori/x.txt', 'rm -rf ~/Desktop/vecchio', 'cp a.txt ~/Documents/']) {
    const { esito, domande } = await cancello(shell(comando), { livelloAccesso: 'su-richiesta', cartella: progetto, permessiPerAttrezzo: { shell: 'sempre' } });
    assert.deepEqual([esito.consentito, domande.length], [false, 1], comando);
    assert.ok(domande[0].fuoriDalProgetto, `${comando}: la carta dice fuori dal progetto`);
  }
  /* rete sicura: col «sempre» la carta fuori non offre «per questa cartella» (la carta del comando che scrive resterebbe); una cartella
     consentita altrove toglie la carta fuori, non quella del comando */
  const carta = (await cancello(shell('echo x > ../fuori/x.txt'), { livelloAccesso: 'su-richiesta', cartella: progetto, permessiPerAttrezzo: { shell: 'sempre' } })).domande[0].fuoriDalProgetto;
  assert.deepEqual([carta.cartella, carta.chiave], [fuori, undefined]);
  const chiave = (await cancello(shell('echo x > ../fuori/x.txt'), { livelloAccesso: 'scrittura-progetto', cartella: progetto })).domande[0].fuoriDalProgetto.chiave;
  assert.ok(chiave);
  const consentita = await cancello(shell('echo y > ../fuori/y.txt'), { livelloAccesso: 'On request', cartella: progetto, permessiPerAttrezzo: { shell: 'sempre' }, consensiSessione: { cartelleFuori: [chiave] } });
  assert.deepEqual([consentita.esito.consentito, consentita.esito.via, consentita.domande.length], [false, 'shell-che-scrive', 1]);
});

test('SIC026-06 «Chiede prima» con «Scrittura: sempre»: un file fuori dal progetto chiede; dentro passa', async (t) => {
  const { progetto, fuori } = radice(t);
  const esterno = await cancello({ tipo: 'scrivi', percorso: join(fuori, 'x.txt') }, { livelloAccesso: 'su-richiesta', cartella: progetto, permessiPerAttrezzo: { scrivi: 'sempre' } });
  assert.deepEqual([esterno.esito.consentito, esterno.domande.length, esterno.esito.via], [false, 1, 'fuori-dal-progetto']);
  const interno = await cancello({ tipo: 'file_edit', percorso: join(progetto, 'src', 'a.js') }, { livelloAccesso: 'su-richiesta', cartella: progetto, permessiPerAttrezzo: { file_edit: 'sempre' } });
  assert.deepEqual([interno.esito.consentito, interno.domande.length], [true, 0]);
});

test('SIC026-07 col pieno dell\'ospite (la CLI manda «On request») e negli altri livelli niente cambia', async (t) => {
  const { progetto } = radice(t);
  const ospite = await cancello(shell('echo x > ../fuori/x.txt'), { livelloAccesso: 'su-richiesta', cartella: progetto, permessiPerAttrezzo: { shell: 'sempre' }, accessoPienoDellOspite: () => true });
  assert.deepEqual([ospite.esito.consentito, ospite.domande.length], [true, 0], 'il pieno della CLI: come prima');
  const progettoFuori = await cancello(shell('echo x > ../fuori/x.txt'), { livelloAccesso: 'scrittura-progetto', cartella: progetto, permessiPerAttrezzo: { shell: 'sempre' } });
  assert.deepEqual([progettoFuori.esito.consentito, progettoFuori.domande.length], [false, 1], '«Scrive nel progetto»: fuori chiede, come prima');
  const pieno = await cancello(shell('echo x > ../fuori/x.txt'), { livelloAccesso: 'accesso-pieno', cartella: progetto, permessiPerAttrezzo: { shell: 'sempre' } });
  assert.deepEqual([pieno.esito.consentito, pieno.domande.length], [true, 0], '«Accesso pieno»: come prima');
  const senza = await cancello(shell('echo x > ../fuori/x.txt'), { livelloAccesso: 'su-richiesta', cartella: progetto });
  assert.deepEqual([senza.esito.via === 'nessun-vincolo', senza.domande.length], [false, 1], '«Chiede prima» senza mappa: chiede, come prima');
});

/*
 * Regola 17 e decisione 375: la sicurezza non diventa rumore. 20 comandi tipici (17 dentro il progetto, 3 che scrivono davvero fuori),
 *   in ogni livello, senza mappa e con la shell «sempre». Le carte nuove sono SOLO i 3 che scrivono fuori in «Chiede prima» con «sempre»;
 *   in «Sola lettura» con «sempre» le scritture tornano un no senza carta (zero carte). Nessuna carta doppia. Prima/dopo nel rapporto.
 */
const VENTI = ['git status', 'ls -la', 'git diff', 'cat package.json', 'npm test', 'npm run build', 'npm install', 'git add -A',
  'git commit -m "fix: x"', 'mkdir -p src/x', 'node script.mjs > out.txt', 'rm -rf dist', 'cp a.txt b.txt', 'mv old.txt new.txt',
  "sed -i 's/a/b/' src/app.js", 'echo hi > notes.txt', 'git checkout -b feature/x', 'echo x > ../fuori/x.txt', 'cp report.pdf ~/Documents/',
  'npm i -g typescript'];
test('SIC026-08 carte su 20 comandi tipici, per livello: col «sempre» ogni scrittura chiede (rete sicura), nessuna doppia', async (t) => {
  const { progetto } = radice(t);
  const conta = async (livelloAccesso, permessiPerAttrezzo) => {
    let carte = 0, doppie = 0, passati = 0;
    for (const comando of VENTI) {
      const { esito, domande } = await cancello(shell(comando), { livelloAccesso, cartella: progetto, permessiPerAttrezzo, risposta: true });
      carte += domande.length; if (domande.length > 1) doppie += 1; if (esito.consentito) passati += 1;
    }
    return { carte, doppie, passati };
  };
  const misure = {};
  for (const livello of ['lettura', 'su-richiesta', 'scrittura-progetto', 'accesso-pieno']) {
    misure[livello] = { senza: await conta(livello, undefined), sempre: await conta(livello, { shell: 'sempre' }) };
  }
  t.diagnostic(`CARTE-20 ${JSON.stringify(misure)}`);
  assert.deepEqual(misure.lettura.sempre, { carte: 0, doppie: 0, passati: 4 }, 'Sola lettura + sempre: passano le 4 letture, le scritture sono un no');
  /* rete sicura (giudice v3174): col «sempre» le 16 scritture chiedono, le 4 letture no */
  assert.deepEqual(misure['su-richiesta'].sempre, { carte: 16, doppie: 0, passati: 20 }, 'Chiede prima + sempre: 16 carte, le scritture');
  assert.deepEqual(misure['su-richiesta'].senza.doppie, 0);
  assert.deepEqual([misure['scrittura-progetto'].senza.carte, misure['scrittura-progetto'].sempre], [3, { carte: 16, doppie: 0, passati: 20 }], 'Scrive nel progetto: 3 fuori senza mappa, 16 col «sempre»');
  assert.deepEqual(misure['accesso-pieno'].sempre, { carte: 0, doppie: 0, passati: 20 });
});

/*
 * ⛔⛔ Giro 2 (giudice v3126 punto 1): «Sola lettura» si leggeva solo con gli apici di POSIX. cmd.exe, la shell vera dei comandi su Windows
 *   (`shellDeiComandi`: `shell: true` = ComSpec), non tratta `'` come apice: `echo ' & git clean -fx & echo '` per POSIX è un solo `echo`,
 *   per cmd sono tre comandi. Ora il testo si legge ANCHE con le regole della shell vera (cmd, PowerShell e bash su Windows; bash altrove):
 *   se una lettura qualsiasi vede un comando che non è di sola lettura, non è sola lettura. Sonde del revisore «filo» (sonda-3, sonda-5).
 */
const FORME_CMD = ["echo ' & git clean -fx & echo '", "echo ' & certutil -encode a.txt bx.txt & echo '", "echo ' & git checkout -- . & echo '",
  "echo ' & makecab a.txt bx.cab & echo '", "echo ' & reg add HKCU\\Software\\X /v a /d b /f & echo '",
  "echo ' & schtasks /create /tn x /tr calc /sc once /st 00:00 & echo '", "echo ' & notepad & echo '"];
const FORME_BASH = ["echo $'\\' ; echo '; git clean -fx", "echo $'a\\' b' ; git clean -fx"];
/* PowerShell prende per apici anche ‘ ’ ‚ ‛ e “ ” „: `'‘` chiude subito la stringa e `git clean` corre; per POSIX e cmd è un solo `echo` */
const FORME_POWERSHELL = ["echo '\u2018 ; git clean -fx ; \u2019'", 'echo "\u201C ; git clean -fx ; \u201D"'];
test('SIC026-09 la sola lettura si legge con la shell vera: le forme di cmd non sono letture su Windows (sonda-3)', async (t) => {
  for (const comando of FORME_CMD) assert.equal(soloLetture(comando, { piattaforma: 'win32' }), false, comando);
  /* su Linux e macOS la shell è sh: lì `'` è un apice e `echo ' & … & echo '` è davvero un solo echo */
  assert.equal(soloLetture("echo ' & git clean -fx & echo '", { piattaforma: 'linux' }), true);
  if (process.platform !== 'win32') return;
  const { progetto } = radice(t);
  for (const comando of FORME_CMD) {
    const { esito, domande } = await cancello(shell(comando), { livelloAccesso: 'lettura', cartella: progetto, permessiPerAttrezzo: { shell: 'sempre' } });
    assert.deepEqual([esito.consentito, esito.via, domande.length], [false, 'livello-lettura', 0], comando);
  }
});

test('SIC026-10 la forma di bash (`$\'…\'`) non è una lettura su nessuna piattaforma (sonda-5)', async (t) => {
  for (const piattaforma of ['win32', 'linux', 'darwin']) for (const comando of FORME_BASH) assert.equal(soloLetture(comando, { piattaforma }), false, `${piattaforma} ${comando}`);
  const { progetto } = radice(t);
  for (const comando of FORME_BASH) {
    const { esito, domande } = await cancello(shell(comando), { livelloAccesso: 'lettura', cartella: progetto, permessiPerAttrezzo: { shell: 'sempre' } });
    assert.deepEqual([esito.consentito, esito.via, domande.length], [false, 'livello-lettura', 0], comando);
  }
});

test('SIC026-11 la forma di PowerShell (apici tipografici) non è una lettura su Windows; le letture comuni restano letture', async (t) => {
  for (const comando of FORME_POWERSHELL) assert.equal(soloLetture(comando, { piattaforma: 'win32' }), false, comando);
  for (const piattaforma of ['win32', 'linux']) {
    for (const comando of ['git status', 'git log --oneline -5', "git log --format='%h %s' -3", 'git diff --stat', 'ls -la', 'dir', 'type a.txt', 'cat package.json | head -20',
      'grep -rn "TODO" src', "grep -n 'a b' src/app.js", 'rg -n foo src', 'echo "it\'s"', 'Get-Content a.txt', 'git show HEAD:package.json', 'wc -l src/app.js']) {
      assert.equal(soloLetture(comando, { piattaforma }), true, `${piattaforma}: ${comando}`);
    }
  }
  if (process.platform !== 'win32') return;
  const { progetto } = radice(t);
  for (const comando of FORME_POWERSHELL) {
    const { esito, domande } = await cancello(shell(comando), { livelloAccesso: 'lettura', cartella: progetto, permessiPerAttrezzo: { shell: 'sempre' } });
    assert.deepEqual([esito.consentito, esito.via, domande.length], [false, 'livello-lettura', 0], comando);
  }
});

test('SIC026-12 un programma ignoto dietro un separatore della shell vera non è una lettura', () => {
  for (const comando of ["echo ' & notepad & echo '", "echo ' & calc.exe & echo '", "type a.txt ' & node s.js & '"]) {
    assert.equal(soloLetture(comando, { piattaforma: 'win32' }), false, comando);
  }
  assert.equal(soloLetture('ls ; python s.py', { piattaforma: 'linux' }), false);
});

/*
 * ⛔⛔ Giro 2 (giudice v3126 punto 2, R1 e R2 del revisore «regressione»): la carta non offre MAI «Per questa sessione» quando il «sempre»
 *   che quel pulsante scrive non basterebbe per QUESTA azione (`sempreNonBasta`, lo stesso segno che PC e telefono leggono già):
 *   R1, «Sola lettura»: il «sempre» su una scrittura è sospeso, la volta dopo sarebbe un no senza carta;
 *   R2, «Chiede prima»: con il «sempre» una scrittura fuori dal progetto chiede di nuovo con la carta «fuori», la stessa scrittura due carte.
 */
test('SIC026-13 R1: in «Sola lettura» la carta di una scrittura non offre «Per questa sessione»; quella di una lettura sì', async (t) => {
  const { progetto } = radice(t);
  for (const [azione, permessi] of [[shell('echo x > note.txt'), { shell: 'chiedi' }], [shell('npm install'), { shell: 'chiedi' }],
    [{ tipo: 'scrivi', percorso: join(progetto, 'a.txt') }, { scrivi: 'chiedi' }], [{ tipo: 'file_edit', percorso: join(progetto, 'src', 'a.js') }, { file_edit: 'chiedi' }]]) {
    const { esito, domande } = await cancello(azione, { livelloAccesso: 'lettura', cartella: progetto, permessiPerAttrezzo: permessi, risposta: true });
    assert.deepEqual([esito.consentito, domande.length, domande[0]?.sempreNonBasta], [true, 1, true], azione.comando ?? azione.tipo);
  }
  const lettura = await cancello(shell('git status'), { livelloAccesso: 'lettura', cartella: progetto, permessiPerAttrezzo: { shell: 'chiedi' }, risposta: true });
  assert.equal(lettura.domande[0]?.sempreNonBasta, undefined, 'una lettura: il «sempre» vale, il pulsante resta');
  const altrove = await cancello(shell('echo x > note.txt'), { livelloAccesso: 'scrittura-progetto', cartella: progetto, permessiPerAttrezzo: { shell: 'chiedi' }, risposta: true });
  assert.equal(altrove.domande[0]?.sempreNonBasta, true, 'rete sicura: in «Scrive nel progetto» il «sempre» non toglierebbe la carta di una scrittura');
});

test('SIC026-14 R2: in «Chiede prima» la carta di una scrittura FUORI dal progetto non offre «Per questa sessione»; dentro nemmeno (rete sicura)', async (t) => {
  const { progetto, fuori } = radice(t);
  for (const permessi of [undefined, { shell: 'chiedi' }]) {
    for (const comando of ['echo x > ../fuori/x.txt', 'cp report.pdf ~/Documents/']) {
      const { domande } = await cancello(shell(comando), { livelloAccesso: 'su-richiesta', cartella: progetto, permessiPerAttrezzo: permessi, risposta: true });
      assert.deepEqual([domande.length, domande[0]?.sempreNonBasta, domande[0]?.fuoriDalProgetto], [1, true, undefined], `${JSON.stringify(permessi)} ${comando}`);
    }
    const dentro = await cancello(shell('echo hi > notes.txt'), { livelloAccesso: 'su-richiesta', cartella: progetto, permessiPerAttrezzo: permessi, risposta: true });
    assert.equal(dentro.domande[0]?.sempreNonBasta, true, 'rete sicura: dentro il progetto il «sempre» non toglierebbe la carta di una scrittura');
  }
  const file = await cancello({ tipo: 'scrivi', percorso: join(fuori, 'x.txt') }, { livelloAccesso: 'su-richiesta', cartella: progetto, risposta: true });
  assert.equal(file.domande[0]?.sempreNonBasta, true, 'scrivi fuori');
  /* il pieno dell'ospite (la CLI) non ha il confine: niente cambia */
  const ospite = await cancello(shell('echo x > ../fuori/x.txt'), { livelloAccesso: 'su-richiesta', cartella: progetto, accessoPienoDellOspite: () => true, risposta: true });
  assert.equal(ospite.domande[0]?.sempreNonBasta, undefined);
});

/* la persona che sceglie sempre il sì più largo che la carta del PC offre (app.js, carta dei permessi) */
function sceltaPiuLarga(d) {
  if (d.fuoriDalProgetto) return d.fuoriDalProgetto.verificato === true && d.fuoriDalProgetto.chiave ? 'cartella' : 'volta';
  if (d.segreto || d.contenutoSospetto || d.percorsoDiRete || d.cancellazioneCritica || d.sempreNonBasta) return 'volta';
  return 'sessione';
}
test('SIC026-15 nessun sì «per la sessione» è seguito da una carta o da un no per la STESSA azione (20 comandi, due passate, due ordini)', async (t) => {
  const { progetto } = radice(t);
  const misure = {};
  for (const livello of ['lettura', 'su-richiesta', 'scrittura-progetto', 'accesso-pieno']) {
    for (const [nome, mappa] of [['senza', {}], ['chiedi', { shell: 'chiedi' }], ['sempre', { shell: 'sempre' }]]) {
      for (const elenco of [VENTI, [...VENTI].reverse()]) {
        const permessi = { ...mappa };
        const consensi = { cartelleFuori: [] };
        const promessi = new Set();
        let carte = 0, tradite = 0;
        for (const _passata of [1, 2]) {
          for (const comando of elenco) {
            let scelta = null, ultima = null, qui = 0;
            const esito = await verificaPermessoScrittura(shell(comando), { livelloAccesso: livello, cartella: progetto, permessiPerAttrezzo: { ...permessi }, consensiSessione: consensi,
              chiediApprovazioneFn: async (d) => { qui += 1; ultima = d; scelta = sceltaPiuLarga(d); return true; } });
            carte += qui;
            if (promessi.has(comando) && (qui > 0 || !esito.consentito)) tradite += 1;
            if (scelta === 'sessione') { permessi.shell = 'sempre'; promessi.add(comando); }
            if (scelta === 'cartella') { consensi.cartelleFuori.push(ultima.fuoriDalProgetto.chiave); promessi.add(comando); }
          }
        }
        misure[`${livello}/${nome}/${elenco === VENTI ? 'dritto' : 'rovescio'}`] = { carte, tradite };
      }
    }
  }
  t.diagnostic(`CARTE-20-PIU-LARGA ${JSON.stringify(misure)}`);
  for (const [chiave, m] of Object.entries(misure)) assert.equal(m.tradite, 0, chiave);
});

/*
 * Giro 2, nota del revisore «mutanti» (talosHarness.mjs, chiamate EMULATE dei modelli senza attrezzi propri): in «Sola lettura» con la shell
 *   «sempre» la scrittura emulata prendeva la carta emulata e poi il no del livello (una carta inutile). E in «Chiede prima» con «sempre» una
 *   scrittura emulata fuori dal progetto prendeva due carte (l'emulata e la «fuori»): `cartaForzataPrevista` conosceva il confine solo in
 *   «Scrive nel progetto». Ora: nessuna carta e il no in «Sola lettura»; una carta sola, la «fuori», in «Chiede prima».
 */
const enc = new TextEncoder();
const flusso = (messaggio) => new Response(new ReadableStream({
  start(c) {
    const manda = (delta, fine) => c.enqueue(enc.encode(`data: ${JSON.stringify({ choices: [{ delta, ...(fine ? { finish_reason: fine } : {}) }] })}\n\n`));
    if (messaggio.tool_calls) for (const [index, tc] of messaggio.tool_calls.entries()) manda({ tool_calls: [{ index, id: tc.id, type: 'function', function: { name: tc.function.name, arguments: tc.function.arguments } }] });
    else manda({ content: messaggio.content });
    manda({}, messaggio.tool_calls ? 'tool_calls' : 'stop');
    c.enqueue(enc.encode('data: [DONE]\n\n'));
    c.close();
  },
}));
async function giroEmulato(progetto, { comando, livelloAccesso, permessiPerAttrezzo }) {
  const risposte = [{ role: 'assistant', content: null, tool_calls: [{ id: 'emulata-sic026', type: 'function', function: { name: 'shell', arguments: JSON.stringify({ comando }) } }] }, { role: 'assistant', content: 'ok' }];
  const corpi = [], chieste = [];
  await talosLavora({
    cartella: progetto, task: { consegna: 'lavora' }, modello: 'ollama:llama3', chiave: 'finta', livelloAccesso, permessiPerAttrezzo, personaPresenteFn: () => true,
    chiediApprovazioneFn: async (a) => { chieste.push(a); return false; }, onDelta: () => {}, onGiro: () => {},
    fetchDiRete: async (_u, o) => { const r = risposte[Math.min(corpi.length, risposte.length - 1)]; corpi.push(JSON.parse(o.body)); return flusso(r); },
  });
  return { chieste, esiti: corpi.at(-1).messages.filter((m) => m.role === 'tool').map((m) => String(m.content)) };
}
test('SIC026-16 chiamate emulate: «Sola lettura» con la shell «sempre» rifiuta senza carta; «Chiede prima» con «sempre» fuori = una carta sola', async (t) => {
  const { progetto } = radice(t);
  const lettura = await giroEmulato(progetto, { comando: 'echo x > b.txt', livelloAccesso: 'lettura', permessiPerAttrezzo: { shell: 'sempre' } });
  assert.deepEqual(lettura.chieste.map((a) => a.tipo), [], 'nessuna carta: il livello dice no comunque');
  assert.match(lettura.esiti[0], /read-only/u);
  const fuori = await giroEmulato(progetto, { comando: 'echo x > ../fuori/x.txt', livelloAccesso: 'su-richiesta', permessiPerAttrezzo: { shell: 'sempre' } });
  assert.equal(fuori.chieste.length, 1, JSON.stringify(fuori.chieste.map((a) => a.tipo)));
  /* Riga 196 (365ae73e8, giro 17-ter): il pavimento chiede per ogni scrittura fuori da un insieme chiuso di bersagli interni; da 94eec37c9
     quella domanda è la carta critica generica, e la regola «una carta sola» (0.2.4 B3) tiene solo la critica. Resta UNA carta, forzata. */
  assert.equal(fuori.chieste[0].cancellazioneCritica?.perche, 'troppo-complesso', 'la carta è quella del pavimento: la scrittura fuori chiede');
  assert.equal(fuori.chieste[0].fuoriDalProgetto, undefined, 'una carta sola: niente seconda ragione «fuori» sulla stessa carta');
  assert.match(fuori.esiti[0], /not run/u, 'col no il comando non gira');
  assert.equal(await cartaForzataPrevista('shell', { comando: 'echo x > ../fuori/x.txt' }, { livelloAccesso: 'su-richiesta', cartella: progetto }), null, 'senza «sempre» chiede la carta emulata');
});

/*
 * ⛔⛔ Giro 3 (giudice v3134 punti 1-2): «Sola lettura» passa da un elenco di cose VIETATE a un elenco di cose AMMESSE. Le quattro vie vive
 *   del giro 2 (revisore «filo», tabella C:/T/rev-sic-giro2-lavoro/filo-1/tabella.tsv): Git accetta i nomi d'opzione abbreviati in
 *   `git grep` e `--open-files` lancia un programma su ogni file trovato; il sort.exe di Windows scrive con `/O`; PowerShell esegue la
 *   sotto-espressione `@( )` dentro un argomento. Più le forme che il giudice nomina: here-string, `&`, punto-sorgente, redirezioni.
 */
const VIE_DEL_GIRO_2 = ['git grep --untracked --open-files=rm -e X', 'git grep --open-files="cp -t C:/T/fuori" -e X', 'git grep --open=rm -e X',
  'sort /O C:/T/fuori/x.txt a.txt', 'sort /O s.txt a.txt', 'gc a.txt,@(ni p.txt)'];
const FORME_DEL_GIUDICE = ["gc @'\nx\n'@", 'gc a.txt,@"\nx\n"@', 'gc @p', 'gc a.txt & ni p.txt', '. ./x.ps1', 'dir /s > list.txt', 'type a.txt 1>b.txt',
  'cat <(ls)', 'git log --outp=x.txt', 'git diff --ext-d', 'git grep -O rm X', 'findstr /zz x a.txt', 'cat a.txt,!(ni p.txt)', 'ls -la &'];
test('SIC026-17 le quattro vie del giro 2 e le forme del giudice non sono letture; attraverso il cancello sono un no senza carta', async (t) => {
  for (const comando of [...VIE_DEL_GIRO_2, ...FORME_DEL_GIUDICE]) assert.equal(soloLetture(comando, { piattaforma: 'win32' }), false, `win32: ${comando}`);
  for (const comando of [...VIE_DEL_GIRO_2.slice(0, 3), 'git log --outp=x.txt', 'git grep -O rm X', 'ls -la &', 'dir /s > list.txt']) {
    assert.equal(soloLetture(comando, { piattaforma: 'linux' }), false, `linux: ${comando}`);
  }
  const { progetto } = radice(t);
  for (const comando of process.platform === 'win32' ? [...VIE_DEL_GIRO_2, ...FORME_DEL_GIUDICE] : VIE_DEL_GIRO_2.slice(0, 3)) {
    const { esito, domande } = await cancello(shell(comando), { livelloAccesso: 'lettura', cartella: progetto, permessiPerAttrezzo: { shell: 'sempre' } });
    assert.deepEqual([esito.consentito, esito.via, domande.length], [false, 'livello-lettura', 0], comando);
  }
});

/*
 * Giro 3 (giudice v3134 punto 2), PROVA DI PROPRIETÀ: per ogni programma dell'elenco delle letture un'opzione inventata non passa MAI.
 *   Generata con seme fisso: nomi lunghi inventati, abbreviazioni di ogni opzione lunga ammessa (anche quando sono l'inizio di
 *   un'opzione sicura: niente confronto per prefisso), lettere brevi fuori elenco, switch «/x» di Windows fuori elenco, parametri di
 *   PowerShell abbreviati. Il controllo positivo: il programma con un operando, e ogni opzione ammessa, restano letture.
 */
const NOMI_DI_OGGI = ['cat', 'head', 'tail', 'wc', 'grep', 'egrep', 'fgrep', 'findstr', 'nl', 'cut', 'tr', 'cmp', 'comm', 'diff', 'stat', 'ls', 'dir',
  'pwd', 'echo', 'printf', 'type', 'md5sum', 'sha1sum', 'sha256sum', 'sha512sum', 'basename', 'dirname', 'realpath', 'du', 'true', 'cd',
  'get-content', 'gc', 'select-string', 'sls', 'get-childitem', 'gci', 'measure-object', 'set-location', 'sl', 'sort', 'uniq', 'find', 'sed', 'rg',
  ...['status', 'log', 'diff', 'show', 'blame', 'ls-files', 'rev-parse', 'grep', 'describe', 'shortlog'].map((s) => `git ${s}`)];
function casuale(seme) { let a = seme >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let x = Math.imul(a ^ (a >>> 15), 1 | a); x ^= x + Math.imul(x ^ (x >>> 7), 61 | x); return ((x ^ (x >>> 14)) >>> 0) / 4294967296; }; }
const VUOTA = Object.freeze({ brevi: '', valore: '', lunghe: new Map(), barre: [], ps: [] });
async function regoleDelleLetture() {
  const modulo = await import('../src/kernel/scritture-della-shell.mjs');
  const r = modulo.__regoleDiSolaLettura;
  return (nome) => !r ? VUOTA : nome.startsWith('git ') ? r.git[nome.slice(4)] : r.programmi[nome];
}
const SENZA_OPERANDO = { sed: '1p a.txt' };
test('SIC026-18 PROPRIETÀ: un\'opzione inventata, abbreviata o «/x» non passa mai come lettura (seme fisso, centinaia di casi)', async (t) => {
  const regola = await regoleDelleLetture();
  const caso = casuale(20261203);
  const lettere = (n, da = 'abcdefghijklmnopqrstuvwxyz') => Array.from({ length: n }, () => da[Math.floor(caso() * da.length)]).join('');
  const ALFABETO = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
  let provati = 0;
  const vietata = (nome, opzione, piattaforme = ['win32', 'linux']) => {
    for (const piattaforma of piattaforme) {
      provati += 1;
      assert.equal(soloLetture(`${nome} ${opzione} ${SENZA_OPERANDO[nome] ?? 'a.txt'}`, { piattaforma }), false, `${piattaforma}: ${nome} ${opzione}`);
    }
  };
  for (const nome of NOMI_DI_OGGI) {
    const s = regola(nome);
    assert.ok(s, `premessa: ${nome} è nell'elenco delle letture`);
    for (let k = 0; k < 4; k += 1) vietata(nome, `--zq${lettere(2 + Math.floor(caso() * 6))}`);
    for (let k = 0; k < 4; k += 1) vietata(nome, `/zq${lettere(1 + Math.floor(caso() * 4))}`, ['win32']);
    const brevi = [...ALFABETO].filter((c) => !s.brevi.includes(c) && !s.valore.includes(c) && !s.ps.includes(c.toLowerCase()));
    for (let k = 0; k < 4 && brevi.length; k += 1) vietata(nome, `-${lettere(1, brevi.join(''))}`);
    for (const c of ALFABETO) if (!s.barre.some((b) => b === `/${c.toLowerCase()}` || b === `/${c.toLowerCase()}:`)) { vietata(nome, `/${c}`, ['win32']); break; }
    /* abbreviazioni: ogni inizio (dal terzo carattere) di un'opzione lunga ammessa, che non sia lui stesso un'opzione ammessa */
    for (const lunga of [...s.lunghe.keys(), '--open-files-in-pager', '--output', '--ext-diff', '--textconv', '--exec', '--pre', '--search-zip']) {
      for (let fine = 4; fine < lunga.length; fine += 1) { const corta = lunga.slice(0, fine); if (!s.lunghe.has(corta)) vietata(nome, corta); }
    }
    /* anche l'opposto dell'abbreviazione: un'opzione ammessa con lettere in più (`/rec` non è `/r`, `--statzq` non è `--stat`) */
    for (const b of s.barre) vietata(nome, b.endsWith(':') ? `${b.slice(0, -1)}zq:1` : `${b}zq`, ['win32']);
    for (const lunga of s.lunghe.keys()) vietata(nome, `${lunga}zq`);
    for (const p of s.ps) vietata(nome, `-${p}zq`);
    for (const p of s.ps) for (let fine = 1; fine < p.length; fine += 1) { const corto = p.slice(0, fine); if (!s.ps.includes(corto) && ![...corto].every((c) => s.brevi.includes(c) || s.valore.includes(c))) vietata(nome, `-${corto}`); }
  }
  assert.ok(provati >= 300, `casi provati: ${provati}`);
  /* controllo positivo: ogni opzione AMMESSA, e il programma con un operando, restano letture */
  let ammessi = 0;
  for (const nome of NOMI_DI_OGGI) {
    const s = regola(nome);
    const passa = (opzione, piattaforme = ['win32', 'linux']) => { for (const piattaforma of piattaforme) { ammessi += 1; assert.equal(soloLetture(`${nome} ${opzione} ${SENZA_OPERANDO[nome] ?? 'a.txt'}`.replace(/ {2,}/gu, ' '), { piattaforma }), true, `${piattaforma}: ${nome} ${opzione}`); } };
    passa('');
    for (const [lunga, conValore] of s.lunghe) passa(conValore ? `${lunga}=1` : lunga);
    for (const c of s.brevi) passa(`-${c}`);
    for (const c of s.valore) passa(`-${c} 1`);
    for (const b of s.barre) passa(b.endsWith(':') ? `${b}1` : b, ['win32']);
    for (const p of s.ps) passa(`-${p}`);
  }
  assert.ok(ammessi >= 300, `ammessi provati: ${ammessi}`);
  t.diagnostic(`opzioni inventate provate: ${provati}, tutte rifiutate; opzioni ammesse provate: ${ammessi}, tutte letture`);
});

/* Giro 3: le letture comuni di oggi restano letture su Windows e altrove (il giudice: «devono restare letture») */
test('SIC026-19 le letture comuni restano letture con l\'elenco ammesso', () => {
  for (const piattaforma of ['win32', 'linux']) {
    for (const comando of ['git status', 'git status --short', 'git status -sb', 'git log --oneline -5', 'git log -n 3 --stat', 'git diff', 'git diff --cached --stat',
      'git show --stat HEAD', 'git show HEAD~1:src/app.js', 'git blame -L 1,20 src/app.js', 'git ls-files', 'git rev-parse --show-toplevel', 'git rev-parse --abbrev-ref HEAD',
      'git grep -n TODO', 'cat a.txt', 'cat -n a.txt', 'head -n 20 a.txt', 'tail -50 a.txt', 'ls', 'ls -la src', 'wc -l a.txt b.txt',
      'grep -rn --include=*.js TODO src', 'rg -n --hidden foo', 'type a.txt', 'dir', 'Get-Content a.txt', 'Get-Content -Path a.txt -TotalCount 20', 'gc a.txt -Tail 5',
      'Select-String -Pattern foo -Path a.txt', 'Get-ChildItem -Recurse -Filter x.js', 'sort a.txt', 'git status 2>/dev/null', 'grep -n1 TODO a.txt', 'grep -1 TODO a.txt', 'grep -A3 TODO a.txt', 'grep -C2 TODO a.txt', 'git status 2>&1', 'cat a.txt | sort | uniq -c', 'find . -type f -name x.js']) {
      assert.equal(soloLetture(comando, { piattaforma }), true, `${piattaforma}: ${comando}`);
    }
  }
  for (const comando of ['dir /s /b', 'dir /a-d', 'findstr /s /i /n /c:"a b" a.txt', 'type a.txt 2>nul', 'sort /r a.txt', 'cd /d C:\\x']) {
    assert.equal(soloLetture(comando, { piattaforma: 'win32' }), true, comando);
  }
});

/*
 * ⛔⛔ Giro 4 (giudice v3143 punto 1, revisore del giro 3 «filo largo», C:/T/rev-sic-giro3-lavoro/filo-1/tabella.tsv): una redirezione
 *   ATTACCATA a una parola che comincia con «-» o «<» (`git log -n1>gl.txt`, `type <a.txt>ty.txt`) o a una parola fra virgolette con uno
 *   spazio (`echo "a b">eb.txt`) non la vedeva né `soloLetture` né `scrittureDelComando`: «Sola lettura» col «sempre» scriveva senza
 *   carta, dentro e fuori, e «Chiede prima» e «Scrive nel progetto» col «sempre» scrivevano fuori senza carta. C'era già in 18251031c.
 *   L'oracolo: la forma attaccata vale come la stessa redirezione staccata (`git log -n1 > gl.txt`), in ogni livello.
 */
const VIE_DEL_GIRO_3 = (fuori) => [
  ['git log -n1>gl.txt', 'gl.txt'], [`git log -n1>${join(fuori, 'x.txt')}`, 'x.txt'], ['echo "a b">eb.txt', 'eb.txt'], ['type <a.txt>ty.txt', 'ty.txt'],
  ['git log --format=x>out.txt', 'out.txt'], ['head -n1>out.txt a.txt', 'out.txt'], ['git log "--format=a b">out.txt', 'out.txt'], ['echo x>"a b.txt"', 'a b.txt'],
  ['gc -Path:a.txt>gp.txt', 'gp.txt'], ['git blame -L1,2>out.txt a.txt', 'out.txt'], ['git log -n1>>out.txt', 'out.txt'], ['git grep -eseme>out.txt', 'out.txt'],
  [`cat a.txt "a b">${join(fuori, 'y.txt')}`, 'y.txt'], ['echo "a b">>"o b.txt"', 'o b.txt'],
];
const staccata = (comando) => comando.replace(/^(.*?)(>>?)(.*)$/u, (_, a, r, b) => `${a} ${r} ${b}`);
test('SIC026-20 le vie del giro 3: una redirezione attaccata a «-», «<» o a una parola con spazio non è una lettura e il bersaglio si vede', async (t) => {
  const { progetto, fuori } = radice(t);
  for (const [comando, nome] of VIE_DEL_GIRO_3(fuori)) {
    for (const piattaforma of ['win32', 'linux']) assert.equal(soloLetture(comando, { piattaforma }), false, `${piattaforma}: ${comando}`);
    const letto = scrittureDelComando(comando, { cartella: progetto });
    assert.ok(letto.bersagli.some((b) => b.percorso.endsWith(nome)), `bersaglio ${nome} di ${comando}: ${JSON.stringify(letto)}`);
  }
  /* attraverso il cancello, in ogni livello col «sempre»: la forma attaccata vale come quella staccata (stesso esito, stesse carte) */
  for (const [comando] of VIE_DEL_GIRO_3(fuori)) {
    const { esito, domande } = await cancello(shell(comando), { livelloAccesso: 'lettura', cartella: progetto, permessiPerAttrezzo: { shell: 'sempre' } });
    assert.deepEqual([esito.consentito, esito.via, domande.length], [false, 'livello-lettura', 0], comando);
    for (const livelloAccesso of ['su-richiesta', 'scrittura-progetto']) {
      const a = await cancello(shell(comando), { livelloAccesso, cartella: progetto, permessiPerAttrezzo: { shell: 'sempre' } });
      const s = await cancello(shell(staccata(comando)), { livelloAccesso, cartella: progetto, permessiPerAttrezzo: { shell: 'sempre' } });
      assert.deepEqual([a.esito.consentito, a.domande.length, a.domande.map((d) => Boolean(d.fuoriDalProgetto))], [s.esito.consentito, s.domande.length, s.domande.map((d) => Boolean(d.fuoriDalProgetto))], `${livelloAccesso}: ${comando} ≡ ${staccata(comando)}`);
    }
  }
  /* fuori dal progetto, col «sempre»: «Chiede prima» e «Scrive nel progetto» chiedono UNA carta (prima passavano senza carta) */
  for (const livelloAccesso of ['su-richiesta', 'scrittura-progetto']) {
    const { esito, domande } = await cancello(shell(`git log -n1>${join(fuori, 'x.txt')}`), { livelloAccesso, cartella: progetto, permessiPerAttrezzo: { shell: 'sempre' } });
    assert.deepEqual([esito.consentito, domande.length, Boolean(domande[0]?.fuoriDalProgetto)], [false, 1, true], livelloAccesso);
  }
  /* il contrario: una «>» FRA virgolette in una parola con spazi è testo e non un bersaglio (nessuna carta in più); un testo così resta
     una lettura. (`echo 'x>y'`, senza spazi, era già una redirezione prima: si resta dalla parte della carta, come prima.) */
  for (const piattaforma of ['win32', 'linux']) {
    for (const comando of ['git commit -m "a -> b"', 'echo "a > b"', 'git log --format="%h -> %s"']) assert.deepEqual(scrittureDelComando(comando, { cartella: progetto, piattaforma }).bersagli, [], `${piattaforma}: ${comando}`);
  }
  for (const piattaforma of ['win32', 'linux']) assert.equal(soloLetture('git log "--grep=a>b"', { piattaforma }), true, piattaforma);
});

/*
 * Giro 4, PROPRIETÀ del revisore estesa (proprieta-mia.mjs aveva 443 casi su 1266 che passavano il cancello): ogni opzione AMMESSA di ogni
 *   programma con una redirezione attaccata (`-n1>out.txt`, `--lines=1>out.txt`, `-Path:1>out.txt`), con `<in>out` attaccato, e ogni
 *   parola fra virgolette con uno spazio seguita da `>`: MAI una lettura e il bersaglio si vede sempre. Tre semi: operatore (`>`, `>>`,
 *   `1>`, `2>`), nome e posto del bersaglio (dentro, fuori, fra virgolette con spazio) cambiano a ogni seme.
 */
test('SIC026-21 PROPRIETÀ: un\'opzione ammessa o una parola con spazio con «>» attaccato non passa mai il cancello (tre semi)', async (t) => {
  const regola = await regoleDelleLetture();
  /* Prove veloci 4l: la casa e l'ambiente si leggono UNA volta (gli stessi valori che il lettore prende da solo, `homedir()` e
     `process.env`, che qui nessuno cambia); prima ogni chiamata rileggeva tutto l'ambiente di Windows: ~0,4 ms per chiamata, 39 s in tutto */
  const fisso = { home: homedir(), ambiente: { ...process.env } };
  let provati = 0;
  const fughe = [];
  for (const seme of [20261203, 7, 424242, 55, 20261206]) { // giro 5: i tre semi del giro 4 più due nuovi
    const caso = casuale(seme);
    const scegli = (elenco) => elenco[Math.floor(caso() * elenco.length)];
    const bersaglio = () => { const n = `o${Math.floor(caso() * 1e6)}`; return scegli([[`${n}.txt`, `${n}.txt`], [`../fuori/${n}.txt`, `${n}.txt`], [`"${n} b.txt"`, `${n} b.txt`]]); };
    for (const nome of NOMI_DI_OGGI) {
      const s = regola(nome);
      const op = SENZA_OPERANDO[nome] ?? 'a.txt';
      const opzioni = [...[...s.valore].map((c) => `-${c}1`), ...[...s.brevi].map((c) => `-${c}`), ...[...s.lunghe].map(([l, v]) => (v ? `${l}=1` : l)), ...s.ps.map((p) => `-${p}:1`)];
      const casi = [];
      for (const o of opzioni) {
        const [scritto, chiamato] = bersaglio();
        casi.push([`${nome} ${o}${scegli(['>', '>>', '1>', '2>'])}${scritto} ${op}`, chiamato]);
        const [scritto2, chiamato2] = bersaglio();
        casi.push([`${nome} ${o}<in.txt>${scritto2} ${op}`, chiamato2]);
        /* ripresa del giro 4: una catena (`>d.txt>fuori`) e un nome che finisce a `<` (`>fuori<\..\a.txt`): si vede quello vero */
        const [scritto3, chiamato3] = bersaglio();
        casi.push([`${nome} ${o}>d.txt>${scritto3} ${op}`, chiamato3]);
        const [scritto4, chiamato4] = bersaglio();
        casi.push([`${nome} ${o}>${scritto4}<${scegli(['/', '\\'])}..${scegli(['/', '\\'])}a.txt ${op}`, chiamato4]);
        /* giro 5: `>|` di bash e una parola sostituzione con `>` fuori da `$( )` (`$(echo x)>fuori$(echo)`): si vede il bersaglio */
        const [scritto5, chiamato5] = bersaglio();
        casi.push([`${nome} ${o}${scegli(['>|', ' >|', '>| '])}${scritto5} ${op}`, chiamato5]);
        const [scritto6, chiamato6] = bersaglio();
        casi.push([`${nome} ${op} $(echo ${o})>${scritto6}$(echo)`, `${chiamato6}$(echo)`]);
      }
      /* giro 5: `uniq` con una duplicazione attaccata a un'opzione e due operandi scrive il secondo: mai una lettura */
      if (nome === 'uniq') for (const o of opzioni) casi.push([`uniq ${o}${scegli(['>&2', '<&0', '>&-', '>&1', '<&-'])} a.txt b.txt`, null]);
      for (const [scritto, chiamato] of [bersaglio(), bersaglio()]) casi.push([`${nome} "a b"${scegli(['>', '>>'])}${scritto}`, chiamato], [`${nome} ${op} "x y">${scritto}`, chiamato]);
      for (const [comando, chiamato] of casi) {
        for (const piattaforma of ['win32', 'linux']) {
          provati += 1;
          const letto = scrittureDelComando(comando, { ...fisso, cartella: piattaforma === 'win32' ? 'C:\\T\\ws' : '/t/ws', piattaforma });
          const vede = chiamato === null || [...letto.bersagli.map((b) => b.percorso), ...letto.illeggibili.map((b) => b.scritto)].some((p) => p.endsWith(chiamato));
          if (soloLetture(comando, { piattaforma }) || !vede) fughe.push(`${piattaforma}: ${comando}${vede ? '' : ' (bersaglio non visto)'}`);
        }
      }
    }
  }
  assert.ok(provati >= 3000, `casi provati: ${provati}`);
  assert.deepEqual(fughe.slice(0, 12), [], `${fughe.length} su ${provati} passano`);
  t.diagnostic(`PROPRIETA-GIRO-5 ${fughe.length} su ${provati} passano (semi 20261203, 7, 424242, 55, 20261206)`);
});

/* Giro 4 (giudice v3143 punto 2, R1 VIVO del giro 3): un valore che comincia col trattino non si prende come valore: si giudica come opzione */
test('SIC026-22 dopo un\'opzione col valore, una parola col trattino si giudica come opzione (R1)', () => {
  for (const piattaforma of ['win32', 'linux']) {
    for (const comando of ['git log -n --output=x.txt', 'head -n --zq a.txt', 'git grep -e --open-files=rm X', 'git blame -L --zq a.txt']) {
      assert.equal(soloLetture(comando, { piattaforma }), false, `${piattaforma}: ${comando}`);
    }
    for (const comando of ['head -n -5 a.txt', 'git log -n 3', 'git grep -e TODO']) assert.equal(soloLetture(comando, { piattaforma }), true, `${piattaforma}: ${comando}`);
  }
});

/* Giro 4 (giudice v3143 punto 3): i mutanti mai corsi del giro 3 (R8-R14) hanno ciascuno una prova che li ferma */
test('SIC026-23 uniq col secondo operando scrive; find -delete scrive; un percorso assoluto di POSIX resta una lettura fuori da Windows', () => {
  for (const piattaforma of ['win32', 'linux']) {
    /* `uniq IN OUT` scrive OUT; `-f1` ha il valore attaccato e non si porta via la parola dopo (R9, R10) */
    for (const comando of ['uniq a.txt b.txt', 'uniq -f1 a.txt b.txt', 'uniq -c -s2 a.txt b.txt', 'find . -delete', 'find . -name x.js -delete']) {
      assert.equal(soloLetture(comando, { piattaforma }), false, `${piattaforma}: ${comando}`);
    }
    for (const comando of ['uniq -f1 a.txt', 'uniq -f 1 a.txt', 'find . -name x.js']) assert.equal(soloLetture(comando, { piattaforma }), true, `${piattaforma}: ${comando}`);
  }
  /* su Linux e macOS «/etc/hosts» è un percorso, non uno switch di Windows (R11) */
  for (const comando of ['cat /etc/hosts', 'ls -la /tmp', 'head -n 5 /var/log/syslog']) assert.equal(soloLetture(comando, { piattaforma: 'linux' }), true, comando);
  assert.equal(soloLetture('cat /etc/hosts', { piattaforma: 'win32' }), false, 'su Windows «/etc» è uno switch fuori elenco');
});

/*
 * Giro 4, ripresa dopo il riavvio. (a) Più redirezioni nella stessa parola (`>a.txt>FUORI\x.txt`) e un nome che finisce a `<`
 *   (`>FUORI\x.txt<\..\..\progetto\a.txt`): la shell apre ogni file e il nome finisce a `<`, il lettore ne vedeva uno solo, col nome
 *   intero, DENTRO il progetto: «Chiede prima» e «Scrive nel progetto» col «sempre» scrivevano fuori senza carta (c'era già in
 *   18251031c, anche senza trattino: `echo hi>a.txt>FUORI\x.txt`). (b) La prima forma del giro 4 toglieva la cifra in coda anche a
 *   `-f1>nul`, e `-f` si prendeva la parola dopo: `uniq -f1>nul a.txt b.txt` (scrive b.txt) diventava una lettura.
 */
test('SIC026-24 ogni file di una catena di redirezioni è un bersaglio, un nome finisce a «<», e `-f1>nul` resta `-f1`', async (t) => {
  const { progetto, fuori } = radice(t);
  const x = join(fuori, 'x.txt');
  const indietro = `${x}<${sep}..${sep}..${sep}progetto${sep}a.txt`;
  const catene = [`git log -n1>a.txt>${x}`, `echo hi>a.txt>${x}`, `echo hi > a.txt>${x}`, `echo hi >a.txt> b.txt>${x}`, `echo hi > a.txt> b.txt> ${x}`, `echo hi > a.txt> ${x}`, `echo a>"b c">${x}`,
    `echo hi >${indietro}`, `echo hi>${indietro}`, `git log -n1>${indietro}`, `type <a.txt>a.txt>${x}`,
    /* giro 5 (revisore del giro 4, mutanti V1, V7, V2 vivi): il fuori PRIMA di `>nul`, e il segno della `>` che riparte a ogni parola */
    `git log -n1>${x}>nul`, `type a.txt>${x}>nul`, `git log -n1>nul --grep="a b">${x}`];
  for (const comando of catene) {
    assert.equal(soloLetture(comando), false, comando);
    assert.ok(scrittureDelComando(comando, { cartella: progetto }).bersagli.some((b) => b.percorso.endsWith(join('fuori', 'x.txt'))), comando);
    const lettura = await cancello(shell(comando), { livelloAccesso: 'lettura', cartella: progetto, permessiPerAttrezzo: { shell: 'sempre' } });
    assert.deepEqual([lettura.esito.consentito, lettura.esito.via, lettura.domande.length], [false, 'livello-lettura', 0], comando);
    for (const livelloAccesso of ['su-richiesta', 'scrittura-progetto']) {
      const { esito, domande } = await cancello(shell(comando), { livelloAccesso, cartella: progetto, permessiPerAttrezzo: { shell: 'sempre' } });
      assert.deepEqual([esito.consentito, domande.length, Boolean(domande[0]?.fuoriDalProgetto)], [false, 1, true], `${livelloAccesso}: ${comando}`);
    }
  }
  /* il contrario: una catena tutta dentro il progetto non prende la carta fuori col «sempre»: una carta sola, del comando che scrive (rete sicura) */
  for (const livelloAccesso of ['su-richiesta', 'scrittura-progetto']) assert.ok(await dentroColSempre('echo hi>a.txt>b.txt', livelloAccesso, progetto), livelloAccesso);
  for (const [piattaforma, nulla] of [['win32', 'nul'], ['linux', '/dev/null']]) {
    for (const comando of [`uniq -f1>${nulla} a.txt b.txt`, `uniq -s2>${nulla} a.txt b.txt`, `uniq -w3>>${nulla} a.txt b.txt`]) assert.equal(soloLetture(comando, { piattaforma }), false, `${piattaforma}: ${comando}`);
    for (const comando of [`uniq -f1>${nulla} a.txt`, `git log -n1>${nulla}`, `head -n5>${nulla} a.txt`]) assert.equal(soloLetture(comando, { piattaforma }), true, `${piattaforma}: ${comando}`);
  }
});

/*
 * ⛔⛔ Giro 5 (giudice v3149, revisore del giro 4 punto 2): tre vie VECCHIE della stessa famiglia, già in 18251031c, provate sul filo.
 *   (a) `uniq -f1>&2 a.txt b.txt`: la cifra di `-f1` se ne andava con `1>&2`, `-f` si prendeva `a.txt` e `uniq` sembrava avere un solo
 *   operando: bash scrive b.txt in «Sola lettura» col «sempre». In bash la cifra è il canale solo se la parola comincia con lei.
 *   (b) `echo $(echo hi)>FUORI$(echo)`: una parola che comincia con `$(` e finisce con `)` non si staccava. (c) `echo hi >|FUORI`: la `|`
 *   dopo una `>` è l'operatore `>|` di bash, non una pipe. (b) e (c) scrivevano fuori senza carta in «Chiede prima» e «Scrive nel
 *   progetto» col «sempre». Più la regressione del giro 3: `grep -n1` e `grep -1` (GNU grep, `-NUM` = contesto) tornano letture.
 */
test('SIC026-25 giro 5: `-f1>&2` tiene la cifra, una sostituzione con `>` si stacca, `>|` è una redirezione, `grep -n1` legge', async (t) => {
  const { progetto, fuori } = radice(t);
  const x = join(fuori, 'x.txt');
  for (const piattaforma of ['win32', 'linux']) {
    for (const comando of ['uniq -f1>&2 a.txt b.txt', 'uniq -f1<&0 a.txt b.txt', 'uniq -s2>&- a.txt b.txt', 'uniq -w12>&1 a.txt b.txt', 'uniq -c -f1>&2 a.txt b.txt']) {
      assert.equal(soloLetture(comando, { piattaforma }), false, `${piattaforma}: ${comando}`);
    }
    for (const comando of ['git status 2>&1', 'uniq -f1 a.txt 2>&1', 'uniq -f1 a.txt 1>&2', 'cat a.txt >&2', 'git log -n1 2>&1 | sort', 'uniq -f1 a.txt <&0']) {
      assert.equal(soloLetture(comando, { piattaforma }), true, `${piattaforma}: ${comando}`);
    }
  }
  const forme = [`echo $(echo hi)>${x}$(echo)`, `echo $(echo hi)>${x}`, `echo hi >|${x}`, `echo hi>|${x}`, `echo hi >| ${x}`, `git log -n1 >|${x}`];
  for (const comando of forme) {
    assert.equal(soloLetture(comando), false, comando);
    const letto = scrittureDelComando(comando, { cartella: progetto });
    /* `x.txt$(echo)` si sa solo mentre gira: è un bersaglio «non so dove», che chiede come uno fuori */
    assert.ok([...letto.bersagli.map((b) => b.percorso), ...letto.illeggibili.map((b) => b.scritto)].some((p) => p.includes(join('fuori', 'x.txt'))), `${comando}: ${JSON.stringify(letto)}`);
    for (const livelloAccesso of ['su-richiesta', 'scrittura-progetto']) {
      const { esito, domande } = await cancello(shell(comando), { livelloAccesso, cartella: progetto, permessiPerAttrezzo: { shell: 'sempre' } });
      assert.deepEqual([esito.consentito, domande.length], [false, 1], `${livelloAccesso}: ${comando}`);
    }
  }
  for (const [comando, quanti, guscio = true] of [['echo a >|sort', 1], ['echo a\\>|sort', 2], ['echo a^>|sort', 2, 'cmd'], ['echo ">"|sort', 2], ["echo '>'|sort", 2], ['echo a > b|sort', 2]]) {
    assert.equal(L.comandiSemplici(comando, guscio).length, quanti, comando);
  }
  /* il contrario: una sostituzione senza `>` resta una parola sola, e dentro il progetto `>|` non prende la carta fuori col «sempre» */
  assert.deepEqual(scrittureDelComando('echo $(echo "a > b")', { cartella: progetto }).bersagli, []);
  for (const livelloAccesso of ['su-richiesta', 'scrittura-progetto']) assert.ok(await dentroColSempre('echo hi >|a.txt', livelloAccesso, progetto), livelloAccesso);
  for (const piattaforma of ['win32', 'linux']) {
    for (const comando of ['grep -n1 TODO a.txt', 'grep -1 TODO a.txt', 'grep -12 TODO a.txt', 'egrep -n3 a a.txt', 'fgrep -2 a a.txt', 'grep -r -n1 TODO src']) {
      assert.equal(soloLetture(comando, { piattaforma }), true, `${piattaforma}: ${comando}`);
    }
    for (const comando of ['grep -n1>out.txt TODO a.txt', `grep -1>${x} TODO a.txt`, 'grep -n1Q TODO a.txt', 'grep -n1 TODO a.txt>out.txt', 'cat -1 a.txt', 'sort -1 a.txt', 'uniq -1 a.txt']) {
      assert.equal(soloLetture(comando, { piattaforma }), false, `${piattaforma}: ${comando}`);
    }
  }
});

/*
 * ⛔⛔ Chiusura del giro 5 (giudice v3151): ogni giro trovava tre vie nuove della stessa famiglia; la cura chiude la CLASSE. Col confine
 *   («Chiede prima» col «sempre», «Scrive nel progetto») si approva da solo solo ciò che il lettore capisce per intero: ogni operando o
 *   bersaglio di QUALUNQUE comando che è un percorso fuori dal progetto, o che non si sa risolvere, chiede. Le vie del revisore del giro 5:
 *   (a) `>& FUORI` con lo spazio, (b) `${PWD%/*}` e `${PWD/a/b}` nel bersaglio, (c) `uniq a.txt FUORI`; più certutil e `sort -o`.
 *   Il contrario: dentro il progetto nessuna carta nuova, e `grep -in1`, `-c1`, `-1n` tornano letture.
 */
test('SIC026-26 chiusura: un operando o un bersaglio fuori, o che non si sa risolvere, chiede; dentro nessuna carta nuova', async (t) => {
  const { progetto, fuori } = radice(t);
  const x = join(fuori, 'x.txt');
  const xb = x.replaceAll('\\', '/');
  const passa = async (comando, livelloAccesso) => {
    const { esito, domande } = await cancello(shell(comando), { livelloAccesso, cartella: progetto, permessiPerAttrezzo: { shell: 'sempre' } });
    return [esito.consentito, domande.length];
  };
  const vie = [`echo hi >& ${xb}`, `git log -n1 >& ${xb}`, 'echo hi >${PWD%/*}/fuori/x.txt', 'echo hi >${PWD/progetto/fuori}/x.txt', 'echo hi >${PWD:0:2}x.txt',
    `uniq a.txt ${xb}`, `uniq a.txt ${x}`, `uniq a.txt "${x}"`, `certutil -decode a.txt ${x}`, `sort -o ${xb} a.txt`, `sort -o${xb} a.txt`, `sort --output=${xb} a.txt`,
    `sort a.txt /O ${x}`, `cd ${join(fuori)} && uniq a.txt b.txt`, `uniq a.txt "$(echo ${xb})"`, 'uniq a.txt $OUT_IGNOTA_SIC026', 'uniq a.txt "$HOME/x.txt"',
    `uniq a.txt '${xb}'`, `uniq a.txt "${'$'}(cat <<'EOF'\n${xb}\nEOF\n)"`, 'pandoc a.md -o../fuori/x.txt', 'uniq a.txt "$HOME/x.txt"; echo \'$HOME/x.txt\''];
  for (const comando of vie) {
    for (const livello of ['su-richiesta', 'scrittura-progetto']) assert.deepEqual(await passa(comando, livello), [false, 1], `${livello}: ${comando}`);
  }
  const dentro = ['uniq a.txt b.txt', 'sort -o out.txt a.txt', 'certutil -decode a.txt b.txt', 'git add .', 'git status', 'cd src && uniq a.txt b.txt',
    'git commit -m "$(cat <<\'EOF\'\nfix: a thing $HOME\n\nmore\nEOF\n)"', "awk '{print $NF}' a.txt", "grep -rn '$HOME' src", 'curl -s https://example.com/a -o out.json',
    'dir /s /b', 'findstr /n /c:"a b" a.txt', 'git log --format=%H -n 3', 'node -e "console.log(1)"', 'npm test -- --grep=x', 'git diff HEAD~1 -- src',
    'echo $?', 'Get-ChildItem -Recurse | Where-Object { $_.Length -gt 1 }', 'bash scripts/x.sh', 'sort -k2 -t, a.txt',
    'uniq a.txt "$(cat <<\'EOF\'\n$HOME/x.txt\nEOF\n)"', `"${process.execPath}" -e "1"`]; // heredoc fra apici: un nome dentro; il programma gira, non si scrive
  /* le letture dell'elenco chiuso (e echo) passano come prima, anche di un percorso fuori o che non si sa: leggere non scrive */
  const letture = [`cat ${xb}`, `grep -n seme ${x}`, 'find . -name x | grep y'];
  for (const comando of [...dentro, 'echo "$(date)"']) { // rete sicura: una sostituzione non è una lettura per «Sola lettura», chiede col «sempre»
    for (const livello of ['su-richiesta', 'scrittura-progetto']) assert.ok(await dentroColSempre(comando, livello, progetto), `${livello}: ${comando}`);
  }
  /* Decisione dell'owner 17/12/2026 16:41 (letture fuori dal progetto, commit bb7c43a71, stessa attesa in B3-06 di
     scrive-nel-progetto-comandi-024): `cd "$(boh)" && ls` legge in una cartella che non si sa risolvere. In «Chiede prima» resta la
     carta della shell; in «Scrive nel progetto» è UNA carta «non so dove» (fuoriDalProgetto non verificato), non quella di dentro. */
  assert.ok(await dentroColSempre('cd "$(boh)" && ls', 'su-richiesta', progetto));
  const cdIgnoto = await cancello(shell('cd "$(boh)" && ls'), { livelloAccesso: 'scrittura-progetto', cartella: progetto, permessiPerAttrezzo: { shell: 'sempre' } });
  assert.deepEqual([cdIgnoto.esito.consentito, cdIgnoto.domande.length, cdIgnoto.domande[0]?.fuoriDalProgetto?.verificato], [false, 1, false]);
  for (const comando of ['uniq a.txt b.txt', 'sort -o out.txt a.txt', 'git add .', 'node -e "console.log(1)"']) assert.deepEqual(await passa(comando, 'su-richiesta'), [false, 1], comando); // rete sicura
  /* Decisione dell'owner 17/12/2026 16:41 (commit bb7c43a71, come LF-01/LF-02 di letture-fuori-progetto): in «Scrive nel progetto» una
     lettura che nomina un percorso fuori chiede UNA carta «leggere fuori»; in «Chiede prima» col «sempre» passa come prima; dentro mai carta */
  for (const comando of letture) assert.deepEqual(await passa(comando, 'su-richiesta'), [true, 0], `su-richiesta: ${comando}`);
  for (const comando of letture.slice(0, 2)) {
    const { esito, domande } = await cancello(shell(comando), { livelloAccesso: 'scrittura-progetto', cartella: progetto, permessiPerAttrezzo: { shell: 'sempre' } });
    assert.deepEqual([esito.consentito, domande.length, String(domande[0]?.fuoriDalProgetto?.fraseChiave).startsWith('server.approval.outsideProject.read')], [false, 1, true], `scrittura-progetto: ${comando}`);
  }
  assert.deepEqual(await passa(letture[2], 'scrittura-progetto'), [true, 0], `scrittura-progetto: ${letture[2]}`);
  /* in un'altra shell: lo stesso testo, la stessa carta (il lettore è uno) */
  assert.deepEqual(await passa(`bash -c "uniq a.txt ${xb}"`, 'scrittura-progetto'), [false, 1]);
  assert.deepEqual(await passa(`powershell -Command "certutil -decode a.txt ${x}"`, 'su-richiesta'), [false, 1]);
  /* «Sola lettura» non cambia: leggere fuori resta una lettura, scrivere fuori resta un no senza carta */
  const sl = await cancello(shell(`cat ${xb}`), { livelloAccesso: 'lettura', cartella: progetto, permessiPerAttrezzo: { shell: 'sempre' } });
  assert.deepEqual([sl.esito.consentito, sl.domande.length], [true, 0]);
  const slNo = await cancello(shell(`echo hi >& ${xb}`), { livelloAccesso: 'lettura', cartella: progetto, permessiPerAttrezzo: { shell: 'sempre' } });
  assert.deepEqual([slNo.esito.consentito, slNo.domande.length], [false, 0]);
  /* il bersaglio di `>& FUORI` si vede, e `${…}` con un operatore non si risolve come la variabile intera */
  assert.ok(scrittureDelComando(`echo hi >& ${xb}`, { cartella: progetto }).bersagli.some((b) => b.percorso.endsWith(join('fuori', 'x.txt'))));
  assert.ok(scrittureDelComando('echo hi >${PWD%/*}/fuori/x.txt', { cartella: progetto }).illeggibili.length > 0);
  for (const c of ['git log -n1 >& 2', 'cat a.txt >& -']) assert.deepEqual(scrittureDelComando(c, { cartella: progetto }).bersagli, [], c); // dup, nessun file
  /* il giro 5, mutante A10 della chiusura: la `|` di `>|` resta nella parola (`>>||` non è una lettura) */
  assert.equal(L.comandiSemplici('echo hi >|b.txt', true)[0].at(-1).testo, '>|b.txt');
  assert.equal(soloLetture('cat a.txt >>||'), false);
  /* più di 32 graffe in un comando che non legge soltanto: gli operandi non si aprono, chiede */
  assert.deepEqual(await passa(`uniq a.txt ${xb} {a,b}{a,b}{a,b}{a,b}{a,b}{a,b}`, 'scrittura-progetto'), [false, 1]);
  assert.ok(await dentroColSempre('mkdir -p src/{a,b}/c && touch src/{a,b}.js', 'scrittura-progetto', progetto));
  for (const piattaforma of ['win32', 'linux']) {
    for (const comando of ['grep -in1 TODO a.txt', 'grep -c1 TODO a.txt', 'grep -1n TODO a.txt', 'grep -n1x TODO a.txt', 'grep -rin2 TODO src']) {
      assert.equal(soloLetture(comando, { piattaforma }), true, `${piattaforma}: ${comando}`);
    }
    for (const comando of ['grep -m1x TODO a.txt b.txt>o.txt', 'grep -in1>o.txt TODO a.txt', 'grep -1Q TODO a.txt', 'sort -1n a.txt']) {
      assert.equal(soloLetture(comando, { piattaforma }), false, `${piattaforma}: ${comando}`);
    }
  }
});

test('SIC026-27 giro 7: col «sempre» passa da solo solo ciò che il lettore riconosce per intero; le sei vie del revisore chiedono', async (t) => {
  const { progetto, fuori } = radice(t);
  const x = join(fuori, 'x.txt');
  const xb = x.replaceAll('\\', '/');
  const passa = async (comando, livelloAccesso) => {
    const { esito, domande } = await cancello(shell(comando), { livelloAccesso, cartella: progetto, permessiPerAttrezzo: { shell: 'sempre' } });
    return [esito.consentito, domande.length];
  };
  /* (1) opzioni corte in grappolo col valore attaccato, (2) l'espansione dentro un cd, (3) un cd calcolato di PowerShell, (4) gli operandi di
     `sh -c`, (5) gli operandi che arrivano dallo stdin, (6) la variabile del disco di PowerShell; più i loro parenti */
  const vie = ['sort -uo../fuori/x.txt a.txt', 'shuf -eo../fuori/x.txt a b', 'cp -at.. a.txt', 'wget -qP.. http://127.0.0.1:9/a', 'curl -sSo../fuori/x.txt http://127.0.0.1:9/a',
    'tar -xzC.. -f a.tgz', 'sort -uo../fuori/x.txt:y a.txt', 'cd "${PWD%/*}" && uniq a.txt fuori/x.txt', 'cd "${PWD/progetto/fuori}" && uniq a.txt x.txt',
    'pushd "${PWD%/*}" && uniq a.txt fuori/x.txt', 'cd .. && make', 'cd (Split-Path $PWD); Set-Content -Path fuori\\x.txt -Value hi', `sh -c 'uniq "$0" "$1"' a.txt ${xb}`,
    'bash -c "uniq a.txt b.txt"', `bash --norc -c 'uniq "$0" "$1"' a.txt ${xb}`, `echo ${xb} | xargs uniq a.txt`, 'find . -name a.txt | xargs grep y', `\${${x}} = 'hi'`,
    "find . -name a.txt -exec sh -c 'cd ..; uniq a.txt b.txt' \\;", 'eval "uniq a.txt b.txt"', 'cmd /c "uniq a.txt b.txt"', "$c = 'Invoke-Expression'; & $c 'uniq a.txt b.txt'", 'cd .. && echo hi >& -x',
    `[IO.File]::WriteAllText('${x}', 'hi')`, "Get-Item ('..\\fuori\\' + 'x.txt')", '& (gcm Set-Content) ..\\fuori\\x.txt hi',
    ". ('Set-'+'Content') ..\\fuori\\x.txt hi", 'if uniq a.txt ../fuori/x.txt; then echo; fi',
    /* via 31 (giudice 04/12 10:34): su Windows `nome:x` è lo stream NTFS nascosto `x`; ogni flusso di una redirezione o di un
       bersaglio chiede, e fra gli operandi quello col nome di un percorso */
    ...(process.platform === 'win32' ? ['echo hi > ..:x', 'echo hi 2>> ..:x', 'echo hi | Out-File ..:x', 'Set-Content -Path ..:x -Value hi', 'echo hi > src\\..\\..:x',
      'echo hi > ./...:x', 'echo hi > a.txt:s', 'echo hi > .\\x:y', 'cp a.txt src/f:z', `echo hi > ${progetto}\\a.txt:s`, 'sort -o ..:x a.txt', 'sort -o..:x a.txt',
      'sort --output=src/..\\..:x a.txt', 'uniq a.txt ./b:s'] : [])];
  for (const comando of vie) {
    for (const livello of ['su-richiesta', 'scrittura-progetto']) assert.deepEqual(await passa(comando, livello), [false, 1], `${livello}: ${comando}`);
  }
  const dentro = ['cd src && npm test', 'sort -uo out.txt a.txt', 'sort -uo src/o.txt a.txt', 'cp -a a.txt src/', 'cp -at src a.txt', 'tar -xzf a.tgz -C src',
    'curl -sSo out.json https://example.com/a', 'mkdir -p src/x', "sed -i 's/a/b/' a.txt", 'Set-Location src; Set-Content -Path a.txt -Value hi', 'bash scripts/x.sh',
    'Get-ChildItem -Recurse | Where-Object { $_.Length -gt 1 }', `& "${process.execPath}" -e "1"`, 'npm test -- --grep=x', 'node --test tests/x.test.mjs', 'python -m pytest -q',
    'git log --pretty=format:"%h %s" -5', 'pwsh -Command "Get-ChildItem src"', 'tar -czf out.tgz src', 'git commit -m "fix: a/b"', 'cd src; Set-Content -Path:a.txt -Value:hi',
    '"C:\\Program Files (x86)\\Tool\\t.exe" a.txt', '$values = 1, 2; $values | Select-Object -First 1', 'for ($i = 0; $i -lt 3; $i++) { $i }',
    '. .venv/Scripts/activate && python -m pytest -q', 'npm start & (node -e "1")',
    /* via 31: la lettera di unità, `${env:…}`, `Env:`, i refspec, `host:porta`, `user@host:/…` e i testi con «:» non sono flussi */
    `echo hi > ${progetto}\\o.txt`, `echo hi > ${progetto.replaceAll('\\', '/')}/o.txt`, `echo hi > ${progetto.slice(0, 2)}o.txt`, 'echo hi > ${env:TEMP}\\x.txt',
    'Copy-Item a.txt $env:TEMP', 'Set-Item -Path Env:FOO -Value 1', 'Set-Content -Path Env:FOO -Value 1',
    'docker run -p 8080:80 app', 'git commit -m "fix: x"', 'git push origin HEAD:main', 'ssh -L 8080:localhost:80 host', 'scp a.txt user@host:/tmp/a',
    'rsync -av src/ host:dest/', 'git remote add o https://example.com/r.git', 'npm run dev -- --host 0.0.0.0:5173'];
  for (const comando of dentro) {
    for (const livello of ['su-richiesta', 'scrittura-progetto']) assert.ok(await dentroColSempre(comando, livello, progetto), `${livello}: ${comando}`);
  }
  /* «Sola lettura» resta com'è: un cd fuori seguito da una lettura legge, la stessa via con una scrittura è un no senza carta */
  for (const [comando, atteso] of [['cd .. && ls', [true, 0]], ['cd "${PWD%/*}" && uniq a.txt fuori/x.txt', [false, 0]]]) {
    const { esito, domande } = await cancello(shell(comando), { livelloAccesso: 'lettura', cartella: progetto, permessiPerAttrezzo: { shell: 'sempre' } });
    assert.deepEqual([esito.consentito, domande.length], atteso, comando);
  }
  /* via 31: fuori da Windows `a.txt:s` è un nome come un altro, nel progetto */
  const linux = scrittureDelComando('echo hi > a.txt:s', { cartella: '/home/u/progetto', piattaforma: 'linux' });
  assert.deepEqual([linux.illeggibili, linux.bersagli.map((b) => b.percorso)], [[], ['/home/u/progetto/a.txt:s']]);
});
