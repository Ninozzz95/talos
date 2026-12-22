import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { creaEsperienza } from '../src/computer-use/esperienza.mjs';
import { creaSupervisione } from '../src/computer-use/supervisione.mjs';
import { creaOspiteComputerUse } from '../src/computer-use/attrezzo.mjs';

const opzioni = { expectedRevision: 0, approvedExperience: true, permissionCenter: true };
const ids = { sessionId: 's', runId: 'r', toolCallId: 't', revision: 1 };
const libera = { x: 700, y: 120, w: 480, h: 220 };
const coperta = { x: 160, y: 110, w: 350, h: 120 };
const sana = (extra = {}) => ({ ok: true, epoch: 1, at: Date.now(), fuoco: false, zone: [libera], ...extra });
const modulo = () => import('../src/computer-use/barra-supervisione.mjs');
const cmd = (action, payload = {}, expectedRevision = 1) => ({ sessionId: 's', runId: 'r', toolCallId: 't',
  action, payload, expectedRevision, commandId: 'id-' + action });

test('CU-HUD-01b · flag spento, vecchio v1, custode, dipendenze, reload e rollback', async () => {
  let testo;
  const banco = () => creaEsperienza({ file: 'f', custode: { custodisce: () => true, testo: () => testo,
    scrivi: (_,v) => { testo = v; } } });
  const a = banco();
  assert.equal(a.leggi().floatingBar, false);
  testo = JSON.stringify({ schema: a.leggi().schema, revision: 2, approvedExperience: true, permissionCenter: true });
  assert.equal(a.attiva(), true);
  assert.equal(a.leggi().floatingBar, false);
  await assert.rejects(a.scrivi({ ...opzioni, expectedRevision: 2, floatingBar: 1 }), { status: 400 });
  await a.scrivi({ ...opzioni, expectedRevision: 2, floatingBar: true });
  assert.equal(banco().leggi().floatingBar, true);
  await a.scrivi({ ...opzioni, expectedRevision: 3, permissionCenter: false });
  assert.equal(banco().leggi().floatingBar, false);
  for (const consenso of ['approvedExperience', 'permissionCenter']) {
    const salvata = await a.scrivi({ ...opzioni, expectedRevision: a.leggi().revision, floatingBar: true, [consenso]: false });
    assert.equal(salvata.floatingBar, false, consenso);
    assert.deepEqual(banco().leggi(), salvata);
  }
});

