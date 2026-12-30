import { createHash, randomBytes } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { setTimeout as wait } from 'node:timers/promises';
import { createLlamaBinaryProbe } from './llama-binary-probe.mjs';
import { argomentiAnticipo, templateConRagionamento } from './compito-locale.mjs';
import { createServer } from 'node:net';
import { freemem } from 'node:os';
import { basename, dirname, isAbsolute, join } from 'node:path';
import { RAM_MINIMA, tettoDellaRam } from './scheda-in-ram.mjs';
import { createProcessPolicy, DEFAULT_ENV_ALLOWLIST } from './process-policy.mjs';
import { mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { leggiArchitetturaGguf, readGgufHeader } from './gguf-header.mjs';
import { memoriaDelProiettoreMiB } from './proiettore-visione.mjs';
import { RIGA_ARCHITETTURA_SCONOSCIUTA, buildDelMotore, libreriaDelMotorePresente, motoreConosceArchitettura, testoArchitetturaSconosciuta } from './motore-architetture.mjs';

const LOOPBACK = '127.0.0.1';
const DEFAULT_TIMEOUT_MS = 15_000;

/*
 * ⛔⛔⛔ 25/09/2026 sera — IL MODELLO CHE NON ENTRA SI DICE COSÌ, COI NUMERI. Sessione dell'owner eb5acb34: Qwen3.8-27B Q4
 *   (16,7 GB) su una RX 9070 XT da 16 GB, e l'errore diceva «si è chiuso dopo 5 s senza mai diventare pronto: … failed to
 *   load model …», che la carta leggeva come «non si è acceso in tempo, riprova». Riprovare non cambia niente: la scheda non
 *   ha spazio. Decisione owner «carta vera»; lo stesso rimedio di Hermes (`hermes_cli/local_runtime/estimator.py:141-157`,
 *   `physics_check`: «try a smaller model or a supported smaller quant», clone 65ad529 del 23/09/2026).
 * ⇒ La memoria della scheda si prende dalla riga che llama-server stampa all'avvio («- Vulkan0 : NOME (N MiB, M MiB free)»):
 *   è la sua misura, nel momento del caricamento. I GB sono quelli del Laboratorio modelli (byte / 2^30, una cifra).
 */
const RIGA_MEMORIA_DISPOSITIVO = /-\s+(?:Vulkan|CUDA|ROCm|Metal|SYCL)\d*\s*:\s*(.+?)\s*\((\d+)\s*MiB,\s*(\d+)\s*MiB free\)/u;
function memoriaDelDispositivo(riga) {
  const m = RIGA_MEMORIA_DISPOSITIVO.exec(riga);
  return m ? { nome: m[1], totaleMiB: Number(m[2]), liberaMiB: Number(m[3]) } : null;
}
/*
 * ⛔⛔ 27/09/2026 — IL MODELLO CHE IL MOTORE NON SA LEGGERE SI DICE COSÌ (sessione dell'owner ec3bc6c0, Spark-X2.5-4B: architettura
 *   `spark2_5`, motore b10517). Prima si diceva «si è chiuso dopo 0 s … failed to load model» con le ULTIME quattro righe, e la
 *   riga col perché era la quinta dal fondo. Owner 27/09: «errore chiaro ora, motore dopo». Dettagli in `motore-architetture.mjs`.
 */
function erroreArchitettura(architettura, binario, righeMotore = []) {
  const errore = new LlamaServerSupervisorError(testoArchitetturaSconosciuta(architettura, buildDelMotore(binario)), 'RUNTIME_ARCH_UNSUPPORTED');
  errore.architettura = architettura;
  errore.righeMotore = righeMotore;
  return errore;
}
/* ⛔ K4b (07/10/2026): numeri col punto decimale e frase inglese a forma STABILE; l'interfaccia (`errori.js`, regola
   «modello-non-entra») ne estrae i valori e la scrive nella lingua di chi guarda. */
const inGb = (byte) => (byte / 2 ** 30).toFixed(1);
function erroreMemoriaPiena(primo, modelPath) {
  let byte = 0;
  try { byte = statSync(modelPath).size; } catch { byte = 0; }
  const d = primo?.memoriaDispositivo ?? null;
  const modello = byte >= 2 ** 30 / 10 ? ` (${inGb(byte)} GB)` : '';
  const scheda = d ? ` (${d.nome}: ${inGb(d.totaleMiB * 2 ** 20)} GB, ${inGb(d.liberaMiB * 2 ** 20)} GB free)` : '';
  const errore = new LlamaServerSupervisorError(`The model${modello} does not fit in the graphics card memory${scheda}.`, 'RUNTIME_OUT_OF_MEMORY');
  errore.righeMotore = primo?.righeMotore ?? [];
  return errore;
}
/*
 * ⛔⛔⛔ 03/9 — «PERCHE' CAZZO NE DEVI USARE UNO DA 600 MILIONI?».
 *
 * L'owner aveva scaricato un 27B da 15,7 GB e io usavo un 0.6B, perche' il
 * 27B «non partiva»: la rotta di caricamento rispondeva INTERNAL_ERROR dopo
 * 15 secondi netti. Avevo creduto alla mia stima di memoria e non ho chiesto
 * il motivo vero.
 *
 * Il motivo vero, misurato lanciando llama-server a mano: il modello STA
 * CARICANDO — oltre due minuti per leggere 15,7 GB dal disco — e siamo noi ad
 * abbandonarlo dopo 15 secondi. Non era «troppo grande»: era un'attesa
 * tarata su modelli piccoli.
 *
 * ⇒ L'attesa si commisura ai BYTE del modello: quindici secondi di base piu'
 * quindici per gigabyte. Sul 27B fanno ~4 minuti, sul 0.6B restano i 15
 * secondi di sempre. ⛔ Non una costante piu' grande per tutti: un modello
 * piccolo che non parte deve continuare a dirlo subito, non far aspettare
 * quattro minuti per scoprire che il binario e' rotto.
 */
const ATTESA_PER_GIGABYTE_MS = 15_000;
export function attesaSaluteMs(byteModello, base = DEFAULT_TIMEOUT_MS) {
  const gb = Number.isFinite(byteModello) && byteModello > 0 ? byteModello / 1_000_000_000 : 0;
  return Math.round(base + gb * ATTESA_PER_GIGABYTE_MS);
}
const DEFAULT_POLL_MS = 100;

/*
 * ⭐⭐⭐ BC-13, 12/09/2026 — LE LEVE DI VELOCITÀ NON SI SCRIVONO A MANO: SI
 * CHIEDONO AL BINARIO.
 *
 * Owner 12/09: «bisogna fare una ricerca delle ultime tecnologie e metodi
 * all'avanguardia, dobbiamo rendere il motore di llm locale estremamente
 * rapido e meglio dei competitor». E vincolo dell'11/09, che vale su tutto
 * quello che segue: «NESSUN MODELLO PREDEFINITO: motore ottimizzato a
 * livello UNIVERSALE, non forziamo nulla, sarà l'utente a decidere».
 *
 * ⇒ Nessuna delle due leve qui sotto nomina un modello, una scheda o un
 * numero magico: ognuna fa una DOMANDA al binario che l'utente ha, e usa la
 * risposta. Se il binario non sa rispondere, si resta esattamente al
 * comportamento di prima.
 */

/**
 * Il fitter ufficiale di llama.cpp (`llama-fit-params`, lo stesso codice che
 * il server usa con `--fit on`) stampa su stdout gli argomenti che ENTRANO
 * nella memoria del dispositivo, per esempio `-c 16384 -ngl -1` oppure
 * `-c 16384 -ngl 56`.
 *
 * ⛔ `-1` (o `all`) è l'unico esito che dice «ci sta TUTTO». Un numero è già
 * una resa parziale: qualche livello resterebbe fuori dalla scheda.
 */
export function leggiNglDalFitter(stdout) {
  if (typeof stdout !== 'string') return null;
  const trovato = /-ngl\s+(-?\d+|all|auto)/u.exec(stdout);
  if (!trovato) return null;
  const valore = trovato[1];
  if (valore === 'all' || valore === '-1') return 'tutto';
  if (valore === 'auto') return null;
  const numero = Number(valore);
  return Number.isInteger(numero) ? numero : null;
}

/**
 * ⭐⭐⭐ MISURATO 12/09/2026 sul banco (Qwen3-4B-Q4_K_M, RX 9070 XT Vulkan,
 * preambolo di 11.065 token, 3 ripetizioni, mediane):
 *
 *   KV cache q8_0 (quello che passavamo SEMPRE): prompt 3.964 ms · gen 127,6 t/s
 *   KV cache f16 (il predefinito del binario):   prompt 2.849 ms · gen 117,5 t/s
 *
 * Cioè: quantizzare la KV cache costa **+39% sul tempo al primo token** e
 * regala +8,6% in generazione. Su un preambolo d'agente da 11.000 token il
 * primo token è quello che la persona aspetta — 1,1 secondi in più, ogni
 * volta che la cache non prende. Sul compito «ricopia» la forbice è ancora
 * più larga: 4.212 ms contro 2.969 (−29,5%), e il turno successivo 289 ms
 * contro 179 (−38,1%).
 *
 * ⛔ La misura del 03/09 che aveva introdotto q8_0 («+408% in elaborazione
 * del prompt») era stata presa sul modello giocattolo da 0,6B Q2_K, dove la
 * KV cache è minuscola: su un modello vero il verso si ROVESCIA. Non è che
 * quella misura fosse sbagliata — è che non parlava di questo caso.
 *
 * ⛔ E q8_0 NON è inutile: dimezza la cache. Sullo stesso 4B a 131.072 token
 * di contesto il fitter risponde `-ngl 24` con f16 (24 livelli su GPU, il
 * resto sul processore = disastro) e `-ngl -1` con q8_0 (tutto sulla
 * scheda). ⇒ La scelta NON è una preferenza, è una MISURA che cambia da
 * modello a modello e da contesto a contesto.
 *
 * ⇒ Regola universale: f16 se con f16 ci sta tutto; altrimenti q8_0.
 *   Se non si riesce a chiedere, q8_0 — cioè il comportamento di ieri.
 *
 * @returns {{tipo: 'f16'|'q8_0', perche: string}}
 */
export function decidiTipoKvCache({ nglConF16, nglConQ8 } = {}) {
  /* L1-d (20/10/2026): `tuttoSullaScheda` dice anche se tenere `-ngl 99` (vero) o lasciar decidere `--fit` (falso); assente quando
     il fitter non ha risposto, e allora resta il comportamento di prima. */
  if (nglConF16 === 'tutto') {
    return { tipo: 'f16', perche: 'with f16 KV the binary fitter declares that ALL layers fit on the device', tuttoSullaScheda: true };
  }
  if (nglConF16 === null || nglConF16 === undefined) {
    return { tipo: 'q8_0', perche: 'the binary fitter did not answer: staying on the previous quantized KV' };
  }
  if (nglConQ8 === 'tutto') {
    return { tipo: 'q8_0', perche: `with f16 KV only ${nglConF16} layers would fit, with q8_0 all of them fit`, tuttoSullaScheda: true };
  }
  return { tipo: 'q8_0', perche: `with f16 KV only ${nglConF16} layers would fit: the halved cache fits more`, tuttoSullaScheda: nglConQ8 === null || nglConQ8 === undefined ? undefined : false };
}

/*
 * L1-d del motore locale (owner 20/10/2026: «finestra calcolata dal GGUF, ≥64K quando la memoria basta, `-c` sempre passato»).
 * Senza `-c`, `--fit` stringe la finestra finché tutto sta nella scheda: LFM2.5-24B (128K addestrati) usciva a 16.384 sulla RX
 * 9070 XT dell'owner, e la conversazione moriva al quinto giro (sessione e00ae242). Misurato il 20/10 sulla stessa scheda, prompt
 * di 3.541 token: senza `-c` 21.504 (KV f16) · `-c 65536` KV q8_0 tutto sulla scheda 155 t/s, prompt ~5.000 t/s (il più veloce
 * misurato) · `-c 131072` prompt ~960 t/s, 5 volte più lento.
 * ⇒ Il pavimento di Hermes: `FLOOR = 64 * 1024  # = target` (`hermes_cli/local_runtime/context_policy.py:16`), mai oltre il
 *   contesto addestrato del file. La crescita oltre il pavimento (la scala 64K → 96K → 128K di Hermes, `:36-44`) è un passo dopo.
 *   Un file illeggibile non sceglie niente: resta il comportamento di prima.
 */
export const FINESTRA_DI_SERIE = 64 * 1024;

export async function finestraDiSerie(modelPath, { leggiIntestazione = readGgufHeader } = {}) {
  try {
    const intestazione = await leggiIntestazione(modelPath);
    const addestrata = intestazione?.trainedContext;
    if (!Number.isSafeInteger(addestrata) || addestrata <= 0) return null;
    const moe = Number.isSafeInteger(intestazione.expertCount) && intestazione.expertCount > 1;
    return addestrata <= FINESTRA_DI_SERIE
      ? { finestra: addestrata, moe, perche: `the model's trained context (${addestrata}), below the ${FINESTRA_DI_SERIE} floor` }
      : { finestra: FINESTRA_DI_SERIE, moe, perche: `the ${FINESTRA_DI_SERIE} floor (the model is trained on ${addestrata})` };
  } catch {
    return null;
  }
}

/**
 * ⭐⭐⭐ MISURATO 12/09/2026, stesso banco, compito «ricopia alla lettera un
 * passaggio del contesto» — cioè il lavoro vero di un agente: rimettere
 * fuori un risultato d'attrezzo, riscrivere un file che ha appena letto.
 * Generazione, mediane su 3 ripetizioni:
 *
 *   senza                        123,5 token/s
 *   --spec-type ngram-simple     158,4 token/s   (+28%)
 *   --spec-type ngram-cache      202,3 token/s   (+64%)
 *   --spec-type ngram-mod        353,2 token/s   (+186%, cioè 2,9×)
 *   ngram-mod + KV f16           445,5 token/s   (+261% sulla riga di oggi)
 *
 * ⭐ Perché conta più di quanto sembri: la decodifica speculativa classica
 * vuole un SECONDO modello (il «draft»). LM Studio la offre solo così — la
 * sua documentazione dice che «relies on the collaboration of two models»
 * (lmstudio.ai/docs/app/advanced/speculative-decoding, letta il 12/09/2026);
 * Ollama non la offre affatto (docs.ollama.com/faq, 12/09/2026). Le varianti
 * `ngram-*` di llama.cpp NON vogliono nessun secondo modello: pescano i
 * candidati dal contesto già presente. ⇒ È l'unica forma compatibile col
 * vincolo «nessun modello predefinito», e vale per un GGUF qualunque.
 *
 * ⛔ IL VERSO CONTRARIO, misurato e non supposto: quando nel contesto non
 * c'è niente da pescare la leva COSTA. Prima chiamata di un server appena
 * acceso, caso peggiore osservato 110,7 token/s contro 123,7 (−10,5%); sul
 * compito «riassumi» (testo nuovo) prima chiamata 124,7 contro 127,6
 * (−2,3%). Il costo si paga una volta e si ripaga dalla seconda chiamata in
 * poi: nella stessa sessione la mediana sale a 353. Un harness fa decine di
 * chiamate per giro, non una.
 *
 * ⛔ Si accende SOLO se questo binario la offre davvero: `--spec-type` è
 * comparso da poco e un binario più vecchio morirebbe all'avvio con
 * «unknown argument». Non si suppone: si legge il suo `--help`.
 */
export function supportaSpeculativaNgram(testoAiuto) {
  if (typeof testoAiuto !== 'string' || testoAiuto === '') return false;
  const riga = /--spec-type[^\n]*(?:\n[ \t]+(?![ \t-])[^\n]*)*/u.exec(testoAiuto);
  return Boolean(riga && riga[0].includes('ngram-mod'));
}

/**
 * F8 L1 (riga 107, Atomic punto 4, 06/12/2026): the model leaves the memory after 15 idle minutes on the default engine too. Hermes:
 * `IDLE_UNLOAD_S = 15 * 60` (`hermes_cli/local_runtime/supervisor.py:156`). llama.cpp: `--sleep-idle-seconds` (`common/arg.cpp:3893`);
 * /health and /props neither wake it nor reset its timer (`tools/server/README.md:2619-2623`). Passed only when this binary's --help
 * lists it (an older one dies with «unknown argument»). Off until the live measure: `TALOS_MOTORE_SONNO=1` or `sonnoARiposoSecondi`.
 */
export const SONNO_A_RIPOSO_S = 15 * 60;
export function supportaSonnoARiposo(testoAiuto) {
  return typeof testoAiuto === 'string' && /--sleep-idle-seconds(?![\w-])/u.test(testoAiuto);
}

/**
 * F8 L1 (riga 107, Atomic punto 3): how many layers llama.cpp put on the card, from its load line «offloaded N/M layers to GPU» (Atomic
 * `src/local-llm/server/partial-offload.ts:24-34`, `parseGpuOffload`). A partial offload decodes at a fraction of the speed with no sign
 * of why. Read line by line, so the 12-line ring of the engine's last lines never throws it away.
 */
const RIGA_STRATI = /offloaded (\d+)\/(\d+) layers to GPU/u;
export function stratiSullaScheda(riga) {
  if (typeof riga !== 'string') return null;
  const m = RIGA_STRATI.exec(riga);
  if (!m) return null;
  const sulla = Number(m[1]); const totali = Number(m[2]);
  return totali > 0 && sulla <= totali ? { sulla, totali } : null;
}

/**
 * A2-4 (owner 26/10/2026, «Sì, subito»; Ollama `llm/llama_server.go:391`): il motore non scarica mai niente da solo — «Offline mode:
 * forces use of cache, prevents network access» (llama.cpp `common/arg.cpp:3973-3978`).
 * ⛔ Revisione blocco 5 (A-5): dalla VARIABILE `LLAMA_ARG_OFFLINE` (`.set_env`, stessa riga), non dall'opzione. Un binario più vecchio
 *   morirebbe con «unknown argument» sull'opzione, e per saperlo serviva interrogare `--help` a ogni binario anche con la speculativa
 *   spenta; la variabile invece la legge solo chi la conosce (`common/arg.cpp:787-793`, «1» è vera per `is_truthy`, `:1337`) e un
 *   binario vecchio la ignora. Passa dall'elenco dell'ambiente della politica dei processi, che senza la toglierebbe.
 */
export const AMBIENTE_OFFLINE = Object.freeze({ LLAMA_ARG_OFFLINE: '1' });
const VARIABILE_RAM = 'LLAMA_ARG_CACHE_RAM'; // MiB; `--cache-ram` by environment, because an older engine dies on an unknown flag

/**
 * 12/11/2026 (owner 11/11 23:51, judge v1591): the engine's key goes in its ENVIRONMENT, never on its command line, which every process
 * of the user reads (WMI `Win32_Process.CommandLine`) and which a spawn error carries in `spawnargs`. `LLAMA_API_KEY` is `--api-key`'s
 * own binding (`common/arg.cpp:3550`), as Atomic does (`managed-api-key.ts:37-47`). Measured on b11669 (12/11/2026, CPU build, 5 starts):
 * 401 without the key, 200 with it, the command line without it, no crash (Hermes saw libomp die with a `*_API_KEY` variable,
 * `processes.py:94-99`; same libomp in the Vulkan build). Not the router's key FILE: b11669 opens it as an ANSI string and exits 1 on
 * a non-ASCII profile path (measured, «failed to open file '…\J?rg …'»); the router needs its ASCII-path machinery, these two do not.
 */
export const VARIABILE_CHIAVE = 'LLAMA_API_KEY';

/**
 * 02/11/2026, forma «proiettore nel conto» (OK di CLI, Mobile, Performance, Desktop). Il margine di serie di `--fit` è 1024 MiB per
 * scheda (`common/common.h:490`, b11960); la memoria del proiettore la dice `memoriaDelProiettoreMiB` (`proiettore-visione.mjs`).
 */
export const MARGINE_FIT_DI_SERIE_MIB = 1024;
function datiFile(path) {
  try { const s = statSync(path); return [path, s.size, s.mtimeMs, s.ctimeMs]; }
  catch { return [path, null]; }
}

// Headroom after weights and the fitter's safety margin only suggests a batch. Let the
// upstream fitter price KV and compute buffers at the exact context before committing to it.
function lottoIniziale(libera, bytes, margine) {
  if (libera === null) return [];
  const spazio = bytes > 0 ? libera - Math.ceil(bytes / 2 ** 20) - MARGINE_FIT_DI_SERIE_MIB - margine : 0;
  return ['-b', spazio >= 8192 ? '4096' : '2048', '-ub', spazio >= 4096 ? '2048' : spazio >= 2048 ? '1024' : '512'];
}
export { memoriaDelProiettoreMiB };

/** `llama-fit-params` sta nella stessa cartella di `llama-server`, con la stessa estensione. */
export function percorsoFitter(binaryPath) {
  if (typeof binaryPath !== 'string' || binaryPath.trim() === '') return null;
  const nome = basename(binaryPath);
  const sostituito = nome.replace(/llama-server/iu, 'llama-fit-params');
  if (sostituito === nome) return null;
  return join(dirname(binaryPath), sostituito);
}

export class LlamaServerSupervisorError extends Error {
  constructor(message, code = 'RUNTIME_FAILED') {
    super(message);
    this.name = 'LlamaServerSupervisorError';
    this.code = code;
  }
}

function invalid(message) {
  return new LlamaServerSupervisorError(message, 'RUNTIME_INVALID');
}

async function allocatePort() {
  const server = createServer();
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, LOOPBACK, resolve); });
  const port = server.address().port;
  await new Promise((resolve) => server.close(resolve));
  return port;
}

