import assert from 'node:assert/strict';
import test from 'node:test';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

/*
 * BC-09 — LA CLASSIFICAZIONE DELLE RIMOZIONI, e il cancello che la fa rispettare.
 *
 * La cura di BC-09 non e' «mettere i ritentativi ovunque». La coda lo dice: «prima di adottarlo,
 * chiedersi caso per caso se quella cartella dovrebbe gia' essere vuota — un ritentativo
 * generalizzato nasconderebbe un file che nessuno ha chiuso, che invece e' una cosa da sapere».
 *
 * ⇒ Due classi, e il criterio e' UNO SOLO, verificabile leggendo la prova:
 *
 *   CLASSE A — teardown innocuo. Nella cartella temporanea ci sono solo file che gli store
 *     scrivono e chiudono dentro la chiamata (writeFileSync/appendFile). Nessuno tiene niente
 *     aperto a fine prova: se la cancellazione fallisce, e' la corsa del filesystem di Windows.
 *     ⇒ adotta `rimuoviCartellaDiProva`, che ritenta E AVVISA.
 *
 *   CLASSE B — la cancellazione fallita e' un SINTOMO. Nella stessa prova vive una risorsa che il
 *     prodotto (o la prova) deve chiudere: un server HTTP in ascolto, un watcher, un runtime, un
 *     agente esterno, un processo figlio col cwd dentro la cartella, un browser. Se la cartella
 *     non si cancella, la notizia e' «qualcuno non ha chiuso», e deve arrivare ROSSA e SUBITO.
 *     ⇒ resta la rimozione nuda, e il file e' elencato qui sotto col suo motivo.
 *
 * ⛔ Questo cancello e' nei DUE VERSI: protesta se un file di CLASSE A torna alla rimozione nuda
 * (cura persa in silenzio) e protesta se un file elencato qui non ha piu' rimozioni nude (elenco
 * stantio, cioe' una riga che descrive un mondo che non esiste piu').
 */

const RADICE_TEST = fileURLToPath(new URL('./', import.meta.url));
const RADICE_FRONTEND = fileURLToPath(new URL('../frontend/tests/', import.meta.url));

