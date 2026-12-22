import test from 'node:test';
import assert from 'node:assert/strict';
import { creaGuscioHud, calcolaGeometria } from '../geometria-computer-use.mjs';
import { BASE, finti } from './fixtures/segno-finestre-finte.mjs';

for (const [id,phase] of [['04','paused'],['06','correcting'],['08','recovery']]) {
  test('CU-STEER-'+id+'s · arresto immediato del segno '+phase+' anche con due risposte tardive',async t => {
    const proc = { connected: true, send() {} }, segni = [], blocco = Promise.withResolvers(), prima = Promise.withResolvers();
    const bolla = { modalitaHud() {}, aggiorna: async () => {}, preparaHud: async () => true, misuraHud: () => ({ ok: true }),
      statoHud: s => s.phase === 'working' ? prima.promise : blocco.promise };
    const g = creaGuscioHud({ bolla, segno: { modalitaHud() {}, aggiorna: async () => {}, postaHud: s => segni.push(s) },
      abilitato: p => p === proc });
    t.after(() => g.chiudi());
    g.aggiorna(BASE,1);
    const mostra = (azione,dati) => g.ricevi(proc,{ tipo: 'cu-hud',version: 1,id: 'a'.repeat(36),azione,dati });
    await mostra('prepara',{});
    const stato = { version: 1, revision: 1, phase: 'working', punto: { x: 4, y: 7 }, t0: 2, durata: 500,
      finestra: { x: 0, y: 0, w: 1080, h: 700 }, bersaglio: { x: 3, y: 3, w: 5, h: 6 } };
    const vecchio = mostra('stato',stato);
    const nuovo = mostra('stato',{ ...stato,revision: 2,phase });
    assert.equal(segni.at(-1)?.phase,phase);
    blocco.resolve({ displayId: 1 });
    await nuovo;
    prima.resolve({ displayId: 1 });
    await vecchio;
    assert.equal(segni.length,2);
    assert.ok(segni.every(s => s.phase === phase && !s.punto && !s.bersaglio && !s.durata && !s.t0));
  });
}
test('CU-STEER-02s · la ricevuta evita il bersaglio come Passi, la carta di recupero resta centrale',() => {
  const { screen } = finti({}).dipendenze;
  const g = s => calcolaGeometria(screen,null,s).bounds;
  assert.notEqual(g({}).x,g({ receipt: { text: 'ok' } }).x);
  assert.deepEqual(g({ passi: true }),g({ receipt: { text: 'ok' } }));
  assert.deepEqual(g({ espansa: true }),g({ espansa: true, receipt: { text: 'ok' } }));
});

test('CU-REC-09c · lo stato di lavoro obsoleto non riaccende il segno fermo',async t => {
  const proc = { connected:true,send() {} }, segni = [];
  const bolla = { modalitaHud() {}, aggiorna:async () => {},preparaHud:async () => true,
    misuraHud:() => ({ ok:true }),statoHud:async () => ({ displayId:1 }) };
  const g = creaGuscioHud({ bolla,segno:{ modalitaHud() {},aggiorna:async () => {},postaHud:s => segni.push(s) },
    abilitato:p => p === proc });
  t.after(() => g.chiudi());
  g.aggiorna(BASE,1);
  const mostra = (azione,dati) => g.ricevi(proc,{ tipo:'cu-hud',version:1,id:'a'.repeat(36),azione,dati });
  await mostra('prepara',{});
  const dati = { version:1,sessionId:'s',runId:'r',toolCallId:'t',liveSteering:true };
  await mostra('stato',{ ...dati,phase:'recovery',revision:7 });
  await mostra('stato',{ ...dati,phase:'working',revision:6,punto:{ x:50,y:30 } });
  assert.equal(segni.at(-1).phase,'recovery');
  assert.ok(!segni.at(-1).punto);
});
