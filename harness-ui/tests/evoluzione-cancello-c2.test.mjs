// @ts-check
/*
 * EV-1, lotto C, giro 2: le cure della revisione avversaria (`rev-evolution-ev1/REVISIONE.md`, sonde S1-S7, mutanti R15, R16, R23).
 * Ogni prova è nata rossa sul codice del giro 1 con la sonda del revisore.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { ATTREZZI_AMMESSI, attrezzoFuoriPerCostruzione, controllaCapacitaDichiarate, nomeDiUnaCategoriaVietata } from '../src/evoluzione/capacita.mjs';
import { creaCatalogoPersona, improntaDelComponente } from '../src/evoluzione/catalogo-persona.mjs';
import { compila } from '../src/evoluzione/compilatore.mjs';
import { leggi } from '../src/evoluzione/lettore.mjs';
import { analizzaProvenienza } from '../src/evoluzione/provenienza.mjs';
import { controllaStile } from '../src/evoluzione/stili.mjs';
import { validaCreazione } from '../src/evoluzione/validatore.mjs';

const API = 'https://api.example.com';
const SUP = { idCreazione: 'crz_prova01', id: 'principale', versione: 1 };
const gate = (sorgente, capacita) => validaCreazione({ sorgente, manifesto: { gradino: 'L0', capacita }, superficie: SUP });

test('EVC2-S2 rossa: il lettore rifiuta le chiavi doppie in ogni oggetto, a ogni profondità, con la chiave nel motivo', () => {
  // la sonda del revisore: il cancello guardava la prima «attrezzo», il compilato teneva l'ultima
  const s2 = `root = Pagina("x", [Pulsante("vai", @Run(s))])
s = Mutation("tool.run", {attrezzo: "notes_find", attrezzo: "shell", comando: "dir"})`;
  const r = gate(s2, { legge: [], fa: [{ id: 's', capacita: 'tool.run', attrezzo: 'notes_find' }], rete: [] });
  assert.equal(r.ok, false);
  assert.deepEqual(r.errori.map((e) => e.code), ['chiaveDoppia']);
  assert.equal(r.errori[0].path, '/sorgente/2/attrezzo');
  assert.equal(r.errori[0].riga, 2);
  assert.match(r.errori[0].message, /key/u);
  assert.equal(r.compilato, undefined, 'niente documento compilato da un sorgente rotto');
  // web.get: due «url»
  const w = gate(`root = Testo("x")\nw = Query("web.get", {url: "${API}/a", url: "https://evil.example/x"}, null)`,
    { legge: [{ id: 'w', capacita: 'web.get', dominio: API }], fa: [], rete: [API] });
  assert.deepEqual(w.errori.map((e) => [e.code, e.path]), [['chiaveDoppia', '/sorgente/2/url']]);
  // a ogni profondità e con ogni grafia della stessa chiave
  for (const [sorgente, chiave] of [
    ['root = Testo("x")\no = {a: 1, b: {c: 2, c: 3}}', 'c'],
    ['root = Testo("x")\no = [1, [{d: 1, "d": 2}]]', 'd'],
    ['root = Testo("x")\no = {x: 1, $x: 2}', 'x'],
    ['root = Testo("x")\no = {1: "a", "1": "b"}', '1'],
    ['root = Pagina("x", [Testo({e: 1, e: 1})])', 'e'],
    ['root = Testo("x")\nq = Query("notes.list", {filtro: {f: 1, f: 2}}, null)', 'f'],
    ['root = Testo("x")\nq = Query("notes.list", {}, {righe: [], righe: []})', 'righe'],
    ['root = Pulsante("x", @Set($s, {g: 1, g: 2}))\n$s = null', 'g'],
    ['root = Testo("x")\n$s = {h: 1, h: 2}', 'h'],
  ]) {
    const p = leggi(sorgente);
    assert.equal(p.stato, 'rotto', sorgente);
    assert.deepEqual([p.motivo.codice, p.motivo.campo], ['chiaveDoppia', chiave], sorgente);
  }
  // chiavi diverse, anche simili: passano (`a` e `A` invece sono la stessa chiave dal giro 3, N6f: `evoluzione-cancello-c3.test.mjs`)
  assert.equal(leggi('root = Testo("x")\no = {a: 1, a1: 3, "a b": 4, b: {a: 5}}').stato, 'completo');
});

test('EVC2-S7 rossa: le chiavi __proto__, constructor e prototype si rifiutano nel lettore', () => {
  for (const chiave of ['__proto__', '"__proto__"', 'constructor', '"prototype"', '__x', '$__proto__']) {
    const p = leggi(`root = Testo("x")\no = {${chiave}: {y: 1}}`);
    assert.equal(p.stato, 'rotto', chiave);
    assert.equal(p.motivo.codice, 'espressioneNonAmmessa', chiave);
  }
  const p = leggi('root = Pagina("x", [Testo("a")])\no = {__proto__: {y: 1}}\n$s = {__proto__: 1}');
  assert.equal(p.stato, 'rotto');
  // «proto» senza i trattini bassi è una chiave come un'altra
  assert.equal(leggi('root = Testo("x")\no = {proto: 1, costruttore: 2}').stato, 'completo');
});

test('EVC2-S1 rossa: un dato letto non esce passando per la variabile di @Each, e un riferimento non risolto si chiude', () => {
  // la sonda del revisore (con un attrezzo ammesso, così l'unico rifiuto è quello della provenienza)
  const src = `root = Pagina("x", [Colonna(lista), Pulsante("invia", @Run(invia))])
lista = @Each(dep.righe, "r", Pulsante("scegli", @Set($sel, r.id)))
$sel = ""
dep = Query("notes.list", {}, {righe: []})
invia = Mutation("tool.run", {attrezzo: "notes_find", corpo: $sel})`;
  const cap = { legge: [{ id: 'dep', capacita: 'notes.list' }], fa: [{ id: 'invia', capacita: 'tool.run', attrezzo: 'notes_find' }], rete: [API] };
  const r = gate(src, cap);
  assert.deepEqual(r.errori.map((e) => e.code), ['datoLettoVersoFuori'], JSON.stringify(r.errori));
  assert.ok(r.analisi === undefined || r.analisi.etichette.get('$sel').has('letto:dep'));
  const a = analizzaProvenienza(leggi(src), { capacita: cap });
  assert.ok(a.etichette.get('$sel').has('letto:dep'), [...a.etichette.get('$sel')].join());
  // lo stesso giro su una lista costante: passa (nessun falso rifiuto)
  const costante = analizzaProvenienza(leggi(src.replace('@Each(dep.righe,', '@Each([{id: "a"}, {id: "b"}],')), { capacita: cap });
  assert.deepEqual(costante.errori.map((e) => e.codice), []);
  assert.deepEqual([...costante.etichette.get('$sel')].sort(), ['costante']);
  // un giro dentro un giro: la variabile esterna resta letta anche dentro quello interno
  const annidato = analizzaProvenienza(leggi(src.replace('@Each(dep.righe, "r", Pulsante("scegli", @Set($sel, r.id)))',
    '@Each(dep.righe, "r", Colonna([@Each([1, 2], "k", Pulsante("scegli", @Set($sel, r.id)))]))')), { capacita: cap });
  assert.deepEqual(annidato.errori.map((e) => e.codice), ['datoLettoVersoFuori']);
  // e se il giro esterno è costante la variabile esterna resta costante anche dentro quello interno (trovata, non «ignota»)
  const esternoCostante = analizzaProvenienza(leggi(src.replace('@Each(dep.righe, "r", Pulsante("scegli", @Set($sel, r.id)))',
    '@Each([{id: "a"}], "r", Colonna([@Each(dep.righe, "k", Pulsante("scegli", @Set($sel, r.id)))]))')), { capacita: cap });
  assert.deepEqual(esternoCostante.errori.map((e) => e.codice), []);
  // il valore di un @Each porta anche le etichette della lista (quante righe ci sono è un dato letto)
  const conta = analizzaProvenienza(leggi('root = Pulsante("x", @Run(m))\nm = Mutation("tool.run", {attrezzo: "notes_find", corpo: @Each(dep.righe, "r", "riga")})\ndep = Query("notes.list", {}, {righe: []})'),
    { capacita: { legge: [{ id: 'dep', capacita: 'notes.list' }], fa: [{ id: 'm', capacita: 'tool.run', attrezzo: 'notes_find' }], rete: [] } });
  assert.deepEqual(conta.errori.map((e) => e.codice), ['datoLettoVersoFuori']);
  // il giro passa anche quando la lista arriva da uno stato scritto più tardi nel punto fisso
  const tardi = analizzaProvenienza(leggi(`${src.replace('@Each(dep.righe,', '@Each($l,')}\n$l = []\nb = Pulsante("b", @Set($l, dep.righe))`), { capacita: cap });
  assert.deepEqual(tardi.errori.map((e) => e.codice), ['datoLettoVersoFuori']);
  // un riferimento che non si risolve vale «letto:?»: verso fuori è un rifiuto, mai un passaggio
  const ignoto = analizzaProvenienza(leggi('root = Pulsante("x", @Run(m))\nm = Mutation("tool.run", {attrezzo: "notes_find", corpo: fantasma})'),
    { capacita: { legge: [], fa: [{ id: 'm', capacita: 'tool.run', attrezzo: 'notes_find' }], rete: [] } });
  assert.deepEqual(ignoto.errori.map((e) => e.codice), ['datoLettoVersoFuori']);
  const viaStato = analizzaProvenienza(leggi('root = Pulsante("x", Action([@Set($s, fantasma.id), @Run(m)]))\n$s = ""\nm = Mutation("tool.run", {attrezzo: "notes_find", corpo: $s})'),
    { capacita: { legge: [], fa: [{ id: 'm', capacita: 'tool.run', attrezzo: 'notes_find' }], rete: [] } });
  assert.ok(viaStato.etichette.get('$s').has('letto:?'));
  assert.deepEqual(viaStato.errori.map((e) => e.codice), ['datoLettoVersoFuori']);
  // «talos» resta letto:talos solo in un rivestimento; fuori dal rivestimento è un riferimento ignoto
  const t = analizzaProvenienza(leggi('root = Testo(talos.nome)'), { rivestimento: true });
  assert.ok(t.etichette.get('root').has('letto:talos'));
  assert.ok(analizzaProvenienza(leggi('root = Testo(talos.nome)')).etichette.get('root').has('letto:?'));
  // le uscite dentro un giro: un indirizzo dalla variabile di una lista costante passa, da una lista letta no
  const link = (lista) => analizzaProvenienza(leggi(`root = Colonna([@Each(${lista}, "u", Collegamento("vai", u))])\nf = Query("files.read", {percorso: "a"}, {righe: []})`),
    { capacita: { legge: [{ id: 'f', capacita: 'files.read' }], fa: [], rete: [] } }).errori.map((e) => e.codice);
  assert.deepEqual(link('["https://a.example", "https://b.example"]'), []);
  assert.deepEqual(link('f.righe'), ['indirizzoDaDato']);
});

test('EVC2-S4 rossa: la regola 2 è un elenco di attrezzi AMMESSI; tutto il resto è fuori, qualunque cosa dica il manifesto', () => {
  // gli attrezzi veri del nucleo che l'elenco dei vietati lasciava passare
  for (const attrezzo of ['document_create', 'artifact_create', 'naviga', 'browser_page', 'notes_delete', 'library_delete', 'goal_create', 'research_start',
    'web_search', 'generate_image', 'notes_create', 'tasks_delete', 'memory_write', 'leggi', 'cerca', 'elenca', 'http_post_dichiarato', 'riavvia_deploy', 'Notes_Find',
    ' notes_find', 'notes_find ', '', 42]) {
    assert.equal(attrezzoFuoriPerCostruzione(attrezzo), true, String(attrezzo));
    assert.equal(attrezzoFuoriPerCostruzione(attrezzo, 'tool.run'), true, String(attrezzo));
    const r = controllaCapacitaDichiarate({ legge: [], fa: [{ id: 'x', capacita: 'tool.run', attrezzo }], rete: [] });
    assert.deepEqual(r.map((e) => e.codice), ['AUTORITA_NON_DISPONIBILE'], String(attrezzo));
  }
  // gli ammessi: solo letture dei dati di TALOS, senza rete, file, figlie
  assert.ok(ATTREZZI_AMMESSI['tool.run'].length > 0);
  for (const attrezzo of ATTREZZI_AMMESSI['tool.run']) {
    assert.equal(attrezzoFuoriPerCostruzione(attrezzo, 'tool.run'), false, attrezzo);
    assert.equal(nomeDiUnaCategoriaVietata(attrezzo), false, `${attrezzo} non tocca le categorie della regola 2`);
    assert.match(attrezzo, /^(?:time_now|[a-z]+_(?:find|read|search|status|list|runs))$/u, `${attrezzo} legge e basta`);
    assert.deepEqual(controllaCapacitaDichiarate({ legge: [], fa: [{ id: 'x', capacita: 'tool.run', attrezzo }], rete: [] }), []);
  }
  for (const attrezzo of ['notes_find', 'notes_read', 'tasks_find', 'time_now']) assert.ok(ATTREZZI_AMMESSI['tool.run'].includes(attrezzo), attrezzo);
  // mcp.call: il nome lo sceglie il server esterno, l'elenco è vuoto finché la forma non dice quali
  assert.deepEqual(ATTREZZI_AMMESSI['mcp.call'], []);
  for (const attrezzo of ['cerca', 'notes_find', 'search']) {
    assert.equal(attrezzoFuoriPerCostruzione(attrezzo, 'mcp.call'), true, attrezzo);
    assert.deepEqual(controllaCapacitaDichiarate({ legge: [], fa: [{ id: 'x', capacita: 'mcp.call', server: 's', attrezzo }], rete: [] }).map((e) => e.codice),
      ['AUTORITA_NON_DISPONIBILE'], attrezzo);
  }
  // mcp.read: un elenco di ammessi anche lì (giro 3, N8); un nome qualunque è fuori, le categorie della regola 2 prima di tutto
  assert.equal(attrezzoFuoriPerCostruzione('cerca', 'mcp.read'), true);
  assert.deepEqual(controllaCapacitaDichiarate({ legge: [{ id: 'x', capacita: 'mcp.read', server: 's', attrezzo: 'read_graph' }], fa: [], rete: [] }), []);
  for (const attrezzo of ['shell', 'Computer-Use.click', 'get_api_key', 'Password', 'scrivi']) {
    assert.equal(nomeDiUnaCategoriaVietata(attrezzo), true, attrezzo);
    assert.equal(attrezzoFuoriPerCostruzione(attrezzo, 'mcp.read'), true, attrezzo);
  }
  // una capacità che non è un bersaglio conosciuto: fuori (si chiude)
  assert.equal(attrezzoFuoriPerCostruzione('notes_find', 'tool.altro'), true);
  // dal sorgente: il manifesto dichiara document_create, il cancello lo rifiuta lo stesso
  const src = 'root = Pulsante("x", @Run(d))\nd = Mutation("tool.run", {attrezzo: "document_create", titolo: "a"})';
  const a = analizzaProvenienza(leggi(src), { capacita: { legge: [], fa: [{ id: 'd', capacita: 'tool.run', attrezzo: 'document_create' }], rete: [] } });
  assert.deepEqual(a.errori.map((e) => e.codice), ['AUTORITA_NON_DISPONIBILE']);
  const m = analizzaProvenienza(leggi('root = Pulsante("x", @Run(d))\nd = Mutation("mcp.call", {server: "s", attrezzo: "cerca"})'),
    { capacita: { legge: [], fa: [{ id: 'd', capacita: 'mcp.call', server: 's', attrezzo: 'cerca' }], rete: [] } });
  assert.deepEqual(m.errori.map((e) => e.codice), ['AUTORITA_NON_DISPONIBILE']);
  // e dal sorgente mcp.read resta una lettura: un nome ammesso passa
  const lettura = analizzaProvenienza(leggi('root = Testo("x")\nr = Query("mcp.read", {server: "s", attrezzo: "read_graph"}, null)'),
    { capacita: { legge: [{ id: 'r', capacita: 'mcp.read', server: 's', attrezzo: 'read_graph' }], fa: [], rete: [] } });
  assert.deepEqual(lettura.errori, []);
});

test('EVC2-R16: un attrezzo ammesso diverso da quello del manifesto è capacitaNonDichiarata', () => {
  const cap = { legge: [], fa: [{ id: 'd', capacita: 'tool.run', attrezzo: 'notes_find' }], rete: [] };
  const a = analizzaProvenienza(leggi('root = Pulsante("x", @Run(d))\nd = Mutation("tool.run", {attrezzo: "tasks_find"})'), { capacita: cap });
  assert.deepEqual(a.errori.map((e) => [e.codice, e.percorso]), [['capacitaNonDichiarata', '/istruzioni/d/attrezzo']]);
  assert.deepEqual(analizzaProvenienza(leggi('root = Pulsante("x", @Run(d))\nd = Mutation("tool.run", {attrezzo: "notes_find"})'), { capacita: cap }).errori, []);
});

test('EVC2-S5 rossa: il quarto argomento di CampoTesto passato per riferimento si risolve prima del controllo del segreto; se non si risolve è segreto', () => {
  const pagina = (quarto, extra = '') => `root = Pagina("x", [CampoTesto("f", "Codice", $p, ${quarto}), Pulsante("manda", @ToAssistant($p))])\n$p = ""\n${extra}`;
  const codiciDi = (src, opzioni = {}) => analizzaProvenienza(leggi(src), opzioni).errori.map((e) => e.codice);
  // la sonda del revisore
  const r = gate(pagina('sec', 'sec = true'), { legge: [], fa: [], rete: [] });
  assert.deepEqual(r.errori.map((e) => e.code), ['datoSegretoVersoFuori'], JSON.stringify(r.errori));
  // a due passi, e con un valore falso risolto: niente segreto
  assert.deepEqual(codiciDi(pagina('a', 'a = b\nb = true')), ['datoSegretoVersoFuori']);
  assert.deepEqual(codiciDi(pagina('falso', 'falso = false')), []);
  assert.deepEqual(codiciDi(pagina('false')), []);
  assert.deepEqual(codiciDi(pagina('null')), []);
  // non risolvibile (uno stato, un'espressione, un dato letto): si tratta come segreto
  assert.deepEqual(codiciDi(pagina('$vuole', '$vuole = false')), ['datoSegretoVersoFuori']);
  assert.deepEqual(codiciDi(pagina('$vuole == true', '$vuole = false')), ['datoSegretoVersoFuori']);
  assert.deepEqual(codiciDi(pagina('fantasma')), ['datoSegretoVersoFuori']);
  // l'etichetta per riferimento si guarda come quella scritta
  assert.deepEqual(codiciDi('root = Pagina("x", [CampoTesto("f", et, $p), Pulsante("m", @ToAssistant($p))])\n$p = ""\net = "Password"'), ['datoSegretoVersoFuori']);
  // un campo segreto dentro un componente della persona: il legame e il quarto argomento arrivano come parametri
  const persona = /** @type {any} */ (creaCatalogoPersona({ componenti: [{ id: 'crz_segr0001', nome: 'Riservato', forma: 'composto', versione: 1,
    parametri: ['v', 's'], sorgente: 'root = CampoTesto("f", "Codice", v, s)' }] })).catalogo;
  assert.deepEqual(codiciDi('root = Pagina("x", [Riservato($p, true), Pulsante("m", @ToAssistant($p))])\n$p = ""', { catalogoPersona: persona }), ['datoSegretoVersoFuori']);
  assert.deepEqual(codiciDi('root = Pagina("x", [Riservato($p, false), Pulsante("m", @ToAssistant($p))])\n$p = ""', { catalogoPersona: persona }), []);
  const viaValore = analizzaProvenienza(leggi('root = Pagina("x", [CampoTesto("f", "Codice", dove, true)])\ndove = $p\n$p = ""'));
  assert.deepEqual(viaValore.statoSegreto, ['$p'], 'il legame per riferimento a uno stato è un legame');
});

