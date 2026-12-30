/*
 * ⭐ 15/10/2026 — LA COMPATTAZIONE ISTANTANEA dell'adapter desktop (owner: «i minuti di compattazione non devono esistere»; decisioni
 *   nella ricerca `.claude/RICERCA-COMPATTAZIONE-ISTANTANEA-2026-10-15.md` §7). Acceso dall'ospite con `compattazioneIstantanea: true`.
 *   - dall'80% della soglia il riassunto si prepara in sottofondo, la richiesta non aspetta;
 *   - alla soglia si applica all'istante quello pronto, se il prefisso che copre è intatto e riporta sotto la soglia;
 *   - si aspetta solo all'emergenza.
 * Ogni caso ha il suo verso contrario. Ermetico come `desktop-hotfix-compaction.test.mjs`: modello finto, nessuna rete, TEMP privata.
 */
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { talosLavora } from '../src/kernel/talosHarness.desktop-hotfix.mjs';
import { MARCATORE_RIASSUNTO, VARIABILE_TETTO_TOKEN, applicaRecord, budgetCoda, creaRecord, riduciCodaSottoPressione } from '../src/kernel/compattazione-desktop.mjs';
import { stimaTokenConversazione } from '../src/kernel/talosHarness.mjs';
import { rimuoviCartellaDiProvaAttesa } from './aiuto/rimuovi-cartella-di-prova.mjs';
import { corpoSenzaMarcatori } from './aiuto/corpo-senza-marcatori.mjs'; // 28/10: cache, punto 1

const CONSEGNA = 'CONSEGNA-ORIGINALE-MARKER: leggi grande.txt più volte e riferisci.';
const PREAMBOLO = 'PREAMBOLO-PROGETTO ' + 'x'.repeat(12_000);

function cartellaDiProva(t) {
  const dir = mkdtempSync(join(tmpdir(), 'talos-istantanea-'));
  writeFileSync(join(dir, 'grande.txt'), `${'g'.repeat(79)}\n`.repeat(50)); // ≈1.000 token per lettura
  /* 04/11/2026, terza suite della candidata: EPERM sotto carico. La via sincrona su Windows non ritenta l'EPERM
   * (aiuto/rimuovi-cartella-di-prova.mjs:29-36), quella asincrona sì. */
  t.after(() => rimuoviCartellaDiProvaAttesa(dir));
  return dir;
}

function conTetto(t, valore) {
  const prima = process.env[VARIABILE_TETTO_TOKEN];
  process.env[VARIABILE_TETTO_TOKEN] = String(valore);
  t.after(() => { if (prima === undefined) delete process.env[VARIABILE_TETTO_TOKEN]; else process.env[VARIABILE_TETTO_TOKEN] = prima; });
}

const eRichiestaDiRiassunto = (body) => {
  const ultimo = String(body.messages.at(-1)?.content ?? '');
  return ultimo.includes('CONTEXT COMPACTION') || ultimo.includes('summarize your progress');
};
const testoDi = (m) => (typeof m?.content === 'string' ? m.content
  : Array.isArray(m?.content) ? m.content.map((p) => (typeof p?.text === 'string' ? p.text : '')).join('') : JSON.stringify(m?.content ?? ''));
const attesa = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Il fornitore finto del banco della compattazione, con in più `ritardoRiassuntoMs` (un riassuntore lento, come quelli veri: il
 * cookbook di Anthropic misura 41 s) e l'ora di ogni richiesta, per misurare quanto il giro ASPETTA.
 */
