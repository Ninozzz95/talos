/*
 * Galaxy V2, giro 4 (giudice v3256; revisione del giro 3 in `rev3-galaxy-v2/REVISIONE.md`): la rotta della storia non esiste a nessun
 * metodo con l'interruttore spento (prima POST e DELETE davano 405 con Allow: GET, una rotta inventata dà 404); `corto()` stringe anche i
 * caratteri di controllo e di formato prima di oscurare; un interruttore non funzione resta spento (M12); il bordo della storia.
 * Nessun server su porta: chiamata interna. Portachiavi in memoria, niente chiavi nell'ambiente.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHttpApp } from '../src/http-app.mjs';
import { creaChiamataInterna } from '../src/remoto/chiamata-interna.mjs';
import { aggiornaCampiGalaxy, campiGalaxyDellaRiga, motivoAttesaDellaVoce, storiaGalaxy } from '../src/galaxy-campi-elenco.mjs';

const chiamaCon = (opzioni) => creaChiamataInterna({
  httpApp: createHttpApp({ senzaGettone: 'prove', staticHandler: async () => null, ...opzioni }), porta: 4983,
});
const risposta = (p) => p.then((r) => r, (e) => e);

test('GALAXY-G4-01 rossa: a interruttore spento la storia risponde 404 a OGNI metodo, come una rotta inventata; acceso, POST è 405', async () => {
  for (const [nome, opzioni] of [['spento', { galaxyV2AccesoFn: () => false }], ['non il vero true', { galaxyV2AccesoFn: () => 'true' }], ['null (M12)', { galaxyV2AccesoFn: null }]]) {
    for (const metodo of ['GET', 'POST', 'DELETE', 'PUT', 'PATCH']) {
      const r = await risposta(chiamaCon(opzioni)({ metodo, percorso: '/api/v1/galaxy/storia', corpo: metodo === 'GET' ? undefined : {} }));
      assert.equal(r?.stato, 404, `${nome} ${metodo}: ${r?.stato} ${r?.code}`);
      assert.equal(r?.code, 'NOT_FOUND', `${nome} ${metodo}`);
    }
  }
  const inventata = await risposta(chiamaCon({})({ metodo: 'POST', percorso: '/api/v1/galaxy/inventata', corpo: {} }));
  assert.equal(inventata?.stato, 404, 'la controprova: una rotta inventata');
  for (const [nome, opzioni] of [['di serie (0.2.9 accesa)', {}], ['acceso', { galaxyV2AccesoFn: () => true }]]) {
    const acceso = await risposta(chiamaCon(opzioni)({ metodo: 'POST', percorso: '/api/v1/galaxy/storia', corpo: {} }));
    assert.equal(acceso?.stato, 405, `${nome}: la rotta c'è e vuole GET: ${acceso?.stato}`);
  }
});

test('GALAXY-G4-02 rossa: «Bearer» e il token separati da controllo o formato (NEL, ZWSP, WJ, NUL, ESC, «\\n» scritto) escono oscurati', () => {
  const tok = 'eyJhbGciOiJIUzI1NiJ9abc1234567890defXYZ'; // forma finta
  const separatori = [['NEL', '\u0085'], ['ZWSP', '\u200B'], ['WJ', '\u2060'], ['NUL', '\u0000'], ['ESC', '\u001B'], ['«\\n» scritto', '\\n'], ['«\\r\\n» scritto', '\\r\\n'], ['MVS', '\u180E']];
  for (const [nome, sep] of separatori) {
    const cmd = `curl -H "Authorization: Bearer${sep}${tok}" https://h.example/v1`;
    const cosa = motivoAttesaDellaVoce({ approvazionePendente: { azione: { tipo: 'shell', comando: cmd } } }).cosa;
    assert.ok(!cosa.includes(tok.slice(0, 12)), `${nome}: il token in motivoAttesa.cosa: ${JSON.stringify(cosa)}`);
    const testo = motivoAttesaDellaVoce({ domandaPendente: { questions: [{ question: `Run ${cmd}?` }] } }).testo;
    assert.ok(!testo.includes(tok.slice(0, 12)), `${nome}: il token in motivoAttesa.testo: ${JSON.stringify(testo)}`);
    const voce = { eventi: [] };
    aggiornaCampiGalaxy(voce, { type: 'RunError', message: `Request failed: ${cmd}` }, { effimero: false, adessoMs: () => 1 });
    const errore = campiGalaxyDellaRiga(voce).ultimoErrore;
    assert.ok(!errore.includes(tok.slice(0, 12)), `${nome}: il token in ultimoErrore: ${JSON.stringify(errore)}`);
    assert.ok(!/[\p{Cc}\p{Cf}]/u.test(cosa + testo + errore), `${nome}: un carattere di controllo o di formato passa crudo`);
  }
  // controprova: un percorso di Windows con «\n» dentro resta com'è, la piega vale solo dopo lo schema
  const percorso = motivoAttesaDellaVoce({ approvazionePendente: { azione: { tipo: 'shell', comando: 'type C:\\new\\notes.txt' } } }).cosa;
  assert.ok(percorso.includes('C:\\new\\notes.txt'), JSON.stringify(percorso));
});

test('GALAXY-G4-03: un cambio di stato proprio sul bordo della finestra è un cambio della storia, non lo stato di prima', () => {
  const adesso = Date.parse('2026-12-06T10:00:00.000Z');
  const da = adesso - 60 * 60_000;
  const voce = { galaxyUltimoEventoMs: adesso - 1000, eventi: [
    { type: 'RunStarted', timestamp: da - 1 },
    { type: 'RunError', code: 'in-pausa', timestamp: da },
    { type: 'RunStarted', timestamp: adesso - 1000 },
  ] };
  const [s] = storiaGalaxy([['b', voce]], { adesso, minuti: 60 }).sessioni;
  assert.equal(s.prima, 'lavoro', 'prima della finestra: al lavoro');
  assert.deepEqual(s.cambi, [{ alle: da, stato: 'pausa' }, { alle: adesso - 1000, stato: 'lavoro' }]);
});
