/*
 * Riga 8, giro 3 (giudice v3321): la scelta della madre per una figlia DELEGATA torna dopo un riavvio. Prima stava solo in memoria
 * (`allegatiDelPadre`): dopo il riavvio la famiglia non contava più la vista della figlia, rimasta sul disco, e `leggi` della madre rifiutava il
 * proprio allegato (nlink 3, un collegamento «sconosciuto»). Ora la scelta sta in `voce.json` di ogni allegato scelto (`affida`), si rilegge senza
 * caricare la figlia (`sceltaDellaMadre`) e conta solo se ogni voce che la nomina dà lo stesso elenco.
 * Registro vero, archivio vero, `avviaSessione` e nucleo veri; solo il modello è finto (il copione sta nel messaggio). Riavvio = registro nuovo
 * sugli stessi dati (come il revisore di sicurezza, vivo.mjs).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { chmodSync, linkSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';

import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';
import { skipWithoutUploadHelper } from './aiuto/upload-helper.mjs';

const chiamate = new Map();
let nChiamata = 0;
const testoDi = (c) => (typeof c === 'string' ? c : Array.isArray(c) ? c.map((p) => p?.text ?? '').join(' ') : '');
const copione = (testo) => { const m = /ATTREZZI<<([\s\S]*)>>FINE/u.exec(testo); try { return m ? JSON.parse(m[1]) : null; } catch { return null; } };
/* Il modello finto: esegue in ordine gli attrezzi dell ultimo messaggio della persona che ha un copione, poi dice «fatto». Mai la rete vera. */
const fetchFinta = async (_url, init) => {
  let corpo = {}; try { corpo = JSON.parse(init?.body ?? '{}'); } catch { /* corpo vuoto */ }
  const msgs = Array.isArray(corpo.messages) ? corpo.messages : [];
  let u = -1; for (let i = msgs.length - 1; i >= 0; i -= 1) if (msgs[i]?.role === 'user' && copione(testoDi(msgs[i].content))) { u = i; break; }
  const lista = u >= 0 ? copione(testoDi(msgs[u].content)) : null;
  const fatte = msgs.slice(u + 1).filter((m) => m?.role === 'assistant' && Array.isArray(m.tool_calls) && m.tool_calls.length).length;
  const c = Array.isArray(lista) && fatte < lista.length ? lista[fatte] : null;
  nChiamata += 1;
  const id = `c${nChiamata}`;
  if (c) chiamate.set(id, c);
  const message = c ? { role: 'assistant', content: null, tool_calls: [{ id, type: 'function', function: { name: c[0], arguments: JSON.stringify(c[1]) } }] } : { role: 'assistant', content: 'fatto' };
  const fine = c ? 'tool_calls' : 'stop';
  if (corpo.stream) {
    const delta = c ? { tool_calls: [{ index: 0, ...message.tool_calls[0] }] } : { content: 'fatto' };
    const sse = `data: ${JSON.stringify({ choices: [{ delta, finish_reason: null }] })}\n\ndata: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: fine }], usage: { prompt_tokens: 10, completion_tokens: 2 } })}\n\ndata: [DONE]\n\n`;
    return new Response(sse, { headers: { 'Content-Type': 'text/event-stream' } });
  }
  return new Response(JSON.stringify({ choices: [{ message, finish_reason: fine }], usage: { prompt_tokens: 10, completion_tokens: 2 } }), { headers: { 'Content-Type': 'application/json' } });
};
globalThis.fetch = fetchFinta; // prima degli import dei moduli veri
const { createSessionRegistry } = await import('../src/session-registry.mjs');
const { avviaSessione } = await import('../src/agent-service.mjs');
const { creaArchivioAllegati, cartellaDegliAllegati } = await import('../src/allegati-dati.mjs');

const RIFIUTO = /no longer the file the person sent/u;
const VISTA = ['shell', { comando: 'type "%TALOS_ALLEGATI%\\nota.txt"' }];

