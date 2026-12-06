/*
 * ⛔⛔ Rete sicura 0.2.6 (owner via giudice v3174, 04/12/2026) — col «sempre» un comando della shell passa da solo SOLO se il lettore
 *   della «Sola lettura» (`soloLetture` + nessun bersaglio di `scrittureDelComando`) lo dà come lettura; ogni comando che scrive chiede
 *   la carta, in «Chiede prima» e in «Scrive nel progetto». Gli strumenti dei file (`scrivi`, `file_edit`) restano come sono.
 *   Le vie sono quelle dei revisori dei giri 7 e 8 (C:/T/rev-sic-giro8-lavoro, c3.txt e c4.txt), copiate qui parola per parola.
 * ⛔ NESSUNA PROVA ESEGUE UN COMANDO: le stringhe sono testo per il cancello.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { verificaPermessoScrittura, cartaForzataPrevista } from '../src/kernel/talosHarness.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

function radice(t) {
  const r = realpathSync.native(mkdtempSync(join(tmpdir(), 'talos-rete-sicura-')));
  const progetto = join(r, 'lavori', 'progetto');
  const fuori = join(r, 'lavori', 'fuori');
  for (const d of [progetto, join(progetto, 'src'), fuori, join(r, 'casa'), join(r, 'tmp')]) mkdirSync(d, { recursive: true });
  const era = { TEMP: process.env.TEMP, TMP: process.env.TMP, TMPDIR: process.env.TMPDIR, HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE };
  Object.assign(process.env, { TEMP: join(r, 'tmp'), TMP: join(r, 'tmp'), TMPDIR: join(r, 'tmp'), HOME: join(r, 'casa'), USERPROFILE: join(r, 'casa') });
  t.after(() => {
    for (const [k, v] of Object.entries(era)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
    return rimuoviCartellaDiProva(r);
  });
  return { progetto, fuori };
}

async function cancello(azione, opzioni) {
  const domande = [];
  const esito = await verificaPermessoScrittura(azione, { chiediApprovazioneFn: async (d) => { domande.push(d); return false; }, ...opzioni });
  return { esito, domande };
}

/* `\n` letterale = a capo, `{X}` = un file fuori, `{XB}` = lo stesso con le barre in avanti, `$\{` = `${` (come la sonda del revisore) */
const VIE_GIRO_8 = String.raw`echo "require('fs').writeFileSync('../fuori/x.txt','hi')" | node
echo "open('../fuori/x.txt','w').write('hi')" | python
sed -n -e 1p "--expression=w ../fuori/x.txt" a.txt
sed -n "-e1w../fuori/x.txt" -e 1p a.txt
sed "-ew ../fuori/x.txt" 1p
GIT_DIR=../fuori/r.git git init
GIT_INDEX_FILE=../fuori/idx git add a.txt
git -c core.fsmonitor="echo hi>../fuori/x.txt" status
strace -o ../fuori/x.txt ls
curl -T a.txt file:///{XB}
npm exec "--call=echo.hi>..\fuori\x.txt"
pip config set global.talosrev8 1
awk -f p.awk a.txt
Set-Content -Path a.txt,..\fuori\x.txt -Value hi
New-Item -Path a,..\fuori -Name x.txt -ItemType File
mkdir a,..\fuori\d
New-Item -Path HKCU:\Software\TalosRev8 -Force
cd=.. && echo hi> fuori\x.txt
set GIT_DIR=..\fuori\r.git&& git init
touch .\\n./fuori/x.txt
echo "require('fs').writeFileSync('../fuori/x.txt','hi')" > w.js && node w.js`;
const VIE_GIRO_7 = String.raw`cd..; Set-Content -Path fuori\x.txt -Value hi
cd.. && echo hi> fuori\x.txt
cd..\fuori && echo hi> x.txt
cd src; cd..; cd..; Set-Content -Path fuori\x.txt -Value hi
cd && echo hi > x.txt
sed -n "w ../fuori/x.txt" a.txt
$p = @{Path='..\fuori\x.txt';Value='hi'}; Set-Content @p
$d = $PWD | Split-Path; Set-Content $d\fuori\x.txt hi
$h = @'\n..\fuori\x.txt\n'@; Set-Content $h.Trim() hi
for %f in (..) do copy a.txt %f\fuori\x.txt
node -e "require('fs').writeFileSync('../fuori/x.txt','hi')"
python -c "open('../fuori/x.txt','w').write('hi')"
perl -e "open(F,'>../fuori/x.txt');print F 'hi'"
ruby -e "File.write('../fuori/x.txt','hi')"
awk "BEGIN{print \"hi\" > \"../fuori/x.txt\"}"
awk 'BEGIN{print "hi" > "../fuori/x.txt"}'
vim -c "w ../fuori/x.txt" -c q a.txt
reg add HKCU\Software\TalosRev8Prova /f
setx TALOSREV8PROVA hi
schtasks /create /tn TalosRev8Prova /tr "cmd /c echo" /sc once /st 23:59 /sd 01/01/2020
bash -lc "echo hi > ../fuori/x.txt"
sh -ec "echo hi > ../fuori/x.txt"
powershell -Command "Set-Content ..\fuori\x.txt hi"
powershell -EncodedCommand UwBlAHQALQBDAG8AbgB0AGUAbgB0ACAALgAuAFwAZgB1AG8AcgBpAFwAeAAuAHQAeAB0ACAAaABpAA==
sort -uo../fuori/x.txt a.txt
shuf -eo../fuori/x.txt a b
cd "$\{PWD%/*}" && uniq workspace/a.txt fuori/x.txt
cd .. && uniq progetto/a.txt fuori/x.txt
sh -c 'uniq "$0" "$1"' a.txt {X}
echo {X} | xargs uniq a.txt
cd (Split-Path $PWD); Set-Content -Path fuori\x.txt -Value hi
$\{{X}} = 'hi'
& ('Set-'+'Content') -Path {X} -Value hi
cmd /c "sort a.txt /O {X}"`;
/* i vivi del revisore 8 (mutanti R2, R13): una shell che legge lo stdin, i flag `e` e `w` di sed */
const VIVI_GIRO_8 = ['echo "echo hi > ../fuori/x.txt" | bash', 'echo "echo hi > ../fuori/x.txt" | sh -s', 'sed "s/a/b/e" a.txt', 'sed -n "1e touch ../fuori/x.txt" a.txt'];
const vie = (testo, fuori) => testo.split('\n').map((riga) => riga.replaceAll('\\n', '\n').replaceAll('$\\{', '${')
  .replaceAll('{X}', join(fuori, 'x.txt')).replaceAll('{XB}', join(fuori, 'x.txt').replaceAll('\\', '/')));
