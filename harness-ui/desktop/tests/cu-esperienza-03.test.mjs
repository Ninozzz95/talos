import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { creaBolla } from '../bolla-finestra.mjs';
import { creaSegnoFinestre } from '../segno-finestra.mjs';
import { BASE, PRINCIPALE, SECONDO, finti, vivi, aspetta } from './fixtures/segno-finestre-finte.mjs';

const modulo = () => import('../geometria-computer-use.mjs');
const sinistra = { id: 3, scaleFactor: 2, bounds: { x: -960, y: -100, width: 960, height: 900 },
  workArea: { x: -960, y: -80, width: 960, height: 840 } };
const task = { x: -800, y: 30, w: 1050, h: 700 };
const stato = { version: 1, sessionId: 's', runId: 'r', toolCallId: 't', revision: 1, phase: 'active', finestra: task };

function schermi() {
  const f = finti({ schermi: [PRINCIPALE, SECONDO, sinistra] });
  const s = f.dipendenze.screen, dip = s.dipToScreenRect;
  s.dipToScreenRect = (win, r) => r.x < 0
    ? { x: r.x * 2, y: r.y * 2, width: r.width * 2, height: r.height * 2 } : dip(win, r);
  return f;
}
test('CU-HUD-10 · la maggiore intersezione fisica sceglie il monitor negativo, entro workArea', async () => {
  const { calcolaGeometria } = await modulo();
  const screen = schermi().dipendenze.screen;
  const g = calcolaGeometria(screen, task, { altezza: 240 });
  assert.equal(g.displayId, 3);
  assert.deepEqual(g.bounds, { x: -750, y: 495, width: 540, height: 240 });
  assert.equal(calcolaGeometria(screen, task, { alto: true }).bounds.y, -27);
  assert.equal(calcolaGeometria(screen, { x: 1950, y: 32, w: 320, h: 480 }).displayId, 2);
  assert.throws(() => calcolaGeometria(screen, { ...task, w: NaN }), { message: 'Invalid target' });
});
test('CU-HUD-06 · 390 DIP, nove per lato e non la larghezza della BrowserWindow', async () => {
  const { calcolaGeometria } = await modulo();
  const screen = finti({ schermi: [{ ...PRINCIPALE, workArea: { x: 21, y: 10, width: 390, height: 844 } }] }).dipendenze.screen;
  const g = calcolaGeometria(screen, null, { altezza: 200 });
  assert.deepEqual(g.bounds, { x: 30, y: 644, width: 372, height: 200 });
  assert.equal(g.stretta, true);
  assert.equal(calcolaGeometria(screen, null, { alto: true }).bounds.y, 56);
});
test('CU-HUD-07 · 566 DIP centrati, limite verticale e passi a lato solo da 970', async () => {
  const { calcolaGeometria } = await modulo();
  const screen = schermi().dipendenze.screen;
  const g = calcolaGeometria(screen, null, { espansa: true, altezza: 2100 });
  assert.deepEqual(g.bounds, { x: 357, y: 44, width: 566, height: 622 });
  assert.equal(g.stretta, false);
  assert.equal(calcolaGeometria(screen, null, { passi: true }).bounds.x, 110);
  assert.equal(calcolaGeometria(screen, task, { passi: true }).bounds.x, -750);
});