async function banco(t, ids = []) {
  const base = realpathSync.native(mkdtempSync(join(tmpdir(), 'talos-figlia-riavvio-')));
  const store = join(base, 'TALOS', 'sessions');
  const progetto = join(base, 'progetto');
  mkdirSync(store, { recursive: true }); mkdirSync(progetto, { recursive: true });
  const daId = [...ids];
  const casuale = (n) => (n === 12 && daId.length ? daId.shift() : randomBytes(n).toString('hex'));
  const nuovo = (primo) => {
    const archivio = creaArchivioAllegati({ cartella: cartellaDegliAllegati(store), ...(primo ? { casuale } : {}) });
    const reg = createSessionRegistry({
      avviaSessioneFn: (input) => avviaSessione(input), modello: 'vendor/finto', chiave: 'k', chiaveFn: () => 'k', prontoFn: () => ({ pronto: true }),
      cartellaStore: store, archivioAllegati: archivio, cartelleProgetto: [{ id: '0', percorso: progetto, nome: 'prova' }],
      preparaEsecuzioneFn: (taskId) => ({ taskId, cartella: progetto, task: { consegna: 'ciao' }, comandoProva: null }), fetchModelloFn: () => fetchFinta,
    });
    return { reg, archivio };
  };
  const b = { store, progetto, ...nuovo(true) };
  const eventi = (sid) => b.reg.esporta(sid)?.eventi ?? [];
  const finiti = (sid) => eventi(sid).filter((e) => e.type === 'RunFinished' || e.type === 'RunError').length;
  b.aspetta = async (sid, prima) => {
    for (const fine = Date.now() + 60_000; Date.now() < fine; await new Promise((r) => setTimeout(r, 40))) {
      for (const e of eventi(sid)) if (e.type === 'ApprovalRequested' && !e._visto) { e._visto = true; b.reg.rispondiApprovazione(sid, e.requestId, false); }
      if (finiti(sid) > prima) return;
    }
    throw new Error(`giro non finito: ${sid}`);
  };
  /* Un giro col copione; ritorna gli esiti di quegli attrezzi, nell ordine, cercati per id della chiamata (mai per posizione) */
  b.giro = async (sid, lista) => {
    const da = eventi(sid).length; let prima = finiti(sid);
    for (let k = 0; k < 40; k += 1) { prima = finiti(sid); if (b.reg.resume(sid, `ATTREZZI<<${JSON.stringify(lista)}>>FINE`)?.code !== 'SESSION_NOT_READY') break; await new Promise((ok) => setTimeout(ok, 200)); }
    await b.aspetta(sid, prima);
    const esiti = eventi(sid).slice(da).filter((e) => e.type === 'ToolCallResult' && chiamate.has(e.toolCallId));
    return lista.map((c) => String(esiti.find((e) => JSON.stringify(chiamate.get(e.toolCallId)) === JSON.stringify(c) && !e._preso && (e._preso = true))?.content ?? '(nessun esito)'));
  };
  b.avvia = async () => {
    const r = b.reg.avvia('t1', { permessiScelto: 'Workspace write' });
    await b.aspetta(r.sessionId, 0);
    try { b.reg.doveGiranoIComandi(r.sessionId, 'windows'); } catch { /* fuori da Windows */ }
    return r.sessionId;
  };
  b.salva = async (nome, testo) => b.archivio.salva({ nome, source: Readable.from([Buffer.from(testo)]) });
  b.delega = async (M, compito, allegati) => {
    const prima = new Set(b.reg.elenca().map((s) => s.sessionId));
    await b.giro(M, [['delega_sottotask', { task: `ATTREZZI<<${JSON.stringify(compito)}>>FINE`, allegati }]]);
    let C = null;
    for (const fine = Date.now() + 30_000; !C && Date.now() < fine; await new Promise((r) => setTimeout(r, 40))) C = b.reg.elenca().map((s) => s.sessionId).find((s) => !prima.has(s)) ?? null;
    assert.ok(C, 'la figlia delegata non è nata');
    const giriMadre = finiti(M);
    await b.aspetta(C, 0);
    for (const fine = Date.now() + 3000; finiti(M) === giriMadre && Date.now() < fine;) await new Promise((r) => setTimeout(r, 40)); // il risultato della figlia torna alla madre
    return C;
  };
  b.forka = async (M) => {
    const f = b.reg.forka(M);
    await new Promise((r) => setTimeout(r, 400));
    try { b.reg.doveGiranoIComandi(f.sessionId, 'windows'); } catch { /* fuori da Windows */ }
    return f.sessionId;
  };
  b.riavvia = async () => {
    await b.reg.chiudi?.();
    Object.assign(b, nuovo(false));
    await b.reg.ripristina();
    await b.archivio.pronto();
  };
  t.after(async () => {
    for (const s of b.reg.elenca()) { try { b.reg.ferma(s.sessionId); } catch { /* già ferma */ } }
    try { await b.reg.chiudi?.(); } catch { /* già chiuso */ }
    await rimuoviCartellaDiProva(base);
  });
  return b;
}
const leggi = (riferimento) => [['leggi', { percorso: '$TALOS_ALLEGATI/nota.txt' }], ['leggi', { percorso: riferimento }]];
const legge = (esiti, chi) => esiti.forEach((e, i) => assert.match(e, /contenuto della nota/u, `${chi}, forma ${i + 1}: ${e.slice(0, 160)}`));
const rifiuta = (esiti, chi) => esiti.forEach((e, i) => { assert.doesNotMatch(e, /contenuto della nota/u, `${chi}, forma ${i + 1}`); assert.match(e, RIFIUTO, `${chi}, forma ${i + 1}: ${e.slice(0, 160)}`); });

