/*
 * Galaxy V2, lotto 8 (forma FORMA-GALAXY-V2-CODICE-027-2026-12-06, L8; elenco giudice L8-L10 dell'11/12): «Minimal di serie sui PC deboli».
 * Prove ROSSE prima del codice: la funzione di decisione è pura e si prova con dati finti, un caso per ramo (composizione software, GPU con la
 * sonda sotto la SOGLIA, GPU con la sonda sopra, la scelta della persona Rich, la scelta Minimal, la sonda fallita o assente, il guscio assente
 * come nel browser). Poi la mediana e il p95 della sonda, la raccolta di 2 s, la composizione letta dal guscio e la memoria che la tiene.
 * Concorrenti: opencode sceglie da sé la versione leggera della sua scena 3D (`arcade3d.tsx:254-257`: senza webgl2 si ripiega, «lite» con
 * poca memoria o pochi core); qui la persona vede la scelta e vince sempre.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EVENTO_GPU, RaccoltaSonda, SOGLIA_SONDA_MS, SONDA_MS, automaticoValido, composizioneDi, decidiAutomatico, disegnoDaUsare, leggiComposizione, misuraSonda,
} from '../../src/features/galaxy/capacita.ts';
import { CHIAVE_IMPOSTAZIONI, leggiImpostazioniGalaxy, salvaImpostazioniGalaxy } from '../../src/features/galaxy/impostazioni.ts';

const sonda = (mediana, p95 = mediana * 2, fotogrammi = 30) => ({ mediana, p95, fotogrammi });
const sotto = sonda(SOGLIA_SONDA_MS - 1);
const sopra = sonda(SOGLIA_SONDA_MS + 1);
const memoria = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) }; };

/* ---------- la decisione, un caso per ramo ---------- */
test('GALAXY-L8-01 composizione software: Minimal di serie, con o senza sonda, anche se la sonda è veloce', () => {
  assert.deepEqual(decidiAutomatico('software', sotto), { disegno: 'minimal', motivo: 'software' });
  assert.deepEqual(decidiAutomatico('software', null), { disegno: 'minimal', motivo: 'software' });
  assert.deepEqual(decidiAutomatico('software', sopra), { disegno: 'minimal', motivo: 'software' });
});

test('GALAXY-L8-02 GPU e sonda sotto la SOGLIA: Dettagliato; sulla SOGLIA esatta resta Dettagliato (solo «supera» porta a Minimal)', () => {
  assert.deepEqual(decidiAutomatico('gpu', sotto), { disegno: 'rich', motivo: 'veloce' });
  assert.deepEqual(decidiAutomatico('gpu', sonda(SOGLIA_SONDA_MS)), { disegno: 'rich', motivo: 'veloce' });
  assert.deepEqual(decidiAutomatico('gpu', sonda(0)), { disegno: 'rich', motivo: 'veloce' });
});

test('GALAXY-L8-03 GPU e sonda sopra la SOGLIA: Minimal; conta la mediana, non il p95', () => {
  assert.deepEqual(decidiAutomatico('gpu', sopra), { disegno: 'minimal', motivo: 'lento' });
  assert.deepEqual(decidiAutomatico('gpu', sonda(SOGLIA_SONDA_MS + 0.01)), { disegno: 'minimal', motivo: 'lento' });
  assert.deepEqual(decidiAutomatico('gpu', sonda(SOGLIA_SONDA_MS - 1, 500)), { disegno: 'rich', motivo: 'veloce' }, 'un fotogramma lento non decide');
  assert.deepEqual(decidiAutomatico('gpu', sonda(20), 25), { disegno: 'rich', motivo: 'veloce' }, 'la soglia passata vince su quella di serie');
  assert.deepEqual(decidiAutomatico('gpu', sonda(20), 15), { disegno: 'minimal', motivo: 'lento' });
});

test('GALAXY-L8-04 la scelta della persona Dettagliato vince sempre, anche su un PC che Automatico manderebbe in Minimal', () => {
  assert.equal(disegnoDaUsare('rich', decidiAutomatico('software', sopra)), 'rich');
  assert.equal(disegnoDaUsare('rich', { disegno: 'minimal' }), 'rich');
  assert.equal(disegnoDaUsare('rich', null), 'rich');
});

