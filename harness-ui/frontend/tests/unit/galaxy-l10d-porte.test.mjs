/*
 * Galaxy V2, L10-D (13/12): mutanti vivi della revisione L10-C che nessuna prova guardava. Prove di COMPORTAMENTO, non di testo:
 * R03: il sole scelto ha l'anello d'oro pieno a rs+7 e il tratteggio a rs+12 (disegno-rich.ts `corpi`), sulla tela finta che registra.
 * PL5: gli anelli delle compattazioni hanno la tinta `mescola(tenue, colore, 0.3)`, ricalcolata qui a mano dai due esadecimali.
 * B4: «Torna ai tuoi predefiniti» a carta aperta fa crescere `versioneAccesso`: l'Avvia in attesa riceve «annullato» ma la scelta della persona
 *     vince (choiceKept) e l'accesso di prima NON torna. Il Pannello vero con una vista finta, senza browser (nel browser: GALAXY-CORSA-07).
 * B11: «Riprendi» dalla mappa riprende solo la sessione scelta (`portaRiprendi` e `riprendeLaScelta`, cancello.ts), provato con due sessioni;
 *     più una guardia sul cablaggio in app.js, che la porta della finestra passi proprio da lì con la sessione aperta vera.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { DisegnoRich, QUATTRO } from '../../src/features/galaxy/disegno-rich.ts';
import { TAVOLOZZE } from '../../src/features/galaxy/disegno-minimal.ts';
import { disponiSistema, TONDO } from '../../src/features/galaxy/disposizione.ts';
import { anelliDett, geoAnelli } from '../../src/features/galaxy/disegno-rich-pianeti.ts';
import { Pannello } from '../../src/features/galaxy/pannello.ts';
import { PIENO, portaRiprendi, riprendeLaScelta } from '../../src/features/galaxy/cancello.ts';

/** Una tela finta che registra ogni chiamata col tratto, la trasparenza, lo spessore e il tratteggio del momento. */
function telaFinta() {
  const ev = []; const st = { fillStyle: '', strokeStyle: '', globalAlpha: 1, lineWidth: 1, font: '', letterSpacing: '0px', dash: [] }; const pila = [];
  return new Proxy(st, {
    get(o, k) {
      if (k in o) return o[k];
      if (k === 'eventi') return ev;
      if (k === 'save') return () => pila.push({ ...o, dash: [...o.dash] });
      if (k === 'restore') return () => Object.assign(o, pila.pop());
      if (k === 'setLineDash') return (d) => { o.dash = [...d]; };
      if (k === 'measureText') return (t) => ({ width: String(t).length * 7 });
      if (k === 'createImageData') return (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) });
      if (typeof k === 'string' && k.startsWith('create')) return () => ({ addColorStop() {} });
      return (...a) => { ev.push({ f: k, a, stroke: o.strokeStyle, alfa: o.globalAlpha, lw: o.lineWidth, dash: o.dash.length }); };
    },
    set(o, k, v) { o[k] = v; return true; },
  });
}

