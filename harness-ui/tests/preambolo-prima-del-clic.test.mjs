/*
 * Riga 51 (Prestazioni, 17/12/2026): il preambolo pronto PRIMA del clic.
 *
 * Oggi, dopo un giro in cui l'agente ha cambiato dei file (`WorkspaceChanged` ⇒ `segnalaFileCambiati`), il clic seguente ricostruisce
 * il preambolo da capo: quattro processi git e la camminata della mappa, tutti prima del primo token. La cura lo riprepara a fine giro
 * (sessione aperta), e al clic resta solo un controllo sul disco: la testa di git (HEAD e la punta del ramo) è quella di quando si è
 * preparato? Sì ⇒ si riusa, 0 git. No (cambio di ramo, un commit da fuori) ⇒ si ricostruisce, mai un preambolo vecchio.
 *
 * Contatori: `eseguiGit` finto (ogni chiamata contata) e `riusato` (false = una costruzione). Cartelle vere in TEMP, `.git` scritto a mano.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdirSync, mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as contesto from '../src/contesto-del-progetto.mjs';
import { createSessionRegistry } from '../src/session-registry.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

const { contestoDelProgetto, segnalaFileCambiati, dimenticaTuttiGliElenchi } = contesto;
/* Nella prova rossa la funzione non esiste ancora: senza, il fine giro non prepara niente, come oggi. */
const ripreparaContesto = (cartella) => (typeof contesto.ripreparaContesto === 'function' ? contesto.ripreparaContesto(cartella) : Promise.resolve([]));

function deposito(t, { ramo = 'main', punta = 'a'.repeat(40) } = {}) {
  const radice = mkdtempSync(join(tmpdir(), 'p51-'));
  t.after(() => rimuoviCartellaDiProva(radice));
  mkdirSync(join(radice, '.git', 'refs', 'heads'), { recursive: true });
  mkdirSync(join(radice, 'src'), { recursive: true });
  writeFileSync(join(radice, 'package.json'), '{"name":"p51","scripts":{"test":"node --test"}}\n');
  writeFileSync(join(radice, 'src', 'a.mjs'), 'export const a = 1;\n');
  writeFileSync(join(radice, 'AGENTS.md'), '# Regole\nUsa node --test.\n');
  scriviTesta(radice, ramo, punta);
  return radice;
}
function scriviTesta(radice, ramo, punta = 'a'.repeat(40)) {
  writeFileSync(join(radice, '.git', 'HEAD'), `ref: refs/heads/${ramo}\n`);
  writeFileSync(join(radice, '.git', 'refs', 'heads', ramo), `${punta}\n`);
}

/** Un git finto che legge il ramo dal disco (come il vero) e conta ogni chiamata. */
function gitContato() {
  const conta = { n: 0 };
  const eseguiGit = async (argomenti, cartella) => {
    conta.n += 1;
    const [a, b] = argomenti;
    if (a === 'rev-parse' && b === '--is-inside-work-tree') return 'true\n';
    if (a === 'rev-parse') return `${readFileSync(join(cartella, '.git', 'HEAD'), 'utf8').trim().replace('ref: refs/heads/', '')}\n`;
    if (a === 'log') return 'abc1234 first commit\n';
    return '';
  };
  return { conta, eseguiGit };
}

const ingresso = (cartella, eseguiGit, extra = {}) => ({ cartella, permesso: 'On request', modello: 'm', deps: { eseguiGit }, ...extra });

test('P51-01 — ROSSA prima della cura: dopo un giro che cambia i file, il fine giro prepara e il clic chiama git 0 volte, testo identico a uno costruito a freddo', async (t) => {
  dimenticaTuttiGliElenchi();
  const cartella = deposito(t);
  const { conta, eseguiGit } = gitContato();
  await contestoDelProgetto(ingresso(cartella, eseguiGit)); // primo giro della sessione
  segnalaFileCambiati(cartella); // l'agente ha scritto dei file (WorkspaceChanged)
  await ripreparaContesto(cartella); // fine giro: la sessione è aperta
  conta.n = 0;
  const clic = await contestoDelProgetto(ingresso(cartella, eseguiGit));
  assert.equal(conta.n, 0, `chiamate a git al clic: ${conta.n}`);
  assert.equal(clic.riusato, true);
  dimenticaTuttiGliElenchi();
  const freddo = await contestoDelProgetto(ingresso(cartella, gitContato().eseguiGit));
  assert.equal(clic.testo, freddo.testo, 'il preambolo preparato è byte per byte quello costruito al clic');
});

