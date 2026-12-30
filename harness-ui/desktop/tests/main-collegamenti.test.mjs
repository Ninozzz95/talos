/*
 * Giro di sicurezza 4 (11/11/2026; controllore del giro 3, reperto C2) — I FILI DI `main.mjs`, provati facendolo GIRARE.
 *   Il controllore ha messo un `if` davanti a `isolaPagineRese(app.commandLine)` (C01) e davanti a `sorvegliaAnteprime(...)` (C02): nessuna
 *   prova diventava rossa, perché ART-GUSCIO-08 legge il testo di `main.mjs` e nessuna prova lo esegue. Il ritorno di N1 (una pagina che
 *   cade porta via le sorelle, e l'app non lo sa) sarebbe passato in silenzio.
 * ⇒ Qui `main.mjs` VERO gira sotto Node con un `electron` finto (`fixtures/electron-finto/`, agganciato con `module.register`) e un servizio
 *   locale finto su 127.0.0.1. Si guarda che cosa FA: chiede a Chromium un processo per pagina resa PRIMA di «ready», e quando il processo
 *   di un'anteprima cade avvisa il documento dell'app, una volta, col suo percorso. Niente Electron, niente finestre, profilo finto.
 * Concorrenti: Hermes prova la politica del guscio senza Electron, iniettando i pezzi (`apps/desktop/electron/window-renderer-lifecycle.ts:7-10`).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { root } from './support.mjs';
import { ISOLAMENTO_PAGINE_RESE } from '../finestra-artefatto.mjs';
import { giraMain as giraMainIn, portaLibera } from './fixtures/electron-finto/gira-main.mjs';

const desktop = fileURLToPath(new URL('..', import.meta.url));
/* il giro di `main.mjs` sta in `fixtures/electron-finto/gira-main.mjs`: lo usa anche `tests/evoluzione-spenta-byte-dal-vivo.test.mjs`;
   MAIN-029 (porta riservata) gli passa la porta salvata e quella chiesta a mano */
const giraMain = (opzioni) => giraMainIn(process.env.TALOS_PROVE_DIR || join(root, '.prove'), opzioni);

test('MAIN-029 un socket già in ascolto non riceve richieste, il figlio parte sulla nuova origine e il registro lo dice', async t => {
  let contatti = 0;
  const occupata = createServer(socket => { contatti++; socket.destroy(); });
  occupata.listen(0, '127.0.0.1');
  await once(occupata, 'listening');
  t.after(() => occupata.close());
  const salvata = occupata.address().port;
  const { rapporto, registro, porta } = await giraMain({ salvata });
  assert.equal(rapporto?.fine, 'copione');
  assert.ok(porta !== salvata && porta < 49152 && porta !== 4174);
  assert.equal(new URL(rapporto.indirizzi[0]).port, String(porta));
  assert.equal(rapporto.copiaVerificata, true);
  assert.equal(registro.split('porta ' + salvata + ' non disponibile (già in uso): uso ' + porta).length, 2);
  assert.doesNotMatch(registro, /Stato: (crash|arreso)/u);
  assert.equal(contatti, 0);
});

test('MAIN-029-MANUALE un errore chiaro senza cinque riavvii né cambio del profilo', async t => {
  const occupata = createServer();
  occupata.listen(0, '127.0.0.1');
  await once(occupata, 'listening');
  t.after(() => occupata.close());
  const salvata = await portaLibera();
  const { rapporto, registro, porta } = await giraMain({ salvata, manuale: occupata.address().port });
  assert.equal(rapporto?.fine, 'dialogo');
  assert.match(rapporto.dettaglio, /TALOS_HARNESS_UI_PORT/u);
  assert.equal(registro.match(/Stato: avvio /gu)?.length, 1);
  assert.doesNotMatch(registro, /Servizio locale avviato/u);
  assert.equal(porta, salvata);
});

test('ART-GUSCIO-30 (giro 4, C2) main.mjs VERO, fatto girare: un processo per pagina resa chiesto prima di «ready», e l anteprima caduta detta al documento dell app', { timeout: 60000 }, async () => {
  const { rapporto: r, errori } = await giraMain();
  assert.ok(r, `main.mjs non ha scritto il rapporto: ${errori}`);
  assert.deepEqual(r.errori, [], 'main.mjs gira senza eccezioni');
  assert.deepEqual(r.dialoghi, [], 'il servizio finto è partito: nessun messaggio d errore');
  assert.equal(r.fine, 'copione', `il copione è arrivato in fondo (${r.fine})`);
  /* C01: l isolamento, chiesto UNA volta, prima di «ready» (dopo non varrebbe), col valore esatto */
  const isolamento = r.switch.filter((s) => s.nome === 'enable-features' && String(s.valore).split(',').includes(ISOLAMENTO_PAGINE_RESE));
  assert.equal(isolamento.length, 1, `oggi: ${JSON.stringify(r.switch)}`);
  assert.equal(isolamento[0].primaDiReady, true, 'Chromium legge le funzioni solo prima di «ready»');
  /* C02: la sorveglianza c è sulla principale, e funziona: il processo dell anteprima cade ⇒ UN avviso, alla cornice principale, col percorso */
  assert.equal(r.finestre, 1, 'una finestra: la principale');
  /* cura 029 privacy (b), 17/12/2026: il correttore di Chromium spento nella principale (scarica dizionari dalla rete di Google) */
  assert.equal(r.preferenze[0]?.spellcheck, false, `correttore acceso nella principale: ${JSON.stringify(r.preferenze[0])}`);
  assert.ok(r.ascoltiCornici >= 1, 'qualcuno ascolta le cornici della principale');
  assert.deepEqual(r.avvisi, [{ dove: 'cornice-principale', percorso: true }], `oggi l anteprima caduta non si dice: ${JSON.stringify(r.copioni.map((c) => c.copione.slice(0, 60)))}`);
});

test('ART-GUSCIO-31 (giro 4, C2) l elettrone finto è davvero quello che main.mjs trova: l aggancio riguarda solo «electron»', async () => {
  const { resolve } = await import(new URL('./fixtures/electron-finto/aggancio.mjs', import.meta.url));
  const avanti = (s) => ({ url: `avanti:${s}` });
  assert.match((await resolve('electron', {}, avanti)).url, /electron-finto\/electron\.mjs$/u);
  assert.equal((await resolve('node:fs', {}, avanti)).url, 'avanti:node:fs');
  assert.equal((await resolve('electron-updater', {}, avanti)).url, 'avanti:electron-updater');
  assert.ok(pathToFileURL(join(desktop, 'main.mjs')).href.endsWith('/desktop/main.mjs'));
});
