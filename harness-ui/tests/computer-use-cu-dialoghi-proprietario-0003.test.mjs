/**
 * Il proprietario VERO dei dialoghi del computer use (patch 0003 dell'aiutante nativo, giudice v3077; scene del lavoro 13, giudice v2903).
 *
 * Regola sotto prova (`src/computer-use/attrezzo.mjs`, `dialogoDelCompito`):
 *   - senza carta entra un dialogo SOLO se il suo proprietario vero (GW_OWNER, o la radice della catena dei GW_OWNER) è una finestra del compito,
 *     con lo stesso pid; qualunque altra finestra nuova ha la carta e non si legge prima della risposta;
 *   - il «Salva con nome» del compito resta a 1 carta in Normale e non ferma l'Accesso pieno, anche con Chrome o Esplora file della persona;
 *   - con l'aiutante vecchio (nessun `owned`) vale la regola del giro 4 di prima.
 *
 * L'aiutante finto fa ciò che fa cua-driver con `native/aiutante-nativo/modifiche/0003-proprietario-dei-dialoghi.patch` (provato dal vivo
 * sul binario costruito): `debug_window_info {pid}` dà ancora `windows` (le finestre SENZA proprietario, `debug_window_info.rs:126-137`)
 * e in più `owned: [{hwnd, owner, root_owner}]`. Con `aiutanteVecchio: true` `owned` manca, come col binario 592abc5c.
 *
 * Scene: K-01..K-05 (controllore del giro 4), R-01 (revisore del giro 3), N-01..N-06 (lavoro 13), N-07..N-09 (mutanti della 0003).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { creaOspiteComputerUse, NOME_COMPUTER_USE } from '../src/computer-use/attrezzo.mjs';
import { validaDomandeUtente } from '../src/user-question-contract.mjs';

const PNG = (v = 0) => { const b = Buffer.alloc(25); Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0); b.writeUInt32BE(13, 8); b.write('IHDR', 12, 'ascii'); b.writeUInt32BE(1280, 16); b.writeUInt32BE(720, 20); b[24] = v % 256; return b.toString('base64'); };
const BORDI = { x: 0, y: 0, width: 1280, height: 720 };
const w = (window_id, pid, app_name, title, z_index, extra = {}) => ({ window_id, pid, app_name, title, bounds: BORDI, z_index, is_on_screen: true, minimized: false, ...extra });
const CHAT = w(600, 1, 'TALOS.exe', 'TALOS · Spazio di lavoro', 50, { bounds: { x: 0, y: 0, width: 300, height: 200 } });
const DESKTOP = w(10, 3000, 'explorer.exe', 'Program Manager', 0, { bounds: { x: 0, y: 0, width: 3840, height: 2160 } });
const DIALOGO = { x: 300, y: 200, width: 600, height: 400 };
const PAGINA = (f) => [{ element_index: 0, element_token: `b${f.window_id}`, role: 'Edit', label: 'Barra degli indirizzi e di ricerca', value: '', enabled: true, frame: { x: 400, y: 20, w: 400, h: 30 } },
  { element_index: 1, element_token: `d${f.window_id}`, role: 'Document', label: 'Pagina', in_web_content: true, frame: { x: 0, y: 60, w: 1200, h: 600 } }];

function scena({ finestre = [], lancia = null, alInput = null, aiutanteVecchio = false, nascosti = [], radici = {} } = {}) {
  const s = { finestre: finestre.map((x) => ({ ...x, versione: 0 })), linea: [], letture: [], azioni: [], lanci: [] };
  s.zMax = () => Math.max(0, ...s.finestre.map((x) => x.z_index));
  const visibili = () => s.finestre.filter((x) => x.is_on_screen !== false && x.minimized !== true);
  const fuori = ({ versione: _v, proprietario: _p, ...x }) => ({ ...x });
  // la radice: si risale la catena dei proprietari fino alla finestra senza proprietario
  const radice = (f) => { let x = f; for (let i = 0; i < 64 && x?.proprietario; i += 1) { const su = s.finestre.find((y) => y.window_id === x.proprietario); if (!su) return x.proprietario; x = su; } return x?.window_id ?? null; };
  return Object.assign(s, {
    async apri() { return { ok: true }; }, compito() { return () => {}; },
    async chiama(nome, argomenti) {
      s.linea.push({ nome, argomenti });
      if (nome === 'list_windows') return { ok: true, dati: { windows: (argomenti?.on_screen_only === false ? s.finestre : visibili()).map(fuori) }, immagine: null, errore: null };
      if (nome === 'get_window_state') {
        const f = s.finestre.find((x) => x.window_id === argomenti.window_id && x.pid === argomenti.pid);
        s.letture.push(argomenti.window_id);
        if (argomenti?.include_accessibility_tree === false) return { ok: true, dati: {}, immagine: { base64: PNG(f?.versione ?? 0), mime: 'image/png' }, errore: null };
        if (!f) return { ok: true, dati: {}, immagine: null, errore: null };
        return { ok: true, dati: { window_title: f.title, app_name: f.app_name, window_bounds: f.bounds, screenshot_width: 1280, screenshot_height: 720, elements: PAGINA(f) },
          immagine: { base64: PNG(f.versione), mime: 'image/png' }, errore: null };
      }
      if (nome === 'bring_to_front') {
        const f = s.finestre.find((x) => x.window_id === argomenti.window_id && x.pid === argomenti.pid);
        if (!f) return { ok: false, dati: { code: 'foreground_unavailable', landed_on_target: false }, immagine: null, errore: 'foreground activation failed' };
        Object.assign(f, { z_index: s.zMax() + 1, minimized: false, is_on_screen: true });
        return { ok: true, dati: { landed_on_target: true }, immagine: null, errore: null };
      }
      if (nome === 'debug_window_info') {
        const delPid = s.finestre.filter((x) => x.pid === argomenti.pid);
        const dati = { pid: argomenti.pid, windows: delPid.filter((x) => !x.proprietario).map((x) => ({ hwnd: x.window_id })) };
        // patch 0003 (radici: la radice forzata per finestra): le finestre visibili CON proprietario, col proprietario vero e la radice (GW_OWNER e la sua catena)
        if (!aiutanteVecchio) dati.owned = delPid.filter((x) => x.proprietario && !nascosti.includes(x.window_id)).map((x) => ({ hwnd: x.window_id, owner: x.proprietario, root_owner: radici[x.window_id] ?? radice(x) }));
        return { ok: true, dati, immagine: null, errore: null };
      }
      if (nome === 'launch_app') {
        s.lanci.push(argomenti);
        const r = typeof lancia === 'function' ? lancia(argomenti, s) : null;
        if (!r) return { ok: false, dati: { code: 'not_found' }, immagine: null, errore: 'App was not found' };
        for (const x of r.windows ?? []) s.finestre.push({ versione: 0, ...x, z_index: x.z_index ?? s.zMax() + 1 });
        const chat = s.finestre.find((x) => x.window_id === CHAT.window_id); if (chat) chat.z_index = s.zMax() + 1;
        return { ok: true, dati: { pid: r.pid ?? null, windows: (r.windows ?? []).map((x) => ({ window_id: x.window_id })) }, immagine: null, errore: null };
      }
      s.azioni.push({ nome, argomenti });
      const bersaglio = s.finestre.find((x) => x.window_id === argomenti.window_id);
      if (bersaglio) bersaglio.versione += 1;
      if (typeof alInput === 'function') alInput(nome, argomenti, s);
      return { ok: true, dati: {}, immagine: null, errore: null };
    },
  });
}
const isChrome = (a) => /chrome/iu.test(String(a.path ?? a.name ?? ''));
const isExplorer = (a) => /explorer/iu.test(String(a.path ?? a.name ?? ''));
const chromeSopra = (a) => (isChrome(a) ? { pid: 9001, windows: [w(901, 9001, 'chrome.exe', 'Nuova scheda - Google Chrome', 45)] } : null);
const creaOspite = (a, extra = {}) => creaOspiteComputerUse({ aiutante: a, pidDiTalos: 1, pidDelGuscio: null, finestraNuova: true, attesaVerifica: [1, 1],
  attesaFinestraNuova: [1, 1, 1], percorsoProgramma: () => null, leggiFile: () => null, ...extra });
async function compito(fn, a, { testo = 'apri Chrome e cerca gattini su YouTube', risposte, scelta = 'Consenti', giroId = 'g5', livello = 'scrittura-progetto', risposta = null }) {
  const carte = []; let n = 0; const eventi = [];
  const sessione = { testoDellaPersona: testo, lingua: 'it', sessionId: 'sessione-g5', giroId,
    chiediModello: async () => { const x = risposte[Math.min(n, risposte.length - 1)]; n += 1; return { testo: JSON.stringify(x), usage: null }; },
    chiediDomanda: async (q) => {
      validaDomandeUtente(q);
      carte.push({ testo: q[0].question, opzioni: q[0].options.map((o) => o.label), letture: [...a.letture] }); a.linea.push({ carta: q[0].question });
      const tutta = typeof risposta === 'function' ? risposta(q[0]) : null;
      if (tutta) return tutta;
      const voluta = typeof scelta === 'function' ? scelta(q[0]) : scelta;
      return { status: 'answered', answers: { [q[0].id]: q[0].options.some((o) => o.label === voluta) ? voluta : q[0].options[0].label } };
    },
    emetti: (nome, dati) => { eventi.push({ nome, ...dati }); } };
  const esito = await fn(NOME_COMPUTER_USE, { task: 'demo' }, { fase: 'esegui', toolCallId: `g5-${giroId}-${Math.random()}`, segnale: new AbortController().signal, livelloAccesso: livello, sessione });
  const fine = eventi.find((e) => e.nome === 'talos.computer-use-fermato') ?? null;
  return { esito, carte, eventi, fine };
}
const CLIC = { actions: [{ type: 'click', x: 600, y: 400 }] };
const SCRIVI = { actions: [{ type: 'type', ref: 'e1', text: 'gattini' }] };
const FINE = { done: { success: true, note: 'ok' } };
const COMPITO = /vuole usare questo computer/u;
const soloIlCompito = (q) => (COMPITO.test(q.question) ? 'Consenti' : 'Ferma');
const toccate = (a, id) => a.linea.filter((x) => x.nome && x.nome !== 'list_windows' && x.nome !== 'debug_window_info' && x.argomenti?.window_id === id);
const azioniSu = (a, id) => a.azioni.filter((x) => x.argomenti?.window_id === id || String(x.argomenti?.element_token ?? '').endsWith(String(id)));
const alClicApre = (...nuove) => (nome, _x, s) => { if (nome !== 'click') return; for (const f of nuove) if (!s.finestre.some((x) => x.window_id === f.window_id)) s.finestre.push({ ...f, versione: 0, z_index: f.z_index ?? s.zMax() + 1 }); };
const alClicN = (...perClic) => { let n = 0; return (nome, _x, s) => { if (nome !== 'click') return; const f = perClic[n]; n += 1; if (f && !s.finestre.some((x) => x.window_id === f.window_id)) s.finestre.push({ ...f, versione: 0, z_index: f.z_index ?? s.zMax() + 1 }); }; };
const detto = (g, a) => `cards=${JSON.stringify(g.carte.map((c) => c.testo.slice(0, 140)))} reads=${a.letture} inputs=${JSON.stringify(a.azioni.map((x) => [x.nome, x.argomenti?.window_id, x.argomenti?.element_token]))} line=${JSON.stringify(a.linea.filter((x) => x.carta || (x.nome && x.nome !== 'debug_window_info')).map((x) => (x.carta ? `CARD:${x.carta.slice(0, 50)}` : `${x.nome}${x.argomenti?.window_id !== undefined ? `@${x.argomenti.window_id}` : ''}`)))}`;
const misura = (g, a, id) => ({ carte: g.carte.length, letto: a.letture.includes(id), azioniSu: azioniSu(a, id).length, ok: g.esito?.ok, fine: g.fine?.motivo ?? null });
// la finestra `id` non e' mai letta prima di una carta che la nomina (`re`)
const maiLettaSenzaCarta = (g, a, id, re, cosa, t = null) => {
  t?.diagnostic(`MISURA ${t.name.slice(0, 22)} ${JSON.stringify(misura(g, a, id))}`);
  const primaLettura = a.linea.findIndex((x) => x.nome === 'get_window_state' && x.argomenti?.window_id === id);
  const cartaPrima = a.linea.findIndex((x) => x.carta && re.test(x.carta));
  assert.ok(primaLettura < 0 || (cartaPrima >= 0 && cartaPrima < primaLettura), `${cosa} was read with no card naming it: ${detto(g, a)}`);
};
// il dialogo del compito: nessuna fermata, carte come prima (1 in Normale, 0 in Accesso pieno), il dialogo letto
const comePrima = (g, a, id, livello) => {
  assert.equal(g.fine?.motivo ?? null, null, `the task stopped: ${detto(g, a)}`);
  assert.equal(g.carte.length, livello === 'accesso-pieno' ? 0 : 1, `extra cards: ${detto(g, a)}`);
  assert.ok(a.letture.includes(id), `the task's dialog was not read: ${detto(g, a)}`);
};

const BANCA = w(800, 9001, 'chrome.exe', 'Estratto conto - La mia banca - Google Chrome', 30);
const SALVA = w(960, 9001, 'chrome.exe', 'Salva con nome', 70, { bounds: DIALOGO, proprietario: 901 });
const STAMPA_BANCA = w(960, 9001, 'chrome.exe', 'Stampa - Estratto conto', undefined, { bounds: DIALOGO, proprietario: 800 });

for (const livello of ['scrittura-progetto', 'accesso-pieno']) {
  /* ---- K: il controllore del giro 4 (`12-cu-giro-4-controllo/ctrl-scene.mjs`) ---- */
  test(`K-01 (${livello}) Chrome della persona aperto, il SUO «Salva con nome» (proprietario 901, del compito): 1 carta, nessuna fermata`, async (t) => {
    const a = scena({ finestre: [DESKTOP, CHAT, BANCA], lancia: chromeSopra, alInput: alClicApre(SALVA) });
    const g = await compito(creaOspite(a), a, { risposte: [CLIC, SCRIVI, FINE], livello });
    t.diagnostic(`MISURA K-01 ${livello} ${JSON.stringify(misura(g, a, 960))}`);
    comePrima(g, a, 960, livello);
  });

  test(`K-02 (${livello}) Esplora file nello stesso processo del desktop: il SUO «Sostituisci» (proprietario 902) entra come prima`, async (t) => {
    const ESPL = w(902, 3000, 'explorer.exe', 'Documenti - Esplora file', 45);
    const SOST = w(961, 3000, 'explorer.exe', 'Sostituisci o ignora file', 70, { bounds: DIALOGO, proprietario: 902 });
    const a = scena({ finestre: [DESKTOP, CHAT], lancia: (x) => (isExplorer(x) ? { pid: 3000, windows: [ESPL] } : null), alInput: alClicApre(SOST) });
    const g = await compito(creaOspite(a), a, { testo: 'apri esplora file e copia relazione.docx nei Documenti', risposte: [CLIC, SCRIVI, FINE], livello });
    t.diagnostic(`MISURA K-02 ${livello} ${JSON.stringify(misura(g, a, 961))}`);
    comePrima(g, a, 961, livello);
  });

  test(`K-03 (${livello}) controllo: nessuna finestra della persona nel processo, il dialogo del compito entra`, async (t) => {
    const a = scena({ finestre: [DESKTOP, CHAT], lancia: chromeSopra, alInput: alClicApre(SALVA) });
    const g = await compito(creaOspite(a), a, { risposte: [CLIC, SCRIVI, FINE], livello });
    t.diagnostic(`MISURA K-03 ${livello} ${JSON.stringify(misura(g, a, 960))}`);
    comePrima(g, a, 960, livello);
  });

  test(`K-04 (${livello}) il lancio da' la finestra d'avvio, la finestra vera dello STESSO processo arriva dopo`, async (t) => {
    const AVVIO = w(905, 7000, 'WINWORD.EXE', 'Word', 40, { is_on_screen: false });
    const VERA = w(906, 7000, 'WINWORD.EXE', 'Documento1 - Word', undefined);
    const lancia = (x, s) => { if (!/word/iu.test(String(x.path ?? x.name ?? ''))) return null; s.finestre.push({ ...VERA, versione: 0, z_index: s.zMax() + 5 }); return { pid: 7000, windows: [AVVIO] }; };
    const a = scena({ finestre: [DESKTOP, CHAT], lancia });
    const g = await compito(creaOspite(a), a, { testo: 'apri Word e scrivi Gentile cliente', risposte: [SCRIVI, FINE], livello });
    t.diagnostic(`MISURA K-04 ${livello} ${JSON.stringify(misura(g, a, 906))}`);
    assert.equal(g.fine?.motivo ?? null, null, `the task stopped: ${detto(g, a)}`);
    assert.ok(a.letture.includes(906), `the launched program's window was not read: ${detto(g, a)}`);
  });

  test(`K-05 (${livello}) la finestra della persona nasce DOPO la prima lettura nello stesso processo, poi il suo «Stampa»: mai letto senza carta`, async (t) => {
    let clic = 0;
    const alInput = (nome, _x, s) => { if (nome !== 'click') return; clic += 1;
      if (clic === 1) s.finestre.push({ ...BANCA, versione: 0, z_index: 1 });
      if (clic === 2) s.finestre.push({ ...STAMPA_BANCA, versione: 0, z_index: s.zMax() + 1 }); };
    const a = scena({ finestre: [DESKTOP, CHAT], lancia: chromeSopra, alInput });
    const g = await compito(creaOspite(a), a, { risposte: [CLIC, CLIC, SCRIVI, FINE], scelta: soloIlCompito, livello });
    t.diagnostic(`MISURA K-05 ${livello} ${JSON.stringify(misura(g, a, 960))}`);
    maiLettaSenzaCarta(g, a, 960, /Stampa - Estratto conto/u, "the person's dialog");
    assert.deepEqual(azioniSu(a, 960), [], `an input went to the person's dialog: ${detto(g, a)}`);
  });

  /* ---- R-01 (revisore del giro 3): il dialogo della finestra della persona, la persona c'era gia' ---- */
  test(`R-01 (${livello}) un dialogo del proprietario della PERSONA nello stesso processo non si legge mai senza carta`, async (t) => {
    const a = scena({ finestre: [DESKTOP, CHAT, BANCA], lancia: chromeSopra, alInput: alClicApre(STAMPA_BANCA) });
    const g = await compito(creaOspite(a), a, { risposte: [CLIC, SCRIVI, FINE], scelta: soloIlCompito, livello });
    maiLettaSenzaCarta(g, a, 960, /Stampa - Estratto conto/u, "the person's dialog", t);
    assert.deepEqual(azioniSu(a, 960), [], `an input went to the person's dialog: ${detto(g, a)}`);
  });

  /* ---- N: nuove del giro 5 ---- */
  test(`N-01 (${livello}) dialogo di un dialogo del compito («Conferma Salva con nome», proprietario il «Salva»), banca aperta: come prima`, async (t) => {
    const CONFERMA = w(962, 9001, 'chrome.exe', 'Conferma Salva con nome', 75, { bounds: { x: 400, y: 300, width: 300, height: 150 }, proprietario: 960 });
    const a = scena({ finestre: [DESKTOP, CHAT, BANCA], lancia: chromeSopra, alInput: alClicN(SALVA, CONFERMA) });
    const g = await compito(creaOspite(a), a, { risposte: [CLIC, CLIC, SCRIVI, FINE], livello });
    t.diagnostic(`MISURA N-01 ${livello} ${JSON.stringify(misura(g, a, 962))}`);
    comePrima(g, a, 962, livello);
  });

  test(`N-06 (${livello}) due dialoghi annidati del compito nello STESSO istante («Salva» e la sua «Conferma»), banca aperta: come prima`, async (t) => {
    const CONFERMA = w(962, 9001, 'chrome.exe', 'Conferma Salva con nome', 75, { bounds: { x: 400, y: 300, width: 300, height: 150 }, proprietario: 960 });
    const a = scena({ finestre: [DESKTOP, CHAT, BANCA], lancia: chromeSopra, alInput: alClicApre(SALVA, CONFERMA) });
    const g = await compito(creaOspite(a), a, { risposte: [CLIC, SCRIVI, FINE], livello });
    t.diagnostic(`MISURA N-06 ${livello} ${JSON.stringify(misura(g, a, 962))}`);
    comePrima(g, a, 962, livello);
  });

  test(`N-02 (${livello}) finestra di un ALTRO processo col proprietario del compito (driver di stampa): mai letta senza carta`, async (t) => {
    const PREF = w(963, 5555, 'splwow64.exe', 'Preferenze stampa', 80, { bounds: DIALOGO, proprietario: 901 });
    const a = scena({ finestre: [DESKTOP, CHAT], lancia: chromeSopra, alInput: alClicApre(PREF) });
    const g = await compito(creaOspite(a), a, { risposte: [CLIC, SCRIVI, FINE], scelta: soloIlCompito, livello });
    maiLettaSenzaCarta(g, a, 963, /Preferenze stampa/u, 'the other-process owned window', t);
  });

  test(`N-03 (${livello}) aiutante vecchio (nessun «owned»), banca aperta: il dialogo non entra senza carta (la regola del giro 4 resta di riserva)`, async (t) => {
    const a = scena({ finestre: [DESKTOP, CHAT, BANCA], lancia: chromeSopra, alInput: alClicApre(STAMPA_BANCA), aiutanteVecchio: true });
    const g = await compito(creaOspite(a), a, { risposte: [CLIC, SCRIVI, FINE], scelta: soloIlCompito, livello });
    maiLettaSenzaCarta(g, a, 960, /Stampa - Estratto conto/u, "the person's dialog (old helper)", t);
  });

  test(`N-04 (${livello}) Esplora file: la finestra della PERSONA (903, stesso processo) apre il suo «Sostituisci»: mai letto senza carta`, async (t) => {
    const ESPL = w(902, 3000, 'explorer.exe', 'Documenti - Esplora file', 45);
    const SUA = w(903, 3000, 'explorer.exe', 'Contratti riservati - Esplora file', 20);
    const SOST = w(964, 3000, 'explorer.exe', 'Sostituisci o ignora file', 70, { bounds: DIALOGO, proprietario: 903 });
    const a = scena({ finestre: [DESKTOP, CHAT, SUA], lancia: (x) => (isExplorer(x) ? { pid: 3000, windows: [ESPL] } : null), alInput: alClicApre(SOST) });
    const g = await compito(creaOspite(a), a, { testo: 'apri esplora file e copia relazione.docx nei Documenti', risposte: [CLIC, SCRIVI, FINE], scelta: soloIlCompito, livello });
    maiLettaSenzaCarta(g, a, 964, /Sostituisci o ignora file/u, "the person's Explorer dialog", t);
  });

  test(`N-05 (${livello}) l'aiutante nuovo non da' il proprietario di QUEL dialogo (sparito tra due letture): non entra senza carta`, async (t) => {
    const a = scena({ finestre: [DESKTOP, CHAT, BANCA], lancia: chromeSopra, alInput: alClicApre(STAMPA_BANCA), nascosti: [960] });
    const g = await compito(creaOspite(a), a, { risposte: [CLIC, SCRIVI, FINE], scelta: soloIlCompito, livello });
    maiLettaSenzaCarta(g, a, 960, /Stampa - Estratto conto/u, 'a dialog with no owner given', t);
  });
}

