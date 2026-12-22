import test from 'node:test';
import assert from 'node:assert/strict';
import { creaBolla, INDIRIZZO_PORTA_DAVANTI } from '../bolla-finestra.mjs';
import { creaScansa } from '../scansa-finestra.mjs';
import { creaGuscioHud, calcolaGeometria } from '../geometria-computer-use.mjs';
import { BASE, finti, vivi } from './fixtures/segno-finestre-finte.mjs';

test('CU-HAND-02d · B 324, larghezza privata a 390 DIP su monitor negativo, riesame separato',() => {
  const screen = { getPrimaryDisplay: () => ({ id: 8, workArea: { x: -390, y: -10, width: 390, height: 844 } }) };
  for (const reason of ['mouse','tastiera','barra']) {
    const { bounds } = calcolaGeometria(screen,null,{ phase: 'private',reason });
    assert.equal(bounds.x,-381);
    assert.equal(bounds.width,reason === 'barra' ? 372 : 368);
    assert.equal(calcolaGeometria(screen,null,{ phase: 'review',reason,espansa: true }).bounds.width,372);
  }
});

test('CU-HAND-10b · barra sola, chat esplicita, caduta del figlio e nessun segno residuo',async t => {
  const f = finti({});
  let ridotta = false, ripristini = 0;
  const principale = { isDestroyed: () => false, isMinimized: () => ridotta, isVisible: () => true,
    isMaximized: () => false, isFullScreen: () => false, minimize() { ridotta = true; }, restore() { ridotta = false; ripristini++; } };
  const scansa = creaScansa({ finestra: () => principale });
  class Finta extends f.dipendenze.BrowserWindow {
    constructor(opts) {
      super(opts);
      this.webContents.isCrashed = () => false;
      this.webContents.executeJavaScript = async js => { this.eseguiti.push(js); return true; };
    }
    isFocused() { return false; }
    isContentProtected() { return this.protetta; }
    async loadURL(url) { await super.loadURL(url); this.carica(); this.emetti('ready-to-show'); }
  }
  const bolla = creaBolla({ ...f.dipendenze, accesa: false, BrowserWindow: Finta, portaDavanti: () => principale.restore() });
  const segni = [];
  const g = creaGuscioHud({ bolla, segno: { modalitaHud() {}, aggiorna: async () => {}, postaHud: s => segni.push(s) },
    abilitato: p => p === proc });
  t.after(() => { g.chiudi(); bolla.chiudi(); });
  let esito;
  const proc = { connected: true, send: m => { esito = m; } };
  const mostra = (azione, dati) => g.ricevi(proc, { tipo: 'cu-hud', version: 1, azione, id: 'a'.repeat(36), dati });
  g.aggiorna(BASE,1);
  await mostra('prepara',{});
  assert.equal(esito.ok,true);
  const riduci = () => scansa.messaggio(proc,{ tipo: 'scansati', ridotta: true });
  riduci();
  for (const phase of ['working','private','review']) {
    await mostra('stato',{ version: 1, revision: segni.length+1, phase, sessionId: 's', runId: 'r', toolCallId: 't',
      finestra: { x: 0, y: 0, w: 1080, h: 700 }, punto: { x: 5, y: 7 }, bersaglio: { x: 3, y: 3, w: 5, h: 6 } });
    assert.equal(esito.ok,true,phase);
    assert.equal(segni.at(-1).phase,phase);
    if (phase !== 'working') {
      assert.ok(!segni.at(-1).punto && !segni.at(-1).bersaglio);
      assert.equal(ridotta,true);
    }
  }
  assert.equal(ripristini,0);
  assert.deepEqual(vivi(f)[0].apertura({ url: INDIRIZZO_PORTA_DAVANTI }), { action: 'deny' });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(ripristini,1);
  scansa.messaggio(proc,{ tipo: 'scansati', ridotta: false });
  riduci();
  g.uscito(proc);
  scansa.figlioUscito(proc);
  assert.equal(ripristini,2);
  assert.equal(vivi(f).length,0);
});

test('CU-HAND-06e · la risposta tardiva della barra attiva non ridisegna il bersaglio in privato', async () => {
  const attesa = Promise.withResolvers(), segni = [];
  const proc = { connected: true, send() {} };
  const bolla = { modalitaHud() {}, aggiorna: async () => {}, preparaHud: async () => true, misuraHud: () => ({ ok: true }),
    statoHud: s => s.phase === 'working' ? attesa.promise : Promise.resolve({ displayId: 1 }) };
  const g = creaGuscioHud({ bolla, segno: { modalitaHud() {}, aggiorna: async () => {}, postaHud: s => segni.push(s) },
    abilitato: p => p === proc });
  g.aggiorna(BASE,1);
  const mostra = (azione, dati) => g.ricevi(proc, { tipo: 'cu-hud', version: 1, azione, id: 'a'.repeat(36), dati });
  await mostra('prepara',{});
  const vecchia = mostra('stato',{ version: 1, phase: 'working', revision: 1, punto: { x: 87, y: 30 } });
  await mostra('stato',{ version: 1, phase: 'private', revision: 2 });
  attesa.resolve({ displayId: 1 });
  await vecchia;
  assert.equal(segni.at(-1).phase,'private');
  assert.ok(segni.every(s => !s.punto));
  g.chiudi();
});