/*
 * L1-c (20/10/2026): la finestra di un modello `local:` per chi compatta. La fonte dal PREFISSO dell'id, mai dal nome del
 * modello: Ollama e LM Studio non sono il nostro motore (`undefined`, e chi chiama ripiega sul catalogo come prima).
 * Revisione del 20/10 (T3): le soglie si calcolano PRIMA che il motore parta (il motore si accende dentro il giro). Quindi, in
 * ordine: il motore pronto con QUEL modello · la finestra vera vista l'ultima volta che quel modello è stato acceso · e se non
 * si sa ancora niente, una finestra PRUDENTE: la banda più alta che il caricatore dà di riserva. Compattare un po' prima al primo
 * giro costa poco; sforare la finestra vera costa la conversazione (sessione e00ae242). Mai più i 200.000 della finestra ignota.
 */
export const FINESTRA_PRUDENTE = 16_384;

export function finestraDelMotoreLocale(statoFn, modello, { notaFn } = {}) {
  if (typeof modello !== 'string' || !modello.startsWith('local:')) return undefined;
  const id = modello.slice('local:'.length);
  const valida = (n) => Number.isSafeInteger(n) && n > 0;
  let stato = null;
  try { stato = typeof statoFn === 'function' ? statoFn() : null; } catch { stato = null; }
  if (stato?.state === 'ready' && stato.modelId === id && valida(stato.windowTokens)) return stato.windowTokens;
  let nota;
  try { nota = typeof notaFn === 'function' ? notaFn(id) : undefined; } catch { nota = undefined; }
  return valida(nota) ? nota : FINESTRA_PRUDENTE;
}

/*
 * The card that slows down by itself (#26663, form `FORMA-PC-SVEGLIO-E-SCHEDA-LENTA-2026-11-01.md`): the speed of each answer as the engine
 * prints it after every request (`server-context.cpp:765`, «       eval time = %10.2f ms / %5d tokens (%8.2f ms per token, %8.2f tokens per
 * second)»). Generation only, never the prompt line (Performance). Read from the log the supervisor already reads: nothing on the answer's road.
 */
export function tempiDellaRisposta(riga) {
  if (typeof riga !== 'string' || /prompt eval time/u.test(riga)) return null;
  const m = /(?:^|\s)eval time =\s*([\d.]+) ms \/\s*(\d+) tokens \(\s*[\d.]+ ms per token,\s*([\d.]+) tokens per second\)/u.exec(riga);
  if (!m) return null;
  const generati = Number(m[2]);
  const tokenPerSecondo = Number(m[3]);
  const ms = Number(m[1]);
  return Number.isFinite(generati) && Number.isFinite(tokenPerSecondo) ? { generati, tokenPerSecondo, ms } : null;
}

