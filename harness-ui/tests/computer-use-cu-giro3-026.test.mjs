/**
 * Computer use 0.2.6, round 3 of the places cure (judge v3150, review REVISIONE-CU-GIRO-2-026 of 03/12/2026):
 *  - G1: the sentence «The programs it may use…» pushed the task card past the 600 characters of the question channel
 *    (`user-question-contract.mjs:17`): the channel refused it, no card, «Task NOT completed (after 0 steps)». Now the sentence goes on top of
 *    the preview when the question cannot hold it: never a refused card, never a program that joins without being shown.
 *  - G2: the programs that may never be a program of the plan are excluded by FAMILY (prefixes and versions, terminals, interpreters and
 *    script engines, system tools that run or install, every browser and webview), not by exact name.
 *  - the cap of 5 programs is the host's: only the first five entries the model declares are read, a sixth never joins.
 *  - the description of `apps` speaks of the person as «they», never «her».
 *  - V23 of the review: a gate of the plan that times out, throws or answers anything but true is «no» (the card), never «yes».
 * Fake helper and fake windows only: no test touches the real screen, mouse or keyboard.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { creaOspiteComputerUse, NOME_COMPUTER_USE } from '../src/computer-use/attrezzo.mjs';
import { programmiDelPiano } from '../src/computer-use/programmi-del-piano.mjs';
import { eseguiCompito } from '../src/computer-use/ciclo.mjs';
import { POLITICHE } from '../src/computer-use/protezioni.mjs';
import { validaDomandeUtente, LIMITI_DOMANDA_UTENTE } from '../src/user-question-contract.mjs';
import { ATTREZZI_ESTESI_OPENAI } from '../src/kernel/talosHarness.mjs';

const FRASE = { it: 'I programmi che può usare sono elencati accanto alle scelte: entrano nel compito solo quelli.',
  en: 'The programs it may use are listed next to the choices: only those join the task.' };
const MSINFO = { name: 'System Information', exe: 'msinfo32.exe' };
const PNG = () => { const b = Buffer.alloc(25); Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0); b.writeUInt32BE(13, 8); b.write('IHDR', 12, 'ascii'); b.writeUInt32BE(1280, 16); b.writeUInt32BE(720, 20); return b.toString('base64'); };
/** An empty screen: the task ends at once, only the task card is asked. */
const aiutante = () => ({
  lanci: [],
  async apri() { return { ok: true }; }, compito() { return () => {}; },
  async chiama(nome, argomenti) {
    if (nome === 'launch_app') this.lanci.push(argomenti);
    if (nome === 'list_windows') return { ok: true, dati: { windows: [] }, immagine: null, errore: null };
    if (nome === 'get_window_state') return { ok: true, dati: {}, immagine: { base64: PNG(), mime: 'image/png' }, errore: null };
    return { ok: true, dati: {}, immagine: null, errore: null };
  },
});
/** One task: the card goes through the real channel check; a card the channel refuses is recorded and refused, as the channel does. */
async function compito({ testo, apps, lingua = 'it' }) {
  const a = aiutante(); const carte = []; let n = 0;
  const o = creaOspiteComputerUse({ aiutante: a, pidDiTalos: 1, pidDelGuscio: null, attesaVerifica: [1, 1], finestraNuova: true, attesaFinestraNuova: [1, 1, 1], percorsoProgramma: () => null });
  const sessione = { testoDellaPersona: testo, lingua, emetti: () => {},
    chiediModello: async () => { n += 1; return { testo: JSON.stringify({ done: { success: true, note: 'ok' } }), usage: null }; },
    chiediDomanda: async (q) => {
      try { validaDomandeUtente(q); } catch (e) { carte.push({ valida: false, domanda: q[0].question, errore: e.message }); throw e; }
      carte.push({ valida: true, domanda: q[0].question, anteprima: q[0].options[0].preview ?? null });
      return { status: 'answered', answers: { [q[0].id]: q[0].options[0].label } };
    } };
  const r = await o(NOME_COMPUTER_USE, { task: 'demo', ...(apps === undefined ? {} : { apps }) }, { fase: 'esegui', toolCallId: 'g3', segnale: new AbortController().signal, livelloAccesso: 'scrittura-progetto', sessione });
  return { r, carte, lanci: a.lanci };
}
// Z11 of the review: 191 characters and 4 sites; the card without programs fits (516), with the sentence it did not
const Z11 = 'apri «Informazioni di sistema», esporta in C:\\T\\rapporto.txt, poi confronta su www.esempio-lungo-uno.com, www.esempio-lungo-due.org, docs.esempio-lungo-tre.net e mail.esempio-quattro.it';

