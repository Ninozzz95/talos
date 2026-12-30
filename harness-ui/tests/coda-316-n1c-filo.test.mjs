/*
 * Riga 316, lotto N1c: «Invia ora» lungo TUTTO il filo: registro vero, agent-service vero, nucleo vero, fornitore finto. Lo stesso
 * giro continua, i comandi vanno in sfondo e finiscono, ciò che non può andarci si aspetta. Nessun tempo fisso: i flussi restano muti
 * finché non li taglia la correzione, i comandi aspettano un file di segnale (e si chiudono da soli se nessuno lo scrive).
 */
import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

import { avviaSessione } from '../src/agent-service.mjs';
import { FRASE_SFONDO_DEL_MESSAGGIO } from '../src/kernel/correzione-del-giro.mjs';
import { talosLavora } from '../src/kernel/talosHarness.mjs';
import { createSessionRegistry } from '../src/session-registry.mjs';
import { cartellaDiProva } from './aiuto/cartelle-di-prova.mjs';

const enc = new TextEncoder();
const riga = (f) => enc.encode(`data: ${typeof f === 'string' ? f : JSON.stringify(f)}\n\n`);
const testo = (t) => ({ choices: [{ delta: { content: t } }] });
const fine = (perche = 'stop') => ({ choices: [{ delta: {}, finish_reason: perche }] });
const FATTO = '[DONE]';

function flusso(...passi) {
  let i = 0;
  return () => new Response(new ReadableStream({
    pull(c) {
      while (i < passi.length) {
        const passo = passi[i]; i += 1;
        if (typeof passo !== 'function') { c.enqueue(riga(passo)); return undefined; }
        passo(c);
      }
      return new Promise(() => {});
    },
  }, { highWaterMark: 0 }));
}
const intero = (t) => flusso(testo(t), fine(), FATTO);
const chiama = (...chiamate) => flusso(
  ...chiamate.map(([id, name, argomenti], index) => ({ choices: [{ delta: { tool_calls: [{ index, id, function: { name, arguments: JSON.stringify(argomenti) } }] } }] })),
  fine('tool_calls'), FATTO,
);
const comando = (id, nome) => [id, 'shell', { comando: `node aspetta.mjs ${nome}`, descrizione: 'Wait for the signal' }];

const ASPETTA = `import { existsSync, writeFileSync } from 'node:fs';
const nome = process.argv[2];
writeFileSync('pronto-' + nome, '');
const da = Date.now();
const giro = setInterval(() => {
  if (existsSync('segnale-' + nome)) { clearInterval(giro); writeFileSync('finito-' + nome, ''); console.log('FINITO ' + nome); }
  else if (Date.now() - da > 45000) process.exit(3);
}, 15);
`;

async function finche(condizione, che) {
  const limite = Date.now() + 40_000;
  while (!condizione()) {
    if (Date.now() > limite) assert.fail(`mai arrivato: ${typeof che === 'function' ? che() : che}`);
    await new Promise((r) => { setTimeout(r, 5); });
  }
}