/* ---------- R03: l'anello del sole scelto ---------- */
const corpi = [
  { id: 'chiede', stato: 'serve', token: 40_000, da: 9, contesto: null },
  { id: 'lavora', stato: 'lavoro', token: 250_000, da: 8, contesto: 60 },
  ...Array.from({ length: 4 }, (_, i) => ({ id: `fine${i}`, stato: 'finita', token: 1000, da: 1 - i, contesto: null })),
];
const SX = 700, SY = 450;
function scena() {
  const disposto = disponiSistema({ chiave: '3', ordine: 3, corpi }, { sx: SX, sy: SY, z: 1.4, tMoto: 0, origine: 3, dVicino: Infinity, rich: true });
  return {
    W: 1400, H: 900, dpr: 1, camera: { x: 0, y: 0, z: 1.4 }, enorme: false, locale: 'it-IT', comete: [],
    sistemi: [{ chiave: '3', ordine: 3, sx: SX, sy: SY, disposto, raggioMondo: 120, ingombroMondo: disposto.ext / 1.4, visti: corpi.map((c) => c.stato), nome: 'Alfa', riassunto: '1 ti serve',
      tok: 291_000, rigaToken: '291 k token' }],
    testi: { nome: (c) => c.id, frase: (c) => c.stato, finite: (n) => `${n}`, token: () => 't', motivoIntero: () => '', fuoriVista: (n) => `${n}`, altriAgenti: (n) => `+${n}`,
      dati: (c) => ({ id: c.id, contesto: null, superficie: 'roccia', compattazioni: 0, cicatrici: 0, attrezzi: [], agenti: [], motivo: null }) },
  };
}
const momento = { ora: 1_000_000, tMoto: 0, tDissolvenze: 0, calma: false, fermo: true, faro: 'minimal' };
/** Gli archi tracciati col colore dell'anello attorno al centro del sole, col loro tratto: [raggio, spessore, alfa, tratteggiato, da, a]. */
function anelliDelSole(pal, sc) {
  const creaTela = () => { const c = { width: 0, height: 0, ctx: telaFinta() }; c.getContext = () => c.ctx; return c; };
  const d = new DisegnoRich(creaTela); d.usaOpzioni(QUATTRO); const s = scena();
  const t = { fondo: telaFinta(), brilli: [telaFinta(), telaFinta()], vivo: telaFinta(), opz: telaFinta() };
  d.disegna(t, s, pal, momento, { area: { x0: 8, y0: 64, x1: 1392, y1: 842 }, ...sc }, QUATTRO, true);
  const out = [];
  for (const g of [t.fondo, ...t.brilli, t.vivo, t.opz]) {
    const ev = g.eventi;
    ev.forEach((e, i) => {
      if (e.f !== 'arc' || e.a[0] !== SX || e.a[1] !== SY || e.stroke !== pal.anello) return;
      const tratto = ev.slice(i + 1).find((x) => x.f === 'stroke' || x.f === 'fill' || x.f === 'beginPath');
      if (tratto?.f === 'stroke' && tratto.stroke === pal.anello) out.push([e.a[2], tratto.lw, tratto.alfa, tratto.dash > 0, e.a[3], e.a[4]]);
    });
  }
  return { out, rs: s.sistemi[0].disposto.rs };
}
for (const [tema, pal] of Object.entries(TAVOLOZZE)) {
  test(`GALAXY-L10D-R03 (${tema}) il sole scelto ha l anello d oro pieno a rs+7 e il tratteggio a rs+12; senza scelta nessun anello`, () => {
    const { out, rs } = anelliDelSole(pal, { stella: '3' });
    assert.ok(rs > 0, 'il sole ha un raggio');
    assert.deepEqual(out, [[rs + 7, 2, 1, false, 0, TONDO], [rs + 12, 2, 0.6, true, 0, TONDO]]);
    assert.deepEqual(anelliDelSole(pal, { stella: null }).out, [], 'senza sole scelto niente anello d oro');
    assert.deepEqual(anelliDelSole(pal, { stella: 'altro' }).out, [], 'un altro sole scelto: non questo');
  });
}

/* ---------- PL5: la tinta degli anelli delle compattazioni ---------- */
const esa = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
/** Il 30% del colore della famiglia sopra il grigio tenue, a mano: tenue + (colore - tenue) * 0,3, arrotondato. */
const trentaPerCento = (tenue, col) => { const a = esa(tenue), b = esa(col); return `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * 0.3)).join(',')})`; };
for (const [tema, pal] of Object.entries(TAVOLOZZE)) {
  test(`GALAXY-L10D-PL5 (${tema}) gli anelli delle compattazioni hanno la tinta al 30% del colore sul tenue, dietro e davanti`, () => {
    for (const col of ['#3fb950', '#e5534b', '#d4a72c']) {
      const atteso = trentaPerCento(pal.tenue, col);
      for (const meta of ['dietro', 'davanti']) {
        const g = telaFinta(); anelliDett(g, pal, 100, 100, geoAnelli(10, 12, 3), col, meta);
        const anelli = g.eventi.filter((e) => e.f === 'stroke' && e.stroke !== pal.cielo);
        assert.deepEqual(anelli.map((e) => e.stroke), [atteso, atteso, atteso], `${meta} ${col}: tre anelli tinti al 30%`);
        assert.deepEqual(anelli.map((e) => e.alfa), [0.95, 0.78, 0.62]);
      }
    }
  });
}