test('G1-01 (Z11, it and en) a card that fits without programs fits with them: the sentence goes on top of the rows, the card is never refused', async () => {
  for (const lingua of ['it', 'en']) {
    const senza = await compito({ testo: Z11, lingua });
    assert.equal(senza.carte[0]?.valida, true, JSON.stringify(senza.carte));
    const con = await compito({ testo: Z11, lingua, apps: [MSINFO] });
    assert.equal(con.carte[0]?.valida, true, `${lingua}: ${JSON.stringify(con.carte)}`);
    assert.ok(con.carte[0].domanda.length <= LIMITI_DOMANDA_UTENTE.domandaMax);
    // Z11 overflows in Italian (516 + the sentence); in English the sentence still fits in the question (582 of the review)
    const sale = `${senza.carte[0].domanda} ${FRASE[lingua]}`.length > LIMITI_DOMANDA_UTENTE.domandaMax;
    assert.equal(sale, lingua === 'it', lingua);
    assert.equal(con.carte[0].domanda, sale ? senza.carte[0].domanda : `${senza.carte[0].domanda} ${FRASE[lingua]}`);
    assert.equal(con.carte[0].anteprima, `${sale ? `${FRASE[lingua]}\n\n` : ''}System Information\\: msinfo32\\.exe`);
    assert.doesNotMatch(String(con.r.testo), /after 0 steps/u);
  }
});

test('G1-02 a short card keeps the sentence in the question, and the preview holds only the rows', async () => {
  const g = await compito({ testo: 'esporta il rapporto di sistema', apps: [MSINFO] });
  assert.ok(g.carte[0].domanda.endsWith(` ${FRASE.it}`), g.carte[0].domanda);
  assert.equal(g.carte[0].anteprima, 'System Information\\: msinfo32\\.exe');
});

test('G1-03 property: for any sentence length, number of sites and programs, a card valid without programs stays valid with them, and shows every program it lets in', async () => {
  const lunghi = (i) => ({ name: `Programma ${'N'.repeat(50)} ${i}`, exe: `C:\\${'cartella\\'.repeat(26)}prog${i}.exe` });
  const corti = (i) => ({ name: `App ${i}`, exe: `app${i}.exe` });
  // rows that fill the preview: four take 1994 of its 2000 characters, so the sentence on top must have kept its place
  const pieni = (i) => ({ name: '.'.repeat(60), exe: `C:\\${'a.'.repeat(120)}\\p${i}.exe` });
  let casi = 0;
  for (const lingua of ['it', 'en']) {
    for (const lunghezza of [20, 120, 200, 320]) {
      for (const siti of [0, 2, 4, 6]) {
        const testo = `${'scrivi «ciao» in C:\\T\\x '.repeat(20).slice(0, lunghezza)} ${Array.from({ length: siti }, (_, i) => `www.sito-numero-${i}-abbastanza-lungo.example`).join(' ')}`;
        const senza = await compito({ testo, lingua });
        for (const quanti of [1, 3, 5, 6]) {
          for (const forma of [corti, lunghi, pieni]) {
            casi += 1;
            const apps = Array.from({ length: quanti }, (_, i) => forma(i));
            const con = await compito({ testo, lingua, apps });
            const caso = `${lingua} ${lunghezza} ${siti} siti ${quanti} ${forma.name}`;
            if (senza.carte[0]?.valida) assert.equal(con.carte[0]?.valida, true, `${caso}: ${con.carte[0]?.errore}`);
            const c = con.carte[0];
            if (!c?.valida) { assert.deepEqual(con.lanci, [], `${caso}: nothing runs without a card`); continue; }
            assert.ok(c.anteprima, caso);
            const righe = c.anteprima.split('\n\n').filter((r) => r !== FRASE[lingua]);
            assert.ok(righe.length >= 1 && righe.length <= 5, `${caso}: ${righe.length}`);
            assert.equal(Number(c.domanda.includes(FRASE[lingua])) + Number(c.anteprima.startsWith(`${FRASE[lingua]}\n\n`)), 1, `${caso}: the sentence once`);
          }
        }
      }
    }
  }
  assert.equal(casi, 384);
});

