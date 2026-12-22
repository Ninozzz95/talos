/*
 * Galaxy V2, lotto 6 (forma FORMA-GALAXY-V2-CODICE-027-2026-12-06, L6; giudice v3280-v3281): la schermata senza pagina. L'interruttore spento
 * di serie, le impostazioni in una chiave sua, la pila di Esc (G1), il cancello di Avvia (G2, G4; mutanti m1-m4 del giudice), i testi nelle
 * due lingue, la scena dal modello e il contrasto dei colori della schermata (G5, ≥ 4,5:1 nei due temi, letto da galaxy.css).
 * Contratto: il bozzetto ufficiale (sha256 bb3decc3…) e lo strato Cielo8 (sha256 8e8d1231…).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CHIAVE_GALAXY_V2, galaxyV2Accesa } from '../../src/features/galaxy/interruttore.ts';
import { CHIAVE_IMPOSTAZIONI, disegnoDi, leggiImpostazioniGalaxy, salvaImpostazioniGalaxy } from '../../src/features/galaxy/impostazioni.ts';
import { PilaEsc } from '../../src/features/galaxy/pila.ts';
import { PIENO, avviaDallaGalaxy as avviaCancello, invioAvvia } from '../../src/features/galaxy/cancello.ts';
import { durata, fraseStato, riassunto, testoMotivo } from '../../src/features/galaxy/testi.ts';
import { Mappa, allInizio, cerca, esistevaAllora, statiAllora, GIORNO_MS } from '../../src/features/galaxy/scena.ts';
import { A_VISTA_STELLA } from '../../src/features/galaxy/pannello.ts';
import testi from '../../src/i18n/testi/galaxy.js';
import { statoBoard } from '../../src/components/board.js';
import { usageDellaSessione } from '../../src/components/consumo-sessione.js';

const memoria = (iniziale = {}) => { const m = new Map(Object.entries(iniziale)); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m }; };
const traduttore = (lingua) => (k, v) => { const chiave = k.replace(/^galaxy\./u, ''); let s = testi[lingua][chiave] ?? k; for (const [a, b] of Object.entries(v ?? {})) s = s.split(`{${a}}`).join(String(b)); return s; };
const en = traduttore('en'); const it = traduttore('it');

/* ---------- interruttore ---------- */
test('GALAXY-L6-01 spenta di serie: niente parametro e niente memoria = spenta', () => {
  assert.equal(galaxyV2Accesa({ storage: memoria(), search: '' }), false);
  assert.equal(galaxyV2Accesa({ storage: null, search: '' }), false);
});
test('GALAXY-L6-02 ?galaxy-v2=1 accende e si ricorda; ?galaxy-v2=0 spegne e si ricorda (owner 18/12: la persona la spegne)', () => {
  const s = memoria();
  assert.equal(galaxyV2Accesa({ storage: s, search: '?galaxy-v2=1' }), true);
  assert.equal(s.getItem(CHIAVE_GALAXY_V2), '1');
  assert.equal(galaxyV2Accesa({ storage: s, search: '' }), true);
  assert.equal(galaxyV2Accesa({ storage: s, search: '?galaxy-v2=0' }), false);
  assert.equal(s.getItem(CHIAVE_GALAXY_V2), '0', 'spenta dalla persona: si ricorda, accesa di serie non vale più per lei');
  assert.equal(galaxyV2Accesa({ storage: s, search: '' }), false);
});

test('GALAXY-L10A-TESTI le frasi nuove ci sono nelle due lingue coi segnaposto uguali', () => {
  const segni = (x) => [...String(x).matchAll(/\{(\w+)\}/gu)].map((m) => m[1]).sort().join(',');
  for (const k of ['historyEmpty', 'kSpace', 'clickSeeAll', 'starAnnounce', 'beltAnnounce']) {
    assert.equal(typeof testi.en[k], 'string', `en.${k}`); assert.equal(typeof testi.it[k], 'string', `it.${k}`);
    assert.equal(segni(testi.en[k]), segni(testi.it[k]), `segnaposto di ${k}`);
  }
  assert.equal(it('starAnnounce', { p: 'Talos', s: '2 sessioni' }), 'Talos, progetto, 2 sessioni');
  assert.equal(en('starAnnounce', { p: 'Talos', s: '2 sessions' }), 'Talos, project, 2 sessions');
  assert.match(it('beltAnnounce', { p: 'Talos', n: 3 }), /cintura/u); assert.match(it('beltAnnounce', { p: 'Talos', n: 3 }), /Talos/u);
  assert.match(en('beltAnnounce', { p: 'Talos', n: 3 }), /belt/u);
  assert.equal(it('kSpace'), 'Sbircia quello col fuoco'); assert.equal(en('kSpace'), 'Peek at the focused one');
  assert.equal(it('clickSeeAll'), 'Clic per vederle tutte'); assert.equal(en('clickSeeAll'), 'Click to see them all');
});

