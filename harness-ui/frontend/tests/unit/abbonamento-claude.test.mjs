import test from 'node:test';
import assert from 'node:assert/strict';
import { impostaLingua } from '../../src/components/lingua.js';
import { leggiCataloghiDiretti, fontiDelSelettore } from '../../src/components/fonti-modelli.js';
import { rigaAbbonamento, nomeStrumentoEsterno } from '../../src/components/abbonamento-claude.js';
import { nomeModelloUmano } from '../../src/components/chat-foot.js';
import { passaFiltri } from '../../src/components/selettore-modelli.js';
import { disegnaContesto } from '../../src/components/pannello/contesto.js';
import { documento } from './aiuto-dom-blocchi.mjs';

async function catalogo(stato, acp = false, accessoAgenteDesktop) {
  const chiamate = [];
  const dati = await leggiCataloghiDiretti(async url => {
    chiamate.push(url);
    if (url === '/api/v1/providers') return { items: acp ? [{ id: 'esterno', execution: 'configurato' }] : [], claudeCodeEsterno: stato, accessoAgenteDesktop };
    if (url === '/api/v1/providers/esterno/models') return { modelli: [{ id: 'esterno:predefinito' }] };
    return {};
  }, { selettoreChat: true });
  assert.equal(chiamate.includes('/api/v1/providers/esterno/models'), acp);
  return { ...dati, voce: fontiDelSelettore({ diretti: dati.perFornitore, guidaAbbonamento: dati.guidaAbbonamento }).find(f => f.id === 'esterno') };
}
test('UI04 nome leggibile anche prima del catalogo al rientro', () => {
  assert.equal(nomeModelloUmano('esterno:abbonamento-claude'), 'Agente sul PC');
});
test('UI05 nessuna compattazione TALOS o falso stato vuoto nel contesto esterno', () => {
  const doc = documento();
  doc.querySelector = s => doc.body.querySelector(s);
  doc.querySelectorAll = s => doc.body.querySelectorAll(s);
  doc.documentElement = doc.body;
  doc.defaultView = { Node: doc.body.constructor, getComputedStyle: () => ({}) };
  const prima = globalThis.document;
  globalThis.document = doc;
  try {
    const c = doc.createElement('div');
    doc.body.append(c);
    disegnaContesto(c, { sessione: 'a', modello: 'esterno:abbonamento-claude', giri: [{ numero: 1 }] }, {});
    assert.match(c.textContent, /Agente sul PC/);
    assert.match(c.textContent, /Claude Code/);
    assert.doesNotMatch(c.textContent, /esterno:|ancora inviato/i);
  } finally { globalThis.document = prima; }
});
test('UI01 nessuna voce spenta, guida se manca, nessun accesso ACP implicito', async () => {
  assert.equal((await catalogo()).voce, undefined);
  const assente = await catalogo('assente');
  assert.equal(assente.voce.conto, 0);
  assert.match(assente.guidaAbbonamento, /install/i);
  assert.match(assente.guidaAbbonamento, /\/login/);
  const presente = await catalogo('installato');
  assert.ok(presente.voce, 'la fonte esterna deve essere selezionabile');
  assert.equal(presente.voce.conto, 1);
  assert.equal(presente.perFornitore.esterno[0].id, 'esterno:abbonamento-claude');
  assert.equal(presente.perFornitore.esterno[0].nome, 'Agente sul PC');
  assert.match(presente.perFornitore.esterno[0].descrizione, /Esegue Claude Code/);
});
test('UI02 compatibilità con ACP e selettori secondari', async () => {
  const c = await catalogo('installato', true);
  assert.equal(c.voce.conto, 2);
  assert.ok(c.perFornitore.esterno.some(m => m.id === 'esterno:predefinito'));
  const altro = await leggiCataloghiDiretti(async () => ({ items: [], claudeCodeEsterno: 'installato' }));
  assert.equal(altro.perFornitore.esterno, null);
});
test('UI07 nome neutro quando è l’unico agente offerto', async () => {
  assert.equal((await catalogo('installato')).voce.etichetta, 'Agente sul PC');
  assert.equal((await catalogo('installato', true)).voce.etichetta, 'Agente esterno');
});
test('UI08 la carta spiega la scrittura in lingua', () => {
  assert.equal(nomeStrumentoEsterno('Write'), 'scrittura di un file');
  assert.equal(nomeStrumentoEsterno('nomeNuovo'), null);
});
test('UI13 ricerca per programma eseguito anche con nome neutro e altro agente', async () => {
  const { esterno } = (await catalogo('installato', true)).perFornitore;
  assert.deepEqual(esterno.filter(m => passaFiltri(m, { query: 'claude code' })), [esterno[0]]);
  assert.deepEqual(esterno.filter(m => passaFiltri(m, { query: 'predefinito' })), [esterno[1]]);
});
test('UI06 consumo extra riportato solo se presente e finestra corretta per modello', () => {
  const testo = rigaAbbonamento({ fase: 'fine', limite: { rateLimitType: 'seven_day_opus', status: 'allowed', overageStatus: 'allowed_warning' } });
  assert.match(testo, /7 giorni.*Opus/);
  assert.match(testo, /extra/i);
  assert.doesNotMatch(rigaAbbonamento({ fase: 'fine' }), /extra/i);
});
test('UI03 stati, prezzo e limiti dichiarati, guida di accesso tradotta IT/EN', async t => {
  t.after(() => impostaLingua('it'));
  for (const lingua of ['en', 'it']) {
    impostaLingua(lingua);
    const voce = (await catalogo('installato')).perFornitore.esterno[0];
    assert.equal(voce.nome, lingua === 'it' ? 'Agente sul PC' : 'Agent on this PC');
    assert.equal(voce.descrizione, lingua === 'it' ? 'Esegue Claude Code' : 'Runs Claude Code');
    assert.match(rigaAbbonamento({ fase: 'login' }), /\/login/);
    const testo = rigaAbbonamento({ fase: 'fine', costoUsd: 0.012, limite: { status: 'allowed_warning', utilization: 0.83, rateLimitType: 'five_hour', resetsAt: 1800000000 } });
    assert.match(testo, /83\s?%/);
    // D2: col tuo abbonamento nessuna cifra in denaro, nemmeno da un evento salvato prima della cura che portava costoUsd.
    assert.doesNotMatch(testo, /0[.,]012|USD|\$|cost/iu);
    assert.match(testo, /5/);
    assert.doesNotMatch(testo, /undefined|NaN|five_hour|allowed_warning/);
    assert.doesNotMatch(rigaAbbonamento({ fase: 'avvio' }), /%|\$/);
  }
});

