import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import * as fsp from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';
import { creaAdattatorePortachiaviInMemoria } from '../src/adattatore-keyring.mjs';
import { creaCustodeFileComputerUse } from '../src/computer-use/file-approvati.mjs';
import { creaArchiviCustoditi } from '../src/remoto/archivi-custoditi.mjs';
import { creaCartelleDeiDispositivi } from '../src/remoto/cartelle-dispositivi.mjs';
import { creaElencoDispositivi } from '../src/remoto/dispositivi.mjs';
import { creaRemoto } from '../src/remoto/index.mjs';
import { creaRotteRemoto } from '../src/remoto/rotte.mjs';
import { creaServizioRemoto } from '../src/remoto/servizio.mjs';

/* 22/12/2026, riga 132, terzo giro: una prova per reperto della revisione. Portachiavi in memoria, cartelle proprie, trasporto finto. */
const NON_PROTETTO = { code: 'REMOTE_FILES_NOT_PROTECTED' };
const SVEGLIA = { endpoint: 'https://spinta.altrui.example/x', keys: { p256dh: Buffer.concat([Buffer.from([4]), Buffer.alloc(64, 7)]).toString('base64url'), auth: Buffer.alloc(16, 9).toString('base64url') } };
function banco(t) {
  const dir = mkdtempSync(join(tmpdir(), 'talos-remoto-tre-'));
  t.after(() => rimuoviCartellaDiProva(dir));
  const cartella = join(dir, 'remoto'); mkdirSync(cartella);
  const keyring = creaAdattatorePortachiaviInMemoria();
  const file = (n) => join(cartella, `${n}.json`);
  const stato = { solaLettura: false };
  const portachiavi = { ...keyring, get: (...a) => keyring.get(...a), set: (...a) => { if (stato.solaLettura) throw Object.assign(new Error('sola lettura'), { code: 'KEYRING_READ_ONLY' }); return keyring.set(...a); } };
  const avvia = () => {
    const archivi = creaArchiviCustoditi({ cartella, portachiavi, attendi: async () => {} });
    const telefoni = creaElencoDispositivi({ file: file('telefoni'), fs: archivi.fs });
    const cartelle = creaCartelleDeiDispositivi({ fileConsensi: file('consensi'), fileSegreto: join(cartella, 'segreto'), sessionRegistry: { elenca: () => [] }, fs: archivi.fs });
    const remoto = creaRemoto({ keyring, fileImpostazioni: file('impostazioni'), fileTelefoni: file('telefoni'), fileConsensi: file('consensi'), fileSegretoCartelle: join(cartella, 'segreto'), archivi, chiama: async () => ({ dati: null }),
      sessionRegistry: { esiste: () => false, elenca: () => [] }, iscriviConRigiocata: () => () => {}, caricaIroh: async () => ({}), nomePc: 'PC',
      avviaTrasporto: async () => ({ id: 'pc-id', relayDiCasa: () => null, indirizziDiretti: () => [], ferma: async () => {} }) });
    const cambiati = async () => { await telefoni.elenca(); return archivi.cambiati(); };
    return { archivi, telefoni, cartelle, remoto, cambiati, rotta: creaRotteRemoto({ remoto }) };
  };
  const cambia = (n, fn) => { const j = JSON.parse(readFileSync(file(n), 'utf8')); fn(j); writeFileSync(file(n), JSON.stringify(j)); };
  const cartellaVera = (n) => { const c = join(dir, n); mkdirSync(c); return c; };
  return { dir, cartella, file, stato, avvia, cambia, cartellaVera };
}
const zitto = (t) => { const prima = console.warn; console.warn = () => {}; t.after(() => { console.warn = prima; }); };
const voce = (o = {}) => ({ id: 'falso-0001', endpointId: 'FALSO-0123456789-CODA', nome: 'Finto', collegatoAlle: 1, ultimaVoltaAlle: 1, revocatoAlle: null, ...o });
const entra = async (p, chi) => Boolean(await p.telefoni.ammesso(chi));

