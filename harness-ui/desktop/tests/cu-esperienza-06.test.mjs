import test from 'node:test';
import assert from 'node:assert/strict';
import { creaBolla } from '../bolla-finestra.mjs';
import { creaGuscioHud } from '../geometria-computer-use.mjs';
import { BASE,finti,vivi } from './fixtures/segno-finestre-finte.mjs';

const stato = { version:1,sessionId:'s',runId:'r',toolCallId:'t',revision:4,liveSteering:true,
  phase:'payment',espansa:true,requestId:'q',payment:{ status:'requested',method:'Visa •• 42' },
  punto:{ x:50,y:80 },finestra:{ x:100,y:10,w:1200,h:700 } };

async function banco(t) {
  const f = finti(), risposte = [], segni = [], davanti = [], riduzioni = [];
  class Finta extends f.dipendenze.BrowserWindow {
    constructor(opts) {
      super(opts);
      this.ignora = true;
      this.webContents.isCrashed = () => false;
      this.webContents.executeJavaScript = async js => { this.eseguiti.push(js); return true; };
    }
    setIgnoreMouseEvents(si) { this.ignora = si; super.setIgnoreMouseEvents(si); }
    isFocused() { return false; }
    async loadURL(url) { await super.loadURL(url); this.carica(); }
  }
  const bolla = creaBolla({ ...f.dipendenze,accesa:false,BrowserWindow:Finta,portaDavanti:() => davanti.push(true),
    riduciChat:() => riduzioni.push(true) });
  const segno = { modalitaHud() {}, aggiorna:async () => {}, postaHud:s => segni.push(s) };
  const proc = { connected:true,send:r => risposte.push(r) };
  const g = creaGuscioHud({ bolla,segno,abilitato:p => p === proc });
  g.aggiorna(BASE,1);
  t.after(() => g.chiudi());
  const manda = async (azione,dati) => {
    await g.ricevi(proc,{ tipo:'cu-hud',version:1,id:'0'.repeat(36),azione,dati });
    return risposte.at(-1);
  };
  assert.equal((await manda('prepara')).ok,true);
  return { w:vivi(f)[0],manda,segni,davanti,bolla,riduzioni };
}

test('CU-RECEIPT-01s · finestra espansa protetta intercetta il clic anche a 150%',async t => {
  const { w,manda,segni,davanti } = await banco(t);
  const r = await manda('stato',stato);
  assert.equal(r.ok,true);
  assert.equal(w.getBounds().width,566);
  assert.equal(w.protetta,true);
  assert.equal(w.ignora,false);
  assert.ok(w.ordine.findIndex(x => x[0] === 'ignora') < w.ordine.findIndex(x => x[0] === 'showInactive'));
  assert.equal(r.zone[0].w,849);
  assert.equal(segni.at(-1).paymentStatus,'requested');
  assert.equal(segni.at(-1).punto,undefined);
  assert.doesNotMatch(JSON.stringify(segni),/Visa/);
  w.apertura({ url:'talos-bolla:porta-davanti' });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(davanti.length,1);
});

test('CU-RECEIPT-06s · dopo la risposta il guscio scarta la copia vecchia',async t => {
  const { w,manda } = await banco(t);
  await manda('stato',stato);
  await manda('stato',{ ...stato,revision:5,requestId:null,payment:{ status:'authorized' } });
  await manda('stato',stato);
  assert.match(w.eseguiti.at(-1),/authorized/);
  w.protetta = false;
  assert.equal((await manda('stato',{ ...stato,revision:6 })).ok,false);
  assert.equal(w.isVisible(),false);
});

test('CU-RECEIPT-05s · andata e ritorno in chat non inoltrano clic né chiudono la richiesta',async t => {
  const { w,manda,bolla,riduzioni } = await banco(t);
  await manda('stato',stato);
  const apri = async () => {
    assert.equal(w.apertura({ url:'talos-bolla:porta-davanti' }).action,'deny');
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(w.ordine.findLast(x => x[0] === 'sopra')[1],false);
    assert.equal(w.ignora,false);
    assert.equal(w.isVisible(),true);
  };
  await apri();
  bolla.tornaAllaBarra();
  assert.equal(w.ordine.findLast(x => x[0] === 'sopra')[1],true);
  assert.equal(riduzioni.length,1);
  await apri();
  await manda('stato',{ ...stato,revision:5,requestId:null,payment:{ status:'authorized' } });
  assert.equal(w.ordine.findLast(x => x[0] === 'sopra')[1],true);
  assert.equal(riduzioni.length,2);
  bolla.tornaAllaBarra();
  assert.equal(riduzioni.length,2);
});