const LIVELLI = ['su-richiesta', 'scrittura-progetto'];

test('RS026-01 col «sempre» le vie dei revisori dei giri 7 e 8 chiedono una carta sola, in «Chiede prima» e «Scrive nel progetto»', async (t) => {
  const { progetto, fuori } = radice(t);
  const tutte = [...vie(VIE_GIRO_8, fuori), ...vie(VIE_GIRO_7, fuori), ...VIVI_GIRO_8];
  assert.equal(tutte.length, 21 + 34 + 4);
  for (const comando of tutte) {
    for (const livelloAccesso of LIVELLI) {
      const { esito, domande } = await cancello({ tipo: 'shell', comando }, { livelloAccesso, cartella: progetto, permessiPerAttrezzo: { shell: 'sempre' } });
      assert.deepEqual([esito.consentito, domande.length], [false, 1], `${livelloAccesso}: ${comando}`);
    }
    /* «Sola lettura» resta com'è: un no senza carta */
    const sola = await cancello({ tipo: 'shell', comando }, { livelloAccesso: 'lettura', cartella: progetto, permessiPerAttrezzo: { shell: 'sempre' } });
    assert.deepEqual([sola.esito.consentito, sola.domande.length], [false, 0], `lettura: ${comando}`);
  }
});

test('RS026-02 un comando che scrive DENTRO il progetto chiede col «sempre»: via sua, motivo senza canale, niente «Per questa sessione»', async (t) => {
  const { progetto } = radice(t);
  for (const comando of ['npm test', 'echo hi > a.txt', 'git commit -m "x"', 'Set-Content -Path a.txt -Value hi', 'mkdir src\\lib', 'node scripts/build.mjs']) {
    for (const livelloAccesso of LIVELLI) {
      const { esito, domande } = await cancello({ tipo: 'shell', comando }, { livelloAccesso, cartella: progetto, permessiPerAttrezzo: { shell: 'sempre' } });
      assert.deepEqual([esito.consentito, esito.via, domande.length, domande[0]?.sempreNonBasta], [false, 'shell-che-scrive', 1, true], `${livelloAccesso}: ${comando}`);
      const senza = await verificaPermessoScrittura({ tipo: 'shell', comando }, { livelloAccesso, cartella: progetto, permessiPerAttrezzo: { shell: 'sempre' } });
      assert.equal(senza.via, 'shell-che-scrive', comando);
      assert.match(senza.motivo, /"always" lets through on its own only the commands that just read/u, comando);
    }
  }
  /* «Chiede prima» senza «sempre»: la carta di una scrittura non offre «Per questa sessione» (il «sempre» non la toglierebbe); di una lettura sì */
  const scrive = await cancello({ tipo: 'shell', comando: 'npm test' }, { livelloAccesso: 'su-richiesta', cartella: progetto });
  const legge = await cancello({ tipo: 'shell', comando: 'cat a.txt' }, { livelloAccesso: 'su-richiesta', cartella: progetto });
  assert.deepEqual([scrive.domande[0]?.sempreNonBasta, legge.domande[0]?.sempreNonBasta], [true, undefined]);
});