test('CU-HUD-09 · IPC versione, id, TTL, forma, disconnessione e risposte tardive', async () => {
  const { richiediHud } = await import('../src/computer-use/preparazione-guscio.mjs');
  const proc = Object.assign(new EventEmitter(), { connected: true });
  proc.send = msg => {
    const echo = { tipo: 'cu-hud-esito', version: 1, id: msg.id, ...sana() };
    proc.emit('message', { ...echo, id: 'vecchio' });
    proc.emit('message', { ...echo, version: 2 });
    proc.emit('message', { ...echo, ok: false });
  };
  assert.equal((await richiediHud('misura', {}, proc, 60)).ok, false);
  proc.send = () => {};
  assert.equal((await richiediHud('misura', {}, proc, 5)).ok, false);
  assert.equal(proc.listenerCount('message'), 0);
  assert.equal(proc.listenerCount('disconnect'), 0);
});
test('CU-HUD-09b · una zona vecchia, malformata o senza attestazione non consente tasti', async () => {
  const { creaHud } = await modulo();
  for (const guasto of [{ at: Date.now() - 3000 }, { at: Date.now() + 3000 }, { at: null }, { ok: false },
    { zone: [] }, { zone: [{ ...libera, h: 0 }] }, { epoch: -1 }, { fuoco: undefined }]) {
    const hud = creaHud({ ids, richiedi: async a => sana(a === 'misura' ? guasto : {}) });
    try {
      await hud.osserva({});
      assert.equal(await hud.primaDiInviare('press_key', {}), false, JSON.stringify(guasto));
      const nuova = creaHud({ ids, richiedi: async () => sana(guasto) });
      try { await assert.rejects(nuova.osserva({}), { status: 503 }); } finally { nuova.chiudi(); }
    } finally { hud.chiudi(); }
  }
});
test('CU-HUD-04b · pausa reale, ripresa esplicita, presa, Stop e coda correlati alla sessione', async () => {
  const coda = [], eventi = [];
  let stop = 0, presa = 0, stato, sessione;
  const esp = { attiva: () => true, leggi: () => ({ floatingBar: true, revision: 1 }) };
  const s = creaSupervisione({ esp, registro: { generazione: () => 1 }, modello: () => 'm', acceso: () => true,
    prepara: async () => ({ ready: true }), richiedi: async (a, v) => { if (a === 'stato') stato = v; return sana(); },
    accoda: (id, testo) => { coda.push([id, testo]); return { posizione: 1 }; }, ferma: () => ++stop === 1 });
  const fn = s.avvolgi(async (_n,_a,op) => {
    sessione = op.sessione;
    const h = sessione.hud;
    assert.ok(h);
    h.collega({ prendiControllo: () => { presa++; }, invalida() {} });
    await h.osserva({ app: 'chrome', dominio: 'example.org', titolo: 'segreto', elementi: [{ valore: 'segreto' }] });
    assert.ok(!JSON.stringify(stato).includes('segreto'));
    assert.equal(stato.app,'chrome');
    const comando = (a,v) => cmd(a,v,stato.revision);
    const pausa = comando('pause');
    await s.comanda(pausa);
    assert.equal(await h.primaDiInviare('type_text', {}), false);
    await assert.rejects(s.comanda(pausa), { status: 409 });
    await s.comanda(comando('resume'));
    await h.osserva({});
    assert.equal(await h.primaDiInviare('type_text', {}), true);
    for (const p of [{ text: ' ' }, { text: 'x'.repeat(181) }, { draft: 'mai' }, { text: 'x', draft: 'mai' }])
      await assert.rejects(s.comanda(comando('submit',p)), { status: 400 });
    const invia = comando('submit',{ text: 'Solo standard' });
    await assert.rejects(s.comanda({ ...invia, runId: 'vecchio' }), { status: 409 });
    await s.comanda(invia);
    await assert.rejects(s.comanda(invia), { status: 409 });
    await assert.rejects(s.comanda({ ...invia, expectedRevision: stato.revision }), { status: 409 });
    assert.deepEqual(coda, [['s', 'Solo standard']]);
    await s.comanda(comando('take'));
    assert.equal(presa,1);
    await s.comanda(cmd('stop'));
    assert.equal(stop,1);
  });
  await fn('computer_use', {}, { toolCallId: 't', segnale: new AbortController().signal,
    sessione: { sessionId: 's', giroId: 'r', testoDellaPersona: 'Apri Chorme su https://example.org', emetti: (...p) => eventi.push(p) } });
  assert.ok(sessione);
  assert.ok(!JSON.stringify(eventi).includes('Solo standard'));
  await assert.rejects(s.comanda(cmd('resume')), { status: 409 });
});