/** Una chat vera; `risposte(b)` sono le risposte del modello, una per richiesta; finite quelle, il modello dice «ok». */
function banco(t, risposte, { registro: opzioni = {}, nucleo = {} } = {}) {
  const cartella = cartellaDiProva('talos-316-n1c-');
  writeFileSync(join(cartella, 'aspetta.mjs'), ASPETTA);
  const b = { cartella, corpi: [], eventi: [], esiti: [], segnali: [] };
  const elenco = risposte(b);
  b.registro = createSessionRegistry({
    modello: 'm', chiave: 'k', guardaWorkspaceFn: () => () => {},
    preparaEsecuzioneFn: (taskId) => ({ cartella, comandoProva: 'npm test', task: { id: taskId, consegna: 'riepiloga il lavoro' } }),
    avviaSessioneFn: (input) => {
      b.segnali.push(input.segnaleStop);
      return avviaSessione({ ...input, talosLavoraFn: (k) => talosLavora({
        ...k, ...(typeof nucleo === 'function' ? nucleo(k, b) : nucleo),
        fetchDiRete: async (_url, init) => {
          b.corpi.push(JSON.parse(init.body));
          return (elenco[b.corpi.length - 1] ?? intero('ok'))();
        },
      }) });
    },
    ...opzioni,
  });
  const avvio = b.registro.avvia('t', { permessiScelto: 'Full access', modalitaOperativaScelta: 'normale' });
  assert.ok(avvio.sessionId, JSON.stringify(avvio));
  b.id = avvio.sessionId;
  t.after(b.registro.iscriviti(b.id, (e) => b.eventi.push(e)));
  b.quanti = (tipo) => b.eventi.filter((e) => e.type === tipo).length;
  b.accoda = (t2) => {
    const esito = b.registro.accodaMessaggio(b.id, t2);
    assert.equal(esito.ok, true, JSON.stringify(esito));
    return esito.coda.voci.at(-1).id;
  };
  b.inviaOra = async (t2) => { const esito = await b.registro.inviaDallaCoda(b.id, b.accoda(t2)); b.esiti.push(esito); return esito; };
  b.finito = (n = 1) => finche(() => b.quanti('RunFinished') + b.quanti('RunError') >= n && b.quanti('RunStarted') <= b.quanti('RunFinished') + b.quanti('RunError'),
    () => `giro ${n}: ${JSON.stringify(b.eventi.map((e) => e.name ?? e.type).slice(-12))}`);
  b.ce = (nome) => existsSync(join(cartella, nome));
  b.segnala = (nome) => writeFileSync(join(cartella, `segnale-${nome}`), '');
  return b;
}
const scritto = (m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content));
const volte = (corpo, frase) => corpo.messages.filter((m) => scritto(m).includes(frase)).length;
const posto = (corpo, frase) => corpo.messages.findIndex((m) => scritto(m).includes(frase));
const attrezzo = (corpo, id) => scritto(corpo.messages.find((m) => m.role === 'tool' && m.tool_call_id === id) ?? { content: '' });

test('N1C-01 — mentre scrive: si taglia solo la frase, il messaggio entra subito, lo stesso giro continua', async (t) => {
  const b = banco(t, (k) => [flusso(testo('Parte uno'), () => { void k.inviaOra('cambia strada'); }), intero('Strada nuova.')]);
  await b.finito();
  assert.deepEqual(b.esiti.map(({ ok, modo, consegna, erroreAvvio }) => ({ ok, modo, consegna, erroreAvvio })), [{ ok: true, modo: 'reindirizzato', consegna: 'ora', erroreAvvio: undefined }]);
  assert.equal(b.corpi.length, 2);
  assert.equal(volte(b.corpi[1], 'Parte uno'), 1, 'ciò che era già scritto resta');
  assert.equal(volte(b.corpi[1], 'cambia strada'), 1);
  assert.equal(b.quanti('RunStarted'), 1, 'un giro solo');
  assert.equal(b.quanti('RunRedirectRequested'), 0);
  assert.equal(b.segnali[0].aborted, false, 'nessuno ha fermato il giro');
  assert.deepEqual(b.registro.statoCoda(b.id).voci, []);
});

/** La nota con cui il modello sa che un comando in sfondo è finito (`testoUscitaSfondo`): dice come e dove sta l'uscita, non la ricopia. */
const esitoDi = (b, nome) => b.corpi.flatMap((c) => c.messages.map(scritto)).find((s) => s.includes(`aspetta.mjs ${nome}\` completed (exit code 0)`));
/** Senza archivio una chat ferma non riparte da sola quando un comando in sfondo finisce (`risvegliaPadreConFiglie`): qui serve. */
const conDisco = () => ({ registro: { cartellaStore: cartellaDiProva('talos-316-n1c-store-') } });

test('N1C-02 — con un comando lungo: continua in sfondo, il modello sa perché, il messaggio entra; poi finisce e l’esito arriva', async (t) => {
  const b = banco(t, () => [chiama(comando('c1', 'uno')), intero('Ti leggo.')], conDisco());
  await finche(() => b.ce('pronto-uno'), 'il comando non è partito');
  const esito = await b.inviaOra('intanto guarda qui');
  assert.equal(esito.consegna, 'dopo-il-passo', JSON.stringify(esito));
  await finche(() => b.corpi.length >= 2, 'seconda richiesta');
  assert.equal(b.ce('finito-uno'), false, 'il comando gira ancora');
  assert.ok(attrezzo(b.corpi[1], 'c1').includes(FRASE_SFONDO_DEL_MESSAGGIO), attrezzo(b.corpi[1], 'c1').slice(0, 600));
  assert.doesNotMatch(attrezzo(b.corpi[1], 'c1'), /by the person \(Processes tab\)/u);
  assert.equal(volte(b.corpi[1], 'intanto guarda qui'), 1);
  assert.equal(b.quanti('RunStarted'), 1);
  assert.equal(b.segnali[0].aborted, false);
  b.segnala('uno');
  await finche(() => esitoDi(b, 'uno'), 'l’esito del comando');
  assert.equal(b.ce('finito-uno'), true);
  assert.match(readFileSync(/Its full output is in (.+)\.$/mu.exec(esitoDi(b, 'uno'))[1], 'utf8'), /FINITO uno/u, 'l’uscita intera, anche ciò che ha scritto dopo il messaggio');
});