test('GALAXY-L8-05 la scelta della persona Minimal vince sempre, anche su un PC veloce', () => {
  assert.equal(disegnoDaUsare('minimal', decidiAutomatico('gpu', sotto)), 'minimal');
  assert.equal(disegnoDaUsare('minimal', { disegno: 'rich' }), 'minimal');
  assert.equal(disegnoDaUsare('minimal', undefined), 'minimal');
});

test('GALAXY-L8-06 sonda fallita o assente: con la GPU resta Dettagliato (oggi Automatico è Dettagliato), mai Minimal per un dato che manca', () => {
  assert.deepEqual(decidiAutomatico('gpu', null), { disegno: 'rich', motivo: 'senza-misura' });
  assert.deepEqual(decidiAutomatico('gpu', undefined), { disegno: 'rich', motivo: 'senza-misura' });
  assert.deepEqual(decidiAutomatico('gpu', misuraSonda([])), { disegno: 'rich', motivo: 'senza-misura' });
  assert.deepEqual(decidiAutomatico('gpu', { mediana: Number.NaN, p95: 1, fotogrammi: 3 }), { disegno: 'rich', motivo: 'senza-misura' }, 'una sonda rotta non conta');
  assert.deepEqual(decidiAutomatico('gpu', { mediana: -4, p95: 1, fotogrammi: 3 }), { disegno: 'rich', motivo: 'senza-misura' });
  /* Automatico senza decisione salvata (prima apertura, sonda in corso): Dettagliato */
  assert.equal(disegnoDaUsare('auto', null), 'rich'); assert.equal(disegnoDaUsare('auto', undefined), 'rich');
  assert.equal(disegnoDaUsare('auto', { disegno: 'minimal' }), 'minimal'); assert.equal(disegnoDaUsare('auto', { disegno: 'rich' }), 'rich');
});

test('GALAXY-L8-07 guscio assente come nel browser: composizione «ignota», decide solo la sonda', () => {
  assert.equal(leggiComposizione({}), 'ignota'); assert.equal(leggiComposizione(undefined), 'ignota'); assert.equal(leggiComposizione(null), 'ignota');
  assert.deepEqual(decidiAutomatico(leggiComposizione({}), sotto), { disegno: 'rich', motivo: 'veloce' });
  assert.deepEqual(decidiAutomatico(leggiComposizione({}), sopra), { disegno: 'minimal', motivo: 'lento' });
  assert.deepEqual(decidiAutomatico('ignota', null), { disegno: 'rich', motivo: 'senza-misura' });
});

/* ---------- la composizione letta dal guscio (app.getGPUFeatureStatus().gpu_compositing) ---------- */
test('GALAXY-L8-08 composizioneDi: i valori di Chromium per gpu_compositing, il resto è ignoto', () => {
  for (const v of ['enabled', 'enabled_on', 'enabled_force', 'enabled_force_on', 'enabled_readback']) assert.equal(composizioneDi({ gpu_compositing: v }), 'gpu', v);
  for (const v of ['disabled_software', 'disabled_off', 'disabled_off_ok', 'unavailable_software', 'unavailable_off', 'unavailable_off_ok']) assert.equal(composizioneDi({ gpu_compositing: v }), 'software', v);
  for (const v of [undefined, null, 'qualcosa', '', 7, { gpu_compositing: 'enabled' }]) assert.equal(composizioneDi({ gpu_compositing: v }), 'ignota', String(v));
  for (const v of [null, undefined, 'enabled', 3, []]) assert.equal(composizioneDi(v), 'ignota', String(v));
  assert.equal(leggiComposizione({ __talosGpu: { gpu_compositing: 'disabled_software' } }), 'software');
  assert.equal(leggiComposizione({ __talosGpu: { gpu_compositing: 'enabled' } }), 'gpu');
  assert.equal(EVENTO_GPU, 'talos:gpu');
});

