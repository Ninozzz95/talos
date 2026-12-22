/*
 * Galaxy V2, la scheda di passaggio a finestra piccola (difetto basso della revisione 16-17/12, 900x600): la scheda che si apre su un corpo
 * (passaggio del puntatore o Spazio, bozzetto `mostraPassa` :3400-3406) stava fra W-310 e H-90 a misura fissa: vicino ai bordi copriva le barre
 * dei comandi o, alta, usciva sotto. Contratto: posto preferito del bozzetto (x+16, y+14, non oltre W-310 e H-90) quando c'è spazio; se no,
 * dentro l'area fra le barre (vista.ts `area()`), e un contenuto lungo scorre dentro la scheda invece di allungarla fuori.
 * DOM finto: rettangoli e misure scritti a mano, nessun browser.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { postoPassa } from '../../src/features/galaxy/vista.ts';

const MISURE = [[900, 600], [800, 500], [1024, 640], [1280, 720], [1920, 1080]];
/** Le barre come le misura `area()`: a finestra stretta la barra di sopra va a capo (più alta). */
function areaDi(W, H) { const su = W < 1000 ? 104 : 58; const giu = W < 1000 ? 70 : 52; return { A: { x0: 8, y0: su + 6, x1: W - 8, y1: H - giu - 6 }, su, giu }; }
const CORPI = (W, H) => [['alto-sinistra', 4, 4], ['alto-destra', W - 4, 4], ['basso-sinistra', 4, H - 4], ['basso-destra', W - 4, H - 4], ['centro', W / 2, H / 2]];
const SCHEDE = [['corta', 220, 62], ['larga', 300, 84], ['lunga', 300, 2400]];

test('GALAXY-SCHEDA-01 a ogni misura e per un corpo in ogni angolo e al centro, la scheda sta tutta dentro, fuori dalle barre', () => {
  const rotti = [];
  for (const [W, H] of MISURE) {
    const { A, su, giu } = areaDi(W, H);
    for (const [dove, x, y] of CORPI(W, H)) for (const [nome, w, h0] of SCHEDE) {
      const P = postoPassa(x, y, w, h0, W, H, A); const h = Math.min(h0, P.alta);
      const r = { l: P.left, t: P.top, r: P.left + w, b: P.top + h }; const tag = `${W}x${H} ${dove} ${nome}: ${JSON.stringify(r)}`;
      if (r.l < 0 || r.t < 0 || r.r > W || r.b > H) rotti.push(`fuori dal contenitore ${tag}`);
      if (r.l < A.x0 || r.r > A.x1 || r.t < A.y0 || r.b > A.y1) rotti.push(`fuori dall'area visibile ${tag}`);
      if (r.t < su || r.b > H - giu) rotti.push(`copre una barra dei comandi ${tag}`);
    }
  }
  assert.deepEqual(rotti, []);
});

test('GALAXY-SCHEDA-02 un contenuto lungo scorre dentro: la scheda è alta al massimo quanto l\'area, e il foglio di stile la fa scorrere', () => {
  for (const [W, H] of MISURE) {
    const { A } = areaDi(W, H); const P = postoPassa(W / 2, H / 2, 300, 2400, W, H, A);
    assert.ok(P.alta <= A.y1 - A.y0 && P.alta > 0, `${W}x${H} alta ${P.alta}`);
  }
  const css = readFileSync(new URL('../../src/styles/galaxy.css', import.meta.url), 'utf8');
  const regola = css.split('\n').find((l) => l.startsWith('.gx-passa{')) ?? '';
  assert.match(regola, /overflow(-y)?:auto/, 'la scheda scorre dentro');
  const vista = readFileSync(new URL('../../src/features/galaxy/vista.ts', import.meta.url), 'utf8');
  assert.match(vista, /p\.style\.maxHeight = a/, 'la vista dà alla scheda l\'altezza dell\'area');
  assert.match(vista, /postoPassa\(x, y, p\.offsetWidth, p\.offsetHeight, this\.W, this\.H, this\.area\(\)\)/, 'la scheda vera misurata, non una misura fissa');
  assert.equal((vista.match(/this\.mettiPassa\(/g) ?? []).length, 2, 'passaggio e Spazio usano lo stesso posto');
  assert.doesNotMatch(vista, /this\.W - 310, (f\.)?x \+ 16\)\)\}px/, 'nessun posto a misura fissa fuori da postoPassa');
});

test('GALAXY-SCHEDA-03 dove c\'è spazio il posto è quello del bozzetto, alla lettera', () => {
  for (const [W, H] of MISURE) {
    const { A } = areaDi(W, H);
    assert.deepEqual([postoPassa(W / 2, H / 2, 220, 62, W, H, A).left, postoPassa(W / 2, H / 2, 220, 62, W, H, A).top], [W / 2 + 16, H / 2 + 14], `${W}x${H} centro`);
    const destra = postoPassa(W - 60, H / 2, 220, 62, W, H, A); assert.equal(destra.left, W - 310, `${W}x${H} a destra si ferma a W-310`);
  }
  const P = postoPassa(1000, 960, 220, 62, 1920, 1080, areaDi(1920, 1080).A); assert.equal(P.top, 1080 - 52 - 6 - 62, 'in basso si ferma sopra la barra, non a H-90');
});

/* Prova dal vivo 18/12, difetto 3: a 900x600 la scheda (passaggio e Spazio) copriva la coda «Ti serve» e il suo bottone: il bordo destro era
   W-8 e W-310, non il bordo della coda o del pannello, che `area()` mette già in A.x1. Contratto: il bordo destro della scheda è A.x1. */
test('GALAXY-SCHEDA-04 con la coda o il pannello a destra la scheda non passa il loro bordo, anche a 900x600', () => {
  const rotti = [];
  for (const [W, H, coda] of [[624, 600, 291], [900, 600, 560], [1644, 1080, 1310]]) {
    const { A } = areaDi(W, H); const Ac = { ...A, x1: coda - 8 };
    for (const x of [20, Ac.x1 / 2, Ac.x1 - 10, Ac.x1 + 40]) for (const [nome, w, h] of SCHEDE) {
      if (w > Ac.x1 - Ac.x0) continue; /* una scheda più larga dell'area non ci sta comunque: la regola di prima la tiene dentro la finestra */
      const P = postoPassa(x, H / 2, w, h, W, H, Ac);
      if (P.left + w > Ac.x1) rotti.push(`${W}x${H} coda a ${coda}, corpo a ${x}, ${nome}: destra ${P.left + w} > ${Ac.x1}`);
      if (P.left < Ac.x0) rotti.push(`${W}x${H} ${nome}: sinistra ${P.left} < ${Ac.x0}`);
    }
  }
  assert.deepEqual(rotti, []);
});
