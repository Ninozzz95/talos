/*
 * Riga 252 del registro dell'owner (decisione 220, 05/11/2026 11:25): un comando del terminale che SCRIVE su un file delle chiavi
 * (`>`, `>>`, `tee`, copia o sposta verso il file, `sed -i`…) prende la chiave «scrittura», separata dalla lettura (decisione 107);
 * se il nucleo non sa dire con certezza se il comando scrive, niente «per la sessione»: il sì vale una volta.
 * La chiave «lettura» la prende solo un comando dell'elenco chiuso di sola lettura (`soloLetture`, scritture-della-shell.mjs).
 * Il sì «per la sessione» a una lettura copre le letture di quel file e basta; quello a una scrittura copre le scritture di quel file.
 * Accesso pieno: nessun cambio (decisione 161, i segreti del progetto passano senza carta).
 * Come Hermes (clone 2026-11-27): il sì di sessione si ricorda per chiave del pericolo (`tools/approval.py:319-322`), e un comando che
 * gli scanner non leggono fino in fondo si consente una volta sola (`:1037-1040`, `allow_session=False` a `:726-727`). Claude Code:
 * `Read(.env)` ed `Edit(.env)` sono regole diverse. Nei titoli i comandi della sonda hanno un numero, non il testo.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { verificaPermessoScrittura } from '../src/kernel/talosHarness.mjs';
import { chiaveDelConsensoDi } from '../src/path-policy.mjs';
import { rimuoviCartellaDiProvaAttesa } from './aiuto/rimuovi-cartella-di-prova.mjs';

const radice = realpathSync.native(mkdtempSync(join(tmpdir(), 'talos-252-')));
const progetto = join(radice, 'progetto');
mkdirSync(progetto, { recursive: true });
writeFileSync(join(progetto, '.env'), 'X=1\n');
const LIVELLO = { livelloAccesso: 'scrittura-progetto', cartella: progetto };
test.after(() => rimuoviCartellaDiProvaAttesa(radice));

/** Il sì «per la sessione» dato alla carta di `comando`, con la chiave che il registro salva (session-registry, `percorsoSegreto`). */
async function consensoDi(comando, livello = LIVELLO) {
  const carte = [];
  await verificaPermessoScrittura({ tipo: 'shell', comando }, { ...livello, chiediApprovazioneFn: async (a) => { carte.push(a); return true; } });
  assert.equal(carte.length, 1, `premessa: «${comando}» chiede`);
  const chiave = chiaveDelConsensoDi(carte[0].segreto, carte[0].tipo, carte[0].comando ?? carte[0].percorso);
  assert.ok(chiave, `premessa: la carta di «${comando}» ha una chiave per la sessione`);
  return { segretiConsentiti: [chiave] };
}
const consensoDellaLettura = () => consensoDi('cat .env');

async function carteDi(comando, consensiSessione, livello = LIVELLO) {
  const carte = [];
  await verificaPermessoScrittura({ tipo: 'shell', comando }, { ...livello, consensiSessione, chiediApprovazioneFn: async (a) => { carte.push(a); return false; } });
  return carte;
}

const SCRITTURE = ['echo X=2 >> .env', 'echo X=2 > .env', 'cp altro.txt .env', 'tee -a .env', 'sed -i s/X/Y/ .env', 'mv .env vecchio.txt'];

test('252: dopo il sì di sessione alla lettura, leggere di nuovo .env non chiede (guardia)', async () => {
  assert.equal((await carteDi('cat .env', await consensoDellaLettura())).length, 0);
});

test('252: il sì di sessione alla lettura copre anche le altre letture dello stesso file, senza carte in più', async () => {
  const consensi = await consensoDellaLettura();
  for (const comando of ['grep X .env', 'cat .env | wc -l', 'cat .env 2>/dev/null', 'head -n 1 .env']) {
    assert.equal((await carteDi(comando, consensi)).length, 0, comando);
  }
  /* 0.2.6, giro 3 (giudice v3134 punto 1): una redirezione che non va a nul non è una lettura; copiare il segreto in un altro file
     chiede una volta (prima il sì alla lettura lo copriva) */
  assert.equal((await carteDi('cat .env > copia.txt', consensi)).length, 1, 'cat .env > copia.txt');
});

for (const [n, comando] of SCRITTURE.entries()) {
  test(`252: il sì di sessione alla lettura non vale per la scrittura W${n + 1}`, async () => {
    assert.equal((await carteDi(comando, await consensoDellaLettura())).length, 1, 'scrivere il file delle chiavi chiede ancora');
  });
}

test('252: senza il sì di sessione, scrivere .env dal terminale chiede (guardia)', async () => {
  for (const comando of SCRITTURE) assert.equal((await carteDi(comando, { segretiConsentiti: [] })).length, 1, comando);
});

