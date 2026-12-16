/*
 * Galaxy V2, interruttore UNICO (giudice v3308; L10-A, A2): la fonte di verità è il server, e il client la legge dal Doctor (`labs.galaxyV2`),
 * non più dalla rotta della storia. La chiave delle Labs dice solo che la persona chiede la Galaxy; la voce delle Labs del Doctor dice lo
 * stato del server a chi la chiede, e a chi non la chiede resta quella di oggi parola per parola.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import * as interruttore from '../../src/features/galaxy/interruttore.ts';
const { galaxyDalDoctor } = interruttore;
import { controlliDoctor } from '../../src/components/doctor.js';

const memoria = (v) => { const m = new Map(v ? [['talos.labs.galaxyV2', '1']] : []); return { getItem: (k) => m.get(k) ?? null, setItem: (k, x) => m.set(k, String(x)), removeItem: (k) => m.delete(k) }; };
const conMemoria = (v, f) => { const prima = Object.getOwnPropertyDescriptor(globalThis, 'localStorage'); Object.defineProperty(globalThis, 'localStorage', { value: memoria(v), configurable: true });
  try { return f(); } finally { if (prima) Object.defineProperty(globalThis, 'localStorage', prima); else delete globalThis.localStorage; } };
const base = { chiaveApi: true, shell: 'desktop', git: true, naviga: true };
const labs = (r) => controlliDoctor({ ...base, ...r }).find((v) => v.id === 'labs').riga;

test('GALAXY-SW-01 il Doctor decide: labs.galaxyV2 true = accesa, false = spenta, assente o guasto = ignota', async () => {
  assert.equal(typeof galaxyDalDoctor, 'function');
  assert.equal(await galaxyDalDoctor(async () => ({ labs: { accesi: [], galaxyV2: true } })), 'accesa');
  assert.equal(await galaxyDalDoctor(async () => ({ labs: { accesi: ['x'], galaxyV2: false } })), 'spenta');
  assert.equal(await galaxyDalDoctor(async () => ({ labs: { accesi: [] } })), 'ignota', 'un server che non lo dice: niente si inventa');
  assert.equal(await galaxyDalDoctor(async () => ({ labs: { galaxyV2: 'true' } })), 'ignota', 'solo un vero booleano conta');
  assert.equal(await galaxyDalDoctor(async () => null), 'ignota');
  assert.equal(await galaxyDalDoctor(async () => { throw Object.assign(new Error('x'), { code: 'NETWORK', status: 0 }); }), 'ignota');
  assert.equal(await galaxyDalDoctor(async () => { throw Object.assign(new Error('x'), { code: 'NOT_FOUND', status: 404 }); }), 'ignota', 'il Doctor c è sempre: un 404 non dice spenta');
});

test('GALAXY-SW-03 un interruttore solo: il client non ha più una costante sua né la lettura dalla rotta della storia', () => {
  assert.equal('GALAXY_V2_DI_SERIE' in interruttore, false);
  assert.equal('galaxyDalServer' in interruttore, false);
  assert.equal(interruttore.galaxyV2Accesa({ storage: null, search: '', diSerie: true }), false, 'nessuna via di serie nel client');
});

const risposte = (...r) => { const f = async () => { f.volte += 1; const x = r[Math.min(f.volte - 1, r.length - 1)]; if (x instanceof Error) throw x; return x; }; f.volte = 0; return f; };
const attese = () => { const a = async (ms) => { a.ms.push(ms); }; a.ms = []; return a; };
const su = (v) => ({ labs: { galaxyV2: v } });

test('L10B-M1-01 rossa: «ignota» non lascia la vista muta, si riprova con attesa crescente e un tetto di 3 domande', async () => {
  const { galaxyConTetto } = interruttore;
  assert.equal(typeof galaxyConTetto, 'function');
  let chiedi = risposte(su(undefined), new Error('rete'), su(true)); let attendi = attese();
  assert.equal(await galaxyConTetto(chiedi, { attendi }), 'accesa');
  assert.equal(chiedi.volte, 3); assert.deepEqual(attendi.ms, [2000, 4000], 'attesa crescente fra una domanda e l altra');
  chiedi = risposte(null); attendi = attese();
  assert.equal(await galaxyConTetto(chiedi, { attendi }), 'ignota');
  assert.equal(chiedi.volte, 3, 'mai oltre il tetto'); assert.equal(attendi.ms.length, 2, 'niente attesa dopo l ultima');
  for (const [v, atteso] of [[false, 'spenta'], [true, 'accesa']]) {
    chiedi = risposte(su(v)); attendi = attese();
    assert.equal(await galaxyConTetto(chiedi, { attendi }), atteso);
    assert.equal(chiedi.volte, 1, 'una risposta vera non si richiede'); assert.equal(attendi.ms.length, 0);
  }
});

test('L10B-M2-01 rossa: un solo interruttore vero, se il server dice accesa la vista compare anche a chi non l ha chiesta', () => {
  const { decidiGalaxy } = interruttore;
  assert.equal(typeof decidiGalaxy, 'function');
  assert.equal(decidiGalaxy('accesa', false), 'monta');
  assert.equal(decidiGalaxy('accesa', true), 'monta');
  assert.equal(decidiGalaxy('spenta', true), 'avvisa', 'chi la chiede sa perché non compare');
  assert.equal(decidiGalaxy('spenta', false), 'niente', 'chi non la chiede non vede avvisi');
  assert.equal(decidiGalaxy('ignota', true), 'niente');
  assert.equal(decidiGalaxy('ignota', false), 'niente');
});

test('GALAXY-SW-02 la voce delle Labs dice lo stato del server a chi chiede la Galaxy; a chi non la chiede resta quella di oggi', () => {
  const oggi = labs({ labs: { accesi: [] } });
  assert.equal(conMemoria(false, () => labs({ labs: { accesi: [], galaxyV2: false } })), oggi, 'senza la chiave: identica');
  assert.equal(conMemoria(false, () => labs({ labs: { accesi: [], galaxyV2: true } })), oggi, 'senza la chiave: identica anche a server acceso');
  assert.match(conMemoria(true, () => labs({ labs: { accesi: [], galaxyV2: false } })), /La Galaxy non è disponibile in questa versione\.$/u);
  assert.match(conMemoria(true, () => labs({ labs: { accesi: [], galaxyV2: true } })), /Galaxy: attiva\.$/u);
  assert.equal(conMemoria(true, () => labs({ labs: { accesi: [] } })), oggi, 'un server che non lo dice: niente si inventa');
});