/*
 * Sixth review, B3: with speculative decoding on (ngram-mod, on by default) tokens per second follow the TEXT (123 on new text, 353 when
 * the answer copies the context, measured by the repo bench), so a healthy card could look slow. The engine says how many drafted tokens
 * it accepted (`server-context.cpp:799`, «draft acceptance = %0.5f (%5d accepted / %5d generated), mean len = %5.2f»): each step makes one
 * token plus the accepted ones, so steps per second = (generated − accepted) / time. That follows the card, not the text.
 */
export function bozzeDellaRisposta(riga) {
  const m = typeof riga === 'string' ? /draft acceptance = [\d.]+ \(\s*(\d+) accepted \/\s*(\d+) generated\)/u.exec(riga) : null;
  return m ? { accettate: Number(m[1]) } : null;
}

/** The speed the slow card compares: steps per second when the engine drafted, tokens per second otherwise. */
export function passiAlSecondo({ generati, tokenPerSecondo, ms }, bozze = null) {
  if (!bozze || !(Number.isFinite(ms) && ms > 0)) return tokenPerSecondo;
  const passi = generati - bozze.accettate;
  return passi > 0 ? passi / (ms / 1000) : tokenPerSecondo;
}

export function createLlamaServerSupervisor({
  binaryPath,
  /** 01/11/2026: called with `{ generati, tokenPerSecondo, modelId, finestra }` after every answer of the engine (the slow card). */
  onTempiRisposta = null,
  // R-03: il binario CPU di riserva e la descrizione del motore scelto dal guscio.
  fallbackBinaryPath = null,
  motore: motoreDichiarato = null,
  modelStore = null,
  spawnImpl,
  fetchImpl = fetch,
  portAllocator = allocatePort,
  now = () => new Date(),
  healthTimeoutMs = DEFAULT_TIMEOUT_MS,
  /**
   * Quanti livelli mandare sulla GPU. ⛔ `0` (predefinito) = nessuno, cioè il
   * comportamento di sempre: una build senza backend accetterebbe `-ngl` e lo
   * ignorerebbe in silenzio, facendoci credere di usare una scheda che non
   * stiamo toccando.
   */
  gpuLayers = 0,
  lottoBanco = null, kvBanco = null,
  /** L1 (20/10/2026), quarta revisione D3: dove si ricordano le finestre vere fra un avvio dell'app e l'altro (null = solo in memoria). */
  finestreFile = null,
  pollIntervalMs = DEFAULT_POLL_MS,
  /**
   * ⭐ BC-13 — come si INTERROGA il binario (il suo `--help`, il suo fitter).
   * Iniettabile perché nessun test debba avviare un processo vero, e perché
   * la prova al verso contrario («il binario NON offre la leva») si possa
   * scrivere senza procurarsi un binario vecchio.
   */
  sondaBinario = null,
  // Optional metadata-only observer: no model paths, arguments, output or keys.
  onProbe = null,
  /**
   * ⛔ L'interruttore della speculativa, e il motivo per cui esiste: il
   * difetto aperto ggml-org/llama.cpp#25819 — «server : add stuck-loop escape
   * for ngram-mod (WIP)», aperto il 17/07/2026 e ancora aperto al 12/09/2026
   * — descrive un ciclo che non esce quando la verifica dei candidati
   * fallisce ripetutamente. Sul banco del 12/09 non si è mai presentato (3
   * ripetizioni × 2 compiti × 2 modelli di cache, uscite identiche byte per
   * byte alla riga senza speculativa su 3 domande su 3), ma un difetto
   * aperto a monte si spegne da UN posto, non riscrivendo il codice.
   * `'auto'` = si accende se il binario la offre; `'off'` = mai.
   */
  speculativaNgram = 'auto',
  caricamento = null,
  /**
   * Revisione blocco 4 (A-7, 26/10/2026): quanto aspettare che il processo fermato sia DAVVERO uscito prima di dire «fermo» — sennò il
   * motore nuovo (la finestra che cresce, il cambio di modello) parte mentre il vecchio tiene ancora la sua memoria sulla scheda.
   * Oltre, si prosegue e lo si dice nel registro.
   */
  attesaChiusuraMs = 5_000,
  scheda = null, // A2-1: `creaMemoriaScheda`; senza, nessuna lettura e l'ordine dell'avvio resta quello di sempre
  /**
   * 01/11/2026, «Memoria delle conversazioni» (forma `FORMA-FOTO-E-RIORDINO`, punto 1): la cartella data a llama-server come
   * `--slot-save-path`, dove scrive le foto della scheda (`POST /slots/0?action=save`). Si crea prima dell'avvio: llama.cpp LANCIA se il
   * percorso non è una cartella (Jan, `slots.rs:283-286`, `common/arg.cpp`) e l'avvio intero cadrebbe per una funzione sola.
   * null = nessuna foto, l'avvio di sempre.
   */
  cartellaFoto = null, ramLiberaFn = freemem, // 21/12/2026: the cap of the engine RAM cache follows the free RAM at every opening (`tettoDellaRam`)
  /* F8 L1: the GPU-layers warning and the idle sleep, both off until the live measure (`stratiSullaScheda`, `SONNO_A_RIPOSO_S`) */
  avvisoStrati = process.env.TALOS_MOTORE_STRATI === '1',
  sonnoARiposoSecondi = process.env.TALOS_MOTORE_SONNO === '1' ? SONNO_A_RIPOSO_S : 0,
  /* il registro del server: `emitLog` non ha lettori lì (revisione 2, M9) */
  registro = (testo) => { try { process.stderr.write(testo); } catch { /* no log, the opening goes on */ } },
} = {}) {
  if (typeof binaryPath !== 'string' || binaryPath.trim() === '') throw new LlamaServerSupervisorError('binaryPath is required', 'RUNTIME_MISCONFIGURED');
  if (fallbackBinaryPath !== null && (typeof fallbackBinaryPath !== 'string' || fallbackBinaryPath.trim() === '')) throw new LlamaServerSupervisorError('fallbackBinaryPath must be a non-empty string', 'RUNTIME_MISCONFIGURED');
  const processPolicy = createProcessPolicy({ allowedExecutables: [binaryPath, ...(fallbackBinaryPath ? [fallbackBinaryPath] : [])], spawnFn: spawnImpl,
    envAllowlist: [...DEFAULT_ENV_ALLOWLIST, ...Object.keys(AMBIENTE_OFFLINE), VARIABILE_CHIAVE, VARIABILE_RAM] }); // A2-4, A-5: l'offline; la chiave (12/11)
  const probeBinary = sondaBinario ?? createLlamaBinaryProbe({ onObservation: onProbe });
  if (typeof probeBinary !== 'function') throw new LlamaServerSupervisorError('sondaBinario must be a function', 'RUNTIME_MISCONFIGURED');
  let pendingStart = null;
  let stopPromise = null;
  let current = null;
  let processiAvviati = 0; // 01/11/2026: every spawn starts with an empty slot; the snapshot driver compares this number
  let state = 'unavailable';
  const listeners = new Set();
  /* Le risposte del binario non cambiano fra un avvio e l'altro: si pagano
   * una volta sola. Il fitter dipende anche dal modello e dal contesto.
   * R-03: si ricordano PER BINARIO — la riserva CPU non offre le stesse cose. */
  const aiutoPerBinario = new Map();
  const leveMemorizzate = new Map();
  let ultimaLibera;
  /* L1-c, revisione del 20/10 (T3): la finestra VERA di ogni modello già acceso in questo processo. Le soglie della compattazione
     si calcolano prima che il motore parta: per un modello visto si usa questa, senza aspettare che sia di nuovo pronto. */
  const finestreViste = new Map();
  /* Quarta revisione (D3): in sola memoria, dopo ogni riavvio dell'app il primo giro di una sessione lunga usava la finestra
     prudente (16.384) e compattava per nulla un LFM2.5 che ne ha 65.536. Si ricordano su un file piccolo, letto qui e scritto in
     modo atomico (temporaneo, poi rename); un file rotto o illeggibile vale «non lo so», mai un errore d'avvio. */
  const leggiFinestreSalvate = () => {
    const lette = new Map();
    if (typeof finestreFile !== 'string' || !finestreFile) return lette;
    try {
      const salvate = JSON.parse(readFileSync(finestreFile, 'utf8'));
      if (salvate && typeof salvate === 'object' && !Array.isArray(salvate)) {
        for (const [id, n] of Object.entries(salvate)) if (Number.isSafeInteger(n) && n > 0) lette.set(id, n);
      }
    } catch { /* nessun file o file rotto: si parte senza */ }
    return lette;
  };
  for (const [id, n] of leggiFinestreSalvate()) finestreViste.set(id, n);
  const ricordaFinestra = (modelId, finestra) => {
    if (finestreViste.get(modelId) === finestra) return;
    finestreViste.set(modelId, finestra);
    if (typeof finestreFile !== 'string' || !finestreFile) return;
    try {
      /* Quinta revisione (V4): l'app installata e il 4174 possono condividere la cartella dati. Si rilegge e si FONDE prima di
         scrivere: ognuno aggiunge la sua voce, nessuno cancella quelle dell'altro. */
      const unite = leggiFinestreSalvate();
      unite.set(modelId, finestra);
      mkdirSync(dirname(finestreFile), { recursive: true });
      const temporaneo = `${finestreFile}.${process.pid}.tmp`;
      writeFileSync(temporaneo, JSON.stringify(Object.fromEntries(unite)));
      renameSync(temporaneo, finestreFile);
    } catch { /* non scritto: resta in memoria per questo processo */ }
  };
  const motoreIniziale = Object.freeze({
    variante: motoreDichiarato?.variante ?? (/vulkan/iu.test(basename(binaryPath)) ? 'vulkan' : 'cpu'),
    dispositivi: Array.isArray(motoreDichiarato?.dispositivi) ? [...motoreDichiarato.dispositivi] : [],
  });
  let motore = { variante: motoreIniziale.variante, dispositivi: [...motoreIniziale.dispositivi], ripiego: null, proposta: null };

  function cancelled() {
    return new LlamaServerSupervisorError('runtime start cancelled', 'RUNTIME_START_CANCELLED');
  }

  function checkStart(operation) {
    /* Router mode (27/10/2026): the router supervisor asks for today's per-model choices with its OWN operation (its own stop and
       cancellation), which is never this supervisor's `pendingStart`. Only that caller passes `check`; every start of this supervisor
       goes on as before. */
    if (typeof operation.check === 'function') { operation.check(); return; }
    if (pendingStart !== operation || operation.controller.signal.aborted) throw cancelled();
  }

  async function unlock(operation) {
    if (!operation?.locked) return;
    operation.locked = false;
    await Promise.resolve().then(() => modelStore.unlock(operation.modelId)).catch(() => {});
  }

  async function aiutoDelBinario(binario, operation) {
    const chiave = JSON.stringify(datiFile(binario));
    if (!aiutoPerBinario.has(chiave)) {
      const help = await probeBinary(binario, ['--help'], 10_000, { signal: operation.controller.signal });
      checkStart(operation); // A cancelled observation must never populate the cache.
      aiutoPerBinario.set(chiave, help);
    }
    return aiutoPerBinario.get(chiave) ?? '';
  }

  async function speculativaDisponibile(binario, operation) {
    checkStart(operation);
    if (speculativaNgram === 'off') return false;
    return supportaSpeculativaNgram(await aiutoDelBinario(binario, operation));
  }

  /*
   * A-6, revisione blocco 5: il motore fermato da `stop()` e non ancora uscito. `stop()` non lo aspetta più — allo spegnimento dell'app
   * `server.mjs` ferma i motori PRIMA del flush del registro, e il guscio uccide il server 5 s dopo l'avviso (`desktop/main.mjs:188`):
   * un'attesa qui poteva mangiarsi le ultime scritture della conversazione. Lo aspetta invece il prossimo `start()`, perché il motore
   * nuovo non parta con la memoria della scheda ancora presa dal vecchio (A-7).
   */
  let fermatoNonUscito = null;

  /** A-7: il processo di `entry` è uscito (vero) o l'attesa è scaduta (falso). */
  function aspettaChiusura(entry) {
    if (!entry?.child || entry.closed || typeof entry.child.once !== 'function') return Promise.resolve(true);
    return new Promise((risolvi) => {
      const scaduta = setTimeout(() => {
        emitLog('stderr', `[talos] the stopped engine has not exited after ${attesaChiusuraMs} ms: going on\n`);
        risolvi(false);
      }, attesaChiusuraMs);
      scaduta.unref?.();
      entry.child.once('close', () => { clearTimeout(scaduta); risolvi(true); });
    });
  }

  /** Revisione blocco 4 (A-2): il modello è a esperti (MoE)? Dall'intestazione GGUF; se non si legge, no (strada di sempre). */
  async function modelloAEsperti(modelPath) {
    try {
      const intestazione = await readGgufHeader(modelPath);
      return Number.isSafeInteger(intestazione?.expertCount) && intestazione.expertCount > 1;
    } catch { return false; }
  }

  /**
   * ⛔ Si chiede al fitter SOLO quando stiamo davvero offloadando: su una
   * build senza backend la domanda «ci sta nella scheda?» non ha oggetto, e
   * nessuno dei due argomenti verrebbe passato comunque.
   */
  async function leveVelocita(binario, modelPath, contextLength, operation, margineProiettoreMiB = 0) {
    checkStart(operation);
    const fitter = percorsoFitter(binario);
    const misura = scheda?.liberaMiB?.();
    const libera = Number.isSafeInteger(misura) && misura >= 0 ? misura : null;
    if (libera !== ultimaLibera || (scheda && libera === null)) leveMemorizzate.clear();
    ultimaLibera = libera;
    const modello = datiFile(modelPath);
    let lotto = lottoBanco ? ['-b', String(lottoBanco[0]), '-ub', String(lottoBanco[1])] : lottoIniziale(libera, modello[1], margineProiettoreMiB);
    const chiave = JSON.stringify([datiFile(binario), fitter && datiFile(fitter), modello, contextLength, margineProiettoreMiB, libera, lotto, kvBanco]);
    if (leveMemorizzate.has(chiave)) return leveMemorizzate.get(chiave);
    /* 02/11/2026, forma «proiettore nel conto»: il server aggiunge la memoria del proiettore al margine di --fit
       (`tools/server/server-context.cpp:1271-1286`, b11960), la sonda non lo conosce (`tools/fit-params/fit-params.cpp:34-35`): le si dà
       lo stesso margine. Senza proiettore gli argomenti restano quelli di prima. */
    const contesto = [
      ...(Number.isInteger(contextLength) && contextLength > 0 ? ['-c', String(contextLength)] : []),
      ...(margineProiettoreMiB > 0 ? ['--fit-target', String(MARGINE_FIT_DI_SERIE_MIB + margineProiettoreMiB)] : []),
    ];
    let kv = { tipo: 'q8_0', perche: 'the binary fitter was not found: staying on the previous quantized KV' };
    if (fitter) {
      const sonda = async tipo => {
        const cache = tipo === 'f16' ? [] : ['-ctk', tipo, '-ctv', tipo];
        const out = await probeBinary(fitter, ['-m', modelPath, ...contesto, ...lotto, '-fa', '1', ...cache], 30_000, { signal: operation.controller.signal });
        checkStart(operation);
        return leggiNglDalFitter(out);
      };
      const iniziale = lotto;
      let conF16 = kvBanco === 'q8_0' ? null : await sonda('f16');
      if (!lottoBanco && lotto.length && lotto[3] !== '512' && conF16 !== 'tutto') {
        lotto = ['-b', '2048', '-ub', '512'];
        conF16 = await sonda('f16');
      }
      let conQ8 = null;
      if (conF16 !== 'tutto' && kvBanco !== 'f16') {
        const ridotto = lotto;
        lotto = iniziale;
        conQ8 = await sonda('q8_0');
        if (conQ8 !== 'tutto' && ridotto !== iniziale) {
          lotto = ridotto;
          conQ8 = await sonda('q8_0');
        }
      }
      kv = decidiTipoKvCache({ nglConF16: conF16, nglConQ8: conQ8 });
      if (kvBanco) kv = { tipo: kvBanco, perche: 'benchmark', tuttoSullaScheda: (kvBanco === 'f16' ? conF16 : conQ8) === 'tutto' };
      else if (conF16 === null && conQ8 === 'tutto' && libera !== null) kv.tuttoSullaScheda = true;
    }
    const leve = { kv, lotto, libera, speculativa: await speculativaDisponibile(binario, operation) };
    checkStart(operation);
    if (!scheda || kv.tuttoSullaScheda !== undefined) leveMemorizzate.set(chiave, leve);
    return leve;
  }

  /** A2-1: mentre si aspetta la scheda il processo non c'è ancora: lo stato dice lo stesso quale modello sta arrivando. */
  function fotoLiberazione() {
    if (!scheda?.liberando()) return {};
    return { fase: 'freeing', modelId: pendingStart?.modelId ?? null, ...(pendingStart?.startedAt ? { startedAt: pendingStart.startedAt } : {}) };
  }

  function status() {
    // R-03: `motore` esce sempre (anche a riposo o dopo un guasto): variante, dispositivi,
    // l'eventuale ripiego avvenuto in questo caricamento e la proposta per la persona.
    const fotoMotore = { variante: motore.variante, dispositivi: [...motore.dispositivi], ripiego: motore.ripiego ? { ...motore.ripiego } : null, proposta: motore.proposta ? { ...motore.proposta } : null };
    if (!current) return { state, runtimeId: 'llama.cpp', motore: fotoMotore, ...fotoLiberazione(), observedAt: now().toISOString() };
    return {
      state: current.state,
      runtimeId: 'llama.cpp',
      motore: fotoMotore,
      port: current.port,
      baseUrl: current.baseUrl,
      /*
       * ⛔ 02/9 — QUALE modello è caricato, non solo CHE ce n'è uno.
       * `current.modelId` era già tracciato dall'avvio (è lo stesso valore
       * che finisce in `--alias`), ma non usciva da qui: chi chiedeva lo
       * stato sapeva che un runtime era pronto e non di chi fosse. Da lì
       * nasceva il difetto curato in `local-runtime-probe.mjs` — l'`n_ctx`
       * del modello caricato attribuito a QUALUNQUE modello ispezionato.
       */
      modelId: current.modelId ?? null,
      ...(current.state === 'loading' ? { startedAt: current.startedAt } : {}), // 01/11/2026: the seconds of a load survive a page reload
      ...(Number.isSafeInteger(current.windowTokens) ? { windowTokens: current.windowTokens } : {}), // L1-c: la finestra vera, se letta
      /* 01/11/2026, «Memoria delle conversazioni»: se questo processo salva foto, e quale processo è (ogni avvio ha una scheda vuota) */
      fotoAttive: Boolean(current.cartellaFoto), ramDellaCache: current.ramDellaCache ?? null, // bytes: the cap this process was opened with
      processo: current.numeroProcesso ?? null,
      firmaScheda: current.firmaScheda ?? null, // l'impronta di come questo processo tiene la scheda (identità delle foto)
      ...(current.parametriLocali ? { parametriLocali: { ...current.parametriLocali } } : {}),
      ...(current.ragionamentoDisponibile ? { ragionamentoDisponibile: true } : {}),
      ...(current.anticipo ? { anticipo: current.anticipo } : {}),
      ...(current.firmaMigrazione ? { firmaMigrazione: current.firmaMigrazione } : {}),
      ...(typeof current.vede === 'boolean' ? { vede: current.vede } : {}), // vista locale: letto da `/props`, solo se il motore lo dice
      /* 02/11/2026: il proiettore passato a questo processo, e perché un proiettore del modello NON è stato passato (mai di nascosto) */
      ...(current.proiettore ? { proiettore: current.proiettore } : {}),
      ...(current.operation?.vistaSenza ? { vistaSenza: current.operation.vistaSenza } : {}),
      /* F8 L1, behind TALOS_MOTORE_STRATI (only then the load line is read): the layers on the card, and the warning when a model asked
         whole did not fit */
      ...(current.strati ? { stratiSullaScheda: { ...current.strati } } : {}),
      ...(current.strati && current.stratiDaAvvisare ? { avvisoStrati: { ...current.strati } } : {}),
      observedAt: now().toISOString(),
    };
  }

  function emitLog(stream, chunk) {
    const text = Buffer.isBuffer(chunk) ? chunk.toString('utf8') : String(chunk);
    for (const listener of listeners) {
      try { listener({ stream, text }); } catch { /* observer failure must not affect the process */ }
    }
  }

  /*
   * F8 L1 (round 2, review point 1): the load line is read as it arrives; the warning is for the road where TALOS does NOT pass `-ngl`
   * and `--fit` decides (a MoE that does not fit whole at this window, `sceltePerIlModello`). With `-ngl` given llama.cpp always prints
   * min(ngl, n+1)/(n+1) (`src/llama-model.cpp:2113-2125`) and the fitter steps aside («n_gpu_layers already set by user», `common/fit.cpp:
   * 550-551`): there the line can never be partial. Under `--fit` the experts moved to the processor still count as layers on the card
   * (`fit.cpp:634-652`, `n_part` inside `n_layer`), so fewer than all means whole layers on the processor: Atomic's case
   * (`partial-offload.ts:1-9`, `decidePartialOffloadShrink` :60-70). The CPU road has no card at all.
   */
  function leggiStrati(entry, riga) {
    const strati = stratiSullaScheda(riga);
    if (!strati) return;
    entry.strati = strati;
    entry.stratiDaAvvisare = entry.decideFit === true && strati.sulla < strati.totali;
    if (entry.stratiDaAvvisare) emitLog('stderr', `[talos] GPU layers: ${strati.sulla} of ${strati.totali} on the card, chosen by --fit: even with the experts on the processor the model does not fit whole, it answers slower than it could\n`);
  }

  function attachProcess(entry) {
    const onClose = () => {
      // R-03: l'ultima riga senza a-capo (il motore muore a metà frase) si tiene lo stesso.
      if (entry.residuoStderr && entry.residuoStderr.trim() !== '') {
        entry.ultimeRighe.push(entry.residuoStderr.trim());
        if (entry.ultimeRighe.length > 12) entry.ultimeRighe.shift();
      }
      entry.residuoStderr = '';
      entry.closed = true;
      if (entry.ultimeRighe.some(r => FIRME_MEMORIA.some(f => r.includes(f)))) leveMemorizzate.clear();
      if (current === entry && entry.state !== 'stopping') {
        entry.state = 'failed';
        state = 'failed';
      }
    };
    const onError = (error) => {
      entry.failure = error;
      entry.state = 'failed';
      if (current === entry) state = 'failed';
    };
    entry.child.once('close', onClose);
    entry.child.once('error', onError);
    /* the slow card: the engine's timing line, whichever stream carries it; a broken listener never touches the engine */
    /* the timing line is held until the engine says whether it drafted (the draft line comes after it, in the same block) or 300 ms pass */
    const consegna = () => {
      const t = entry.tempiInAttesa;
      entry.tempiInAttesa = null;
      if (entry.timerTempi) { clearTimeout(entry.timerTempi); entry.timerTempi = null; }
      if (!t) return;
      try {
        onTempiRisposta({ generati: t.generati, tokenPerSecondo: passiAlSecondo(t, t.bozze), passi: Boolean(t.bozze), modelId: entry.modelId ?? null,
          finestra: entry.windowTokens ?? null, scheda: entry.memoriaDispositivo?.nome ?? null });
      } catch { /* a help, never a stop */ }
    };
    const tempiDiRiga = (riga) => {
      if (typeof onTempiRisposta !== 'function') return;
      const tempi = tempiDellaRisposta(riga);
      if (tempi) {
        consegna(); // a previous answer still waiting goes first
        entry.tempiInAttesa = tempi;
        entry.timerTempi = setTimeout(consegna, 300);
        entry.timerTempi.unref?.();
        return;
      }
      const bozze = bozzeDellaRisposta(riga);
      if (bozze && entry.tempiInAttesa) { entry.tempiInAttesa.bozze = bozze; consegna(); }
    };
    entry.child.stdout?.on('data', (chunk) => {
      if (typeof onTempiRisposta === 'function') {
        entry.residuoStdout = (entry.residuoStdout ?? '') + (Buffer.isBuffer(chunk) ? chunk.toString('utf8') : String(chunk));
        const righe = entry.residuoStdout.split('\n');
        entry.residuoStdout = righe.pop().slice(-4096);
        for (const riga of righe) tempiDiRiga(riga);
      }
      emitLog('stdout', chunk);
    });
    entry.child.stderr?.on('data', (chunk) => {
      /*
       * ⛔ BC-13 — le ultime righe si TENGONO, non solo si trasmettono. Sono
       * l'unica cosa che spiega perché un motore non è partito, e finora
       * uscivano solo verso chi si era iscritto ai log: chi riceveva
       * l'eccezione leggeva «timeout» e andava a cercare un guasto che non
       * c'era.
       */
      const testo = Buffer.isBuffer(chunk) ? chunk.toString('utf8') : String(chunk);
      /*
       * ⛔ R-03, 13/09 — i pezzi arrivano SPEZZATI («No d» + «evices found.»): una
       * riga si chiude solo all'a-capo, altrimenti la firma del guasto non si
       * riconosce. Il residuo senza a-capo si tiene fino al prossimo pezzo o alla
       * chiusura del processo (vedi onClose).
       */
      entry.residuoStderr = (entry.residuoStderr ?? '') + testo;
      const parti = entry.residuoStderr.split('\n');
      entry.residuoStderr = parti.pop();
      for (const riga of parti) {
        if (riga.trim() === '') continue;
        // 25/09/2026 sera: la memoria della scheda come la misura il motore all'avvio, per dirla se il modello non ci sta
        if (!entry.memoriaDispositivo) entry.memoriaDispositivo = memoriaDelDispositivo(riga);
        if (avvisoStrati) leggiStrati(entry, riga);
        tempiDiRiga(riga); if (riga.includes('cache size limit reduced')) entry.ramDellaCache = 0; // no memory left on the PC: this process keeps no more states (`server-slot-sched.cpp:142`)
        entry.ultimeRighe.push(riga.trim());
        if (entry.ultimeRighe.length > 12) entry.ultimeRighe.shift();
      }
      emitLog('stderr', chunk);
    });
  }

  /** The HTTP status of a request WITHOUT the key (`/v1/models`, not public in llama-server), or null if it did not get through. */
  async function statoSenzaChiave(entry, operation) {
    try {
      const risposta = await fetchImpl(`${entry.baseUrl}/v1/models`, { headers: { Accept: 'application/json' },
        signal: AbortSignal.any([operation.controller.signal, AbortSignal.timeout(3_000)]) });
      try { await risposta?.body?.cancel?.(); } catch { /* nothing to free */ }
      return Number(risposta?.status) || 0;
    } catch {
      return null;
    }
  }

  async function health({ signal } = {}) {
    const entry = current;
    if (!entry?.child) return { ok: false, status: 0, code: 'RUNTIME_UNREACHABLE' };
    try {
      const response = await fetchImpl(`${entry.baseUrl}/health`, {
        headers: { Accept: 'application/json', Authorization: `Bearer ${entry.apiKey}` },
        ...(signal ? { signal } : {}),
      });
      return { ok: response.ok, status: response.status };
    } catch {
      return { ok: false, status: 0, code: 'RUNTIME_UNREACHABLE' };
    }
  }

  /*
   * L1-c del motore locale (owner 20/10/2026): la finestra VERA del motore appena pronto. Senza `-c`, `--fit` (acceso di serie in
   * b10517) la stringe finché tutto sta nella scheda: sulla RX 9070 XT dell'owner LFM2.5 da 128K esce a 16.384. Chi compatta non
   * lo sapeva e usava la soglia della finestra «ignota», 200.000 (sessione e00ae242: overflow, riassunto d'emergenza, errore).
   * Una sola lettura, entro 3 s, «se riesce»: un `/props` che manca o dice un numero non valido lascia la finestra IGNOTA come
   * prima (null), mai inventata, e non cambia l'esito dell'avvio.
   */
  async function finestraLetta(entry, operation) {
    try {
      const risposta = await fetchImpl(`${entry.baseUrl}/props`, {
        headers: { Accept: 'application/json', Authorization: `Bearer ${entry.apiKey}` },
        signal: AbortSignal.any([operation.controller.signal, AbortSignal.timeout(3_000)]),
      });
      if (!risposta?.ok || typeof risposta.json !== 'function') return null;
      const props = await risposta.json();
      entry.ragionamentoDisponibile = templateConRagionamento(props, entry.budgetDisponibile);
      // Migration is calibrated separately on the exact text model, binary, template and launch options.
      // Never publish the path or template. Ordinary snapshots continue to require firmaScheda.
      if (entry.baseMigrazione && props?.total_slots === 1 && props.build_info && props.chat_template && !props.modalities?.vision) {
        entry.firmaMigrazione = createHash('sha256').update(JSON.stringify([entry.baseMigrazione, props.build_info,
          props.chat_template, props.chat_template_tool_use, motore.variante, motore.dispositivi])).digest('hex');
      }
      /* 01/11/2026, vista locale (forma, punto 5; Performance e Mobile): dalla stessa lettura, se questo processo VEDE le immagini
         (`modalities.vision`, misurato su b11960: true col proiettore). Un campo che manca resta ignoto (null), mai false. */
      const vista = props?.modalities?.vision;
      entry.vede = typeof vista === 'boolean' ? vista : null;
      const nCtx = props?.default_generation_settings?.n_ctx;
      return Number.isSafeInteger(nCtx) && nCtx > 0 ? nCtx : null;
    } catch {
      return null;
    }
  }

  // Internal authenticated transport. The bearer token never leaves this
  // module through status() or logs; runtimes receive only this capability.
  async function request(path, options = {}) {
    if (typeof path !== 'string' || !path.startsWith('/') || path.includes('://')) {
      throw invalid('runtime request path must be relative');
    }
    if (!current || current.state !== 'ready') throw new LlamaServerSupervisorError('runtime is not ready', 'RUNTIME_NOT_READY');
    const headers = new Headers(options.headers ?? {});
    if (!headers.has('Accept')) headers.set('Accept', 'application/json');
    headers.set('Authorization', `Bearer ${current.apiKey}`);
    return fetchImpl(`${current.baseUrl}${path}`, { ...options, headers });
  }

  /**
   * @param {{modelId?: string, modelPath: string, port?: number, contextLength?: number}} opzioni
   *   `contextLength` — ⛔ QUANTI TOKEN chiedere al motore. Vedi il commento
   *   sopra `-c` più sotto: senza, llama.cpp prova ad allocare il contesto
   *   ADDESTRATO, e su un modello grande non ci sta in nessuna macchina.
   */
  /*
   * ⭐⭐⭐ R-03, 13/09/2026 — IL MOTORE SI SCEGLIE DALLA MACCHINA, E SE LA SCHEDA
   * NON C'È SI RIPIEGA SUL PROCESSORE.
   *
   * Il guscio sceglie la build Vulkan solo se `--list-devices` elenca un
   * dispositivo (`desktop/runtime.mjs`), ma una scheda può mancare o sparire
   * DOPO: driver assente («ggml_vulkan: No devices found», «ErrorIncompatibleDriver»)
   * o dispositivo perso («vk::DeviceLostError», «ErrorDeviceLost»). In quei due
   * casi, e solo in quelli, il caricamento riparte UNA volta sul binario CPU di
   * riserva (`fallbackBinaryPath`, `-ngl 0 --device none`, senza KV quantizzata né
   * speculativa se quel binario non la offre), e lo stato lo dice:
   * `motore.ripiego = { da, a, motivo }`.
   *
   * ⛔ NON si ripiega su «ErrorOutOfDeviceMemory»: la scheda c'è, è il modello che
   * non entra (llama.cpp #15054, #5848, #9271, letti il 13/09/2026); sul
   * processore girerebbe ma lentissimo, e la scelta spetta alla persona:
   * `motore.proposta = { a: 'cpu', motivo }`. Né su un errore generico (file GGUF
   * rotto, argomento sconosciuto): cambiare binario non lo curerebbe.
   * ⛔ Un processo morto DOPO essere diventato pronto non riparte da solo (come
   * prima); il prossimo `start()` ritenta sempre dal binario scelto dal guscio.
   * Firme prese da ggml-vulkan.cpp al pin b10517 (elenco chiuso: un regex largo
   * scambierebbe un avviso per un guasto). Fonti nel rapporto R-03.
   */
  const FIRME_RIPIEGO = Object.freeze([
    { classe: 'driver', motivo: 'the graphics card is not available (Vulkan driver missing or incompatible)', firme: ['ggml_vulkan: No devices found', 'ErrorIncompatibleDriver', 'ErrorInitializationFailed', 'ErrorLayerNotPresent'] },
    { classe: 'perso', motivo: 'the graphics card no longer responds (device lost)', firme: ['DeviceLostError', 'ErrorDeviceLost', 'device lost'] },
  ]);
  const FIRME_MEMORIA = Object.freeze(['ErrorOutOfDeviceMemory', 'ErrorOutOfHostMemory']);

  function classificaGuastoVulkan(righe) {
    const testo = righe.join('\n');
    for (const f of FIRME_RIPIEGO) if (f.firme.some(s => testo.includes(s))) return { classe: f.classe, motivo: f.motivo };
    if (FIRME_MEMORIA.some(s => testo.includes(s))) return { classe: 'memoria', motivo: 'the graphics card memory is not enough for this model with this context' };
    return null;
  }

  function nuovoMotore(variante) {
    return { variante, dispositivi: variante === motoreIniziale.variante ? [...motoreIniziale.dispositivi] : [], ripiego: null, proposta: null };
  }

  /*
   * Router mode (27/10/2026): today's per-model choices, in ONE place. `lanciaProcesso` uses them for its own process, and the router
   * supervisor (`llama-router-supervisor.mjs`) uses the very same function for the model's section of the preset — the brief's «the
   * same functions reused». Nothing changed in the choices: this is the body that sat inline in `lanciaProcesso` until today.
   */
  async function sceltePerIlModello({ modelPath, contextLength, finestraDiRiserva, binario, ngl, operation, margineProiettoreMiB = 0 }) {
    const conOffload = Number.isInteger(ngl) && ngl > 0;
    /*
     * ⛔ Le domande al binario si fanno PRIMA di accenderlo, e il loro esito
     * si dice ad alta voce: una leva che si accende in silenzio è una leva
     * che nessuno può smentire. Misurato 12/09: il fitter risponde in 0,34 s
     * su un modello da 2,3 GB e in 3,9 s su uno da 15,3 GB; `--help` in
     * meno di 0,3 s; e si pagano una volta sola per (binario, modello, contesto).
     */
    /* L1-d (owner 20/10/2026): chi carica senza dire la finestra ne riceve una di serie, il pavimento di Hermes (vedi
       `finestraDiSerie`). Solo sulla strada con la scheda, dove l'avvio aspetta già il fitter: nessun `await` nuovo altrove. */
    let finestraScelta = conOffload && !(Number.isInteger(contextLength) && contextLength > 0) ? await finestraDiSerie(modelPath) : null;
    checkStart(operation);
    /* Quarta revisione (D2): la finestra di serie vale solo se è PIÙ GRANDE della riserva. Un modello addestrato sotto la riserva
       (meno di 8.192, per esempio) ha sempre avuto la banda del caricatore: dargli meno sarebbe una regressione. */
    if (finestraScelta && Number.isInteger(finestraDiRiserva) && finestraScelta.finestra <= finestraDiRiserva) finestraScelta = null;
    // Revisione del 20/10 (T1): sulla scheda il caricatore non decide più la finestra, la dà come RISERVA (la sua banda di sempre)
    let finestra = finestraScelta?.finestra ?? contextLength ?? finestraDiRiserva;
    let leve = conOffload
      ? await leveVelocita(binario, modelPath, finestra, operation, margineProiettoreMiB)
      : { kv: { tipo: 'q8_0', perche: 'no offload to the device: the KV cache is not part of the choice' }, speculativa: await speculativaDisponibile(binario, operation) };
    checkStart(operation);
    /*
     * Tre strade, e il fitter decide quale (misure del 20/10 e del 03/09):
     *   · alla finestra di serie ci sta TUTTO ⇒ `-c` e `-ngl 99` (155 t/s su LFM2.5, la riga più veloce misurata);
     *   · un MoE che non ci sta ⇒ `-c` e decide `--fit`, che sposta pesi degli esperti sulla CPU (145 t/s): decisione owner del
     *     15/10 «--fit al posto di -ngl 99» per i MoE, come Hermes (`context_policy.py:266-276, 282`);
     *   · un modello DENSO che non ci sta, o un fitter che non risponde ⇒ come prima: la finestra di RISERVA del caricatore (la
     *     sua banda misurata, fino a 16.384) e `-ngl 99`. Il 03/09 un 27B denso fuori dalla scheda andava a 13,28 t/s con
     *     `-ngl 99` e a 11,12 lasciando decidere a llama.cpp, che scendeva a 4.096 token.
     */
    let ngl99 = conOffload;
    if (finestraScelta && leve.kv.tuttoSullaScheda !== true) {
      if (finestraScelta.moe && leve.kv.tuttoSullaScheda === false) {
        ngl99 = false;
      } else {
        finestraScelta = null;
        finestra = contextLength ?? finestraDiRiserva;
        leve = await leveVelocita(binario, modelPath, finestra, operation, margineProiettoreMiB);
        checkStart(operation);
      }
    }
    /*
     * ⛔ Revisione blocco 4 (A-2, 26/10/2026): una finestra DETTA (la finestra che cresce, quella ricordata, il ritorno a prima) seguiva
     *   sempre `-ngl 99`. Sul MoE dell'owner (LFM2.5-24B sulla RX 9070 XT) la finestra di serie parte con `--fit`, che sposta esperti
     *   sulla CPU; la stessa finestra detta, con `-ngl 99`, non entrava — e nemmeno il «ritorno a prima», che lasciava il motore SPENTO.
     *   ⇒ La stessa regola della finestra di serie: un MoE che a QUESTA finestra non sta tutto sulla scheda lascia decidere `--fit`.
     *   llama.cpp tiene la finestra detta («context size set by user … no change») e sposta i pesi (`common/fit.cpp:455`, b11669+).
     *   Un modello denso resta com'era (`-ngl 99`, misura del 03/09).
     */
    if (!finestraScelta && conOffload && Number.isInteger(contextLength) && contextLength > 0 && leve.kv.tuttoSullaScheda === false
      && await modelloAEsperti(modelPath)) {
      checkStart(operation);
      ngl99 = false;
    }
    // At a measured pressure even a dense model can spill. Do not force full residency or
    // --load-mode none when the fitter could not establish that it fits.
    if (conOffload && leve.libera !== null && leve.kv.tuttoSullaScheda !== true) ngl99 = false;
    const aiuto = aiutoPerBinario.get(JSON.stringify(datiFile(binario))) ?? '';
    const specifici = argomentiAnticipo(operation.anticipo, leve.speculativa, aiuto);
    // Keep workload hints outside the memoized fit, including for a CPU fallback.
    const budgetDisponibile = speculativaNgram === 'off' ? null : /--reasoning-budget(?:\s|$)/u.test(aiuto);
    const anticipo = !specifici.length ? 'spento' : specifici.length === 2 ? 'auto' : operation.anticipo;
    return { conOffload, finestraScelta, finestra, ngl99, budgetDisponibile, anticipo,
      leve: { ...leve, specifici, spentaPerCompito: operation.anticipo === 'spento', speculativa: specifici.length > 0 } };
  }

  /** The lines that declare the choices, in today's order (they used to be emitted inline in `lanciaProcesso`). */
  function righeDelleScelte({ conOffload, finestraScelta, leve, ngl99 }, binario, m = motore) {
    const righe = [];
    if (finestraScelta) righe.push(`[talos] context window ${finestraScelta.finestra} — ${finestraScelta.perche}\n`);
    if (conOffload && !ngl99) righe.push('[talos] GPU layers: chosen by --fit (full residency not confirmed at this window)\n');
    if (leve.lotto?.length) righe.push(`[talos] free GPU memory ${leve.libera} MiB, ${leve.lotto.join(' ')}\n`);
    righe.push(`[talos] engine ${m.variante}${m.ripiego ? ` (fallback from ${m.ripiego.da})` : ''}: ${binario}\n`);
    righe.push(`[talos] KV cache ${leve.kv.tipo} — ${leve.kv.perche}\n`);
    const anticipo = leve.speculativa ? 'on (' + leve.specifici.join(' ') + ')' : leve.spentaPerCompito ? 'off for this task' : 'not offered by this binary';
    righe.push(`[talos] n-gram speculative decoding: ${anticipo}\n`);
    return righe;
  }

  /** The per-model arguments, in today's order and with today's comments: from `-c` to `-np 1`. */
  function argomentiDelModello({ finestra, conOffload, ngl99, leve }, ngl, m = motore) {
    return [
      /*
       * ⛔⛔⛔ 03/9 — QUI NON PASSAVAMO MAI `-c`, e il 27B dell'owner non
       * partiva: senza `-c` llama.cpp alloca il contesto ADDESTRATO del modello
       * (262.144 token per quel file). Misurato: lo stesso file con `-c 2048`
       * dice «model loaded / listening» in 13 secondi. Storia intera nel
       * commit c89dc763 e seguenti.
       */
      ...(Number.isInteger(finestra) && finestra > 0 ? ['-c', String(finestra)] : []),
      /*
       * ⭐⭐⭐ 03/9 — LA GPU: `-ngl 99` esplicito (misurato meglio di `auto` su
       * RX 9070 XT, banco A/B del 03/9: 13,28 contro 11,12 tok/s). Solo se il
       * binario ha davvero un backend. R-03: sul binario di RISERVA si dichiara
       * `-ngl 0 --device none` (llama.cpp b10517, common/arg.cpp: «none = don't
       * use»), così un ripiego non tenta mai un offload silenzioso.
       */
      ...(conOffload ? (ngl99 ? ['-ngl', String(ngl)] : []) : (m.ripiego ? ['-ngl', '0', '--device', 'none'] : [])),
      /*
       * Owner 01/11/2026, «Riparto senza la copia in RAM»: il banco del 01/11 si è fermato con 17,7 GB del modello nella memoria del PC e 2,1 GB liberi. Di serie il motore
       * mappa il file: con `-ngl` esplicito tutti gli strati sono chiesti alla scheda e quella copia non serve a generare, anche se il fitter dice che qualcuno non ci sta. Non vale
       * con `--fit`, dove una parte lavora sul processore e la usa. La condizione non si stringe: il modello che ha fatto nascere questa cura è proprio uno di quelli (quarta revisione, M11).
       * Ollama la toglie da solo su Windows con CUDA e sotto pressione di memoria (`server/sched.go:1181`, `:1251`). Spenta finché il banco non la promuove.
       */
      ...(conOffload && ngl99 && caricamento ? ['--load-mode', caricamento] : []),
      /*
       * ⭐⭐⭐ 3/9 + BC-13 12/09 — KV cache quantizzata SIMMETRICA con `-fa 1`
       * solo con offload (+15 % generazione, +408 % prompt, misurati); il tipo
       * lo decide il fitter del binario (vedi `decidiTipoKvCache`).
       */
      ...(conOffload
        ? [...leve.lotto, '-fa', '1', '--cache-type-k', leve.kv.tipo, '--cache-type-v', leve.kv.tipo]
        : []),
      /*
       * ⭐⭐⭐ BC-13 — decodifica speculativa a n-grammi, SENZA modello draft,
       * solo se QUESTO binario la offre (un binario più vecchio morirebbe con
       * «unknown argument»). Misure nel commento di `supportaSpeculativaNgram`.
       */
      ...leve.specifici,
      /*
       * L1 del motore locale (owner 20/10/2026): UNO slot. Di serie llama-server b10517 apre 4 slot su UNA cache unificata grande
       * quanto la finestra (`n_slots = 4, n_ctx_slot = 65536, kv_unified = 'true'`): due richieste insieme — il riassunto di
       * sfondo e il giro nuovo, o due deleghe — si dividono la stessa finestra. Misurato il 20/10 con LFM2.5 a 64K: due prompt
       * da ~30K insieme ⇒ TUTTI E DUE «Context size has been exceeded»; con `-np 1` tutti e due finiti in 14-15 s, il secondo
       * riusando la cache del primo (2.266 token da elaborare invece di 37.275). È il guasto della prova dal vivo 7432bdf4
       * (PROVIDER_OUTCOME_UNKNOWN a metà riassunto). Su un desktop con una persona e un modello, la coda dentro il motore è la
       * forma giusta: Hermes non ci arriva perché comprime dentro il giro, mai in parallelo.
       */
      '-np', '1',
    ];
  }

  async function lanciaProcesso({ modelId, modelPath, selectedPort, contextLength, finestraDiRiserva, binario, ngl, apiKey, operation, proiettore = null }) {
    checkStart(operation);
    const entry = {
      child: null,
      operation,
      apiKey,
      modelId: modelId ?? null,
      modelPath,
      port: selectedPort,
      baseUrl: `http://${LOOPBACK}:${selectedPort}`,
      state: 'loading',
      startedAt: operation.startedAt ?? now().toISOString(), // the retry on a smaller window or on the processor is the same opening
      failure: null,
      closed: false,
      ultimeRighe: [],
      residuoStderr: '',
      binario,
      proiettore: proiettore?.path ?? null,
    };
    current = entry;
    operation.entry = entry;
    state = 'loading';
    const scelte = await sceltePerIlModello({ modelPath, contextLength, finestraDiRiserva, binario, ngl, operation,
      margineProiettoreMiB: proiettore ? memoriaDelProiettoreMiB(proiettore) : 0 });
    if (proiettore) emitLog('stderr', `[talos] image projector: ${proiettore.path} (${memoriaDelProiettoreMiB(proiettore)} MiB ${Number.isFinite(proiettore.memoriaMiB) && proiettore.memoriaMiB > 0 ? 'measured by the engine' : 'estimated, 2x the file'})\n`);
    operation.finestraNostra = scelte.finestraScelta ? scelte.finestraScelta.finestra : null; // T4: solo una finestra scelta da noi si ritenta
    for (const riga of righeDelleScelte(scelte, binario)) emitLog('stderr', riga);
    entry.decideFit = scelte.conOffload && !scelte.ngl99; // F8 L1 (round 2): no `-ngl`, `--fit` chooses the layers
    /* F8 L1: the idle sleep, outside `argomentiDelModello` (the router's sections carry their own) and outside the card fingerprint */
    let argomentiSonno = [];
    if (Number.isSafeInteger(sonnoARiposoSecondi) && sonnoARiposoSecondi > 0) {
      const offerto = supportaSonnoARiposo(await aiutoDelBinario(binario, operation));
      checkStart(operation);
      if (offerto) argomentiSonno = ['--sleep-idle-seconds', String(sonnoARiposoSecondi)];
      emitLog('stderr', offerto ? `[talos] idle sleep: after ${sonnoARiposoSecondi} s without requests the engine frees the model (--sleep-idle-seconds)\n`
        : '[talos] idle sleep: not offered by this binary\n');
    }
    checkStart(operation); // Log subscribers may have requested stop synchronously.
    let fotoQui = null;
    if (typeof cartellaFoto === 'string' && cartellaFoto) {
      try { mkdirSync(cartellaFoto, { recursive: true }); fotoQui = cartellaFoto; } catch (e) { registro(`[llama-server] snapshots off for this opening: ${cartellaFoto} cannot be created (${e?.code ?? e?.message})\n`); }
    }
    entry.cartellaFoto = fotoQui; try { entry.ramDellaCache = tettoDellaRam(ramLiberaFn()); } catch { entry.ramDellaCache = RAM_MINIMA; }
    processiAvviati += 1;
    entry.numeroProcesso = processiAvviati;
    const argomentiScelti = argomentiDelModello(scelte, ngl);
    entry.budgetDisponibile = scelte.budgetDisponibile;
    if (operation.anticipo) entry.anticipo = scelte.anticipo;
    if (scelte.leve.lotto?.length) {
      const { lotto, libera, kv } = scelte.leve;
      entry.parametriLocali = { liberaMiB: libera, batch: Number(lotto[1]), ubatch: Number(lotto[3]), kv: kv.tipo, livelli: scelte.ngl99 ? ngl : 'fit' };
    }
    /*
     * 01/11/2026, «Memoria delle conversazioni»: l'impronta di COME questo processo tiene la scheda, come lo `spec` di Jan (`slots.rs:13-16`,
     * :47-58): il binario (percorso, peso, data: una build nuova cambia la disposizione della cache senza dirlo), gli argomenti del modello
     * (finestra, tipo di cache, livelli, speculativa) e il file del modello (peso e data). Una foto torna solo sulla stessa impronta. Mai la
     * porta né la chiave: cambiano a ogni avvio e non cambiano la scheda.
     */
    let firmaBinario = [binario, null, null];
    try { const st = statSync(binario); firmaBinario = [binario, st.size, Math.trunc(st.mtimeMs)]; } catch { /* resta il percorso */ }
    let firmaModello = [null, null];
    try { const st = statSync(modelPath); firmaModello = [st.size, Math.trunc(st.mtimeMs)]; } catch { /* ignoto */ }
    /* 02/11/2026: il proiettore cambia la scheda (memoria e dispositivo): entra nella firma solo quando c'è, così le firme di prima restano */
    let firmaProiettore = null;
    if (proiettore) { firmaProiettore = [proiettore.path, null, null]; try { const st = statSync(proiettore.path); firmaProiettore = [proiettore.path, st.size, Math.trunc(st.mtimeMs)]; } catch { /* resta il percorso */ } }
    entry.firmaScheda = createHash('sha256').update(JSON.stringify(firmaProiettore ? [firmaBinario, firmaModello, argomentiScelti, firmaProiettore] : [firmaBinario, firmaModello, argomentiScelti])).digest('hex');
    if (fotoQui && !proiettore && firmaBinario[1] > 0 && firmaModello[0] > 0 && argomentiScelti[0] === '-c') {
      const percorso = path => process.platform === 'win32' ? path.replaceAll('/', '\\').toLowerCase() : path;
      entry.baseMigrazione = [[percorso(binario), ...firmaBinario.slice(1)], percorso(modelPath), firmaModello, argomentiScelti.slice(2)];
    }
    entry.child = processPolicy.spawn(binario, [
      '-m', modelPath,
      ...(proiettore ? ['--mmproj', proiettore.path] : []), // 02/11/2026: la vista locale, solo col proiettore controllato in `start`
      ...(modelId ? ['--alias', modelId] : []),
      '--host', LOOPBACK,
      '--port', String(selectedPort),
      ...argomentiScelti,
      ...argomentiSonno,
      /* F8 L1, round 2 (live, 06/12): b12359 prints «offloaded N/M layers to GPU» only at verbosity 4 — libllama's INFO maps to TRACE
         (`common/log.cpp:551`), the default threshold is 3 (`common/common.h:563`). Only with the switch on, outside the fingerprint. */
      ...(avvisoStrati ? ['-lv', '4'] : []),
      '--jinja',
      '--metrics',
      '--props',
      ...(fotoQui ? ['--slot-save-path', fotoQui] : []),
    ], { cwd: isAbsolute(binario) ? dirname(binario) : process.cwd(), shell: false, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...AMBIENTE_OFFLINE, [VARIABILE_CHIAVE]: apiKey, [VARIABILE_RAM]: String(entry.ramDellaCache / 1024 ** 2) } }); // 12/11: the key in the environment, never in the arguments
    if (!entry.child || typeof entry.child.once !== 'function') throw new LlamaServerSupervisorError('spawn did not return a child process', 'RUNTIME_PROCESS_FAILED');
    attachProcess(entry);
    /*
     * ⛔ L'attesa la decide la DIMENSIONE del file, letta adesso dal disco:
     * un modello che il sistema deve ancora leggere non e' un modello che
     * non parte. Se la misura non riesce si resta sull'attesa di base.
     */
    let byteModello = 0;
    try { byteModello = statSync(modelPath).size; } catch { byteModello = 0; }
    const attesa = attesaSaluteMs(byteModello, healthTimeoutMs);
    const deadline = Date.now() + attesa;
    while (Date.now() < deadline) {
      checkStart(operation);
      if (entry.failure) throw new LlamaServerSupervisorError(`llama-server failed: ${entry.failure.message}`, 'RUNTIME_PROCESS_FAILED');
      /*
       * ⛔⛔⛔ BC-13, 12/09/2026 — UN PROCESSO GIÀ MORTO NON DIVENTA PRONTO:
       * il 27B dell'owner muore in 4,9 s con «ErrorOutOfDeviceMemory» e prima
       * si aspettava 245 s bussando a una porta chiusa. Si guarda `closed`, e
       * l'errore PORTA le ultime righe del motore.
       */
      if (entry.closed) {
        /* la rete di sicurezza del controllo prima dell'avvio: se llama.cpp dice che non conosce l'architettura, lo si dice così */
        const sconosciuta = entry.ultimeRighe.map((r) => RIGA_ARCHITETTURA_SCONOSCIUTA.exec(r)?.[1]).find(Boolean);
        if (sconosciuta) throw erroreArchitettura(sconosciuta, binario, [...entry.ultimeRighe]);
        const detto = entry.ultimeRighe.slice(-4).join(' | ');
        const errore = new LlamaServerSupervisorError(
          `llama-server closed after ${Math.round((Date.now() - (deadline - attesa)) / 1000)} s without ever becoming ready${detto ? `: ${detto}` : ''}`,
          'RUNTIME_PROCESS_FAILED',
        );
        errore.righeMotore = [...entry.ultimeRighe];
        errore.memoriaDispositivo = entry.memoriaDispositivo ?? null;
        throw errore;
      }
      const result = await health({ signal: AbortSignal.any([operation.controller.signal, AbortSignal.timeout(Math.max(1, deadline - Date.now()))]) });
      checkStart(operation);
      if (result.ok && !entry.closed && !entry.failure) {
        /* 12/11/2026 (judge v1605, reviewer point 5): fail CLOSED, as the embedding engine does. The key reaches llama-server only
           through its environment (VARIABILE_CHIAVE); an engine that answers a keyless request is open to every local process and web
           page: it is stopped before anything else is asked of it. b11669 answers 401 (measured; 0.94 ms by the reviewer). The error
           names the HTTP status only, never the key. A request that does not get through is asked again on the next turn. */
        const senzaChiave = await statoSenzaChiave(entry, operation);
        checkStart(operation);
        if (senzaChiave === null) { await wait(pollIntervalMs, undefined, { signal: operation.controller.signal }); continue; }
        if (senzaChiave !== 401) {
          const aperto = new LlamaServerSupervisorError(`llama-server answered a request without its key (HTTP ${senzaChiave}): the engine was stopped and nothing was sent to it`, 'RUNTIME_PROCESS_FAILED');
          aperto.apertoSenzaChiave = true; // not the projector's fault: no second opening without it
          throw aperto;
        }
        entry.windowTokens = await finestraLetta(entry, operation);
        checkStart(operation);
        /* Revisione del 20/10 (T2): il processo può morire durante la lettura di /props; allora NON è pronto. Il giro dopo del
           ciclo trova `entry.closed` e lancia l'errore con le ultime righe del motore, come prima della lettura. */
        if (entry.closed || entry.failure) continue;
        if (Number.isSafeInteger(entry.windowTokens) && entry.modelId) ricordaFinestra(entry.modelId, entry.windowTokens); // T3, D3
        entry.state = 'ready';
        state = 'ready';
        if (motore.variante === 'vulkan') scheda?.aperto(); // in sottofondo: non aspetta e non può far fallire questa apertura
        else scheda?.dimentica(); // sul processore la scheda non ha dato niente: non c'è memoria da aspettare
        return status();
      }
      await wait(pollIntervalMs, undefined, { signal: operation.controller.signal });
    }
    entry.state = 'failed';
    state = 'failed';
    // ⛔ Il messaggio dice QUANTO si e' aspettato e quanto pesa il modello:
    // «timeout» da solo manda a cercare un guasto che non c'e'.
    throw new LlamaServerSupervisorError(`llama-server did not become ready within ${Math.round(attesa / 1000)} s (${(byteModello / 1_000_000_000).toFixed(1)} GB model)`, 'RUNTIME_HEALTH_TIMEOUT');
  }

  // Reserve the operation before the first await (port allocation/lock included).
  // A stop drains this owner before a subsequent start may acquire the model lock.
  /**
   * 02/11/2026: il proiettore che chi apre ha trovato nel manifesto, `{ path, bytes?, memoriaMiB? }`, si passa al motore solo se il file
   * c'è ed è un file, e se il suo peso è quello dello scarico (condizione del Mobile: mancante o rovinato ⇒ si apre senza vista e lo si
   * scrive). L'impronta non si ricalcola a ogni apertura (lo scarico l'ha già controllata): un file rovinato con lo stesso peso fa
   * fallire l'avvio, e lì l'apertura si rifà senza.
   */
  function proiettoreUsabile(proiettore, operation) {
    if (!proiettore || typeof proiettore.path !== 'string') return null;
    /* revisione CLI 02/11, (a): un chiamante nuovo con un percorso relativo non spegne la vista in silenzio */
    const assoluto = isAbsolute(proiettore.path);
    let st = null;
    if (assoluto) { try { st = statSync(proiettore.path); } catch { st = null; } }
    const motivo = !assoluto ? 'its path is not absolute'
      : !st?.isFile() ? 'the file is missing'
      : (Number.isSafeInteger(proiettore.bytes) && proiettore.bytes > 0 && st.size !== proiettore.bytes) ? `its size is ${st.size} bytes, the download had ${proiettore.bytes}`
        : null;
    if (motivo) {
      operation.vistaSenza = `image projector not used, ${motivo}: images are not read`;
      emitLog('stderr', `[talos] ${operation.vistaSenza} (${proiettore.path})\n`);
      return null;
    }
    return { path: proiettore.path, bytes: st.size, ...(Number.isFinite(proiettore.memoriaMiB) && proiettore.memoriaMiB > 0 ? { memoriaMiB: proiettore.memoriaMiB } : {}) };
  }

  async function start({ modelId, modelPath, port, contextLength, finestraDiRiserva, signal, proiettore = null, anticipo } = {}) {
    if (pendingStart || stopPromise || (current && ['loading', 'ready', 'stopping'].includes(current.state))) {
      throw new LlamaServerSupervisorError('runtime is already active', 'RUNTIME_ALREADY_RUNNING');
    }
    if (typeof modelPath !== 'string' || !isAbsolute(modelPath)) throw invalid('modelPath must be absolute');
    if (signal?.aborted) throw cancelled();
    let complete;
    const operation = { controller: new AbortController(), modelId, anticipo, locked: false, entry: null, startedAt: now().toISOString(),
      done: new Promise(resolve => { complete = resolve; }) };
    const onAbort = () => operation.controller.abort(cancelled());
    signal?.addEventListener('abort', onAbort, { once: true });
    pendingStart = operation;
    state = 'loading';
    const chiudi = (entry) => {
      if (!entry?.child || entry.closed) return;
      entry.state = 'stopping';
      try { entry.child.kill('SIGTERM'); } catch { /* process may already have exited */ }
    };
    try {
      // A prior failed process can still own its lock; do not acquire another one.
      if (current) { chiudi(current); await aspettaChiusura(current); await unlock(current.operation); current = null; }
      /* A-6: il motore che `stop()` ha fermato senza aspettarlo deve essere uscito prima che parta questo (A-7) */
      if (fermatoNonUscito) {
        const vecchio = fermatoNonUscito;
        /* revisione blocco 6 (A-R4): uno `stop()` durante questa attesa (l'app che si spegne mentre la finestra cresce) non aspetta i 5 s */
        const annullato = new Promise((risolvi) => {
          if (operation.controller.signal.aborted) { risolvi(); return; }
          operation.controller.signal.addEventListener('abort', risolvi, { once: true });
        });
        await Promise.race([aspettaChiusura(vecchio), annullato]);
        if (vecchio.closed && fermatoNonUscito === vecchio) fermatoNonUscito = null;
      }
      if (scheda) {
        checkStart(operation);
        /* A2-1: una riga solo se si è aspettato davvero, col tempo, così non si confonde col caricamento */
        const esito = await scheda.primaDiAprire({ signal: operation.controller.signal });
        if (esito && ['tornata', 'scaduta'].includes(esito.esito)) registro(`[talos] graphics card: ${esito.esito} after ${esito.ms} ms\n`);
      }
      checkStart(operation);
      const selectedPort = port ?? await portAllocator();
      checkStart(operation);
      if (!Number.isInteger(selectedPort) || selectedPort < 1024 || selectedPort > 65535) throw invalid('port is invalid');
      if (modelStore && modelId) {
        await modelStore.lock(modelId);
        operation.locked = true;
      }
      checkStart(operation);
      /* ⭐ 27/09: prima di avviare, il motore sa leggere l'architettura del file? Solo un «no» misurato ferma; «non lo so» parte. */
      /* ⛔ Solo se accanto al binario c'è la libreria: altrimenti il controllo non vale, e un `await` in più cambierebbe l'ordine
         dell'avvio che le prove del preflight fissano (misurato: due rosse con la lettura sempre) — il posto di un aggancio è una misura. */
      if (libreriaDelMotorePresente(binaryPath)) {
        const architettura = await leggiArchitetturaGguf(modelPath);
        checkStart(operation);
        if (motoreConosceArchitettura(binaryPath, architettura) === false) throw erroreArchitettura(architettura, binaryPath);
      }
      const apiKey = randomBytes(32).toString('hex');
      /*
       * 02/11/2026, forma «proiettore nel conto», condizioni di CLI, Mobile e Desktop: la vista non rompe MAI la chat. Un proiettore che
       * manca o non ha il peso dello scarico non si passa; un avvio col proiettore che fallisce (proiettore incompatibile, memoria che non
       * basta nemmeno con --fit) si rifà UNA volta senza, e lo si dice. La rete `LOCAL_MODEL_NO_VISION` resta a dirlo alla persona.
       */
      const vista = proiettoreUsabile(proiettore, operation);
      try {
        return await apriIlMotore(vista);
      } catch (conVista) {
        /* revisione CLI 02/11, R1: anche un motore che col proiettore resta muto (tempo scaduto) si riapre senza */
        if (!vista || conVista?.apertoSenzaChiave || !['RUNTIME_PROCESS_FAILED', 'RUNTIME_OUT_OF_MEMORY', 'RUNTIME_HEALTH_TIMEOUT'].includes(conVista?.code)) throw conVista;
        checkStart(operation); // a stop is never a reason to open again
        const primaEntry = current;
        chiudi(primaEntry);
        if (primaEntry) await aspettaChiusura(primaEntry);
        if (current === primaEntry) current = null;
        /* R2: la prima riga dice che si RIPROVA; «aperto senza» si scrive solo se si apre, e se fallisce anche senza la colpa non è della vista */
        emitLog('stderr', `[talos] the engine did not open with the image projector (${conVista.code}): trying again without it\n`);
        checkStart(operation);
        try {
          const aperto = await apriIlMotore(null);
          operation.vistaSenza = `the engine did not open with the image projector (${conVista.code}): opened without it, images are not read`;
          emitLog('stderr', `[talos] ${operation.vistaSenza}\n`);
          return aperto;
        } catch (ancheSenza) {
          emitLog('stderr', `[talos] it fails without the image projector too (${ancheSenza?.code ?? 'error'}): the failure is not from the image projector\n`);
          throw ancheSenza;
        }
      }
      /* the opening of every day (first attempt, our window refused, the processor fallback), with or without the projector */
      async function apriIlMotore(proiettoreQui) {
      motore = nuovoMotore(motoreIniziale.variante);
      try {
        return await lanciaProcesso({ modelId, modelPath, selectedPort, contextLength, finestraDiRiserva, binario: binaryPath, ngl: gpuLayers, apiKey, operation, proiettore: proiettoreQui });
      } catch (primo) {
        checkStart(operation); // Stop is never a reason to start a CPU fallback.
        const guasto = motore.variante === 'vulkan' && primo.code === 'RUNTIME_PROCESS_FAILED' ? classificaGuastoVulkan(primo.righeMotore ?? []) : null;
        if (guasto?.classe === 'memoria' || primo.code === 'RUNTIME_OUT_OF_MEMORY') leveMemorizzate.clear();
        /* L1-d, revisione del 20/10 (T4): se la finestra l'abbiamo scelta NOI e la scheda la rifiuta (un fitter ottimista, altri
           programmi che hanno preso memoria nel frattempo), si riprova UNA volta con la finestra di riserva — quella di prima. Una
           finestra chiesta da chi carica non si cambia: lì il «memoria piena» resta la carta onesta di sempre. */
        if (guasto?.classe === 'memoria' && operation.finestraNostra && Number.isInteger(finestraDiRiserva) && finestraDiRiserva > 0) {
          const primaEntry = current;
          chiudi(primaEntry);
          if (current === primaEntry) current = null;
          for (const listener of listeners) {
            try { listener({ stream: 'stderr', text: `[talos] the device refused the ${operation.finestraNostra} window: loading again with ${finestraDiRiserva}.\n` }); } catch { /* observer isolation */ }
          }
          operation.finestraNostra = null;
          try {
            return await lanciaProcesso({ modelId, modelPath, selectedPort, contextLength: finestraDiRiserva, binario: binaryPath, ngl: gpuLayers, apiKey, operation, proiettore: proiettoreQui });
          } catch (riprova) {
            checkStart(operation);
            const ancora = motore.variante === 'vulkan' && riprova.code === 'RUNTIME_PROCESS_FAILED' ? classificaGuastoVulkan(riprova.righeMotore ?? []) : null;
            if (ancora?.classe === 'memoria') {
              motore.proposta = { a: 'cpu', motivo: `${ancora.motivo}; the model can run on the processor, slower: the choice belongs to the person` };
              throw erroreMemoriaPiena(riprova, modelPath);
            }
            throw riprova;
          }
        }
        if (guasto?.classe === 'memoria') {
          motore.proposta = { a: 'cpu', motivo: `${guasto.motivo}; the model can run on the processor, slower: the choice belongs to the person` };
          throw erroreMemoriaPiena(primo, modelPath); // 25/09 sera: la carta vera, coi numeri (vedi `erroreMemoriaPiena`)
        }
        if (!guasto || !fallbackBinaryPath) throw primo;
        /* revisione CLI 02/11, R3: se c'era la vista e la scheda c'è (classe diversa da «driver»), prima del processore si riprova la
           SCHEDA senza proiettore (il chiamante lo fa): la vista non deve portare tutta la chat sul processore */
        if (proiettoreQui && guasto.classe !== 'driver') throw primo;
        const primaEntry = current;
        chiudi(primaEntry);
        if (current === primaEntry) current = null;
        const ripiego = { da: motore.variante, a: 'cpu', motivo: guasto.motivo, classe: guasto.classe, righe: (primo.righeMotore ?? []).slice(-4) };
        motore = { ...nuovoMotore('cpu'), ripiego };
        for (const listener of listeners) {
          try { listener({ stream: 'stderr', text: `[talos] ${guasto.motivo}: the model is being loaded on the processor.\n`, ripiego }); } catch { /* observer isolation */ }
        }
        try {
          // L1-d: sul processore la finestra di serie non vale (è una scelta per la scheda): resta quella del caricatore
          return await lanciaProcesso({ modelId, modelPath, selectedPort, contextLength: contextLength ?? finestraDiRiserva, binario: fallbackBinaryPath, ngl: 0, apiKey, operation, proiettore: proiettoreQui });
        } catch (secondo) {
          checkStart(operation);
          const codaGpu = ripiego.righe.join(' | ');
          const errore = new LlamaServerSupervisorError(`${secondo.message}${codaGpu ? ` [before, on the graphics card: ${codaGpu}]` : ''}`, secondo.code === 'RUNTIME_HEALTH_TIMEOUT' ? 'RUNTIME_HEALTH_TIMEOUT' : 'RUNTIME_PROCESS_FAILED');
          errore.righeMotore = secondo.righeMotore;
          throw errore;
        }
      }
      }
    } catch (error) {
      /* revisione del 01/11, B2: il Ferma della chat arriva qui col processo ancora vivo; il prossimo avvio deve aspettarne l'uscita (A-7) */
      if (operation.entry?.child) fermatoNonUscito = operation.entry;
      chiudi(operation.entry);
      if (current === operation.entry) current = null;
      await unlock(operation);
      state = operation.controller.signal.aborted ? 'unavailable' : 'failed';
      if (operation.controller.signal.aborted) throw cancelled();
      throw error instanceof LlamaServerSupervisorError ? error : new LlamaServerSupervisorError(error?.message ?? 'runtime failed', 'RUNTIME_PROCESS_FAILED');
    } finally {
      signal?.removeEventListener('abort', onAbort);
      if (pendingStart === operation) pendingStart = null;
      complete();
    }
  }

  function stop() {
    if (stopPromise) return stopPromise;
    const operation = pendingStart;
    const entry = current;
    operation?.controller.abort(cancelled());
    if (entry) entry.state = 'stopping';
    state = 'stopping';
    stopPromise = Promise.resolve().then(async () => {
      if (operation) {
        await operation.done; // The start owner releases its lock exactly once.
      } else if (entry) {
        if (entry.child && !entry.closed) {
          try { entry.child.kill('SIGTERM'); } catch { /* already exited */ }
          fermatoNonUscito = entry; // A-6: non si aspetta qui (spegnimento); lo aspetta il prossimo avvio (A-7)
        }
        if (current === entry) current = null;
        await unlock(entry.operation);
      }
      state = 'unavailable';
      return status();
    }).finally(() => { stopPromise = null; });
    return stopPromise;
  }

  function subscribeLogs(listener) {
    if (typeof listener !== 'function') throw invalid('log listener must be a function');
    listeners.add(listener);
    return () => listeners.delete(listener);
  }

  /** T3: la finestra vera dell'ultima volta che QUESTO modello è stato acceso, o `undefined`. */
  const finestraNota = (modelId) => finestreViste.get(modelId);

  /*
   * Router mode (27/10/2026, `llama-router-supervisor.mjs`). Three doors for the router supervisor, none used by this supervisor's own
   * start/stop: with the switch OFF nobody calls them.
   *   · `sceltePerIlRouter`: today's choices for ONE model (the same `sceltePerIlModello`, `argomentiDelModello`, `righeDelleScelte`
   *     that `lanciaProcesso` uses), asked with the router's own cancellation. The engine is the primary one: a router never runs on
   *     the CPU fallback binary (R-03 stays a standalone matter).
   *   · `ricordaFinestra`: the real window the router read, remembered in the same file (T3, D3).
   *   · `attendiUscita`: the A-7 wait for the process `stop()` did not wait for, so a router load never starts beside it (A-R4: a stop
   *     during the wait does not wait).
   */
  async function sceltePerIlRouter({ modelPath, contextLength, finestraDiRiserva, signal, check, proiettore = null, anticipo } = {}) {
    const operation = { controller: { signal: signal ?? new AbortController().signal }, anticipo, check: typeof check === 'function' ? check : () => {} };
    /* 02/11/2026, form «proiettore nel conto», point 3 for the router: the same check of the file and the same margin as the direct road */
    const vista = proiettoreUsabile(proiettore, operation);
    const margineProiettoreMiB = memoriaDelProiettoreMiB(vista);
    const scelte = await sceltePerIlModello({ modelPath, contextLength, finestraDiRiserva, binario: binaryPath, ngl: gpuLayers, operation, margineProiettoreMiB });
    const primario = { variante: motoreIniziale.variante, ripiego: null };
    return {
      argomenti: argomentiDelModello(scelte, gpuLayers, primario),
      budgetDisponibile: scelte.budgetDisponibile,
      ...(anticipo ? { anticipo: scelte.anticipo } : {}),
      finestra: Number.isInteger(scelte.finestra) && scelte.finestra > 0 ? scelte.finestra : null,
      finestraNostra: scelte.finestraScelta ? scelte.finestraScelta.finestra : null,
      righe: righeDelleScelte(scelte, binaryPath, primario),
      proiettore: vista?.path ?? null,
      memoriaVistaByte: margineProiettoreMiB * 1024 * 1024,
      ...(operation.vistaSenza ? { vistaSenza: operation.vistaSenza } : {}),
    };
  }

  async function attendiUscita({ signal } = {}) {
    const vecchio = fermatoNonUscito;
    if (!vecchio) return true;
    const annullato = new Promise((risolvi) => {
      if (signal?.aborted) { risolvi(); return; }
      signal?.addEventListener('abort', risolvi, { once: true });
    });
    await Promise.race([aspettaChiusura(vecchio), annullato]);
    if (vecchio.closed && fermatoNonUscito === vecchio) fermatoNonUscito = null;
    return vecchio.closed === true;
  }

  return Object.freeze({ start, health, request, stop, status, subscribeLogs, finestraNota, sceltePerIlRouter, ricordaFinestra, attendiUscita });
}