test('252: il sì di sessione a una scrittura vale per le scritture dello stesso file, non per le letture', async () => {
  const consensi = await consensoDi('echo X=2 >> .env');
  assert.equal((await carteDi('echo X=3 > .env', consensi)).length, 0, 'un altra scrittura dello stesso file');
  assert.equal((await carteDi('cat .env', consensi)).length, 1, 'la lettura ha il suo sì');
});

/* Decisione 220 (REGISTRO-DECISIONI-OWNER.md:369): nel dubbio il pulsante «per la sessione» non compare. Il nucleo non dà la chiave
   (il registro rifiuta `ambito: 'percorso'`) e la carta lo dice all'interfaccia con `segreto.senzaSessione`. */
const DUBBI = ['cp .env backup.env', 'python -c "open(\'.env\').read()"', 'node -e "require(\'fs\').readFileSync(\'.env\')"', 'cat .env > $OUT'];
test('252: se non si sa con certezza se il comando scrive, niente sì per la sessione (solo una volta)', async () => {
  for (const [n, comando] of DUBBI.entries()) {
    const carte = [];
    await verificaPermessoScrittura({ tipo: 'shell', comando }, { ...LIVELLO, chiediApprovazioneFn: async (a) => { carte.push(a); return true; } });
    assert.equal(carte.length, 1, `D${n + 1}: chiede`);
    assert.equal(chiaveDelConsensoDi(carte[0].segreto, 'shell', comando), null, `D${n + 1}: nessuna chiave per la sessione`);
    assert.equal(carte[0].segreto.senzaSessione, true, `D${n + 1}: la carta toglie «per la sessione»`);
  }
  const lettura = [];
  await verificaPermessoScrittura({ tipo: 'shell', comando: 'cat .env' }, { ...LIVELLO, chiediApprovazioneFn: async (a) => { lettura.push(a); return true; } });
  assert.equal(lettura[0].segreto.senzaSessione, undefined, 'una lettura dell elenco chiuso tiene «per la sessione»');
});

/* La sonda del controllore di 06b (`06b-p1-cura-252-controllo/sonda.mjs`, 50 comandi): i suoi 43 che scrivono o eseguono (S1-S43) più 5
   opzioni che scrivono (S44-S48); le sue 7 letture (L1-L7) più 6 (L8-L13). Dopo il sì di sessione alla lettura nessuna S passa senza
   carta e nessuna L chiede. Nei titoli solo il numero. */
const SONDA_SCRIVE = [
  'echo X >> .env', 'printf X > .env', 'cp altro .env', 'truncate -s 0 .env', 'rm .env', 'dd if=a of=.env',
  'sort -o .env .env', 'uniq a .env', 'curl -o .env http://x', 'wget -O .env http://x', 'ln -sf a .env', 'touch .env',
  'chmod 666 .env', 'git checkout -- .env', 'git restore .env', 'patch .env < p.diff', 'awk -i inplace 1 .env',
  'perl -pi -e s/X/Y/ .env', 'sponge .env', 'gzip .env', 'openssl enc -in a -out .env', 'tar -xf a.tar .env',
  'cat .env > .env.bak', 'echo X >> sub/../.env', 'echo X >> ".env"', "echo X >> '.env'", 'echo X >> .\\.env', 'echo X >> .ENV',
  'cat a | tee .env', 'install a .env', 'rsync a .env', 'echo X 1>>.env', 'echo X >>.env', 'cat .env; echo X >> .env',
  'cmd /c "echo X >> .env"', 'bash -c "echo X >> .env"', 'Set-Content .env X', 'Add-Content -Path .env -Value X',
  'node scrivi.js .env', 'python scrivi.py .env', 'vim -c wq .env', 'ex -sc wq .env', 'split -l1 a .env',
  'sort --out=.env .env', 'sort -uo.env .env', 'find . -name .env -delete', 'sed -n 1p .env -i', 'git diff --output=.env',
  'rg --hostname-bin=./x.cmd --hyperlink-format=default X .env',
];
const SONDA_LEGGE = ['grep X .env', 'head -n 1 .env', 'cat .env | wc -l', 'wc -l .env', 'diff .env a', 'type .env', 'Get-Content .env',
  'cat .env > copia.txt', 'cat .env 2>/dev/null', 'sort .env', 'sed -n 1,3p .env', 'git diff -- .env', 'wc -l < .env', 'rg X .env'];
test('252: elenco chiuso, dopo il sì di sessione alla lettura nessun comando della sonda che scrive passa senza carta', async () => {
  const consensi = await consensoDellaLettura();
  const passati = [];
  for (const [n, comando] of SONDA_SCRIVE.entries()) if ((await carteDi(comando, consensi)).length === 0) passati.push(`S${n + 1}`);
  assert.deepEqual(passati, [], 'passano senza carta');
});
test('252: elenco chiuso, le letture già permesse non chiedono carte in più', async () => {
  const consensi = await consensoDellaLettura();
  const chiedono = [];
  for (const [n, comando] of SONDA_LEGGE.entries()) if ((await carteDi(comando, consensi)).length !== 0) chiedono.push(`L${n + 1}`);
  assert.deepEqual(chiedono, ['L8'], 'chiedono ancora: solo `cat .env > copia.txt` (giro 3: una redirezione non è una lettura)');
});

