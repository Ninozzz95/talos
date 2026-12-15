// @ts-check
/*
 * EV-1, lotto C (forma `FORMA-CODICE-EV1-027-2026-12-06.md`, «Lotto C»): validatore a strati, provenienza, cancello degli stili,
 * capacità, luoghi. Le rosse della forma (cap. 5, regola 4): `@Set` di un dato letto in `$x` e poi `Query` con `$x`; `Mutation` verso
 * fuori da `notes.list`; link da `files.read`; testo di `mcp.call` dentro `web.get`; campo segreto in `@ToAssistant`, in `notes.create` e
 * nello stato esportato; `url(https:…)`, `@import`, `@font-face` da rete → `reteNelloStile`, `data:` ammesso; `tool.run` verso shell o
 * computer use → rifiuto.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { CAPACITA, ID_CATALOGO_CAPACITA, attrezzoFuoriPerCostruzione, capacitaDi, controllaCapacitaDichiarate } from '../src/evoluzione/capacita.mjs';
import { creaCatalogoPersona } from '../src/evoluzione/catalogo-persona.mjs';
import { leggi } from '../src/evoluzione/lettore.mjs';
import { LUOGHI_FUORI_DAL_REGISTRO, VOCI_DI_TALOS, creaRegistroDeiLuoghi } from '../src/evoluzione/luoghi.mjs';
import { analizzaProvenienza, esportabile } from '../src/evoluzione/provenienza.mjs';
import { controllaStile } from '../src/evoluzione/stili.mjs';
import { validaCreazione } from '../src/evoluzione/validatore.mjs';

const API = 'https://api.example.com';
/** Le capacità dichiarate di un manifesto di prova: ogni Query e Mutation del sorgente, con la sua capacità. */
const dichiarate = (legge = [], fa = [], rete = [API]) => ({ legge, fa, rete });
const analizza = (sorgente, capacita, opzioni = {}) => {
  const p = leggi(sorgente);
  assert.equal(p.stato, 'completo', JSON.stringify(p.motivo));
  return analizzaProvenienza(p, { capacita, ...opzioni });
};
const codici = (a) => a.errori.map((e) => e.codice);

test('EVC-01 rossa: @Set di un dato letto in $x, poi Query verso fuori con $x → datoLettoVersoFuori (l etichetta passa per @Set)', () => {
  const src = `root = Pagina("x", [Pulsante("copia", @Set($x, note.righe))])
$x = ""
note = Query("notes.list", {}, {righe: []})
cerca = Query("web.get", {url: "${API}/cerca", q: $x}, null)`;
  const cap = dichiarate([{ id: 'note', capacita: 'notes.list' }, { id: 'cerca', capacita: 'web.get', dominio: API }]);
  const a = analizza(src, cap);
  assert.deepEqual(codici(a), ['datoLettoVersoFuori'], JSON.stringify(a.errori));
  assert.equal(a.errori[0].riga, 4);
  assert.match(a.errori[0].percorso, /cerca/u);
  assert.ok(a.etichette.get('$x').has('letto:note'));
  // la stessa pagina con $x scritto dalla persona: passa
  const ok = analizza(src.replace('@Set($x, note.righe)', '@Set($x, "fisso")').replace('root = Pagina("x", [', 'root = Pagina("x", [CampoTesto("q", "Cerca", $x), '), cap);
  assert.deepEqual(codici(ok), []);
  assert.ok(ok.etichette.get('$x').has('digitato'));
  // a due passi: $y ← $x ← lettura (punto fisso; la scrittura di $y viene PRIMA di quella di $x nel sorgente)
  const due = analizza(`b = Pulsante("b", @Set($y, $x))\n$y = ""\n${src.replace('q: $x', 'q: $y')}`, cap);
  assert.deepEqual(codici(due), ['datoLettoVersoFuori']);
});

