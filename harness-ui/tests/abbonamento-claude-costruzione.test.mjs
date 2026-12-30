import test from 'node:test';
import assert from 'node:assert/strict';

/* Cura 0.2.10 (20/12/2026): la prova A18 sorveglia `process.env` solo DOPO aver costruito l'agente, quindi una lettura diretta fatta alla
   costruzione le sfugge: mutanti A5 (`process.env.HF_TOKEN`) e A6 (`Object.values(process.env)`). Qui la sorveglianza parte prima
   dell'import del modulo e vale anche per la strada vera di `server.mjs`, che costruisce l'agente senza passare `env`.
   Solo valori finti: dell'ambiente vero restano le due cartelle di sistema. */
const VIETATE = ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'ANTHROPIC_BASE_URL', 'OPENROUTER_API_KEY', 'HF_TOKEN',
  'AWS_SECRET_ACCESS_KEY', 'TALOS_HARNESS_UI_TOKEN', 'TALOS_ALTRA', 'NODE_OPTIONS', 'VARIABILE_PERSONALE'];
const AMMESSE = ['PATH', 'SystemRoot', 'windir', 'USERPROFILE', 'CLAUDE_CODE_OAUTH_TOKEN'];
const { SystemRoot = '', windir = '' } = process.env;
const finto = () => ({ ...Object.fromEntries(VIETATE.map((k) => [k, 'finto'])),
  SystemRoot, windir, PATH: '', USERPROFILE: 'finto', CLAUDE_CODE_OAUTH_TOKEN: 'finto' });

/** Esegue `fn` con un `process.env` finto che annota i valori presi col nome (`letti`) e i descrittori chiesti (`descritti`). */
async function sotto(fn) {
  const letti = [], descritti = [];
  const vero = process.env;
  process.env = new Proxy(finto(), {
    get(o, k) { if (typeof k === 'string') letti.push(k); return o[k]; },
    getOwnPropertyDescriptor(o, k) { if (typeof k === 'string') descritti.push(k); return Reflect.getOwnPropertyDescriptor(o, k); },
  });
  try { return { valore: await fn(), letti, descritti }; } finally { process.env = vero; }
}
const vietati = (nomi) => nomi.filter((k) => VIETATE.includes(k));

const caricato = await sotto(() => import('../src/abbonamento-claude.mjs'));
const { creaAgenteDesktop } = caricato.valore;

test('ACC-01: caricare il modulo non legge il valore di nessuna variabile vietata', () => {
  assert.deepEqual(vietati(caricato.letti), []);
});

test('ACC-02: costruito come in server.mjs (senza `env`), l\'agente non legge nessun valore e chiede solo i descrittori ammessi', async () => {
  const { valore, letti, descritti } = await sotto(() => creaAgenteDesktop({ claudeCodeEsterno: true }));
  assert.equal(valore.accesso(), 'oauth', 'la costruzione ha visto l\'ambiente sorvegliato');
  assert.deepEqual(letti, [], 'nessun valore letto col nome alla costruzione');
  /* `Object.keys` chiederebbe il descrittore di ogni nome: la lista chiusa usa `getOwnPropertyNames`, quindi un nome vietato qui è una lettura. */
  assert.deepEqual(vietati(descritti), []);
  for (const k of AMMESSE) assert.ok(descritti.includes(k), k);
});

test('ACC-03: con un `env` consegnato, la costruzione non tocca `process.env` per niente', async () => {
  const { valore, letti, descritti } = await sotto(() => creaAgenteDesktop({ claudeCodeEsterno: true, env: { PATH: '' } }));
  assert.equal(valore.accesso(), undefined);
  assert.deepEqual([...letti, ...descritti], []);
});

test('ACC-04: spento, la costruzione non legge niente', async () => {
  const { valore, letti, descritti } = await sotto(() => creaAgenteDesktop());
  assert.equal(valore.stato(), undefined);
  assert.deepEqual([...letti, ...descritti], []);
});