async function compito(modifica, azione = { type: 'press', ref: 'e1' }) {
  const { creaHud } = await modulo();
  const inviati = [], eventi = [];
  let letture = 0, richieste = 0, fronte = false, catturaPrima = false, schermateInPrimoPiano = 0;
  const hud = creaHud({ ids, richiedi: async a => {
    if (a === 'misura') letture++;
    return sana(modifica({ a, fronte, richieste, letture, catturaPrima }));
  } });
  const w = { pid: 4200, window_id: 300, title: 'Blocco note', app_name: 'Notepad.exe', is_on_screen: true,
    minimized: false, z_index: 2, bounds: { x: 0, y: 0, width: 1200, height: 800 } };
  const aiutante = { apri: async () => ({ ok: true }), async chiama(n, args) {
    if (n === 'list_windows') return { ok: true, dati: { windows: [w] } };
    if (n === 'get_window_state' && fronte && args.include_screenshot) schermateInPrimoPiano++;
    if (n === 'get_window_state' && fronte) catturaPrima = true;
    if (n === 'get_window_state') return { ok: true, dati: { app_name: w.app_name, window_title: w.title, window_bounds: w.bounds,
      elements: [{ role: 'Button', label: 'Confirm', element_token: 'a', element_index: 1, frame: { x: 120, y: 100, w: 120, h: 60 } }] } };
    if (n === 'bring_to_front') { fronte = true; return { ok: true, dati: { landed_on_target: true } }; }
    inviati.push(n);
    return { ok: true, dati: {} };
  } };
  const fn = creaOspiteComputerUse({ aiutante, attesaVerifica: [1], scansaTalos() {},
    sensoreInput: { ultimoInput: async () => 1, armaEsc: () => () => {}, gancio: () => true } });
  try {
    await fn('computer_use', { task: 'Blocco note' }, { livelloAccesso: 'accesso-pieno', segnale: new AbortController().signal, sessione: {
      testoDellaPersona: 'Apri Blocco note e attiva A capo automatico', motoRidotto: true, hud,
      emetti: (nome,d) => eventi.push({ nome,...d }), chiediModello: async () => ({ testo: JSON.stringify(
        ++richieste === 1 ? { actions: [azione] } : { done: { success: true, note: 'Done' } }) }) } });
  } finally { hud.chiudi(); }
  return { inviati, richieste, letture, eventi, fronte, schermateInPrimoPiano };
}
test('CU-HUD-12 · controllo positivo, cambio di fuoco dopo primo piano, altro piano, nessun invio', async () => {
  const ok = await compito(() => ({}));
  assert.deepEqual(ok.inviati, ['click']);
  assert.ok(ok.letture >= 2 && ok.fronte);
  let entrata = false;
  const tardi = await compito(({ a,catturaPrima }) => {
    if (entrata || a !== 'misura' || !catturaPrima) return {};
    entrata = true;
    return { fuoco: true };
  });
  assert.deepEqual(tardi.inviati, [], 'fuoco acquisito tra ultima schermata e invio');
  assert.equal(entrata,true);
  for (const stato of [{ fuoco: true }, { epoch: 2 }, { zone: [coperta] }, { at: 1 }]) {
    let rilevato = false;
    const g = await compito(({ a, fronte, richieste }) => {
      if (a !== 'misura' || !fronte || richieste !== 1 || rilevato) return {};
      rilevato = true; // l'utente lascia il campo al prossimo sguardo
      return stato;
    });
    assert.ok(rilevato);
    assert.ok(g.fronte);
    assert.deepEqual(g.inviati, [], JSON.stringify(stato));
    if (stato.epoch) assert.ok(g.richieste > 1, 'nuova pianificazione');
  }
});
test('CU-HUD-12b · zona visibile prima della proposta, click e token coperti scartati', async () => {
  for (const azione of [{ type: 'press', ref: 'e1' }, { type: 'click', x: 200, y: 132 }]) {
    const g = await compito(() => ({ zone: [coperta] }), azione);
    assert.deepEqual(g.inviati, []);
    assert.ok(g.eventi.some(e => e.motivo === 'coperto-da-talos'));
  }
});
test('CU-HUD-12c · blocco esplicito di tutti i canali e sovrapposizione anche parziale', async () => {
  const { creaHud } = await modulo();
  let extra = {};
  const h = creaHud({ ids, richiedi: async () => sana(extra) });
  try {
    await h.osserva({});
    assert.equal(await h.primaDiInviare('click', {}, { x: 695, y: 111, w: 10, h: 10 }), false);
    assert.equal(await h.primaDiInviare('scroll', {}, { x: 720, y: 130 }), false);
    assert.equal(await h.primaDiInviare('click', {}, { x: 100, y: 110 }), true);
    extra = { fuoco: true };
    for (const n of ['launch_app','bring_to_front','press_key','hotkey','type_text','set_value','click','scroll'])
      assert.equal(await h.primaDiInviare(n, {}, { x: 100, y: 110 }), false, n);
  } finally { h.chiudi(); }
});