test('P51-02 — mai VECCHIO: cambio di ramo fra la preparazione e il clic ⇒ si ricostruisce e il testo dice il ramo nuovo', async (t) => {
  dimenticaTuttiGliElenchi();
  const cartella = deposito(t);
  const { conta, eseguiGit } = gitContato();
  const preparato = await contestoDelProgetto(ingresso(cartella, eseguiGit));
  assert.match(preparato.testo, /main/u);
  scriviTesta(cartella, 'altro-ramo');
  conta.n = 0;
  const clic = await contestoDelProgetto(ingresso(cartella, eseguiGit));
  assert.equal(clic.riusato, false, 'cambiato il ramo, il preparato non vale più');
  assert.ok(conta.n > 0);
  assert.match(clic.testo, /altro-ramo/u);
  assert.doesNotMatch(clic.testo, /\bmain\b/u);
});

test('P51-03 — mai VECCHIO: un commit fatto da fuori (la punta del ramo si muove, HEAD no) ⇒ si ricostruisce', async (t) => {
  dimenticaTuttiGliElenchi();
  const cartella = deposito(t);
  const { eseguiGit } = gitContato();
  await contestoDelProgetto(ingresso(cartella, eseguiGit));
  scriviTesta(cartella, 'main', 'b'.repeat(40));
  const clic = await contestoDelProgetto(ingresso(cartella, eseguiGit));
  assert.equal(clic.riusato, false);
});

test('P51-04 — cambio di cartella fra la preparazione e il clic: si usa il preambolo della cartella NUOVA, mai quello preparato', async (t) => {
  dimenticaTuttiGliElenchi();
  const a = deposito(t, { ramo: 'ramo-a' });
  const b = deposito(t, { ramo: 'ramo-b' });
  const { conta, eseguiGit } = gitContato();
  await contestoDelProgetto(ingresso(a, eseguiGit));
  segnalaFileCambiati(a);
  await ripreparaContesto(a);
  conta.n = 0;
  const clic = await contestoDelProgetto(ingresso(b, eseguiGit));
  assert.equal(clic.riusato, false);
  assert.ok(conta.n > 0, 'la cartella nuova si costruisce');
  assert.match(clic.testo, /ramo-b/u);
  assert.doesNotMatch(clic.testo, /ramo-a/u);
});

test('P51-05 — AL CONTRARIO: niente cambia fra preparazione e clic ⇒ si riusa quello pronto (0 git), anche con la testa di git controllata', async (t) => {
  dimenticaTuttiGliElenchi();
  const cartella = deposito(t);
  const { conta, eseguiGit } = gitContato();
  const primo = await contestoDelProgetto(ingresso(cartella, eseguiGit));
  conta.n = 0;
  for (let i = 0; i < 3; i += 1) {
    const clic = await contestoDelProgetto(ingresso(cartella, eseguiGit));
    assert.equal(clic.riusato, true);
    assert.equal(clic.testo, primo.testo);
  }
  assert.equal(conta.n, 0);
});

test('P51-06 — due intenti di fila costruiscono UNA volta; un clic mentre la preparazione è in volo la aspetta invece di rifarla', async (t) => {
  dimenticaTuttiGliElenchi();
  const cartella = deposito(t);
  const { conta, eseguiGit } = gitContato();
  await contestoDelProgetto(ingresso(cartella, eseguiGit));
  segnalaFileCambiati(cartella);
  conta.n = 0;
  const prima = ripreparaContesto(cartella);
  const seconda = ripreparaContesto(cartella);
  const clic = await contestoDelProgetto(ingresso(cartella, eseguiGit));
  const [esiti1, esiti2] = await Promise.all([prima, seconda]);
  assert.equal(esiti1.length, 1, 'il primo intento prepara la voce buttata');
  assert.equal(esiti2.length, 0, 'il secondo non ha niente da rifare');
  assert.equal(clic.riusato, true, 'il clic ha aspettato la preparazione in volo');
  const unaScheda = conta.n;
  dimenticaTuttiGliElenchi();
  const { conta: conta2, eseguiGit: git2 } = gitContato();
  await contestoDelProgetto(ingresso(cartella, git2));
  assert.equal(unaScheda, conta2.n, `una costruzione sola: ${unaScheda} chiamate contro ${conta2.n} di una costruzione`);
});

