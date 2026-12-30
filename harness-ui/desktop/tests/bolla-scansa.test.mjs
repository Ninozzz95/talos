/*
 * 0.2.10: la barra del computer use si toglie da sotto i clic del modello. Bolla e messaggi sono quelli veri (`creaBolla`, `creaDisegniComputerUse`); Electron
 *   è finto, con la conversione da DIP a pixel fisici di ogni schermo. Il bersaglio arriva in pixel fisici, come dall'aiutante.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { creaBolla } from '../bolla-finestra.mjs';
import { creaDisegniComputerUse } from '../disegni-computer-use.mjs';

const BASE = 'http://127.0.0.1:51234';
const NUMERO = 7100;
const aspetta = (ms) => new Promise((r) => setTimeout(r, ms));

/** Uno schermo: angolo e misura in pixel fisici, angolo in DIP, scala. */
function schermo({ scala, fx = 0, fy = 0, larghezza = 1920, altezza = 1080, dx = 0, dy = 0 }) {
  const bounds = { x: dx, y: dy, width: Math.round(larghezza / scala), height: Math.round(altezza / scala) };
  return { scala, fx, fy, scaleFactor: scala, bounds, workArea: { ...bounds, height: bounds.height - 40 } };
}

async function banco(t, { schermi = [schermo({ scala: 1 })], su = 0, mostrata = true, forzata = false } = {}) {
  const finestre = [];
  const contiene = (r) => schermi.find(({ bounds: b }) => r.x + r.width / 2 >= b.x && r.x + r.width / 2 < b.x + b.width && r.y + r.height / 2 >= b.y && r.y + r.height / 2 < b.y + b.height) ?? schermi[0];
  class Finta {
    constructor(o) {
      this.confini = { x: o.x, y: o.y, width: o.width, height: o.height }; this.visibile = false; this.distrutta = false; this.eventi = {}; this.contenuto = {}; this.ordine = [];
      const io = this;
      this.webContents = { setWindowOpenHandler() {}, on(n, f) { (io.contenuto[n] ??= []).push(f); } };
      finestre.push(this);
    }
    on(n, f) { (this.eventi[n] ??= []).push(f); }
    once(n, f) { this.on(n, f); }
    emetti(n, ...a) { for (const f of this.eventi[n] ?? []) f(...a); }
    pagina(n, ...a) { for (const f of this.contenuto[n] ?? []) f(...a); }
    async loadURL() {}
    setAlwaysOnTop() {}
    setContentProtection(si) { this.protetta = si; }
    isContentProtected() { return this.protetta === true; }
    getNativeWindowHandle() { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(NUMERO)); return b; }
    getBounds() { return { ...this.confini }; }
    setBounds(c) { this.confini = { ...c }; this.emetti('move'); }
    isDestroyed() { return this.distrutta; }
    destroy() { this.distrutta = true; this.visibile = false; this.emetti('closed'); }
    show() { this.visibile = true; this.ordine.push('show'); }
    showInactive() { this.visibile = true; this.ordine.push('showInactive'); }
    hide() { this.visibile = false; this.ordine.push('hide'); }
    isVisible() { return this.visibile; }
    isFocused() { return false; }
    focus() { this.ordine.push('focus'); }
  }
  const screen = {
    getPrimaryDisplay: () => schermi[0], getDisplayMatching: contiene,
    dipToScreenRect: (w, r) => {
      const s = contiene(w.getBounds());
      return { x: Math.round(s.fx + (r.x - s.bounds.x) * s.scala), y: Math.round(s.fy + (r.y - s.bounds.y) * s.scala), width: Math.round(r.width * s.scala), height: Math.round(r.height * s.scala) };
    },
  };
  const globalShortcut = { isRegistered: () => false, register: () => true, unregister() {} };
  const cartella = mkdtempSync(join(tmpdir(), 'talos-scansa-')); const filePosto = join(cartella, 'bolla.json');
  const bolla = creaBolla({ accesa: forzata, BrowserWindow: Finta, globalShortcut, screen, registro: () => {}, portaDavanti: () => {}, filePosto, lingua: 'it-IT', ritardoSalva: 5 });
  const segno = { accendi() {}, async aggiorna() {}, usabile: () => true };
  const disegni = creaDisegniComputerUse({ bolla, segno, graziaMs: 5 });
  t.after(() => { disegni.chiudi(); bolla.chiudi(); rmSync(cartella, { recursive: true, force: true }); });
  const server = new EventEmitter(); server.connected = true; server.mandati = []; server.send = (m) => { server.mandati.push(m); return true; };
  disegni.aggiorna(BASE, 1);
  disegni.messaggio(server, { tipo: 'cu-disegni', attivi: true });
  await aspetta(5);
  const w = finestre[0];
  w.pagina('did-navigate', {}, BASE, 200);
  if (su > 0) {
    const a = schermi[su].workArea;
    w.setBounds({ ...w.getBounds(), x: Math.round(a.x + a.width / 2 - 240), y: a.y + a.height - 24 - 64 });
    await aspetta(20);
  }
  if (mostrata) w.emetti('ready-to-show');
  w.ordine.length = 0;
  let n = 0;
  return {
    w, bolla, disegni, server, filePosto, contiene,
    fisico: () => screen.dipToScreenRect(w, w.getBounds()),
    /** Ciò che fa il server prima di un input: ⇒ la risposta del guscio. */
    evita(evita, id = `id-${n += 1}`) { server.mandati.length = 0; disegni.messaggio(server, { tipo: 'cu-barra', id, evita }); assert.equal(server.mandati.length, 1, 'una risposta, subito'); return server.mandati[0]; },
    finita(id) { disegni.messaggio(server, { tipo: 'cu-barra', id, finita: true }); },
  };
}
const centroDi = (r) => ({ x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2), w: 0, h: 0 });
const copre = (r, z) => r.x <= z.x + z.w && r.x + r.width >= z.x && r.y <= z.y + z.h && r.y + r.height >= z.y;