test('CU-HUD-13 · dal campo alla rotta locale, sessione autorizzata, snapshot e rollback', async () => {
  const { conEsperienza } = await import('../src/computer-use/esperienza-http.mjs');
  const { creaChiamataInterna } = await import('../src/remoto/chiamata-interna.mjs');
  const { valoreDelCookie } = await import('../src/gettone.mjs');
  const { documento, clic } = await import('../frontend/tests/unit/aiuto-dom-blocchi.mjs');
  const { montaBarra } = await import('../frontend/src/components/computer-use/barra-supervisione.js');
  const { porteDelComputerUse } = await import('../src/computer-use/interruttore.mjs');
  let file, protetta = false;
  const esp = creaEsperienza({ file: 'f', custode: { custodisce: () => true, testo: () => file, scrivi: (_,v) => { file = v; } } });
  await esp.scrivi({ ...opzioni, floatingBar: true });
  const doc = documento();
  doc.documentElement = doc.createElement('html');
  const out = [], coda = [], aperture = [], ipc = [];
  const win = { crypto: globalThis.crypto, open: url => aperture.push(url), fetch: async (url, opts) => {
    const corpo = JSON.parse(opts.body);
    out.push(corpo);
    const r = await chiama({ metodo: 'POST', percorso: url, corpo });
    return { ok: r.stato === 200, json: () => ({ data: r.dati }) };
  } };
  montaBarra(doc,win);
  assert.equal(win.talosHud({ tipo: 'cu-hud', stato: { version: 2 } }),false);
  assert.equal(doc.body.querySelector('input'),null);
  const pc = porteDelComputerUse({ acceso: () => true, aiutante: {}, sensoreInput: { ultimoInput: () => 1, gancio: () => true } });
  const insieme = pc.collegaEsperienza({ esp, modello: () => 'openai:o', vede: () => true, verifica: () => ({ ok: true }),
    barra: () => false, richiedi: async (a, v) => {
      ipc.push(a);
      if (a === 'prepara') return { ok: protetta };
      if (a === 'stato') assert.equal(win.talosHud({ tipo: 'cu-hud', stato: v }),true);
      return sana();
    }, accoda: (sessionId,testo) => { coda.push([sessionId,testo]); return { posizione: 1 }; } });
  assert.equal((await insieme.prepara('openai:o')).ready,false);
  protetta = true;
  const token = 'b'.repeat(64);
  const chiama = creaChiamataInterna({ porta: 53601, gettone: valoreDelCookie(token),
    httpApp: conEsperienza(() => assert.fail('fuori rotta'),{ ...insieme,token }) });
  let altriAvvii = 0;
  const altroHost = insieme.supervisione.avvolgi(async () => { altriAvvii++; return { ok: true }; });
  const altroCompito = () => altroHost('computer_use', {}, { toolCallId: 't2', segnale: new AbortController().signal,
    sessione: { sessionId: 'altra', giroId: 'r2', testoDellaPersona: 'Apri Blocco note' } });
  const host = insieme.supervisione.avvolgi(async (_n,_a,op) => {
    await op.sessione.hud.osserva({ app: 'chrome', dominio: 'example.org' });
    const leggi = id => chiama({ metodo: 'GET', percorso: '/api/v1/computer-use/supervision?sessionId=' + id });
    assert.equal((await leggi('s')).dati.phase,'active');
    await assert.rejects(leggi('altra'), { stato: 409 });
    assert.equal((await altroCompito()).outcome, 'blocked');
    assert.equal(altriAvvii, 0);
    assert.equal((await leggi('s')).dati.toolCallId, 't');
    const input = doc.body.querySelector('input');
    input.value = 'Solo standard, grazie';
    input.dispatchEvent(new Event('input'));
    assert.equal(out.length,0);
    assert.ok(!JSON.stringify((await leggi('s')).dati).includes(input.value));
    clic(doc.body.querySelector('[data-a="submit"]'));
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(coda, [['s','Solo standard, grazie']]);
    assert.equal(input.value,'');
    assert.deepEqual(aperture,['talos-bolla:rilascia']);
    await assert.rejects(chiama({ metodo: 'POST', percorso: '/api/v1/computer-use/control', corpo: out[0],
      origineRemota: { tipo: 'telefono' } }),{ stato: 403 });
    await chiama({ metodo: 'POST', percorso: '/api/v1/computer-use/experience',
      corpo: { ...opzioni, floatingBar: false, expectedRevision: 1 } });
    assert.equal(ipc.at(-1),'chiudi');
    assert.equal(await op.sessione.hud.primaDiInviare('press_key',{}),false);
  });
  await host('computer_use', {}, { toolCallId: 't', segnale: new AbortController().signal,
    sessione: { sessionId: 's', giroId: 'r', testoDellaPersona: 'Apri Chrome su https://example.org' } });
  assert.equal(out.length,1);
  await chiama({ metodo: 'POST', percorso: '/api/v1/computer-use/experience',
    corpo: { ...opzioni, floatingBar: true, expectedRevision: 2 } });
  assert.equal((await altroCompito()).ok, true);
  assert.equal(altriAvvii, 1);
});
test('CU-HUD-16 · dopo il riavvio del cursore MCP si ricontrolla il fuoco prima della RPC', async t => {
  const { creaAiutanteMcp } = await import('../src/computer-use/aiutante-mcp.mjs');
  const { createHash } = await import('node:crypto');
  const ambiente = { TALOS_SEGNO_ACCESO: '1' }, invii = [];
  const finto = () => {
    const stdout = new EventEmitter();
    return { stdout, stdin: { end() {}, write(line) {
      const m = JSON.parse(line);
      if (m.method === 'tools/call') invii.push(m.params.name);
      queueMicrotask(() => stdout.emit('data', JSON.stringify({ id: m.id, result: {} }) + '\n'));
      return true;
    } } };
  };
  const aiuto = creaAiutanteMcp({ exe: 'finto', avvia: finto, leggi: () => Buffer.from('ok'),
    improntaAttesa: createHash('sha256').update('ok').digest('hex'), ambiente, registro() {}, msRisposta: 100 });
  t.after(() => aiuto.chiudi());
  assert.equal((await aiuto.apri()).ok,true);
  delete ambiente.TALOS_SEGNO_ACCESO;
  aiuto.segnoCambiato();
  let misure = 0;
  const r = await aiuto.chiama('press_key', {}, undefined, async () => { misure++; return false; });
  assert.equal(aiuto.stato().avvii,2);
  assert.equal(misure,1);
  assert.equal(r.dispatched,false);
  assert.deepEqual(invii,[]);
});