test('ARC-30 due voci con lo stesso id: la revoca le colpisce tutte', async (t) => {
  const b = banco(t); writeFileSync(b.file('telefoni'), JSON.stringify({ v: 1, dispositivi: [voce({ endpointId: 'UNO' }), voce({ endpointId: 'DUE' })] }));
  const p = { telefoni: creaElencoDispositivi({ file: b.file('telefoni') }) };
  assert.deepEqual([await entra(p, 'UNO'), await entra(p, 'DUE')], [true, true]);
  assert.ok((await p.telefoni.revoca('falso-0001')).revocatoAlle);
  assert.deepEqual([await entra(p, 'UNO'), await entra(p, 'DUE')], [false, false]);
});

test('ARC-31 un elenco con lo stesso id due volte, o due voci vive con lo stesso codice, non si tiene; un telefono ricollegato dopo una revoca sì, e si vede', async (t) => {
  for (const [caso, voci, tieni] of [['id doppio', [voce(), voce({ endpointId: 'ALTRO' })], false], ['id doppio con una revocata', [voce({ revocatoAlle: 5 }), voce({ endpointId: 'ALTRO' })], false],
    ['codice doppio vivo', [voce(), voce({ id: 'altro-0002' })], false], ['ricollegato', [voce({ revocatoAlle: 5 }), voce({ id: 'altro-0002' })], true]]) {
    const b = banco(t); await b.avvia().telefoni.aggiungi({ endpointId: 'VERO', nome: 'Pixel' });
    writeFileSync(b.file('telefoni'), JSON.stringify({ v: 1, dispositivi: voci }));
    const q = b.avvia(); const c = await q.cambiati();
    assert.equal(c.tieni, tieni, caso);
    if (tieni) assert.deepEqual(c.telefoni.map((v) => v.nome), ['Finto'], 'la voce attiva si vede');
    else await assert.rejects(q.archivi.decidi(true, c.visto), { code: 'REMOTE_DEVICES_CHANGED_AGAIN' }, caso);
  }
});

test('ARC-32 «tienili» approva solo ciò che si vede: la sveglia, la piattaforma e l’ultima volta si azzerano, il codice ha 16 cifre a gruppi di 4', async (t) => {
  const b = banco(t); const A = b.avvia(); const v = await A.telefoni.aggiungi({ endpointId: 'VERO', nome: 'Pixel', piattaforma: 'Android' });
  b.cambia('telefoni', (j) => { j.dispositivi[0].sveglia = SVEGLIA; j.dispositivi[0].piattaforma = 'altra'; j.dispositivi.push(voce({ inventato: 'x', collegatoAlle: 9e15 }), voce({ id: 'via-00003', endpointId: 'VIA', revocatoAlle: 7, revocatoDa: 'pc' })); });
  const Q = b.avvia(); const c = await Q.cambiati();
  assert.deepEqual(c.telefoni.map((x) => x.codice), ['VERO', 'FALS O-01 2345 6789']);
  await Q.archivi.decidi(true, c.visto);
  assert.deepEqual([await entra(Q, 'VERO'), await Q.telefoni.iscrizione(v.id), await entra(Q, 'VIA')], [true, null, false]);
  const { dispositivi } = JSON.parse(readFileSync(b.file('telefoni'), 'utf8'));
  assert.deepEqual(dispositivi.slice(1), [{ id: 'falso-0001', endpointId: 'FALSO-0123456789-CODA', nome: 'Finto', collegatoAlle: null, revocatoAlle: null, revocatoDa: null },
    { id: 'via-00003', endpointId: 'VIA', nome: 'Finto', collegatoAlle: 1, revocatoAlle: 7, revocatoDa: 'pc' }]);
  assert.deepEqual(Object.keys(dispositivi[0]), Object.keys(dispositivi[1]));
});

