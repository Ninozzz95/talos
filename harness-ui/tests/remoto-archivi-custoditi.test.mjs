import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';
import { creaAdattatorePortachiaviInMemoria } from '../src/adattatore-keyring.mjs';
import { creaCartelleDeiDispositivi } from '../src/remoto/cartelle-dispositivi.mjs';
import { creaElencoDispositivi } from '../src/remoto/dispositivi.mjs';
import { creaRemoto } from '../src/remoto/index.mjs';
import { creaLettoreBloccate } from '../src/remoto/lettore-bloccate.mjs';
import { creaRotteRemoto } from '../src/remoto/rotte.mjs';

/*
 * 22/12/2026, riga 132 — gli archivi del remoto (telefoni, consensi, cartelle bloccate, impostazioni) sono file in chiaro: la shell in
 * Accesso pieno può scriverli. Si legge la versione approvata da TALOS, mai il file cambiato da fuori. Senza il modulo (la base di prima)
 * le prove girano coi file nudi e sono rosse.
 */
const modulo = await import('../src/remoto/archivi-custoditi.mjs');

function banco(t) {
  const dir = mkdtempSync(join(tmpdir(), 'talos-remoto-custodi-'));
  t.after(() => rimuoviCartellaDiProva(dir));
  const cartella = join(dir, 'remoto');
  mkdirSync(cartella, { recursive: true });
  const keyring = creaAdattatorePortachiaviInMemoria();
  const file = (n) => join(cartella, `${n}.json`);
  const avvisi = [];
  const avvii = [];
  /** Un processo di TALOS: ogni chiamata è un riavvio. */
  const avvia = ({ portachiavi = keyring } = {}) => {
    const archivi = modulo?.creaArchiviCustoditi({ cartella, portachiavi, avvisa: (azione, nomi) => avvisi.push([azione, ...nomi]), attendi: async () => {} }) ?? null;
    const fs = archivi ? { fs: archivi.fs } : {};
    const telefoni = creaElencoDispositivi({ file: file('telefoni'), ...fs });
    const cartelle = creaCartelleDeiDispositivi({ fileConsensi: file('consensi'), fileSegreto: join(cartella, 'segreto'), sessionRegistry: { elenca: () => [] }, ...fs });
    const remoto = creaRemoto({
      keyring, fileImpostazioni: file('impostazioni'), fileTelefoni: file('telefoni'), archivi,
      chiama: async () => ({ dati: null }), sessionRegistry: { esiste: () => false }, iscriviConRigiocata: () => () => {},
      caricaIroh: async () => ({}), nomePc: 'PC',
      avviaTrasporto: async ({ relay }) => { avvii.push(relay); return { id: 'pc-id', relayDiCasa: () => null, indirizziDiretti: () => [], ferma: async () => {} }; },
    });
    return { archivi, telefoni, cartelle, remoto, rotta: creaRotteRemoto({ remoto }) };
  };
  const cambia = (n, fn) => { const j = JSON.parse(readFileSync(file(n), 'utf8')); fn(j); writeFileSync(file(n), JSON.stringify(j)); };
  const messiDaParte = (n) => readdirSync(cartella).filter((x) => x.startsWith(`${n}.json.changed-`)).length;
  return { dir, cartella, keyring, file, avvisi, avvii, avvia, cambia, messiDaParte };
}
const falso = { id: 'falso-0001', endpointId: 'FALSO', nome: 'Telefono finto', piattaforma: 'android', collegatoAlle: 1, ultimaVoltaAlle: 1, revocatoAlle: null };
const entra = async (p, chi) => Boolean(await p.telefoni.ammesso(chi));

test('ARC-01 vivo: un telefono inventato e uno revocato rimesso non entrano; il file torna quello approvato e il cambio va da parte', async (t) => {
  const b = banco(t); const p = b.avvia();
  const vero = await p.telefoni.aggiungi({ endpointId: 'VERO', nome: 'Pixel' });
  const perso = await p.telefoni.aggiungi({ endpointId: 'PERSO', nome: 'Rubato' });
  await p.telefoni.revoca(perso.id);
  b.cambia('telefoni', (j) => { j.dispositivi.push(falso); j.dispositivi.find((v) => v.endpointId === 'PERSO').revocatoAlle = null; });
  assert.deepEqual([await entra(p, 'FALSO'), await entra(p, 'PERSO'), await entra(p, 'VERO')], [false, false, true]);
  const disco = readFileSync(b.file('telefoni'), 'utf8');
  assert.ok(!disco.includes('FALSO'), 'la versione approvata è di nuovo sul disco');
  assert.equal(b.messiDaParte('telefoni'), 1, 'il file cambiato è da parte, non perso');
  assert.deepEqual(b.avvisi, [['changed', 'telefoni.json']], 'una riga d’avviso, una volta');
  assert.ok(vero.id);
});