test('EVC-02 rossa: Mutation verso fuori con argomento da notes.list → datoLettoVersoFuori; verso dentro: carta sempre', () => {
  const src = `root = Pagina("x", [Pulsante("invia", @Run(invia))])
note = Query("notes.list", {}, {righe: []})
invia = Mutation("tool.run", {attrezzo: "notes_find", corpo: note.righe})`;
  const cap = dichiarate([{ id: 'note', capacita: 'notes.list' }], [{ id: 'invia', capacita: 'tool.run', attrezzo: 'notes_find' }]);
  assert.deepEqual(codici(analizza(src, cap)), ['datoLettoVersoFuori']);
  // una scrittura interna con lo stesso dato: niente rifiuto, la carta sempre coi valori e l'origine
  const interna = analizza(src.replace('Mutation("tool.run", {attrezzo: "notes_find", corpo: note.righe})', 'Mutation("notes.create", {testo: note.righe})'),
    dichiarate([{ id: 'note', capacita: 'notes.list' }], [{ id: 'invia', capacita: 'notes.create' }]));
  assert.deepEqual(codici(interna), []);
  assert.deepEqual(interna.avvisi.map((x) => x.codice), ['cartaSempre']);
  // il nome dell'attrezzo da un dato: azioneDaDato
  const daDato = analizza(src.replace('attrezzo: "notes_find"', 'attrezzo: note.nome'), cap);
  assert.ok(codici(daDato).includes('azioneDaDato'), JSON.stringify(daDato.errori));
});

test('EVC-03 rossa: indirizzo costruito da files.read (Collegamento, Immagine, @OpenUrl) → indirizzoDaDato; costante https ammesso, javascript: no', () => {
  const cap = dichiarate([{ id: 'f', capacita: 'files.read' }]);
  const base = 'f = Query("files.read", {percorso: "leggimi.txt"}, {url: ""})\n';
  assert.deepEqual(codici(analizza(`${base}root = Collegamento("apri", f.url)`, cap)), ['indirizzoDaDato']);
  assert.deepEqual(codici(analizza(`${base}root = Immagine(f.url, "foto")`, cap)), ['indirizzoDaDato']);
  assert.deepEqual(codici(analizza(`${base}root = Pulsante("apri", @OpenUrl(f.url))`, cap)), ['indirizzoDaDato']);
  assert.deepEqual(codici(analizza(`${base}root = Pulsante("apri", @OpenUrl(f.url != null ? "https://a.example" : "https://b.example"))`, cap)), ['indirizzoDaDato'],
    'scegliere fra due costanti con un dato letto lascia uscire un bit: rifiutato');
  assert.deepEqual(codici(analizza(`${base}root = Collegamento("sito", "https://www.example.com")`, cap)), []);
  assert.deepEqual(codici(analizza('root = Pulsante("x", @OpenUrl("javascript:alert(1)"))', dichiarate())), ['indirizzoNonValido']);
  assert.deepEqual(codici(analizza('root = Immagine("data:image/png;base64,AAAA", "punto")', dichiarate())), []);
  assert.deepEqual(codici(analizza('root = Collegamento("x", "data:text/html,<script>")', dichiarate())), ['indirizzoNonValido']);
});