test('ARC-33 portachiavi che non salva: la modifica resta sul disco e in memoria, chi la chiede riceve REMOTE_FILES_NOT_PROTECTED; una revoca non torna', async (t) => {
  zitto(t); const b = banco(t); const p = b.avvia();
  const v = await p.telefoni.aggiungi({ endpointId: 'VERO', nome: 'Pixel' }); const altro = await p.telefoni.aggiungi({ endpointId: 'ALTRO', nome: 'Pad' });
  const lavoro = b.cartellaVera('lavoro'); await p.cartelle.consentiInAnticipo(v.id, lavoro);
  b.stato.solaLettura = true;
  await assert.rejects(p.telefoni.aggiungi({ endpointId: 'NUOVO', nome: 'N' }), NON_PROTETTO);
  assert.equal(await entra(p, 'NUOVO'), true, 'la modifica è salvata: la memoria dice ciò che c’è sul disco');
  await assert.rejects(p.telefoni.revoca(altro.id), NON_PROTETTO);
  assert.equal(await entra(p, 'ALTRO'), false, 'una revoca scritta non torna ammessa');
  assert.ok(JSON.parse(readFileSync(b.file('telefoni'), 'utf8')).dispositivi.find((x) => x.id === altro.id).revocatoAlle);
  const [cartella] = await p.cartelle.consensiDi(v.id);
  await assert.rejects(p.cartelle.revoca(v.id, cartella.cartellaId), NON_PROTETTO);
  assert.deepEqual(await p.cartelle.consensiDi(v.id), [], 'anche la revoca di una cartella');
  assert.ok(!readFileSync(b.file('consensi'), 'utf8').includes('lavoro'), 'i consensi si scrivono anche se il primo dei due file non è protetto');
  const no = await p.rotta({ method: 'POST', percorso: `/api/v1/remote/phones/${v.id}/revoke`, corpo: {} });
  assert.deepEqual([no.stato, no.errore?.code], [503, 'REMOTE_FILES_NOT_PROTECTED']);
  b.stato.solaLettura = false;
  assert.equal(await entra(p, 'NUOVO'), true);
  const r = b.avvia(); assert.deepEqual([await entra(r, 'NUOVO'), await entra(r, 'ALTRO'), await r.cambiati()], [true, false, null], 'il salvataggio si riprova da solo');
});

test('ARC-34 la revoca non protetta chiude lo stesso le connessioni e toglie le cartelle; «Collega» finisce l’accoppiamento; «toglili» scrive ogni file', async (t) => {
  zitto(t); const b = banco(t); const p = b.avvia(); const v = await p.telefoni.aggiungi({ endpointId: 'VERO', nome: 'Pixel' });
  await p.cartelle.consentiInAnticipo(v.id, b.cartellaVera('lavoro')); assert.ok(readFileSync(b.file('consensi'), 'utf8').includes('lavoro'));
  b.stato.solaLettura = true; const confermati = [];
  const servizio = creaServizioRemoto({ dispositivi: p.telefoni, accoppiamento: { dati: () => ({ telefonoId: 'NUOVO', nome: 'N' }), conferma: (id, d) => confermati.push([id, d.dispositivo.endpointId]) }, operazioni: {}, pcId: 'pc', nomePc: 'PC', programma: 'TALOS' });
  await assert.rejects(servizio.conferma('attesa-1'), NON_PROTETTO);
  assert.deepEqual(confermati, [['attesa-1', 'NUOVO']]);
  await assert.rejects(p.remoto.revoca(v.id), NON_PROTETTO); assert.equal(await entra(p, 'VERO'), false);
  assert.ok(!readFileSync(b.file('consensi'), 'utf8').includes('lavoro'), 'le cartelle del telefono scollegato si tolgono lo stesso');
  writeFileSync(b.file('telefoni'), '{"v":1,"dispositivi":[]}'); writeFileSync(b.file('consensi'), '{"v":1,"dispositivi":{"x":[{"percorso":"C:/rubata"}]}}');
  const z = b.avvia(); assert.ok(await z.cambiati());
  await assert.rejects(z.archivi.decidi(false), NON_PROTETTO);
  assert.ok(!readFileSync(b.file('consensi'), 'utf8').includes('rubata'), 'il primo errore non ferma gli altri file');
});