test('P51-07 — i file cambiano MENTRE si prepara: il preparato non entra nella cache, il clic ricostruisce sui file nuovi', async (t) => {
  dimenticaTuttiGliElenchi();
  const cartella = deposito(t);
  const { eseguiGit } = gitContato();
  await contestoDelProgetto(ingresso(cartella, eseguiGit));
  segnalaFileCambiati(cartella);
  const inVolo = ripreparaContesto(cartella);
  writeFileSync(join(cartella, 'src', 'nuovo.mjs'), 'export const b = 2;\n');
  segnalaFileCambiati(cartella);
  await inVolo;
  const clic = await contestoDelProgetto(ingresso(cartella, eseguiGit));
  assert.equal(clic.riusato, false, 'il preparato durante un cambio di file non vale');
  /* e la voce buttata in volo resta da ripreparare: il fine giro dopo la riprepara */
  segnalaFileCambiati(cartella);
  const esiti = await ripreparaContesto(cartella);
  assert.equal(esiti.length, 1);
});

test('P51-08 — nessun git in più per chi non apre una sessione: senza voci buttate il fine giro non costruisce niente; un registro senza sessioni non prepara', async (t) => {
  dimenticaTuttiGliElenchi();
  const cartella = deposito(t);
  const { conta } = gitContato();
  const esiti = await ripreparaContesto(cartella);
  assert.deepEqual(esiti, []);
  assert.equal(conta.n, 0);
  const chiamate = [];
  createSessionRegistry({ guardaWorkspaceFn: () => () => {}, ripreparaContestoFn: (c) => { chiamate.push(c); return Promise.resolve([]); } });
  await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual(chiamate, [], 'all avvio del server nessuna preparazione');
});

test('P51-09 — il registro riprepara a fine giro, sulla cartella della sessione aperta', async () => {
  const chiamate = [];
  let emetti;
  const avviaSessioneFn = async (input) => { emetti = input.onEvento; emetti({ type: 'RunStarted', threadId: 't', runId: 'r' }); return new Promise(() => {}); };
  const preparaEsecuzioneFn = () => ({ cartella: '/tmp/p51', comandoProva: 'npm test', task: { id: 'libero:full-access', consegna: 'c', consegnaCorta: 'c' } });
  const registro = createSessionRegistry({ guardaWorkspaceFn: () => () => {}, avviaSessioneFn, preparaEsecuzioneFn, modello: 'm', chiave: 'k',
    ripreparaContestoFn: (c) => { chiamate.push(c); return Promise.resolve([]); } });
  registro.avvia('libero:full-access');
  await new Promise((r) => setTimeout(r, 10));
  assert.deepEqual(chiamate, [], 'durante il giro niente');
  emetti({ type: 'RunFinished', threadId: 't', runId: 'r' });
  assert.deepEqual(chiamate, ['/tmp/p51']);
});

test('P51-10 — il fine giro di una cartella riprepara SOLO quella: un altra cartella buttata resta da rifare e nessun git le si spende (mutante M6)', async (t) => {
  dimenticaTuttiGliElenchi();
  const a = deposito(t, { ramo: 'ramo-a' });
  const b = deposito(t, { ramo: 'ramo-b' });
  const { conta, eseguiGit } = gitContato();
  await contestoDelProgetto(ingresso(a, eseguiGit));
  await contestoDelProgetto(ingresso(b, eseguiGit));
  segnalaFileCambiati(a);
  segnalaFileCambiati(b);
  conta.n = 0;
  const esiti = await ripreparaContesto(a);
  assert.equal(esiti.length, 1, 'solo la cartella della sessione che ha chiuso il giro');
  assert.ok(conta.n > 0);
  const esitiB = await ripreparaContesto(b);
  assert.equal(esitiB.length, 1, 'la cartella B era ancora da rifare');
});

/* Revisione del giudice (17/12): la firma legge percorsi presi da file del PROGETTO, che possono essere ostili. */
const { firmaDellaTesta } = contesto;