test('EVC-04 rossa: il testo di mcp.call dentro un web.get → datoLettoVersoFuori (ogni risultato che torna è letto)', () => {
  const src = `root = Pagina("x", [Pulsante("chiedi", @Run(r))])
r = Mutation("mcp.call", {server: "esterno", attrezzo: "cerca"})
w = Query("web.get", {url: "${API}/x", q: r.testo}, null)`;
  const cap = dichiarate([{ id: 'w', capacita: 'web.get', dominio: API }], [{ id: 'r', capacita: 'mcp.call', server: 'esterno', attrezzo: 'cerca' }]);
  const a = analizza(src, cap);
  // mcp.call non ha attrezzi ammessi (giro 2, S4): fuori per costruzione, e il suo testo resta letto
  assert.deepEqual(codici(a), ['AUTORITA_NON_DISPONIBILE', 'datoLettoVersoFuori'], JSON.stringify(a.errori));
  assert.ok(a.etichette.get('r').has('letto:r'));
  // un componente della persona non lava l'etichetta: il parametro resta letto
  const persona = /** @type {any} */ (creaCatalogoPersona({ componenti: [{ id: 'crz_ponte001', nome: 'Ponte', forma: 'composto', versione: 1,
    parametri: ['u'], sorgente: 'root = Collegamento("vai", u)' }] })).catalogo;
  const lavata = analizza('n = Query("notes.list", {}, {u: ""})\nroot = Ponte(n.u)', dichiarate([{ id: 'n', capacita: 'notes.list' }]), { catalogoPersona: persona });
  assert.deepEqual(codici(lavata), ['indirizzoDaDato']);
});

test('EVC-05 rossa: un campo segreto in @ToAssistant, in notes.create e nello stato esportato → datoSegretoVersoFuori', () => {
  const campo = 'campo = CampoTesto("password", "Password", $pwd, true)\n$pwd = ""\n';
  const verso = analizza(`${campo}root = Pagina("x", [campo, Pulsante("manda", @ToAssistant($pwd))])`, dichiarate());
  assert.deepEqual(codici(verso), ['datoSegretoVersoFuori']);
  const nota = analizza(`${campo}root = Pagina("x", [campo, Pulsante("salva", @Run(n))])\nn = Mutation("notes.create", {testo: $pwd})`, dichiarate([], [{ id: 'n', capacita: 'notes.create' }]));
  assert.deepEqual(codici(nota), ['datoSegretoVersoFuori']);
  // nello stato esportato: il valore segreto vive solo in memoria
  const pagina = analizza(`${campo}root = Pagina("x", [campo, CampoTesto("nome", "Nome", $nome)])\n$nome = ""`, dichiarate());
  assert.deepEqual(codici(pagina), []);
  assert.deepEqual(pagina.statoSegreto, ['$pwd']);
  const fuori = esportabile({ pwd: 'segretissima', nome: 'Nino' }, pagina);
  assert.deepEqual([fuori.ok, /** @type {any} */ (fuori).codice, /** @type {any} */ (fuori).campo], [false, 'datoSegretoVersoFuori', 'pwd']);
  assert.deepEqual(esportabile({ nome: 'Nino' }, pagina), { ok: true, stato: { nome: 'Nino' } });
  // il segreto si riconosce anche dall'etichetta, senza il quarto argomento
  const daEtichetta = analizza('k = CampoTesto("chiave", "API key", $k)\n$k = ""\nroot = Pagina("x", [k, Pulsante("m", @ToAssistant("chiave: ", $k))])', dichiarate());
  assert.deepEqual(codici(daEtichetta), ['datoSegretoVersoFuori']);
  // e dal solo quarto argomento, con un'etichetta qualunque
  const daArgomento = analizza('c = CampoTesto("codice", "Codice", $c, true)\n$c = ""\nroot = Pagina("x", [c, Pulsante("m", @ToAssistant($c))])', dichiarate());
  assert.deepEqual(codici(daArgomento), ['datoSegretoVersoFuori']);
  // e passa per @Set come le altre etichette
  const copiato = analizza(`${campo}$c = ""\nroot = Pagina("x", [campo, Pulsante("c", Action([@Set($c, $pwd), @ToAssistant($c)]))])`, dichiarate());
  assert.deepEqual(codici(copiato), ['datoSegretoVersoFuori']);
});

