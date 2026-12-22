/*
 * Galaxy V2, cura del moto ridotto dopo la prova da utente del 17/12 (difetto 8, MEDIO): `impostaMovimento` non aveva chiamanti, quindi col
 * moto ridotto le orbite giravano lo stesso. Contratto: il bozzetto approvato (`MQ`, `calmaOra` :3004-3006, `applicaCalma` :3120, `ciclo` :2851,
 * vRidotto «dissolvenze» di serie): col ridotto il moto si ferma (fattore 0), restano le dissolvenze lente, la camera salta; la preferenza si legge
 * all'avvio e a ogni cambio, a vista aperta; vale anche «Riduci movimento» di TALOS (classe `reduce-motion` del corpo).
 * Orologio e matchMedia finti; nessun DOM.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CicloGalaxy, seguiMotoRidotto } from '../../src/features/galaxy/ciclo.ts';

function schermo(hz) {
  let t = 1000; let prossimo = 1; const coda = new Map();
  return {
    pianificatore: { richiedi: (f) => { const id = prossimo; prossimo += 1; coda.set(id, f); return id; }, annulla: (id) => coda.delete(id), adesso: () => t },
    avanti(ms, passo = 1000 / hz) { const fine = t + ms; while (t + passo <= fine + 1e-9) { t += passo; const cb = [...coda.values()]; coda.clear(); for (const f of cb) f(t); } t = fine; },
    get coda() { return coda.size; },
  };
}
/** Un matchMedia finto: `matches` si cambia a mano e `cambia()` avvisa chi ascolta «change», come il browser. */
function mediaFinto(matches) {
  const chi = new Set();
  return { matches, addEventListener: (tipo, f) => { if (tipo === 'change') chi.add(f); }, cambia(v) { this.matches = v; for (const f of chi) f(); }, get ascoltatori() { return chi.size; } };
}
function montato(hz, { vivo = true, ridotto = false, classe = false } = {}) {
  const s = schermo(hz); const stato = { vivo }; const mq = mediaFinto(ridotto); const corpo = { classe, avvisa: null };
  const c = new CicloGalaxy({ pianificatore: s.pianificatore, vivo: () => stato.vivo, disegna: () => {} });
  const applicati = [];
  const rileggi = seguiMotoRidotto(() => mq.matches || corpo.classe, (m) => { applicati.push(m); c.impostaMovimento(m); },
    [(f) => mq.addEventListener('change', f), (f) => { corpo.avvisa = f; }]);
  return { s, c, stato, mq, corpo, applicati, rileggi };
}

test('GALAXY-RIDOTTO-01 preferenza ridotta all\'avvio: con una sessione al lavoro né le orbite né le dissolvenze si muovono (giro 3)', () => {
  const r = montato(60, { ridotto: true }); r.c.ridisegna(); r.s.avanti(2000);
  assert.deepEqual(r.applicati, ['ridotto']); assert.equal(r.c.tMoto, 0, 'il moto è fermo dal primo fotogramma');
  assert.equal(r.c.tDissolvenze, 0, `dissolvenze ${r.c.tDissolvenze}`);
});

test('GALAXY-RIDOTTO-02 il cambio della preferenza a vista aperta ha effetto subito, nei due sensi', () => {
  const r = montato(60); r.c.ridisegna(); r.s.avanti(1000); const prima = r.c.tMoto; assert.ok(prima > 0.95, `normale ${prima}`);
  r.mq.cambia(true); const d0 = r.c.disegni; r.s.avanti(20); assert.ok(r.c.disegni > d0, 'il cambio ridisegna subito');
  r.s.avanti(1000); assert.ok(r.c.tMoto - prima < 0.02, `ridotto dopo il cambio: ${r.c.tMoto - prima}`);
  r.mq.cambia(false); const fermo = r.c.tMoto; r.s.avanti(1000); assert.ok(r.c.tMoto - fermo > 0.95, 'torna normale');
  assert.deepEqual(r.applicati, ['normale', 'ridotto', 'normale']);
});

test('GALAXY-RIDOTTO-03 «Riduci movimento» di TALOS (classe del corpo) vale come la preferenza del sistema', () => {
  const r = montato(60); r.c.ridisegna(); r.s.avanti(500);
  r.corpo.classe = true; r.corpo.avvisa(); const t = r.c.tMoto; r.s.avanti(1000); assert.ok(r.c.tMoto - t < 0.02, 'fermo con la classe');
  r.corpo.avvisa(); assert.deepEqual(r.applicati, ['normale', 'ridotto'], 'un avviso senza cambio non rifà niente');
});