function fintoFornitore({ chiamateTool = 10, riassunto, ritardoRiassuntoMs = 0, ritardoLavoroMs = 0, testoRiassunto = 'RIASSUNTO', lavoroAspettaPronta = false, riassuntoAspettaEmergenza = false } = {}) {
  const corpi = [];
  const ore = [];
  let lavoro = 0;
  let riassunti = 0;
  let riassuntiInVolo = 0;
  const lavoroDuranteUnRiassunto = [];
  /*
   * IST-02 era rossa 1 volta su 5 da sola (`emergenza` al posto di `soglia`): fra l'80% e la soglia passano UNA o DUE richieste da
   * 30 ms, e sotto carico il riassunto in sottofondo arrivava dopo la soglia ⇒ si aspettava all'emergenza (comportamento voluto,
   * provato da IST-01). Con `lavoroAspettaPronta` la richiesta di lavoro partita mentre un riassunto si prepara risponde solo dopo
   * l'evento «pronta» del kernel: l'ordine che la prova vuole misurare, senza dipendere dall'orologio. Rete di 5 s se non arriva.
   */
  let attesaPronta = null;
  let liberaPronta = () => {};
  /*
   * IST-06 era rossa 1 volta nella suite intera della candidata 14 (28/10/2026), verde 5 su 5 da sola: sotto carico le 14 letture
   * duravano più dei 300 ms del riassunto, che arrivava PRONTO prima dell'emergenza ⇒ scambio senza attesa e senza riga (giusto, ma non
   * la scena della prova). Con `riassuntoAspettaEmergenza` il riassunto risponde solo quando il kernel apre la riga d'attesa
   * (`compattazione-inizio`): la scena «all'emergenza il riassunto è ancora in preparazione» senza dipendere dall'orologio. Rete di 5 s.
   */
  let liberaRiassunto = () => {};
  const attesaEmergenza = riassuntoAspettaEmergenza ? new Promise((r) => { liberaRiassunto = r; setTimeout(r, 5_000).unref?.(); }) : null;
  const suEvento = (e) => {
    if (e?.tipo === 'compattazione-preparata' && e.fase === 'pronta') { liberaPronta(); attesaPronta = null; }
    if (e?.tipo === 'compattazione-inizio') liberaRiassunto();
  };
  const fetchDiRete = async (_url, init) => {
    const body = corpoSenzaMarcatori(init.body);
    corpi.push(body);
    const promptTokens = Math.ceil(JSON.stringify(body.messages).length / 4);
    const usage = { prompt_tokens: promptTokens, completion_tokens: 5 };
    if (eRichiestaDiRiassunto(body)) {
      if (lavoroAspettaPronta && !attesaPronta) attesaPronta = new Promise((r) => { liberaPronta = r; setTimeout(r, 5_000).unref?.(); });
      riassunti += 1;
      riassuntiInVolo += 1;
      try {
        if (ritardoRiassuntoMs) await attesa(ritardoRiassuntoMs);
        if (attesaEmergenza) await attesaEmergenza;
        const dato = riassunto?.(riassunti);
        const scelta = dato?.message ?? dato ?? { role: 'assistant', content: `${testoRiassunto} ${riassunti}: ho letto grande.txt più volte.` };
        const fine = dato?.finish_reason ?? (scelta.tool_calls ? 'tool_calls' : 'stop');
        return Response.json({ choices: [{ message: scelta, finish_reason: fine }], usage });
      } finally { riassuntiInVolo -= 1; }
    }
    lavoro += 1;
    ore.push(Date.now());
    if (ritardoLavoroMs) await attesa(ritardoLavoroMs); // un modello vero non risponde in 0 ms
    if (attesaPronta) await attesaPronta;
    if (riassuntiInVolo > 0) lavoroDuranteUnRiassunto.push(lavoro);
    if (lavoro <= chiamateTool) {
      return Response.json({ choices: [{ message: { role: 'assistant', content: '', tool_calls: [{ id: `call_${lavoro}`, type: 'function', function: { name: 'leggi', arguments: '{"percorso":"grande.txt"}' } }] }, finish_reason: 'tool_calls' }], usage });
    }
    return Response.json({ choices: [{ message: { role: 'assistant', content: 'Fatto.' }, finish_reason: 'stop' }], usage });
  };
  const lavori = () => corpi.filter((b) => !eRichiestaDiRiassunto(b));
  const pausaMassima = () => ore.slice(1).reduce((m, o, i) => Math.max(m, o - ore[i]), 0);
  return { fetchDiRete, corpi, lavori, ore, pausaMassima, lavoroDuranteUnRiassunto, suEvento, riassuntiChiesti: () => corpi.filter(eRichiestaDiRiassunto) };
}