test('CU-HUD-17 · solo costo dichiarato dal modello, valuta invariata e totale ignoto anche dopo un solo dato mancante', async () => {
  const { creaHud } = await modulo();
  const hud = creaHud({ ids, richiedi: async () => sana() });
  try {
    await hud.osserva({});
    hud.consumo({ cost: 0.01 });
    hud.consumo({ cost: 0.02 });
    assert.equal(hud.istantanea().modelCost,0.03);
    assert.equal(hud.istantanea().currency,'USD');
    hud.consumo({ prompt_tokens: 300 });
    hud.consumo({ cost: 0.05 });
    assert.equal(hud.istantanea().modelCost,null);
  } finally { hud.chiudi(); }
});

test('CU-HUD-19 · perdita di protezione dopo il primo piano blocca anche la cattura prima del clic', async () => {
  const normale = await compito(() => ({}));
  assert.ok(normale.schermateInPrimoPiano > 0);
  const perdita = await compito(({ a, fronte }) => a === 'misura' && fronte ? { ok: false } : {});
  assert.equal(perdita.fronte, true);
  assert.equal(perdita.schermateInPrimoPiano, 0, 'l’aiutante ha ricevuto una richiesta di cattura dopo la revoca');
  assert.deepEqual(perdita.inviati, []);

  const { creaHud } = await modulo();
  let revocata = false, blocchi = 0;
  const h = creaHud({ ids, richiedi: async () => sana({ ok: !revocata }) });
  try {
    h.collega({ perdiFreno() { blocchi++; } });
    await h.osserva({});
    assert.equal(await h.primaDiCatturare(),true);
    revocata = true;
    assert.equal(await h.primaDiCatturare(),false);
    assert.equal(await h.primaDiInviare('press_key',{}),false);
    assert.equal(blocchi,1);
  } finally { h.chiudi(); }
});

test('CU-HUD-20 · perdita del fuoco del compito in volo, invalidazione senza aspettare il prossimo invio', async () => {
  const { creaHud } = await modulo();
  const proc = new EventEmitter();
  let cambi = 0, fuoco = false;
  const h = creaHud({ ids, proc, richiedi: async () => sana({ fuoco }) });
  try {
    h.collega({ invalida() { cambi++; } });
    await h.osserva({});
    const segnale = h.segnale();
    const m = { version: 1, tipo: 'cu-hud-fuoco', ...ids };
    proc.emit('message', { ...m, runId: 'vecchio' });
    assert.equal(segnale.aborted,false);
    proc.emit('message', m);
    assert.equal(segnale.aborted,true);
    assert.equal(cambi,1);
    assert.equal(await h.primaDiInviare('press_key',{}),false);
    assert.equal(await h.attesa(() => false),true);
    assert.equal(h.segnale().aborted,false);
    // Il campo può prendere il fuoco prima che arrivi il messaggio IPC, senza spostarsi.
    assert.equal(await h.primaDiCatturare(), true);
    fuoco = true;
    assert.equal(await h.primaDiCatturare(), false, 'campo a fuoco a geometria invariata');
    assert.equal(cambi, 2);
    fuoco = false;
    assert.equal(await h.primaDiCatturare(), false, 'il piano precedente resta invalidato');
    await h.osserva({});
    assert.equal(await h.primaDiCatturare(), true);
  } finally { h.chiudi(); }
  assert.equal(proc.listenerCount('message'),0);
});

test('CU-HUD-25 · i comandi malformati mantengono il 400 di P02, i comandi scaduti il 409', async () => {
  const s = creaSupervisione({});
  for (const body of [{}, { action: 'non-esiste' }, { action: 'once', payload: {} }])
    await assert.rejects(s.comanda(body), { status: 400 });
  await assert.rejects(s.comanda(cmd('pause')), { status: 409 });
});