test('GALAXY-RIDOTTO-04 ridotto a riposo: nessun fotogramma in coda; un cambio di stato fa UN solo ridisegno, poi dorme', () => {
  const r = montato(60, { vivo: false, ridotto: true }); r.s.avanti(1000); r.c.ridisegna(); r.s.avanti(100);
  const d = r.c.disegni; assert.ok(d >= 1, 'il cambio di stato si vede'); assert.equal(r.s.coda, 0, 'niente in coda'); assert.equal(r.c.inCoda, false);
  r.c.ridisegna(); r.s.avanti(2000); assert.equal(r.c.disegni, d + 1, 'un cambio, un disegno'); assert.equal(r.s.coda, 0);
});

test('GALAXY-RIDOTTO-05 senza preferenza tutto come prima: il moto a velocità piena a 60 e a 144 Hz', () => {
  for (const hz of [60, 144]) { const r = montato(hz); r.c.ridisegna(); r.s.avanti(2000); assert.ok(Math.abs(r.c.tMoto - 2) < 0.05, `${hz} Hz: ${r.c.tMoto}`); assert.deepEqual(r.applicati, ['normale']); }
});

test('GALAXY-RIDOTTO-06 la vista collega la preferenza (sistema e TALOS) al ciclo, e l\'app passa «Riduci movimento»', () => {
  const vista = readFileSync(new URL('../../src/features/galaxy/vista.ts', import.meta.url), 'utf8');
  assert.match(vista, /seguiMotoRidotto\(/, 'la vista segue la preferenza');
  assert.match(vista, /matchMedia\?\.\('\(prefers-reduced-motion: reduce\)'\)[^;]*addEventListener\?\.\('change'/, 'ascolta il cambio del sistema');
  assert.match(vista, /MutationObserver[\s\S]{0,200}attributeFilter: \['class'\]/, 'ascolta il cambio di «Riduci movimento»');
  assert.match(vista, /this\.ciclo\.impostaMovimento\(m\)/, 'il ciclo riceve il movimento');
  const app = readFileSync(new URL('../../src/legacy/app.js', import.meta.url), 'utf8');
  const riga = app.split('\n').find((l) => l.includes('impostazioni: () => leggiImpostazioniGalaxy') || false) ?? '';
  assert.ok(riga, 'le porte della Galaxy ci sono');
  assert.match(app, /calma: \(\) => window\.matchMedia\?\.\('\(prefers-reduced-motion: reduce\)'\)\.matches === true \|\| document\.body\.classList\.contains\('reduce-motion'\)/, 'la Galaxy legge anche «Riduci movimento»');
});

/* Giro 3 (giudice 18/12 10:16, misura dal vivo del giro 2: ridotto con sessioni vive = 60 fotogrammi e 12 disegni al secondo a vista ferma, CPU 36-37%
   contro 44% del normale): col movimento ridotto anche le dissolvenze si fermano e il ciclo DORME fra un cambio di stato e l'altro, come a riposo;
   il respiro lento resta solo col movimento normale (Hermes `star-map.tsx:406-411`: il ciclo finisce quando non c'è più niente da muovere). */
test('GALAXY-RIDOTTO-07 ridotto con sessioni vive, vista ferma: 0 fotogrammi e 0 disegni in 5 s, dissolvenze ferme; un cambio = un disegno', () => {
  const r = montato(60, { vivo: true, ridotto: true }); r.c.ridisegna(); r.s.avanti(100);
  const d = r.c.disegni; const t = r.c.tDissolvenze; assert.ok(d >= 1, 'il primo disegno arriva');
  r.s.avanti(5000);
  assert.equal(r.c.disegni - d, 0, `disegni a vista ferma in 5 s: ${r.c.disegni - d}`); assert.equal(r.s.coda, 0, 'niente in coda'); assert.equal(r.c.inCoda, false);
  assert.equal(r.c.tDissolvenze, t, 'le dissolvenze sono ferme');
  r.c.ridisegna(); r.s.avanti(2000); assert.equal(r.c.disegni, d + 1, 'un cambio di stato, un disegno, poi dorme'); assert.equal(r.s.coda, 0);
  const n = montato(60, { vivo: true }); n.c.ridisegna(); n.s.avanti(2000);
  assert.ok(n.c.disegni >= 50 && n.c.tDissolvenze > 1.9, `normale: il respiro resta (${n.c.disegni} disegni, ${n.c.tDissolvenze.toFixed(2)} s)`);
  const v = montato(60, { vivo: true, ridotto: true }); v.c.ridisegna(); v.s.avanti(100); const dv = v.c.disegni;
  v.mq.cambia(false); v.s.avanti(1000); assert.ok(v.c.disegni - dv >= 25, 'tolto il ridotto il ciclo si risveglia da solo');
});