test('N1C-03 — con due comandi nello stesso passo: vanno in sfondo tutti e due e finiscono tutti e due', async (t) => {
  const b = banco(t, () => [chiama(comando('c1', 'uno'), comando('c2', 'due')), intero('Ti leggo.')], conDisco());
  await finche(() => b.ce('pronto-uno'), 'il primo comando non è partito');
  await b.inviaOra('vieni qui');
  await finche(() => b.corpi.length >= 2 && b.ce('pronto-due'), 'seconda richiesta col secondo comando vivo');
  for (const id of ['c1', 'c2']) assert.ok(attrezzo(b.corpi[1], id).includes(FRASE_SFONDO_DEL_MESSAGGIO), `${id}: ${attrezzo(b.corpi[1], id).slice(0, 400)}`);
  assert.equal(b.ce('finito-uno') || b.ce('finito-due'), false);
  assert.equal(volte(b.corpi[1], 'vieni qui'), 1);
  b.segnala('uno'); b.segnala('due');
  await finche(() => esitoDi(b, 'uno') && esitoDi(b, 'due'), 'gli esiti dei due comandi');
});

test('N1C-04 — un comando che non sa andare in sfondo (il terminale) si aspetta, mai si uccide', async (t) => {
  let lancio = null;
  const b = banco(t, () => [chiama(comando('c1', 'uno')), intero('ok')], { nucleo: {
    eseguiComandoSandboxatoFn: (_riga, _cartella, { segnaleStop }) => new Promise((risolvi) => { lancio = { segnaleStop, risolvi }; }),
  } });
  await finche(() => lancio, 'il comando non è partito');
  const esito = await b.inviaOra('quando hai finito, leggi');
  assert.equal(esito.consegna, 'dopo-il-passo');
  await new Promise((r) => { setImmediate(r); });
  assert.equal(lancio.segnaleStop.aborted, false, 'nessuno lo ha fermato');
  assert.equal(b.corpi.length, 1, 'il modello aspetta il passo');
  lancio.risolvi({ codice: 0, testo: 'ESITO-INTERO', enforcement: 'none' });
  await b.finito();
  assert.match(attrezzo(b.corpi[1], 'c1'), /ESITO-INTERO/u);
  assert.ok(posto(b.corpi[1], 'quando hai finito') > posto(b.corpi[1], 'ESITO-INTERO'));
});

test('N1C-05 — con una scrittura in corso: si aspetta, il file è intero, poi il messaggio', async (t) => {
  const contenuto = 'una riga intera\n'.repeat(2_000);
  const b = banco(t, () => [chiama(['c1', 'scrivi', { percorso: 'nuovo.txt', contenuto }]), intero('ok')], { nucleo: (k, banco2) => ({
    hookFn: async (evento) => {
      if (evento.tipo === 'pre_tool_call' && evento.azione === 'scrivi') await banco2.inviaOra('dopo il file');
      return k.hookFn?.(evento);
    },
  }) });
  await b.finito();
  assert.deepEqual(b.esiti.map((e) => e.consegna), ['dopo-il-passo']);
  assert.equal(readFileSync(join(b.cartella, 'nuovo.txt'), 'utf8'), contenuto);
  assert.equal(volte(b.corpi[1], 'dopo il file'), 1);
  assert.equal(b.corpi[1].messages.filter((m) => m.role === 'tool').length, 1, 'la scrittura ha il suo esito');
});