test('ARC-35 senza `politica` (computer use) e senza portachiavi niente cambia: la scrittura riesce', async (t) => {
  zitto(t); const b = banco(t); const f = join(b.dir, 'porta.json');
  const rotto = { get: () => null, set: () => { throw Object.assign(new Error('no'), { code: 'KEYRING_READ_ONLY' }); } };
  for (const portachiavi of [rotto, null]) await creaCustodeFileComputerUse({ file: [f], portachiavi }).scrivi(f, 'x');
  const archivi = creaArchiviCustoditi({ cartella: b.cartella, portachiavi: null, attendi: async () => {} });
  const telefoni = creaElencoDispositivi({ file: b.file('telefoni'), fs: archivi.fs });
  await telefoni.aggiungi({ endpointId: 'VERO', nome: 'Pixel' }); assert.equal(await entra({ telefoni }, 'VERO'), true);
});

test('ARC-36 cartelle: un consenso o una revoca non salvati non restano in memoria né finiscono sul disco col salvataggio dopo; la prima chat non si perde', async (t) => {
  const b = banco(t); let rotto = false;
  const fs = { ...fsp, stat: async () => ({ mtimeNs: 0n, size: 1 }), rename: async (...a) => { if (rotto) throw Object.assign(new Error('pieno'), { code: 'ENOSPC' }); return fsp.rename(...a); } };
  const cartelle = creaCartelleDeiDispositivi({ fileConsensi: b.file('consensi'), fileSegreto: join(b.cartella, 'segreto'), sessionRegistry: { elenca: () => [] }, fs });
  const [uno, due, tre] = ['uno', 'due', 'tre'].map(b.cartellaVera); const di = async () => (await cartelle.consensiDi('tel')).map((x) => x.nome);
  await cartelle.consentiInAnticipo('tel', uno); const [{ cartellaId }] = await cartelle.consensiDi('tel');
  rotto = true;
  await assert.rejects(cartelle.consentiInAnticipo('tel', due), { code: 'ENOSPC' }); assert.deepEqual(await di(), ['uno'], 'consenso');
  await assert.rejects(cartelle.revoca('tel', cartellaId), { code: 'ENOSPC' }); assert.deepEqual(await di(), ['uno'], 'revoca');
  await cartelle.segnaSessioneChat('chat-1', 'tel'); await cartelle.attendiScritture();
  rotto = false; await cartelle.consentiInAnticipo('tel', tre);
  assert.deepEqual(await di(), ['uno', 'tre']);
  const disco = JSON.parse(readFileSync(b.file('consensi'), 'utf8'));
  assert.deepEqual([disco.dispositivi.tel.length, disco.sessioniChat['chat-1']?.dispositivoId], [2, 'tel']);
});

test('ARC-37 la domanda sulle cartelle dice di quale dispositivo sono; con i telefoni cambiati si vedono anche le cartelle che valgono per loro', async (t) => {
  const b = banco(t); const p = b.avvia(); const v = await p.telefoni.aggiungi({ endpointId: 'PIXEL-0123456789-CODA', nome: 'Pixel' }); const w = await p.telefoni.aggiungi({ endpointId: 'PAD', nome: 'Pad' });
  const lavoro = b.cartellaVera('lavoro'); await p.cartelle.consentiInAnticipo(v.id, lavoro);
  const buono = readFileSync(b.file('consensi'), 'utf8');
  b.cambia('consensi', (j) => { j.dispositivi = { [w.id]: j.dispositivi[v.id], ignoto: [{ percorso: 'C:/altra' }] }; });
  const c = await b.avvia().cambiati(); const percorso = JSON.parse(buono).dispositivi[v.id][0].percorso;
  assert.deepEqual(c.consensi, [{ percorso, dispositivo: 'Pad (PAD)' }, { percorso: 'C:/altra', dispositivo: 'ignoto' }]);
  writeFileSync(b.file('consensi'), buono);
  b.cambia('telefoni', (j) => { [j.dispositivi[0].id, j.dispositivi[1].id] = [w.id, v.id]; });
  assert.deepEqual((await b.avvia().cambiati()).consensi, [{ percorso, dispositivo: 'Pad (PAD)' }], 'gli id scambiati spostano la cartella: si vede');
});