async function giro(t, { cartella, fornitore, istantanea = true, ...resto } = {}) {
  const eventi = [];
  const esito = await talosLavora({
    cartella, task: { consegna: CONSEGNA }, modello: 'z-ai/glm-5.3-flash', chiave: 'fixture',
    fetchDiRete: fornitore.fetchDiRete, contestoDelProgetto: PREAMBOLO, comandoProva: 'node -e 0',
    onGiro: (e) => { eventi.push(e); fornitore.suEvento?.(e); }, compattazioneIstantanea: istantanea,
    ...resto,
  });
  return { esito, eventi };
}

test('IST-01 — il banco del tempo d\'attesa: con un riassuntore lento il giro NON si ferma ad aspettarlo; AL CONTRARIO, spenta, sì', async (t) => {
  /* proporzioni di una sessione vera: fra l'80% della soglia e la soglia passano più richieste di quante ne duri un riassunto */
  conTetto(t, 20_000);
  const RITARDO = 400;
  const LAVORO = 200;
  const misure = {};
  const TETTO = LAVORO + RITARDO / 2;
  /* a loaded machine can stretch one gap by itself: the "on" round gets three tries and the best one counts; a round that really waits
     for the summary is over the limit every time */
  for (const istantanea of [true, true, true, false]) {
    if (istantanea && misure.true?.pausa < TETTO) continue;
    const fornitore = fintoFornitore({ chiamateTool: 25, ritardoRiassuntoMs: RITARDO, ritardoLavoroMs: LAVORO });
    const { esito, eventi } = await giro(t, { cartella: cartellaDiProva(t), fornitore, istantanea });
    if (istantanea) {
      assert.equal(eventi.filter((e) => e.tipo === 'compattazione-inizio').length, 0, 'accesa: nessuna compattazione bloccante');
      assert.ok(eventi.some((e) => e.tipo === 'compattazione-fine' && e.istantanea && e.motivo === 'soglia'), 'accesa: lo scambio arriva alla soglia');
    }
    assert.equal(esito.comeFinita, 'concluso');
    assert.ok(fornitore.riassuntiChiesti().length >= 1, 'la conversazione ha superato la soglia');
    misure[istantanea] = { pausa: fornitore.pausaMassima(), durante: fornitore.lavoroDuranteUnRiassunto.length };
  }
  t.diagnostic(`pausa massima fra due richieste: accesa ${misure.true.pausa} ms, spenta ${misure.false.pausa} ms (modello ${LAVORO} ms, riassunto ${RITARDO} ms)`);
  assert.ok(misure.true.durante >= 1, `accesa: il lavoro va avanti MENTRE il riassunto si prepara (${JSON.stringify(misure)})`);
  assert.ok(misure.true.pausa < TETTO, `accesa: fra due richieste passa solo il tempo del modello, mai quello del riassunto (${JSON.stringify(misure)})`);
  assert.equal(misure.false.durante, 0, 'spenta: nessuna richiesta parte mentre il riassunto è in corso');
  assert.ok(misure.false.pausa >= LAVORO + RITARDO, `spenta: il giro aspetta il riassunto (${JSON.stringify(misure)})`);
});