/* ---------- impostazioni ---------- */
test('GALAXY-L6-03 le impostazioni stanno in una chiave sua, si validano campo per campo e tornano di serie se rotte', () => {
  const s = memoria();
  const d = leggiImpostazioniGalaxy(s); assert.equal(d.aspetto, 'auto'); assert.deepEqual(Object.keys(d.opzioni).sort(), ['capitali', 'grana', 'ronda', 'tokmag']);
  salvaImpostazioniGalaxy(s, { ...d, aspetto: 'minimal', opzioni: { ...d.opzioni, grana: false } });
  assert.ok(s.getItem(CHIAVE_IMPOSTAZIONI)); assert.equal(CHIAVE_IMPOSTAZIONI, 'talos.galaxy.v1');
  const l = leggiImpostazioniGalaxy(s); assert.equal(l.aspetto, 'minimal'); assert.equal(l.opzioni.grana, false);
  s.setItem(CHIAVE_IMPOSTAZIONI, '{rotto'); assert.equal(leggiImpostazioniGalaxy(s).aspetto, 'auto');
  s.setItem(CHIAVE_IMPOSTAZIONI, JSON.stringify({ aspetto: 'x', opzioni: { grana: 'si' } })); const v = leggiImpostazioniGalaxy(s);
  assert.equal(v.aspetto, 'auto'); assert.equal(v.opzioni.grana, d.opzioni.grana);
  assert.equal(disegnoDi('auto'), 'rich'); assert.equal(disegnoDi('minimal'), 'minimal'); assert.equal(disegnoDi('rich'), 'rich');
});

/* ---------- G1: la pila di Esc ---------- */
test('GALAXY-L6-04 G1: Esc chiude solo il livello in cima, uno per volta, e niente quando una finestra dell app sta sopra', () => {
  let sopra = false; const chiusi = []; const p = new PilaEsc(() => sopra);
  for (const nome of ['pannello', 'fiducia', 'menu']) p.apri({ nome, chiudi: () => chiusi.push(nome) });
  sopra = true; assert.equal(p.esc(), false); assert.deepEqual(chiusi, []);
  sopra = false;
  assert.equal(p.esc(), true); assert.deepEqual(chiusi, ['menu']);
  assert.equal(p.esc(), true); assert.deepEqual(chiusi, ['menu', 'fiducia']);
  p.apri({ nome: 'otto', chiudi: () => chiusi.push('otto') }); p.apri({ nome: 'otto', chiudi: () => chiusi.push('otto2') });
  assert.equal(p.profondita, 2); assert.equal(p.cima, 'otto');
  p.togli('otto'); assert.equal(p.cima, 'pannello');
  assert.equal(p.esc(), true); assert.equal(p.esc(), false); assert.deepEqual(chiusi, ['menu', 'fiducia', 'pannello']);
});