test('P51-11 — HEAD ostile: `ref:` che esce dal deposito (.., barra rovesciata, carattere di controllo, niente refs/) ⇒ la firma è solo il testo di HEAD, nessun file letto fuori', async (t) => {
  const cartella = deposito(t);
  writeFileSync(join(cartella, 'segreto.txt'), 'NON-DEVE-USCIRE\n');
  for (const ref of ['../segreto.txt', 'refs/heads/../../segreto.txt', 'refs\\heads\\..\\..\\segreto.txt', 'refs/heads/a\u0001b', 'heads/main']) {
    writeFileSync(join(cartella, '.git', 'HEAD'), `ref: ${ref}\n`);
    const firma = await firmaDellaTesta(cartella);
    assert.equal(firma, `ref: ${ref}`, `ramo rifiutato: ${JSON.stringify(ref)}`);
  }
  writeFileSync(join(cartella, '.git', 'HEAD'), 'ref: refs/heads/main\n');
  assert.equal(await firmaDellaTesta(cartella), `ref: refs/heads/main\n${'a'.repeat(40)}`, 'AL CONTRARIO: un ramo buono si legge');
});

test('P51-12 — tetto di 4 KB su ogni lettura: HEAD, punta del ramo, .git e commondir di 5 KB ⇒ firma null e il clic ricostruisce', async (t) => {
  dimenticaTuttiGliElenchi();
  const cinqueKB = 'x'.repeat(5 * 1024);
  const cartella = deposito(t);
  writeFileSync(join(cartella, '.git', 'HEAD'), cinqueKB);
  assert.equal(await firmaDellaTesta(cartella), null, 'HEAD oltre il tetto');
  const { eseguiGit } = gitContato();
  await contestoDelProgetto(ingresso(cartella, eseguiGit));
  const clic = await contestoDelProgetto(ingresso(cartella, eseguiGit));
  assert.equal(clic.riusato, false, 'firma illeggibile ⇒ mai riuso');
  scriviTesta(cartella, 'main', cinqueKB);
  assert.equal(await firmaDellaTesta(cartella), null, 'punta del ramo oltre il tetto');
  const albero = deposito(t);
  const vero = join(albero, '.git');
  const lavoro = mkdtempSync(join(tmpdir(), 'p51-wt-'));
  t.after(() => rimuoviCartellaDiProva(lavoro));
  writeFileSync(join(lavoro, '.git'), `gitdir: ${vero}\n${'#'.repeat(5 * 1024)}`);
  assert.equal(await firmaDellaTesta(lavoro), null, '.git oltre il tetto');
  const dirWt = join(vero, 'worktrees', 'w');
  mkdirSync(dirWt, { recursive: true });
  writeFileSync(join(dirWt, 'HEAD'), 'ref: refs/heads/fuori\n');
  writeFileSync(join(dirWt, 'commondir'), `../..\n${' '.repeat(5 * 1024)}x`);
  writeFileSync(join(lavoro, '.git'), `gitdir: ${dirWt}\n`);
  assert.equal(await firmaDellaTesta(lavoro), null, 'commondir oltre il tetto');
});

test('P51-13 — gitdir e commondir come git, un salto solo: worktree vero letto; gitdir che rimanda a un secondo gitdir ⇒ null', async (t) => {
  const principale = deposito(t);
  const vero = join(principale, '.git');
  scriviTesta(principale, 'fuori', 'c'.repeat(40));
  scriviTesta(principale, 'main');
  const dirWt = join(vero, 'worktrees', 'w');
  mkdirSync(dirWt, { recursive: true });
  writeFileSync(join(dirWt, 'HEAD'), 'ref: refs/heads/fuori\n');
  writeFileSync(join(dirWt, 'commondir'), '../..\n');
  const lavoro = mkdtempSync(join(tmpdir(), 'p51-wt-'));
  t.after(() => rimuoviCartellaDiProva(lavoro));
  writeFileSync(join(lavoro, '.git'), `gitdir: ${dirWt}\n`);
  assert.equal(await firmaDellaTesta(lavoro), `ref: refs/heads/fuori\n${'c'.repeat(40)}`, 'worktree: punta dal deposito comune');
  const ponte = join(lavoro, 'ponte');
  writeFileSync(ponte, `gitdir: ${dirWt}\n`);
  writeFileSync(join(lavoro, '.git'), 'gitdir: ponte\n');
  assert.equal(await firmaDellaTesta(lavoro), null, 'un gitdir che rimanda a un altro gitdir non si segue');
});

test('P51-14 — ripreparaContesto risponde SEMPRE con un elenco, anche con una cartella non valida', async () => {
  for (const cattiva of ['', null, undefined, 42]) {
    assert.deepEqual(await contesto.ripreparaContesto(cattiva), [], `cartella ${JSON.stringify(cattiva)}`);
  }
});