test('IST-02 — alla soglia lo scambio è istantaneo: niente «inizio» (nessuna barra), un «fine» con istantanea; il record si rigioca uguale', async (t) => {
  /* 22/10/2026 notte (verdetto della CLI sulla regola del riassunto, C1): un riassunto vero pesa il suo budget d'uscita (almeno 2.000
     token) e si paga solo se toglie il 10% della soglia al netto di quello. Con 8.000 il preambolo (~3.000) più le due letture della coda
     (~2.000) più il riassunto atteso non lasciavano il 10%: la scena è a 12.000, come IST-03, IST-04 e IST-08. */
  conTetto(t, 12_000);
  const fornitore = fintoFornitore({ chiamateTool: 14, ritardoLavoroMs: 30, lavoroAspettaPronta: true });
  const { esito, eventi } = await giro(t, { cartella: cartellaDiProva(t), fornitore });
  assert.equal(esito.comeFinita, 'concluso');
  assert.equal(eventi.filter((e) => e.tipo === 'compattazione-inizio').length, 0, 'nessuna compattazione bloccante');
  assert.ok(eventi.some((e) => e.tipo === 'compattazione-preparata' && e.fase === 'inizio' && e.motivo === 'precalcolo'));
  assert.ok(eventi.some((e) => e.tipo === 'compattazione-preparata' && e.fase === 'pronta'));
  const fini = eventi.filter((e) => e.tipo === 'compattazione-fine' && e.compattato);
  assert.ok(fini.length >= 1);
  assert.equal(fini[0].istantanea, true);
  assert.equal(fini[0].motivo, 'soglia');
  const { record } = fini[0];
  assert.ok(record.tokenPrima >= 12_000 && record.tokenDopo < 12_000, `${record.tokenPrima} → ${record.tokenDopo}`);
  assert.deepEqual(esito.recordDiCompattazione[0], record);
  const proiezione = applicaRecord(esito.messaggiFinali, record);
  const dopo = fornitore.lavori().find((b) => b.messages.some((m) => testoDi(m).startsWith(MARCATORE_RIASSUNTO)));
  const forma = (lista) => lista.filter((m) => m.role !== 'system').map((m) => [m.role, testoDi(m), (m.tool_calls ?? []).map((c) => c.id).join(',')]);
  assert.deepEqual(forma(dopo.messages), forma(proiezione.slice(0, dopo.messages.length)), 'la richiesta dopo lo scambio è la proiezione del record');
  assert.deepEqual(esito.preparazioniDiCompattazione.usate >= 1, true, JSON.stringify(esito.preparazioniDiCompattazione));
});

test('IST-03 — un riassunto pronto e non usato passa al giro dopo e si usa SENZA ripagarlo; AL CONTRARIO, se il prefisso è cambiato, no', async (t) => {
  conTetto(t, 12_000); // il preambolo da solo vale ~3.000 token: con 8.000 lo scambio non potrebbe riportare sotto la soglia
  const cartella = cartellaDiProva(t);
  /* 7 letture: si supera l'80% (si prepara) ma il giro finisce prima della soglia — il riassunto resta pronto */
  const primo = fintoFornitore({ chiamateTool: 7, testoRiassunto: 'RIASSUNTO-PRONTO' });
  const { esito: e1 } = await giro(t, { cartella, fornitore: primo });
  await e1.compattazioneInPreparazione;
  const pronta = e1.compattazionePronta ?? await e1.compattazioneInPreparazione;
  assert.ok(pronta?.record && typeof pronta.impronta === 'string', 'premessa: un riassunto pronto a fine giro');
  const grande = { role: 'user', content: `seconda domanda ${'z'.repeat(10_000)}` }; // porta subito oltre la soglia, sotto l'emergenza
  for (const [storia, atteso] of [[e1.messaggiFinali, true], [e1.messaggiFinali.map((m, i) => (i === 3 ? { ...m, content: `${testoDi(m)} MODIFICATO` } : m)), false]]) {
    const secondo = fintoFornitore({ chiamateTool: 0 });
    const { eventi } = await giro(t, { cartella, fornitore: secondo, messaggiIniziali: [...storia, grande], compattazionePronta: pronta });
    const prima = secondo.lavori()[0];
    const usato = prima.messages.some((m) => testoDi(m).includes('RIASSUNTO-PRONTO'));
    assert.equal(usato, atteso, `prefisso ${atteso ? 'intatto' : 'cambiato'}: il riassunto del giro prima ${atteso ? 'si usa' : 'NON si usa'}`);
    if (atteso) {
      assert.ok(eventi.some((e) => e.tipo === 'compattazione-fine' && e.istantanea), 'scambio istantaneo alla prima richiesta');
      assert.equal(secondo.riassuntiChiesti().filter((b) => secondo.corpi.indexOf(b) < secondo.corpi.indexOf(prima)).length, 0, 'nessun riassunto pagato prima della prima richiesta');
    }
  }
});