/* ---------- G2 e G4: il cancello di Avvia ---------- */
/* R1-bis (giudice v3298): il cancello legge la scelta da `passi.scelta()` (la frase) e chiede `passi.cambiata()`; le prove di prima la danno ferma */
const avviaDallaGalaxy = (r, p) => avviaCancello(r, { scelta: () => ({ modello: r.modello, sforzo: r.sforzo, accesso: r.accesso }), cambiata: () => false, ...p });
const richiesta = (extra = {}) => ({ testo: 'Scrivi le prove', cartella: 'C:/progetti/atlante', nomeCartella: 'atlante', modello: 'm', sforzo: null, accesso: PIENO, accessoPrima: 'Workspace write', ...extra });
function passi({ fiducia = { fidata: null }, risposta = 'si', telefono = false } = {}) {
  const registro = [];
  const server = typeof fiducia === 'function' ? fiducia : () => fiducia;
  return {
    registro,
    passi: {
      leggiFiducia: async (c) => { registro.push(['leggi', c]); return server(c); },
      carta: async (o) => { registro.push(['carta', o.cartella, o.nome]); return typeof risposta === 'function' ? risposta(o) : risposta; },
      avvia: async (r) => { registro.push(['avvia', r.cartella, r.accesso, r.testo]); return { ok: true }; },
      telefono,
    },
  };
}
test('GALAXY-L6-05 G2-m1: Accesso pieno su una cartella mai chiesta mostra la carta PRIMA di avviare, e avvia solo dopo la risposta', async () => {
  const { registro, passi: p } = passi();
  const e = await avviaDallaGalaxy(richiesta(), p);
  assert.deepEqual(e, { stato: 'partita', fiducia: 'chiesta', accesso: PIENO });
  assert.deepEqual(registro.map((x) => x[0]), ['leggi', 'carta', 'avvia']);
  assert.equal(registro[1][2], 'atlante');
});
test('GALAXY-L6-06 G2-m2: la fiducia data a un progetto non passa a un altro: si legge ogni volta per QUELLA cartella', async () => {
  const fidate = new Set();
  const { registro, passi: p } = passi({ fiducia: (c) => ({ fidata: fidate.has(c) ? true : null }), risposta: (o) => { fidate.add(o.cartella); return 'si'; } });
  await avviaDallaGalaxy(richiesta(), p);
  await avviaDallaGalaxy(richiesta(), p);
  await avviaDallaGalaxy(richiesta({ cartella: 'C:/progetti/bottega', nomeCartella: 'bottega' }), p);
  const carte = registro.filter((x) => x[0] === 'carta').map((x) => x[1]);
  assert.deepEqual(carte, ['C:/progetti/atlante', 'C:/progetti/bottega']);
  assert.deepEqual(registro.filter((x) => x[0] === 'leggi').map((x) => x[1]), ['C:/progetti/atlante', 'C:/progetti/atlante', 'C:/progetti/bottega']);
});
test('GALAXY-L6-07 G2-m3: Esc sulla carta non avvia niente, non segna la cartella e riporta l accesso di prima', async () => {
  const { registro, passi: p } = passi({ risposta: 'annulla' });
  const e = await avviaDallaGalaxy(richiesta(), p);
  assert.deepEqual(e, { stato: 'annullato', accesso: 'Workspace write' });
  assert.equal(registro.some((x) => x[0] === 'avvia'), false);
  /* e la volta dopo la carta torna: niente si è ricordato */
  const secondo = passi({ risposta: 'si' }); await avviaDallaGalaxy(richiesta(), secondo.passi);
  assert.equal(secondo.registro.filter((x) => x[0] === 'carta').length, 1);
});
test('GALAXY-L6-08 G2-m4: l accesso di prima non cambia la domanda (anche da Sola lettura la carta arriva)', async () => {
  for (const prima of ['Read only', 'On request', 'Workspace write', null]) {
    const { registro, passi: p } = passi();
    await avviaDallaGalaxy(richiesta({ accessoPrima: prima }), p);
    assert.deepEqual(registro.map((x) => x[0]), ['leggi', 'carta', 'avvia'], String(prima));
  }
});
test('GALAXY-L6-09 G2: come la finestra, una cartella già decisa non si chiede due volte; senza Accesso pieno nessuna lettura; senza risposta del server si va avanti', async () => {
  for (const fidata of [true, false]) { const { registro, passi: p } = passi({ fiducia: { fidata } }); assert.deepEqual(await avviaDallaGalaxy(richiesta(), p), { stato: 'partita', fiducia: 'gia', accesso: PIENO, ...(fidata ? {} : { trattenuta: true }) }); assert.deepEqual(registro.map((x) => x[0]), ['leggi', 'avvia']); }
  { const { registro, passi: p } = passi({ fiducia: { fidata: null, soloPerLaConversazione: true } }); await avviaDallaGalaxy(richiesta(), p); assert.deepEqual(registro.map((x) => x[0]), ['leggi', 'avvia']); }
  { const { registro, passi: p } = passi(); await avviaDallaGalaxy(richiesta({ accesso: 'Workspace write' }), p); assert.deepEqual(registro.map((x) => x[0]), ['avvia']); }
  { const { registro, passi: p } = passi({ fiducia: () => { throw new Error('giù'); } }); await avviaDallaGalaxy(richiesta(), p); assert.deepEqual(registro.map((x) => x[0]), ['leggi', 'avvia']); }
  { const { registro, passi: p } = passi({ telefono: true }); await avviaDallaGalaxy(richiesta(), p); assert.deepEqual(registro.map((x) => x[0]), ['avvia']); }
  { const { registro, passi: p } = passi({ fiducia: { fidata: null, cartella: 'C:\\' } }); await avviaDallaGalaxy(richiesta({ cartella: 'C:\\' }), p); assert.equal(registro[1][2], 'C:\\'); }
});
test('GALAXY-L6-10 G2: testo vuoto o senza cartella non parte e non chiede niente', async () => {
  const { registro, passi: p } = passi();
  assert.deepEqual(await avviaDallaGalaxy(richiesta({ testo: '   ' }), p), { stato: 'vuoto' });
  assert.deepEqual(await avviaDallaGalaxy(richiesta({ cartella: null }), p), { stato: 'senzaCartella' });
  assert.equal(registro.length, 0);
});
test('GALAXY-L6-11 G4: Invio vale Avvia solo senza Maiusc, Alt, Ctrl, Meta e fuori da una composizione', () => {
  assert.equal(invioAvvia({ key: 'Enter' }), true);
  for (const e of [{ shiftKey: true }, { altKey: true }, { ctrlKey: true }, { metaKey: true }, { isComposing: true }]) assert.equal(invioAvvia({ key: 'Enter', ...e }), false, JSON.stringify(e));
  assert.equal(invioAvvia({ key: 'a' }), false);
});