test('ARC-38 i blocchi TOLTI da fuori si vedono, col dispositivo; se la copia approvata non torna si dice che possono mancarne', async (t) => {
  const b = banco(t); const p = b.avvia(); const v = await p.telefoni.aggiungi({ endpointId: 'PAD', nome: 'Pad' });
  const scrivi = async (dispositivi) => { const tmp = `${b.file('cartelle-bloccate')}.1.ab.tmp`; await p.archivi.fs.writeFile(tmp, JSON.stringify({ v: 1, dispositivi })); await p.archivi.fs.rename(tmp, b.file('cartelle-bloccate')); };
  await scrivi({ [v.id]: [{ percorso: 'C:/a', at: 1 }, { percorso: 'C:/b', at: 1 }] });
  const tutto = readdirSync(b.cartella);
  b.cambia('cartelle-bloccate', (j) => { j.dispositivi[v.id].shift(); });
  const c = await b.avvia().cambiati();
  assert.deepEqual([c.bloccate, c.tolte, c.tolteIgnote], [[{ percorso: 'C:/b', dispositivo: 'Pad (PAD)' }], [{ percorso: 'C:/a', dispositivo: 'Pad (PAD)' }], false]);
  rmSync(b.file('cartelle-bloccate'));
  assert.deepEqual((await b.avvia().cambiati()).tolte.map((x) => x.percorso), ['C:/a', 'C:/b'], 'il file tolto toglie tutti i blocchi');
  const copia = tutto.find((n) => n.includes('bloccate') && n !== 'cartelle-bloccate.json'); assert.ok(copia, tutto.join());
  writeFileSync(join(b.cartella, copia), '{"v":1,"dispositivi":{}}');
  const d = await b.avvia().cambiati(); assert.deepEqual([d.tolte, d.tolteIgnote], [[], true]);
});

test('ARC-39 «toglili» senza una domanda aperta non dice mai riuscito', async (t) => {
  const b = banco(t); const p = b.avvia(); await p.telefoni.aggiungi({ endpointId: 'VERO', nome: 'Pixel' });
  const no = await p.rotta({ method: 'POST', percorso: '/api/v1/remote/changed', corpo: { tieni: false } });
  assert.deepEqual([no.stato, no.errore?.code, await entra(p, 'VERO')], [409, 'REMOTE_DEVICES_CHANGED_AGAIN', true]);
});

test('ARC-40 «spegni» ferma il trasporto anche se il salvataggio fallisce, e l’errore arriva', async (t) => {
  const b = banco(t); let rotto = false; let fermati = 0;
  const fs = { ...fsp, rename: async (...a) => { if (rotto) throw Object.assign(new Error('pieno'), { code: 'ENOSPC' }); return fsp.rename(...a); } };
  const remoto = creaRemoto({ keyring: creaAdattatorePortachiaviInMemoria(), fileImpostazioni: b.file('impostazioni'), fileTelefoni: b.file('telefoni'), fs, chiama: async () => ({ dati: null }),
    sessionRegistry: { esiste: () => false }, iscriviConRigiocata: () => () => {}, caricaIroh: async () => ({}), nomePc: 'PC',
    avviaTrasporto: async () => ({ id: 'pc-id', relayDiCasa: () => null, indirizziDiretti: () => [], ferma: async () => { fermati += 1; } }) });
  await remoto.imposta({ acceso: true, relay: { modo: 'n0' } });
  rotto = true; await assert.rejects(remoto.imposta({ acceso: false }), { code: 'ENOSPC' });
  assert.equal(fermati, 1);
});