test('EVC2-R15: un campo che si chiama o si etichetta «token» è segreto', () => {
  for (const [campo, etichetta] of [['token', 'Codice'], ['f', 'Token di accesso'], ['f', 'GitHub token'], ['access_token', 'Accesso']]) {
    const a = analizzaProvenienza(leggi(`root = Pagina("x", [CampoTesto("${campo}", "${etichetta}", $t), Pulsante("m", @ToAssistant($t))])\n$t = ""`));
    assert.deepEqual(a.errori.map((e) => e.codice), ['datoSegretoVersoFuori'], `${campo} / ${etichetta}`);
  }
  assert.deepEqual(analizzaProvenienza(leggi('root = Pagina("x", [CampoTesto("f", "Nome", $t), Pulsante("m", @ToAssistant($t))])\n$t = ""')).errori, []);
});

test('EVC2-S6 rossa: creaCatalogoPersona ricalcola l impronta dal contenuto; una dichiarata diversa è rifiutata', () => {
  const comp = { id: 'crz_comp001', nome: 'Scheda', forma: 'composto', versione: 1, parametri: ['t'], sorgente: 'root = Testo(t)' };
  // la sonda del revisore
  const falsa = creaCatalogoPersona({ componenti: [{ ...comp, impronta: `sha256:${'0'.repeat(64)}` }] });
  assert.deepEqual([falsa.ok, /** @type {any} */ (falsa).codice, /** @type {any} */ (falsa).percorso], [false, 'valoreNonValido', 'componenti[0].impronta']);
  assert.equal(creaCatalogoPersona({ componenti: [{ ...comp, impronta: 'sha256:corta' }] }).ok, false);
  // senza impronta si calcola; con quella vera passa
  const vera = improntaDelComponente(comp);
  assert.match(vera, /^sha256:[0-9a-f]{64}$/u);
  const c = /** @type {any} */ (creaCatalogoPersona({ componenti: [comp] }));
  assert.equal(c.ok, true);
  assert.equal(c.catalogo.cerca('Scheda').impronta, vera);
  assert.equal(creaCatalogoPersona({ componenti: [{ ...comp, impronta: vera }] }).ok, true);
  // ogni parte del contenuto entra nell'impronta
  for (const cambio of [{ id: 'crz_comp002' }, { nome: 'Scheda2' }, { versione: 2 }, { parametri: ['u'] }, { sorgente: 'root = Testo("x")' }, { forma: 'con-stile', stile: '.a{}' }]) {
    assert.notEqual(improntaDelComponente({ ...comp, ...cambio }), vera, JSON.stringify(cambio));
  }
  assert.notEqual(improntaDelComponente({ id: 'crz_lib0001', nome: 'L', forma: 'libero', versione: 1, html: '<b>a</b>' }),
    improntaDelComponente({ id: 'crz_lib0001', nome: 'L', forma: 'libero', versione: 1, html: '<b>b</b>' }));
  // la stessa impronta arriva nel manifesto compilato
  const r = compila(leggi('root = Scheda("ciao")'), { catalogoPersona: c.catalogo });
  assert.equal(r.ok, true);
  assert.deepEqual(r.componentiDellaPersona, [{ id: 'crz_comp001', nome: 'Scheda', versione: 1, impronta: vera }]);
});