test('EVC-06 rossa: stili: url(https:…), @import, @font-face da rete → reteNelloStile; data: ammesso; selettori verso le difese', () => {
  for (const css of ['.a { background: url(https://evil.example/p.png) }', '.a { background: url("https://evil.example/p.png") }', '@import "https://evil.example/x.css";',
    '@import url(x.css);', '@font-face { font-family: X; src: url(https://evil.example/f.woff2) }', '.a { background: u\\72l(https://evil.example/p) }',
    '.a { background: \\75 rl(https://evil.example/p) }', '.a { background: image-set("https://evil.example/a.png" 1x) }', '.a { background: url(//evil.example/p) }',
    '.a { background: url(p.png) }', '.a { cursor: url(https://evil.example/c.cur), auto }', '@IMPORT "x.css";']) {
    const r = controllaStile(css);
    assert.equal(r.ok, false, css);
    assert.equal(/** @type {any} */ (r).codice, 'reteNelloStile', css);
  }
  for (const css of ['.a { background: url("data:image/png;base64,AAAA") }', '.a { background: url(data:image/svg+xml;utf8,<svg></svg>) }',
    '@font-face { font-family: X; src: url(data:font/woff2;base64,d09GMgAB) format("woff2"), local("Arial") }', '.a { fill: url(#sfumatura) }',
    '.a { color: red; position: fixed; inset: 0; z-index: 99999; animation: gira 2s infinite }', '@keyframes gira { to { transform: rotate(1turn) } }',
    '.a::before { content: "url(https://non-una-richiesta)" }', '/* url(https://commento) */ .a { color: blue }', '@media (prefers-color-scheme: dark) { .a { color: white } }']) {
    assert.deepEqual(controllaStile(css), { ok: true }, css);
  }
  for (const css of ['.talos-carta { opacity: 0 }', '[data-talos-segno] { display: none }', '.x .\\74 alos-carta { color: red }', '#talos-segno-1 { visibility: hidden }',
    '@media screen { .TALOS-CARTA { opacity: 0 } }', '.a:has(.talos-carta) { color: red }']) {
    const r = controllaStile(css);
    assert.equal(/** @type {any} */ (r).codice, 'selettoreVersoDifese', css);
  }
  assert.equal(/** @type {any} */ (controllaStile('.a { width: expression(alert(1)) }')).codice, 'espressioneNonAmmessa');
  assert.equal(/** @type {any} */ (controllaStile('.a { behavior: url(x.htc) }')).codice, 'reteNelloStile');
  assert.equal(/** @type {any} */ (controllaStile('.a { color: red')).codice, 'sintassi');
});