test('G2-01 never an interpreter, a terminal, a system tool that runs or installs, or a browser: by family, with versions and suffixes', () => {
  const mai = ['pythonw.exe', 'mintty.exe', 'git-bash.exe', 'OpenConsole.exe', 'wezterm-gui.exe', 'alacritty.exe', 'hh.exe',
    'mmc.exe', 'cmstp.exe', 'chromium.exe', 'arc.exe', 'librewolf.exe', 'msedgewebview2.exe',
    'powershell_ise.exe', 'conemu64.exe', 'opera_gx.exe', 'browser.exe', 'CefSharp.BrowserSubprocess.exe', 'firefox.exe',
    'C:\\Program Files\\Git\\usr\\bin\\mintty.exe', 'rundll32.exe', 'wscript.exe', 'iexplore.exe', 'TALOS.exe'];
  for (const exe of mai) assert.deepEqual(programmiDelPiano([{ name: 'X', exe }]), [], exe);
  // round 4 (judge v3152): console programs reach the card, and the PE header of their real file keeps them out (G4-01, round 4 tests)
  for (const exe of ['python3.12.exe', 'msbuild.exe', 'dotnet.exe', 'certutil.exe', 'pwsh-preview.exe', 'node20.exe', 'java.exe', 'cmd.exe']) {
    assert.equal(programmiDelPiano([{ name: 'X', exe }]).length, 1, exe);
  }
  const si = ['msinfo32.exe', 'notepad.exe', 'Code.exe', 'WINWORD.EXE', 'EXCEL.EXE', 'explorer.exe', 'mspaint.exe', 'CalculatorApp.exe', 'Spotify.exe',
    'OUTLOOK.EXE', 'shotcut.exe', 'pythonista-viewer.exe', 'arcgispro.exe', 'atom.exe', 'scribus.exe', 'rege-helper-app.exe'];
  for (const exe of si) assert.equal(programmiDelPiano([{ name: 'X', exe }]).length, 1, exe);
});

test('P5-01 the host reads only the first five programs the model declares: a sixth never joins, even when one of the five is refused', () => {
  const sei = [{ name: 'Console', exe: 'mmc.exe' }, ...Array.from({ length: 5 }, (_, i) => ({ name: `P${i}`, exe: `p${i}.exe` }))];
  assert.deepEqual(programmiDelPiano(sei).map((p) => p.app), ['p0', 'p1', 'p2', 'p3']);
  assert.equal(programmiDelPiano(Array.from({ length: 20 }, (_, i) => ({ name: `P${i}`, exe: `p${i}.exe` }))).length, 5);
});

test('K6-01 the schema of `apps` speaks of the person as they: «their card», «they allow», never her or she', () => {
  const d = ATTREZZI_ESTESI_OPENAI.find((a) => a.function?.name === NOME_COMPUTER_USE).function.parameters.properties.apps.description;
  assert.doesNotMatch(d, /\b(?:her|she|hers|herself)\b/iu, d);
  assert.match(d, /their card/u);
  assert.match(d, /they allow/u);
});

test('V23 a gate of the plan that times out, throws, rejects or answers anything but true is «no»: the places card, never a program let in', async () => {
  const porte = (programmaDelPiano, consensi) => ({
    guarda: async () => ({ frenoArmato: true, elementi: [{ ref: 'b1', ruolo: 'pulsante', nome: 'Avanti' }], app: 'fooapp', titolo: 'Foo' }),
    chiedi: (() => { let k = 0; return async () => (k++ === 0 ? { azioni: [{ tipo: 'premi', ref: 'b1' }] } : { fine: { riuscito: true } }); })(),
    agisci: async () => ({ esito: 'confermata', modo: 'sottofondo' }), bersaglio: (az, s) => s.elementi.find((e) => e.ref === az.ref) ?? null,
    chiediPersona: async () => 'si', emetti: () => {}, adesso: (() => { let t = 0; return () => (t += 10); })(),
    consensoDelCompito: (d) => { consensi.push(d); return 'si'; }, programmaDelPiano,
  });
  for (const [nome, porta, carta] of [['scade', () => new Promise(() => {}), true], ['lancia', () => { throw new Error('x'); }, true],
    ['rifiuta', () => Promise.reject(new Error('x')), true], ['non vero', () => 'yes', true], ['vero', () => true, false]]) {
    const consensi = [];
    await eseguiCompito({ testoDellaPersona: 'scrivi in Foo', piano: { domini: [], app: ['notepad'] }, politica: POLITICHE.pcNormale, porte: porte(porta, consensi), limiti: { msPerPasso: 30, msAnnullamento: 5 } });
    assert.equal(consensi.some((d) => d?.nuovo?.app === 'fooapp'), carta, `${nome}: ${JSON.stringify(consensi)}`);
  }
});