/* ---------- testi ---------- */
test('GALAXY-L6-12 le frasi di stato nelle due lingue, senza numeri inventati', () => {
  const ora = Date.parse('2026-12-06T10:00:00Z');
  const c = { stato: 'serve', motivo: { tipo: 'permesso', attrezzo: 'Bash', cosa: 'npm test' }, da: ora - 3 * 60_000, figlie: [] };
  assert.equal(fraseStato(en, c, ora), 'Needs you: permission'); assert.equal(fraseStato(it, c, ora), 'Ti serve: permesso');
  assert.equal(testoMotivo(it, c.motivo), 'Bash su npm test');
  assert.equal(fraseStato(it, { ...c, stato: 'lavoro', motivo: null }, ora), 'Al lavoro da 3 min');
  assert.equal(fraseStato(en, { ...c, stato: 'lavoro', motivo: null, da: null }, ora), 'Working');
  assert.equal(fraseStato(it, { ...c, stato: 'agenti', figlie: [{ stato: 'lavoro' }, { stato: 'finita' }] }, ora), 'Al lavoro con 1 agente');
  assert.equal(durata(45_000), '45 s'); assert.equal(durata(2 * 3600_000), '2 h');
  assert.deepEqual(riassunto(it, {}, false), ['Niente ti aspetta']); assert.deepEqual(riassunto(it, {}, true), ['Non so chi ti aspetta']);
  assert.deepEqual(riassunto(en, { serve: 2, lavoro: 1, errore: 1 }, false), ['2 need you', '1 working', '1 error']);
});
test('GALAXY-L6-13 i testi della Galaxy: stesse chiavi e stessi segnaposto in inglese e italiano, chiavi senza trattino, nessun nome tecnico a schermo', () => {
  const ke = Object.keys(testi.en).sort(); const ki = Object.keys(testi.it).sort(); assert.deepEqual(ki, ke);
  for (const k of ke) {
    assert.doesNotMatch(k, /-/u, k);
    const seg = (s) => [...s.matchAll(/\{(\w+)\}/gu)].map((m) => m[1]).sort().join(',');
    assert.equal(seg(testi.it[k]), seg(testi.en[k]), k);
    for (const l of ['en', 'it']) assert.doesNotMatch(testi[l][k], /galaxyV2|talos\.labs|sessionId|undefined|null/u, `${l}.${k}`);
  }
  assert.deepEqual(A_VISTA_STELLA, ['apri-p', 'nuova']);
});

/* ---------- scena ---------- */
const ADESSO = Date.parse('2026-12-06T10:00:00Z');
const fa = (ms) => new Date(ADESSO - ms).toISOString();
const ingressi = {
  chiaveDi: (s) => statoBoard(s).chiave,
  tokenDi: (s) => { const u = usageDellaSessione(s); return Number.isFinite(u?.prompt_tokens) && Number.isFinite(u?.completion_tokens) ? u.prompt_tokens + u.completion_tokens : null; },
};
const ses = (id, extra = {}) => ({ sessionId: id, nome: id, conclusa: true, ultimoEsito: 'successo', avviataAlle: fa(60_000), progetto: 'Atlante', ...extra });
test('GALAXY-L6-14 la mappa: sistemi fermi fra due letture, ricerca all inizio delle parole, giorni e storia', () => {
  const m = new Mappa(); const area = { x0: 0, y0: 0, x1: 1000, y1: 700 };
  const sessioni = [ses('a', { nome: 'Migrate the DB' }), ses('b', { progetto: 'Bottega', nome: 'Rate limits', avviataAlle: fa(4 * GIORNO_MS) }), ses('c', { progetto: null, nome: 'Chat sciolta' })];
  m.leggi({ sessioni }, ingressi, ADESSO, area, 1000, 700);
  assert.equal(m.modello.sistemi.length, 3);
  const prima = new Map([...m.posti].map(([k, p]) => [k, `${p.x},${p.y}`]));
  m.leggi({ sessioni: [...sessioni, ses('d', { nome: 'Nuova' })] }, ingressi, ADESSO, area, 1000, 700);
  for (const [k, p] of prima) assert.equal(`${m.posti.get(k).x},${m.posti.get(k).y}`, p, k);
  assert.equal(allInizio('Migrate the DB', 'rate'), -1); assert.equal(allInizio('Rate limits', 'rate'), 0);
  assert.deepEqual(cerca(m.modello, 'rate', it).map((r) => r.nome), ['Rate limits']);
  const b = m.corpo('b'); const a = m.corpo('a');
  assert.equal(esistevaAllora(b, 3, ADESSO), true); assert.equal(esistevaAllora(a, 1, ADESSO), false); assert.equal(esistevaAllora(a, 0, ADESSO), true);
  const st = statiAllora({ sessioni: [{ sessionId: 'a', prima: 'lavoro', cambi: [{ alle: ADESSO - 10 * 60_000, stato: 'serve' }, { alle: ADESSO - 2 * 60_000, stato: 'finita' }] }] }, ADESSO - 5 * 60_000);
  assert.equal(st.get('a'), 'serve'); m.allora = st; assert.equal(m.statoDi(a), 'serve'); assert.equal(m.frase(it, 'a', ADESSO), 'Ti serve');
  m.allora = null; assert.equal(m.statoDi(a), a.stato);
  const r = m.scenaRich({ W: 1000, H: 700, dpr: 1, area }, 0, ADESSO, it, 'it', null);
  assert.equal(r.sistemi.length, 3); assert.ok(r.sistemi.every((s) => typeof s.riassunto === 'string' && s.riassunto.length));
  const giorni = m.scenaMinimal({ W: 1000, H: 700, dpr: 1, area }, 0, ADESSO, it, (c) => esistevaAllora(c, 3, ADESSO));
  assert.deepEqual(giorni.sistemi.map((s) => s.nome), ['Bottega']);
});