test('SCANSA-01 «Invia» sotto la barra: a 100, 125, 150 e 200%, su uno o due schermi di scala diversa, la barra si sposta prima della risposta, resta visibile e nello stesso schermo', async (t) => {
  const casi = [1, 1.25, 1.5, 2].map((scala) => ({ nome: `${scala * 100}%`, schermi: [schermo({ scala })], su: 0 }));
  casi.push({ nome: 'secondo schermo al 100% accanto a uno al 150%', schermi: [schermo({ scala: 1.5 }), schermo({ scala: 1, fx: 1920, dx: 1280 })], su: 1 });
  casi.push({ nome: 'secondo schermo al 200% a sinistra, coordinate negative', schermi: [schermo({ scala: 1 }), schermo({ scala: 2, fx: -3840, fy: -200, larghezza: 3840, altezza: 2160, dx: -1920, dy: -100 })], su: 1 });
  for (const { nome, schermi, su } of casi) {
    const b = await banco(t, { schermi, su });
    const prima = b.fisico(); const invia = { x: centroDi(prima).x - 40, y: centroDi(prima).y - 12, w: 80, h: 24 };
    const r = b.evita(invia, 'uno');
    assert.deepEqual(r, { tipo: 'cu-barra-pronta', id: 'uno', libero: true, barra: NUMERO }, nome);
    assert.equal(copre(b.fisico(), invia), false, `${nome}: ${JSON.stringify([prima, b.fisico()])}`);
    assert.equal(b.w.isVisible(), true, `${nome}: «Ferma» resta sotto gli occhi`);
    assert.equal(b.contiene(b.w.getBounds()), schermi[su], `${nome}: stesso schermo`);
    const a = schermi[su].workArea; const c = b.w.getBounds();
    assert.ok(c.x >= a.x && c.y >= a.y && c.x + c.width <= a.x + a.width && c.y + c.height <= a.y + a.height, `${nome}: dentro l area di lavoro`);
    assert.deepEqual(b.w.ordine, [], `${nome}: né nascosta né messa a fuoco`);
  }
});

test('SCANSA-02 un bersaglio altrove non muove la barra; uno a filo sì', async (t) => {
  const b = await banco(t); const prima = b.w.getBounds(); const r = b.fisico();
  assert.equal(b.evita({ x: 300, y: 300, w: 0, h: 0 }).libero, true);
  assert.deepEqual(b.w.getBounds(), prima);
  b.evita({ x: r.x + 20, y: r.y - 3, w: 0, h: 0 });
  assert.notDeepEqual(b.w.getBounds(), prima);
});

test('SCANSA-03 nessun posto libero: la barra si nasconde per quell azione e torna senza rubare il fuoco; una fine di un azione vecchia non la rimette', async (t) => {
  const b = await banco(t);
  assert.equal(b.evita({ x: 0, y: 0, w: 1920, h: 1080, ovunque: true }, 'grande').libero, true);
  assert.equal(b.w.isVisible(), false);
  b.bolla.mostra(); // la scorciatoia a metà di un clic
  assert.equal(b.w.isVisible(), false, 'non torna sotto il mouse');
  b.finita('un-altra'); assert.equal(b.w.isVisible(), false);
  b.finita('grande'); assert.equal(b.w.isVisible(), true);
  assert.deepEqual(b.w.ordine, ['hide', 'showInactive']);
});

