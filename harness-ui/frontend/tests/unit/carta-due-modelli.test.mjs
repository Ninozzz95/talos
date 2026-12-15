/*
 * 13/12/2026, la carta dei due modelli nel Laboratorio modelli (riga 62, D1 + G1 + G2; bozzetto
 * `giudice/bozzetti/carta-due-modelli-2026-12-13.html`). `POST /api/v1/runtime/load` risponde 409 LOCAL_MODEL_CHOICE_REQUIRED
 * quando un altro modello è aperto (anche mentre sta ancora caricando: il server lo conta aperto da `loading`), e 409
 * LOCAL_MODEL_IN_USE quando «Chiudi e apri» trova quello aperto che sta rispondendo altrove.
 * Ogni prova si gioca anche al contrario: niente carta senza un modello aperto, niente «Tienili» col motore che ne tiene uno,
 * nessuna chiamata dopo «Annulla».
 *
 * Il DOM finto è qui (il frontend non ha jsdom): fa solo ciò che serve alla carta e lancia su ciò che non sa fare.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { impostaLingua } from '../../src/components/lingua.js';
import { datiCartaDueModelli, azioniCartaDueModelli, creaCartaDueModelli, mostraCartaDueModelli, caricaConLaCarta } from '../../src/components/carta-due-modelli.js';

function documentoFinto() {
  const crea = (tag) => {
    const attributi = new Map();
    const nodo = {
      tagName: String(tag).toUpperCase(), classi: new Set(), dataset: {}, figli: [], ascolti: {}, padre: null, testo: '', type: '', id: '',
      get className() { return [...nodo.classi].join(' '); },
      set className(v) { nodo.classi = new Set(String(v).split(/\s+/).filter(Boolean)); },
      get textContent() { return nodo.testo !== '' ? nodo.testo : nodo.figli.map((f) => f.textContent).join(' '); },
      set textContent(v) { nodo.testo = String(v); nodo.figli = []; },
      setAttribute: (k, v) => attributi.set(k, String(v)),
      getAttribute: (k) => (attributi.has(k) ? attributi.get(k) : null),
      append: (...x) => { for (const y of x) { y.padre = nodo; nodo.figli.push(y); } },
      replaceChildren: (...x) => { nodo.figli = []; nodo.testo = ''; nodo.append(...x); },
      addEventListener: (nome, f) => { (nodo.ascolti[nome] ??= []).push(f); },
      click: () => { for (const f of nodo.ascolti.click ?? []) f({ type: 'click' }); },
      tutti: () => [nodo, ...nodo.figli.flatMap((f) => f.tutti())],
    };
    return nodo;
  };
  return { createElement: crea };
}
globalThis.document = documentoFinto();
const bottoni = (carta) => carta.tutti().filter((n) => n.tagName === 'BUTTON');
const errore409 = (code, params) => Object.assign(new Error(code), { code, status: 409, problem: { code, params } });
const SCELTA = (p = {}) => errore409('LOCAL_MODEL_CHOICE_REQUIRED', { aperto: 'Qwen3 8B', apertoId: 'qwen3-8b', memoriaBytes: 5_798_205_849, tieniPossibile: 1, ...p });

test('CDM-a un 409 mentre A sta ancora caricando mostra la carta: nome aperto, memoria in GB, i tre bottoni', async () => {
  impostaLingua('it');
  const chiamate = []; let carta = null;
  const post = async (percorso, corpo) => { chiamate.push(corpo); if (chiamate.length === 1) throw SCELTA(); return { state: 'ready' }; };
  const esito = await caricaConLaCarta({ post, corpo: { runtimeId: 'llama.cpp', modelId: 'gemma' }, chiedi: async (d) => { carta = creaCartaDueModelli(d, () => {}); return 'chiudi'; } });
  assert.ok(carta, 'la carta è comparsa');
  assert.equal(carta.dataset.c, 'RuntimeCard');
  assert.equal(carta.className, 'talos-card talos-card--pad talos-runtime-card talos-due-modelli');
  assert.match(carta.textContent, /Un altro modello è aperto/u);
  assert.match(carta.textContent, /Qwen3 8B/u);
  assert.match(carta.textContent, /5\.4 GB/u);
  assert.deepEqual(bottoni(carta).map((b) => b.textContent), ['Chiudi e apri', 'Tienili tutti e due', 'Annulla']);
  assert.deepEqual(bottoni(carta).map((b) => b.className), ['talos-button talos-button--primary talos-button--sm', 'talos-button talos-button--secondary talos-button--sm', 'talos-button talos-button--ghost talos-button--sm']);
  assert.deepEqual(chiamate, [{ runtimeId: 'llama.cpp', modelId: 'gemma' }, { runtimeId: 'llama.cpp', modelId: 'gemma', scelta: 'chiudi' }], 'la scelta torna al server come `scelta`');
  assert.equal(esito.annullato, false);
  // al contrario: senza modello aperto (nessun 409) niente carta; un altro errore passa com'è
  let chiesta = false;
  await caricaConLaCarta({ post: async () => ({ state: 'ready' }), corpo: { modelId: 'gemma' }, chiedi: async () => { chiesta = true; return 'chiudi'; } });
  assert.equal(chiesta, false);
  const altro = Object.assign(new Error('no'), { code: 'RUNTIME_FAILED', status: 500 });
  await assert.rejects(caricaConLaCarta({ post: async () => { throw altro; }, corpo: {}, chiedi: async () => 'chiudi' }), (e) => e === altro);
  assert.equal(datiCartaDueModelli(errore409('LOCAL_MODEL_CHOICE_REQUIRED', {})), null, 'senza nome aperto niente carta');
  // in inglese, dalla stessa chiave
  impostaLingua('en');
  const en = creaCartaDueModelli(datiCartaDueModelli(SCELTA()), () => {});
  assert.deepEqual(bottoni(en).map((b) => b.textContent), ['Close and open', 'Keep both', 'Cancel']);
  assert.match(en.textContent, /Another model is open/u);
  impostaLingua('it');
});

test('CDM-b «Tienili» assente con tieniPossibile 0, e la riga della memoria assente senza memoriaBytes', () => {
  impostaLingua('it');
  const d = datiCartaDueModelli(SCELTA({ tieniPossibile: 0, memoriaBytes: undefined }));
  assert.equal(d.tieni, false);
  assert.deepEqual(azioniCartaDueModelli(d).map(([a]) => a), ['chiudi', 'annulla']);
  const carta = creaCartaDueModelli(d, () => {});
  assert.deepEqual(bottoni(carta).map((b) => b.textContent), ['Chiudi e apri', 'Annulla']);
  assert.doesNotMatch(carta.textContent, /Memoria|GB/u);
  assert.match(carta.textContent, /Per aprire questo modello va chiuso/u);
  assert.deepEqual(azioniCartaDueModelli(datiCartaDueModelli(SCELTA())).map(([a]) => a), ['chiudi', 'tieni', 'annulla']);
  assert.equal(datiCartaDueModelli(SCELTA({ tieniPossibile: '1' })).tieni, true, 'il numero arriva anche come testo');
});

test('CDM-c la carta dice «in uso» dopo il 409 LOCAL_MODEL_IN_USE: niente «Chiudi e apri», «Tienili» solo se il motore ne tiene due', async () => {
  impostaLingua('it');
  const viste = []; const chiamate = [];
  const post = async (percorso, corpo) => {
    chiamate.push(corpo.scelta ?? null);
    if (chiamate.length === 1) throw SCELTA({ tieniPossibile: 0 });
    throw errore409('LOCAL_MODEL_IN_USE', { aperto: 'Qwen3 8B', apertoId: 'qwen3-8b', tieniPossibile: 0 });
  };
  const esito = await caricaConLaCarta({ post, corpo: { modelId: 'gemma' }, chiedi: async (d) => { viste.push(d); return viste.length === 1 ? 'chiudi' : 'annulla'; } });
  assert.deepEqual(chiamate, [null, 'chiudi'], 'dopo «in uso» e Annulla nessuna terza chiamata');
  assert.equal(viste[1].stato, 'in-uso');
  const carta = creaCartaDueModelli(viste[1], () => {});
  assert.equal(carta.dataset.dueModelli, 'in-uso');
  assert.match(carta.textContent, /sta ancora rispondendo in un'altra conversazione/u);
  assert.deepEqual(bottoni(carta).map((b) => b.textContent), ['Annulla']);
  assert.deepEqual(azioniCartaDueModelli({ ...viste[1], tieni: true }).map(([a]) => a), ['tieni', 'annulla']);
  assert.equal(esito.annullato, true);
});

test('CDM-f «Annulla» non fa nessuna chiamata e toglie la carta', async () => {
  impostaLingua('it');
  const chiamate = [];
  const contenitore = document.createElement('div');
  const post = async (percorso, corpo) => { chiamate.push(corpo); throw SCELTA(); };
  const attesa = caricaConLaCarta({ post, corpo: { modelId: 'gemma' }, chiedi: (d) => mostraCartaDueModelli(contenitore, d) });
  await new Promise((r) => setImmediate(r));
  const carta = contenitore.figli[0];
  assert.ok(carta, 'la carta è montata nel contenitore');
  bottoni(carta).find((b) => b.dataset.dueModelliAzione === 'annulla').click();
  const esito = await attesa;
  assert.equal(esito.annullato, true);
  assert.equal(chiamate.length, 1, 'nessuna seconda chiamata dopo Annulla');
  assert.equal(contenitore.figli.length, 0, 'la carta è sparita');
  // al contrario: «Chiudi e apri» dallo stesso contenitore richiama il server con la scelta
  const c2 = []; const post2 = async (p, corpo) => { c2.push(corpo.scelta ?? null); if (c2.length === 1) throw SCELTA(); return {}; };
  const attesa2 = caricaConLaCarta({ post: post2, corpo: { modelId: 'gemma' }, chiedi: (d) => mostraCartaDueModelli(contenitore, d) });
  await new Promise((r) => setImmediate(r));
  bottoni(contenitore.figli[0]).find((b) => b.dataset.dueModelliAzione === 'tieni').click();
  assert.equal((await attesa2).annullato, false);
  assert.deepEqual(c2, [null, 'tieni']);
});