test('N1C-06 — ordine: la voce scelta per prima, poi le altre come stavano, tutte nella stessa richiesta', async (t) => {
  const b = banco(t, (k) => [flusso(testo('Scrivo'), () => { k.accoda('voce A'); k.accoda('voce B'); void k.inviaOra('voce C'); }), intero('ok')]);
  await b.finito();
  const posti = ['voce C', 'voce A', 'voce B'].map((v) => posto(b.corpi[1], v));
  assert.ok(posti[0] > 0 && posti[0] < posti[1] && posti[1] < posti[2], JSON.stringify(posti));
  assert.equal(b.corpi.length, 2);
});

const conAttesa = (durante) => ({ eseguiComandoSandboxatoFn: async () => { await durante(); return { codice: 0, testo: 'fatto', enforcement: 'none' }; } });

test('N1C-07 — di serie il messaggio entra appena finisce il passo; con «fine» aspetta la fine del lavoro', async (t) => {
  for (const [quando, dove] of [[undefined, 1], ['mai-visto', 1], ['fine', 2]]) {
    const b = banco(t, () => [chiama(comando('c1', 'uno')), intero('lavoro finito'), intero('ok')], {
      registro: { messageDuringRunFn: () => quando }, nucleo: (_k, b2) => conAttesa(() => b2.accoda('una cosa in più')),
    });
    await finche(() => b.corpi.some((c) => volte(c, 'una cosa in più')), `messaggio con ${quando}`);
    await b.finito();
    assert.equal(b.corpi.findIndex((c) => volte(c, 'una cosa in più')), dove, `con ${quando}`);
  }
});

test('N1C-08 — con «fine», «Invia ora» fa entrare solo la voce scelta; le altre a lavoro finito', async (t) => {
  const b = banco(t, () => [chiama(comando('c1', 'uno')), intero('lavoro finito'), intero('ok')], {
    registro: { messageDuringRunFn: () => 'fine' }, nucleo: (_k, b2) => conAttesa(async () => { b2.accoda('per dopo'); await b2.inviaOra('questa ora'); }),
  });
  await finche(() => b.corpi.some((c) => volte(c, 'per dopo')), 'la voce di dopo');
  await b.finito();
  assert.deepEqual([volte(b.corpi[1], 'questa ora'), volte(b.corpi[1], 'per dopo')], [1, 0]);
  assert.equal(b.corpi.findIndex((c) => volte(c, 'per dopo')), 2);
});

test('N1C-09 — doppio clic e voce già letta: una consegna sola, risposta chiara, nessun errore', async (t) => {
  let id = null; let due = null;
  const b = banco(t, (k) => [flusso(testo('Scrivo'), () => {
    id = k.accoda('una volta sola');
    due = Promise.all([k.registro.inviaDallaCoda(k.id, id), k.registro.inviaDallaCoda(k.id, id)]);
  }), intero('ok')]);
  await b.finito();
  for (const esito of await due) assert.equal(esito.ok, true, JSON.stringify(esito));
  assert.equal(volte(b.corpi.at(-1), 'una volta sola'), 1);
  assert.equal(b.quanti('QueuedMessageDelivered'), 1);
  const tardi = await b.registro.inviaDallaCoda(b.id, id);
  assert.deepEqual(tardi, { ok: true, modo: 'reindirizzato', coda: { voci: [], inPausa: false, revisione: tardi.coda.revisione }, consegna: 'gia-letta' });
  assert.equal(b.quanti('RunStarted'), 1, 'il clic in ritardo non apre un giro');
  assert.equal((await b.registro.inviaDallaCoda(b.id, 'mai-esistito')).reason, 'queue-message-gone');
});

test('N1C-10 — Stop subito dopo «Invia ora»: vince lo Stop, la voce resta alla persona', async (t) => {
  let lancio = null;
  const b = banco(t, () => [chiama(comando('c1', 'uno'))], { nucleo: {
    eseguiComandoSandboxatoFn: (_riga, _cartella, { segnaleStop }) => new Promise((risolvi) => {
      lancio = true;
      segnaleStop.addEventListener('abort', () => risolvi({ codice: 130, fermatoSuRichiesta: true, testo: 'stopped', enforcement: 'none' }), { once: true });
    }),
  } });
  await finche(() => lancio, 'il comando non è partito');
  const invio = b.inviaOra('non deve entrare');
  b.registro.ferma(b.id);
  await invio;
  await b.finito();
  assert.equal(b.corpi.length, 1, 'il modello non è stato più chiamato');
  const coda = b.registro.statoCoda(b.id);
  assert.deepEqual([coda.voci.map((v) => v.testo), coda.inPausa], [['non deve entrare'], true]);
});