/** I file che NON adottano l'aiuto, e il perche'. Il valore e' il motivo, e viene letto. */
const CLASSE_B = new Map([
  ['tests/agent-timeline.test.mjs', 'registro con writer asincroni e server HTTP: attendere le scritture prima della rimozione, senza retry che nascondano handle aperti'],
  ['frontend/tests/browser/deleghe-diagramma-registro-vero.spec.mjs', 'browser e server HTTP reali con registro persistente (erede di ripresa-replay.spec.mjs, tolta con la vista classica il 14/10/2026): chiudere le connessioni e attendere tutti i writer prima della rimozione senza retry'],
  ['tests/acp-agent.test.mjs', 'un agente ACP esterno vive nella cartella e va chiuso (`agente.chiudi()`)'],
  /* 0.2.6, riga 212 (f17995dc1): la rimozione non è il teardown ma un passo della prova ORFANA-04, col registro ancora acceso */
  ['tests/affitto-attesa-orfana.test.mjs', 'ORFANA-04 toglie a metà prova la cartella delle chat che il registro VIVO ha ricreato (il suo ritento della riga in attesa ci scrive ogni 50 ms) per rimettere quella vecchia: il ciclo di 300 tentativi è la prova stessa, e se la cartella resta tenuta la premessa «the old folder came back» diventa rossa'],
  ['tests/casa-linux-u2028-22-10.test.mjs', 'il servente VERO della casa Linux è un processo figlio che legge un file nella cartella: va fermato (e aspettato) prima della rimozione'],
  ['tests/context-embedding-runtime.test.mjs', 'il runtime degli embedding lancia un processo figlio (`runtime.close()`)'],
  /* 0.2.4 S4: `tests/context-engine-server.test.mjs` è passato all'aiuto. Il server figlio si controlla USCITO prima di pulire (rosso
     subito se vivo); ciò che resta è il nipote `echo ok` del Doctor col cwd nella cartella, che `child.kill()` su Windows non ferma. */
  ['tests/context-runtime.test.mjs', 'runtime desktop vivi, chiusi uno per uno nel teardown'],
  ['tests/c1-import-giornale-nuovo.test.mjs', 'C1: runtime desktop col suo SQLite, chiuso (`runtime.close()`) prima della rimozione, come context-runtime'],
  ['tests/git-service.test.mjs', '`execFileSync(git)` gira col cwd DENTRO la cartella: un git rimasto vivo la tiene'],
  ['tests/git-service-remoto.test.mjs', 'F6-2: fetch/pull/push del servizio (asincroni, con Ferma e tempo massimo) girano col cwd DENTRO la cartella: un git rimasto vivo la tiene'],
  ['tests/harness-receipt-keypair.test.mjs', '`spawnSync` di uno script che scrive il .env dentro la cartella'],
  ['tests/http-routes-git.test.mjs', 'server HTTP in ascolto piu git col cwd nella cartella'],
  ['tests/http-routes-note-attivita-memoria.test.mjs', 'server HTTP in ascolto sulla cartella della prova'],
  ['tests/http-routes-research.test.mjs', 'server HTTP in ascolto sulla cartella della prova'],
  ['tests/http-routes-research-esportazioni.test.mjs', 'server HTTP in ascolto sulla cartella della prova'],
  ['tests/http-routes-sessions.test.mjs', 'server HTTP in ascolto sulla cartella della prova'],
  ['tests/kernel-loop-locale-e-stop.test.mjs', 'comandi veri e taskkill sull albero dei processi: un nipote vivo tiene la cartella'],
  ['tests/local-resume-diagnostics.test.mjs', 'il recorder mantiene una coda di scritture asincrone nella cartella: flush deve terminarle prima del teardown, senza ritentativi che nascondano writer ancora vivi'],
  ['tests/local-resume-report-desktop.test.mjs', 'la prova avvia un processo CLI reale che legge nella cartella e un server HTTP: completamento del figlio e chiusura del server devono restare osservabili'],
  ['tests/local-resume-sink.test.mjs', 'il sink possiede writer asincroni e una coda seriale nella cartella: dopo flush nessun handle deve restare vivo, la rimozione fallita resta un errore'],
  ['tests/plugin-session.test.mjs', 'il plugin esegue `node -e` col cwd DENTRO la cartella'],
  ['tests/provider-pi.test.mjs', 'server HTTP in ascolto sulla cartella della prova'],
  ['tests/provider-pk.test.mjs', 'server HTTP in ascolto sulla cartella della prova'],
  ['tests/provider-pkl-bis.test.mjs', 'server HTTP in ascolto sulla cartella della prova'],
  ['tests/workspace-context.test.mjs', '`git init --quiet` gira sulla cartella della prova'],
  ['tests/workspace-watcher.test.mjs', 'il watcher E il soggetto della prova: se non si chiude, deve vedersi'],
  ['tests/fixtures/bc48-cbis-banco.mjs', 'il banco tiene insieme server HTTP, git e watcher sulla stessa cartella'],
  ['frontend/tests/unit/provider-pk-browser.test.mjs', 'server HTTP piu un Chromium vivo'],
  ['frontend/tests/unit/provider-pkl-bis-dom.test.mjs', 'server HTTP piu un Chromium vivo'],
  ['frontend/tests/parity/automation-backend-fixture.mjs', 'la fixture tiene un server HTTP in ascolto'],
  ['frontend/tests/parity/capability-backend-fixture.mjs', 'la fixture tiene un server HTTP in ascolto'],
  ['frontend/tests/parity/estensioni-backend-fixture.mjs', 'la fixture tiene un server HTTP in ascolto'],
  ['frontend/tests/parity/fonte-ricerca-backend-fixture.mjs', 'la fixture tiene un server HTTP in ascolto'],
  ['frontend/tests/parity/forge-backend-fixture.mjs', 'la fixture tiene un server HTTP in ascolto'],
  /* 0.2.9 (giudice 19/12 14:08): le prove nuove della 0.2.8-0.2.9 lette una per una; la risorsa e quella scritta nel file. */
  ['tests/lanciatore-risparmia-finestre-19-12.test.mjs', 'un .exe di prova copiato nella cartella e lasciato VIVO apposta dallo Stop che risparmia le finestre: `chiudi(nome)` lo ferma prima, e la rimozione riprova finché Windows lascia il file'],
  ['tests/abbonamento-claude.test.mjs', 'processi figli veri `spawn(process.execPath, …)` col cwd nella cartella (uccisi con SIGKILL nel teardown) e server HTTP in ascolto: un figlio rimasto vivo la tiene'],
  ['tests/console-kali-b5-ui.test.mjs', 'server HTTP in ascolto che scrive il registro Kali (`kali/registro.jsonl`) nella cartella della prova'],
  ['tests/console-kali-giro3.test.mjs', 'server HTTP in ascolto sul servizio Kali vero (`servizioVero`) che scrive il registro Kali nella cartella della prova'],
  ['tests/console-kali-giro4.test.mjs', 'server HTTP in ascolto sul servizio Kali vero (`servizioVero`) che scrive il registro Kali nella cartella della prova'],
  ['tests/console-kali-giro5.test.mjs', 'server HTTP in ascolto sul servizio Kali vero (`servizioVero`) che scrive il registro Kali nella cartella della prova'],
  ['tests/console-kali-montata.test.mjs', 'server HTTP in ascolto (`avvia`) che scrive il registro Kali firmato nella cartella della prova (Esporta)'],
  ['tests/cura-029-git-stato-leggero.test.mjs', 'il servizio Git del prodotto (`creaServizioGit`) lancia git col cwd DENTRO la cartella, dietro un server HTTP in ascolto'],
  ['tests/cyber-giro19.test.mjs', 'il servizio Git del prodotto (`creaServizioGit`) e `execFile(git)` asincroni col cwd DENTRO la cartella, con la CASA finta (HOME, GIT_CONFIG_GLOBAL) che leggono: un git rimasto vivo la tiene'],
  ['tests/cyber-giro20.test.mjs', 'il servizio Git del prodotto (`creaServizioGit`) e `execFile(git)` asincroni col cwd DENTRO la cartella, con la CASA finta (HOME, GIT_CONFIG_GLOBAL) che leggono: un git rimasto vivo la tiene'],
  ['tests/cyber-giro21.test.mjs', 'il servizio Git del prodotto (`creaServizioGit`) e `execFile(git)` asincroni col cwd DENTRO la cartella, con la CASA finta (HOME, GIT_CONFIG_GLOBAL) che leggono: un git rimasto vivo la tiene'],
  ['tests/cyber-giro22.test.mjs', 'il servizio Git del prodotto (`creaServizioGit`) e `execFile(git)` asincroni col cwd DENTRO la cartella, con la CASA finta (HOME, GIT_CONFIG_GLOBAL) che leggono: un git rimasto vivo la tiene'],
  ['tests/cyber-giro23.test.mjs', 'il servizio Git del prodotto (`creaServizioGit`) e `execFile(git)` asincroni col cwd DENTRO la cartella, con la CASA finta (HOME, GIT_CONFIG_GLOBAL) che leggono: un git rimasto vivo la tiene'],
  ['tests/cyber-giro24.test.mjs', 'il servizio Git del prodotto (`creaServizioGit`) e `execFile(git)` asincroni col cwd DENTRO la cartella, con la CASA finta (HOME, GIT_CONFIG_GLOBAL) che leggono: un git rimasto vivo la tiene'],
  ['tests/cyber-giro25.test.mjs', 'il servizio Git del prodotto (`creaServizioGit`) e `execFile(git)` asincroni col cwd DENTRO la cartella, con la CASA finta (HOME, GIT_CONFIG_GLOBAL) che leggono: un git rimasto vivo la tiene'],
  ['tests/cyber-giro26.test.mjs', 'il servizio Git del prodotto (`creaServizioGit`) e `execFile(git)` asincroni col cwd DENTRO la cartella, piu un server HTTP in ascolto che riceve le richieste di git e ne registra l autenticazione'],
  ['tests/cyber-giro27.test.mjs', 'il servizio Git del prodotto (`creaServizioGit`) e `execFile(git)` asincroni col cwd DENTRO la cartella, piu un server HTTP in ascolto che riceve le richieste di git e ne registra l autenticazione'],
  ['tests/invio-https-openssl-029.test.mjs', 'il servizio Git del prodotto (`creaServizioGit`) e git asincrono col cwd DENTRO la cartella, piu un server HTTP in ascolto; si toglie all uscita del processo, coi ritentativi in chiaro'],
  ['tests/invio-https-privati-029.test.mjs', 'il servizio Git del prodotto (`creaServizioGit`) e git asincrono col cwd DENTRO la cartella, piu un server HTTP in ascolto; si toglie all uscita del processo, coi ritentativi in chiaro'],
  ['tests/cyber-revisione-sicurezza.test.mjs', 'il servizio Git del prodotto (`creaServizioGit`) lancia git col cwd DENTRO la cartella: un git rimasto vivo la tiene'],
  ['tests/cyber-revisione-sicurezza-giro2.test.mjs', 'il servizio Git del prodotto (`creaServizioGit`) lancia git col cwd DENTRO la cartella: un git rimasto vivo la tiene'],
  ['tests/cyber-revisione-sicurezza-giro3.test.mjs', 'il servizio Git del prodotto (`creaServizioGit`) lancia git col cwd DENTRO la cartella: un git rimasto vivo la tiene'],
  ['tests/cyber-revisione-sicurezza-giro4.test.mjs', 'il servizio Git del prodotto (`creaServizioGit`) lancia git col cwd DENTRO la cartella: un git rimasto vivo la tiene'],
  ['tests/cyber-revisione-sicurezza-giro5.test.mjs', 'il servizio Git del prodotto (`creaServizioGit`) lancia git col cwd DENTRO la cartella, piu un server HTTP in ascolto'],
  ['tests/cyber-revisione-sicurezza-giro6.test.mjs', 'il servizio Git del prodotto (`creaServizioGit`) lancia git col cwd DENTRO la cartella (anche sul deposito nudo): un git rimasto vivo la tiene'],
  ['tests/cyber-revisione-sicurezza-giro7.test.mjs', 'il servizio Git del prodotto (`creaServizioGit`) lancia git col cwd DENTRO la cartella: un git rimasto vivo la tiene'],
  ['tests/cyber-revisione-sicurezza-giro8.test.mjs', 'il servizio Git del prodotto (`creaServizioGit`) lancia git col cwd DENTRO la cartella: un git rimasto vivo la tiene'],
  ['tests/cyber-revisione-sicurezza-giro9.test.mjs', 'il servizio Git del prodotto (`creaServizioGit`) lancia git col cwd DENTRO la cartella: un git rimasto vivo la tiene'],
  ['tests/cyber-revisione-sicurezza-giro10.test.mjs', 'il servizio Git del prodotto (`creaServizioGit`) lancia git col cwd DENTRO la cartella: un git rimasto vivo la tiene'],
  ['tests/cyber-revisione-sicurezza-giro11.test.mjs', 'il servizio Git del prodotto (`creaServizioGit`) lancia git col cwd DENTRO la cartella: un git rimasto vivo la tiene'],
  ['tests/cyber-revisione-sicurezza-giro12.test.mjs', 'il servizio Git del prodotto (`creaServizioGit`) lancia git col cwd DENTRO la cartella: un git rimasto vivo la tiene'],
  ['tests/cyber-revisione-sicurezza-giro13.test.mjs', 'il servizio Git del prodotto (`creaServizioGit`) lancia git col cwd DENTRO la cartella: un git rimasto vivo la tiene'],
  ['tests/cyber-revisione-sicurezza-giro13b.test.mjs', 'il servizio Git del prodotto (`creaServizioGit`) e `spawnSync(git)` col cwd DENTRO la cartella e nella config globale finta: un git rimasto vivo la tiene'],
  ['tests/cyber-revisione-sicurezza-giro14.test.mjs', 'il servizio Git del prodotto (`creaServizioGit`) e `execFile(git)` asincroni col cwd DENTRO la cartella: un git rimasto vivo la tiene'],
  ['tests/cyber-revisione-sicurezza-giro15.test.mjs', 'il servizio Git del prodotto (`creaServizioGit`) e `execFile(git)` asincroni col cwd DENTRO la cartella, con la CASA finta che leggono: un git rimasto vivo la tiene'],
  ['tests/cyber-revisione-sicurezza-giro16.test.mjs', 'il servizio Git del prodotto (`creaServizioGit`) e `spawnSync(git)` col cwd DENTRO la cartella: un git rimasto vivo la tiene'],
  ['tests/cyber-revisione-sicurezza-giro17.test.mjs', 'il servizio Git del prodotto (`creaServizioGit`) e `execFile(git)` asincroni col cwd DENTRO la cartella: un git rimasto vivo la tiene'],
  ['tests/cyber-revisione-sicurezza-giro18.test.mjs', 'il servizio Git del prodotto (`creaServizioGit`) e `execFile(git)` asincroni col cwd DENTRO la cartella: un git rimasto vivo la tiene'],
  ['tests/cyber-scansione-profonda.test.mjs', 'il servizio Git del prodotto (`creaServizioGit`) col cwd DENTRO la cartella, piu un server HTTP in ascolto'],
  ['tests/browser-ritorno-alla-finestra.test.mjs', 'un Chromium vero col profilo DENTRO la cartella: i suoi processi la tengono anche dopo `gestore.spegni()`'],
  ['tests/preriscaldo-cache-rotte.test.mjs', 'server HTTP in ascolto e Anthropic finto (`avviaFintoAnthropic`), con l impostazione del preriscaldo scritta nella cartella della prova'],
  ['tests/segnalazione-conversazione.test.mjs', 'server HTTP in ascolto che scrive le segnalazioni nella cartella della prova (`cartellaSegnalazioni`)'],
  ['tests/skill-cura-rev3.test.mjs', 'sessioni libere vere avviate dal registro (`registro.avviaLibero`) con la cartella della prova come cartella di lavoro, piu server HTTP in ascolto'],
  ['tests/skill-cura-revisori.test.mjs', 'sessioni libere vere avviate dal registro (`registro.avviaLibero`) con la cartella della prova come cartella di lavoro, piu server HTTP in ascolto'],
  /* 0.2.10 (22/12/2026): the two tests of the live MCP clients, read one by one */
  ['tests/velocita-mcp-vivi.test.mjs', 'i server MCP finti sono processi node figli, tenuti VIVI fra i turni apposta, che girano da uno script nella cartella e ci scrivono pid.txt e risposte.txt: `pulisci` li ferma per PID prima della rimozione, e i ritentativi coprirebbero un server che la cache non ha chiuso'],
  ['tests/velocita-misure.test.mjs', 'il server MCP finto della misura D e un processo node figlio (`spawn`) che gira da uno script nella cartella e ci scrive pid.txt: la prova ne chiude l ingresso e ne aspetta l uscita prima della rimozione'],
]);