/* ---------- B4: «Torna ai tuoi predefiniti» a carta aperta ---------- */
function elFinto(tag = 'div') {
  return { tag, figli: [], dataset: {}, attr: {}, value: '', placeholder: '', style: {}, textContent: '', classList: { add() {}, remove() {} },
    append(...f) { this.figli.push(...f); }, setAttribute(k, v) { this.attr[k] = v; }, removeAttribute(k) { delete this.attr[k]; }, addEventListener() {},
    querySelector: () => null, remove() { this.tolto = true; }, focus() {}, getBoundingClientRect: () => ({ left: 0, top: 0, right: 0, bottom: 0 }) };
}
function vistaFinta() {
  const fatti = { annunci: [], menu: null, avvii: 0, pila: [] };
  const h = (tag, props, ...figli) => { const e = elFinto(tag); for (const [k, v] of Object.entries(props ?? {})) if (k === 'text') e.textContent = v; else e.attr[k] = v; e.figli.push(...figli.flat()); return e; };
  const sistema = { chiave: 'p1', nome: 'Alfa', libere: false, corpi: [] };
  const v = {
    S: { sel: { k: 'stella', id: 'p1' } }, pan: elFinto('section'), radice: elFinto('div'), doc: { defaultView: null }, h, ico: () => elFinto('svg'), segno: () => elFinto('svg'),
    T: (k, o) => (o ? `${k}:${JSON.stringify(o)}` : k), t: (k) => k, rifai: (box, figli) => { box.figli = figli; },
    mappa: { sistema: (id) => (id === 'p1' ? sistema : null), statoDi: () => 'finita', frase: () => '' },
    pila: { apri: (x) => fatti.pila.push(`apri:${x.nome}`), togli: (n) => fatti.pila.push(`togli:${n}`) },
    menuSopra: (voci) => { fatti.menu = voci; }, annunciaPartenza: (t) => fatti.annunci.push(t),
    chiudiPannello() {}, tuttaLaGalassia() {}, scegli() {}, apriMenu() {},
    porte: {
      scelte: () => ({ iniziale: { modello: null, sforzo: null, accesso: 'Auto' }, modelli: [{ valore: null, nome: 'Modello' }], sforzi: [{ valore: null, nome: 'Auto' }],
        accessi: [{ valore: 'Auto', nome: 'Automatico' }, { valore: 'Ask', nome: 'Chiedi' }, { valore: PIENO, nome: 'Pieno' }] }),
      telefono: () => false, cartellaDi: async () => 'C:/progetti/alfa', leggiFiducia: async () => ({ fidata: null }),
      cartaFiducia: () => ({ scheda: elFinto('div'), risposta: new Promise(() => {}) }), /* la persona non risponde: la carta resta aperta */
      avvia: async () => { fatti.avvii += 1; return { ok: true }; }, avvisoPieno: () => 'avviso', senzaCartella: () => 'senza cartella',
    },
  };
  return { v, fatti, sistema };
}
test('GALAXY-L10D-B4 «Torna ai tuoi predefiniti» a carta aperta: versioneAccesso +1, niente parte e l accesso di prima NON torna', async () => {
  const { v, fatti, sistema } = vistaFinta(); const p = new Pannello(v);
  p.scegliUna('accesso', 'Ask', sistema); p.scegliUna('accesso', PIENO, sistema);
  assert.equal(p.accessoOra(), PIENO);
  const ta = elFinto('textarea'); ta.value = 'prepara il rilascio';
  const inCorso = p.avvia(sistema, ta);
  for (let i = 0; i < 100 && !p.cartaAperta; i += 1) await new Promise((r) => setImmediate(r));
  assert.equal(p.cartaAperta, true, 'la carta «Ti fidi di questa cartella?» è aperta e l Avvia aspetta');
  p.menuScelte(elFinto('button'), sistema);
  const predef = fatti.menu?.find((x) => x.k === 's-predef'); assert.ok(predef, 'la voce «Torna ai tuoi predefiniti» c è');
  const prima = p.versioneAccesso;
  predef.f();
  assert.equal(p.versioneAccesso, prima + 1, 'conta come una scelta fatta a mano');
  assert.equal(p.cartaAperta, false, 'la carta si chiude');
  const esito = await inCorso;
  assert.equal(esito.stato, 'annullato');
  assert.equal(fatti.avvii, 0, 'non parte niente');
  assert.deepEqual(p.scelta, { modello: null, sforzo: null, accesso: null }, 'restano i predefiniti: l accesso di prima («Chiedi») non torna');
  assert.equal(p.accessoOra(), 'Auto');
  assert.deepEqual(fatti.annunci, [`choiceKept:${JSON.stringify({ a: 'Automatico' })}`]);
});