test('252: codice dato a un interprete accanto a una scrittura riconosciuta resta nel dubbio', async () => {
  const consensi = await consensoDi('echo X=2 >> .env');
  assert.equal((await carteDi('echo X=3 >> .env && node -e "1"', consensi)).length, 1, 'I1');
  assert.equal((await carteDi('echo X=3 >> .env && python -c "1"', consensi)).length, 1, 'I2');
});

test('252: la chiave del sì, composta a parole', () => {
  const env = { classe: 'segreto', percorso: '.env' };
  assert.equal(chiaveDelConsensoDi(env, 'leggi', '.env'), 'lettura:segreto:.env', 'leggi: come prima');
  assert.equal(chiaveDelConsensoDi(env, 'scrivi', '.env'), 'scrittura:segreto:.env', 'scrivi: come prima');
  assert.equal(chiaveDelConsensoDi(env, 'shell', 'grep X .env'), 'lettura:segreto:.env');
  assert.equal(chiaveDelConsensoDi(env, 'shell', 'echo X >> ./.env'), 'scrittura:segreto:.env', 'lo stesso file scritto con ./ davanti');
  assert.equal(chiaveDelConsensoDi(env, 'shell', 'cat .env > $OUT'), null, 'un bersaglio che non si sa dire: nessun sì per la sessione');
  assert.equal(chiaveDelConsensoDi(env, 'shell', 'scrivi .env'), null, 'un comando fuori dall elenco chiuso: nessun sì per la sessione');
  assert.equal(chiaveDelConsensoDi(env, 'shell', undefined), null, 'senza il comando nessun sì per la sessione');
});

test('252: la chiave della scrittura, a parole: grafia di Windows, carta a due pezzi, bersaglio risolto', () => {
  const env = { classe: 'segreto', percorso: '.env' };
  if (process.platform === 'win32') assert.equal(chiaveDelConsensoDi(env, 'shell', 'echo X >> .ENV'), 'scrittura:segreto:.env', 'K1: Windows non distingue le maiuscole');
  assert.equal(chiaveDelConsensoDi({ classe: 'segreto', percorso: 'link.txt → .env' }, 'shell', 'echo X >> .env'), 'scrittura:segreto:link.txt → .env', 'K2: il secondo pezzo della carta');
  assert.equal(chiaveDelConsensoDi(env, 'shell', 'echo X >> .env; D=.env.local; echo Y >> $D'), null, 'K3: un altro segreto, visto solo dal percorso risolto');
});

/* L'elenco chiuso a parole: E1-E14 non sono letture sicure (un'opzione che scrive, un'espansione, un glob dove un'opzione scrive, una
   lettura diversa con e senza la barra rovescia come fuga, un nome che non è un comando dell'elenco); R1-R8 lo sono. */
const FUORI_ELENCO = ['sort $OPZ .env', 'sort * .env', 'rg --pre scrivi X .env', 'toString .env', 'uniq -c .env b', 'find . -name .env -delete',
  'sed -n 1q .env', 'git diff --output=x .env', 'cat .env \\; touch x', 'cat $(scrivi) .env', 'scrivi .env', 'git -C . status .env',
  'diff <(scrivi) .env', 'grep X .env > >(scrivi)', 'rg --hostname-bin scrivi X .env'];
const NELL_ELENCO = ['grep -n X .env', 'sort -u -k2 .env', 'uniq -c .env', 'find . -name .env', 'sed -n 2,4p .env', 'git log -p -- .env',
  'rg -n X .env', 'cd sub && cat ../.env | wc -l'];
test('252: elenco chiuso, a parole', () => {
  const env = { classe: 'segreto', percorso: '.env' };
  for (const [n, comando] of FUORI_ELENCO.entries()) assert.equal(chiaveDelConsensoDi(env, 'shell', comando), null, `E${n + 1}`);
  for (const [n, comando] of NELL_ELENCO.entries()) assert.equal(chiaveDelConsensoDi(env, 'shell', comando), 'lettura:segreto:.env', `R${n + 1}`);
});

test('252: in Accesso pieno nessuna carta in più (decisione 161)', async () => {
  const pieno = { livelloAccesso: 'accesso-pieno', cartella: progetto };
  for (const comando of ['cat .env', ...SCRITTURE]) assert.equal((await carteDi(comando, { segretiConsentiti: [] }, pieno)).length, 0, comando);
});