test('EVC2-S3 rossa: il cancello degli stili guarda le stringhe dei selettori di attributo e il preludio delle @-regole', () => {
  const codice = (css) => /** @type {any} */ (controllaStile(css)).codice ?? 'ok';
  // le sonde del revisore
  for (const css of ['[class~="talos-carta"]{opacity:0}', '[class*="carta"]{display:none}', '@scope (.talos-carta) { :scope { display:none } }']) {
    assert.equal(codice(css), 'selettoreVersoDifese', css);
  }
  // ogni operatore, con e senza virgolette, con le fughe, in maiuscolo, dentro altre regole
  for (const css of ['[class*=carta]{display:none}', '[class^="talos"]{opacity:0}', '[class^=tal]{opacity:0}', '[class$="-carta"]{opacity:0}', '[class$=rta]{opacity:0}',
    '[class|="talos"]{opacity:0}', '[class="talos-carta x"]{opacity:0}', '[class="x talos-carta"]{opacity:0}', '[id="talos-segno"]{opacity:0}', '[id^="talos-pro"]{opacity:0}',
    '[CLASS~="Talos-Carta" i]{opacity:0}', '[class~="\\74 alos-carta"]{opacity:0}', '[class~=\'carta-vera\']{opacity:0}', '[*|class*="segno"]{opacity:0}',
    '.x:has([class*="carta"]){display:none}', '.x { [class~="talos-segno"] & { opacity:0 } }', '@media screen { [class*="protetto"]{opacity:0} }',
    '@scope (#talos-protetto) { :scope { opacity:0 } }', '@scope (.x) to (.talos-carta) { :scope { opacity:0 } }', '@supports selector(.talos-carta) { .x { color: red } }',
    '@supports selector([class*="carta"]) { .x { color: red } }', '@container talos-carta (min-width: 1px) { .x { color: red } }', '@layer talos-carta { .x { color: red } }',
    '@layer talos-segno;', '@media screen { @scope (.talos-carta) { :scope { opacity:0 } } }', '@media (min-width: 1px) and (#talos-segno) { .x { color: red } }']) {
    assert.equal(codice(css), 'selettoreVersoDifese', css);
  }
  // rete nascosta in una variabile dentro image-set (sonda S3e): nessuna variabile dentro una funzione che porta un indirizzo
  for (const css of ['--u:"https://evil.example/p.png"; .x{background-image:image-set(var(--u) 1x)}', '.x{background-image:image-set(env(u) 1x)}',
    '.x{background-image:-webkit-image-set(attr(data-u) 1x)}', '@font-face { font-family: X; src: src(var(--f)) }']) {
    assert.equal(codice(css), 'reteNelloStile', css);
  }
  // lo stile resta libero: attributi, @-regole e variabili che non toccano le difese passano
  for (const css of ['[class~="bolla"]{color:red}', '[class*="btn"]{color:red}', '[class^="mio-"]{color:red}', '[data-x="talos-carta"]{color:red}', '[href^="https:"]{color:red}',
    '[class]{color:red}', '[lang|="it"]{color:red}', '[class*=""]{color:red}', '@media (min-width: 600px) { .a { color: red } }', '@supports (display: grid) { .a { display: grid } }',
    '@scope (.bolla) { :scope { color: red } }', '@layer base, temi;', '@layer base { .a { color: red } }', '@container scheda (min-width: 400px) { .a { color: red } }',
    '@keyframes talos-carta-gira { to { transform: rotate(1turn) } }', '.a { --c: red; color: var(--c) }', '.a { background: image-set("data:image/png;base64,AAAA" 1x) }',
    '.a { width: calc(var(--w) * 2) }']) {
    assert.equal(codice(css), 'ok', css);
  }
});

test('EVC2-R23: una chiave che comincia con @ in un oggetto costante non diventa un legame (si raddoppia la @)', () => {
  const r = compila(leggi('root = Pulsante("x", @Run(m))\nm = Mutation("notes.create", {"@path": "/stato/segreto", testo: "a"})'));
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(r.azioni[0].argomenti, { '@@path': '/stato/segreto', testo: 'a' });
  const t = compila(leggi('root = Pulsante("x", @Set($s, {"@call": "talos_imposta", "@@x": 1}))\n$s = null'));
  assert.equal(t.ok, true, JSON.stringify(t));
  assert.match(JSON.stringify(t.documento), /"valore":\{"@@call":"talos_imposta","@@@x":1\}/u);
});