test('IST-04 — un riassunto pronto preparato su un\'altra base (la storia è stata compattata nel frattempo) non si usa', async (t) => {
  conTetto(t, 12_000);
  const cartella = cartellaDiProva(t);
  const primo = fintoFornitore({ chiamateTool: 7, testoRiassunto: 'RIASSUNTO-PRONTO' });
  const { esito: e1 } = await giro(t, { cartella, fornitore: primo });
  const pronta = e1.compattazionePronta ?? await e1.compattazioneInPreparazione;
  assert.ok(pronta?.record, 'premessa');
  const altraBase = creaRecord({ coveredThrough: 1, riassunto: [{ role: 'user', content: 'UN ALTRO RIASSUNTO' }], tokenPrima: 10, tokenDopo: 5, misura: 'stimato', at: '2026-10-15T00:00:00.000Z', modello: 'z-ai/glm-5.3-flash' });
  const secondo = fintoFornitore({ chiamateTool: 0 });
  await giro(t, { cartella, fornitore: secondo, messaggiIniziali: [...e1.messaggiFinali, { role: 'user', content: `x ${'z'.repeat(10_000)}` }], compattazionePronta: pronta, recordCompattazioneIniziale: altraBase });
  assert.equal(secondo.lavori()[0].messages.some((m) => testoDi(m).includes('RIASSUNTO-PRONTO')), false);
});

test('IST-05 — un riassuntore che fallisce in sottofondo non ferma il giro, si dice (preparata, compattato:false, classe) e non si paga senza fine', async (t) => {
  /* 22/10/2026 notte (verdetto della CLI sulla regola del riassunto, C1): un riassunto vero pesa il suo budget d'uscita (almeno 2.000
     token) e si paga solo se toglie il 10% della soglia al netto di quello. Con 8.000 il preambolo (~3.000) più le due letture della coda
     (~2.000) più il riassunto atteso non lasciavano il 10%: la scena è a 12.000, come IST-03, IST-04 e IST-08. */
  conTetto(t, 12_000);
  const fornitore = fintoFornitore({ chiamateTool: 14, riassunto: () => ({ role: 'assistant', content: '' }) });
  const { esito, eventi } = await giro(t, { cartella: cartellaDiProva(t), fornitore });
  assert.equal(esito.comeFinita, 'concluso');
  const falliti = eventi.filter((e) => e.tipo === 'compattazione-preparata' && e.compattato === false);
  assert.ok(falliti.length >= 1 && falliti.every((e) => e.classe === 'vuoto'), JSON.stringify(falliti));
  assert.ok(fornitore.riassuntiChiesti().length <= 3, `il giro di fallimenti tiene: ${fornitore.riassuntiChiesti().length}`);
  /* L1 (20/10/2026): il ripiego senza modello nasce solo quando la compattazione serve ADESSO, mai preparato in sottofondo: un
     riassunto del codice preparato in anticipo e poi applicato come «istantaneo» passerebbe per un riassunto vero */
  assert.ok(!eventi.some((e) => e.ripiego && (e.istantanea || e.tipo === 'compattazione-preparata')),
    JSON.stringify(eventi.filter((e) => e.ripiego).map((e) => [e.tipo, e.istantanea, e.classe])));
});

/* ⛔ 28/10/2026 — IST-06 è SUPERATA dal contratto C1, owner 27/10/2026, «Sì, mai aspettare»: all'emergenza il riassunto già in
   preparazione non si aspetta più. La richiesta parte col riassunto senza modello (ragione 'in-arrivo'); quello in preparazione resta il
   SOLO riassunto pagato (mai un secondo al suo posto, la metà della prova che vale ancora) e, arrivato, porta `sostituisce`: prenderà il
   posto del rapido alla prima richiesta dopo. Sul codice di prima (8fde46abf) è rossa: si aspettava, e la riga era lo scambio. */