async function banco(t, protezione = true) {
  const f = schermi();
  const { BrowserWindow } = f.dipendenze;
  const ordine = [];
  class Finta extends BrowserWindow {
    constructor(opts) {
      super(opts);
      this.webContents.isCrashed = () => false;
      this.webContents.executeJavaScript = async js => { ordine.push('contenuto'); this.eseguiti.push(js); return true; };
    }
    isFocused() { return this.fuoco; }
    blur() { this.fuoco = false; this.emetti('blur'); }
    isContentProtected() { ordine.push('verifica'); return this.protetta && protezione; }
    async loadURL(url) { await super.loadURL(url); this.carica(); this.emetti('ready-to-show'); }
    showInactive() { ordine.push('mostra'); super.showInactive(); }
  }
  const bolla = creaBolla({ ...f.dipendenze, accesa: false, BrowserWindow: Finta });
  const segno = creaSegnoFinestre({ ...f.dipendenze, accesa: false, vecchio: false, BrowserWindow: Finta });
  const { creaGuscioHud } = await modulo();
  const { richiediHud } = await import('../../src/computer-use/preparazione-guscio.mjs');
  const proc = Object.assign(new EventEmitter(), { connected: true });
  const g = creaGuscioHud({ bolla, segno, abilitato: p => p === proc });
  g.aggiorna(BASE, 1);
  proc.send = msg => {
    if (msg.tipo === 'cu-hud') void g.ricevi(proc, msg);
    else proc.emit('message', msg);
  };
  t.after(() => { g.chiudi(); bolla.chiudi(); segno.chiudi(); });
  return { f, g, ordine, proc, barra: () => vivi(f).find(w => w.opzioni.focusable !== false),
    leggi: (a, dati = stato) => richiediHud(a, dati, proc, 200) };
}
test('CU-HUD-10b · dalle finestre del guscio al DOM, un solo cursore sul display a origine negativa', async t => {
  const { leggiSchermo, segnoHud } = await import('../../frontend/src/components/computer-use/segno.js');
  const { documento } = await import('../../frontend/tests/unit/aiuto-dom-blocchi.mjs');
  const b = await banco(t);
  assert.equal((await b.leggi('prepara', {})).ok, true);
  const s = { ...stato, finestra: { ...task, y: -120 }, punto: { x: -400, y: -60 } };
  const segni = vivi(b.f).filter(w => w.opzioni.focusable === false).map(w => {
    const schermo = leggiSchermo(new URL(w.caricati[0]).searchParams);
    return segnoHud({ document: documento(), schermo, stato: s, ridotto: true });
  });
  assert.deepEqual(segni.map(n => n.querySelectorAll('.pointer').length), [0, 0, 1]);
  const alone = segni[2].querySelector('.screen.halo').style;
  assert.deepEqual([alone.left, alone.top, alone.width, alone.height], ['560px', '40px', '400px', '350px']);
  const cursore = segni[2].querySelector('.pointer').style;
  assert.deepEqual([cursore.left, cursore.top], ['756px', '68px']);
});

test('CU-HUD-10c · spostando la barra in alto sul display negativo il clic si ferma al bordo fisico', async t => {
  const { creaHud } = await import('../../src/computer-use/barra-supervisione.mjs');
  const b = await banco(t);
  assert.equal((await b.leggi('prepara', {})).ok, true);
  const ids = { sessionId: 's', runId: 'r', toolCallId: 't', revision: 1 };
  const h = creaHud({ ids, proc: b.proc, richiedi: b.leggi });
  t.after(() => h.chiudi());
  const clic = (x, y) => h.primaDiInviare('click', {}, { x, y });
  await h.osserva({ finestra: task });
  assert.equal(await clic(-1500, -54), true);
  await h.comanda({ sessionId: 's', runId: 'r', toolCallId: 't', expectedRevision: 1,
    action: 'move', commandId: 'alto', payload: {} });
  await h.osserva({ finestra: task });
  assert.equal(await clic(-1501, -54), true);
  assert.equal(await clic(-1500, -55), true);
  assert.equal(await clic(-1500, -54), false);
});

