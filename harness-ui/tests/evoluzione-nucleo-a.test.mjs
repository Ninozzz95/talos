// @ts-check
/*
 * EV-1, lotto A (forma `FORMA-CODICE-EV1-027-2026-12-06.md`): interruttore, schema del manifesto, impronte, stati, tetti.
 * Moduli puri di `src/evoluzione/`, che nessun file di oggi importa. Prove rosse della forma:
 * - IN_ANTEPRIMA → ATTIVA con attore `modello`, o con la persona ma senza `daFinestraPC` → `passaggioNonAmmesso`;
 * - le stesse chiavi in un altro ordine danno la stessa impronta (JSON canonico RFC 8785);
 * - la costante accesa senza `TALOS_DESKTOP_DATA_DIR` dà porte vuote (così il telefono, che fa girare lo stesso `server.mjs`, resta spento).
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { EVOLUZIONE_NEL_CODICE, porteDellEvoluzione, _porteConLaCostante } from '../src/evoluzione/interruttore.mjs';
import { validaManifesto, classeDelCambio, SCHEMA_DEL_MANIFESTO } from '../src/evoluzione/schema.mjs';
import { impronta, improntaDelManifesto, improntaDiTesto, eImpronta } from '../src/evoluzione/impronte.mjs';
import { passaggio, passaggioDellaCreazione, STATI_DELLA_VERSIONE } from '../src/evoluzione/stati.mjs';
import { TETTI } from '../src/evoluzione/tetti.mjs';

const H = (c) => `sha256:${c.repeat(64)}`;
function manifesto(sopra = {}) {
  return {
    schema: 'talos.evoluzione.creazione.v1',
    protocollo: { tep: '1.0', a2ui: '1.0', catalogo: 'talos:catalogo/nucleo/1', capacita: 'talos:capacita/1' },
    id: 'crz_01JDX4M7Q8',
    versione: 1,
    precedente: null,
    gradino: 'L0',
    origine: { tipo: 'fatta-qui', richiesta: { sessionId: 's_1', messageId: 'm_1' }, autore: { modello: 'prova', costruttore: null }, importataDa: null },
    testi: { voce: { en: 'Deploys', it: 'Deploy' } },
    posti: [{ tipo: 'voce-barra', etichetta: 'voce', icona: 'i-globe', apre: { superficie: 'principale' } }, { tipo: 'pagina', superficie: 'principale' }],
    ritocchi: [{ luogo: 'talos:voce/libreria', fa: 'sposta', dopo: 'talos:voce/chat' }],
    componentiDellaPersona: [],
    superfici: [{ id: 'principale', sorgente: H('a'), documento: H('b'), compilatore: 'tep-1.0.0' }],
    capacita: { legge: [{ id: 'deploy_api', capacita: 'web.get', dominio: 'https://api.example.com', aggiornaOgni: 300 }], fa: [], rete: ['https://api.example.com'] },
    tetti: { statoPrivatoByte: 1048576, lettureInsieme: 4 },
    prove: { fascicolo: null, esito: 'nessuna', controlli: 0 },
    impronte: { manifesto: H('c') },
    firma: null,
    ...sopra,
  };
}

test('EVA-01: la costante è spenta nel codice e le porte di serie sono vuote', async () => {
  assert.equal(EVOLUZIONE_NEL_CODICE, false);
  const p = await porteDellEvoluzione({ acceso: () => true, env: { TALOS_DESKTOP_DATA_DIR: 'C:/finta' } });
  assert.deepEqual(p, { acceso: false, perHttp: {}, perNucleo: {}, perRemoto: {} });
});

test('EVA-02 (rossa della forma): costante accesa senza TALOS_DESKTOP_DATA_DIR = porte vuote, il modulo del servizio non si carica', async () => {
  let caricato = 0;
  const carica = async () => { caricato += 1; return { creaPorteDellEvoluzione: () => ({ perHttp: { x: 1 }, perNucleo: { y: 1 }, perRemoto: {} }) }; };
  for (const env of [{}, { TALOS_DESKTOP_DATA_DIR: '' }, { TALOS_DESKTOP_DATA_DIR: '   ' }, { TALOS_DESKTOP_DATA_DIR: 7 }]) {
    const p = await _porteConLaCostante(true, { acceso: () => true, env, carica });
    assert.deepEqual(p, { acceso: false, perHttp: {}, perNucleo: {}, perRemoto: {} });
  }
  assert.equal(caricato, 0);
});

test('EVA-03: solo il vero true della funzione dal vivo accende; un errore spegne; costante spenta non accende mai', async () => {
  let caricato = 0;
  const carica = async () => { caricato += 1; return { creaPorteDellEvoluzione: ({ cartellaDati, accesoOra }) => ({ perHttp: { cartellaDati, ora: accesoOra() }, perNucleo: {}, perRemoto: {} }) }; };
  const env = { TALOS_DESKTOP_DATA_DIR: 'C:/T/dati-finti' };
  for (const acceso of [undefined, true, 'true', 1, () => 'true', () => 1, () => { throw new Error('x'); }, () => false]) {
    assert.equal((await _porteConLaCostante(true, { acceso, env, carica })).acceso, false, String(acceso));
  }
  assert.equal((await _porteConLaCostante(false, { acceso: () => true, env, carica })).acceso, false);
  assert.equal(caricato, 0);
  const accese = await _porteConLaCostante(true, { acceso: () => true, env, carica });
  assert.equal(accese.acceso, true);
  assert.deepEqual(accese.perHttp, { cartellaDati: 'C:/T/dati-finti', ora: true });
  assert.equal(caricato, 1);
});

test('EVA-04 (rossa della forma): stesse chiavi in altro ordine, stessa impronta; un valore diverso, impronta diversa', () => {
  const a = { b: 1, a: [1, { y: 'è', x: null }], c: 'testo' };
  const b = { c: 'testo', a: [1, { x: null, y: 'è' }], b: 1 };
  assert.equal(impronta(a), impronta(b));
  assert.match(impronta(a), /^sha256:[0-9a-f]{64}$/u);
  assert.notEqual(impronta(a), impronta({ ...a, b: 2 }));
  assert.notEqual(impronta([1, 2]), impronta([2, 1]));
  // RFC 8785: 1.0 e 1 sono lo stesso numero
  assert.equal(impronta({ n: 1.0 }), impronta({ n: 1 }));
  assert.throws(() => impronta({ n: Number.NaN }), { name: 'WorkflowCanonicalJsonError', message: /finite/u });
  assert.throws(() => impronta({ n: -0 }), { name: 'WorkflowCanonicalJsonError', message: /Negative zero/u });
  assert.equal(improntaDiTesto('ciao'), 'sha256:b133a0c0e9bee3be20163d2ad31d6248db292aa6dcb1ee087a2aa50e0fc75ae2');
  assert.equal(eImpronta(impronta(a)), true);
  assert.equal(eImpronta('sha256:abc'), false);
});

test('EVA-05: l impronta del manifesto non guarda il campo delle impronte né la firma', () => {
  const m = manifesto();
  const x = improntaDelManifesto(m);
  assert.equal(improntaDelManifesto({ ...m, impronte: { manifesto: H('d') }, firma: { alg: 'Ed25519', chiave: 'dispositivo:1', valore: 'AAAA' } }), x);
  assert.notEqual(improntaDelManifesto({ ...m, versione: 2 }), x);
});

test('EVA-06: un manifesto completo passa; i quattro campi del protocollo sono quelli di TEP/1', () => {
  const r = validaManifesto(manifesto());
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(r.avvisi, []);
  assert.equal(SCHEMA_DEL_MANIFESTO, 'talos.evoluzione.creazione.v1');
});

test('EVA-07: un obbligatorio sconosciuto è un rifiuto `campoFuoriSchema`, col percorso', () => {
  const r = validaManifesto({ ...manifesto(), poteri: ['tutti'] });
  assert.deepEqual({ ok: r.ok, codice: r.codice, percorso: r.percorso }, { ok: false, codice: 'campoFuoriSchema', percorso: 'poteri' });
  const dentro = validaManifesto(manifesto({ capacita: { legge: [], fa: [], rete: [], concede: ['shell'] } }));
  assert.deepEqual([dentro.codice, dentro.percorso], ['campoFuoriSchema', 'capacita.concede']);
  const origine = validaManifesto(manifesto({ origine: { ...manifesto().origine, fiducia: 'piena' } }));
  assert.deepEqual([origine.codice, origine.percorso], ['campoFuoriSchema', 'origine.fiducia']);
});

test('EVA-08: campi mancanti, valori sbagliati, schema sconosciuto', () => {
  const senza = manifesto();
  delete senza.gradino;
  assert.deepEqual(pick(validaManifesto(senza)), ['campoMancante', 'gradino']);
  assert.deepEqual(pick(validaManifesto(manifesto({ gradino: 'L9' }))), ['valoreNonValido', 'gradino']);
  assert.deepEqual(pick(validaManifesto(manifesto({ schema: 'talos.evoluzione.creazione.v2' }))), ['valoreNonValido', 'schema']);
  assert.deepEqual(pick(validaManifesto(manifesto({ versione: 0 }))), ['valoreNonValido', 'versione']);
  assert.deepEqual(pick(validaManifesto(manifesto({ versione: 2 }))), ['campoMancante', 'precedente']);
  assert.deepEqual(pick(validaManifesto(manifesto({ precedente: H('e') }))), ['valoreNonValido', 'precedente']);
  assert.deepEqual(pick(validaManifesto(manifesto({ id: 'crz-1' }))), ['valoreNonValido', 'id']);
  assert.deepEqual(pick(validaManifesto(manifesto({ superfici: [{ id: 'p', sorgente: 'sha256:1', documento: H('b'), compilatore: 'x' }] }))), ['valoreNonValido', 'superfici[0].sorgente']);
  assert.deepEqual(pick(validaManifesto(null)), ['valoreNonValido', '']);
  const doppia = manifesto().superfici[0];
  assert.deepEqual(pick(validaManifesto(manifesto({ superfici: [doppia, { ...doppia }] }))), ['valoreNonValido', 'superfici[1].id']);
  assert.deepEqual(pick(validaManifesto(manifesto({ firma: { alg: 'RSA', chiave: 'k', valore: 'v' } }))), ['valoreNonValido', 'firma.alg']);
  const conProto = JSON.parse('{"__proto__": {"x": 1}}');
  assert.equal(validaManifesto({ ...manifesto(), ...conProto }).ok, false);
});

test('EVA-09: estensioni: non `talos_*` scartata con avviso, `a2ui_*` rifiutata, `talos_*` conosciuta tenuta', () => {
  const m = manifesto({ metadata: { extensions: { talos_posto: 'pagina', altro_x: 1, talos_ignota: 2 } } });
  const r = validaManifesto(m);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(r.pulito.metadata, { extensions: { talos_posto: 'pagina' } });
  assert.deepEqual(r.avvisi.map((a) => a.percorso).sort(), ['metadata.extensions.altro_x', 'metadata.extensions.talos_ignota']);
  assert.equal(m.metadata.extensions.altro_x, 1, 'il manifesto di chi chiama non si tocca');
  const a2ui = validaManifesto(manifesto({ metadata: { extensions: { a2ui_tema: 'scuro' } } }));
  assert.deepEqual(pick(a2ui), ['campoFuoriSchema', 'metadata.extensions.a2ui_tema']);
});

test('EVA-10: una lingua che manca si copia dall altra con un avviso, mai una rottura', () => {
  const r = validaManifesto(manifesto({ testi: { voce: { en: 'Deploys' }, titolo: { it: 'Titolo' } } }));
  assert.equal(r.ok, true);
  assert.deepEqual(r.pulito.testi, { voce: { en: 'Deploys', it: 'Deploys' }, titolo: { en: 'Titolo', it: 'Titolo' } });
  assert.equal(r.avvisi.length, 2);
  assert.deepEqual(pick(validaManifesto(manifesto({ testi: { voce: {} } }))), ['campoMancante', 'testi.voce']);
});

test('EVA-11: classe del cambio C0, C1, C2', () => {
  const p = manifesto().protocollo;
  assert.equal(classeDelCambio(p, { ...p, tep: '1.3' }), 'C0');
  assert.equal(classeDelCambio(p, p), 'C0');
  assert.equal(classeDelCambio(p, { ...p, catalogo: 'talos:catalogo/nucleo/2' }), 'C2');
  assert.equal(classeDelCambio(p, { ...p, catalogo: 'talos:catalogo/nucleo/2' }, { migrazioni: ['catalogo:1>2'] }), 'C1');
  assert.equal(classeDelCambio(p, { ...p, tep: '2.0' }, { migrazioni: ['catalogo:1>2'] }), 'C2');
  assert.equal(classeDelCambio(p, { ...p, tep: '2.0' }, { migrazioni: ['tep:1>2'] }), 'C1');
  assert.equal(classeDelCambio(p, { ...p, tep: '0.9' }), 'C2', 'tornare a una maggiore più vecchia non è compatibile');
  assert.equal(classeDelCambio({ ...p, tep: '1.3' }, { ...p, tep: '1.1' }), 'C2', 'tornare a una minore più vecchia non è compatibile');
  assert.equal(classeDelCambio(p, { ...p, capacita: 'senza-numero' }), 'C2');
});

const pick = (r) => [r.codice, r.percorso];
const PERSONA_PC = { chi: 'persona', daFinestraPC: true };

test('EVA-12 (rossa della forma): IN_ANTEPRIMA → ATTIVA solo con la persona dalla finestra del PC', () => {
  assert.deepEqual(passaggio('IN_ANTEPRIMA', 'attiva', 'modello'), { ok: false, codice: 'passaggioNonAmmesso' });
  assert.deepEqual(passaggio('IN_ANTEPRIMA', 'attiva', { chi: 'modello', daFinestraPC: true }), { ok: false, codice: 'passaggioNonAmmesso' });
  assert.deepEqual(passaggio('IN_ANTEPRIMA', 'attiva', { chi: 'persona' }), { ok: false, codice: 'passaggioNonAmmesso' });
  assert.deepEqual(passaggio('IN_ANTEPRIMA', 'attiva', { chi: 'persona', daFinestraPC: 'true' }), { ok: false, codice: 'passaggioNonAmmesso' });
  assert.deepEqual(passaggio('IN_ANTEPRIMA', 'attiva', 'server'), { ok: false, codice: 'passaggioNonAmmesso' });
  assert.deepEqual(passaggio('IN_ANTEPRIMA', 'attiva', PERSONA_PC), { ok: true, stato: 'ATTIVA' });
});

test('EVA-13: la tabella del capitolo 8 è chiusa: ogni passaggio scritto vale, ogni altro no', () => {
  const ok = [
    [null, 'propose', 'modello', 'BOZZA'],
    ['BOZZA', 'write', 'modello', 'IN_SCRITTURA'],
    ['BOZZA', 'patch', 'modello', 'IN_SCRITTURA'],
    ['IN_SCRITTURA', 'patch', 'modello', 'IN_SCRITTURA'],
    ['IN_SCRITTURA', 'cancelloRosso', 'nucleo', 'ROTTA'],
    ['CONTROLLATA', 'anteprimaAperta', 'server', 'IN_ANTEPRIMA'],
    ['IN_ATTESA', 'anteprimaAperta', 'server', 'IN_ANTEPRIMA'],
    ['IN_ANTEPRIMA', 'nonOra', 'persona', 'IN_ATTESA'],
    ['IN_ANTEPRIMA', 'scarta', 'persona', 'SCARTATA'],
    ['IN_ATTESA', 'scarta', 'persona', 'SCARTATA'],
    ['ATTIVA', 'sostituita', PERSONA_PC, 'SOSTITUITA'],
    ['ATTIVA', 'quarantena', 'server', 'IN_QUARANTENA'],
    ['SOSTITUITA', 'tornaAQuesta', PERSONA_PC, 'ATTIVA'],
  ];
  for (const [da, ev, chi, a] of ok) assert.deepEqual(passaggio(da, ev, chi), { ok: true, stato: a }, `${da} ${ev}`);
  assert.deepEqual(passaggio('ATTIVA', 'provaDUsoSuperata', 'server'), { ok: true, stato: 'ATTIVA', buona: true });
  assert.deepEqual(passaggio('ROTTA', 'patch', 'modello', { riparazioni: 0 }), { ok: true, stato: 'IN_SCRITTURA' });
  assert.deepEqual(passaggio('ROTTA', 'patch', 'modello', { riparazioni: 1 }), { ok: true, stato: 'IN_SCRITTURA' });
  assert.deepEqual(passaggio('ROTTA', 'patch', 'modello', { riparazioni: TETTI.riparazioni }), { ok: false, codice: 'passaggioNonAmmesso', motivo: 'riparazioni' });
  assert.deepEqual(passaggio('ROTTA', 'patch', 'modello'), { ok: false, codice: 'passaggioNonAmmesso', motivo: 'riparazioni' });
  assert.deepEqual(passaggio('IN_SCRITTURA', 'submit', 'nucleo', { cancelloVerde: true }), { ok: true, stato: 'CONTROLLATA' });
  const no = [
    ['IN_SCRITTURA', 'submit', 'nucleo', {}], ['IN_SCRITTURA', 'submit', 'modello', { cancelloVerde: true }],
    ['IN_SCRITTURA', 'submit', 'nucleo', { cancelloVerde: 'true' }],
    ['SOSTITUITA', 'tornaAQuesta', 'persona'], ['ATTIVA', 'sostituita', 'persona'], ['ATTIVA', 'sostituita', 'modello'],
    ['IN_QUARANTENA', 'attiva', PERSONA_PC], ['SCARTATA', 'attiva', PERSONA_PC], ['CONTROLLATA', 'attiva', PERSONA_PC],
    ['ROTTA', 'submit', 'nucleo', { cancelloVerde: true }], ['BOZZA', 'write', 'persona'], [null, 'propose', 'persona'],
    ['ATTIVA', 'quarantena', 'modello'], ['ATTIVA', 'provaDUsoSuperata', 'modello'], ['IN_ANTEPRIMA', 'nonOra', 'modello'],
    ['IN_ANTEPRIMA', 'scarta', 'modello'], ['ATTIVA', 'attiva', PERSONA_PC], ['ATTIVA', 'inventato', PERSONA_PC],
    ['NON_ESISTE', 'propose', 'modello'], ['BOZZA', 'propose', 'modello'], ['BOZZA', 'toString', 'modello'],
    ['constructor', 'propose', 'modello'], ['IN_SCRITTURA', 'cancelloRosso', 'modello'],
  ];
  for (const [da, ev, chi, c] of no) assert.equal(passaggio(da, ev, chi, c).ok, false, `${da} ${ev} ${JSON.stringify(chi)}`);
  assert.deepEqual([...STATI_DELLA_VERSIONE].sort(), ['ATTIVA', 'BOZZA', 'CONTROLLATA', 'IN_ANTEPRIMA', 'IN_ATTESA', 'IN_QUARANTENA', 'IN_SCRITTURA', 'ROTTA', 'SCARTATA', 'SOSTITUITA']);
});

test('EVA-14: la creazione si spegne da chiunque, si riaccende solo dalla persona sul PC, si archivia spenta', () => {
  assert.deepEqual(passaggioDellaCreazione('ACCESA', 'spegni', 'modello'), { ok: true, stato: 'SPENTA' });
  assert.deepEqual(passaggioDellaCreazione('ACCESA', 'spegni', 'server'), { ok: true, stato: 'SPENTA' });
  assert.deepEqual(passaggioDellaCreazione('SPENTA', 'accendi', PERSONA_PC), { ok: true, stato: 'ACCESA' });
  assert.equal(passaggioDellaCreazione('SPENTA', 'accendi', 'modello').ok, false);
  assert.equal(passaggioDellaCreazione('SPENTA', 'accendi', { chi: 'persona' }).ok, false);
  assert.deepEqual(passaggioDellaCreazione('SPENTA', 'archivia', 'persona'), { ok: true, stato: 'ARCHIVIATA' });
  assert.equal(passaggioDellaCreazione('ACCESA', 'archivia', 'persona').ok, false);
  assert.equal(passaggioDellaCreazione('ARCHIVIATA', 'accendi', PERSONA_PC).ok, false);
});

test('EVA-15: i numeri stanno in un posto solo e sono quelli della forma', () => {
  assert.deepEqual({ ...TETTI }, {
    riparazioni: 2, erroriPerQuarantena: 3, finestraErroriMs: 600_000, caricamentiPerBuona: 3, versioniPrimaDellArchivio: 50,
    magazzinoByte: 5 * 1024 ** 3, avvisoMagazzino: 0.8, lettureInsiemePerCreazione: 4, lettureInsiemeInTutto: 16, tokenDelPrompt: 1500,
    ritmoAnteprimaMs: 33, caratteriDiRisorsa: 16 * 1024 ** 2, profonditaDiRisorsa: 256, espansioniDiRisorsa: 10_000, msDiCompilazione: 2_000, recordByte: 1024 ** 2,
  });
  assert.ok(Object.isFrozen(TETTI));
});