test('IST-06 — superata dal contratto C1 (owner 27/10/2026, «Sì, mai aspettare»): all\'emergenza il riassunto già in preparazione NON si aspetta — riassunto senza modello subito, e mai un secondo riassunto pagato al posto di quello in corso', async (t) => {
  /* 22/10/2026 notte (verdetto della CLI sulla regola del riassunto, C1): un riassunto vero pesa il suo budget d'uscita (almeno 2.000
     token) e si paga solo se toglie il 10% della soglia al netto di quello. Con 8.000 il preambolo (~3.000) più le due letture della coda
     (~2.000) più il riassunto atteso non lasciavano il 10%: la scena è a 12.000, come IST-03, IST-04 e IST-08. */
  conTetto(t, 12_000); // soglia 12.000, emergenza 14.400
  const fornitore = fintoFornitore({ chiamateTool: 14, ritardoRiassuntoMs: 300, riassuntoAspettaEmergenza: true });
  const { esito, eventi } = await giro(t, { cartella: cartellaDiProva(t), fornitore });
  assert.equal(esito.comeFinita, 'concluso');
  const fini = eventi.filter((e) => e.tipo === 'compattazione-fine' && e.compattato);
  const rapide = fini.filter((e) => e.ripiego === true && e.ragione === 'in-arrivo');
  assert.ok(rapide.length >= 1, `all'emergenza il riassunto senza modello, senza attesa: ${JSON.stringify(fini.map((e) => [e.motivo, e.istantanea, e.ragione]))}`);
  /* ogni riga aperta si chiude; ciò che non deve esserci è un riassunto pagato in più: ogni riassunto chiesto è una preparazione in
     sottofondo */
  const inizi = eventi.filter((e) => e.tipo === 'compattazione-inizio');
  assert.equal(inizi.length, eventi.filter((e) => e.tipo === 'compattazione-fine').length, `ogni riga aperta si chiude: ${JSON.stringify(eventi.filter((e) => /compattazione-(inizio|fine)/u.test(e.tipo)).map((e) => [e.tipo, e.motivo, e.istantanea, e.ragione]))}`);
  assert.equal(fornitore.riassuntiChiesti().length, esito.preparazioniDiCompattazione.preparate, 'nessun riassunto sincrono, e nessun secondo al posto di quello in corso');
  const massima = Math.max(...fornitore.lavori().map((b) => Math.ceil(JSON.stringify(b.messages).length / 4)));
  assert.ok(massima < 14_400 * 1.15, `nessuna richiesta molto oltre l'emergenza: ${massima}`);
  /* quello in preparazione arriva, e viene a sostituire il rapido alla richiesta dopo */
  const pronta = esito.compattazionePronta ?? await esito.compattazioneInPreparazione;
  assert.equal(typeof pronta?.sostituisce, 'string', `il riassunto in preparazione arriva e dice quale rapido sostituisce (${JSON.stringify(pronta && Object.keys(pronta))})`);
});

test('IST-07 — letture grandi arrivate DOPO il riassunto si accorciano allo scambio: la richiesta resta limitata (il difetto misurato il 15/10)', async (t) => {
  conTetto(t, 20_000);
  const cartella = cartellaDiProva(t);
  writeFileSync(join(cartella, 'grande.txt'), Array.from({ length: 1_000 }, (_, i) => `riga ${i} ${'y'.repeat(50)}`).join('\n'));
  const fornitore = fintoFornitore({ chiamateTool: 12 });
  const { esito, eventi } = await giro(t, { cartella, fornitore });
  assert.equal(esito.comeFinita, 'concluso');
  const dimensioni = fornitore.lavori().map((b) => Math.ceil(JSON.stringify(b.messages).length / 4));
  assert.ok(Math.max(...dimensioni) < 40_000, `nessuna richiesta oltre il doppio del tetto: ${dimensioni.join(',')}`);
  assert.ok(eventi.filter((e) => e.tipo === 'compattazione-fine' && e.compattato).length >= 3, 'la compattazione continua lungo il giro');
});