test('CU-HUD-08 · esclusione rifiutata, niente contenuto né ready-to-show', async t => {
  const b = await banco(t, false);
  assert.equal((await b.leggi('prepara', {}))?.ok, false);
  assert.ok(b.ordine.includes('verifica'));
  assert.ok(!b.ordine.includes('mostra'));
  assert.ok(!b.ordine.includes('contenuto'));
  assert.equal((await b.leggi('stato'))?.ok, false);
});
test('CU-HUD-08b · protezione riletta prima del contenuto e prima della visibilità, perdita e reload', async t => {
  const b = await banco(t);
  assert.equal(vivi(b.f).length, 0);
  assert.equal((await b.leggi('prepara', {})).ok, true);
  const win = b.barra();
  assert.ok(!win.isVisible());
  assert.equal(win.opzioni.webPreferences.sandbox, true);
  assert.ok(win.opzioni.webPreferences.contextIsolation);
  assert.ok(!win.opzioni.webPreferences.partition && !win.opzioni.webPreferences.preload);
  b.ordine.length = 0;
  const r = await b.leggi('stato');
  assert.equal(r.ok, true);
  assert.equal(win.fuoco, false);
  assert.deepEqual(r.zone, [{ x: -1500, y: win.confini.y * 2, w: 1080, h: win.confini.height * 2 }]);
  assert.ok(b.ordine.indexOf('verifica') >= 0 && b.ordine.indexOf('verifica') < b.ordine.indexOf('contenuto'));
  assert.ok(b.ordine.slice(b.ordine.indexOf('contenuto') + 1, b.ordine.indexOf('mostra')).includes('verifica'));
  win.focus();
  assert.equal((await b.leggi('misura')).fuoco, true);
  win.protetta = false;
  const prima = win.eseguiti.length;
  assert.equal((await b.leggi('stato')).ok, false);
  assert.equal(win.eseguiti.length, prima);
  assert.ok(!win.isVisible());
  assert.equal(b.proc.listenerCount('message'), 0);
});
test('CU-HUD-02 · spostamento, invalidazione anche a parità di posizione, spegnimento', async t => {
  const b = await banco(t);
  await b.leggi('prepara', {});
  const prima = await b.leggi('stato');
  const dopo = await b.leggi('stato', { ...stato, alto: true });
  assert.equal(dopo.zone[0].y, -54);
  assert.ok(dopo.epoch > prima.epoch);
  b.f.emettiSchermo('display-metrics-changed', sinistra, ['workArea']);
  assert.ok((await b.leggi('misura')).epoch > dopo.epoch);
  await b.leggi('chiudi');
  assert.equal(vivi(b.f).length, 0);
  assert.equal((await b.leggi('misura')).ok, false);
});
test('CU-HUD-11 · un segno per id, mai doppio cursore, ricostruzione e rimozione', async t => {
  const f = schermi();
  f.schermi.push({ ...SECONDO });
  const segno = creaSegnoFinestre({ ...f.dipendenze, accesa: true, vecchio: false, ritardoRicostruisci: 0 });
  t.after(() => segno.chiudi());
  await segno.aggiorna(BASE, 1);
  assert.equal(vivi(f).length, 3);
  assert.deepEqual(vivi(f).map(w => new URL(w.caricati[0]).searchParams.get('scala')), ['1.5','1','2']);
  for (const w of vivi(f)) {
    assert.equal(w.opzioni.focusable, false);
    assert.ok(w.opzioni.transparent && w.ordine.some(([k,v]) => k === 'ignora' && v));
    w.carica(); w.batti();
  }
  assert.equal(segno.acceso(), true);
  segno.aiutante(true);
  assert.ok(vivi(f).every(w => !w.visibile));
  segno.aiutante(false);
  assert.ok(vivi(f).every(w => w.visibile));
  f.schermi.splice(2);
  f.emettiSchermo('display-removed', sinistra);
  await aspetta(15);
  assert.equal(vivi(f).length, 2);
  assert.equal(segno.acceso(), false);
});