/* ---------- la sonda: mediana e p95 dei ms di disegno, 2 s una volta ---------- */
test('GALAXY-L8-09 misuraSonda: mediana e p95 (rango più vicino), scarta i tempi non validi, null senza tempi', () => {
  assert.deepEqual(misuraSonda([5]), { mediana: 5, p95: 5, fotogrammi: 1 });
  assert.deepEqual(misuraSonda([4, 1, 3, 2]), { mediana: 2.5, p95: 4, fotogrammi: 4 });
  assert.deepEqual(misuraSonda([9, 1, 5]), { mediana: 5, p95: 9, fotogrammi: 3 });
  const venti = Array.from({ length: 20 }, (_, i) => i + 1); /* 1..20: p95 = il 19° */
  assert.deepEqual(misuraSonda(venti), { mediana: 10.5, p95: 19, fotogrammi: 20 });
  const cento = Array.from({ length: 100 }, (_, i) => 100 - i); /* disordinati */
  assert.deepEqual(misuraSonda(cento), { mediana: 50.5, p95: 95, fotogrammi: 100 });
  assert.deepEqual(misuraSonda([3, Number.NaN, -1, Infinity, 'x', 7]), { mediana: 5, p95: 7, fotogrammi: 2 });
  assert.equal(misuraSonda([]), null); assert.equal(misuraSonda([Number.NaN]), null); assert.equal(misuraSonda(null), null);
});

test('GALAXY-L8-10 RaccoltaSonda: 2 s dal primo fotogramma misurato, poi finita; azzerata non tiene niente', () => {
  assert.equal(SONDA_MS, 2000);
  const r = new RaccoltaSonda();
  assert.equal(r.risultato, null);
  assert.equal(r.registra(1000, 8), false); assert.equal(r.registra(1500, 10), false); assert.equal(r.registra(2999, 12), false);
  assert.equal(r.registra(3000, 30), true, 'a 2000 ms dal primo è finita');
  assert.deepEqual(r.risultato, { mediana: 11, p95: 30, fotogrammi: 4 });
  r.azzera(); assert.equal(r.risultato, null);
  assert.equal(r.registra(5000, 4), false, 'dopo azzera il tempo riparte dal fotogramma nuovo');
  assert.equal(r.registra(6999, 4), false); assert.equal(r.registra(7000, 4), true);
  const corta = new RaccoltaSonda(100); assert.equal(corta.registra(0, 1), false); assert.equal(corta.registra(100, 1), true);
});

/* ---------- la memoria: la decisione si salva una volta, come le altre preferenze, e non si perde ---------- */
test('GALAXY-L8-11 la decisione automatica sta in talos.galaxy.v1, si valida, e un cambio d aspetto o d opzione non la cancella', () => {
  const s = memoria();
  assert.equal(leggiImpostazioniGalaxy(s).automatico, null, 'di serie nessuna decisione: la sonda non ha ancora girato');
  const a = { disegno: 'minimal', motivo: 'lento', composizione: 'gpu', sonda: sonda(20, 41, 29), soglia: SOGLIA_SONDA_MS, alle: 1765000000000 };
  salvaImpostazioniGalaxy(s, { ...leggiImpostazioniGalaxy(s), automatico: a });
  assert.deepEqual(leggiImpostazioniGalaxy(s).automatico, a);
  salvaImpostazioniGalaxy(s, { ...leggiImpostazioniGalaxy(s), aspetto: 'rich' });
  assert.deepEqual(leggiImpostazioniGalaxy(s).automatico, a, 'la scelta della persona non cancella la misura');
  const ora = leggiImpostazioniGalaxy(s); salvaImpostazioniGalaxy(s, { ...ora, opzioni: { ...ora.opzioni, grana: false } });
  assert.deepEqual(leggiImpostazioniGalaxy(s).automatico, a);
  assert.equal(leggiImpostazioniGalaxy(s).aspetto, 'rich');
  /* una decisione rotta torna «nessuna decisione», mai un Minimal inventato */
  for (const rotto of [{ ...a, disegno: 'grande' }, { ...a, motivo: 'boh' }, { ...a, composizione: 'x' }, 'minimal', 5, { ...a, sonda: { mediana: 'x' } }]) {
    s.setItem(CHIAVE_IMPOSTAZIONI, JSON.stringify({ aspetto: 'auto', automatico: rotto }));
    assert.equal(leggiImpostazioniGalaxy(s).automatico, null, JSON.stringify(rotto));
  }
  assert.deepEqual(automaticoValido({ ...a, sonda: null, motivo: 'software', composizione: 'software' }), { ...a, sonda: null, motivo: 'software', composizione: 'software' });
  assert.equal(automaticoValido(null), null);
});