/* ⛔ 28/10/2026 — IST-08 è SUPERATA in parte dal contratto C1, owner 27/10/2026, «Sì, mai aspettare». Resta: il riassunto pronto troppo
   vecchio non si SCAMBIA (si dice «ancora sopra la soglia») e se ne fa uno nuovo. Cambia la strada del nuovo: all'emergenza non si paga
   più dentro il giro — la richiesta parte col riassunto senza modello (ragione 'in-arrivo'; quello vecchio, valido ma insufficiente, gli fa
   da base come prima, e il suo testo resta nel riassunto senza modello), e il riassunto nuovo del modello si prepara in sottofondo e
   arriva per la richiesta dopo, al posto del rapido. Sul codice di prima (8fde46abf) è rossa: la prima richiesta portava già il nuovo. */
test('IST-08 — superata in parte dal contratto C1 (owner 27/10/2026, «Sì, mai aspettare»): un riassunto pronto troppo vecchio (lo scambio non riporterebbe sotto la soglia) NON si scambia, e se ne fa uno nuovo — in sottofondo, dopo il riassunto senza modello; AL CONTRARIO, uno fresco sì (IST-03)', async (t) => {
  conTetto(t, 12_000); // soglia 12.000, emergenza 14.400
  const cartella = cartellaDiProva(t);
  const primo = fintoFornitore({ chiamateTool: 7, testoRiassunto: 'RIASSUNTO-PRONTO' });
  const { esito: e1 } = await giro(t, { cartella, fornitore: primo });
  const pronta = e1.compattazionePronta ?? await e1.compattazioneInPreparazione;
  assert.ok(pronta?.record, 'premessa: un riassunto pronto a fine giro');
  /* dopo il riassunto arrivano ~8.000 token di TESTO (non esiti di attrezzi: l'accorciamento della coda non li tocca) */
  const dopo = Array.from({ length: 16 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', content: `messaggio ${i} ${'w'.repeat(2_000)}` }));
  const secondo = fintoFornitore({ chiamateTool: 0, testoRiassunto: 'RIASSUNTO-NUOVO' });
  const { esito: e2, eventi } = await giro(t, { cartella, fornitore: secondo, messaggiIniziali: [...e1.messaggiFinali, ...dopo, { role: 'user', content: 'e adesso?' }], compattazionePronta: pronta });
  const prima = secondo.lavori()[0];
  assert.ok(eventi.some((e) => e.tipo === 'compattazione-preparata' && e.fase === 'scartata' && e.motivo === 'still-over-threshold'), `il riassunto vecchio non si scambia, e lo si dice: ${JSON.stringify(eventi.map((e) => [e.tipo, e.fase, e.motivo]))}`);
  assert.ok(!eventi.some((e) => e.tipo === 'compattazione-fine' && e.istantanea && e.compattato), 'nessuno scambio istantaneo del riassunto vecchio');
  assert.ok(eventi.some((e) => e.tipo === 'compattazione-inizio' && e.motivo === 'emergenza'), 'la compattazione nuova è quella dell’emergenza');
  const riga = eventi.find((e) => e.tipo === 'compattazione-fine' && e.compattato);
  assert.equal(riga?.ragione, 'in-arrivo', `all'emergenza il riassunto senza modello, senza attesa: ${JSON.stringify(eventi.map((e) => [e.tipo, e.motivo, e.ragione]))}`);
  assert.equal(prima.messages.some((m) => testoDi(m).includes('RIASSUNTO-NUOVO')), false, 'la prima richiesta non ha aspettato il nuovo');
  const nuovo = e2.compattazionePronta ?? await e2.compattazioneInPreparazione;
  assert.ok(JSON.stringify(nuovo?.record?.riassunto ?? '').includes('RIASSUNTO-NUOVO'), 'se ne fa uno nuovo, in sottofondo');
  assert.equal(typeof nuovo.sostituisce, 'string', 'e viene a sostituire il riassunto rapido');
});

/* Revisione 8 della CLI (N3, 23/10/2026): lo scambio di un riassunto pronto si misura sulla scala della richiesta, scarto compreso — se la
   sua proiezione più lo scarto resta sopra la soglia, lo scambio da solo non basta (prima si contava la sola proiezione, e la richiesta
   dopo lo scambio restava sopra la soglia per la misura vera) */
test('IST-09 — lo scambio di un riassunto pronto conta lo scarto: proiezione + scarto sopra la soglia ⇒ non è uno scambio istantaneo, si dice «ancora sopra la soglia»; AL CONTRARIO senza scarto lo scambio è istantaneo', async (t) => {
  conTetto(t, 12_000); // soglia 12.000, emergenza 14.400
  const cartella = cartellaDiProva(t);
  const primo = fintoFornitore({ chiamateTool: 7, testoRiassunto: 'RIASSUNTO-PRONTO' });
  const { esito: e1 } = await giro(t, { cartella, fornitore: primo });
  const pronta = e1.compattazionePronta ?? await e1.compattazioneInPreparazione;
  assert.ok(pronta?.record, 'premessa: un riassunto pronto a fine giro');
  /* 05/11/2026 (ebf0b600c, M1: «a shortened tool result starts with one system line BEFORE the envelope»): gli esiti accorciati della coda
     pesano qualche token in più (lo scambio era 11.707): la domanda grande cala di 2.000 caratteri perché la premessa resti vera con margine;
     misurato il 06/11: scambio 11.207 (493 sotto i 11.700 della premessa), richiesta intera 15.375 (975 sopra l'emergenza di 14.400).
     Con 19.800 il margine era di soli 43 token. L'intento resta lo stesso */
  const grande = { role: 'user', content: `seconda domanda ${'z'.repeat(18_000)}` };
  /* lo scambio come lo misura il giro: il riassunto, più ciò che è arrivato dopo (gli esiti lunghi accorciati come nella coda) */
  const coda = [...e1.messaggiFinali, grande].slice(pronta.record.coveredThrough);
  const scambio = stimaTokenConversazione([...pronta.record.riassunto, ...riduciCodaSottoPressione(coda, { budgetToken: budgetCoda(12_000) }).coda]);
  const scarto = 12_000 - scambio + 300;
  assert.ok(scambio < 11_700 && scarto > 0, `premessa: lo scambio da solo sta sotto la soglia (${scambio}), con lo scarto (${scarto}) no`);
  const corsa = async (scartoMisurato) => {
    const secondo = fintoFornitore({ chiamateTool: 0, testoRiassunto: 'RIASSUNTO-NUOVO' });
    const { eventi } = await giro(t, { cartella, fornitore: secondo, messaggiIniziali: [...e1.messaggiFinali, grande], compattazionePronta: pronta, scartoMisurato });
    return {
      istantanea: eventi.some((e) => e.tipo === 'compattazione-fine' && e.istantanea),
      scartata: eventi.find((e) => e.tipo === 'compattazione-preparata' && e.fase === 'scartata')?.motivo ?? null,
      riassunti: secondo.riassuntiChiesti().length,
    };
  };
  /* N6 (revisione 9 della CLI): qui la richiesta è oltre l'emergenza, e il riassunto pronto — scartato come scambio — diventa la base e
     BASTA per la linea d'emergenza: la riga è la base, istantanea, senza un secondo riassunto. Ciò che N3 cambia è il «perché»: la
     preparata si dice «ancora sopra la soglia» invece di essere scambiata come se bastasse per la soglia */
  const conScarto = await corsa(scarto);
  assert.equal(conScarto.scartata, 'still-over-threshold', 'con lo scarto lo scambio da solo non riporta sotto la soglia, e lo si dice');
  assert.equal(conScarto.riassunti, 0, 'e la base basta per l\'emergenza: nessun riassunto nuovo (N6)');
  const senza = await corsa(0);
  assert.equal(senza.istantanea, true, 'AL CONTRARIO: senza scarto lo scambio è istantaneo');
  assert.equal(senza.scartata, null, 'e non si scarta niente');
});