test('UI12 accesso nel selettore e nello stato, nessun valore grezzo o piano presunto', async t => {
  t.after(() => impostaLingua('it'));
  for (const lingua of ['en', 'it']) {
    impostaLingua(lingua);
    const atteso = lingua === 'it' ? /chiave API.*a parte/i : /API key.*separately/i;
    const voce = (await catalogo('installato', false, 'api')).perFornitore.esterno[0];
    assert.match(voce.accesso ?? '', atteso);
    for (const fase of ['avvio', 'fine']) assert.match(rigaAbbonamento({ fase, accesso: 'api' }), atteso);
    for (const [accesso, nome] of [['bedrock', /Bedrock/], ['vertex', /Vertex/], ['foundry', /Foundry/],
      ['oauth', /OAuth/], ['bearer', /Bearer/i]]) assert.match(rigaAbbonamento({ fase: 'avvio', accesso }), nome);
    assert.equal(rigaAbbonamento({ fase: 'avvio', accesso: 'non pubblicare' }), rigaAbbonamento({ fase: 'avvio' }));
    assert.doesNotMatch(rigaAbbonamento({ fase: 'avvio' }), /API|subscription|abbonamento/i);
  }
});

// Cura 029 privacy (c): la nota del selettore dice che dati d'uso e segnalazioni d'errore non partono, a parole, nelle due lingue.
test('UI23 la nota del selettore dice che dati d’uso e segnalazioni di errore non vanno ad Anthropic', async t => {
  const modulo = await import('../../src/components/abbonamento-claude.js');
  t.after(() => impostaLingua('it'));
  for (const lingua of ['en', 'it']) {
    impostaLingua(lingua);
    const nota = modulo.notaAbbonamento();
    assert.match(nota, lingua === 'it' ? /dati d’uso.*segnalazioni di errore.*Anthropic/ : /usage data.*error reports.*Anthropic/);
    assert.match(nota, /\/login/);
    assert.doesNotMatch(nota, /DISABLE_|TELEMETRY|ERROR_REPORTING|modelli\./);
    const conAccesso = modulo.notaAbbonamento(modulo.indicazioneAccesso('api'));
    assert.ok(conAccesso.startsWith(modulo.indicazioneAccesso('api') + ' '));
    assert.ok(conAccesso.endsWith(nota));
  }
});