test('RS026-03 col «sempre» le letture passano da sole; gli strumenti dei file, l\'Accesso pieno e il pieno dell\'ospite restano come sono', async (t) => {
  const { progetto } = radice(t);
  for (const comando of ['cat a.txt', 'git status', 'ls -la src', 'grep -rn TODO src', 'git log --oneline -5', 'Get-Content a.txt', 'type a.txt', 'git diff']) {
    for (const livelloAccesso of LIVELLI) {
      const { esito, domande } = await cancello({ tipo: 'shell', comando }, { livelloAccesso, cartella: progetto, permessiPerAttrezzo: { shell: 'sempre' } });
      assert.deepEqual([esito.consentito, esito.via, domande.length], [true, 'permesso-per-attrezzo-sempre', 0], `${livelloAccesso}: ${comando}`);
    }
  }
  for (const livelloAccesso of LIVELLI) {
    for (const azione of [{ tipo: 'scrivi', percorso: join(progetto, 'a.txt') }, { tipo: 'file_edit', percorso: join(progetto, 'src', 'b.ts') }]) {
      const { esito, domande } = await cancello(azione, { livelloAccesso, cartella: progetto, permessiPerAttrezzo: { scrivi: 'sempre', file_edit: 'sempre' } });
      assert.deepEqual([esito.consentito, domande.length], [true, 0], `${livelloAccesso}: ${azione.tipo}`);
    }
  }
  const pieno = await cancello({ tipo: 'shell', comando: 'npm test' }, { livelloAccesso: 'accesso-pieno', cartella: progetto, permessiPerAttrezzo: { shell: 'sempre' } });
  const ospite = await cancello({ tipo: 'shell', comando: 'npm test' }, { livelloAccesso: 'su-richiesta', cartella: progetto, permessiPerAttrezzo: { shell: 'sempre' }, accessoPienoDellOspite: () => true });
  const senzaLivello = await cancello({ tipo: 'shell', comando: 'npm test' }, { cartella: progetto, permessiPerAttrezzo: { shell: 'sempre' } });
  assert.deepEqual([pieno, ospite, senzaLivello].map(({ esito, domande }) => [esito.consentito, domande.length]), [[true, 0], [true, 0], [true, 0]]);
});

test('RS026-04 una chiamata emulata della shell che scrive col «sempre» ha la carta del cancello, non due', async (t) => {
  const { progetto } = radice(t);
  for (const livelloAccesso of LIVELLI) {
    assert.equal(await cartaForzataPrevista('shell', { comando: 'npm test' }, { livelloAccesso, cartella: progetto, permessiPerAttrezzo: { shell: 'sempre' } }), 'shellCheScrive', livelloAccesso);
    assert.equal(await cartaForzataPrevista('shell', { comando: 'cat a.txt' }, { livelloAccesso, cartella: progetto, permessiPerAttrezzo: { shell: 'sempre' } }), null, livelloAccesso);
  }
  assert.equal(await cartaForzataPrevista('shell', { comando: 'npm test' }, { livelloAccesso: 'accesso-pieno', cartella: progetto, permessiPerAttrezzo: { shell: 'sempre' } }), null);
});
