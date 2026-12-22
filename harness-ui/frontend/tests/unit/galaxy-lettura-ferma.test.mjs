/*
 * Galaxy V2, giro 3 (giudice 18/12 12:33): col movimento ridotto e sessioni vive, a vista ferma, il ciclo deve stare a 0 fotogrammi anche
 * con le letture periodiche dell'elenco (ogni 2 s se qualcosa lavora). Misura dal vivo del giro 3 prima della cura: 1,7 rAF e 0,7 disegni al
 * secondo, perché `aggiorna()` rifaceva il DOM (`rendiTutto`) e chiedeva un disegno a ogni lettura anche con gli stessi dati.
 * Contratto: una lettura con la stessa chiave non rifà niente; un cambio vero fa UN disegno (col cielo fisso solo se cambia la firma dei dati);
 * il minuto dell'orologio conta (le scritte «da 14 min»). Orologio e pianificatore finti; nessun DOM.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CicloGalaxy } from '../../src/features/galaxy/ciclo.ts';
import { costruisciModello } from '../../src/features/galaxy/modello.ts';
import { chiaveDellaLettura, decidiLettura } from '../../src/features/galaxy/vista.ts';

const T0 = Date.parse('2026-12-18T12:00:01Z');
const INGRESSI = { chiaveDi: (s) => s.k, tokenDi: (s) => s.tok ?? null };
/** 4 al lavoro, 1 che chiede, 6 finite, in tre progetti: righe nuove a ogni lettura, come l'elenco vero (chi lavora ha l'ultimo evento nuovo a ogni lettura). */
function righe(cambi = {}, eventoAlle = T0 - 5_000) {
  const base = [];
  for (let i = 0; i < 11; i += 1) {
    const k = i < 4 ? 'vivo' : i === 4 ? 'attesa' : 'successo';
    base.push({ sessionId: `s${i}`, nome: `Sessione ${i}`, progetto: ['Tesi', 'Ricette', 'Negozio'][i % 3], k, tok: 1000 * (i + 1),
      avviataAlle: new Date(T0 - 3_600_000).toISOString(), inizioGiroAlle: new Date(T0 - 60_000).toISOString(), ultimoEventoAlle: k === 'vivo' ? eventoAlle : T0 - 5_000,
      inAttesaApprovazioneDalle: k === 'attesa' ? T0 - 840_000 : null, ...(cambi[`s${i}`] ?? {}) });
  }
  return base;
}
function schermo(hz) {
  let t = 1000; let prossimo = 1; let richieste = 0; const coda = new Map();
  return {
    pianificatore: { richiedi: (f) => { richieste += 1; const id = prossimo; prossimo += 1; coda.set(id, f); return id; }, annulla: (id) => coda.delete(id), adesso: () => t },
    avanti(ms, passo = 1000 / hz) { const fine = t + ms; while (t + passo <= fine + 1e-9) { t += passo; const cb = [...coda.values()]; coda.clear(); for (const f of cb) f(t); } t = fine; },
    get richieste() { return richieste; }, get coda() { return coda.size; },
  };
}
const POSTO = { area: { x0: 0, y0: 60, x1: 1500, y1: 1000 }, W: 1920, H: 1080 };
function firma(m) { return m.sistemi.map((s) => `${s.chiave}:${s.corpi.map((c) => `${c.id}/${c.stato}/${c.token ?? ''}`).join(',')}`).join(';'); }
/** La vista in piccolo: legge, decide, ridisegna come `aggiorna()`. */
function vistaFinta() {
  const s = schermo(60); const c = new CicloGalaxy({ pianificatore: s.pianificatore, vivo: () => true, disegna: () => {}, fps: () => 12 });
  c.impostaMovimento('ridotto'); let prima = { chiave: '', firma: '' }; const fatti = { rendi: 0, fondi: 0 };
  const leggi = (dati, adesso) => {
    const m = costruisciModello(dati, INGRESSI, { adesso }); const ora = { chiave: chiaveDellaLettura(m, adesso, POSTO), firma: firma(m) };
    const d = decidiLettura(prima, ora); prima = ora; if (d.rendi) { fatti.rendi += 1; if (d.fondo) fatti.fondi += 1; c.ridisegna(d.fondo); }
  };
  return { s, c, leggi, fatti };
}