test('ARC-02 dopo il riavvio: nessun telefono del file cambiato entra, la domanda resta anche al riavvio dopo, «toglili» svuota', async (t) => {
  const b = banco(t); const p = b.avvia();
  const perso = await p.telefoni.aggiungi({ endpointId: 'PERSO', nome: 'Rubato' });
  await p.telefoni.revoca(perso.id);
  b.cambia('telefoni', (j) => { j.dispositivi.push(falso); j.dispositivi[0].revocatoAlle = null; });
  for (const giro of [1, 2]) {
    const q = b.avvia();
    assert.deepEqual([await entra(q, 'FALSO'), await entra(q, 'PERSO')], [false, false], `riavvio ${giro}`);
    assert.deepEqual((await q.remoto.stato()).cambiati.telefoni.map((x) => x.nome), ['Rubato', 'Telefono finto']);
    await assert.rejects(q.telefoni.aggiungi({ endpointId: 'NUOVO', nome: 'N' }), { code: 'REMOTE_DEVICES_UNREADABLE' }, 'prima si sceglie');
  }
  assert.ok(b.avvisi.some((a) => a[0] === 'start'), 'la persona lo sa anche fuori dalle Impostazioni');
  const q = b.avvia();
  assert.equal((await q.rotta({ method: 'POST', percorso: '/api/v1/remote/changed', corpo: { tieni: 'si' } })).stato, 400);
  const esito = await q.rotta({ method: 'POST', percorso: '/api/v1/remote/changed', corpo: { tieni: false } });
  assert.equal(esito.stato, 200);
  assert.equal((await q.remoto.stato()).cambiati, null);
  assert.deepEqual(await q.telefoni.elenca(), []);
  const r = b.avvia();
  assert.equal((await r.remoto.stato()).cambiati, null, 'la scelta resta');
  assert.equal(await entra(r, 'FALSO'), false);
});

test('ARC-03 dopo il riavvio «tienili» approva i telefoni VISTI nella domanda: se il file cambia ancora rifiuta e richiede', async (t) => {
  const b = banco(t); const p = b.avvia();
  await p.telefoni.aggiungi({ endpointId: 'VERO', nome: 'Pixel' });
  b.cambia('telefoni', (j) => { j.dispositivi[0].nome = 'Pixel di Nino'; });
  const q = b.avvia();
  const { visto, telefoni } = (await q.remoto.stato()).cambiati;
  assert.deepEqual(telefoni.map((x) => x.nome), ['Pixel di Nino']);
  const scegli = (corpo) => q.rotta({ method: 'POST', percorso: '/api/v1/remote/changed', corpo });
  b.cambia('telefoni', (j) => { j.dispositivi.push(falso); });
  const no = await scegli({ tieni: true, visto });
  assert.deepEqual([no.stato, no.errore?.code], [409, 'REMOTE_DEVICES_CHANGED_AGAIN']);
  assert.equal((await scegli({ tieni: true })).stato, 409, 'senza il segno di ciò che si è visto non si tiene niente');
  assert.equal((await scegli({ tieni: true, visto: 1 })).stato, 400);
  assert.deepEqual([await entra(q, 'VERO'), await entra(q, 'FALSO')], [false, false], 'il rifiuto non approva niente');
  b.cambia('telefoni', (j) => { j.dispositivi.pop(); });
  const nuova = (await q.remoto.stato()).cambiati;
  assert.deepEqual(nuova.telefoni.map((x) => x.nome), ['Pixel di Nino'], 'la domanda segue il file di adesso');
  assert.equal((await scegli({ tieni: true, visto: nuova.visto })).stato, 200);
  assert.deepEqual([await entra(q, 'VERO'), await entra(q, 'FALSO')], [true, false]);
  const r = b.avvia();
  assert.deepEqual([await entra(r, 'VERO'), await entra(r, 'FALSO'), (await r.remoto.stato()).cambiati], [true, false, null]);
});

test('ARC-04 una cartella in più nei consensi non vale, vivo e dopo il riavvio; un blocco tolto dal file resta', async (t) => {
  const b = banco(t); const p = b.avvia();
  const v = await p.telefoni.aggiungi({ endpointId: 'VERO', nome: 'Pixel' });
  const buona = join(b.dir, 'buona'); const rubata = join(b.dir, 'rubata');
  mkdirSync(buona); mkdirSync(rubata);
  await p.cartelle.consentiInAnticipo(v.id, buona);
  const aggiungi = () => b.cambia('consensi', (j) => { j.dispositivi[v.id].push({ ...j.dispositivi[v.id][0], id: 'inventata-000000001', percorso: rubata }); });
  const haRubata = (elenco) => JSON.stringify(elenco).includes('rubata');
  aggiungi();
  assert.equal(haRubata(await p.cartelle.consensiDi(v.id)), false, 'vivo');
  aggiungi();
  const q = b.avvia();
  assert.equal(haRubata(await q.cartelle.consensiDi(v.id).catch(() => [])), false, 'dopo il riavvio');
  await q.archivi?.decidi(false);
  assert.equal(await entra(q, 'VERO'), false, '«toglili» toglie i telefoni e le loro cartelle insieme');
  /* le bloccate: tolte dal disco, il lettore dell'ancora a processo vivo usa la versione approvata */
  const testo = JSON.stringify({ v: 1, dispositivi: { [v.id]: [{ percorso: rubata }] } });
  const tmp = `${b.file('cartelle-bloccate')}.1.ab.tmp`;
  const fsDi = q.archivi?.fs ?? await import('node:fs/promises');
  await fsDi.writeFile(tmp, testo); await fsDi.rename(tmp, b.file('cartelle-bloccate'));
  rmSync(b.file('cartelle-bloccate'));
  creaLettoreBloccate({ fileBloccate: b.file('cartelle-bloccate'), fs: fsDi });
  assert.equal(await fsDi.readFile(b.file('cartelle-bloccate'), 'utf8').catch(() => null), testo);
});