/* ---------- B11: «Riprendi» dalla mappa, due sessioni ---------- */
function portaFinta({ apre, acceso = true }) {
  const log = []; let aperta = 'A';
  const porta = portaRiprendi({ passa: (s) => { log.push(`passa:${s.sessionId}`); if (apre) aperta = s.sessionId; }, aperta: () => aperta, acceso: () => acceso,
    nienteDaRiprendere: () => log.push('niente'), riprendi: () => log.push(`riprendi:${aperta}`) });
  return { porta, log };
}
test('GALAXY-L10D-B11 «Riprendi» riprende solo la sessione scelta: con A aperta e B scelta che non si apre, niente riprende', () => {
  assert.equal(riprendeLaScelta('A', 'B'), false); assert.equal(riprendeLaScelta('B', 'B'), true); assert.equal(riprendeLaScelta(null, 'B'), false);
  const resta = portaFinta({ apre: false }); resta.porta({ sessionId: 'B' });
  assert.deepEqual(resta.log, ['passa:B'], 'la selezione multipla tiene aperta A: B non si riprende e A nemmeno');
  const apre = portaFinta({ apre: true }); apre.porta({ sessionId: 'B' });
  assert.deepEqual(apre.log, ['passa:B', 'riprendi:B'], 'B si apre: si riprende B');
  const spento = portaFinta({ apre: true, acceso: false }); spento.porta({ sessionId: 'B' });
  assert.deepEqual(spento.log, ['passa:B', 'niente'], 'tasto spento: «Niente da riprendere», nessuna ripresa');
});
test('GALAXY-L10D-B11-filo la porta riprendi della finestra passa da portaRiprendi con la sessione aperta vera', () => {
  const app = readFileSync(fileURLToPath(new URL('../../src/legacy/app.js', import.meta.url)), 'utf8');
  const da = app.indexOf('riprendi: portaRiprendi({'); assert.ok(da > 0, 'la porta riprendi della Galaxy passa da portaRiprendi');
  const corpo = app.slice(da, app.indexOf('}),', da));
  assert.match(corpo, /passa: \(s\) => passaASessione\(s\.sessionId, s\.taskId, s\.nome, s\.modello, s\)/u);
  assert.match(corpo, /aperta: \(\) => state\.realSession\.id,/u);
  assert.match(corpo, /acceso: \(\) => tastoRiprendiAcceso\(\)/u);
  assert.match(corpo, /riprendi: \(\) => \{ void resumeSession\(\); \}/u);
});