test('SCANSA-04 un campo a tutta finestra: il clic va al suo centro, quindi la barra in basso resta dov è; con la barra sul centro si sposta', async (t) => {
  const b = await banco(t); const prima = b.w.getBounds();
  assert.equal(b.evita({ x: 0, y: 0, w: 1920, h: 1080 }, 'a').libero, true);
  assert.deepEqual([b.w.getBounds(), b.w.isVisible()], [prima, true]);
  b.finita('a');
  b.w.setBounds({ x: 720, y: 508, width: 480, height: 64 }); await aspetta(20);
  assert.equal(b.evita({ x: 0, y: 0, w: 1920, h: 1080 }, 'b').libero, true);
  assert.equal(copre(b.fisico(), { x: 960, y: 540, w: 0, h: 0 }), false); assert.equal(b.w.isVisible(), true);
});

test('SCANSA-05 la barra che nasce o cresce a metà di un azione non finisce sul bersaglio', async (t) => {
  const nasce = await banco(t, { mostrata: false }); const sotto = centroDi(nasce.fisico());
  assert.equal(nasce.evita(sotto).libero, true);
  nasce.w.emetti('ready-to-show');
  assert.equal(nasce.w.isVisible(), true); assert.equal(copre(nasce.fisico(), sotto), false);
  const cresce = await banco(t); const r = cresce.fisico(); const sopra = { x: r.x + 200, y: r.y - 100, w: 20, h: 10 };
  cresce.evita(sopra); assert.deepEqual(cresce.fisico(), r, 'adesso non copre');
  cresce.w.pagina('preferred-size-changed', {}, { width: 480, height: 300 });
  assert.equal(copre(cresce.fisico(), sopra), false); assert.equal(cresce.w.getBounds().height, 300);
});

test('SCANSA-06 il posto in cui si è scansata non diventa il posto della persona; quello scelto da lei sì', async (t) => {
  const b = await banco(t);
  b.evita(centroDi(b.fisico()), 'a'); b.finita('a'); await aspetta(30);
  assert.equal(existsSync(b.filePosto), false, 'al prossimo compito nasce al suo posto');
  b.w.setBounds({ x: 100, y: 500, width: 480, height: 64 }); await aspetta(30);
  const { centro, fondo } = JSON.parse(readFileSync(b.filePosto, 'utf8'));
  assert.deepEqual([centro, fondo], [340, 564]);
});

test('SCANSA-07 il server esce con la barra nascosta: torna; finito il compito, quella chiesta all avvio torna al suo posto', async (t) => {
  const b = await banco(t, { forzata: true }); const casa = b.w.getBounds();
  b.evita({ x: 0, y: 0, w: 1920, h: 1080, ovunque: true }); assert.equal(b.w.isVisible(), false);
  b.disegni.figlioUscito({}, false); assert.equal(b.w.isVisible(), false, 'un altro server non conta');
  b.disegni.figlioUscito(b.server, false); assert.equal(b.w.isVisible(), true);
  const altro = await banco(t, { forzata: true });
  altro.evita(centroDi(altro.fisico()), 'a'); altro.finita('a'); assert.notDeepEqual(altro.w.getBounds(), casa);
  altro.disegni.messaggio(altro.server, { tipo: 'cu-disegni', attivi: false, subito: true });
  assert.deepEqual(altro.w.getBounds(), casa);
});

test('SCANSA-08 un messaggio rotto non muove niente e non promette niente', async (t) => {
  const b = await banco(t); const prima = b.w.getBounds();
  for (const evita of [null, {}, { x: 'a', y: 1, w: 1, h: 1 }, { x: 1, y: 1, w: -1, h: 1 }]) assert.equal(b.evita(evita).libero, false);
  assert.equal(b.disegni.messaggio(b.server, { tipo: 'cu-barra', evita: { x: 1, y: 1, w: 1, h: 1 } }), false, 'senza id');
  assert.deepEqual(b.w.getBounds(), prima);
});

test('SCANSA-09 se nessuno dice «finita» la barra torna da sola; e il pacchetto porta il modulo', async () => {
  const { creaScansa } = await import('../bolla-scansa.mjs');
  let visibile = true; const w = { isDestroyed: () => false, isVisible: () => visibile, hide() { visibile = false; }, getBounds: () => ({ x: 0, y: 0, width: 10, height: 10 }), setBounds() {} };
  const s = creaScansa({ finestra: () => w, area: () => ({ x: 0, y: 0, width: 100, height: 100 }), fisico: (_w, r) => r, appari: () => { visibile = true; }, ritornoMs: 20 });
  assert.equal(s.evita('a', { x: 0, y: 0, w: 100, h: 100, ovunque: true }), true); assert.equal(visibile, false);
  await aspetta(60); assert.equal(visibile, true);
  assert.ok(JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).build.files.includes('bolla-scansa.mjs'));
});