/** I file che la cura non riguarda, e il perche'. Anche questi vengono verificati, non esentati. */
const FUORI_CURA = new Map([
  ['tests/aiuto/rimuovi-cartella-di-prova.mjs', 'e l aiuto stesso: la rimozione nuda e la cosa che implementa, non un difetto'],
  ['tests/aiuto-rimozione-ritentativi.test.mjs', 'la sua prova tiene viva una premessa apposta e la smonta a mano, coi ritentativi in chiaro'],
  ['tests/aiuto/taglie-base/cancello.mjs', 'attrezzo vero del cricchetto, non una prova: il comando e la coda ne estraggono dalla base SOLO la cartella taglie-base/ e lanciano quella copia, che non puo importare l aiuto di prova; il suo unico figlio e uno spawnSync gia uscito prima del finally'],
  ['tests/aiuto/casi-024-s1.mjs', 'testo di comandi dato al riconoscitore, mai eseguito: le rimozioni che il modello vede sono dentro stringhe di casi di prova'],
  ['tests/cancellazioni-in-un-altro-linguaggio.test.mjs', 'testo di comandi dato al riconoscitore, mai eseguito; le sue cartelle vere le toglie l aiuto (per questo non puo stare in CLASSE_B)'],
  ['tests/ganci-una-carta-029-g2.test.mjs', 'testo di comandi dato al riconoscitore (le code della rilettura avversaria, `CODE`), mai eseguito; la sua cartella vera la toglie l aiuto (`rimuoviCartellaDiProvaAttesa`)'],
  ['tests/pavimento-controllo-lento-029.test.mjs', 'testo di comandi dato al riconoscitore (`node -e`, `deno eval`, heredoc), mai eseguito; le sue cartelle vere le toglie l aiuto (`rimuoviCartellaDiProva`)'],
]);