test('GALAXY-LETTURA-01 ridotto, sessioni vive, vista ferma: letture ogni 2 s con gli stessi dati = 0 rAF e 0 disegni in 5 s', () => {
  const v = vistaFinta(); v.leggi(righe(), T0); v.s.avanti(200);
  const r0 = v.s.richieste, d0 = v.c.disegni; assert.equal(d0, 1, 'la prima lettura disegna');
  for (let k = 1; k <= 2; k += 1) { v.s.avanti(2000); v.leggi(righe({}, T0 + k * 2000 - 500), T0 + k * 2000); }
  v.s.avanti(1000);
  assert.equal(v.s.richieste - r0, 0, `rAF in 5 s a vista ferma: ${v.s.richieste - r0}`);
  assert.equal(v.c.disegni - d0, 0, `disegni in 5 s: ${v.c.disegni - d0}`); assert.equal(v.s.coda, 0);
});

test('GALAXY-LETTURA-02 un cambio vero di stato fa UN solo disegno, col cielo fisso; poi si torna a dormire', () => {
  const v = vistaFinta(); v.leggi(righe(), T0); v.s.avanti(200); const d0 = v.c.disegni; const f0 = v.fatti.fondi;
  v.leggi(righe({ s1: { k: 'attesa', inAttesaApprovazioneDalle: T0 } }), T0 + 2000); v.s.avanti(2000);
  assert.equal(v.c.disegni - d0, 1, 'un cambio, un disegno'); assert.equal(v.fatti.fondi - f0, 1, 'la firma è cambiata: anche il cielo fisso');
  v.leggi(righe({ s1: { k: 'attesa', inAttesaApprovazioneDalle: T0 } }), T0 + 4000); v.s.avanti(1000);
  assert.equal(v.c.disegni - d0, 1, 'la lettura dopo, uguale, non rifà niente'); assert.equal(v.s.coda, 0);
});

test('GALAXY-LETTURA-03 un nome nuovo rifà la vista ma non il cielo fisso; il minuto nuovo rifà le scritte «da N min»; il posto conta', () => {
  const m = (d, t = T0) => costruisciModello(d, INGRESSI, { adesso: t });
  const k = (d, t = T0, p = POSTO) => chiaveDellaLettura(m(d, t), t, p);
  assert.equal(k(righe()), k(righe(), T0 + 50_000), 'stesso minuto, stessi dati: stessa chiave');
  assert.notEqual(k(righe()), k(righe({ s2: { nome: 'Titolo vero' } })), 'il titolo si vede: chiave nuova');
  assert.notEqual(k(righe()), k(righe(), T0 + 60_000), 'il minuto dopo: chiave nuova');
  assert.notEqual(k(righe()), k(righe(), T0, { ...POSTO, area: { ...POSTO.area, x1: 1200 } }), 'l\'area cambia: chiave nuova');
  const d = decidiLettura({ chiave: 'a', firma: 'f' }, { chiave: 'b', firma: 'f' }); assert.deepEqual(d, { rendi: true, fondo: false });
  assert.deepEqual(decidiLettura({ chiave: 'a', firma: 'f' }, { chiave: 'a', firma: 'f' }), { rendi: false, fondo: false });
});

test('GALAXY-LETTURA-04 la vista usa la decisione: niente rendiTutto né ridisegna con la stessa chiave; l\'errore dell\'elenco forza la lettura dopo', () => {
  const src = readFileSync(new URL('../../src/features/galaxy/vista.ts', import.meta.url), 'utf8');
  const corpo = src.slice(src.indexOf('  aggiorna(): void {'), src.indexOf('  private ultimaFirmaDati'));
  assert.match(corpo, /decidiLettura\(/, 'aggiorna decide');
  assert.match(corpo, /if \(!d\.rendi\) return;[\s\S]*this\.rendiTutto\(\);[\s\S]*this\.ridisegna\(d\.fondo\)/, 'stessa chiave: esce prima del DOM e del disegno');
  assert.match(src, /erroreElenco\(dalle: string\): void \{[^\n]*this\.ultimaChiave = ''/, 'dopo un errore la lettura buona si rifà sempre');
});
