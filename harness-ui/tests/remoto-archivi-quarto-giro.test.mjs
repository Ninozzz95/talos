import assert from 'node:assert/strict';
import fs, { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';
import { creaAdattatorePortachiaviInMemoria } from '../src/adattatore-keyring.mjs';
import { creaArchiviCustoditi } from '../src/remoto/archivi-custoditi.mjs';
import { creaElencoDispositivi } from '../src/remoto/dispositivi.mjs';
import { creaRemoto } from '../src/remoto/index.mjs';
import { creaRotteRemoto } from '../src/remoto/rotte.mjs';

/* 22/12/2026, riga 132, giro finale: una prova per reperto della quarta revisione. Portachiavi in memoria, cartelle proprie, trasporto finto. */
function banco(t) {
  const dir = mkdtempSync(join(tmpdir(), 'talos-remoto-quattro-'));
  t.after(() => rimuoviCartellaDiProva(dir));
  const cartella = join(dir, 'remoto'); mkdirSync(cartella);
  const portachiavi = creaAdattatorePortachiaviInMemoria();
  const file = (n) => join(cartella, `${n}.json`);
  const avvia = () => {
    const archivi = creaArchiviCustoditi({ cartella, portachiavi, attendi: async () => {} });
    const telefoni = creaElencoDispositivi({ file: file('telefoni'), fs: archivi.fs });
    const remoto = creaRemoto({ keyring: portachiavi, fileImpostazioni: file('impostazioni'), fileTelefoni: file('telefoni'), fileConsensi: file('consensi'), fileSegretoCartelle: join(cartella, 'segreto'), archivi, chiama: async () => ({ dati: null }),
      sessionRegistry: { esiste: () => false, elenca: () => [] }, iscriviConRigiocata: () => () => {}, caricaIroh: async () => ({}), nomePc: 'PC',
      avviaTrasporto: async () => ({ id: 'pc-id', relayDiCasa: () => null, indirizziDiretti: () => [], ferma: async () => {} }) });
    const rotta = creaRotteRemoto({ remoto });
    return { archivi, telefoni, remoto, posta: (percorso, corpo = {}) => rotta({ method: 'POST', percorso: `/api/v1/remote/${percorso}`, corpo }),
      chiedi: (percorso) => rotta({ method: 'GET', percorso: `/api/v1/remote/${percorso}`, corpo: {} }),
      cambiati: async () => { await telefoni.elenca(); return archivi.cambiati(); },
      blocca: async (dispositivi) => { const tmp = `${file('cartelle-bloccate')}.1.ab.tmp`; await archivi.fs.writeFile(tmp, JSON.stringify({ v: 1, dispositivi })); await archivi.fs.rename(tmp, file('cartelle-bloccate')); } };
  };
  const cambia = (fn) => { const j = JSON.parse(readFileSync(file('telefoni'), 'utf8')); fn(j.dispositivi); writeFileSync(file('telefoni'), JSON.stringify(j)); };
  const daParte = () => readdirSync(cartella).filter((n) => n.startsWith('telefoni.json.changed-')).map((n) => readFileSync(join(cartella, n), 'utf8'));
  return { cartella, file, avvia, cambia, daParte };
}
const SCRIVE = (nome) => (da, a) => String(a).endsWith(`${nome}.json`);
const METTE_DA_PARTE = (nome) => (da, a) => String(da).endsWith(`${nome}.json`) && String(a).includes('.changed-');
/** Un guasto vero del disco: il `rename` scelto da `quale` (di serie verso telefoni.json) lancia dopo `prima()`; con `muore` nemmeno il file da parte torna, come se TALOS si fosse chiuso lì. */
async function conRinominaRotta({ prima = () => {}, muore = false, quale = SCRIVE('telefoni') }, lavoro) {
  const { rename, link } = fs.promises; const guasto = () => { throw Object.assign(new Error('occupato'), { code: 'EPERM' }); };
  fs.promises.rename = async (da, a) => { if (!quale(da, a)) return rename(da, a); prima(); return guasto(); };
  if (muore) fs.promises.link = async () => guasto();
  syncBuiltinESMExports();
  try { return await lavoro(); } finally { Object.assign(fs.promises, { rename, link }); syncBuiltinESMExports(); }
}
const percorsiDi = (lista) => lista?.map((c) => `${c.percorso} ${c.dispositivo}`);

test('ARC-41 un id di telefono che la revoca non accetta non si può tenere: «Tienili» non si offre e il server rifiuta, «Toglili» funziona', async (t) => {
  for (const id of ['r 1', 'corto', 'x'.repeat(65), 'con/barra-01']) {
    const b = banco(t); await b.avvia().telefoni.aggiungi({ endpointId: 'VERO', nome: 'Pixel' });
    b.cambia((d) => { d[0].id = id; });
    const q = b.avvia(); const c = await q.cambiati();
    assert.equal(c.tieni, false, id);
    const no = await q.posta('changed', { tieni: true, visto: c.visto });
    assert.deepEqual([no.stato, no.errore?.code], [409, 'REMOTE_DEVICES_CHANGED_AGAIN'], id);
    assert.equal(await q.telefoni.ammesso('VERO'), null);
    assert.equal((await q.posta('changed', { tieni: false })).stato, 200);
    assert.deepEqual([await q.cambiati(), await q.telefoni.elenca()], [null, []]);
  }
});

test('ARC-42 un blocco che non vale più per il suo telefono si legge fra i tolti: id cambiato, id scambiato, revoca finta', async (t) => {
  for (const [caso, cambio, restano, tolti] of [
    ['id cambiato', (d) => { d[0].id = 'altro-id-0001'; }, ['C:/b Pad (PAD)'], ['C:/a Pixel (PIXE L)']],
    ['id scambiato', (d) => { [d[0].id, d[1].id] = [d[1].id, d[0].id]; }, ['C:/a Pad (PAD)', 'C:/b Pixel (PIXE L)'], ['C:/a Pixel (PIXE L)', 'C:/b Pad (PAD)']],
    ['id cambiato, e una voce revocata finta con quello vecchio', (d) => { d.push({ ...d[0], endpointId: 'NESSUNO', revocatoAlle: 5 }); d[0].id = 'altro-id-0001'; }, ['C:/b Pad (PAD)'], ['C:/a Pixel (PIXE L)']]]) {
    const b = banco(t); const p = b.avvia();
    const uno = await p.telefoni.aggiungi({ endpointId: 'PIXEL', nome: 'Pixel' }); const due = await p.telefoni.aggiungi({ endpointId: 'PAD', nome: 'Pad' });
    await p.blocca({ [uno.id]: [{ percorso: 'C:/a', at: 1 }], [due.id]: [{ percorso: 'C:/b', at: 1 }] });
    b.cambia(cambio);
    const c = await b.avvia().cambiati();
    assert.deepEqual([percorsiDi(c.bloccate), percorsiDi(c.tolte), c.tolteIgnote, c.tieni], [restano, tolti, false, true], caso);
  }
});

test('ARC-43 i blocchi rimasti di un telefono già revocato o ricollegato non sono «tolti»; senza la copia approvata si avvisa di più', async (t) => {
  const b = banco(t); const p = b.avvia(); const id = [];
  for (const nome of ['VIVO', 'REVOCATO', 'RICOLLEGATO']) id.push((await p.telefoni.aggiungi({ endpointId: nome, nome })).id);
  await p.blocca(Object.fromEntries(id.map((x, i) => [x, [{ percorso: `C:/${i}`, at: 1 }]])));
  await p.telefoni.revoca(id[1]); await p.telefoni.aggiungi({ endpointId: 'RICOLLEGATO', nome: 'RICOLLEGATO' });
  assert.equal(await p.cambiati(), null);
  b.cambia((d) => { d[0].ultimaVoltaAlle = 7; });
  const c = await b.avvia().cambiati();
  assert.deepEqual([percorsiDi(c.bloccate), c.tolte, c.tolteIgnote], [['C:/0 VIVO (VIVO)'], [], false]);
  rmSync(join(b.cartella, 'telefoni.approvate.json'));
  const d = await b.avvia().cambiati();
  assert.deepEqual([percorsiDi(d.bloccate), percorsiDi(d.tolte), d.tolteIgnote], [['C:/0 VIVO (VIVO)'], [`C:/1 ${id[1]}`, `C:/2 ${id[2]}`], true]);
});

test('ARC-43b una revoca normale dalla finestra toglie anche i blocchi: niente resta indietro', async (t) => {
  const b = banco(t); const p = b.avvia(); await p.telefoni.aggiungi({ endpointId: 'VIVO', nome: 'Vivo' });
  const via = await p.telefoni.aggiungi({ endpointId: 'VIA', nome: 'Via' });
  await p.blocca({ [via.id]: [{ percorso: 'C:/via', at: 1 }] });
  assert.equal((await p.posta(`phones/${via.id}/revoke`)).stato, 200);
  assert.ok(!readFileSync(b.file('cartelle-bloccate'), 'utf8').includes('via'));
  b.cambia((d) => { d[0].ultimaVoltaAlle = 7; });
  const c = await b.avvia().cambiati(); assert.deepEqual([c.bloccate, c.tolte, c.tolteIgnote], [null, [], false]);
});

test('ARC-44 «tienili» che non riesce a scrivere rimette il file al suo posto, lo dice, e si può rifare', async (t) => {
  const b = banco(t); await b.avvia().telefoni.aggiungi({ endpointId: 'VERO', nome: 'Pixel' });
  b.cambia((d) => { d[0].nome = 'Cambiato'; }); const sulDisco = readFileSync(b.file('telefoni'), 'utf8');
  const q = b.avvia(); const c = await q.cambiati();
  const no = await conRinominaRotta({}, () => q.posta('changed', { tieni: true, visto: c.visto }));
  assert.deepEqual([no.stato, no.errore?.code], [500, 'REMOTE_FILE_UNREADABLE']);
  assert.deepEqual([readFileSync(b.file('telefoni'), 'utf8'), b.daParte()], [sulDisco, []]);
  assert.deepEqual(await q.cambiati(), c, 'la domanda è la stessa');
  assert.equal(await q.telefoni.ammesso('VERO'), null, 'nessuno entra finché non si sceglie');
  assert.equal((await q.posta('changed', { tieni: true, visto: c.visto })).stato, 200);
  assert.equal((await q.telefoni.ammesso('VERO')).nome, 'Cambiato');
});

test('ARC-45 interrotto fra le due rinomine: il file sparito non si può tenere vuoto, la copia resta; un file nato nel frattempo non si copre', async (t) => {
  const b = banco(t); await b.avvia().telefoni.aggiungi({ endpointId: 'VERO', nome: 'Pixel' });
  b.cambia((d) => { d[0].nome = 'Cambiato'; });
  const q = b.avvia(); const c = await q.cambiati();
  await conRinominaRotta({ muore: true }, () => assert.rejects(q.archivi.decidi(true, c.visto), { code: 'REMOTE_FILE_UNREADABLE' }));
  assert.equal(fs.existsSync(b.file('telefoni')), false);
  for (const chi of [q, b.avvia()]) {
    const d = await chi.cambiati(); assert.deepEqual([d.tieni, d.chiusi], [false, true]);
    await assert.rejects(chi.archivi.decidi(true, d.visto), { code: 'REMOTE_DEVICES_CHANGED_AGAIN' });
  }
  assert.deepEqual(b.daParte().map((x) => x.includes('VERO')), [true]);

  const n = banco(t); await n.avvia().telefoni.aggiungi({ endpointId: 'VERO', nome: 'Pixel' });
  n.cambia((d) => { d[0].nome = 'Cambiato'; });
  const r = n.avvia(); const e = await r.cambiati(); const nuovo = JSON.stringify({ v: 1, dispositivi: [] });
  await conRinominaRotta({ prima: () => writeFileSync(n.file('telefoni'), nuovo) }, () => assert.rejects(r.archivi.decidi(true, e.visto), { code: 'REMOTE_FILE_UNREADABLE' }));
  assert.deepEqual([readFileSync(n.file('telefoni'), 'utf8'), n.daParte().map((x) => x.includes('Cambiato'))], [nuovo, [true]]);
});

test('ARC-47 «Toglili» con telefoni.json occupato non tocca niente: «Tienili» scelto dopo non perde nessun blocco', async (t) => {
  for (const [caso, quale] of [['scrittura', SCRIVE('telefoni')], ['messa da parte', METTE_DA_PARTE('telefoni')]]) {
    const b = banco(t); const p = b.avvia(); const v = await p.telefoni.aggiungi({ endpointId: 'VERO', nome: 'Pixel' });
    await p.blocca({ [v.id]: [{ percorso: 'C:/a', at: 1 }] }); const blocchi = readFileSync(b.file('cartelle-bloccate'), 'utf8');
    b.cambia((d) => { d[0].nome = 'Cambiato'; });
    const q = b.avvia(); let rotto = false; // il custode prende il suo `rename` quando nasce: nasce qui dentro, e si guasta solo per la scelta
    const no = await conRinominaRotta({ quale: (da, a) => rotto && quale(da, a) }, async () => {
      await q.cambiati(); rotto = true; try { return await q.posta('changed', { tieni: false }); } finally { rotto = false; }
    });
    assert.deepEqual([no.stato, no.errore?.code], [500, 'REMOTE_FILE_UNREADABLE'], caso);
    assert.equal(readFileSync(b.file('cartelle-bloccate'), 'utf8'), blocchi, `${caso}: niente è stato salvato`);
    const c = await q.cambiati(); assert.deepEqual([c.tieni, c.tolte, c.tolteIgnote], [true, [], false], caso);
    assert.equal((await q.posta('changed', { tieni: true, visto: c.visto })).stato, 200, caso);
    assert.equal((await q.telefoni.ammesso('VERO')).nome, 'Cambiato');
    assert.deepEqual(JSON.parse(readFileSync(b.file('cartelle-bloccate'), 'utf8')).dispositivi[v.id].map((x) => x.percorso), ['C:/a'], caso);
  }
});

test('ARC-48 «Toglili» riuscito sui telefoni e fallito sui blocchi: nessuno entra, la domanda resta e offre solo di finire', async (t) => {
  for (const anche of [false, true]) {
    const b = banco(t); const p = b.avvia(); const v = await p.telefoni.aggiungi({ endpointId: 'VERO', nome: 'Pixel' });
    await p.blocca({ [v.id]: [{ percorso: 'C:/a', at: 1 }] });
    b.cambia((d) => { d[0].nome = 'Cambiato'; });
    if (anche) writeFileSync(b.file('cartelle-bloccate'), JSON.stringify({ v: 1, dispositivi: {} }));
    const q = b.avvia(); await q.cambiati();
    const no = await conRinominaRotta({ quale: SCRIVE('cartelle-bloccate') }, () => q.posta('changed', { tieni: false }));
    assert.deepEqual([no.stato, no.errore?.code], [500, 'REMOTE_FILE_PARTLY_SAVED'], 'i telefoni sono già tolti: non si dice «niente è stato salvato»');
    assert.deepEqual([await q.telefoni.ammesso('VERO'), await q.telefoni.elenca()], [null, []]);
    const c = await q.cambiati(); assert.deepEqual([c?.tieni, c?.telefoni], [false, null], `blocchi cambiati: ${anche}`);
    assert.equal((await q.posta('changed', { tieni: true, visto: c.visto })).stato, 409);
    assert.equal((await q.posta('changed', { tieni: false })).stato, 200);
    assert.equal(await q.cambiati(), null);
    assert.deepEqual(JSON.parse(readFileSync(b.file('cartelle-bloccate'), 'utf8')).dispositivi, {});
  }
});

test('ARC-49 «niente è stato salvato» solo quando è vero: revoca, «Tienili» e cartella consentita a metà hanno l’altro codice', async (t) => {
  const b = banco(t); const p = b.avvia(); const v = await p.telefoni.aggiungi({ endpointId: 'VERO', nome: 'Pixel' });
  await p.blocca({ [v.id]: [{ percorso: 'C:/a', at: 1 }] });
  const intero = await conRinominaRotta({}, () => p.posta(`phones/${v.id}/revoke`));
  assert.deepEqual([intero.errore?.code, (await p.telefoni.ammesso('VERO'))?.nome], ['REMOTE_FILE_UNREADABLE', 'Pixel'], 'revoca non riuscita: niente salvato');
  const lavoro = join(b.cartella, '..', 'lavoro'); mkdirSync(lavoro);
  const cartella = await conRinominaRotta({ quale: SCRIVE('consensi') }, () => p.posta(`phones/${v.id}/folders`, { percorso: lavoro }));
  assert.equal(cartella.errore?.code, 'REMOTE_FILE_PARTLY_SAVED', 'i blocchi si scrivono prima dei consensi');
  const meta = await conRinominaRotta({ quale: SCRIVE('cartelle-bloccate') }, () => p.posta(`phones/${v.id}/revoke`));
  assert.deepEqual([meta.errore?.code, await p.telefoni.ammesso('VERO')], ['REMOTE_FILE_PARTLY_SAVED', null], 'il telefono è già revocato');

  const n = banco(t); await n.avvia().telefoni.aggiungi({ endpointId: 'VERO', nome: 'Pixel' });
  n.cambia((d) => { d[0].nome = 'Cambiato'; }); writeFileSync(n.file('consensi'), JSON.stringify({ v: 1, dispositivi: {} }));
  const q = n.avvia(); const c = await q.cambiati(); assert.equal(c.tieni, true);
  const no = await conRinominaRotta({}, () => q.posta('changed', { tieni: true, visto: c.visto }));
  assert.deepEqual([no.stato, no.errore?.code, (await q.cambiati()).tieni], [500, 'REMOTE_FILE_PARTLY_SAVED', true], 'i consensi sono già tenuti, i telefoni si possono ancora tenere');
});

test('ARC-50 consensi o blocchi sospesi: elenco, blocco di una cartella e revoca dicono «scegli prima», mai «l’elenco non si legge»', async (t) => {
  for (const nome of ['consensi', 'cartelle-bloccate']) {
    const b = banco(t); const v = await b.avvia().telefoni.aggiungi({ endpointId: 'VERO', nome: 'Pixel' });
    writeFileSync(b.file(nome), JSON.stringify({ v: 1, dispositivi: {} }));
    const q = b.avvia(); assert.equal((await q.cambiati())?.chiusi, false, nome);
    for (const fai of [() => q.chiedi(`phones/${v.id}/folders`), () => q.posta(`phones/${v.id}/folders/${'x'.repeat(16)}/revoke`), () => q.posta(`phones/${v.id}/revoke`)]) {
      const no = await fai(); assert.deepEqual([no.stato, no.errore?.code], [409, 'REMOTE_DEVICES_CHANGED_AGAIN'], nome);
    }
    assert.equal(await q.telefoni.ammesso('VERO'), null, 'il telefono è revocato lo stesso');
  }
});

test('ARC-46 con l’archivio sospeso la revoca dice «scegli prima», non «non collegato»; il telefono resta fuori', async (t) => {
  const b = banco(t); const v = await b.avvia().telefoni.aggiungi({ endpointId: 'VERO', nome: 'Pixel' });
  b.cambia((d) => { d[0].nome = 'Cambiato'; });
  const q = b.avvia(); const no = await q.posta(`phones/${v.id}/revoke`);
  assert.deepEqual([no.stato, no.errore?.code], [409, 'REMOTE_DEVICES_CHANGED_AGAIN']);
  assert.equal(await q.telefoni.ammesso('VERO'), null);
  await q.archivi.decidi(true, (await q.cambiati()).visto);
  assert.equal((await q.posta('phones/mai-visto-0001/revoke')).stato, 404, 'senza domanda aperta un id sconosciuto resta 404');
  assert.equal((await q.posta(`phones/${v.id}/revoke`)).stato, 200);
});