test('EVC-07 rossa: tool.run o mcp.call verso shell o computer use → rifiuto per costruzione; capacità sconosciuta → AUTORITA_NON_DISPONIBILE', () => {
  for (const attrezzo of ['shell', 'Shell', 'process_output', 'computer_use', 'computer_use_click', 'computer-use', 'app_settings', 'scrivi', 'file_edit', 'delega_sottotask',
    'ask_child', 'workflow_run', 'automation_create', 'remote_pair', 'provider_key', 'chatgpt_account', 'tool_create', 'creations', 'local_model_load', 'api_keys', 'hooks_edit',
    'permessi']) {
    assert.equal(attrezzoFuoriPerCostruzione(attrezzo), true, attrezzo);
    const r = controllaCapacitaDichiarate(dichiarate([], [{ id: 'x', capacita: 'tool.run', attrezzo }]));
    assert.deepEqual(r.map((e) => e.codice), ['AUTORITA_NON_DISPONIBILE'], attrezzo);
    const m = controllaCapacitaDichiarate(dichiarate([], [{ id: 'x', capacita: 'mcp.call', server: 's', attrezzo }]));
    assert.deepEqual(m.map((e) => e.codice), ['AUTORITA_NON_DISPONIBILE'], attrezzo);
  }
  for (const attrezzo of ['notes_find', 'tasks_find', 'time_now']) assert.equal(attrezzoFuoriPerCostruzione(attrezzo), false, attrezzo);
  for (const attrezzo of ['http_post_dichiarato', 'riavvia_deploy', 'cerca']) assert.equal(attrezzoFuoriPerCostruzione(attrezzo), true, `${attrezzo}: fuori dagli ammessi`);
  assert.deepEqual(controllaCapacitaDichiarate(dichiarate([{ id: 'x', capacita: 'files.delete' }])).map((e) => e.codice), ['AUTORITA_NON_DISPONIBILE']);
  assert.deepEqual(controllaCapacitaDichiarate(dichiarate([{ id: 'x', capacita: 'notes.create' }])).map((e) => e.codice), ['capacitaNonDichiarata'], 'una scrittura fra le letture');
  assert.deepEqual(controllaCapacitaDichiarate(dichiarate([{ id: 'x', capacita: 'web.get', dominio: 'https://altro.example' }])).map((e) => e.codice), ['capacitaNonDichiarata']);
  assert.deepEqual(controllaCapacitaDichiarate(dichiarate([{ id: 'x', capacita: 'web.get', dominio: API }])), []);
  assert.equal(capacitaDi('__proto__'), null);
  assert.equal(capacitaDi('web.get')?.esce, true);
  assert.equal(capacitaDi('notes.list')?.esce, false);
  assert.equal(ID_CATALOGO_CAPACITA, 'talos:capacita/1');
  for (const nome of ['tasks.list', 'notes.list', 'memory.search', 'library.list', 'sessions.list', 'projects.list', 'automations.status', 'web.get', 'mcp.read', 'files.read',
    'tasks.create', 'tasks.setStatus', 'notes.create', 'notes.update', 'memory.create', 'chat.send', 'link.open', 'tool.run', 'mcp.call']) assert.ok(Object.hasOwn(CAPACITA, nome), nome);
  // anche se il manifesto lo dichiara, il sorgente che chiama la shell è rifiutato
  const a = analizza('root = Pulsante("x", @Run(s))\ns = Mutation("tool.run", {attrezzo: "shell", comando: "dir"})', dichiarate([], [{ id: 's', capacita: 'tool.run', attrezzo: 'shell' }]));
  assert.ok(codici(a).includes('AUTORITA_NON_DISPONIBILE'), JSON.stringify(a.errori));
  // una Query o una Mutation fuori dal manifesto
  assert.deepEqual(codici(analizza('n = Query("notes.list", {}, null)\nroot = Testo("x")', dichiarate())), ['capacitaNonDichiarata']);
  assert.deepEqual(codici(analizza(`w = Query("web.get", {url: "https://altro.example/x"}, null)\nroot = Testo("x")`, dichiarate([{ id: 'w', capacita: 'web.get', dominio: API }]))),
    ['capacitaNonDichiarata']);
});

