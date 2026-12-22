import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';

test('CU-SET-SHELL · canale isolato, nessun sì da messaggi estranei, vecchi o dubbi', async () => {
  const { verificaBarra } = await import('../../src/computer-use/preparazione-guscio.mjs');
  const { rispondiPreparazione } = await import('../bolla-finestra.mjs');
  for (const stato of [true, false, 1, undefined]) {
    const proc = new EventEmitter();
    proc.connected = true;
    proc.send = msg => {
      if (msg.tipo === 'cu-prova-barra') {
        proc.emit('message', { tipo: 'cu-esito-barra', id: 'old', ok: true });
        rispondiPreparazione(proc, msg, () => stato);
      } else proc.emit('message', msg);
    };
    assert.equal(await verificaBarra(proc, 50), stato === true);
    assert.equal(proc.listenerCount('message'), 0);
  }
  assert.equal(await verificaBarra({ connected: false }), false);
});
test('CU-SET-SHELL · finestra assente o non pronta, nessuna attestazione', async () => {
  const { creaBolla } = await import('../bolla-finestra.mjs');
  const b = creaBolla({ accesa: false });
  assert.equal(b.protezioneAttiva(), false);
});

test('CU-SET-SHELL-03 · la barra deve essere pronta, visibile e protetta anche dopo una ricarica', async () => {
  const { creaBolla } = await import('../bolla-finestra.mjs');
  const screen = { getPrimaryDisplay: () => ({ workArea: { x: 0, y: 0, width: 1280, height: 800 } }) };
  for (const guasto of [false,true]) {
    let win, protetta = true;
    class BrowserWindow extends EventEmitter {
      constructor() {
        super();
        win = this;
        this.webContents = Object.assign(new EventEmitter(), { setWindowOpenHandler() {}, isCrashed: () => false });
      }
      setAlwaysOnTop() {}
      setContentProtection() { if (guasto) throw Error('guasto'); }
      isContentProtected() { return protetta; }
      isDestroyed() { return false; }
      isVisible() { return this.visible === true; }
      showInactive() { this.visible = true; }
      hide() { this.visible = false; }
      async loadURL(url) { this.webContents.emit('did-navigate', {}, url, 200); }
    }
    const b = creaBolla({ accesa: true, BrowserWindow, screen, registro() {} });
    await b.aggiorna('http://127.0.0.1:53601', 1);
    assert.equal(b.protezioneAttiva(), false);
    win.emit('ready-to-show');
    assert.equal(b.protezioneAttiva(), !guasto);
    protetta = false;
    assert.equal(win.isVisible(), true);
    assert.equal(b.protezioneAttiva(), false);
    protetta = true;
    assert.equal(b.protezioneAttiva(), !guasto);
    win.hide();
    assert.equal(b.protezioneAttiva(), false);
    win.showInactive();
    win.webContents.emit('did-fail-load', {}, 404, 'guasto', '', true);
    assert.equal(b.protezioneAttiva(), false);
  }
});