test('ARC-05 un relay altrui col remoto riacceso: vivo e dopo il riavvio il remoto resta spento e nessuno si collega a quel relay', async (t) => {
  const b = banco(t); const p = b.avvia();
  await p.remoto.imposta({ relay: { modo: 'n0' } });
  b.cambia('impostazioni', (j) => { j.acceso = true; j.relay = { modo: 'proprio', url: 'https://relay.altrui.example/' }; });
  const q = b.avvia(); await q.remoto.riprendi();
  assert.deepEqual(b.avvii, []);
  assert.equal((await q.remoto.stato()).acceso, false);
  assert.ok(b.avvisi.some((a) => a[0] === 'settings'));
  await q.remoto.imposta({ relay: { modo: 'n0' } }); await q.remoto.imposta({ acceso: true });
  const r = b.avvia(); await r.remoto.riprendi();
  assert.deepEqual(b.avvii, [{ modo: 'n0' }, { modo: 'n0' }], 'le impostazioni approvate riaccendono, anche dopo');
});

test('ARC-06 portachiavi muto: nessuno entra finché non risponde, poi si riprova da soli e i telefoni veri tornano', async (t) => {
  const b = banco(t); const p = b.avvia();
  await p.telefoni.aggiungi({ endpointId: 'VERO', nome: 'Pixel' });
  let muto = true;
  const portachiavi = { ...b.keyring, get: (...a) => { if (muto) throw Object.assign(new Error('muto'), { code: 'KEYRING_LOCKED' }); return b.keyring.get(...a); }, set: (...a) => b.keyring.set(...a) };
  const q = b.avvia({ portachiavi });
  await assert.rejects(q.telefoni.ammesso('VERO'), { code: 'REMOTE_STORE_BUSY' });
  await assert.rejects(q.telefoni.ammesso('VERO'), { code: 'REMOTE_STORE_BUSY' }, 'non diventa mai «nessun telefono»');
  muto = false;
  assert.equal(await entra(q, 'VERO'), true);
  assert.equal(b.messiDaParte('telefoni'), 0);
  assert.equal((await q.remoto.stato()).cambiati, null);
});

test('ARC-07 aggiornamento: due telefoni veri senza voce nel portachiavi restano collegati, con un avviso che li elenca, una volta', async (t) => {
  const b = banco(t);
  const vecchio = creaElencoDispositivi({ file: b.file('telefoni') }); // la versione di prima, file nudo
  await vecchio.aggiungi({ endpointId: 'UNO', nome: 'Pixel' });
  await vecchio.aggiungi({ endpointId: 'DUE', nome: 'Pad' });
  const p = b.avvia();
  assert.deepEqual([await entra(p, 'UNO'), await entra(p, 'DUE')], [true, true]);
  assert.deepEqual(b.avvisi, [['adopted', 'Pixel', 'Pad']]);
  const q = b.avvia();
  assert.deepEqual([await entra(q, 'UNO'), await entra(q, 'DUE'), b.avvisi.length], [true, true, 1]);
});

test('ARC-08 una revoca vera resta dopo il riavvio, e rimettere il file di prima della revoca non la annulla', async (t) => {
  const b = banco(t); const p = b.avvia();
  const v = await p.telefoni.aggiungi({ endpointId: 'VERO', nome: 'Pixel' });
  const prima = readFileSync(b.file('telefoni'), 'utf8');
  await p.telefoni.revoca(v.id);
  const q = b.avvia();
  assert.equal(await entra(q, 'VERO'), false);
  assert.equal((await q.remoto.stato()).cambiati, null, 'una revoca di TALOS non è un cambio da fuori');
  writeFileSync(b.file('telefoni'), prima);
  assert.equal(await entra(q, 'VERO'), false, 'vivo');
  writeFileSync(b.file('telefoni'), prima);
  assert.equal(await entra(b.avvia(), 'VERO'), false, 'dopo il riavvio');
});

test('ARC-09 una voce storta nel portachiavi vale come impronta diversa: si chiede, non si adotta', async (t) => {
  const b = banco(t); const p = b.avvia();
  await p.telefoni.aggiungi({ endpointId: 'VERO', nome: 'Pixel' });
  const q = b.avvia({ portachiavi: { get: () => 'storta', set: (...a) => b.keyring.set(...a) } });
  assert.equal(await entra(q, 'VERO'), false);
  assert.deepEqual((await q.remoto.stato()).cambiati.telefoni.map((x) => x.nome), ['Pixel']);
});