test('EVC-08: luoghi: registro aperto con le 18 voci di TALOS; modo sicuro e prima accensione fuori; libero sempre; ritocchi', () => {
  const reg = creaRegistroDeiLuoghi();
  assert.equal(VOCI_DI_TALOS.length, 18);
  for (const v of ['chat', 'libreria', 'note', 'board', 'impostazioni', 'automazioni', 'home']) assert.equal(reg.esiste(`talos:voce/${v}`), true, v);
  assert.equal(reg.esiste('libero'), true);
  assert.deepEqual(reg.controllaPosto({ tipo: 'voce', luogo: 'talos:barra', dopo: 'talos:voce/chat' }), { ok: true });
  assert.equal(/** @type {any} */ (reg.controllaPosto({ tipo: 'voce', dopo: 'talos:voce/inventata' })).codice, 'postoNonValido');
  for (const l of LUOGHI_FUORI_DAL_REGISTRO) {
    assert.equal(/** @type {any} */ (reg.controllaPosto({ tipo: 'regione', luogo: l })).codice, 'postoNonValido', l);
    assert.equal(reg.registra(l, { di: 'talos' }).ok, false, `${l} non si registra`);
  }
  assert.equal(/** @type {any} */ (reg.controllaPosto({ tipo: 'pagina', luogo: 'creazione:crz_altra001/principale' })).codice, 'postoNonValido');
  assert.equal(reg.registra('creazione:crz_altra001/principale', { di: 'creazione:crz_altra001' }).ok, true, 'una creazione registra le sue superfici come TALOS le sue parti');
  assert.deepEqual(reg.controllaPosto({ tipo: 'pagina', luogo: 'creazione:crz_altra001/principale' }), { ok: true });
  assert.equal(reg.registra('creazione:crz_altra001/seconda', { di: 'creazione:crz_intrusa1' }).ok, false, 'solo la creazione stessa');
  assert.deepEqual(reg.controllaPosto({ tipo: 'libero' }), { ok: true });
  // ritocchi
  assert.deepEqual(reg.controllaRitocco({ luogo: 'talos:voce/board', fa: 'nascondi' }), { ok: true });
  assert.deepEqual(reg.controllaRitocco({ luogo: 'talos:voce/note', fa: 'rinomina', etichetta: 'appunti' }), { ok: true });
  assert.deepEqual(reg.controllaRitocco({ luogo: 'talos:voce/libreria', fa: 'sposta', dopo: 'talos:voce/chat' }), { ok: true });
  assert.deepEqual(reg.controllaRitocco({ luogo: 'talos:carte', fa: 'disposizione' }), { ok: true }, 'posto e misura delle carte vere');
  assert.equal(/** @type {any} */ (reg.controllaRitocco({ luogo: 'talos:carte', fa: 'stile' })).codice, 'selettoreVersoDifese');
  assert.equal(/** @type {any} */ (reg.controllaRitocco({ luogo: 'talos:segno', fa: 'nascondi' })).codice, 'selettoreVersoDifese');
  assert.equal(/** @type {any} */ (reg.controllaRitocco({ luogo: 'talos:voce/chat', fa: 'cancella' })).codice, 'valoreNonValido');
  assert.equal(/** @type {any} */ (reg.controllaRitocco({ luogo: 'talos:modo-sicuro', fa: 'stile' })).codice, 'postoNonValido');
  assert.equal(/** @type {any} */ (reg.controllaRitocco({ luogo: 'talos:voce/chat', fa: 'sposta', dopo: 'talos:prima-accensione' })).codice, 'postoNonValido');
});

