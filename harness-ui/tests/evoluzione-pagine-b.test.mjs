// @ts-check
/*
 * EV-1, lotto B (forma `FORMA-CODICE-EV1-027-2026-12-06.md`, «Lotto B»): lettore «TALOS pagine», compilatore in A2UI 1.0, cataloghi.
 * Le rosse della forma: ogni carattere letto una volta (contatore); riferimento irrisolto che non compare; `1+1` → `espressioneNonAmmessa`;
 * due compilazioni uguali byte per byte; un blocco v2 compilato con lo stesso ripiego testuale di `src/blocchi/catalogo.mjs:535`.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { ripiegoTestuale, TIPI } from '../src/blocchi/catalogo.mjs';
import { leggi as leggiBlocco } from '../src/blocchi/lettore.mjs';
import { COMPONENTI_DI_BASE, ID_CATALOGO_BASE, componenteDiBase, ripiegoDelDocumento, senzaTetti } from '../src/evoluzione/catalogo-base.mjs';
import { CATALOGO_PERSONA_VUOTO, creaCatalogoPersona } from '../src/evoluzione/catalogo-persona.mjs';
import { compila, daBloccoADocumento, surfaceIdDi } from '../src/evoluzione/compilatore.mjs';
import { improntaDiTesto } from '../src/evoluzione/impronte.mjs';
import { crea, leggi } from '../src/evoluzione/lettore.mjs';

const PAGINA = `# una console di deploy
root = Pagina("Deploy", [titolo, campo, tab, lista, bott, se])
titolo = Titolo("Stato dei deploy", 2)
$filtro = ""
$aperto = false
deploy = Query("tool.run", {nome: "elenco_deploy"}, {righe: []}, 30)
riavvia = Mutation("tool.run", {nome: "riavvia", filtro: $filtro})
campo = CampoTesto("filtro", "Filtro", $filtro)
tab = Tabella("t1", "Deploy", [{id: "n", titolo: "Nome", tipo: "testo"}], [["a"], ["b"]])
lista = Colonna([@Each(deploy.righe, "r", Testo(r.nome))])
bott = Pulsante("Riavvia", Action([@Run(riavvia), @Set($filtro, ""), @ToAssistant("fatto")]))
se = $aperto && deploy.righe != null
  ? Testo("aperto")
  : Vuoto("chiuso")
`;

const fixture = (nome) => readFileSync(new URL(`./fixtures/blocchi/${nome}.txt`, import.meta.url), 'utf8');
const FIXTURE_DEGLI_11 = ['01-tabella', '02-grafico', '03-scelte', '04-modulo', '05-chiave-valore', '06-passi', '07-avviso', '40-cursore', '41-metriche', '42-confronto', '43-diagramma'];

test('EVB-B01 rossa: ogni carattere letto UNA volta, a qualunque taglio dei pezzi (contatore `letti`)', () => {
  const tutto = leggi(PAGINA);
  assert.equal(tutto.stato, 'completo', JSON.stringify(tutto.motivo));
  assert.equal(tutto.letti, PAGINA.length);
  for (const taglio of [1, 2, 3, 7, 64]) {
    const l = crea();
    let prima = 0;
    for (let i = 0; i < PAGINA.length; i += taglio) {
      const pezzo = PAGINA.slice(i, i + taglio);
      const r = l.aggiungi(pezzo);
      assert.equal(r.stato, 'in-arrivo');
      assert.equal(r.letti - prima, pezzo.length, `taglio ${taglio}, pezzo ${i}: ogni carattere del pezzo una volta, nessuno del testo già letto`);
      prima = r.letti;
    }
    const fine = l.fine();
    assert.equal(fine.letti, PAGINA.length);
    assert.deepEqual(fine.istruzioni, tutto.istruzioni, `taglio ${taglio}`);
  }
  // stringhe con fughe e commenti fra i pezzi
  const s = 'root = Testo("a\\"b\\u00e8c\\n", "semplice") // fine\n';
  const l = crea();
  for (const c of s) l.aggiungi(c);
  const r = l.fine();
  assert.equal(r.letti, s.length);
  assert.equal(r.istruzioni[0].espr.arg[0].v, 'a"bèc\n');
});

test('EVB-B02 rossa: un riferimento irrisolto NON compare (nessun segnaposto); compare quando la sua istruzione è completa', () => {
  const l = crea();
  l.aggiungi('root = Pagina("x", [a, b, c])\na = Testo("ciao")\nb = Testo("mez');
  const primo = compila(l.istantanea(), { parziale: true });
  assert.equal(primo.ok, true);
  assert.deepEqual(primo.documento.createSurface.components.map((c) => c.id), ['root', 'a']);
  assert.deepEqual(primo.documento.createSurface.components[0].figli, ['a']);
  assert.doesNotMatch(JSON.stringify(primo.documento), /"b"|"c"|segnaposto|placeholder/u);
  l.aggiungi('zo")\n');
  l.aggiungi('c = Testo("fine")');
  const secondo = compila(l.istantanea(), { parziale: true });
  assert.deepEqual(secondo.documento.createSurface.components.map((c) => c.id), ['root', 'a', 'b'], 'c non è chiusa finché non arriva l a capo o la fine');
  const finale = compila(l.fine());
  assert.deepEqual(finale.documento.createSurface.components.map((c) => c.id), ['root', 'a', 'b', 'c']);
  // fuori dall'anteprima, un riferimento che manca è un errore, non un buco
  assert.equal(compila(leggi('root = Pagina("x", [a, z])\na = Testo("y")')).codice, 'riferimentoMancante');
  // nell'anteprima il riferimento irrisolto dentro un argomento manca, senza segnaposto; il componente resta, come nei blocchi
  const parz = compila(leggi('root = Pagina(t, [Testo(u)])\nt = "Titolo"'), { parziale: true });
  assert.deepEqual(parz.documento.createSurface.components, [{ id: 'root', component: 'Pagina', titolo: 'Titolo', figli: ['root_figli_0'] },
    { id: 'root_figli_0', component: 'Testo' }]);
});

test('EVB-B03 rossa: `1+1` e il resto fuori dal profilo → espressioneNonAmmessa', () => {
  for (const s of ['a = 1+1', 'a = 2 * 3', 'a = x - 1', 'a = 7 % 2', 'a = 4 / 2', 'a = x[0]\nx = [1]', 'root = Testo(a.__proto__)', 'root = Testo(a.constructor)',
    'a = @Fetch("u")', 'a = @Count(x)', 'a = foo(1)', 'a = Testo("x").testo', 'a = ~1', 'a = 1 ^ 2', 'a = 1; b = 2', 'a = 1 & 2']) {
    const r = leggi(s);
    assert.equal(r.stato, 'rotto', s);
    assert.equal(r.motivo.codice, 'espressioneNonAmmessa', `${s}: ${JSON.stringify(r.motivo)}`);
  }
  // ammessi: numero negativo, confronti, logica, ternario, campo, commenti
  for (const s of ['a = -1', 'a = $x >= -2 && !($y == "z") || b.c.d', 'a = $x ? 1 : 2', '# commento\na = 1 // dopo']) assert.equal(leggi(s).stato, 'completo', s);
  // Query e Mutation solo come lato destro intero; il nome dell'azione solo scritto
  assert.equal(leggi('a = Pagina("x", [Query("web.get", {}, null)])').motivo.codice, 'espressioneNonAmmessa');
  assert.equal(compila(leggi('root = Pagina("x", [])\nn = "notes.create"\nm = Mutation(n, {})')).codice, 'azioneDaDato');
  assert.equal(leggi('root = Pulsante("x", @Run("riavvia"))').motivo.codice, 'azioneDaDato');
});

test('EVB-B04 rossa: due compilazioni uguali byte per byte (anche a pezzi diversi); createSurface 1.0 senza theme, id root, surfaceId a cinque parti', () => {
  const opzioni = { idCreazione: 'crz_deploy01', superficie: 'console', versione: 3, posto: 'pagina', istanza: 2 };
  const a = JSON.stringify(compila(leggi(PAGINA), opzioni));
  const l = crea();
  for (let i = 0; i < PAGINA.length; i += 5) l.aggiungi(PAGINA.slice(i, i + 5));
  const b = JSON.stringify(compila(l.fine(), opzioni));
  assert.equal(a, b);
  assert.equal(improntaDiTesto(a), improntaDiTesto(JSON.stringify(compila(leggi(PAGINA), opzioni))));
  const r = JSON.parse(a);
  assert.equal(r.ok, true, a);
  const cs = r.documento.createSurface;
  assert.equal(r.documento.version, '1.0');
  assert.equal(cs.catalogId, ID_CATALOGO_BASE);
  assert.equal(Object.hasOwn(cs, 'theme'), false);
  assert.equal(cs.surfaceId, 'crz_deploy01.console.3.pagina.2');
  assert.equal(surfaceIdDi(opzioni), cs.surfaceId);
  assert.equal(cs.components[0].id, 'root');
  assert.equal(new Set(cs.components.map((c) => c.id)).size, cs.components.length, 'id unici');
  for (const c of cs.components) assert.match(c.id, /^[A-Za-z_][A-Za-z0-9_]*$/u);
  // le letture e le azioni escono a parte, per il server; nel documento solo i legami
  assert.deepEqual(r.letture.map((x) => [x.id, x.capacita, x.aggiornaOgni]), [['deploy', 'tool.run', 30]]);
  assert.deepEqual(r.azioni.map((x) => [x.id, x.azione]), [['riavvia', 'tool.run']]);
  const perId = Object.fromEntries(cs.components.map((c) => [c.id, c]));
  assert.deepEqual(perId.filtro ?? perId.campo, { id: 'campo', component: 'CampoTesto', campo: 'filtro', etichetta: 'Filtro', valore: { '@path': '/stato/filtro' } });
  assert.deepEqual(perId.lista.figli, { componentId: 'lista_figli_0_modello', path: '/dati/deploy/righe' });
  assert.deepEqual(perId.lista_figli_0_modello.testo, { '@path': 'nome' });
  const seq = perId.bott.azione.functionCall;
  assert.equal(seq['@call'], 'talos_sequenza');
  assert.deepEqual(seq.args.azioni[0], { event: { name: 'tool.run', context: { talos_istruzione: 'riavvia', argomenti: { nome: 'riavvia', filtro: { '@path': '/stato/filtro' } } } } });
  assert.deepEqual(seq.args.azioni[1], { functionCall: { '@call': 'talos_imposta', args: { percorso: '/stato/filtro', valore: '' } } });
  assert.deepEqual(seq.args.azioni[2], { event: { name: 'talos_chat_send', context: { testo: 'fatto' } } });
  assert.equal(perId.se.component, 'Se');
  assert.equal(perId.se.se['@call'], 'talos_e');
  assert.deepEqual(cs.dataModel, { stato: { filtro: '', aperto: false }, dati: { deploy: { righe: [] } }, esiti: { riavvia: { status: 'idle' } } });
});

test('EVB-B05 rossa: un blocco v2 diventa documento col ripiego testuale ESATTO di catalogo.mjs:535, per gli 11 tipi', () => {
  const visti = new Set();
  for (const nome of FIXTURE_DEGLI_11) {
    const letto = leggiBlocco(fixture(nome));
    assert.equal(letto.stato, 'completo', nome);
    const blocco = letto.blocco;
    visti.add(blocco.tipo);
    const d = daBloccoADocumento(blocco, { idCreazione: 'crz_chat0001' });
    assert.equal(d.ok, true, `${nome}: ${JSON.stringify(d)}`);
    assert.equal(d.documento.createSurface.components[0].id, 'root');
    for (const lingua of ['en', 'it']) {
      const atteso = ripiegoTestuale(blocco, { lingua });
      assert.notEqual(atteso, '');
      assert.equal(ripiegoDelDocumento(d.documento, { lingua }), atteso, `${nome} ${lingua}`);
    }
    // lo stesso sorgente, letto dal profilo nuovo e compilato, dice le stesse parole
    const c = compila(leggi(fixture(nome)));
    assert.equal(c.ok, true, `${nome}: ${JSON.stringify(c)}`);
    assert.equal(ripiegoDelDocumento(c.documento), ripiegoTestuale(blocco), nome);
  }
  assert.deepEqual([...visti].sort(), [...TIPI].sort());
  // senza tetti di quantità: 600 righe passano (i blocchi ne tengono 500), lo schema resta
  const righe = Array.from({ length: 600 }, (_, i) => [`r${i}`]);
  const grande = daBloccoADocumento({ tipo: 'tabella', id: 't', colonne: [{ id: 'a', titolo: 'A', tipo: 'testo' }], righe });
  assert.equal(grande.ok, true, JSON.stringify(grande).slice(0, 200));
  assert.equal(daBloccoADocumento({ tipo: 'tabella', id: 't', colonne: [], righe: [] }).codice, 'valoreNonValido', 'il minimo resta');
  assert.equal(daBloccoADocumento({ tipo: 'tabella', id: 't', colonne: [{ id: 'a', titolo: 'A', tipo: 'testo' }], righe: [], extra: 1 }).codice, 'campoFuoriSchema');
  assert.equal(daBloccoADocumento({ tipo: 'inventato', id: 't' }).codice, 'tipoSconosciuto');
  assert.equal(daBloccoADocumento({ tipo: '__proto__', id: 't' }).codice, 'tipoSconosciuto');
  const libera = senzaTetti({ t: 'lista', di: { t: 'testo', massimo: 3 }, massimo: 5, minimo: 1 });
  assert.deepEqual([libera.massimo, libera.di.massimo, libera.minimo], [Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY, 1]);
});

test('EVB-B06: catalogo di base: gli 11 blocchi più i componenti di pagina; Scena3D e VistaAperta di L1; nomi in PascalCase', () => {
  for (const n of ['Tabella', 'Grafico', 'Scelte', 'Modulo', 'ChiaveValore', 'Passi', 'Avviso', 'Cursore', 'Metriche', 'Confronto', 'Diagramma',
    'Pagina', 'Colonna', 'Riga', 'Griglia', 'Sezione', 'Schede', 'Testo', 'Titolo', 'Collegamento', 'Immagine', 'Elenco', 'ElencoConDettaglio', 'CampoTesto',
    'Selettore', 'Interruttore', 'Pulsante', 'Azioni', 'Creazione']) assert.ok(componenteDiBase(n), n);
  for (const n of COMPONENTI_DI_BASE) assert.match(n, /^[A-Z][A-Za-z0-9]*$/u);
  assert.equal(componenteDiBase('Scena3D').gradino, 'L1');
  assert.equal(componenteDiBase('VistaAperta').gradino, 'L1');
  assert.equal(componenteDiBase('Tabella').gradino, 'L0');
  const r = compila(leggi('root = Pagina("x", [Scena3D("galassia")])'));
  assert.deepEqual(r.gradini, ['L0', 'L1']);
  assert.equal(compila(leggi('root = Pagina("x", [Inventato("a")])')).codice, 'componenteFuoriCatalogo');
  assert.equal(compila(leggi('root = Testo("a", "semplice", "troppo")')).codice, 'campoFuoriSchema');
  assert.equal(compila(leggi('root = Pagina("x")')).codice, 'campoMancante');
  assert.equal(compila(leggi('root = Testo("a", "grassetto")')).codice, 'valoreNonValido');
  // un interattivo senza etichetta: la completa la cornice, con un avviso (mai una rottura)
  const p = compila(leggi('root = Pagina("x", [Pulsante(t)])\nt = $vuoto\n$vuoto = ""'));
  assert.equal(p.ok, true);
});

test('EVB-B07: catalogo della persona: composti espansi nella base col loro @catalogId, liberi di L1, nomi della base rifiutati', () => {
  const c = creaCatalogoPersona({ numero: 3, componenti: [
    { id: 'crz_scheda01', nome: 'Scheda', forma: 'composto', versione: 1, parametri: ['titolo', 'corpo'], sorgente: 'root = Sezione(titolo, [Testo(corpo)])' },
    { id: 'crz_bolla001', nome: 'Bolla', forma: 'con-stile', versione: 2, parametri: ['t'], sorgente: 'root = Scheda(t, t)', stile: '.bolla { color: red }' },
    { id: 'crz_libero01', nome: 'Orbita', forma: 'libero', versione: 1, parametri: ['n'], html: '<canvas></canvas>' },
  ] });
  assert.equal(c.ok, true, JSON.stringify(c));
  const cat = /** @type {any} */ (c).catalogo;
  assert.equal(cat.id, 'talos:catalogo/persona/3');
  const r = compila(leggi('root = Pagina("x", [Bolla("ciao"), Orbita(5)])'), { catalogoPersona: cat });
  assert.equal(r.ok, true, JSON.stringify(r));
  const comp = r.documento.createSurface.components;
  const bolla = comp.find((x) => x.component === 'Bolla');
  assert.equal(bolla['@catalogId'], 'talos:catalogo/persona/3');
  assert.equal(bolla.stile, improntaDiTesto('.bolla { color: red }'));
  const scheda = comp.find((x) => x.id === bolla.contenuto);
  assert.equal(scheda.component, 'Scheda');
  const sezione = comp.find((x) => x.id === scheda.contenuto);
  assert.deepEqual([sezione.component, sezione.titolo], ['Sezione', 'ciao']);
  assert.equal(comp.find((x) => x.id === sezione.figli[0]).testo, 'ciao');
  assert.deepEqual(r.gradini, ['L0', 'L1'], 'il libero porta la creazione a L1');
  assert.deepEqual(r.componentiDellaPersona.map((x) => x.nome).sort(), ['Bolla', 'Orbita', 'Scheda']);
  assert.match(ripiegoDelDocumento(r.documento), /ciao/u);
  // rifiuti
  const no = (componente) => creaCatalogoPersona({ componenti: [{ id: 'crz_aaaaaa1', nome: 'Nuovo', forma: 'composto', versione: 1, sorgente: 'root = Testo("a")', ...componente }] });
  assert.equal(no({ nome: 'Tabella' }).ok, false, 'un nome della base non si ridefinisce');
  assert.equal(no({ nome: 'Pagina' }).ok, false);
  assert.equal(/** @type {any} */ (no({ sorgente: 'root = Testo("a")\nq = Query("web.get", {}, null)' })).codice, 'capacitaNonDichiarata', 'nessuna capacità sua');
  assert.equal(/** @type {any} */ (no({ sorgente: 'a = Testo("a")' })).codice, 'nessunaRadice');
  assert.equal(/** @type {any} */ (no({ extra: 1 })).codice, 'campoFuoriSchema');
  assert.equal(compila(leggi('root = Bolla("x")'), { catalogoPersona: CATALOGO_PERSONA_VUOTO }).codice, 'componenteFuoriCatalogo');
  // un composto che si richiama: troppoGrande, mai una pila esaurita
  const giro = creaCatalogoPersona({ componenti: [{ id: 'crz_giro0001', nome: 'Giro', forma: 'composto', versione: 1, sorgente: 'root = Colonna([Giro()])' }] });
  assert.equal(compila(leggi('root = Giro()'), { catalogoPersona: /** @type {any} */ (giro).catalogo }).codice, 'troppoGrande');
});