/*
 * ⛔ Il modello si COMPONE a pezzi di proposito: scritto per intero, questo file conterrebbe una
 * rimozione nuda e il cancello accuserebbe se stesso — un'ancora che misura il proprio commento
 * invece del codice. Composto cosi', la scansione di questo file trova zero siti, ed e' una cosa
 * che la prova verifica invece di darla per buona.
 */
const MODELLO_NUDO = new RegExp('\\brm(?:Sync)?\\(' + '[^;]{0,400}?' + 'recursive' + ':\\s*true', 'g');
const MODELLO_AIUTO = /\brimuoviCartellaDiProva(?:Attesa)?\(/g;

function quantiNe(testo, modello) {
  return (testo.match(modello) || []).length;
}

function raccogli(radice, prefisso) {
  const trovati = [];
  const scendi = (cartella) => {
    for (const nome of readdirSync(cartella)) {
      const pieno = join(cartella, nome);
      if (statSync(pieno).isDirectory()) {
        if (nome === 'node_modules' || nome === 'artifacts') continue;
        scendi(pieno);
      } else if (nome.endsWith('.mjs') || nome.endsWith('.js')) {
        trovati.push({ chiave: prefisso + relative(radice, pieno).split(sep).join('/'), pieno });
      }
    }
  };
  scendi(radice);
  return trovati;
}

test('BC09-CLASSIFICAZIONE — ogni rimozione nuda e DICHIARATA, e ogni dichiarazione e ancora vera', () => {
  const file = [...raccogli(RADICE_TEST, 'tests/'), ...raccogli(RADICE_FRONTEND, 'frontend/tests/')];

  // ⛔ Una misura che non guarda niente passa per costruzione: qui si dichiara su quanto ha guardato.
  assert.ok(file.length > 200, `la scansione ha visto solo ${file.length} file: il giro e rotto, non e un esito`);

  const nudi = new Map();
  const conAiuto = new Map();
  let sitiNudi = 0;
  let sitiConAiuto = 0;
  for (const { chiave, pieno } of file) {
    const fonte = readFileSync(pieno, 'utf8');
    const n = quantiNe(fonte, MODELLO_NUDO);
    const a = quantiNe(fonte, MODELLO_AIUTO);
    if (n > 0) { nudi.set(chiave, n); sitiNudi += n; }
    if (a > 0) { conAiuto.set(chiave, a); sitiConAiuto += a; }
  }

  // Questo file stesso non deve comparire fra gli accusati: il modello e composto apposta.
  assert.equal(nudi.has('tests/bc09-classificazione-rimozioni.test.mjs'), false, 'il cancello sta misurando il proprio testo, non il codice');

  const nonDichiarati = [...nudi.keys()].filter((k) => !CLASSE_B.has(k) && !FUORI_CURA.has(k));
  assert.deepEqual(
    nonDichiarati, [],
    'Rimozione nuda non dichiarata. O adotta `aiuto/rimuovi-cartella-di-prova.mjs` (classe A), '
    + 'o aggiungi il file a CLASSE_B qui sopra scrivendo QUALE risorsa a lunga vita tiene la cartella.',
  );

  const stantii = [...CLASSE_B.keys(), ...FUORI_CURA.keys()].filter((k) => !nudi.has(k));
  assert.deepEqual(stantii, [], 'Dichiarazioni stantie: questi file non hanno piu rimozioni nude, la riga va tolta');

  const misti = [...CLASSE_B.keys()].filter((k) => conAiuto.has(k));
  assert.deepEqual(misti, [], 'Un file di classe B non deve usare anche l aiuto: la stessa prova direbbe due cose diverse');

  for (const [chiave, motivo] of CLASSE_B) {
    assert.ok(motivo && motivo.length > 20, `motivo troppo corto per ${chiave}: un elenco senza motivo e una lista di eccezioni`);
  }

  console.log(`BC09: ${file.length} file letti · ${sitiConAiuto} siti con l aiuto in ${conAiuto.size} file · ${sitiNudi} siti nudi dichiarati in ${nudi.size} file`);
});