test('FIGLIA-RIAVVIO-01 madre + figlia delegata con la vista sul disco, poi riavvio: la madre e la figlia leggono il proprio allegato nelle due forme', { skip: process.platform !== 'win32' ? 'vista e comandi di Windows' : skipWithoutUploadHelper() }, async (t) => {
  const b = await banco(t);
  const M = await b.avvia();
  const nota = await b.salva('nota.txt', 'contenuto della nota');
  await b.reg.legaAllegati(M, [nota.allegatoId]);
  legge((await b.giro(M, [VISTA, ...leggi(nota.percorso)])).slice(1), 'madre prima della delega');
  const C = await b.delega(M, [VISTA, ...leggi(nota.percorso)], ['nota.txt']);
  const archivio = b.archivio.percorsoDi(nota.allegatoId);
  assert.equal(statSync(archivio).nlink, 3, 'archivio + vista della madre + vista della figlia');
  await b.riavvia();
  assert.equal(statSync(join(b.store, 'viste-allegati', C, 'nota.txt')).nlink, 3, 'la vista della figlia resta sul disco dopo il riavvio');
  legge(await b.giro(M, leggi(nota.percorso)), 'madre dopo il riavvio');
  legge(await b.giro(C, leggi(nota.percorso)), 'figlia dopo il riavvio (vede ancora gli allegati della madre)');
  /* la figlia se ne va: la sua vista e la scelta salvata con lei, la madre legge con nlink 2 */
  await b.reg.elimina(C);
  for (const fine = Date.now() + 5000; statSync(archivio).nlink !== 2 && Date.now() < fine;) await new Promise((r) => setTimeout(r, 40));
  assert.equal(statSync(archivio).nlink, 2);
  assert.equal(JSON.parse(readFileSync(join(b.store, 'allegati', nota.allegatoId, 'voce.json'), 'utf8')).figlie?.[C], undefined, 'la scelta salvata se ne va con la figlia');
  legge(await b.giro(M, leggi(nota.percorso)), 'madre dopo l eliminazione della figlia');
});

test('FIGLIA-RIAVVIO-02 madre + fork con la vista, poi riavvio: madre e fork leggono (le chat legate restano nella famiglia)', { skip: process.platform !== 'win32' ? 'vista e comandi di Windows' : skipWithoutUploadHelper() }, async (t) => {
  const b = await banco(t);
  const M = await b.avvia();
  const nota = await b.salva('nota.txt', 'contenuto della nota');
  await b.reg.legaAllegati(M, [nota.allegatoId]);
  await b.giro(M, [VISTA]);
  const F = await b.forka(M);
  legge((await b.giro(F, [VISTA, ...leggi(nota.percorso)])).slice(1), 'fork prima del riavvio');
  assert.equal(statSync(b.archivio.percorsoDi(nota.allegatoId)).nlink, 3);
  await b.riavvia();
  legge(await b.giro(M, leggi(nota.percorso)), 'madre dopo il riavvio');
  legge(await b.giro(F, leggi(nota.percorso)), 'fork dopo il riavvio');
});