test('EVB-B08: tetti di risorsa e continuazioni di riga (OpenUI §1.4); niente tetti d aspetto', () => {
  assert.equal(crea({ tettoCaratteri: 10 }).aggiungi('root = Testo("12345")').motivo.codice, 'troppoGrande');
  const profondo = `root = ${'Colonna(['.repeat(300)}Testo("x")${'])'.repeat(300)}`;
  assert.equal(leggi(profondo).motivo.codice, 'troppoGrande');
  const lunga = `root = Elenco([${Array.from({ length: 2000 }, (_, i) => `Testo("v${i}")`).join(', ')}])`;
  const r = compila(leggi(lunga));
  assert.equal(r.ok, true, 'nessun tetto sul numero di componenti');
  assert.equal(r.documento.createSurface.components.length, 2001);
  // un'istruzione continua dentro le parentesi e quando la riga dopo comincia con «?»
  const p = leggi('root = Pagina(\n  "x",\n  [a]\n)\na = $s\n  ? Testo("si")\n  : Testo("no")\n$s = true');
  assert.equal(p.stato, 'completo', JSON.stringify(p.motivo));
  assert.deepEqual(p.istruzioni.map((x) => x.nome), ['root', 'a', '$s']);
  assert.equal(leggi('root = Testo("a"').motivo.codice, 'bloccoIncompleto');
  assert.equal(leggi('root = $s ?').motivo.codice, 'bloccoIncompleto');
  assert.equal(leggi('Testo("a")').motivo.codice, 'sintassi', 'più severo di OpenUI: una riga senza «nome =» è rotta');
  assert.equal(leggi('').motivo.codice, 'nessunaRadice');
  assert.equal(compila(leggi('root = a\na = b\nb = a')).codice, 'riferimentoCircolare');
  // l'ultima definizione vince (OpenUI §2.4)
  const ultima = compila(leggi('root = Testo(t)\nt = "uno"\nt = "due"'));
  assert.equal(ultima.documento.createSurface.components[0].testo, 'due');
});