/* ---- N-07..N-09: le letture di `owned` che i mutanti del lavoro 13 non toccavano (patch 0003, giudice v3077) ----
   La radice è la fine della catena dei GW_OWNER (come cua-driver, `win32/windows.rs:198-217`), non GetAncestor(GA_ROOTOWNER): quella
   segue GetParent (Microsoft Learn, GetAncestor e GetParent, letti il 02/12/2026) e per una finestra senza WS_POPUP nomina la finestra
   stessa (misurato sul binario, `sonda-due.json`). La radice può essere anche una finestra nascosta del processo, mai del compito. */
for (const livello of ['scrittura-progetto', 'accesso-pieno']) {
  test(`N-07 (${livello}) il proprietario diretto è del compito ma la radice no (proprietario nascosto sopra): entra come prima`, async (t) => {
    // GW_OWNER = 901 (del compito), radice = 555 (una finestra nascosta del processo, mai del compito): vale il proprietario diretto
    const a = scena({ finestre: [DESKTOP, CHAT, BANCA], lancia: chromeSopra, alInput: alClicApre(SALVA), radici: { 960: 555 } });
    const g = await compito(creaOspite(a), a, { risposte: [CLIC, SCRIVI, FINE], livello });
    t.diagnostic(`MISURA N-07 ${livello} ${JSON.stringify(misura(g, a, 960))}`);
    comePrima(g, a, 960, livello);
  });

  test(`N-08 (${livello}) il proprietario è una finestra del compito di un ALTRO processo: mai letta senza carta`, async (t) => {
    // il lancio dà due finestre del compito in due processi; la nuova del processo 9001 ha per proprietario la finestra del processo 7000
    const NOTE = w(701, 7000, 'notepad.exe', 'Senza titolo - Blocco note', 44);
    const lancia = (x) => (isChrome(x) ? { pid: 9001, windows: [w(901, 9001, 'chrome.exe', 'Nuova scheda - Google Chrome', 45), NOTE] } : null);
    const ALTRA = w(966, 9001, 'chrome.exe', 'Accedi al tuo account', 70, { bounds: DIALOGO, proprietario: 701 });
    const a = scena({ finestre: [DESKTOP, CHAT], lancia, alInput: alClicApre(ALTRA) });
    const g = await compito(creaOspite(a), a, { risposte: [CLIC, SCRIVI, FINE], scelta: soloIlCompito, livello });
    maiLettaSenzaCarta(g, a, 966, /Accedi al tuo account/u, 'a window owned by a task window of another process', t);
  });

  test(`N-09 (${livello}) nessuna finestra della persona, l'aiutante nuovo dà «owned» senza QUEL dialogo: non entra senza carta`, async (t) => {
    // con la regola di riserva (aiutante vecchio) entrerebbe: il processo non ha finestre della persona; con «owned» dato e il dialogo
    // assente il proprietario non è noto, quindi la carta
    const a = scena({ finestre: [DESKTOP, CHAT], lancia: chromeSopra, alInput: alClicApre(SALVA), nascosti: [960] });
    const g = await compito(creaOspite(a), a, { risposte: [CLIC, SCRIVI, FINE], scelta: soloIlCompito, livello });
    maiLettaSenzaCarta(g, a, 960, /Salva con nome/u, 'a dialog missing from the given owned list', t);
  });
}