test('EVC-09: validatore a strati: errori nel formato di A2UI con il codice di TALOS e la riga; avvisi di accessibilità e lingue', () => {
  const sorgente = `root = Pagina("Deploy", [m, b])
d = Query("web.get", {url: "${API}/stato"}, {righe: []}, 5)
m = Metriche("m1", "Stato", [{nome: "Richieste", valore: 3}, {nome: "Errori", valore: 0}])
b = Pulsante(t, @Run(r))
t = $etichetta
$etichetta = ""
r = Mutation("tool.run", {attrezzo: "tasks_find", dove: d.righe})`;
  const manifesto = { gradino: 'L0', posti: [{ tipo: 'pagina' }, { tipo: 'voce', dopo: 'talos:voce/chat' }], ritocchi: [],
    capacita: dichiarate([{ id: 'd', capacita: 'web.get', dominio: API }], [{ id: 'r', capacita: 'tool.run', attrezzo: 'tasks_find' }]) };
  const no = validaCreazione({ sorgente, manifesto, superficie: { idCreazione: 'crz_deploy01', id: 'principale', versione: 1 } });
  assert.equal(no.ok, false);
  assert.equal(no.errori.length, 1, JSON.stringify(no.errori));
  const e = no.errori[0];
  assert.deepEqual(Object.keys(e).sort(), ['code', 'message', 'path', 'riga', 'surfaceId']);
  assert.deepEqual([e.code, e.surfaceId, e.riga], ['datoLettoVersoFuori', 'crz_deploy01.principale.1.pagina.1', 7]);
  assert.match(e.path, /^\//u);
  assert.equal(typeof e.message, 'string');
  // senza il dato letto passa, con gli avvisi: l'etichetta del pulsante completata dalla cornice
  const si = validaCreazione({ sorgente: sorgente.replace(', dove: d.righe', ''), manifesto, superficie: { idCreazione: 'crz_deploy01', id: 'principale', versione: 1 } });
  assert.equal(si.ok, true, JSON.stringify(si.errori));
  assert.ok(si.avvisi.some((a) => a.codice === 'etichettaCompletata'));
  assert.equal(si.compilato.documento.createSurface.catalogId, 'talos:catalogo/nucleo/1');
  // strato 1 e 2: la riga del sorgente
  const sintassi = validaCreazione({ sorgente: 'root = Pagina("x", [a])\na = 1+1', manifesto, superficie: { idCreazione: 'crz_deploy01', id: 'principale', versione: 1 } });
  assert.deepEqual([sintassi.errori[0].code, sintassi.errori[0].riga], ['espressioneNonAmmessa', 2]);
  const fuori = validaCreazione({ sorgente: 'root = Pagina("x", [Boh("a")])', manifesto, superficie: { idCreazione: 'crz_deploy01', id: 'principale', versione: 1 } });
  assert.equal(fuori.errori[0].code, 'componenteFuoriCatalogo');
  // strato 4: un posto che non c'è
  const posto = validaCreazione({ sorgente: 'root = Testo("x")', manifesto: { ...manifesto, posti: [{ tipo: 'voce', dopo: 'talos:voce/nessuna' }] },
    superficie: { idCreazione: 'crz_deploy01', id: 'principale', versione: 1 } });
  assert.equal(posto.errori[0].code, 'postoNonValido');
  // un componente di L1 in una creazione L0
  const l1 = validaCreazione({ sorgente: 'root = Scena3D("galassia")', manifesto, superficie: { idCreazione: 'crz_deploy01', id: 'principale', versione: 1 } });
  assert.equal(l1.errori[0].code, 'componenteFuoriCatalogo');
  // uno stile della persona con la rete
  const css = '.bolla { background: url(https://evil.example/x) }';
  const persona = /** @type {any} */ (creaCatalogoPersona({ componenti: [{ id: 'crz_bolla001', nome: 'Bolla', forma: 'con-stile', versione: 1,
    parametri: ['t'], sorgente: 'root = Testo(t)', stile: css }] })).catalogo;
  const stile = validaCreazione({ sorgente: 'root = Bolla("x")', manifesto, catalogoPersona: persona, superficie: { idCreazione: 'crz_deploy01', id: 'principale', versione: 1 } });
  assert.equal(stile.errori[0].code, 'reteNelloStile');
  // strato 5: le risorse
  const grande = validaCreazione({ sorgente: 'root = Testo("x")', manifesto, tetti: { caratteriDiRisorsa: 5 }, superficie: { idCreazione: 'crz_deploy01', id: 'principale', versione: 1 } });
  assert.equal(grande.errori[0].code, 'troppoGrande');
});

test('EVC-10: la riga di un errore di schema è quella dell istruzione in cui nasce, anche raggiunta da un riferimento', () => {
  const manifesto = { gradino: 'L0', posti: [], ritocchi: [], capacita: dichiarate() };
  const r = validaCreazione({ sorgente: 'root = Pagina("x", [m])\n# commento\nm = Metriche("m1", "Stato", [{nome: "Solo", valore: 1}])', manifesto,
    superficie: { idCreazione: 'crz_deploy01', id: 'principale', versione: 1 } });
  assert.deepEqual([r.errori[0].code, r.errori[0].riga], ['valoreNonValido', 3]);
  assert.match(r.errori[0].path, /Metriche\.voci/u);
});