// Giro 4: la carta del permesso dice l'azione a parole, coi pezzi delle carte della chat. Mai il JSON grezzo per gli strumenti noti.
const esterno = await import('../../src/components/abbonamento-claude.js');
const richiesta = (nome, input) => ({ tipo: 'abbonamento', nome, soloUnaVolta: true,
  dettaglio: typeof input === 'string' ? input : JSON.stringify(input, null, 2) });
function carta(nome, input) {
  impostaLingua('it');
  const doc = documento();
  const vista = esterno.vistaDelPermessoEsterno(richiesta(nome, input));
  const corpo = doc.createElement('div');
  corpo.append(...esterno.blocchiDelPermessoEsterno(doc, vista));
  return { vista, corpo, testo: corpo.textContent };
}
const senzaJson = testo => assert.doesNotMatch(testo, /[{}]|"[a-z_]+"\s*:/u);
test('UI14 Write come la carta di scrivi, col testo proposto', () => {
  const { vista, corpo, testo } = carta('Write', { file_path: 'note.txt', content: 'abc' });
  assert.deepEqual([vista.tipo, vista.percorso, vista.bersaglio, vista.grezzo], ['scrivi', 'note.txt', 'note.txt', '']);
  assert.equal(corpo.querySelectorAll('[data-testo-proposto="sostituisce"]').length, 1);
  assert.match(testo, /al posto di tutto il file/);
  assert.match(testo, /\+abc/);
  assert.equal(corpo.querySelectorAll('[data-argomenti-dal-testo]').length, 0);
  senzaJson(testo);
});
test('UI15 Edit e MultiEdit come la carta di file_edit, un diff per modifica', () => {
  const una = carta('Edit', { file_path: 'a.js', old_string: 'vecchio', new_string: 'nuovo', replace_all: true });
  assert.deepEqual([una.vista.tipo, una.vista.percorso], ['file_edit', 'a.js']);
  assert.equal(una.corpo.querySelectorAll('[data-testo-proposto="modifica"]').length, 1);
  assert.match(una.testo, /in tutte le occorrenze/);
  assert.match(una.testo, /−vecchio\+nuovo/);
  senzaJson(una.testo);
  assert.doesNotMatch(carta('Edit', { file_path: 'a.js', old_string: 'x', new_string: 'y' }).testo, /tutte le occorrenze/);
  const molte = carta('MultiEdit', { file_path: 'a.js', edits: [{ old_string: 'uno', new_string: 'due' }, { old_string: 'tre', new_string: 'quattro', replace_all: true }] });
  assert.deepEqual([molte.vista.tipo, molte.vista.percorso], ['file_edit', 'a.js']);
  assert.equal(molte.corpo.querySelectorAll('[data-testo-proposto="modifica"]').length, 2);
  assert.match(molte.testo, /−uno\+due/);
  assert.match(molte.testo, /−tre\+quattro/);
  senzaJson(molte.testo);
});
test('UI16 Bash come la carta della shell, gli altri argomenti in righe', () => {
  const { vista, corpo, testo } = carta('Bash', { command: 'npm test', description: 'Lancia le prove', timeout: 60000 });
  assert.deepEqual([vista.tipo, vista.comando, vista.bersaglio], ['shell', 'npm test', 'npm test']);
  const righe = corpo.querySelectorAll('[data-argomenti-dal-testo] .talos-kv').map(r => r.textContent);
  assert.deepEqual(righe, ['descrizioneLancia le prove', 'tempo massimo60000']);
  senzaJson(testo);
  assert.equal(carta('Bash', { command: 'dir' }).corpo.childNodes.length, 0);
});
test('UI17 lettura, ricerche, rete e quaderni: bersaglio in testa, il resto in righe', () => {
  const casi = [
    ['Read', { file_path: 'note.txt', offset: 2, limit: 5 }, 'leggi', 'note.txt', ['inizio2', 'limite5']],
    ['Glob', { pattern: '**/*.md', path: 'docs' }, 'abbonamento', '**/*.md', ['percorsodocs']],
    ['Grep', { pattern: 'TODO', glob: '*.js', output_mode: 'content' }, 'abbonamento', 'TODO', ['filtro dei file*.js', 'forma del risultatocontent']],
    ['WebFetch', { url: 'https://example.org/a', prompt: 'Riassumi' }, 'abbonamento', 'https://example.org/a', ['richiestaRiassumi']],
    ['WebSearch', { query: 'meteo Catania', allowed_domains: ['example.org'] }, 'abbonamento', 'meteo Catania', ['siti ammessi["example.org"]']],
    ['NotebookEdit', { notebook_path: 'a.ipynb', new_source: 'print(1)', cell_type: 'code', edit_mode: 'insert' }, 'file_edit', 'a.ipynb',
      ['contenuto nuovoprint(1)', 'tipo di cellacode', 'tipo di modificainsert']],
  ];
  for (const [nome, input, tipo, bersaglio, righe] of casi) {
    const { vista, corpo } = carta(nome, input);
    assert.deepEqual([nome, vista.tipo, vista.bersaglio, vista.grezzo], [nome, tipo, bersaglio, '']);
    if (tipo === 'abbonamento') assert.equal(vista.codice, bersaglio, nome);
    assert.deepEqual(corpo.querySelectorAll('.talos-kv').map(r => r.textContent.replace(/\s+/gu, '')), righe.map(r => r.replace(/\s+/gu, '')), nome);
    assert.equal(corpo.querySelectorAll('details').length, 0, nome);
  }
  assert.deepEqual(['Glob', 'Grep', 'WebSearch', 'WebFetch'].map(n => carta(n, { pattern: 'x', query: 'x', url: 'x' }).vista.badge), ['cerca', 'cerca', 'cerca', 'permesso']);
});
test('UI18 strumento sconosciuto: nome leggibile e JSON in un dettaglio richiudibile', () => {
  const { vista, corpo } = carta('TodoWrite', { todos: [{ content: 'uno', status: 'pending' }] });
  assert.deepEqual([vista.tipo, vista.bersaglio, vista.codice], ['abbonamento', 'Todo Write', '']);
  const dettaglio = corpo.querySelector('details');
  assert.ok(dettaglio, 'il JSON intero sta sulla carta');
  assert.equal(dettaglio.querySelector('summary').textContent, 'Dettagli tecnici');
  assert.equal(dettaglio.open, true, 'aperto: è ciò che si sta per consentire');
  assert.match(dettaglio.querySelector('pre').textContent, /"todos": \[/);
  assert.equal(corpo.childNodes.length, 1);
  assert.equal(carta('mcp__github__create_issue', { title: 'x' }).vista.bersaglio, 'create issue (github)');
});
test('UI19 una forma inattesa non si indovina e non nasconde niente', () => {
  for (const [nome, input] of [['Write', { file_path: 'a.txt' }], ['Write', { file_path: 'a.txt', content: 7 }], ['Edit', { file_path: 'a', old_string: 1, new_string: 'b' }],
    ['MultiEdit', { file_path: 'a', edits: [] }], ['MultiEdit', { file_path: 'a', edits: [{ old_string: 'a', new_string: 'b', altro: 'NASCOSTO' }] }],
    ['Bash', { command: '   ' }], ['Bash', ['dir']], ['Read', {}], ['Write', 'non json']]) {
    const { vista, corpo } = carta(nome, input);
    assert.equal(vista.tipo, 'abbonamento', nome);
    const mostrato = corpo.querySelector('details pre').textContent;
    if (typeof input === 'string') assert.equal(mostrato, input);
    else assert.deepEqual(JSON.parse(mostrato), input);
  }
  const extra = carta('Write', { file_path: 'a.txt', content: 'x', mode: 'append' });
  assert.equal(extra.vista.tipo, 'scrivi');
  assert.match(extra.corpo.querySelector('[data-argomenti-dal-testo]').textContent, /modalità\s*append/);
  assert.match(carta('Edit', { file_path: 'a', old_string: 'a', new_string: 'b', replace_all: 'si' }).testo, /si$/);
});
test('UI20 nessun segreto in chiaro sulla carta', () => {
  const chiave = ['sk', 'ant', 'FINTA1234567890abcdefgh'].join('-');
  for (const [nome, input] of [['Write', { file_path: '.env', content: 'TOKEN=' + chiave }], ['Edit', { file_path: '.env', old_string: 'A=' + chiave, new_string: 'A=1' }],
    ['Bash', { command: 'dir', description: 'usa ' + chiave }], ['Grep', { pattern: 'x', password: 'pippo-segreta-123' }],
    ['WebFetch', { url: 'https://example.org', prompt: chiave }], ['Ignoto', { token: 'pippo-segreta-123', nota: chiave }], ['Ignoto', 'non JSON con ' + chiave]]) {
    const { testo, corpo } = carta(nome, input);
    assert.ok(corpo.childNodes.length > 0, nome);
    assert.doesNotMatch(testo, /FINTA1234567890|pippo-segreta/u, nome);
  }
});
test('UI21 in testa alla carta niente segreti né caratteri invisibili', () => {
  const chiave = ['sk', 'ant', 'FINTA1234567890abcdefgh'].join('-');
  const comando = carta('Bash', { command: 'curl -H ' + chiave + ' https://example.org' }).vista;
  assert.doesNotMatch(comando.comando + comando.bersaglio, /FINTA1234567890/u);
  assert.match(comando.comando, /^curl -H .+ https:\/\/example\.org$/u);
  const file = carta('Write', { file_path: 'C:\\dati\\fattura\u202efdp.exe', content: '' }).vista;
  assert.equal(file.percorso, 'C:\\dati\\fattura\\u202efdp.exe');
  assert.equal(file.bersaglio, file.percorso);
  for (const [nome, input] of [['Read', { file_path: 'a\u200bb' }], ['Glob', { pattern: 'a\u200bb' }], ['WebSearch', { query: 'a\u200bb' }], ['WebFetch', { url: 'a\u200bb' }]]) {
    const { vista } = carta(nome, input);
    assert.equal(vista.bersaglio, 'a\\u200bb', nome);
    assert.equal(vista.codice ?? vista.percorso, 'a\\u200bb', nome);
  }
});
test('UI22 Dettagli tecnici: un segreto con le virgolette resta oscurato per struttura', () => {
  const pre = carta('Ignoto', { password: 'ab"pippo-segreta', nota: 'visibile' }).corpo.querySelector('details pre').textContent;
  assert.doesNotMatch(pre, /pippo-segreta/u);
  assert.match(pre, /"password"[\s\S]*"nota": "visibile"/u);
});

// Cura 029, riga 308, D1: il rifiuto fuori dalla cartella e la carta «Fuori dal progetto», in lingua.
test('UI90 fuori dalla cartella del progetto: riga e carta in lingua col percorso intero', async t => {
  const { motivoDelPermessoEsterno } = await import('../../src/components/abbonamento-claude.js');
  t.after(() => impostaLingua('it'));
  const percorso = 'C:\\T\\prova-308-ui\\fuori.txt';
  for (const [lingua, attesa, carta] of [['it', /fuori dalla cartella del progetto: non permesso in questo modo/u, /^Fuori dal progetto/u],
    ['en', /outside the project folder: not allowed in this mode/u, /^Outside the project/u]]) {
    impostaLingua(lingua);
    const riga = rigaAbbonamento({ fase: 'fuori', percorso });
    assert.match(riga, attesa);
    assert.ok(riga.includes(percorso));
    const motivo = motivoDelPermessoEsterno({ tipo: 'abbonamento', fuoriDalProgetto: { percorso } });
    assert.match(motivo, carta);
    assert.ok(motivo.includes(percorso));
    assert.doesNotMatch(motivoDelPermessoEsterno({ tipo: 'abbonamento' }), carta);
  }
});
// Cura 029, riga 308, D4: PowerShell come Bash, la carta della shell (comando nel blocco del codice, descrizione in riga), mai JSON grezzo.
// Cura 029, riga 308, giro 2 (M1): senza percorso la carta dice «non so dove», in lingua, mai un «?» o nulla.
test('UI95 carta senza percorso: «non so dove scrive», mai mostrata come sicura', async t => {
  const { motivoDelPermessoEsterno } = await import('../../src/components/abbonamento-claude.js');
  t.after(() => impostaLingua('it'));
  for (const [lingua, attesa] of [['it', /^Non so dove scrive: può essere fuori dal progetto\./u],
    ['en', /^I cannot tell where it writes: it may be outside the project\./u]]) {
    impostaLingua(lingua);
    const motivo = motivoDelPermessoEsterno({ tipo: 'abbonamento', fuoriDalProgetto: { percorso: '', verificato: false } });
    assert.match(motivo, attesa);
    assert.doesNotMatch(motivo, /\?/u);
  }
});
// Cura 029, riga 308, giro 3: l'avviso dice il motivo (registro e avvio automatico, dati fuori dal PC, script del progetto), in lingua.
test('UI96 carta col motivo: impostazioni del sistema, dati fuori dal PC, script del progetto', async t => {
  const { motivoDelPermessoEsterno } = await import('../../src/components/abbonamento-claude.js');
  t.after(() => impostaLingua('it'));
  for (const [lingua, attese] of [['it', { sistema: /^Cambia le impostazioni del sistema/u, rete: /^Manda dati fuori dal PC/u, script: /^Esegue gli script del progetto/u,
    eleva: /^Chiede i permessi di amministratore/u, git: /^Cambia le impostazioni di git/u }],
    ['en', { sistema: /^It changes system settings/u, rete: /^It sends data off this PC/u, script: /^It runs the project's scripts/u,
    eleva: /^It asks for administrator rights/u, git: /^It changes the project's git settings/u }]]) {
    impostaLingua(lingua);
    for (const [motivo, attesa] of Object.entries(attese)) {
      const testo = motivoDelPermessoEsterno({ tipo: 'abbonamento', fuoriDalProgetto: { percorso: '', verificato: false, motivo } });
      assert.match(testo, attesa, motivo);
      assert.doesNotMatch(testo, /\?|Non so dove|I cannot tell/u);
    }
    assert.match(motivoDelPermessoEsterno({ tipo: 'abbonamento', fuoriDalProgetto: { percorso: '', verificato: false, motivo: 'boh' } }), /Non so dove|I cannot tell/u);
  }
});
test('UI91 PowerShell come la carta della shell, niente Dettagli tecnici', () => {
  const { vista, corpo, testo } = carta('PowerShell', { command: 'Get-ChildItem -Force', description: 'Elenca i file' });
  assert.deepEqual([vista.tipo, vista.comando, vista.bersaglio, vista.grezzo], ['shell', 'Get-ChildItem -Force', 'Get-ChildItem -Force', '']);
  assert.deepEqual(corpo.querySelectorAll('[data-argomenti-dal-testo] .talos-kv').map(r => r.textContent), ['descrizioneElenca i file']);
  assert.equal(corpo.querySelectorAll('details').length, 0);
  senzaJson(testo);
  assert.equal(esterno.nomeStrumentoEsterno('PowerShell'), esterno.nomeStrumentoEsterno('Bash'));
});
// Cura 029, riga 308, D8: con l'Agente sul PC un'immagine allegata si dice SUBITO, prima dell'invio, e l'invio non parte finché c'è.
test('UI92 immagine allegata con l\'Agente sul PC: avviso subito in lingua e invio fermo', async t => {
  const { avvisoImmaginiEsterno } = await import('../../src/components/abbonamento-claude.js');
  t.after(() => impostaLingua('it'));
  for (const [lingua, attesa] of [['it', /questo modello non riceve immagini/iu], ['en', /this model does not receive images/iu]]) {
    impostaLingua(lingua);
    assert.match(avvisoImmaginiEsterno('esterno:abbonamento-claude', [{ tipo: 'immagine' }]), attesa);
    assert.match(avvisoImmaginiEsterno('esterno:abbonamento-claude', true), attesa);
  }
  assert.equal(avvisoImmaginiEsterno('esterno:abbonamento-claude', [{ tipo: 'file' }]), '');
  assert.equal(avvisoImmaginiEsterno('esterno:abbonamento-claude', false), '');
  assert.equal(avvisoImmaginiEsterno('anthropic:claude-sonnet-4-5', [{ tipo: 'immagine' }]), '');
  const { readFileSync } = await import('node:fs');
  const app = readFileSync(new URL('../../src/legacy/app.js', import.meta.url), 'utf8');
  const corpo = (nome) => app.slice(app.indexOf(`function ${nome}(`), app.indexOf('\n  }\n', app.indexOf(`function ${nome}(`)));
  // il compositore: avviso nella riga degli allegati e Invia spento; ogni via d'invio si ferma prima di partire
  assert.match(corpo('syncRunComposerState'), /avvisoImmaginiEsterno\(state\.model, state\.immaginiNelComposer === true\)/u);
  assert.match(corpo('syncRunComposerState'), /sendButton\.disabled = !attivo && \(uploadAllegatiInCorso\(\) \|\| Boolean\(avvisoImmagini\)\)/u);
  assert.match(corpo('disegnaAllegati'), /state\.immaginiNelComposer = allegatiComposer\.some\(a => a\?\.tipo === 'immagine'\)/u);
  for (const via of ['submitPrompt', 'accodaDalComposer']) assert.match(corpo(via), /if \(immaginiFermate\(/u, via);
  assert.match(corpo('immaginiFermate'), /avvisoImmaginiEsterno\(state\.model, allegati\)[\s\S]*return true/u);
});

// Cura 029, riga 308, D2 (giudice v3999): la riga di fine dice l'utilizzo in token e giri, in italiano e in inglese, senza valuta.
test('UI93 D2 utilizzo in token e giri senza valuta, IT ed EN', t => {
  t.after(() => impostaLingua('it'));
  for (const [lingua, attesi] of [['it', [/Utilizzo in token: 12\.345/u, /2 giri/u, /1 giro/u]], ['en', [/Usage in tokens: 12,345/u, /2 turns/u, /1 turn\b/u]]]) {
    impostaLingua(lingua);
    const due = rigaAbbonamento({ fase: 'fine', uso: { token: 12345, giri: 2 }, costoUsd: 1.09 });
    assert.match(due, attesi[0], lingua); assert.match(due, attesi[1], lingua);
    assert.match(rigaAbbonamento({ fase: 'fine', uso: { token: 1234, giri: 1 } }), attesi[2], lingua);
    assert.doesNotMatch(due, /USD|\$|€|1[.,]09|cost|undefined|NaN/iu, lingua);
    assert.doesNotMatch(rigaAbbonamento({ fase: 'avvio', uso: { token: 5, giri: 1 } }), /token/iu, lingua);
    assert.doesNotMatch(rigaAbbonamento({ fase: 'fine', uso: { token: -1, giri: 'x' } }), /token|giri|turns|NaN/iu, lingua);
  }
});
test('UI94 D4 PowerShell con timeout e sottofondo resta la carta della shell, mai JSON grezzo', () => {
  const { vista, corpo, testo } = carta('PowerShell', { command: 'Remove-Item -Recurse dist', description: 'Pulisce', timeout: 60000, run_in_background: false });
  assert.deepEqual([vista.tipo, vista.comando, vista.grezzo], ['shell', 'Remove-Item -Recurse dist', '']);
  assert.equal(corpo.querySelectorAll('details').length, 0);
  senzaJson(testo);
});