/* ---------- G5: il contrasto della schermata, dai colori di galaxy.css ---------- */
const CSS = readFileSync(fileURLToPath(new URL('../../src/styles/galaxy.css', import.meta.url)), 'utf8');
function variabili(selettore) {
  const i = CSS.indexOf(`${selettore}{`); assert.ok(i >= 0, selettore); const blocco = CSS.slice(i, CSS.indexOf('}', i));
  return Object.fromEntries([...blocco.matchAll(/--(gx-[\w-]+):([^;]+);/gu)].map((m) => [m[1], m[2].trim()]));
}
const rgb = (s) => { const h = /^#([0-9a-f]{6})$/iu.exec(s); if (h) return [0, 2, 4].map((i) => parseInt(h[1].slice(i, i + 2), 16)).concat(1); const m = /rgb\((\d+) (\d+) (\d+) \/ (\d+)%\)/u.exec(s); assert.ok(m, s); return [+m[1], +m[2], +m[3], +m[4] / 100]; };
const sopra = (f, b) => f.slice(0, 3).map((c, i) => c * f[3] + b[i] * (1 - f[3]));
const lum = (c) => { const [r, g, bl] = c.map((x) => { const v = x / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * bl; };
const contrasto = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
test('GALAXY-L6-15 G5: ogni testo della schermata ha contrasto ≥ 4,5:1 sul vetro e sul cielo, nel tema scuro e nel chiaro', () => {
  const scuro = variabili('.gx-vista'); const chiaro = { ...scuro, ...variabili(':root[data-theme="light"] .gx-vista') };
  for (const [tema, v] of [['scuro', scuro], ['chiaro', chiaro]]) {
    const cielo = rgb(v['gx-cielo']); const vetro = sopra(rgb(v['gx-vetro']), cielo);
    const testi = ['gx-testo', 'gx-tenue', ...Object.keys(v).filter((k) => k.startsWith('gx-p-'))];
    for (const k of testi) for (const [nome, fondo] of [['vetro', vetro], ['cielo', cielo]]) {
      const c = contrasto(rgb(v[k]).slice(0, 3), fondo); assert.ok(c >= 4.5, `${tema} ${k} su ${nome}: ${c.toFixed(2)}`);
    }
    for (const [su, fondo] of [['gx-su-oro', 'gx-oro'], ['gx-su-pr', 'gx-pr']]) { const c = contrasto(rgb(v[su]).slice(0, 3), rgb(v[fondo]).slice(0, 3)); assert.ok(c >= 4.5, `${tema} ${su} su ${fondo}: ${c.toFixed(2)}`); }
  }
});

/* R4 (giudice v3287): il contrasto si legge anche sui pulsanti condivisi. `.gx-vista button{color:inherit}` (0,1,1) batteva `.talos-button--primary`
   (0,1,0) e il Sì della carta di fiducia scendeva a 2,15-3,25:1. Nessuna regola della schermata che arriva alla carta (vista, pannello, carta) può
   dare colore, sfondo o bordo a un pulsante qualsiasi senza lasciare fuori i pulsanti condivisi `talos-*`. Le misure sui pixel: galaxy-fiducia.spec.mjs FID-06. */
test('GALAXY-L6-15b R4: nessuna regola di galaxy.css tinge i pulsanti condivisi dentro la schermata', () => {
  const css = readFileSync(fileURLToPath(new URL('../../src/styles/galaxy.css', import.meta.url)), 'utf8').replace(/\/\*[\s\S]*?\*\//gu, '');
  const regole = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/gu)].map((m) => ({ sel: m[1].trim(), corpo: m[2] }));
  const tinge = (corpo) => /(^|;)\s*(color|background(-color)?|border(-color)?)\s*:/u.test(corpo);
  const sopra = /(^|\s|>)\.gx-(vista|pan|fid)\b[^,]*\sbutton(?![-\w.[#])(?!:where\(:not\(\[class\*="talos-"\]\)\))/u;
  const colpevoli = regole.filter((r) => tinge(r.corpo) && r.sel.split(',').some((s) => sopra.test(s.trim())));
  assert.deepEqual(colpevoli.map((r) => r.sel), []);
  assert.ok(regole.some((r) => r.sel.includes('.gx-vista button:where(:not([class*="talos-"]))')), 'il carattere ereditato resta per i pulsanti della schermata');
});

/* G6 (mutante C11 del revisore): se la porta avvia dice che niente è partito, il cancello lo riferisce; mai «partita» */
test('GALAXY-L6-16 G6: un avvio che la porta dice fallito torna «fallita» col suo messaggio, con e senza carta', async () => {
  for (const [accesso, fiducia] of [['Workspace write', { fidata: null }], [PIENO, { fidata: true }], [PIENO, { fidata: null }]]) {
    const { passi: p } = passi({ fiducia });
    p.avvia = async () => ({ ok: false, messaggio: 'non è stato inviato niente' });
    assert.deepEqual(await avviaDallaGalaxy(richiesta({ accesso }), p), { stato: 'fallita', messaggio: 'non è stato inviato niente' }, accesso);
    p.avvia = async () => ({ ok: false });
    assert.deepEqual(await avviaDallaGalaxy(richiesta({ accesso }), p), { stato: 'fallita', messaggio: '' }, `${accesso} senza messaggio`);
  }
});
/* G7 (mutante P04): uscire dalla Galaxy svuota la pila CHIUDENDO ogni pezzo (la carta di fiducia risponde «annulla», il menu si toglie) */
test('GALAXY-L6-17 G7: svuota chiude davvero ogni livello, dall alto, e la pila resta vuota', () => {
  const chiusi = []; const p = new PilaEsc();
  for (const nome of ['pannello', 'fiducia', 'menu']) p.apri({ nome, chiudi: () => chiusi.push(nome) });
  p.svuota();
  assert.deepEqual(chiusi, ['menu', 'fiducia', 'pannello']);
  assert.equal(p.profondita, 0); assert.equal(p.esc(), false);
});
/* mutante C12 (vivo nel primo giro): il testo che parte è quello ripulito dagli spazi ai bordi, come la finestra */
test('GALAXY-L6-18 Avvia manda il testo senza spazi ai bordi, con e senza carta', async () => {
  for (const accesso of ['Workspace write', PIENO]) {
    const { registro, passi: p } = passi();
    await avviaDallaGalaxy(richiesta({ accesso, testo: '  Scrivi le prove \n' }), p);
    assert.deepEqual(registro.find((x) => x[0] === 'avvia'), ['avvia', 'C:/progetti/atlante', accesso, 'Scrivi le prove'], accesso);
  }
});

/* ---------- R1-bis (giudice v3298): l accesso di partenza si legge UNA volta, al momento di porte.avvia, dalla scelta che la frase mostra ---------- */
/* Un banco del cancello con la frase viva: `frase` è la scelta che la casella mostra adesso, `versione` cresce a ogni scelta d accesso fatta a mano. */
function banco({ fidata = null, frase = { modello: 'm1', sforzo: null, accesso: PIENO }, risposta = 'si' } = {}) {
  const b = { frase: { ...frase }, versione: 0, registro: [], lettura: null, cartaAperta: null };
  const inizio = b.versione;
  b.passi = {
    scelta: () => ({ ...b.frase }),
    cambiata: () => b.versione !== inizio,
    leggiFiducia: (c) => { b.registro.push(['leggi', c]); return new Promise((ok) => { b.lettura = () => ok({ fidata, cartella: c }); }); },
    carta: (o) => { b.registro.push(['carta', o.cartella, b.frase.accesso]); return new Promise((ok) => { b.cartaAperta = ok; if (typeof risposta === 'function') risposta(b, ok); else ok(risposta); }); },
    avvia: async (r) => { b.registro.push(['avvia', r.accesso, r.modello, r.sforzo, r.testo]); return { ok: true }; },
  };
  b.sceglie = (campi, aMano = true) => { b.frase = { ...b.frase, ...campi }; if (aMano && 'accesso' in campi) b.versione += 1; };
  return b;
}
/* la richiesta porta anche la scelta dell inizio (come prima della cura): il cancello curato non la usa, la rilegge dalla frase */
const avvio = (b, extra = {}) => ({ testo: 'Scrivi le prove', cartella: 'C:/progetti/atlante', nomeCartella: 'atlante', accessoPrima: 'Workspace write', ...b.frase, ...extra });
const unGiro = () => new Promise((ok) => { setTimeout(ok, 0); });

for (const daSerie of ['Read only', 'Workspace write', PIENO]) {
  test(`GALAXY-L6-19 R1-bis Q14 (di serie ${daSerie}): Solo lettura scelta MENTRE si legge la fiducia: niente carta, niente parte`, async () => {
    const b = banco(); const e = avviaCancello(avvio(b, { accessoPrima: daSerie === PIENO ? null : daSerie }), b.passi);
    await unGiro(); assert.deepEqual(b.registro.map((x) => x[0]), ['leggi']);
    b.sceglie({ accesso: 'Read only' }); b.lettura();
    assert.deepEqual(await e, { stato: 'sceltaCambiata' });
    assert.deepEqual(b.registro.map((x) => x[0]), ['leggi'], 'né carta né avvio');
    /* Q14b: Solo lettura e di nuovo Accesso pieno mentre si legge: è un cambio, la carta di QUESTO avvio non arriva */
    const b2 = banco(); const e2 = avviaCancello(avvio(b2), b2.passi);
    await unGiro(); b2.sceglie({ accesso: 'Read only' }); b2.sceglie({ accesso: PIENO }); b2.lettura();
    assert.deepEqual(await e2, { stato: 'sceltaCambiata' });
    assert.deepEqual(b2.registro.map((x) => x[0]), ['leggi'], 'Q14b: né carta né avvio');
  });
  test(`GALAXY-L6-20 R1-bis Q15 (di serie ${daSerie}): cartella già fidata, Solo lettura scelta mentre si legge: non parte niente (mai Accesso pieno senza carta)`, async () => {
    const b = banco({ fidata: true }); const e = avviaCancello(avvio(b), b.passi);
    await unGiro(); b.sceglie({ accesso: 'Read only' }); b.lettura();
    assert.deepEqual(await e, { stato: 'sceltaCambiata' });
    assert.equal(b.registro.some((x) => x[0] === 'avvia'), false);
  });
}
test('GALAXY-L6-21 R1-bis: la scelta cambiata mentre si salva il Sì ferma la partenza; tornare alla stessa scelta conta come cambio', async () => {
  for (const nuova of ['Read only', 'On request', PIENO]) {
    const b = banco({ risposta: (x, ok) => { x.sceglie({ accesso: nuova }); ok('si'); } }); const e = avviaCancello(avvio(b), b.passi);
    await unGiro(); b.lettura();
    assert.deepEqual(await e, { stato: 'sceltaCambiata' }, nuova);
    assert.deepEqual(b.registro.map((x) => x[0]), ['leggi', 'carta'], nuova);
  }
});
test('GALAXY-L6-22 R1-bis: la carta e la partenza vengono dallo STESSO valore, quello della frase al momento di porte.avvia', async () => {
  /* il predefinito cambia mentre si legge (nessuna scelta a mano): parte ciò che la frase mostra adesso, mai il valore dell inizio */
  { const b = banco({ fidata: true }); const e = avviaCancello(avvio(b), b.passi); await unGiro(); b.sceglie({ accesso: 'Read only' }, false); b.lettura();
    assert.deepEqual(await e, { stato: 'partita', fiducia: 'gia', accesso: 'Read only' }); assert.deepEqual(b.registro.at(-1).slice(0, 2), ['avvia', 'Read only']); }
  /* cartella mai chiesta: la carta dell Accesso pieno compare solo se la frase dice ancora Accesso pieno */
  { const b = banco(); const e = avviaCancello(avvio(b), b.passi); await unGiro(); b.sceglie({ accesso: 'Workspace write' }, false); b.lettura();
    assert.deepEqual(await e, { stato: 'partita', fiducia: 'nessuna', accesso: 'Workspace write' }); assert.deepEqual(b.registro.map((x) => x[0]), ['leggi', 'avvia']); }
  { const b = banco(); const e = avviaCancello(avvio(b), b.passi); await unGiro(); b.lettura();
    assert.deepEqual(await e, { stato: 'partita', fiducia: 'chiesta', accesso: PIENO }); assert.deepEqual(b.registro.map((x) => [x[0], x[0] === 'carta' ? x[2] : x[1]]), [['leggi', 'C:/progetti/atlante'], ['carta', PIENO], ['avvia', PIENO]]); }
});
test('GALAXY-L6-23 G-a: modello e sforzo scelti a carta aperta valgono per QUESTO avvio (la sessione parte con ciò che la frase mostra)', async () => {
  const b = banco({ risposta: (x, ok) => { x.sceglie({ modello: 'm2', sforzo: 'high' }); ok('si'); } }); const e = avviaCancello(avvio(b), b.passi);
  await unGiro(); b.lettura();
  assert.deepEqual(await e, { stato: 'partita', fiducia: 'chiesta', accesso: PIENO });
  assert.deepEqual(b.registro.at(-1), ['avvia', PIENO, 'm2', 'high', 'Scrivi le prove']);
});
test('GALAXY-L6-24 G-b: il No (o un No già dato) fa partire una sessione trattenuta; Esc dopo un Sì già salvato lo dice', async () => {
  { const b = banco({ risposta: 'no' }); const e = avviaCancello(avvio(b), b.passi); await unGiro(); b.lettura();
    assert.deepEqual(await e, { stato: 'partita', fiducia: 'chiesta', accesso: PIENO, trattenuta: true }); }
  { const b = banco({ risposta: 'annullaFidata' }); const e = avviaCancello(avvio(b), b.passi); await unGiro(); b.lettura();
    assert.deepEqual(await e, { stato: 'annullato', accesso: 'Workspace write', fidata: true }); assert.equal(b.registro.some((x) => x[0] === 'avvia'), false); }
  { const b = banco({ risposta: 'annulla' }); const e = avviaCancello(avvio(b), b.passi); await unGiro(); b.lettura();
    assert.deepEqual(await e, { stato: 'annullato', accesso: 'Workspace write' }); }
  /* una sessione che non parte in Accesso pieno non è mai «trattenuta» */
  { const b = banco({ fidata: false, frase: { modello: 'm1', sforzo: null, accesso: 'Workspace write' } }); assert.deepEqual(await avviaCancello(avvio(b), b.passi), { stato: 'partita', fiducia: 'nessuna', accesso: 'Workspace write' }); }
});

/* ---------- G-e (revisione interfaccia giro 3): il pianeta scelto va a vista, col suo posto calcolato allo zoom di arrivo ---------- */
test('GALAXY-L6-25 G-e: dalla vista d insieme, la camera sul pianeta scelto lo mette dentro l area libera (Rich e Minimal, tre finestre)', () => {
  const adesso = Date.now(); const fa = (ms) => new Date(adesso - ms).toISOString();
  const sessioni = [
    { sessionId: 's1', nome: 'Rifare il login', progetto: 'Atlante', conclusa: false, ultimoEsito: null, inAttesaApprovazione: true, inAttesaApprovazioneDalle: adesso - 120_000, avviataAlle: fa(3_600_000) },
    { sessionId: 's2', nome: 'Pagina dei prezzi', progetto: 'Atlante', conclusa: true, ultimoEsito: 'successo', avviataAlle: fa(2 * 86_400_000) },
    { sessionId: 's3', nome: 'Revisione del parser', progetto: 'Faro', conclusa: false, ultimoEsito: null, inizioGiroAlle: fa(30_000), avviataAlle: fa(600_000) },
    { sessionId: 's4', nome: 'Migrazione del database', progetto: 'Faro', conclusa: true, ultimoEsito: 'errore', avviataAlle: fa(5_000_000) },
    ...Array.from({ length: 8 }, (_, i) => ({ sessionId: `b${i}`, nome: `Lavoro ${i + 1}`, progetto: 'Bottega', conclusa: true, ultimoEsito: 'successo', avviataAlle: fa((i + 2) * 86_400_000) })),
  ];
  const ingressi = { chiaveDi: (s) => statoBoard(s).chiave, tokenDi: () => null };
  for (const [W, H] of [[1024, 640], [1280, 720], [1920, 1080]]) for (const rich of [true, false]) {
    const area = { x0: 8, y0: 64, x1: W - 380, y1: H - 58 }; /* il pannello a destra prende ~360 px */
    const m = new Mappa(); m.leggi({ sessioni }, ingressi, adesso, area, W, H); m.camera = m.tutto(area, W, H);
    for (const tMoto of [0, 7.5]) {
      const cam = m.suCorpo('s1', area, W, H, tMoto, rich, null); assert.ok(cam, `${W}x${H} ${rich}`);
      const prima = m.camera; m.camera = cam;
      const v = { W, H, dpr: 1, area };
      const sistemi = rich ? m.scenaRich(v, tMoto, adesso, it, 'it', null).sistemi : m.scenaMinimal(v, tMoto, adesso, it, null).sistemi;
      const sole = sistemi.find((s) => s.disposto.corpi.some((c) => c.corpo.id === 's1')); const k = sole?.disposto.corpi.find((c) => c.corpo.id === 's1');
      m.camera = prima;
      assert.ok(k, 's1 in orbita');
      const dove = `${W}x${H} ${rich ? 'rich' : 'minimal'} t=${tMoto}: (${Math.round(k.px)}, ${Math.round(k.py)}) area ${JSON.stringify(area)}`;
      assert.ok(k.px - k.r >= area.x0 && k.px + k.r <= area.x1 && k.py - k.r >= area.y0 && k.py + k.r <= area.y1, dove);
      /* la regola del bozzetto alla lettera: il punto al 60% fra il sole e il corpo, ALLO ZOOM DI ARRIVO, sta al centro dell area libera */
      const cx = (area.x0 + area.x1) / 2; const cy = (area.y0 + area.y1) / 2;
      assert.ok(Math.abs(sole.sx + (k.px - sole.sx) * 0.6 - cx) < 1.5 && Math.abs(sole.sy + (k.py - sole.sy) * 0.6 - cy) < 1.5, `${dove}: sole (${Math.round(sole.sx)}, ${Math.round(sole.sy)}), centro (${cx}, ${cy})`);
      assert.ok(cam.z >= 2.6 - 1e-9, 'almeno il livello di sessione');
    }
  }
});