test('FIGLIA-RIAVVIO-03 al contrario: un collegamento estraneo in più, o una scelta salvata che dice un allegato che la figlia non ha, non contano', { skip: process.platform !== 'win32' ? 'vista e comandi di Windows' : skipWithoutUploadHelper() }, async (t) => {
  /* id fissati: l allegato non dato alla figlia (`altro`) viene prima nell elenco dell archivio */
  const b = await banco(t, ['b'.repeat(24), 'a'.repeat(24)]);
  const M = await b.avvia();
  const nota = await b.salva('nota.txt', 'contenuto della nota');
  const altro = await b.salva('altro.txt', 'contenuto della nota altra');
  await b.reg.legaAllegati(M, [nota.allegatoId, altro.allegatoId]);
  await b.giro(M, [VISTA]);
  const C = await b.delega(M, [VISTA], ['nota.txt']);
  await b.riavvia();
  /* (a) un collegamento estraneo nel progetto: madre e figlia rifiutano */
  const archivio = b.archivio.percorsoDi(nota.allegatoId);
  linkSync(archivio, join(b.progetto, 'estraneo.txt'));
  rifiuta(await b.giro(M, leggi(nota.percorso)), 'madre con un collegamento estraneo');
  rifiuta(await b.giro(C, leggi(nota.percorso)), 'figlia con un collegamento estraneo');
  /* (b) `altro` non è della figlia: una voce salvata che dice il contrario (e un collegamento piantato nella sua vista) non lo rende noto */
  const voceAltro = join(b.store, 'allegati', altro.allegatoId, 'voce.json');
  writeFileSync(voceAltro, JSON.stringify({ ...JSON.parse(readFileSync(voceAltro, 'utf8')), figlie: { [C]: [altro.allegatoId] } }));
  linkSync(b.archivio.percorsoDi(altro.allegatoId), join(b.store, 'viste-allegati', C, 'altro.txt'));
  await b.riavvia();
  const [esito] = await b.giro(M, [['leggi', { percorso: altro.percorso }]]);
  assert.doesNotMatch(esito, /contenuto della nota altra/u);
  assert.match(esito, RIFIUTO);
  assert.equal(b.archivio.sceltaDellaMadre(C), null, 'due voci che danno elenchi diversi per la stessa figlia: nessuna scelta');
  /* (c) una scelta salvata che nomina una chat che NON è una figlia delegata (la madre) non cambia ciò che quella chat vede */
  chmodSync(join(b.progetto, 'estraneo.txt'), 0o666); unlinkSync(join(b.progetto, 'estraneo.txt'));
  chmodSync(join(b.store, 'viste-allegati', C, 'altro.txt'), 0o666); unlinkSync(join(b.store, 'viste-allegati', C, 'altro.txt'));
  writeFileSync(voceAltro, JSON.stringify({ ...JSON.parse(readFileSync(voceAltro, 'utf8')), figlie: { [M]: [altro.allegatoId] } }));
  await b.riavvia();
  assert.deepEqual(b.archivio.sceltaDellaMadre(C), [nota.allegatoId], 'tolto il falso, la scelta vera della figlia torna');
  legge(await b.giro(M, leggi(nota.percorso)), 'madre con una scelta salvata a suo nome');
  legge(await b.giro(C, leggi(nota.percorso)), 'figlia, tolto il falso');
});

test('FIGLIA-RIAVVIO-04 `sceltaDellaMadre` mai alla cieca: stesso elenco in ogni voce, l allegato nel proprio elenco, ogni allegato dell elenco la nomina', { skip: skipWithoutUploadHelper() }, async (t) => {
  const base = realpathSync.native(mkdtempSync(join(tmpdir(), 'talos-scelta-madre-')));
  t.after(() => rimuoviCartellaDiProva(base));
  const ids = ['a'.repeat(24), 'b'.repeat(24), 'c'.repeat(24)];
  const daId = [...ids];
  const archivio = creaArchivioAllegati({ cartella: join(base, 'allegati'), casuale: (n) => (n === 12 ? daId.shift() : randomBytes(n).toString('hex')) });
  for (const id of ids) await archivio.salva({ nome: `${id[0]}.txt`, source: Readable.from([Buffer.from(id)]) });
  const [A, B, Cc] = ids;
  await archivio.affida('figlia-1', [B, A]);
  assert.deepEqual(archivio.sceltaDellaMadre('figlia-1'), [B, A], 'l elenco ordinato della madre');
  assert.deepEqual(archivio.figlieDi(A), ['figlia-1']);
  assert.deepEqual(archivio.figlieDi(Cc), []);
  assert.equal(archivio.sceltaDellaMadre('figlia-2'), null);
  const riscrivi = (id, figlie) => { const p = join(base, 'allegati', id, 'voce.json'); writeFileSync(p, JSON.stringify({ ...JSON.parse(readFileSync(p, 'utf8')), figlie })); };
  const riletto = async () => { const a = creaArchivioAllegati({ cartella: join(base, 'allegati') }); await a.pronto(); return a; };
  assert.deepEqual((await riletto()).sceltaDellaMadre('figlia-1'), [B, A], 'torna dal disco');
  riscrivi(Cc, { 'figlia-1': [B, A] });
  assert.equal((await riletto()).sceltaDellaMadre('figlia-1'), null, 'una voce che nomina la figlia ma non è nel suo elenco');
  riscrivi(Cc, { 'figlia-1': [B, A, Cc] });
  assert.equal((await riletto()).sceltaDellaMadre('figlia-1'), null, 'elenchi diversi');
  riscrivi(Cc, {}); riscrivi(A, {});
  assert.equal((await riletto()).sceltaDellaMadre('figlia-1'), null, 'un allegato dell elenco ancora in archivio che non la nomina');
  riscrivi(A, { 'figlia-1': [B, A], x: 'non un elenco' });
  const a2 = await riletto();
  assert.deepEqual(a2.sceltaDellaMadre('figlia-1'), [B, A]);
  assert.deepEqual(a2.figlieDi(A), ['figlia-1'], 'ciò che non è un elenco di allegati non si legge');
  await a2.sciogli('figlia-1');
  assert.equal(a2.sceltaDellaMadre('figlia-1'), null, 'se ne va con la figlia');
  assert.deepEqual((await riletto()).figlieDi(B), [], 'anche dal disco');
});