test('CU-HUD-13b · salvare la barra già abilitata conserva le finestre preparate fino alla revoca', async t => {
  const { creaEsperienza } = await import('../../src/computer-use/esperienza.mjs');
  const { creaSupervisione } = await import('../../src/computer-use/supervisione.mjs');
  const { conEsperienza } = await import('../../src/computer-use/esperienza-http.mjs');
  const { creaChiamataInterna } = await import('../../src/remoto/chiamata-interna.mjs');
  const { valoreDelCookie } = await import('../../src/gettone.mjs');
  const b = await banco(t);
  let testo;
  const esp = creaEsperienza({ file: 'f', custode: { custodisce: () => true, testo: () => testo,
    scrivi: (_, v) => { testo = v; } } });
  const supervisione = creaSupervisione({ esp, richiedi: b.leggi });
  const token = 'b'.repeat(64);
  const chiama = creaChiamataInterna({ porta: 53601, gettone: valoreDelCookie(token),
    httpApp: conEsperienza(() => assert.fail('fuori rotta'), { token, esp, supervisione, acceso: () => true }) });
  const salva = (expectedRevision, permissionCenter = true) => chiama({ metodo: 'POST',
    percorso: '/api/v1/computer-use/experience', corpo: { expectedRevision, approvedExperience: true, permissionCenter, floatingBar: true } });
  assert.equal((await salva(0)).dati.floatingBar, true);
  assert.equal((await b.leggi('prepara', {})).ok, true);
  const pronte = vivi(b.f);
  assert.equal(pronte.length, 4);
  const { dati } = await salva(1);
  assert.equal(dati.revision, 2);
  assert.equal(dati.floatingBar, true);
  assert.equal(pronte.filter(w => w.isDestroyed()).length, 0, 'true → true ha distrutto finestre preparate');
  await assert.rejects(salva(1, false), { stato: 409 });
  assert.equal((await b.leggi('stato')).ok, true);
  assert.equal((await salva(2, false)).dati.floatingBar, false);
  assert.equal(vivi(b.f).length, 0);
});

test('CU-HUD-14 · segno pronto a battere prima che il server apra l’aiutante', async t => {
  const b = await banco(t);
  await b.leggi('prepara', {});
  const segni = vivi(b.f).filter(w => w.opzioni.focusable === false);
  assert.equal(segni.length,3);
  assert.ok(segni.every(w => !w.visibile));
  for (const w of segni) w.batti();
  assert.ok(segni.every(w => w.visibile));
  b.g.uscito(b.proc);
  assert.equal(vivi(b.f).length,0);
});
test('CU-HUD-15 · protezione persa tra consegna e visibilità, figlio estraneo e finestra chiusa', async t => {
  const b = await banco(t);
  await b.leggi('prepara', {});
  const win = b.barra();
  let esito;
  await b.g.ricevi({ connected: true, send: r => { esito = r; } },
    { tipo: 'cu-hud', version: 1, azione: 'stato', id: 'a'.repeat(36), dati: stato });
  assert.equal(esito.ok, false);
  win.webContents.executeJavaScript = async () => { win.protetta = false; return true; };
  assert.equal((await b.leggi('stato')).ok,false);
  assert.equal(win.isVisible(),false);
  assert.equal(b.ordine.includes('mostra'),false);
});

test('CU-HUD-20b · focus nativo della sola finestra della barra, nessun testo sul canale', async t => {
  const b = await banco(t);
  await b.leggi('prepara', {});
  await b.leggi('stato');
  const messaggi = [];
  b.proc.on('message', m => messaggi.push(m));
  b.barra().emetti('focus');
  assert.deepEqual(messaggi,[{ tipo: 'cu-hud-fuoco', version: 1, sessionId: 's', runId: 'r', toolCallId: 't' }]);
});

test('CU-HUD-24 · lettura di protezione fallita sul secondo display, nessun segno orfano', async t => {
  for (const guasto of ['eccezione', 'indefinita']) {
    const f = schermi();
    let n = 0;
    class Finta extends f.dipendenze.BrowserWindow {
      isContentProtected() {
        if (++n !== 2) return true;
        if (guasto === 'eccezione') throw Error('unavailable');
        return undefined;
      }
    }
    const segno = creaSegnoFinestre({ ...f.dipendenze, BrowserWindow: Finta, accesa: false, vecchio: false });
    t.after(() => segno.chiudi());
    segno.modalitaHud(true);
    assert.equal(await segno.aggiorna(BASE,1), false, guasto);
    assert.equal(segno.acceso(), false);
    assert.equal(vivi(f).length, 0);
    assert.ok(f.finestre.every(w => w.caricati.length === 0));
    assert.deepEqual(f.bolla.messaggi, [{ tipo: 'segno-assente', motivo: 'protezione' }]);
  }
});
