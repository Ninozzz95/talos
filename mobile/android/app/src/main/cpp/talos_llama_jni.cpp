// Il ponte fra Java e llama.cpp.
//
// Scritto contro `examples/simple/simple.cpp` del commit esatto a cui il
// sottomodulo è pinnato, non contro l'API ricordata a memoria: oggi stesso un
// difetto è nato dall'aver modellato il comportamento di un plugin invece di
// leggerlo, e i test verificavano l'ipotesi anziché il codice.
//
// Una scelta di forma che vale la pena spiegare: il conteggio dei token è un
// contatore atomico che Java INTERROGA, non una callback per token. La
// generazione gira su un thread e il campionatore su un altro, e la finestra di
// misura si prende insieme alla temperatura nello stesso istante — che è ciò
// che TalosBenchmarkHarness pretende. Una callback per token attraverserebbe il
// confine JNI a ogni token per poi essere quasi sempre buttata.

#include <jni.h>
#include <android/log.h>
#include <sched.h>  // sched_getaffinity — P1-1, la topologia CPU
#include <sys/stat.h>

#include <algorithm>
#include <cctype>   // std::tolower, per il confronto dei nomi di backend
#include <chrono>
#include <cstdio>
#include <cstdlib>  // setenv — P0-1, la cache dei binari OpenCL
#include <atomic>
#include <cstring>
// Per la sonda di caricamento dei backend: elenca la cartella nativa e prova
// ad aprire ogni libreria di ggml, dicendo quale rifiuta e perche.
#include <dirent.h>
#include <cerrno>
#include <map>
#include <memory>
#include <mutex>
#include <optional>
#include <cmath>    // std::sqrt — passo 2, la scala della flash attention di riscaldamento
#include <set>
#include <string>
#include <tuple>
#include <thread>
#include <unistd.h>
#include <vector>

#include <sys/auxv.h>
#include <asm/hwcap.h>  // P2-2 — bit HWCAP*, lo snapshot di ricerca KleidiAI (vedi commento sotto)
// `__system_property_get` — l'interruttore di `log.tag.TalosLlama`, vedi
// `talos_log_debug_acceso()`. Disponibile dall'API 21, sotto il nostro minSdk 26.
#include <sys/system_properties.h>

#include "llama.h"
#include "common.h"  // P2-1 — common_context_can_seq_rm/common_context_seq_rm_type
#include "gguf.h"
#include "ggml-backend.h"
#include "sampling.h"
#include "chat.h"

#include "talos_speculator.hpp"  // P2-1 blocco A — involucro nostro, non vendored

/**
 * ⛔ L'identita' della BUILD di llama.cpp, non dell'app.
 *
 * Il formato dello stato di una sequenza e' interno a llama.cpp e non promette
 * compatibilita' fra versioni: e' quella, la cosa che invalida un prefisso
 * congelato. L'impronta usava `TALOS_APP_BUILD`, che cambia a **ogni**
 * compilazione — e MISURATO il 2026-08-08 questo butta via un gigabyte di
 * lavoro a ogni aggiornamento, facendo ripagare 150 secondi al primo messaggio
 * per una ragione che non esiste.
 *
 * Dichiarata a mano perche' `build-info` non ha un header pubblico: la
 * definizione arriva dalla libreria comune con cui siamo gia' linkati.
 */
// ⛔ SENZA `extern "C"`: `build-info.cpp` e' C++, quindi il simbolo e'
// decorato. Dichiararlo con linkage C fa cercare al linker un nome che non
// esiste, e l'errore — `undefined symbol` — non dice affatto che il problema
// e' la decorazione.
const char * llama_build_info(void);
// `chat.h` si accontenta della dichiarazione anticipata (`json_fwd.hpp`); qui il
// tipo va COSTRUITO, quindi serve l'intestazione intera. È la stessa copia
// vendorizzata che compila `common`, non una dipendenza nuova.
#include <nlohmann/json.hpp>

#define TALOS_TAG "TalosLlama"
#define TALOS_LOGI(...) __android_log_print(ANDROID_LOG_INFO, TALOS_TAG, __VA_ARGS__)
#define TALOS_LOGE(...) __android_log_print(ANDROID_LOG_ERROR, TALOS_TAG, __VA_ARGS__)
/**
 * ⛔ DEBUG e non INFO, e il chiamante deve comunque chiedere il permesso a
 * `talos_log_debug_acceso()`: qui sotto passa contenuto di una persona, e
 * `-s TalosLlama:V` da solo NON basta a giustificarlo. Vedi D-45.
 */
#define TALOS_LOGD(...) __android_log_print(ANDROID_LOG_DEBUG, TALOS_TAG, __VA_ARGS__)

namespace {

thread_local std::string talos_last_open_error;

struct talos_session {
    llama_model *       model   = nullptr;
    llama_context *     ctx     = nullptr;
    common_sampler *    sampler = nullptr;
    const llama_vocab * vocab   = nullptr;

    // Letti dal thread del campionatore mentre la generazione gira sull'altro.
    std::atomic<int>  produced{0};
    std::atomic<bool> cancelled{false};
    /**
     * ⛔⛔⛔ QUANDO L'INTERRUZIONE NON L'ABBIAMO CHIESTA NOI — misurato l'11/09/2026.
     *
     * `llama_decode` torna **2 = aborted** (contratto upstream,
     * `include/llama.h:987`), e per tutta la vita di questo file abbiamo
     * trattato quel 2 come una fine pulita. È giusto quando l'abort è il nostro:
     * lo Stop della persona passa esattamente di lì.
     *
     * ⛔ Sul Pad, durante un sondaggio sull'NPU, il log ha detto:
     *
     * <pre>
     *   graph_compute: ggml_backend_sched_graph_compute_async failed with error 1
     *   process_ubatch: failed to compute graph, compute status: 1
     *   llama_decode: failed to decode, ret = 2
     * </pre>
     *
     * `compute status 1` è `GGML_STATUS_ABORTED`. La corsa è stata registrata
     * **VALID** — cioè come prova che quel motore funziona su questo telefono —
     * e io ne ho concluso che il backend avesse mollato il grafo a metà
     * risposta.
     *
     * ⛔⛔ **Era una conclusione senza misura, e questo flag l'ha smentita.**
     * Armato e rimisurato l'11/09: non si alza mai, e lo stesso `ret = 2`
     * compare **anche sulla CPU**, 40 ms prima del suo verdetto. È lo stop del
     * banco alla fine di una corsa a budget, su tutti e tre i motori. L'NPU non
     * c'entrava: sembrava sua solo perché avevo guardato un log dove c'era lei.
     *
     * ⇒ Il flag resta, e non perché serviva a incolpare: serve a **poter
     * distinguere**. Senza, «il motore ha mollato» e «l'abbiamo fermato noi»
     * hanno lo stesso aspetto, e la prima non deve mai finire scritta come
     * prova che quel motore funziona. Vero **solo** se il 2 è arrivato mentre
     * {@code cancelled} era falso.
     *
     * ⛔ Vive qui e non dentro `tempi` di proposito: quella struttura si assegna
     * per aggregato e ha già perso un membro in silenzio una volta
     * (`una-costante-travestita-da-misura`). Un atomico a sé non si può
     * dimenticare in un inizializzatore.
     */
    std::atomic<bool> abortita_dal_motore{false};

    /**
     * I token che il contesto ha GIÀ elaborato, nell'ordine in cui li ha visti.
     *
     * ⭐ È la struttura che toglie la maggior parte dei 9-12 secondi. Fino a ieri
     * ogni generazione cominciava con `llama_memory_clear`, e il commento diceva
     * il perché: «ogni PROVA parte da zero». Vero per un banco di prova —
     * misurare due giri con stati diversi non misura niente — ma questa funzione
     * è anche la strada della chat, e lì significava ripagare il prefill
     * dell'INTERA conversazione a ogni messaggio.
     *
     * In chat il prompt del turno nuovo comincia con tutto il turno vecchio.
     * Sapendo quali token il contesto ha già visto si trova il prefisso comune
     * e si decodifica solo la coda. Il pezzo difficile — un contesto che
     * sopravvive fra due chiamate — c'era già: `ctx` vive fino a `nativeClose`.
     *
     * ⛔ Contiene anche i token GENERATI, non solo quelli del prompt: anche
     * quelli sono finiti nella KV. Ometterli farebbe credere al giro successivo
     * che la KV sia più corta di com'è, e il prefisso comune verrebbe calcolato
     * su una bugia.
     */
    std::vector<llama_token> cached;

    /**
     * ⛔⛔ D-LOC-3 (owner 2026-10-23, Spark-X2.5-4B sul Pad) — IL PREFISSO CONGELATO CHE LA CACHE VIVA HA GIÀ.
     *
     * Ogni giro della chat rilegge il prefisso dal disco (`nativeLoadState`), e la rilettura SOSTITUIVA la cache viva:
     * il giro dopo un attrezzo buttava prompt e risposta del giro prima e ripartiva dal solo prefisso. Misurato:
     * «prompt 4069 token, 1902 riusati, 2167 nuovi», 68 s di prefill a ogni giro. Il template non c'entra: il turno N+1
     * comincia esattamente col turno N (Spark, 480 caratteri su 480).
     *
     * Qui si ricorda quale prefisso (file e token) è stato scritto o letto per ultimo: se la cache viva comincia già con
     * lui, la rilettura non serve e la cache viva resta, come fa llama.rn (`rn-completion.cpp:491-503`, il prefisso
     * comune contro la cache VIVA).
     */
    std::string              prefisso_percorso;
    std::vector<llama_token> prefisso_token;

    /**
     * ⛔⛔⛔ D-45 — QUANDO RIUSARE LA KV DA' RISPOSTE SBAGLIATE, e si smette.
     *
     * Misurato sul Pad il 2026-09-10, `gemma-4-E2B-it-Q4_0` sulla GPU
     * (`GPUOpenCL Adreno 830`), cinque volte:
     *
     *   - quattro turni con la KV riusata (da file E dalla cache viva):
     *     risposta **vuota**, con numeri splendidi — 490 ms, 2.802 token su
     *     2.836 riusati;
     *   - un quinto turno: `2.802 riusati su 2.808` e in uscita
     *     `model 원: ? 어 (Translation **Model 어 (Translation ) ) )`.
     *
     * ⛔ Lo stesso modello, stesso file, stesso codice, **sulla CPU risponde
     * bene**: «Sto bene, grazie. Come posso assisterti oggi?» in 288 ms con
     * 2.802 token riusati. Non e' il modello e non e' il file del prefisso: e'
     * il riuso della KV su un contesto scaricato sulla GPU.
     *
     * ⛔ Il sospetto e' la finestra scorrevole — gemma-4 apre **due** cache
     * (`llama_kv_cache_iswa`, 3 strati non-SWA + 12 SWA) e su OpenCL la
     * potatura parziale non torna quella che il modello si aspetta. LFM2.5,
     * che finestra scorrevole non ne ha, sulla stessa GPU non sbaglia.
     *
     * ⇒ Finche' non c'e' la causa provata, su questa combinazione **non si
     * riusa niente**: si ripaga il prefill. Costa 19 secondi; una risposta
     * sbagliata costa la fiducia, e quella non si misura.
     *
     * ⛔ Non e' un ripiego silenzioso: la riga a schermo continua a dire quanti
     * token sono stati riusati, e dira' **zero**. Vederlo e chiedersi perche'
     * e' esattamente il comportamento giusto.
     */
    bool riuso_kv_vietato = false;

    /**
     * ⛔⛔ SOLO RICERCA — P2-1 blocco A. Presente SOLO se un chiamante di
     * ricerca l'ha costruito esplicitamente dopo l'apertura (mai da
     * `nativeOpen`, il percorso di produzione — vedi
     * `nativeConstructSpeculatorForResearch`). Costruito e distrutto, MAI
     * ancora usato nel giro di decodifica: il blocco B (CR-11, la
     * verifica/accettazione) lo collegherà davvero. `unique_ptr` perché
     * la sessione può chiudersi senza che nessuno lo abbia mai richiesto
     * — un campo assente resta `nullptr`, zero costo, zero cleanup da
     * ricordare a mano in `nativeClose`.
     */
    std::unique_ptr<TalosSpeculator> speculator;

    /**
     * Il tipo di cache che è stato DAVVERO creato.
     *
     * `type_k`/`type_v` sono sperimentali e la compatibilità dipende dalla
     * combinazione modello × backend × Flash Attention. Chiedere `q8_0` non
     * garantisce di ottenerlo, e chi calcola quanto contesto ci sta deve
     * leggere il risultato, non la richiesta: sbagliare qui vuol dire promettere
     * una conversazione che poi non entra in memoria.
     */
    std::string kv_type = "f16";

    /**
     * ⛔⛔ Quanti strati hanno una cache KV, e con quante teste — la geometria
     * VERA, non quella dello strato 0.
     *
     * Su un transformer coincidono con `llama_model_n_layer` e
     * `llama_model_n_head_kv` e questi due campi non cambiano niente. Su un
     * IBRIDO — LFM2, dove 30 strati si dividono fra convoluzioni ricorrenti
     * senza KV e attenzione GQA — l'API pubblica risponde per lo strato 0 e
     * quindi **zero**, e uno zero qui e' quello che faceva scartare l'intera
     * forma del modello a valle: nessun tetto di contesto, e soprattutto
     * nessun prefisso congelato ⇒ 31 s al primo token invece di 3,1.
     *
     * Il perche' per esteso, con le righe del sorgente e il dump del Pad, sta
     * su `talos_geometria_kv_di()`. Riempiti UNA VOLTA all'apertura: la
     * geometria e' un fatto del file, non cambia finche' il modello e' aperto,
     * e rileggerla a ogni interrogazione di stato sarebbe una lettura di disco
     * per una risposta che non puo' essere diversa.
     *
     * Zero vuol dire «non misurata»: chi legge ripiega sull'API pubblica.
     */
    int64_t kv_layers = 0;
    int64_t kv_heads  = 0;

    /**
     * ⭐⭐⭐ B1 — «gpuLayersEffective»/«flashAttnEffective» esistevano solo
     * come variabili locali dentro `talos_apri_modello`, scartate al ritorno
     * della funzione: in NESSUNA API, a nessun livello, chi apriva un
     * modello poteva rileggere quanti strati fossero DAVVERO su un
     * acceleratore invece che sulla CPU (verificato con una ricerca
     * dedicata prima di scrivere questi campi - CR-01 del piano sorgente:
     * "due percorsi di apertura possono far ricomparire il bug misurato-ma-
     * non-usato").
     *
     * ⛔ `gpu_layers_effective` NON è un conteggio per-strato reale (quello
     * richiede instrumentation del graph placement di ggml, fuori scope
     * finché non arriva P2-4 "partial offload frontier" - il piano
     * sorgente lo dice esplicitamente, CR-03): l'header pubblico di
     * llama.cpp non espone un contatore, solo una riga di log
     * ("llm_load_tensors: offloaded X/Y layers"), confermato cercando prima
     * di scrivere questo campo. Quello che l'header GARANTISCE, però:
     * `llama_model_load_from_file` con un `n_gpu_layers` che non ci sta in
     * memoria FALLISCE al caricamento (nessun ripiego parziale silenzioso)
     * - quindi "il modello si è aperto, richiesto un acceleratore, un
     * dispositivo è stato risolto" implica che la richiesta è stata
     * onorata per intero, non un'approssimazione ottimistica. Zero se
     * nessun dispositivo è stato risolto, anche con `gpuLayers` diverso da
     * zero richiesto - il caso che oggi il codice nasconde in silenzio.
     */
    int gpu_layers_effective = 0;

    /** Il bersaglio di offload DAVVERO risolto - vuoto se nessuno (CPU pura). */
    std::string backend_target_effective;

    /**
     * ⭐⭐⭐ Due pool di thread VERI, o uno solo condiviso.
     *
     * ⛔ Non è la stessa domanda di «`n_threads` è diverso da
     * `n_threads_batch`». Chiedere due numeri diversi è una richiesta; averli
     * su due pool separati è un fatto, e i due si separano in due casi reali:
     * i numeri arrivano uguali (allora `ggml_threadpool_params_match` è vero
     * e si crea UN pool solo, di proposito), oppure la creazione del pool
     * esterno fallisce e il contesto resta su quello interno di llama.cpp.
     *
     * ⇒ È la disciplina «SCELTO non è IN USO» applicata ai thread, la stessa
     * per cui esistono `gpu_layers_effective` e `flash_attn_effective`.
     * Falso NON vuol dire «i due numeri non sono stati onorati»: llama.cpp
     * cambia comunque `n_threads` fra prefill e generazione
     * (`src/llama-context.cpp:2478`, letto nel sottomodulo il 2026-09-10).
     * Vuol dire che non ci sono due insiemi di thread distinti, quindi
     * nessuna affinity separata è possibile.
     */
    bool thread_pool_split = false;

    /**
     * Flash Attention, la modalità con cui il contesto è stato DAVVERO
     * creato - letta da `ctx_params.flash_attn_type` dopo che
     * `llama_init_from_model` è tornato, non dedotta dai rami che l'hanno
     * impostata. Cambia a ogni ricostruzione del contesto
     * (`nativeReopenContext`), quindi si aggiorna anche lì.
     */
    std::string flash_attn_effective = "auto";

    /**
     * ⭐⭐⭐ COME i pesi sono entrati in memoria — mmap, mlock, o niente.
     *
     * Col nome di upstream (`llama_load_mode_name`, `src/llama.cpp:49`) invece
     * che con uno nostro: due vocabolari per la stessa cosa sono un modo lento
     * di sbagliare.
     *
     * ⛔ E' la modalita' RICHIESTA, non quella RISOLTA, e la differenza esiste
     * per un valore solo — `auto`. Cercata prima di scrivere questo campo una
     * via pubblica per sapere se AUTO abbia poi scelto mmap oppure no: non
     * c'e'. Upstream quella decisione la prende dentro `load_tensors`
     * (`src/llama-model.cpp:1292-1300`) e la scrive soltanto in una riga di
     * log (`:1303-1308`), senza esporla nell'header. Stessa forma del buco
     * gia' dichiarato per `gpu_layers_effective` qui sopra.
     *
     * ⛔ E il buco si DICHIARA, non si riempie ricopiando qui la logica di
     * upstream: una copia oggi identica diverge al primo aggiornamento del
     * submodule, e allora mentirebbe con l'aria di essere precisa. Cio' che si
     * puo' dire con certezza sta nei due campi qui sotto, che sono risposte
     * della libreria e non nostre deduzioni.
     */
    std::string load_mode_effective = "auto";

    /**
     * Se questa build supporta mmap e mlock — chiesto a `llama_supports_mmap()`
     * e `llama_supports_mlock()` (`include/llama.h:550-551`), non dedotto dal
     * sistema operativo. Sono i due fatti che rendono leggibile un `auto`:
     * senza supporto a mmap, `auto` non puo' che essere degenerato in `none`.
     */
    bool mmap_supported = false;
    bool mlock_supported = false;

    /**
     * Il ripacchettamento dei pesi, come e' finito davvero in
     * `llama_model_params.use_extra_bufts`. Manopola SEPARATA da
     * `load_mode` — il perche' sta per esteso in `talos_apri_modello`.
     */
    bool weight_repack_effective = true;

    /**
     * Il testo prodotto finora, e il lucchetto che lo rende leggibile da fuori.
     *
     * Una chat deve mostrare le parole mentre arrivano, non alla fine. Il
     * conteggio atomico bastava a MISURARE — quante ne sono uscite — ma non a
     * mostrarle. Stessa forma però: chi guarda INTERROGA, invece di ricevere
     * una callback per token attraverso il confine JNI.
     *
     * Il lucchetto non è pedanteria: senza, un thread appende a una
     * `std::string` mentre un altro la legge, e quella è memoria letta mentre
     * viene riallocata — un guasto che si manifesta una volta su mille e
     * sempre sul telefono di qualcun altro.
     */
    std::mutex  text_lock;
    std::string text;
    /*
     * ⛔ Quanti byte di `text` sono GIA' stati consegnati a Java, per il drain
     * incrementale. Senza, ogni sguardo copiava tutta la risposta accumulata:
     * su una risposta lunga i byte trasferiti crescono col QUADRATO della
     * lunghezza, mentre il modello ne produce in modo lineare.
     */
    size_t text_drained = 0;

    /**
     * Il tempo fino alla prima parola, SPEZZATO.
     *
     * «Nove secondi» non è una diagnosi: è la somma di tokenizzazione, prefisso
     * ricalcolato, prefill, prima decodifica e ponte. Senza separarle qualunque
     * intervento ha una probabilità su cinque di toccare la parte giusta — e le
     * cinque parti si riparano in modi completamente diversi.
     *
     * Millisecondi dall'ingresso in JNI, non orari assoluti: un orologio che
     * l'utente può spostare non serve a misurare durate.
     */
    struct talos_cronometro {
        long long tokenizzazione_ms = -1;
        long long prefisso_ms       = -1;
        long long prefill_ms        = -1;
        long long primo_token_ms    = -1;
        long long totale_ms         = -1;
        int       token_prompt      = 0;
        int       token_riusati     = 0;
        int       token_nuovi       = 0;
        int       token_prodotti    = 0;
        bool      contesto_riusato  = false;
        /*
         * ⭐⭐⭐ Il motore ha RIFIUTATO il taglio parziale della KV.
         *
         * ⛔⛔ Senza questo, zero token riusati e' indistinguibile fra due casi
         * opposti: il prefisso e' cambiato (difetto nostro, curabile) oppure la
         * memoria di questo modello non SA fare tagli parziali (architettura,
         * non curabile).
         *
         * `llama_memory_seq_rm` puo' fallire per costruzione, e l'API lo
         * dichiara. ⇒ Le architetture con KV condivisa fra gli ultimi strati -
         * la famiglia Gemma - sono proprio quel caso: `ggml-org/llama.cpp#21468`
         * documenta che il riuso della cache **non e' supportato** li', anche
         * con flash attention e SWA piena.
         *
         * ⛔ Un allarme che accusa una cosa inevitabile viene spento al terzo
         * squillo, e con lui se ne va anche quello vero.
         */
        bool      taglio_rifiutato  = false;
    };
    std::mutex       tempi_lock;
    talos_cronometro tempi;

    /**
     * Il template VERO del modello, eseguito da un motore Jinja.
     *
     * Non è la stessa cosa di prima con un nome diverso.
     * `llama_chat_apply_template`, l'API di basso livello che usavamo, **non
     * esegue mai** il Jinja che sta nel GGUF: lo passa a
     * `llm_chat_detect_template`, che lo ANNUSA cercando sottostringhe, e poi
     * applica una reimplementazione C++ cablata della famiglia indovinata. Per
     * qualunque Qwen3 il verdetto è «CHATML» e ne esce ChatML nudo.
     *
     * Ciò che va perso in quel passaggio è esattamente ciò che l'owner ha
     * segnalato: la logica `enable_thinking` (che decide se i tag `<think>` li
     * scrive il template o li deve inventare il modello) e l'intero blocco
     * `<tools>`. Da lì i tag di ragionamento stampati nel corpo e
     * l'impossibilità di offrire un tool a un modello locale — che sono la
     * stessa mancanza, non due.
     */
    common_chat_templates_ptr templates;

    /**
     * Come rileggere ciò che il modello ha appena detto.
     *
     * `common_chat_templates_apply` restituisce, insieme al prompt, il FORMATO
     * con cui quel modello parlerà: dove mette il ragionamento, come annuncia
     * una chiamata. Va conservato fra la formattazione e la lettura, perché è
     * il ponte fra le due — e senza, `common_chat_parse` non sa che cosa sta
     * leggendo e restituisce tutto come contenuto, cioè il difetto di prima
     * scritto in modo più moderno.
     */
    common_chat_params chat;
    bool               chat_ready = false;

    /**
     * I parametri con cui il campionatore e' stato costruito all'apertura.
     *
     * Conservati perche' la GRAMMATICA arriva dopo: la restituisce
     * `common_chat_templates_apply` insieme al prompt, e cambia a ogni
     * messaggio (dipende da quali tool sono offerti). Ricostruire il
     * campionatore vuol dire ripartire da questi, non da zero, altrimenti a
     * ogni turno si perderebbero temperatura e filtri.
     */
    common_params_sampling sampling;

    /**
     * P1-1 blocco 2: il thread pool ESTERNO, se `talos_avvia_threadpool()`
     * lo ha creato con successo — `nullptr` altrimenti, e in quel caso il
     * contesto gira sul pool INTERNO di default che llama.cpp crea da solo
     * (comportamento odierno, invariato: nessuna regressione se la
     * creazione fallisce).
     *
     * ⛔ `threadpool_batch` può essere lo STESSO puntatore di `threadpool`
     * quando i due carichi condividono un solo pool (vedi
     * `talos_avvia_threadpool`): liberarli come se fossero sempre due
     * oggetti distinti sarebbe una doppia `free` sullo stesso puntatore.
     * `talos_ferma_threadpool()` lo confronta prima di liberare.
     */
    ggml_threadpool * threadpool       = nullptr;
    ggml_threadpool * threadpool_batch = nullptr;
    /**
     * Risolto UNA VOLTA da `talos_avvia_threadpool()` via il registro dei
     * backend (lo stesso meccanismo con cui la cura dell'abort OpenCL
     * espone il suo setter) — mai chiamato direttamente per nome, così
     * questo file non lega la build a una versione precisa del simbolo.
     * `nullptr` finché nessun pool è mai stato creato: è anche il modo con
     * cui `talos_ferma_threadpool()` sa se c'è qualcosa da fare.
     */
    void (*threadpool_free_fn)(ggml_threadpool *) = nullptr;
};

/**
 * Quello che llama.cpp chiede MENTRE calcola: «devo fermarmi?».
 *
 * `noexcept` non è decorazione: viene invocata dall'interno di codice C, e
 * un'eccezione che lo attraversasse porterebbe giù il processo. `relaxed`
 * basta: l'unica cosa che conta è che il valore arrivi presto, e chi lo scrive
 * non deve ordinare nient'altro attorno.
 */
bool talos_deve_fermarsi(void * opaco) noexcept {
    auto * session = static_cast<talos_session *>(opaco);
    return session != nullptr && session->cancelled.load(std::memory_order_relaxed);
}

/**
 * Un core, con i tre fatti che contano — MAI un nome di chip scritto a
 * mano. Piano sorgente, §9.4/10.1: "Do not hardcode 'cores 6 and 7 are
 * big'. Read capacity/online/allowed masks every time the device
 * fingerprint changes."
 *
 *  - `online`: `/sys/.../cpuN/online` — assente è "sempre online" (il caso
 *    normale per `cpu0` su molti kernel, che non espone il file perché non
 *    è hot-pluggabile), non un errore da propagare.
 *  - `capacity`: `/sys/.../cpuN/cpu_capacity`, 1024 = il core più forte —
 *    stessa fonte già letta lato Java in `TalosDeviceCapacityPlugin`, qui
 *    duplicata perché il thread pool nativo la usa nel momento in cui crea
 *    il pool, non con un giro di andata e ritorno verso JS che potrebbe
 *    leggere uno stato non più attuale.
 *  - `allowed`: `sched_getaffinity` sul processo CORRENTE — quali core il
 *    cgroup/cpuset del sistema concede DAVVERO a questo processo, un fatto
 *    che `cpu_capacity` da solo non dice (un core può essere forte E fuori
 *    dal cpuset consentito).
 */
struct talos_core_cpu {
    int  index    = -1;
    bool online   = true;
    int  capacity = -1;   // -1 = illeggibile, mai indovinato
    bool allowed  = false;
};

/**
 * Legge UN core dalle tre fonti — fail-closed per campo, non per l'intera
 * lettura: un file illeggibile per questo core diventa `capacity: -1` per
 * lui soltanto, la stessa disciplina di `nativeBackendInventory` dove un
 * campo mancante è un campo assente, mai un numero indovinato.
 */
talos_core_cpu talos_leggi_core_cpu(long indice, const cpu_set_t & consentiti, bool affinitaLeggibile) {
    talos_core_cpu core;
    core.index = (int) indice;

    std::string percorsoOnline = "/sys/devices/system/cpu/cpu" + std::to_string(indice) + "/online";
    FILE * fileOnline = fopen(percorsoOnline.c_str(), "r");
    if (fileOnline != nullptr) {
        char riga[8] = {0};
        if (fgets(riga, sizeof(riga), fileOnline) != nullptr) core.online = riga[0] == '1';
        fclose(fileOnline);
    }

    std::string percorsoCapacity = "/sys/devices/system/cpu/cpu" + std::to_string(indice) + "/cpu_capacity";
    FILE * fileCapacity = fopen(percorsoCapacity.c_str(), "r");
    if (fileCapacity != nullptr) {
        if (fscanf(fileCapacity, "%d", &core.capacity) != 1) core.capacity = -1;
        fclose(fileCapacity);
    }

    core.allowed = affinitaLeggibile && CPU_ISSET(indice, &consentiti);
    return core;
}

/**
 * La topologia intera — la fonte comune per la diagnostica
 * (`nativeCpuTopology`) e per le famiglie di affinity qui sotto, cosi' le
 * due non possono raccontare due storie diverse dello stesso dispositivo.
 */
std::vector<talos_core_cpu> talos_leggi_topologia_cpu(bool * affinitaLeggibileOut = nullptr) {
    std::vector<talos_core_cpu> cores;
    long configurati = sysconf(_SC_NPROCESSORS_CONF);
    if (configurati < 0) configurati = 0;

    cpu_set_t consentiti;
    CPU_ZERO(&consentiti);
    bool affinitaLeggibile = sched_getaffinity(0, sizeof(consentiti), &consentiti) == 0;
    if (affinitaLeggibileOut != nullptr) *affinitaLeggibileOut = affinitaLeggibile;

    cores.reserve((size_t) configurati);
    for (long indice = 0; indice < configurati; indice += 1) {
        cores.push_back(talos_leggi_core_cpu(indice, consentiti, affinitaLeggibile));
    }
    return cores;
}

/**
 * P1-1 blocco 3 — le famiglie di affinity, tradotte da un NUMERO a una
 * cpumask VERA solo quando serve, mai scritte a mano una volta per tutte.
 *
 * `DEFAULT` è il comportamento del blocco 2 (nessuna maschera esplicita) —
 * resta il default di produzione finché non esiste una campagna di misura
 * che dica quale altra famiglia vince (P1-1 blocco 5, non questo).
 */
enum talos_affinity_famiglia {
    TALOS_AFFINITY_DEFAULT          = 0,
    TALOS_AFFINITY_TUTTI_CONSENTITI = 1,
    TALOS_AFFINITY_SOLO_FORTI       = 2,
    TALOS_AFFINITY_SOLO_DEBOLI      = 3,
    TALOS_AFFINITY_TUTTI_MENO_UNO   = 4,
};

/**
 * Riempie `parametri.cpumask` per la famiglia richiesta, leggendo la
 * topologia di QUESTO dispositivo ADESSO — mai una lista di indici scritta
 * a mano una volta e poi riusata. "Forte"/"debole" è relativo al massimo
 * CONSENTITO misurato in questo giro, con la stessa soglia del 90% già in
 * uso lato TS (`talosStrongCores`, `engineTuning.ts`): due letture dello
 * stesso fatto che userebbero soglie diverse sarebbero un difetto silenzioso
 * più tardi, non un dettaglio.
 *
 * @return false se la famiglia produce un insieme VUOTO (chip omogeneo
 *     senza core "deboli", affinity non leggibile, o `DEFAULT` stesso) — il
 *     chiamante deve allora ricadere sul comportamento di default, mai
 *     costruire un pool con zero core consentiti.
 */
bool talos_applica_famiglia_affinity(int famiglia, ggml_threadpool_params & parametri) {
    if (famiglia == TALOS_AFFINITY_DEFAULT) return false;

    bool affinitaLeggibile = false;
    std::vector<talos_core_cpu> topologia = talos_leggi_topologia_cpu(&affinitaLeggibile);
    if (!affinitaLeggibile) return false;

    int massimoCapacity = -1;
    bool haConsentiti = false;
    for (const auto & core : topologia) {
        if (!core.online || !core.allowed) continue;
        haConsentiti = true;
        if (core.capacity > massimoCapacity) massimoCapacity = core.capacity;
    }
    if (!haConsentiti) return false;

    std::vector<int> scelti;
    switch (famiglia) {
        case TALOS_AFFINITY_TUTTI_CONSENTITI:
            for (const auto & core : topologia) {
                if (core.online && core.allowed) scelti.push_back(core.index);
            }
            break;
        case TALOS_AFFINITY_SOLO_FORTI:
            for (const auto & core : topologia) {
                if (core.online && core.allowed && massimoCapacity > 0
                    && core.capacity >= massimoCapacity * 0.9) {
                    scelti.push_back(core.index);
                }
            }
            break;
        case TALOS_AFFINITY_SOLO_DEBOLI:
            for (const auto & core : topologia) {
                if (core.online && core.allowed && massimoCapacity > 0
                    && core.capacity < massimoCapacity * 0.9) {
                    scelti.push_back(core.index);
                }
            }
            break;
        case TALOS_AFFINITY_TUTTI_MENO_UNO: {
            // Esclude il core con la capacity PIU' BASSA fra i consentiti -
            // quello che oggi lo scheduler e' libero di scegliere da solo,
            // qui lo si rende esplicito.
            int debolIndice = -1;
            int debolCapacity = INT32_MAX;
            for (const auto & core : topologia) {
                if (!core.online || !core.allowed) continue;
                scelti.push_back(core.index);
                int capacitaConosciuta = core.capacity >= 0 ? core.capacity : 0;
                if (capacitaConosciuta <= debolCapacity) {
                    debolCapacity = capacitaConosciuta;
                    debolIndice   = core.index;
                }
            }
            if (scelti.size() > 1 && debolIndice >= 0) {
                scelti.erase(std::remove(scelti.begin(), scelti.end(), debolIndice), scelti.end());
            }
            break;
        }
        default:
            return false;
    }
    if (scelti.empty()) return false;

    for (int i = 0; i < GGML_MAX_N_THREADS; i += 1) parametri.cpumask[i] = false;
    for (int indice : scelti) {
        if (indice >= 0 && indice < GGML_MAX_N_THREADS) parametri.cpumask[indice] = true;
    }
    return true;
}

/**
 * ⛔⛔ SOLO RICERCA — la famiglia di affinity da usare per generazione e
 * prefill, DETTA e non dedotta — stesso pattern del bersaglio di offload
 * (`talos_backend_target_ricerca` più sotto) e della cache OpenCL: zero
 * effetto sulla produzione finché nessuno chiama l'export che le imposta.
 *
 * Due variabili, non una: il piano prevede famiglie DIVERSE per i due
 * carichi (D0-D3 per decode, P0-P3 per prefill) perché sono carichi
 * opposti, la stessa ragione per cui `n_threads`/`n_threads_batch` sono
 * già due numeri e non uno.
 */
std::atomic<int> g_famiglia_affinity_decode{TALOS_AFFINITY_DEFAULT};
std::atomic<int> g_famiglia_affinity_prefill{TALOS_AFFINITY_DEFAULT};

/**
 * P1-1 — avvia un thread pool ESTERNO e lo aggancia al contesto.
 *
 * Oggi llama.cpp usa solo il pool INTERNO di default: nessuna affinity,
 * nessun controllo di poll o priorità. Questo è il meccanismo per
 * sostituirlo con uno gestito da noi. Blocco 2: il MECCANISMO di
 * attach/detach, senza scegliere ancora i core — verificato sicuro con 30
 * cicli reali sul Pad prima di questo blocco. Blocco 3 (qui): la cpumask
 * VERA, ma SOLO quando `g_famiglia_affinity_*` la chiede esplicitamente —
 * `TALOS_AFFINITY_DEFAULT` (il valore di riposo, zero effetto finché
 * nessuno chiama l'export di ricerca) produce la STESSA maschera vuota del
 * blocco 2, non un comportamento nuovo per la produzione.
 *
 * Segue la sequenza verificata nel sorgente vendored (`common/common.cpp`,
 * `common_threadpools::init`): i pool si creano DOPO che il contesto
 * esiste, mai prima; se i due carichi hanno lo stesso `n_threads` si crea
 * UN pool solo e lo si condivide, e quello "batch" parte `paused = true` —
 * vedi `ggml-org/llama.cpp#27138`, citato anche a monte nel sorgente
 * vendored: due pool con `n_threads` diversi non si possono condividere.
 *
 * ⛔ Se la creazione fallisce in un punto qualsiasi, si fa cleanup e si
 * ESCE SENZA fare l'attach: il contesto resta sul pool interno di default,
 * l'apertura del modello non fallisce per questo. `session->threadpool*`
 * restano `nullptr`, e `talos_ferma_threadpool()` su una sessione così è
 * un no-op sicuro.
 */
void talos_avvia_threadpool(talos_session * session, llama_context * ctx,
                            int n_threads, int n_threads_batch) noexcept {
    if (session == nullptr || ctx == nullptr) return;

    auto * cpu_dev = ggml_backend_dev_by_type(GGML_BACKEND_DEVICE_TYPE_CPU);
    if (cpu_dev == nullptr) {
        TALOS_LOGE("thread pool esterno: nessun backend CPU registrato, resta quello di default");
        return;
    }
    auto * reg = ggml_backend_dev_backend_reg(cpu_dev);
    auto * nuovo_fn = (decltype(ggml_threadpool_new) *)
        ggml_backend_reg_get_proc_address(reg, "ggml_threadpool_new");
    auto * libera_fn = (decltype(ggml_threadpool_free) *)
        ggml_backend_reg_get_proc_address(reg, "ggml_threadpool_free");
    if (nuovo_fn == nullptr || libera_fn == nullptr) {
        TALOS_LOGE("thread pool esterno: simboli non risolti, resta quello di default");
        return;
    }

    const int nt       = n_threads > 0 ? n_threads : 4;
    const int nt_batch  = n_threads_batch > 0 ? n_threads_batch : nt;

    ggml_threadpool_params parametri_batch;
    ggml_threadpool_params_init(&parametri_batch, nt_batch);
    ggml_threadpool_params parametri;
    ggml_threadpool_params_init(&parametri, nt);

    // ⛔⛔ SOLO RICERCA: a riposo (DEFAULT) non fa niente, la maschera resta
    // quella vuota di sempre. Le due famiglie sono indipendenti — prefill e
    // decode possono chiedere affinity diverse, ed E' quello il punto.
    const bool affinitaPrefillApplicata = talos_applica_famiglia_affinity(
        g_famiglia_affinity_prefill.load(std::memory_order_relaxed), parametri_batch);
    const bool affinitaDecodeApplicata = talos_applica_famiglia_affinity(
        g_famiglia_affinity_decode.load(std::memory_order_relaxed), parametri);

    ggml_threadpool * pool       = nullptr;
    ggml_threadpool * pool_batch = nullptr;

    // Stesso numero per i due carichi ⇒ UN pool solo, condiviso. Crearne
    // due con parametri identici sarebbe spreco di thread reali, non
    // ridondanza innocua.
    if (!ggml_threadpool_params_match(&parametri, &parametri_batch)) {
        pool_batch = nuovo_fn(&parametri_batch);
        if (pool_batch == nullptr) {
            TALOS_LOGE("thread pool esterno (batch) non creato, resta quello di default");
            return;
        }
        // Il pool non-batch parte in pausa: lo si risveglia solo quando
        // tocca davvero generare, così i suoi thread non si contendono i
        // core col prefill che sta già girando sull'altro pool.
        parametri.paused = true;
    }
    pool = nuovo_fn(&parametri);
    if (pool == nullptr) {
        TALOS_LOGE("thread pool esterno non creato, resta quello di default");
        if (pool_batch != nullptr) libera_fn(pool_batch);
        return;
    }

    llama_attach_threadpool(ctx, pool, pool_batch != nullptr ? pool_batch : pool);
    session->threadpool         = pool;
    session->threadpool_batch   = pool_batch != nullptr ? pool_batch : pool;
    session->threadpool_free_fn = libera_fn;
    // ⛔ Si registra DUE POOL SEPARATI, non «i due numeri erano diversi»: è la
    // sola forma della domanda a cui la risposta non possa essere smentita
    // dallo stato reale del processo. Vedi il campo nella struttura.
    session->thread_pool_split  = pool_batch != nullptr;
    TALOS_LOGI("thread pool esterno agganciato: %d gen / %d prefill%s, affinity gen=%s prefill=%s",
               nt, nt_batch, pool_batch != nullptr ? "" : " (condiviso)",
               affinitaDecodeApplicata ? "esplicita" : "default",
               affinitaPrefillApplicata ? "esplicita" : "default");
}

/**
 * Lo stacca dal contesto e lo libera — nell'ordine che non lascia un uso
 * dopo la liberazione. Va chiamata PRIMA di ogni `llama_free(ctx)` che
 * tocca un contesto su cui `talos_avvia_threadpool()` è stata chiamata: ce
 * ne sono quattro nel file, e uno (`nativeReopenContext`) sostituisce il
 * contesto invece di chiudere la sessione — anche lì il pool VECCHIO va
 * fermato mentre `session->ctx` è ancora il vecchio, prima che sparisca,
 * non dopo averlo già sostituito.
 *
 * No-op sicuro se non è mai stato avviato, o se `talos_avvia_threadpool()`
 * è tornata senza attaccare niente (i puntatori sono ancora `nullptr`).
 */
void talos_ferma_threadpool(talos_session * session) noexcept {
    if (session == nullptr || session->threadpool_free_fn == nullptr) return;
    if (session->ctx != nullptr) llama_detach_threadpool(session->ctx);
    // threadpool_batch può essere lo STESSO puntatore di threadpool (pool
    // condiviso): liberarlo due volte sarebbe una doppia `free`.
    if (session->threadpool_batch != nullptr && session->threadpool_batch != session->threadpool) {
        session->threadpool_free_fn(session->threadpool_batch);
    }
    if (session->threadpool != nullptr) {
        session->threadpool_free_fn(session->threadpool);
    }
    session->threadpool         = nullptr;
    session->threadpool_batch   = nullptr;
    session->threadpool_free_fn = nullptr;
}

/** Millisecondi da un istante, con un orologio che nessuno può spostare. */
long long talos_da(const std::chrono::steady_clock::time_point & inizio) {
    return std::chrono::duration_cast<std::chrono::milliseconds>(
        std::chrono::steady_clock::now() - inizio).count();
}

/**
 * Quanti token in testa sono gli stessi. È tutto il guadagno, in tre righe.
 *
 * ⛔ Non arriva MAI a coprire l'intero prompt nuovo: se combaciasse per intero
 * non resterebbe niente da decodificare, e il campionatore lavorerebbe sui
 * logit del turno precedente — cioè risponderebbe alla domanda di prima. Si
 * lascia sempre almeno un token da rielaborare.
 */
size_t talos_prefisso_comune(const std::vector<llama_token> & vecchi,
                             const std::vector<llama_token> & nuovi) {
    const size_t tetto = std::min(vecchi.size(), nuovi.size());
    size_t comune = 0;
    while (comune < tetto && vecchi[comune] == nuovi[comune]) comune += 1;
    if (comune >= nuovi.size() && comune > 0) comune = nuovi.size() - 1;
    return comune;
}

/**
 * Quante volte un modello e' stato aperto da quando il processo e' partito.
 *
 * ⛔ Sembra un dettaglio da niente ed e' la diagnosi che mancava. MISURATO dal
 * registro dell'owner il 2026-08-06: il primo messaggio impiegava **111
 * secondi** prima della prima parola, e i giri successivi 195 millisecondi.
 * La causa era che il modello veniva aperto **due volte** — una col contesto
 * predefinito, e subito dopo di nuovo per allargarlo, buttando gigabyte di pesi
 * gia' caricati.
 *
 * Un numero che dice «2» dove dovrebbe dire «1» rende quel difetto visibile in
 * un istante, invece che dopo aver letto una traccia di trecento righe.
 */
std::atomic<int> g_open_count{0};

/**
 * Quante volte il CONTESTO e' stato ricostruito tenendo il modello in memoria.
 *
 * Distinto dalle aperture apposta: un contesto ricostruito costa millisecondi,
 * un modello riaperto costa i gigabyte. Sommarli nasconderebbe la differenza
 * che questo lavoro esiste per creare.
 */
std::atomic<int> g_context_rebuild_count{0};

/**
 * ⛔⛔⛔ I CINQUANTA SECONDI CHE NESSUN NUMERO DICHIARAVA — misurati sul Pad
 * il 2026-09-10, ledger §44.
 *
 * Aprire `gemma-4-E2B-it-Q4_0` (2,82 GiB) sulla GPU costa **50 secondi** solo
 * per portare i tensori dal file ai buffer OpenCL. In quei 50 secondi il
 * telefono non dice niente: la riga sotto la risposta parte a modello gia'
 * aperto e dichiara 24,2 s su 76 reali. Il numero e' esatto, la domanda a cui
 * risponde non e' quella che si fa chi aspetta.
 *
 * ⛔ Il progresso NON e' una callback verso Java: e' un contatore che Java
 * INTERROGA, esattamente come `nativeTokensProduced`. Il motivo sta scritto
 * in testa a questo file — attraversare il confine JNI a ogni tensore costa
 * piu' del lavoro che si sta misurando, e qui i tensori sono 601.
 *
 * ⛔ `-1` non e' «zero per cento»: e' **«nessun caricamento in corso»**. Sono
 * due stati diversi e confonderli farebbe comparire una barra a zero ogni
 * volta che non sta caricando niente.
 */
std::atomic<int> g_carico_permille{-1};

/** Chi preme «annulla» scrive qui; la callback qui sotto lo legge. */
std::atomic<bool> g_carico_annullato{false};

/**
 * ⛔ IL VERSO E' AL CONTRARIO DI QUELLO CHE SEMBRA: **`false` ANNULLA**.
 *
 * Verificato nel sottomodulo pinnato, non dedotto e non preso dal web — una
 * ricerca fatta oggi (10/09/2026) sosteneva l'opposto, cioe' che «true
 * cancella»:
 *
 *   - `include/llama.h:325` — «If the provided progress_callback returns true,
 *     model loading continues.»
 *   - `src/llama-model-loader.cpp:1549` — `if (!progress_callback(...)) return false;`
 *   - `tests/test-model-load-cancel.cpp` — ritorna `progress > 0.50`, cioe'
 *     **false** al primo tensore, ed e' cosi' che il test annulla.
 *
 * ⇒ Quando la fonte e la ricerca si contraddicono, vince il sorgente che
 * compiliamo.
 */
static bool talos_progresso_carico(float frazione, void * /*dati*/) {
    int permille = (int) (frazione * 1000.0f + 0.5f);
    if (permille < 0) permille = 0;
    if (permille > 1000) permille = 1000;
    g_carico_permille.store(permille, std::memory_order_relaxed);
    return !g_carico_annullato.load(std::memory_order_relaxed);
}

std::once_flag g_init_once;

/**
 * ⛔⛔ IL LIVELLO DEBUG DI llama.cpp È SPENTO DI SERIE — e si riaccende senza
 * ricompilare.
 *
 * ## Il fatto, misurato leggendo il sorgente il 2026-09-10
 *
 * `adb logcat -s TalosLlama:V` durante una generazione era pieno di
 * `Grammar still awaiting trigger after token 424 (' se')`. Non e' una riga
 * ogni tanto: `llama_grammar_accept_impl` la scrive **a ogni token accettato**
 * (`src/llama-grammar.cpp:1438` del sottomodulo pinnato), cioe' una riga per
 * token generato, per tutta la durata della risposta.
 *
 * Due danni distinti, e il secondo e' il piu' caro:
 *  1. un lavoro per token su un motore che ne fa ~21 al secondo — formattazione
 *     `vsnprintf` due volte (`src/llama-impl.cpp:78-88`, il buffer da 128 byte
 *     e il riallocato) piu' una scrittura sul socket di logd;
 *  2. **il buffer di logcat che si allaga**: a ~60 byte per riga e 21 token al
 *     secondo sono ~1,3 KB/s solo da questa riga, e su un buffer `main` da 256
 *     KB (il default AOSP) l'intera finestra si ricicla in circa **tre
 *     minuti**. Il 2026-09-10 questo ha cancellato dal buffer la riga di
 *     caricamento che serviva a diagnosticare LFM2.
 *
 * ⛔ NON e' misurato sul dispositivo quanto costi in millisecondi per token:
 * il Pad e' dell'owner e non e' mio da toccare. Le due cifre qui sopra sono
 * aritmetica su fatti leggibili (una riga per token, la sua lunghezza, il
 * default del buffer), non una stima di tempo.
 *
 * ## Perche' non si tocca il sorgente di llama.cpp
 *
 * Quella riga e' upstream, e patchare il sottomodulo pinnato significa
 * riportare la patch a ogni aggiornamento. Il varco giusto e' qui: questo
 * ponte e' l'**unico** consumatore dei log della libreria
 * (`llama_log_set(talos_log_bridge, nullptr)`), quindi filtrare qui spegne
 * ogni riga di livello DEBUG di TUTTA llama.cpp, non solo questa.
 *
 * ## Come si riaccende
 *
 * `log.tag.TalosLlama` — la proprieta' standard di Android per il livello di
 * un tag, la stessa che legge `__android_log_is_loggable`:
 *
 *     adb shell setprop log.tag.TalosLlama D   # poi riavvia l'app
 *
 * Non una proprieta' inventata da noi: `V`/`D` accendono, tutto il resto (e
 * l'assenza, che e' il caso di serie) lascia spento. Letta UNA VOLTA
 * all'inizializzazione con `__system_property_get` invece che a ogni riga,
 * perche' rileggerla per token rimetterebbe un costo per token per evitarne un
 * altro. ⛔ `__android_log_is_loggable` sarebbe la via idiomatica, ma l'NDK la
 * dichiara `__INTRODUCED_IN(30)` e il nostro `minSdk` e' **26**
 * (`android/variables.gradle:22`): non si linkerebbe sui telefoni che
 * sosteniamo.
 *
 * ⛔ DEBUG si distingue a mano invece di lasciarlo cadere nel `default`: li'
 * finiscono anche `GGML_LOG_LEVEL_NONE` e `..._CONT`, che sono la stampa
 * ordinaria e la continuazione di riga di upstream — spegnerle insieme al
 * DEBUG toglierebbe messaggi che non c'entrano niente con questo difetto.
 */
/**
 * ⛔ SOLO DIAGNOSI — una manopola di sistema per provare una cura SUL PAD senza
 * ricompilare, letta una volta all'apertura del contesto.
 *
 * `setprop talos.esperimento.<nome> <valore>` via adb. Sul telefono di una
 * persona la proprieta' non esiste e questa funzione torna la stringa vuota:
 * nessun comportamento cambia. Un esperimento che passa diventa una regola
 * scritta nel codice, e la proprieta' resta per il prossimo.
 *
 * Nata per D-45 (11/09/2026): «GPU + finestra scorrevole + riuso della KV =
 * risposte in coreano». La cura candidata e' `swa_full` — la cache SWA a
 * dimensione piena invece dell'anello da `n_swa + n_ubatch` celle — e si prova
 * solo cosi': stessa build, stessa chat, proprieta' accesa e spenta.
 */
static std::string talos_esperimento(const char * nome) {
    char valore[PROP_VALUE_MAX] = {0};
    const std::string chiave = std::string("talos.esperimento.") + nome;
    if (__system_property_get(chiave.c_str(), valore) <= 0) return {};
    return valore;
}

/**
 * D-45 — le due manopole dell'esperimento, applicate a `ctx_params` PRIMA di
 * creare il contesto. Vale sia per la prima apertura sia per la ricostruzione
 * del contesto (stessa regola in due posti, o la seconda apertura perde cio'
 * che la prima aveva).
 *
 * @return vero se la cache SWA sara' a dimensione piena: chi calcola il
 *     divieto di riuso deve saperlo.
 */
static bool talos_applica_esperimenti(llama_context_params & ctx_params,
                                      const llama_model * model, bool fuori_dalla_cpu) {
    const int32_t finestra = llama_model_n_swa(model);
    bool swa_piena = false;
    if (fuori_dalla_cpu && finestra > 0 && talos_esperimento("swa_full") == "1") {
        ctx_params.swa_full = true;
        swa_piena = true;
        TALOS_LOGI("ESPERIMENTO D-45: swa_full acceso (finestra %d, cache SWA a dimensione piena)",
                   finestra);
    }
    if (talos_esperimento("fa") == "off") {
        ctx_params.flash_attn_type = LLAMA_FLASH_ATTN_TYPE_DISABLED;
        TALOS_LOGI("ESPERIMENTO D-45: Flash Attention spenta a mano");
    }
    return swa_piena;
}

static bool talos_log_debug_acceso() {
    static const bool acceso = [] {
        char valore[PROP_VALUE_MAX] = {0};
        if (__system_property_get("log.tag." TALOS_TAG, valore) <= 0) return false;
        return valore[0] == 'V' || valore[0] == 'D';
    }();
    return acceso;
}

void talos_log_bridge(ggml_log_level level, const char * text, void * /*user*/) {
    if (text == nullptr) return;
    // I log di llama.cpp finiscono in logcat: senza, un caricamento fallito sul
    // telefono è un valore di ritorno nullo e nient'altro. I livelli si
    // rispettano invece di appiattirli su INFO: il caricamento di un modello
    // stampa una riga per tensore, e centinaia di righe a INFO seppelliscono
    // l'unica che conta.
    int priority;
    switch (level) {
        case GGML_LOG_LEVEL_ERROR: priority = ANDROID_LOG_ERROR; break;
        case GGML_LOG_LEVEL_WARN:  priority = ANDROID_LOG_WARN;  break;
        case GGML_LOG_LEVEL_INFO:  priority = ANDROID_LOG_INFO;  break;
        case GGML_LOG_LEVEL_DEBUG:
            // Il filtro sta PRIMA di `__android_log_print` e non dentro il
            // livello di logcat: `-s TalosLlama:V` chiede a logd di mostrarle,
            // ma la riga a quel punto e' gia' stata formattata e gia' scritta.
            if (!talos_log_debug_acceso()) return;
            priority = ANDROID_LOG_DEBUG;
            break;
        default:                   priority = ANDROID_LOG_DEBUG; break;
    }
    __android_log_print(priority, TALOS_TAG, "%s", text);
}
/**
 * ⛔ Porta `stderr` dentro logcat, una volta sola.
 *
 * ## Perche' serve, con un caso vero
 *
 * llama.cpp scrive i propri errori di dettaglio con `fprintf(stderr, ...)`. Su
 * Android `stderr` non va da nessuna parte: il messaggio esiste, e nessuno lo
 * legge mai. MISURATO il 2026-08-08: la grammatica per 46 tool non si compila e
 * il registro dice soltanto «failed to parse grammar» — che e' il testo
 * dell'eccezione, non la diagnosi. La diagnosi vera, con la regola e il punto in
 * cui il parser si e' fermato, la scrive il parser su `stderr` e finiva nel
 * nulla. Lo stesso era gia' successo con `ggml_abort` dentro `llama_decode`:
 * l'app moriva e il tombstone non diceva perche'.
 *
 * ## Come
 *
 * Una pipe: `stderr` scrive dentro, un filo legge fuori e ripete su logcat. E'
 * il metodo che usa l'esempio Android di llama.cpp. Il filo e' `detach`ato e
 * vive quanto il processo — non c'e' niente da chiudere, e chiuderlo
 * significherebbe tornare a perdere i messaggi.
 */
void portaStderrNelLog() {
    static bool gia_fatto = false;
    if (gia_fatto) return;
    gia_fatto = true;

    static int tubo[2];
    if (pipe(tubo) != 0) return;
    // Senza buffer: un errore che arriva a meta' e' peggio di uno che tarda.
    setvbuf(stderr, nullptr, _IONBF, 0);
    dup2(tubo[1], STDERR_FILENO);

    std::thread([] {
        char pezzo[512];
        std::string riga;
        for (;;) {
            const ssize_t letti = read(tubo[0], pezzo, sizeof(pezzo) - 1);
            if (letti <= 0) return;
            pezzo[letti] = '\0';
            riga += pezzo;
            size_t fine;
            while ((fine = riga.find('\n')) != std::string::npos) {
                if (fine > 0) TALOS_LOGE("%s", riga.substr(0, fine).c_str());
                riga.erase(0, fine + 1);
            }
            // Una riga senza fine riga non si perde: si tiene per il pezzo dopo.
            if (riga.size() > 4096) { TALOS_LOGE("%s", riga.c_str()); riga.clear(); }
        }
    }).detach();
}


void talos_init_once(const std::string & library_dir, const std::string & opencl_cache_dir) {
    std::call_once(g_init_once, [&library_dir, &opencl_cache_dir]() {
        llama_log_set(talos_log_bridge, nullptr);
        // Con GGML_BACKEND_DL i backend sono .so caricati a runtime, e ggml li
        // cerca ELENCANDO una cartella (`fs::directory_iterator` in
        // ggml-backend-reg.cpp). Le sue supposizioni — la cartella
        // dell'eseguibile, quella corrente — su Android valgono
        // `/system/bin/app_process` e `/`: nessuna delle due contiene niente.
        // Quindi il percorso glielo diciamo noi, ed è quello che Android
        // riserva alle librerie di QUESTA applicazione.
        portaStderrNelLog();
        /**
         * P0-1 — la cache dei binari OpenCL compilati (`cl-program-cache.cpp`,
         * upstream, invariata da settimane) è completa e gratis, MA su Android
         * il suo percorso di default legge `std::filesystem::temp_directory_
         * path()`, che a sua volta cerca `TMPDIR` — mai impostata in un
         * contesto app Android (verificato leggendo `default_cache_dir()`: il
         * commento stesso del sorgente upstream lo dice esplicitamente). Senza
         * questa riga la cache si autodisabilita in silenzio ad ogni processo,
         * ed è quasi certamente la causa dei 4,7-6,6 s di ricompilazione
         * misurati al primo messaggio (vedi design.md).
         *
         * ⛔ DEVE avvenire prima di qualunque possibile allocazione di un
         * buffer OpenCL — `cl_program_cache_init()` viene chiamato da
         * `ggml_backend_opencl_buffer_type_alloc_buffer()` (verificato nel
         * sorgente vendored), che è ben più tardi nel flusso (alla prima
         * apertura di un modello con offload). Qui, in `talos_init_once`,
         * arriva con ampio margine — e una volta sola per processo, come
         * `call_once` garantisce per tutto il resto di questa funzione.
         *
         * ⛔ `setenv`, non un parametro nascosto: `GGML_OPENCL_KERNEL_CACHE_DIR`
         * è l'unico varco che il codice vendored legge (`std::getenv`) — non
         * esiste un parametro C++ equivalente da passare più in basso senza
         * toccare il submodule, che il piano sorgente vieta esplicitamente.
         */
        if (!opencl_cache_dir.empty()) {
            setenv("GGML_OPENCL_KERNEL_CACHE_DIR", opencl_cache_dir.c_str(), 1);
        }
        if (!library_dir.empty()) {
            ggml_backend_load_all_from_path(library_dir.c_str());
        } else {
            ggml_backend_load_all();
        }
        llama_backend_init();
        const size_t registered = ggml_backend_reg_count();
        TALOS_LOGI("backend registrati: %zu (da %s)", registered,
                   library_dir.empty() ? "(percorsi predefiniti)" : library_dir.c_str());
        // ⛔ Punto 2 (01/10/2026): la patch 0001 era sparita dal motore spedito in silenzio. Si dice a ogni avvio
        // se ogni backend sa fermarsi a metà grafo (lo Stop durante una lettura lunga del prompt).
        for (size_t indice = 0; indice < registered; ++indice) {
            ggml_backend_reg_t reg = ggml_backend_reg_get(indice);
            TALOS_LOGI("stop a metà grafo: %s = %s", ggml_backend_reg_name(reg),
                       ggml_backend_reg_get_proc_address(reg, "ggml_backend_set_abort_callback") != nullptr ? "sì" : "no");
        }
        if (registered == 0) {
            // Un motore senza backend non è un motore lento: non carica nulla.
            // Detto qui, dove la causa è ancora visibile, invece che più tardi
            // come un modello che «non si apre».
            TALOS_LOGE("nessun backend: la cartella %s non contiene libggml-*.so. "
                       "Su Android serve extractNativeLibs=true, altrimenti le "
                       "librerie restano dentro l'APK e non sono elencabili.",
                       library_dir.c_str());
        }
    });
}

std::string jstring_to_utf8(JNIEnv * env, jstring value) {
    if (value == nullptr) return {};
    const char * raw = env->GetStringUTFChars(value, nullptr);
    if (raw == nullptr) return {};
    std::string out(raw);
    env->ReleaseStringUTFChars(value, raw);
    return out;
}

/**
 * Il prompt formattato dal template del modello, senza toccare una sessione.
 *
 * Estratto perche' serve in due posti che non condividono niente: la chat, che
 * ha un modello aperto, e il PIANIFICATORE, che ha solo un vocabolario. Le
 * regole del formato — Jinja eseguito, tool passati al template, ragionamento
 * gestito dal template — devono essere le stesse in entrambi, o il conteggio
 * fatto prima descriverebbe un prompt diverso da quello che parte.
 */
std::string talos_apply_chat_template(common_chat_templates * templates, JNIEnv * env,
                                      jstring messagesJson,
                                      jstring toolsJson, bool pensa) {
    if (templates == nullptr || messagesJson == nullptr) return {};

    common_chat_templates_inputs inputs;
    inputs.add_generation_prompt = true;
    const std::string messages = jstring_to_utf8(env, messagesJson);
    try {
        inputs.messages = common_chat_msgs_parse_oaicompat(common_json::parse(messages));
    } catch (const std::exception &) {
        // Anche il testo dell'eccezione di un parser può citare il frammento
        // rifiutato: il codice stabile basta, la conversazione non va in log.
        TALOS_LOGE("messaggi chat non interpretabili");
        return {};
    }
    if (inputs.messages.empty()) return {};
    const std::string tools = jstring_to_utf8(env, toolsJson);
    if (!tools.empty()) {
        try {
            inputs.tools = common_chat_tools_parse_oaicompat(common_json::parse(tools));
            inputs.tool_choice = COMMON_CHAT_TOOL_CHOICE_AUTO;
        } catch (const std::exception &) {
            // Un tool illeggibile non spegne il conteggio: si procede senza,
            // e il numero sara' un po' piu' basso del vero — che e' la
            // direzione innocua, perche' il tetto si controlla comunque dopo.
        }
    }
    inputs.use_jinja = true;
    inputs.reasoning_format = COMMON_REASONING_FORMAT_AUTO;
    /**
     * ⛔ IL RAGIONAMENTO SI CHIEDE, e non lo chiedevamo mai.
     *
     * `enable_thinking` nasce a `true` in llama.cpp e noi non lo toccavamo:
     * quindi TALOS domandava a Qwen3 di ragionare **anche per «ciao»**,
     * ignorando l'impostazione della persona. MISURATO sul Pad il 2026-08-08:
     * per rispondere «Ciao! Come posso aiutarti oggi?» il modello ha prodotto
     * **105 token**, di cui una decina di risposta e il resto di pensiero — a
     * 4,3 token al secondo sono venticinque secondi spesi per non dire niente.
     *
     * Non e' censura del ragionamento: e' non pagarlo dove nessuno l'ha
     * chiesto. Chi lo accende continua ad averlo.
     */
    inputs.enable_thinking = pensa;
    try {
        return common_chat_templates_apply(templates, inputs).prompt.str();
    } catch (const std::exception &) {
        return {};
    }
}

/**
 * ⛔ Vero se, DANDOGLI ATTREZZI, llama.cpp produce una grammatica per questo
 * template. Vedi il perche' esteso su `grammarForTools`.
 *
 * ⛔ Un fallimento qui e' «non lo so», e «non lo so» si scrive **false**: chi
 * legge deve poter distinguere «vincolabile» da tutto il resto, e promuovere
 * un'eccezione a «si'» sarebbe la bugia comoda.
 */
static bool talos_template_produce_grammatica(common_chat_templates * templates) {
    try {
        common_chat_templates_inputs inputs;
        inputs.use_jinja = true;
        inputs.add_generation_prompt = true;
        common_chat_msg messaggio;
        messaggio.role = "user";
        messaggio.content = "ciao";
        inputs.messages = { messaggio };
        // Un attrezzo finto, con uno schema minimo: senza attrezzi nessun
        // handler costruisce una grammatica, e la risposta sarebbe sempre no.
        common_chat_tool attrezzo;
        attrezzo.name = "talos_probe";
        attrezzo.description = "probe";
        attrezzo.parameters = R"({"type":"object","properties":{"a":{"type":"string"}},"required":["a"]})";
        inputs.tools = { attrezzo };
        return !common_chat_templates_apply(templates, inputs).grammar.empty();
    } catch (const std::exception &) {
        return false;
    }
}

/**
 * ⭐⭐⭐ SE IL RAGIONAMENTO DI QUESTO MODELLO SI PUO' SPEGNERE — chiesto al
 * template, non a una tabella di nomi.
 *
 * ## Il fatto, misurato sul Pad l'11/09/2026
 *
 * `LFM2.5-2.6B-Q4_0` in chat: **10,7 s alla prima parola** contro **3,1 s al
 * primo token del motore**. I 7,6 secondi in mezzo non sono nostri e non sono
 * lentezza: sono ~130 token di ragionamento in inglese che il modello scrive
 * prima di rispondere, e che noi separiamo correttamente dalla risposta.
 *
 * ⛔ E la chat chiedeva gia' `enable_thinking = false` — il ragionamento nella
 * nostra interfaccia nasce spento. Non e' servito a niente.
 *
 * ## Perche' la domanda non ha una risposta sola
 *
 * `common_chat_templates_support_enable_thinking()` esiste upstream, ma
 * risponde a una domanda diversa: legge `params.supports_thinking`, e il
 * parser LFM2 lo mette a `true` **incondizionatamente**
 * (`common/parsers/lfm2.cpp:39`). Dice «questo modello ragiona», non «lo
 * puoi spegnere».
 *
 * La bandierina arriva fino al Jinja — `common_chat_template_direct_apply_impl`
 * la inietta nel contesto (`chat.cpp:910`) — quindi se il template la LEGGE,
 * il prompt cambia; se la ignora, resta identico byte per byte.
 *
 * ⇒ ⭐ La prova e' il CONFRONTO, ed e' la stessa che usa upstream per
 * analizzare i template (`common/chat-diff-analyzer.cpp:541-543`: applica due
 * volte e confronta le varianti). Due applicazioni, stesso messaggio, sola
 * differenza `enable_thinking`: se i due prompt sono diversi, l'interruttore
 * esiste davvero su QUESTO file.
 *
 * ⛔ Niente elenchi di nomi di modello: `nothing-hardcoded-must-adapt`. Un
 * modello nuovo di Hugging Face risponde da solo, il giorno che entra nel
 * telefono.
 *
 * ⛔ In dubbio, NO: un template che lancia, uno che non si applica, un errore
 * qualunque valgono «non spegnibile». Promettere un interruttore che non c'e'
 * e' peggio che non offrirlo.
 */
static bool talos_template_spegne_il_ragionamento(common_chat_templates * templates) {
    try {
        const auto prompt_con = [&](bool pensa) {
            common_chat_templates_inputs inputs;
            inputs.use_jinja = true;
            inputs.add_generation_prompt = true;
            common_chat_msg messaggio;
            messaggio.role = "user";
            messaggio.content = "ciao";
            inputs.messages = { messaggio };
            inputs.enable_thinking = pensa;
            return common_chat_templates_apply(templates, inputs).prompt.str();
        };
        const std::string acceso = prompt_con(true);
        const std::string spento = prompt_con(false);
        // ⛔ Due prompt vuoti sono uguali fra loro e non provano niente: un
        // template che non si applica direbbe «spegnibile» per silenzio.
        if (acceso.empty() || spento.empty()) return false;
        return acceso != spento;
    } catch (const std::exception &) {
        return false;
    }
}

/**
 * La mappa delle capability del Jinja DEL GGUF, non una classificazione
 * indovinata dal nome del modello. Il template può contenere IP, istruzioni o
 * testo dell'utente: qui attraversano il confine soltanto tre booleani stabili.
 */
std::string talos_template_capabilities_json(common_chat_templates * templates) {
    if (templates == nullptr) return {};
    try {
        const std::map<std::string, bool> caps = common_chat_templates_get_caps(templates);
        const auto value_of = [&caps](const char * key) {
            const auto found = caps.find(key);
            // Un campo assente non è supporto implicito. L'API upstream
            // corrente lo restituisce sempre; il ripiego protegge un futuro
            // cambiamento di forma senza promuovere una sintassi inesistente.
            return found != caps.end() && found->second;
        };
        nlohmann::ordered_json out;
        out["supportsTools"] = value_of("supports_tools");
        out["supportsToolCalls"] = value_of("supports_tool_calls");
        out["supportsSystemRole"] = value_of("supports_system_role");

        /*
         * ⭐⭐⭐ SE UNA GRAMMATICA POTRA' TENERE LE CHIAMATE — il quarto booleano,
         * e senza di lui non si vedeva la differenza fra due modelli che
         * «supportano gli strumenti».
         *
         * ## Il fatto, misurato sul Pad l'11/09/2026
         *
         * Alla domanda «Come ti chiami», `Llama-3.2-3B-Instruct-Q4_0` ha
         * risposto cosi' — testo grezzo, dalla riga di diagnosi:
         *
         *   {"name": "tool_details", "parameters": {"names": "['library_list', …]"}}
         *   {"name": "library_list", "parameters": {}}
         *
         * Due chiamate a strumenti al posto di un nome, e `names` come
         * **stringa** dove il nostro schema vuole un array. Nel log:
         * `formato di chat: peg-native (tool: 5, grammatica: no)`.
         *
         * ⛔ In `common/chat.cpp` del sottomodulo pinnato ci sono handler
         * dedicati per gemma4, lfm2, qwen3-coder, gpt-oss, ministral, kimi,
         * deepseek e altri: ognuno costruisce **la propria grammatica**. Per
         * Llama 3.x non ce n'e' nessuno, si cade sul percorso nativo, e
         * `params.grammar` resta vuota. Senza grammatica quel valore sbagliato
         * **puo'** nascere; con una, non potrebbe.
         *
         * ## Perche' si applica il template invece di dedurlo dal nome
         *
         * ⛔ Un elenco di modelli «buoni» scritto a mano invecchia al primo
         * aggiornamento del sottomodulo — un handler nuovo lo smentirebbe in
         * silenzio. Qui si CHIEDE: si applica il template con **un attrezzo
         * finto**, e si guarda se llama.cpp ha prodotto una grammatica. E' la
         * stessa domanda che il motore si fara' davvero, posta prima.
         *
         * ⛔ L'attrezzo finto non tocca niente e non esce da qui: serve solo
         * perche' senza attrezzi nessun handler produce una grammatica, e la
         * risposta sarebbe «no» per tutti.
         */
        out["grammarForTools"] = talos_template_produce_grammatica(templates);
        /*
         * ⛔ Il quinto booleano. Senza, «questo modello ragiona» e «questo
         * modello ragiona e non puoi farne a meno» sono la stessa riga — e
         * sono sette secondi di differenza per messaggio.
         */
        out["thinkingCanBeDisabled"] = talos_template_spegne_il_ragionamento(templates);
        return out.dump();
    } catch (const std::exception &) {
        TALOS_LOGE("capability del template non leggibili");
        return {};
    }
}


/**
 * ⛔⛔⛔ LA SERRATURA DEL MOTORE — e sta FUORI dalla sessione, di proposito.
 *
 * Il difetto che chiude: applyGrammar() esegue common_sampler_free(session->sampler)
 * e rimette un campionatore nuovo, mentre nativeGenerate() dereferenzia lo stesso
 * puntatore per campionare. Due thread, uno libera e l'altro legge: non una race
 * di valore, un USE-AFTER-FREE.
 *
 * ## Perché GLOBALE e non un campo di talos_session
 *
 * Perché nativeClose() distrugge la sessione. Una serratura che vive dentro
 * l'oggetto distrutto non può proteggere la sua stessa distruzione: se un thread
 * la sta aspettando quando l'oggetto muore, il comportamento non è definito —
 * si sarebbe scambiato un difetto con uno più difficile da vedere.
 *
 * Una serratura globale sopravvive a qualunque sessione, quindi anche la chiusura
 * può prenderla. E non costa niente: TALOS tiene aperto un modello alla volta.
 *
 * ## ⛔ Chi NON la prende, e non è una svista
 *
 *     nativeTokensProduced    atomico
 *     nativeTextSoFar         text_lock suo
 *     nativeCancel            atomico
 *     nativeLastTimings       tempi_lock suo
 *     nativeParseReplyPartial legge session->chat, che nessuno scrive durante il giro
 *
 * Sono le VEDETTE: il loro mestiere è rispondere «a che punto sei?» MENTRE la
 * generazione va avanti. Se prendessero questa serratura aspetterebbero la fine
 * della generazione per dire a che punto è — cioè risponderebbero sempre alla
 * domanda sbagliata, e la barra di avanzamento si riempirebbe tutta insieme
 * alla fine. E `cancel` in particolare aspetterebbe la cosa che deve fermare.
 *
 * ⛔ La si prende solo agli ingressi JNI, mai negli helper: applyGrammar() è
 * chiamata da dentro un ingresso già chiuso a chiave, e prenderla di nuovo
 * bloccherebbe il thread contro se stesso.
 */
static std::mutex g_motore;

talos_session * as_session(jlong handle) {
    return reinterpret_cast<talos_session *>(handle);
}

/**
 * Rimette in piedi il campionatore con la grammatica che il template ha
 * restituito — ed e' questo che trasforma «il modello prova a chiamare un tool»
 * in «la chiamata e' valida per costruzione».
 *
 * GBNF vincola l'uscita, e la documentazione di llama.cpp e' esplicita su cosa
 * costa: «The JSON schema is only used to constrain the model output and is not
 * injected into the prompt» — quindi non consuma contesto, che su un 4B conta.
 *
 * PIGRA, e non e' un dettaglio. Una grammatica sempre attiva costringerebbe il
 * modello a emettere una chiamata a OGNI messaggio, anche a «ciao»: i
 * `grammar_triggers` sono i punti in cui il vincolo si accende, e senza di loro
 * un modello con dei tool offerti smetterebbe semplicemente di parlare
 * italiano.
 *
 * I `preserved_tokens` vanno tradotti da stringhe a identificativi, perche' il
 * campionatore ragiona su token e non su testo. Si tengono solo quelli che il
 * vocabolario rende con UN token: una stringa che ne produce due non e' un
 * token speciale di questo modello, e proteggerla a meta' non vuol dire niente.
 */
void applyGrammar(talos_session * session) {
    common_params_sampling sampling = session->sampling;
    if (session->chat.grammar.empty()) {
        sampling.grammar = common_grammar();
        sampling.grammar_lazy = false;
        sampling.grammar_triggers.clear();
        sampling.preserved_tokens.clear();
    } else {
        sampling.grammar = common_grammar(COMMON_GRAMMAR_TYPE_TOOL_CALLS, session->chat.grammar);
        sampling.grammar_lazy = session->chat.grammar_lazy;
        sampling.grammar_triggers = session->chat.grammar_triggers;
        sampling.preserved_tokens.clear();
        size_t protetti_scartati = 0;
        for (const std::string & piece : session->chat.preserved_tokens) {
            const std::vector<llama_token> ids =
                    common_tokenize(session->vocab, piece, /*add_special*/ false, /*parse_special*/ true);
            if (ids.size() == 1) sampling.preserved_tokens.insert(ids[0]);
            else protetti_scartati += 1;
        }
        /*
         * ⛔ Gli INNESCHI, stampati per nome.
         *
         * MISURATO il 2026-08-08: dopo che la grammatica ha ricominciato a
         * compilare, il modello locale ha smesso di emettere chiamate — e ha
         * risposto «Fatto, torcia spenta» senza aver fatto niente. La
         * grammatica e' PIGRA con **un solo innesco**: se quell'innesco non
         * scatta, il vincolo non si accende mai e non esce nessuna chiamata.
         *
         * Finche' il registro diceva soltanto «grammatica: pigra» non c'era
         * niente su cui lavorare. Un innesco ha un tipo e una parola: si
         * scrivono, e la prossima volta si sa se il modello quella parola la
         * produce oppure no. Stesso rimedio della GBNF da 55.871 byte, dove
         * bastava vedere il messaggio del parser.
         */
        for (const common_grammar_trigger & innesco : sampling.grammar_triggers) {
            TALOS_LOGI("  innesco: tipo=%d valore=\"%.80s\"",
                       (int) innesco.type, innesco.value.c_str());
        }
        if (protetti_scartati > 0) {
            // Un token protetto che il vocabolario rende con PIU' di un token
            // non e' protetto a meta': non lo e' affatto.
            TALOS_LOGI("  token protetti scartati (non atomici): %zu", protetti_scartati);
        }
    }

    common_sampler * rebuilt = nullptr;
    try {
        rebuilt = common_sampler_init(session->model, sampling);
    } catch (const std::exception & failure) {
        /**
         * `common_sampler_init` NON segnala una GBNF non compilabile con
         * `nullptr`: lancia `std::runtime_error`. Se esce da JNI, libc++ chiama
         * terminate() e Android abbatte l'intera app — il tombstone C2 lo ha
         * provato con Qwen3 e il toolset reale.
         *
         * Il server ufficiale dello stesso pin cattura questa eccezione al
         * proprio confine. Qui il contratto di prodotto e' piu' tollerante: il
         * template e il parser restano validi, quindi perdiamo soltanto il
         * vincolo per costruzione e lasciamo che il modello risponda.
         */
        /*
         * ⛔ Il MOTIVO, non solo il fatto. MISURATO sul Pad il 2026-08-08: la
         * GBNF pigra non si carica, e senza vincolo il modello riscrive la
         * chiamata come testo libero — cinque volte per una torcia sola. Finche'
         * il registro diceva soltanto «failed to parse grammar» non c'era niente
         * su cui lavorare: ne' quanto e' lunga, ne' da dove comincia, ne' se e'
         * arrivata vuota. Ora la prima riga si vede, e con quella si va avanti.
         */
        const std::string & gbnf = session->chat.grammar;
        TALOS_LOGE("grammatica non applicabile (%s), riprovo senza vincolo", failure.what());
        TALOS_LOGE("  GBNF: %zu byte, pigra=%s, %zu inneschi, %zu token protetti",
                   gbnf.size(),
                   session->chat.grammar_lazy ? "si" : "no",
                   session->chat.grammar_triggers.size(),
                   session->chat.preserved_tokens.size());
        TALOS_LOGE("  inizio: %.200s", gbnf.empty() ? "(vuota)" : gbnf.c_str());
    }

    if (rebuilt == nullptr && !session->chat.grammar.empty()) {
        // Ripartire dai parametri BASE e' importante: riusare `sampling`
        // riproporrebbe la stessa grammatica; tenere il sampler precedente
        // potrebbe invece trascinare la grammatica del turno prima.
        common_params_sampling fallback = session->sampling;
        try {
            rebuilt = common_sampler_init(session->model, fallback);
        } catch (const std::exception & fallback_failure) {
            // Anche il piano B sta dentro il confine. In questo caso si tiene
            // il sampler vivo precedente: una risposta puo' fallire, il
            // processo no.
            TALOS_LOGE("campionatore senza grammatica non costruibile (%s)", fallback_failure.what());
            return;
        }
    }

    if (rebuilt == nullptr) {
        TALOS_LOGE("campionatore non ricostruito, tengo quello precedente");
        return;
    }
    if (session->sampler != nullptr) common_sampler_free(session->sampler);
    session->sampler = rebuilt;
}

} // namespace

extern "C" {

/**
 * Registra i backend, una volta sola, dalla cartella delle librerie dell'app.
 * Va chiamata prima di ogni altra cosa; chiamarla due volte non fa niente.
 *
 * @param openClCacheDir P0-1 — una cartella scrivibile e persistente fra
 *     processi per i binari OpenCL compilati, oppure vuota per lasciare la
 *     cache al suo destino di sempre (disabilitata su Android, vedi
 *     talos_init_once). Il chiamante Java la calcola da
 *     {@code Context.getCodeCacheDir()}: qui non esiste un Context da cui
 *     dedurla.
 */
JNIEXPORT void JNICALL
Java_ai_talos_TalosLlamaNative_nativeInit(JNIEnv * env, jclass, jstring libraryDir,
                                          jstring openClCacheDir) {
    talos_init_once(jstring_to_utf8(env, libraryDir), jstring_to_utf8(env, openClCacheDir));
}

/**
 * ⛔ PKLA Qualcomm 2.1 b (owner, 01/10/2026) — carica UN modulo backend per
 * percorso, dopo l'avvio. Serve all'NPU: il suo modulo ha un nome che
 * `ggml_backend_load_all_from_path` ignora, e entra nel registro solo quando
 * il lato Java ha verificato che le condizioni Qualcomm sono accettate
 * (`TalosNpuTerms`). `ggml_backend_load` è l'API pubblica di upstream, la
 * stessa usata dalla diagnosi `nativeProbeBackendLoad`.
 */
JNIEXPORT jboolean JNICALL
Java_ai_talos_TalosLlamaNative_nativeLoadBackendModule(JNIEnv * env, jclass, jstring pathJ) {
    std::lock_guard<std::mutex> serratura(g_motore);
    const std::string percorso = jstring_to_utf8(env, pathJ);
    if (percorso.empty()) return JNI_FALSE;
    const size_t prima = ggml_backend_reg_count();
    ggml_backend_reg_t reg = ggml_backend_load(percorso.c_str());
    if (reg == nullptr) {
        TALOS_LOGE("modulo NPU non caricato: %s", percorso.c_str());
        return JNI_FALSE;
    }
    TALOS_LOGI("modulo NPU caricato: %s (%s), backend registrati %zu -> %zu",
               percorso.c_str(), ggml_backend_reg_name(reg), prima, ggml_backend_reg_count());
    return JNI_TRUE;
}

/**
 * ⛔ SOLO RICERCA — il trace HIT/MISS/SAVE della cache di P0-1, a richiesta.
 *
 * `GGML_OPENCL_KERNEL_CACHE_DEBUG=1` fa scrivere a `cl-program-cache.cpp` una
 * riga per kernel su stderr, con un contatore che vive quanto il processo —
 * `portaStderrNelLog()` la porta a logcat, tag TalosLlama (verificato: NON
 * "TALOS" — il primo tentativo di leggerla ha cercato il tag sbagliato).
 * Non è nella produzione:
 * un log per kernel (qui, 181 su un modello da 1,7B) sarebbe rumore per
 * chiunque non stia misurando esattamente questo.
 *
 * ⛔ Va chiamata DOPO `nativeInit` (che ha già impostato la env var della
 * cartella) e PRIMA della prima apertura di un modello con offload — la
 * stessa finestra di `talos_esiste_dispositivo_offload`, perché
 * `cl_program_cache_init()` legge `getenv` una volta sola, alla prima
 * `alloc_buffer` del backend OpenCL.
 */
JNIEXPORT void JNICALL
Java_ai_talos_TalosLlamaNative_nativeEnableOpenClCacheDebugTraceForResearch(JNIEnv *, jclass) {
    setenv("GGML_OPENCL_KERNEL_CACHE_DEBUG", "1", 1);
}

/**
 * ⛔ SOLO RICERCA — il CONTROLLO dell'esperimento A/B/C del piano sorgente
 * (§6.5): con la cache esplicitamente spenta, ogni kernel deve ricompilare
 * SEMPRE, ad ogni processo, senza eccezioni — è la riprova che i guadagni
 * misurati con la cache accesa vengono davvero da lei, non da qualcos'altro
 * (un binario del modello già caldo, un driver che cachea per conto suo).
 *
 * ⛔ SOVRASCRIVE quanto impostato da `nativeInit` per QUESTO processo:
 * `talos_init_once` gira una volta sola (`call_once`), quindi va chiamata
 * DOPO `ensureReady` per avere l'ultima parola — stessa finestra di
 * `nativeEnableOpenClCacheDebugTraceForResearch`, prima della prima apertura
 * con offload.
 */
JNIEXPORT void JNICALL
Java_ai_talos_TalosLlamaNative_nativeDisableOpenClCacheForResearch(JNIEnv *, jclass) {
    setenv("GGML_OPENCL_KERNEL_CACHE_DIR", "off", 1);
}

/**
 * ⛔ SOLO RICERCA — P2-4, la sonda per CR-03: il piazzamento REALE dei nodi
 * del grafo per backend, dal log dello scheduler upstream
 * (`ggml_backend_sched_print_assignments`, `ggml-backend.cpp`), non da
 * un'ipotesi. `livello=1` stampa solo gli split, `livello=2` anche il
 * dettaglio per nodo (op, tensore, backend assegnato) — quello che CR-03
 * chiede. Confermato via ricerca web che è la stessa leva nota fuori da
 * questa sessione (discussione ggml-org/llama.cpp #10780).
 *
 * ⛔ `getenv("GGML_SCHED_DEBUG")` si legge UNA VOLTA SOLA, dentro
 * `ggml_backend_sched_new` — che gira alla creazione del contesto, non ad
 * ogni compute. Va chiamata PRIMA della prima apertura di un modello in
 * questo processo, o non ha alcun effetto su quella sessione.
 */
JNIEXPORT void JNICALL
Java_ai_talos_TalosLlamaNative_nativeSetSchedDebugForResearch(JNIEnv *, jclass, jint livello) {
    setenv("GGML_SCHED_DEBUG", std::to_string(livello).c_str(), 1);
}

/** La build di llama.cpp, per l'impronta dei prefissi congelati. */
JNIEXPORT jstring JNICALL
Java_ai_talos_TalosLlamaNative_nativeEngineBuild(JNIEnv * env, jclass) {
    const char * info = llama_build_info();
    return env->NewStringUTF(info == nullptr ? "" : info);
}

/**
 * ⭐ Punto 2 (01/10/2026) — compila i programmi OpenCL SENZA un modello.
 *
 * Il backend OpenCL compila tutti i suoi programmi (185 `build_program_from_source`) al primo `alloc_buffer`
 * sul suo tipo di buffer (`ggml-opencl.cpp:12789-12795`, `load_cl_kernels`), salvando ogni binario nella cache
 * su disco. Un buffer da un byte basta a farlo: sul Pad sono i ~16 s (41-69 nella build debuggable) che la prima apertura GPU dopo un
 * aggiornamento pagava davanti alla persona. `load_cl_kernels` gira una volta per processo (`kernels_loaded`):
 * dopo questa chiamata, un'apertura nello stesso processo non compila né legge niente.
 *
 * ⭐ Passo 2 (01/10/2026): con le patch 0003 e 0004 i programmi di un formato di peso e le varianti della flash
 * attention si compilano al primo uso, e finiscono nella cache su disco. Per non pagarli al primo messaggio, qui
 * si «riscaldano» i modelli installati SENZA caricarne i pesi: dai soli metadati del GGUF si ricavano i formati dei
 * tensori e le forme dell'attenzione, e sul backend OpenCL si calcola un grafo minuscolo con quelle forme:
 *  - un tensore 256×16 per formato, scritto con `set_tensor`: la 0003 carica lì il gruppo del formato
 *    (stesse forme di `test-backend-ops` MUL_MAT, 1009/1009 sul Pad);
 *  - FLASH_ATTN_EXT con q f32, k/v f16 e q8_0 (i due tipi di cache KV che la chat apre), maschera f16,
 *    per n_q 1 (decodifica) e 8 (lettura del prompt). Le varianti si scelgono per (tipo, dk, dv), non per n_kv
 *    né per il rapporto GQA (`ggml_opencl_ensure_fa_variant`): sono le stesse dell'inferenza vera.
 * Un nodo che il backend non regge (`supports_op`) non si calcola: llama.cpp lo manderebbe alla CPU.
 *
 * ⛔ Chi chiama la serializza con le aperture (la coda `worker`, e la prova che aspetta): il codice upstream non
 * protegge `load_cl_kernels` da due thread.
 *
 * @return i millisecondi spesi, o -1 se non c'è un dispositivo OpenCL (o non si lascia allocare).
 */
static int64_t talos_gguf_intero(const gguf_context * gguf, const std::string & chiave);
static int64_t talos_gguf_elemento(const gguf_context * gguf, int64_t indice, size_t j);

/** Un intero che può essere scritto per strato (array): il più grande. 0 se manca. */
static int64_t talos_gguf_intero_o_massimo(const gguf_context * gguf, const std::string & chiave) {
    const int64_t indice = gguf_find_key(gguf, chiave.c_str());
    if (indice < 0) return 0;
    if (gguf_get_kv_type(gguf, indice) != GGUF_TYPE_ARRAY) return talos_gguf_intero(gguf, chiave);
    int64_t massimo = 0;
    for (size_t j = 0; j < gguf_get_arr_n(gguf, indice); ++j) {
        massimo = std::max(massimo, talos_gguf_elemento(gguf, indice, j));
    }
    return massimo;
}

/** La forma dell'attenzione che il riscaldamento deve imitare. */
struct talos_forma_fa {
    int64_t dk = 0, dv = 0, teste = 0, teste_kv = 0;
    bool operator<(const talos_forma_fa & o) const {
        return std::tie(dk, dv, teste, teste_kv) < std::tie(o.dk, o.dv, o.teste, o.teste_kv);
    }
};

/** Formati dei pesi e forme dell'attenzione di un GGUF, dai soli metadati. Falso se il file non si legge. */
static bool talos_riscaldo_dal_gguf(const std::string & percorso, std::set<ggml_type> & formati,
                                    std::set<talos_forma_fa> & forme) {
    gguf_init_params params = { /*.no_alloc =*/ true, /*.ctx =*/ nullptr };
    gguf_context * gguf = gguf_init_from_file(percorso.c_str(), params);
    if (gguf == nullptr) return false;
    for (int64_t t = 0; t < gguf_get_n_tensors(gguf); ++t) formati.insert(gguf_get_tensor_type(gguf, t));

    std::string arch;
    const int64_t chiave = gguf_find_key(gguf, "general.architecture");
    if (chiave >= 0) arch = gguf_get_val_str(gguf, chiave);
    const int64_t embd     = talos_gguf_intero(gguf, arch + ".embedding_length");
    const int64_t teste    = talos_gguf_intero_o_massimo(gguf, arch + ".attention.head_count");
    int64_t       teste_kv = talos_gguf_intero_o_massimo(gguf, arch + ".attention.head_count_kv");
    if (teste_kv <= 0 || teste <= 0 || teste % teste_kv != 0) teste_kv = teste;
    if (teste > 0) {
        talos_forma_fa forma;
        forma.teste    = teste;
        forma.teste_kv = teste_kv;
        forma.dk = talos_gguf_intero(gguf, arch + ".attention.key_length");
        if (forma.dk <= 0 && embd > 0) forma.dk = embd / teste;
        forma.dv = talos_gguf_intero(gguf, arch + ".attention.value_length");
        if (forma.dv <= 0) forma.dv = forma.dk;
        if (forma.dk > 0) forme.insert(forma);
        // Gli strati a finestra (Gemma, …) possono avere un'altra testa.
        talos_forma_fa swa = forma;
        swa.dk = talos_gguf_intero(gguf, arch + ".attention.key_length_swa");
        swa.dv = talos_gguf_intero(gguf, arch + ".attention.value_length_swa");
        if (swa.dk > 0) { if (swa.dv <= 0) swa.dv = swa.dk; forme.insert(swa); }
    }
    gguf_free(gguf);
    return true;
}

/** Il riscaldamento dei formati e della flash attention. Restituisce quanti nodi FA ha calcolato. */
static int talos_riscalda_sulla_gpu(ggml_backend_dev_t gpu, const std::set<ggml_type> & formati,
                                    const std::set<talos_forma_fa> & forme, std::string & fatto) {
    // I formati che la 0003 carica pigri (`talos_load_cl_kernels_for_type`).
    static const ggml_type PIGRI[] = {
        GGML_TYPE_Q4_0, GGML_TYPE_Q4_1, GGML_TYPE_Q5_0, GGML_TYPE_Q5_1, GGML_TYPE_Q8_0, GGML_TYPE_Q1_0,
        GGML_TYPE_IQ4_NL, GGML_TYPE_MXFP4, GGML_TYPE_Q4_K, GGML_TYPE_Q5_K, GGML_TYPE_Q6_K,
    };
    ggml_backend_t backend = ggml_backend_dev_init(gpu, nullptr);
    if (backend == nullptr) return 0;

    // 1) i formati: un set_tensor ciascuno.
    {
        ggml_init_params ip = { ggml_tensor_overhead() * 16, nullptr, /*.no_alloc =*/ true };
        ggml_context * ctx = ggml_init(ip);
        std::vector<ggml_tensor *> pesi;
        for (ggml_type tipo : PIGRI) {
            if (formati.count(tipo) == 0 || 256 % ggml_blck_size(tipo) != 0) continue;
            pesi.push_back(ggml_new_tensor_2d(ctx, tipo, 256, 16));
            fatto += std::string(fatto.empty() ? "" : ",") + ggml_type_name(tipo);
        }
        if (!pesi.empty()) {
            ggml_backend_buffer_t buffer = ggml_backend_alloc_ctx_tensors(ctx, backend);
            if (buffer != nullptr) {
                for (ggml_tensor * t : pesi) {
                    std::vector<uint8_t> zeri(ggml_nbytes(t), 0);
                    ggml_backend_tensor_set(t, zeri.data(), 0, zeri.size());
                }
                ggml_backend_buffer_free(buffer);
            }
        }
        ggml_free(ctx);
    }

    // 2) la flash attention, con i due tipi di cache KV dell'app: la chat apre in f16 se ci sta, altrimenti in
    //    q8_0 (`localAdapter.ts`, la scelta della cache); f32_f16 e q8_0 sono famiglie di varianti diverse.
    int calcolati = 0;
    for (const talos_forma_fa & forma : forme) {
        for (ggml_type tipo_kv : { GGML_TYPE_F16, GGML_TYPE_Q8_0 })
        for (int64_t n_q : { (int64_t) 1, (int64_t) 8 }) {
            const int64_t n_kv = 256;
            ggml_init_params ip = { ggml_tensor_overhead() * 8 + ggml_graph_overhead(), nullptr, /*.no_alloc =*/ true };
            ggml_context * ctx = ggml_init(ip);
            ggml_tensor * q    = ggml_new_tensor_3d(ctx, GGML_TYPE_F32,  forma.dk, n_q,  forma.teste);
            ggml_tensor * k    = ggml_new_tensor_3d(ctx, tipo_kv, forma.dk, n_kv, forma.teste_kv);
            ggml_tensor * v    = ggml_new_tensor_3d(ctx, tipo_kv, forma.dv, n_kv, forma.teste_kv);
            ggml_tensor * mask = ggml_new_tensor_2d(ctx, GGML_TYPE_F16,  n_kv, n_q);
            ggml_tensor * fa   = ggml_flash_attn_ext(ctx, q, k, v, mask, 1.0f / std::sqrt((float) forma.dk), 0.0f, 0.0f);
            ggml_prec_set_acc(fa, GGML_PREC_F32);
            if (ggml_backend_supports_op(backend, fa)) {
                ggml_cgraph * grafo = ggml_new_graph(ctx);
                ggml_build_forward_expand(grafo, fa);
                ggml_backend_buffer_t buffer = ggml_backend_alloc_ctx_tensors(ctx, backend);
                if (buffer != nullptr) {
                    ggml_backend_buffer_clear(buffer, 0);
                    if (ggml_backend_graph_compute(backend, grafo) == GGML_STATUS_SUCCESS) calcolati++;
                    ggml_backend_buffer_free(buffer);
                }
            }
            ggml_free(ctx);
        }
        fatto += " fa" + std::to_string(forma.dk) + "/" + std::to_string(forma.dv);
    }
    ggml_backend_free(backend);
    return calcolati;
}

JNIEXPORT jlong JNICALL
Java_ai_talos_TalosLlamaNative_nativePrepareOpenClPrograms(JNIEnv * env, jclass, jobjectArray modelPaths) {
    ggml_backend_dev_t gpu = nullptr;
    for (size_t indice = 0; indice < ggml_backend_dev_count(); ++indice) {
        ggml_backend_dev_t dispositivo = ggml_backend_dev_get(indice);
        ggml_backend_reg_t reg = ggml_backend_dev_backend_reg(dispositivo);
        const char * nome = reg == nullptr ? nullptr : ggml_backend_reg_name(reg);
        if (nome != nullptr && std::strcmp(nome, "OpenCL") == 0) { gpu = dispositivo; break; }
    }
    if (gpu == nullptr) return -1;
    ggml_backend_buffer_type_t tipo = ggml_backend_dev_buffer_type(gpu);
    if (tipo == nullptr) return -1;
    const auto inizio = std::chrono::steady_clock::now();
    ggml_backend_buffer_t buffer = ggml_backend_buft_alloc_buffer(tipo, 1);
    if (buffer == nullptr) return -1;
    ggml_backend_buffer_free(buffer);
    const long long comuni = std::chrono::duration_cast<std::chrono::milliseconds>(
            std::chrono::steady_clock::now() - inizio).count();

    std::set<ggml_type> formati;
    std::set<talos_forma_fa> forme;
    int letti = 0;
    const jsize quanti = modelPaths == nullptr ? 0 : env->GetArrayLength(modelPaths);
    for (jsize i = 0; i < quanti; ++i) {
        auto * percorso = (jstring) env->GetObjectArrayElement(modelPaths, i);
        if (percorso == nullptr) continue;
        if (talos_riscaldo_dal_gguf(jstring_to_utf8(env, percorso), formati, forme)) letti++;
        env->DeleteLocalRef(percorso);
    }
    std::string fatto;
    const int nodi = letti == 0 ? 0 : talos_riscalda_sulla_gpu(gpu, formati, forme, fatto);
    const long long ms = std::chrono::duration_cast<std::chrono::milliseconds>(
            std::chrono::steady_clock::now() - inizio).count();
    TALOS_LOGI("GPU preparata: programmi comuni in %lld ms; %d modelli su %d riscaldati (%s, %d nodi FA) in %lld ms",
               comuni, letti, (int) quanti, fatto.c_str(), nodi, ms - comuni);
    return (jlong) ms;
}

JNIEXPORT jstring JNICALL
Java_ai_talos_TalosLlamaNative_nativeBackends(JNIEnv * env, jclass) {
    std::string names;
    for (size_t index = 0; index < ggml_backend_reg_count(); index += 1) {
        if (!names.empty()) names += ",";
        names += ggml_backend_reg_name(ggml_backend_reg_get(index));
    }
    return env->NewStringUTF(names.c_str());
}

/**
 * ⛔ L'INVENTARIO STRUTTURATO — perché l'elenco qui sopra non basta a decidere.
 *
 * `nativeBackends()` restituisce «CPU,OpenCL» e sembra una risposta. Non lo è:
 * dice che un registry si è REGISTRATO, non che esponga un dispositivo, non
 * QUALE, e non che quel dispositivo possa reggere un offload. Con due
 * acceleratori caricati insieme, scegliere «la GPU» a partire da questa stringa
 * significa lasciare decidere all'ORDINE con cui le librerie si sono caricate.
 *
 * Qui si chiede al motore, dispositivo per dispositivo, con
 * `ggml_backend_dev_get_props` — che è l'unica fonte che conosce nome canonico,
 * tipo, memoria e capacità. Il nome canonico è ciò che
 * `ggml_backend_dev_by_name` rimette in `llama_model_params.devices`: senza di
 * lui il targeting esplicito non esiste.
 *
 * ⛔ Le capacità sono QUATTRO, non cinque. La struttura
 * `ggml_backend_dev_caps` di questa build espone `async`, `host_buffer`,
 * `buffer_from_host_ptr` ed `events`. Un campo «mmap» non esiste, e inventarlo
 * qui vorrebbe dire scrivere un `false` che sembra una misura: chi legge
 * l'artifact non saprebbe distinguere «non supportato» da «mai chiesto».
 *
 * Diagnostico e basta: non apre niente, non alloca niente sul dispositivo, e
 * non cambia il comportamento di un'apertura. Si può chiamare prima di sapere
 * se un modello esiste.
 */
// ⛔ `enum` NON è decorazione. In `ggml-backend.h` convivono l'enum
// `ggml_backend_dev_type` e una FUNZIONE che si chiama identica
// (`ggml_backend_dev_type(ggml_backend_dev_t)`), e in C++ il nome della
// funzione nasconde il tag del tipo: senza `enum` il compilatore legge il
// parametro come un nome di funzione e rifiuta. È il motivo per cui upstream
// scrive `enum ggml_backend_dev_type` ovunque, anche in C++.
static const char * talos_device_type_name(enum ggml_backend_dev_type type) {
    switch (type) {
        case GGML_BACKEND_DEVICE_TYPE_CPU:   return "CPU";
        case GGML_BACKEND_DEVICE_TYPE_GPU:   return "GPU";
        case GGML_BACKEND_DEVICE_TYPE_IGPU:  return "IGPU";
        case GGML_BACKEND_DEVICE_TYPE_ACCEL: return "ACCEL";
        case GGML_BACKEND_DEVICE_TYPE_META:  return "META";
    }
    // Nessun `default:` sopra, apposta: se upstream aggiunge un tipo, il
    // compilatore lo segnala qui invece di lasciarlo scivolare in «unknown»
    // dentro un artifact di misura.
    return "unknown";
}

/**
 * ⛔⛔ SOLO RICERCA — PERCHÉ un backend non si è caricato.
 *
 * MISURATO il 2026-08-20, e questa sonda esiste per un fallimento che non
 * diceva niente. Con `libggml-opencl.so` da 3.198.104 byte presente nella
 * cartella nativa del telefono, il registro conteneva **un solo** backend:
 *
 *     load_backend: loaded CPU backend from …/libggml-cpu-android_armv8.6_1.so
 *     backend registrati: 1
 *
 * Nessun errore, nessuna riga, nessuna traccia. La causa è nella sorgente che
 * spediamo: `ggml_backend_load_all_from_path` sceglie
 *
 *     #ifdef NDEBUG
 *         bool silent = true;
 *
 * e la nostra build è `Release`, quindi NDEBUG è definito e **ogni fallimento
 * di caricamento è muto per costruzione**.
 *
 * ⇒ `ggml_backend_load()` è la stessa strada con `silent = false`: prova ad
 * aprire una libreria per percorso e, se fallisce, stampa `dl_error()`. Qui si
 * prova ogni `libggml-*.so` della cartella e si dice, per ognuna, se è entrata
 * e con quale errore no.
 *
 * ⛔ Non è un doppione dell'inventario: l'inventario dice CHI c'è, questa dice
 * **perché qualcuno manca**. Sono le due metà della stessa domanda, e finora ne
 * avevamo una sola.
 */
JNIEXPORT jstring JNICALL
Java_ai_talos_TalosLlamaNative_nativeProbeBackendLoad(JNIEnv * env, jclass, jstring libraryDir) {
    const std::string cartella = jstring_to_utf8(env, libraryDir);
    nlohmann::ordered_json out;
    out["directory"] = cartella;

    nlohmann::ordered_json tentativi = nlohmann::ordered_json::array();
    if (cartella.empty()) {
        out["attempts"] = tentativi;
        out["error"] = "cartella delle librerie native non indicata";
        return env->NewStringUTF(out.dump().c_str());
    }

    const size_t prima = ggml_backend_reg_count();
    DIR * apertura = opendir(cartella.c_str());
    if (apertura == nullptr) {
        out["attempts"] = tentativi;
        out["error"] = std::string("cartella non elencabile: ") + strerror(errno);
        return env->NewStringUTF(out.dump().c_str());
    }

    while (struct dirent * voce = readdir(apertura)) {
        const std::string nome = voce->d_name;
        // Solo i backend dinamici di ggml: aprire a caso ogni `.so` dell'app
        // caricherebbe librerie che non c'entrano, con effetti che nessuno ha
        // chiesto.
        if (nome.rfind("libggml-", 0) != 0) continue;
        if (nome.size() < 4 || nome.compare(nome.size() - 3, 3, ".so") != 0) continue;

        const std::string percorso = cartella + "/" + nome;
        nlohmann::ordered_json tentativo;
        tentativo["library"] = nome;
        // ⛔ L'errore lo stampa ggml su logcat con `dl_error()`. Qui si registra
        // l'ESITO; il motivo si legge accanto, nella stessa corsa.
        ggml_backend_reg_t reg = ggml_backend_load(percorso.c_str());
        tentativo["loaded"] = reg != nullptr;
        if (reg != nullptr) {
            const char * nome_reg = ggml_backend_reg_name(reg);
            tentativo["registry"] = nome_reg == nullptr ? "" : nome_reg;
            tentativo["deviceCount"] = (uint64_t) ggml_backend_reg_dev_count(reg);
        }
        TALOS_LOGI("sonda di caricamento: %s → %s", nome.c_str(),
                   reg != nullptr ? "caricata" : "RIFIUTATA (motivo sopra, da ggml)");
        tentativi.push_back(tentativo);
    }
    closedir(apertura);

    out["attempts"] = tentativi;
    out["registriesBefore"] = (uint64_t) prima;
    out["registriesAfter"] = (uint64_t) ggml_backend_reg_count();
    return env->NewStringUTF(out.dump().c_str());
}

JNIEXPORT jstring JNICALL
Java_ai_talos_TalosLlamaNative_nativeBackendInventory(JNIEnv * env, jclass) {
    nlohmann::ordered_json out;
    nlohmann::ordered_json registries = nlohmann::ordered_json::array();

    for (size_t reg_index = 0; reg_index < ggml_backend_reg_count(); reg_index += 1) {
        ggml_backend_reg_t reg = ggml_backend_reg_get(reg_index);
        if (reg == nullptr) continue;

        nlohmann::ordered_json entry;
        const char * reg_name = ggml_backend_reg_name(reg);
        entry["name"] = reg_name == nullptr ? "" : reg_name;
        // ⛔ Punto 2 (01/10/2026): la patch 0001 (Stop su GPU 1,4 s → 32 ms) era sparita dal motore spedito senza
        // che nessuno se ne accorgesse. Qui si legge dal binario vero se il backend sa interrompersi a metà grafo.
        entry["abortCallback"] = ggml_backend_reg_get_proc_address(reg, "ggml_backend_set_abort_callback") != nullptr;

        nlohmann::ordered_json devices = nlohmann::ordered_json::array();
        for (size_t dev_index = 0; dev_index < ggml_backend_reg_dev_count(reg); dev_index += 1) {
            ggml_backend_dev_t device = ggml_backend_reg_dev_get(reg, dev_index);
            if (device == nullptr) continue;

            // Azzerata a mano: `get_props` riempie i campi che conosce, e un
            // campo lasciato indietro da una build futura leggerebbe memoria
            // dello stack. Un numero casuale in un artifact di misura è peggio
            // di un campo assente, perché ha l'aria di un dato.
            ggml_backend_dev_props props {};
            ggml_backend_dev_get_props(device, &props);

            nlohmann::ordered_json described;
            described["name"] = props.name == nullptr ? "" : props.name;
            described["description"] = props.description == nullptr ? "" : props.description;
            described["type"] = talos_device_type_name(props.type);
            // `device_id` è NULL quando il backend non ne ha uno — su Android è
            // il caso normale, e `null` lo dice meglio di una stringa vuota.
            if (props.device_id == nullptr) {
                described["deviceId"] = nullptr;
            } else {
                described["deviceId"] = props.device_id;
            }
            described["memoryFree"] = (uint64_t) props.memory_free;
            described["memoryTotal"] = (uint64_t) props.memory_total;

            nlohmann::ordered_json caps;
            caps["async"] = props.caps.async;
            caps["hostBuffer"] = props.caps.host_buffer;
            caps["bufferFromHostPtr"] = props.caps.buffer_from_host_ptr;
            caps["events"] = props.caps.events;
            described["caps"] = caps;

            devices.push_back(described);
        }
        entry["devices"] = devices;
        registries.push_back(entry);
    }

    out["registries"] = registries;
    return env->NewStringUTF(out.dump().c_str());
}

/**
 * ⛔⛔ SOLO RICERCA — P1-1, la topologia CPU VERA, non un nome di chip scritto
 * a mano.
 *
 * Diagnostico puro: non alloca niente, non crea nessun thread pool. Il
 * lifecycle rischioso (CR-07 del piano sorgente: use-after-free/deadlock su
 * pool nativi) resta un blocco separato, costruito DOPO che questa lettura è
 * verificata sul dispositivo vero.
 */
JNIEXPORT jstring JNICALL
Java_ai_talos_TalosLlamaNative_nativeCpuTopology(JNIEnv * env, jclass) {
    bool affinitaLeggibile = false;
    std::vector<talos_core_cpu> topologia = talos_leggi_topologia_cpu(&affinitaLeggibile);

    nlohmann::ordered_json out;
    nlohmann::ordered_json cores = nlohmann::ordered_json::array();
    for (const auto & core : topologia) {
        nlohmann::ordered_json riga;
        riga["index"]    = core.index;
        riga["online"]   = core.online;
        riga["capacity"] = core.capacity;
        // `allowed` resta `null` quando l'affinity non si legge affatto -
        // `false` direbbe "vietato", `null` dice "non lo sappiamo", e sono
        // due fatti diversi.
        riga["allowed"] = affinitaLeggibile ? nlohmann::ordered_json(core.allowed) : nlohmann::ordered_json(nullptr);
        cores.push_back(riga);
    }

    out["cores"] = cores;
    out["affinityReadable"] = affinitaLeggibile;
    return env->NewStringUTF(out.dump().c_str());
}

/**
 * ⛔⛔ SOLO RICERCA — P2-2, le feature CPU VERE, mai dedotte dal nome
 * commerciale del SoC (design.md §9.3: "do not infer features from SoC
 * marketing names").
 *
 * ⛔⛔⛔ CAMBIO DI ROTTA rispetto al piano, scoperto SUL CODICE prima di
 * scrivere produzione: il piano diceva "dalle API ggml reali"
 * (`ggml_cpu_has_neon()` e affini) — ma quelle funzioni vivono SOLO dentro
 * `ggml-cpu.c`, ricompilato una volta per CIASCUNA delle librerie-variante
 * di `GGML_CPU_ALL_VARIANTS=ON` (`ggml-cpu-android_armv8.0_1` ...
 * `android_armv9.2_2`, verificate nel log di build), mai linkate
 * direttamente in `talos_llama` (`target_link_libraries` porta solo
 * `llama llama-common android log`, verificato in CMakeLists.txt — 7
 * `undefined symbol` a conferma). Anche forzando il link di UNA variante,
 * la risposta sarebbe quella COMPILATA in quella variante (es. sempre
 * `dotprod=0` nella variante armv8.0), non quella del device reale — un
 * dato plausibile ma FALSO, peggio di nessun dato.
 *
 * ⭐ Sostituito con lettura diretta del kernel via `getauxval(AT_HWCAP /
 * AT_HWCAP2)` (bionic, da API 18 — minSdk qui è 26; pattern confermato su
 * developer.android.com/ndk/guides/cpu-features), la stessa famiglia di
 * tecnica già in uso in `nativeCpuTopology()` sopra (leggere il sistema
 * invece di passare da ggml). Ogni feature prova prima `HWCAP_X`, poi
 * `HWCAP2_X`: due fonti indipendenti (kernel.org, header uapi grezzo)
 * concordavano sui NOMI ma non su QUALE dei due vettori porta ciascun bit
 * — con la catena `#elif defined(...)` il codice resta corretto in
 * entrambi i casi, e se l'header dell'NDK non definisce nessuno dei due
 * nomi il campo torna `null` (mai un `false` silenzioso spacciato per "il
 * device non ce l'ha" — stessa disciplina di `quantizationVersion: null`
 * in P2-6).
 *
 * ⛔ `sveBytes` (lunghezza vettore SVE, `prctl(PR_SVE_GET_VL)`) OMESSO:
 * interfaccia non verificata da fonte primaria in questo giro di ricerca
 * web — un campo assente è meglio di un campo inventato.
 *
 * ⛔ `kleidiBackendRegistered` NON è in questo snapshot: la funzione
 * pubblica `ggml_backend_cpu_kleidiai_buffer_type()` vive in un header
 * privato di `ggml-cpu/kleidiai/`, mai esposto nelle directory di include
 * di questo target, e collegarlo richiederebbe toccare l'API pubblica di
 * ggml — fuori scope per un blocco di sola lettura. CR-18 (bytes/tensori
 * per buffer type, la prova vera che i kernel sono usati) resta un blocco
 * successivo dichiarato, non questo.
 */
// Il file è dentro un `extern "C" { ... }` (riga 1064): senza riaprire
// linkage C++ qui, questi helper interni erediterebbero linkage C, e
// `std::optional<bool>` come tipo di ritorno non ha un ABI C definito
// (warning reale del compilatore, non cosmetico — mai chiamati da fuori
// questa unità di compilazione, ma la firma resta scorretta finché non
// torna C++).
extern "C++" {
namespace {

struct TalosHwcap {
    unsigned long base;   // getauxval(AT_HWCAP)
    unsigned long estesa; // getauxval(AT_HWCAP2)
};

TalosHwcap talos_leggi_hwcap() {
    return TalosHwcap{ getauxval(AT_HWCAP), getauxval(AT_HWCAP2) };
}

std::optional<bool> talos_ha_neon(const TalosHwcap &h) {
#if defined(HWCAP_ASIMD)
    return (h.base & HWCAP_ASIMD) != 0;
#elif defined(HWCAP2_ASIMD)
    return (h.estesa & HWCAP2_ASIMD) != 0;
#else
    return std::nullopt;
#endif
}

std::optional<bool> talos_ha_dotprod(const TalosHwcap &h) {
#if defined(HWCAP_ASIMDDP)
    return (h.base & HWCAP_ASIMDDP) != 0;
#elif defined(HWCAP2_ASIMDDP)
    return (h.estesa & HWCAP2_ASIMDDP) != 0;
#else
    return std::nullopt;
#endif
}

std::optional<bool> talos_ha_matmul_int8(const TalosHwcap &h) {
#if defined(HWCAP_I8MM)
    return (h.base & HWCAP_I8MM) != 0;
#elif defined(HWCAP2_I8MM)
    return (h.estesa & HWCAP2_I8MM) != 0;
#else
    return std::nullopt;
#endif
}

std::optional<bool> talos_ha_sve(const TalosHwcap &h) {
#if defined(HWCAP_SVE)
    return (h.base & HWCAP_SVE) != 0;
#elif defined(HWCAP2_SVE)
    return (h.estesa & HWCAP2_SVE) != 0;
#else
    return std::nullopt;
#endif
}

std::optional<bool> talos_ha_sve2(const TalosHwcap &h) {
#if defined(HWCAP_SVE2)
    return (h.base & HWCAP_SVE2) != 0;
#elif defined(HWCAP2_SVE2)
    return (h.estesa & HWCAP2_SVE2) != 0;
#else
    return std::nullopt;
#endif
}

std::optional<bool> talos_ha_sme(const TalosHwcap &h) {
#if defined(HWCAP_SME)
    return (h.base & HWCAP_SME) != 0;
#elif defined(HWCAP2_SME)
    return (h.estesa & HWCAP2_SME) != 0;
#else
    return std::nullopt;
#endif
}

std::optional<bool> talos_ha_sme2(const TalosHwcap &h) {
#if defined(HWCAP_SME2)
    return (h.base & HWCAP_SME2) != 0;
#elif defined(HWCAP2_SME2)
    return (h.estesa & HWCAP2_SME2) != 0;
#else
    return std::nullopt;
#endif
}

void talos_metti(nlohmann::ordered_json &out, const char *chiave, std::optional<bool> valore) {
    if (valore.has_value()) {
        out[chiave] = *valore;
    } else {
        out[chiave] = nullptr;
    }
}

} // namespace
} // extern "C++" — da qui in poi si torna dentro l'`extern "C"` di riga 1064

JNIEXPORT jstring JNICALL
Java_ai_talos_TalosLlamaNative_nativeCpuFeaturesForResearch(JNIEnv * env, jclass) {
    const TalosHwcap h = talos_leggi_hwcap();
    nlohmann::ordered_json out;
    talos_metti(out, "neon", talos_ha_neon(h));
    talos_metti(out, "dotprod", talos_ha_dotprod(h));
    talos_metti(out, "matmulInt8", talos_ha_matmul_int8(h));
    talos_metti(out, "sve", talos_ha_sve(h));
    talos_metti(out, "sve2", talos_ha_sve2(h));
    talos_metti(out, "sme", talos_ha_sme(h));
    talos_metti(out, "sme2", talos_ha_sme2(h));
    return env->NewStringUTF(out.dump().c_str());
}

/**
 * ⛔⛔ SOLO RICERCA — P2-1 blocco A. Costruisce lo speculatore `ngram-mod`
 * su una sessione GIÀ APERTA e lo appende alla sessione stessa — nessuna
 * chiamata da `nativeOpen` lo fa mai, questo export è l'UNICA porta.
 *
 * ⛔ Costruisce e basta: nessun `begin`/`process`/`draft`/`accept` qui, e
 * quindi nessun effetto sul testo generato da questa sessione — il blocco
 * B collegherà quel lato. Questo export prova solo che il lifecycle
 * (costruzione, e poi distruzione a `nativeClose` via `unique_ptr`) è
 * sicuro col motore reale, non un mock.
 *
 * @return true se lo speculatore è pronto; false se l'handle non è
 *     valido o `common_speculative_init` è tornato nullptr.
 */
JNIEXPORT jboolean JNICALL
Java_ai_talos_TalosLlamaNative_nativeConstructSpeculatorForResearch(
        JNIEnv *, jclass, jlong handle, jint nMatch, jint nMax) {
    std::lock_guard<std::mutex> serratura(g_motore);
    talos_session * session = as_session(handle);
    if (session == nullptr) return JNI_FALSE;

    session->speculator = std::make_unique<TalosSpeculator>((int32_t) nMatch, (int32_t) nMax);
    if (!session->speculator->pronto()) {
        TALOS_LOGE("speculatore ngram-mod non costruito");
        session->speculator.reset();
        return JNI_FALSE;
    }
    return JNI_TRUE;
}

/**
 * ⛔⛔ SOLO RICERCA — P2-1, la domanda che decide la forma del blocco B:
 * questo contesto sa togliere solo un PEZZO di sequenza (`PART`/`RS` — il
 * giro di verifica speculativa può limitarsi a un `llama_memory_seq_rm`
 * dopo un rifiuto parziale), o solo TUTTA la sequenza in blocco (`FULL` —
 * serve la macchina di checkpoint/snapshot completa dell'esempio
 * upstream, `common_prompt_checkpoint`)? Verificato dal motore vero
 * (`common_context_can_seq_rm`, `common/common.cpp`), mai assunto da un
 * nome di modello: due famiglie diverse potrebbero rispondere diverso.
 *
 * ⛔⛔⛔ EFFETTO COLLATERALE REALE, non cosmetico: la sonda upstream
 * **svuota la memoria del contesto** (`llama_memory_clear`, due volte,
 * prima e dopo un decode di prova) per poter provare la rimozione. Da
 * chiamare SOLO su una sessione appena aperta, mai su una con una
 * conversazione vera in corso — esattamente come la usa questo export,
 * su un handle appena tornato da `nativeOpenTargeted`.
 *
 * @return "no" · "part" · "full" · "rs" (vedi `common_context_seq_rm_type`)
 *     — oppure stringa vuota se l'handle non è valido.
 */
JNIEXPORT jstring JNICALL
Java_ai_talos_TalosLlamaNative_nativeContextSeqRmCapabilityForResearch(
        JNIEnv * env, jclass, jlong handle) {
    std::lock_guard<std::mutex> serratura(g_motore);
    talos_session * session = as_session(handle);
    if (session == nullptr || session->ctx == nullptr) return env->NewStringUTF("");

    switch (common_context_can_seq_rm(session->ctx)) {
        case COMMON_CONTEXT_SEQ_RM_TYPE_NO:   return env->NewStringUTF("no");
        case COMMON_CONTEXT_SEQ_RM_TYPE_PART: return env->NewStringUTF("part");
        case COMMON_CONTEXT_SEQ_RM_TYPE_FULL: return env->NewStringUTF("full");
        case COMMON_CONTEXT_SEQ_RM_TYPE_RS:   return env->NewStringUTF("rs");
    }
    return env->NewStringUTF("");
}

/**
 * ⛔⛔ SOLO RICERCA — impone la famiglia di affinity da usare alla PROSSIMA
 * apertura (o ricostruzione) di contesto. Vale per i valori dell'enum
 * `talos_affinity_famiglia` — `0` (DEFAULT) torna al comportamento di
 * produzione, nessuna maschera esplicita.
 *
 * ⛔ Non tocca un contesto già aperto: il pool si crea/ricrea solo
 * dentro `talos_avvia_threadpool`, chiamata da `talos_apri_modello` e
 * `nativeReopenContext`. Per cambiare l'affinity di un motore già in
 * piedi, chi chiama deve rifare il contesto — lo stesso vincolo che vale
 * già per `microBatch`.
 */
JNIEXPORT void JNICALL
Java_ai_talos_TalosLlamaNative_nativeSetAffinityFamilyForResearch(
        JNIEnv *, jclass, jint famigliaDecode, jint famigliaPrefill) {
    g_famiglia_affinity_decode.store((int) famigliaDecode, std::memory_order_relaxed);
    g_famiglia_affinity_prefill.store((int) famigliaPrefill, std::memory_order_relaxed);
    TALOS_LOGI("famiglia affinity di ricerca impostata: decode=%d prefill=%d",
               (int) famigliaDecode, (int) famigliaPrefill);
}

/**
 * ⛔⛔ SOLO RICERCA — il bersaglio dell'offload, DETTO e non dedotto.
 *
 * `n_gpu_layers` dice QUANTI strati spostare, non DOVE. Finché c'è un solo
 * acceleratore la domanda non si pone; con OpenCL e Vulkan caricati insieme
 * «la GPU» diventa quella che il registry elenca per prima, cioè quella che
 * l'ordine di caricamento delle librerie ha deciso al posto nostro. Un
 * benchmark che nasce così misura un backend che nessuno ha scelto.
 *
 * `llama_model_params.devices` è una lista NULL-terminata, ed è il contratto —
 * letto in `tools/llama-bench/llama-bench.cpp` e `common/arg.cpp` di upstream,
 * non dedotto:
 *
 *  - lista assente (`nullptr`)  → il motore sceglie da solo («auto»). È il
 *                                 comportamento di produzione, e resta intatto.
 *  - lista col solo `nullptr`   → **nessun offload**, esplicitamente. Non è la
 *                                 stessa cosa della precedente: qui la CPU è
 *                                 una decisione, non un ripiego.
 *  - lista di dispositivi       → esattamente quelli, in quest'ordine.
 *
 * ⛔ QUI NON SI INDOVINA. Non esiste «prendi la prima GPU»: si nomina un
 * dispositivo, oppure si nomina un registry che ne espone **uno solo** — e
 * allora non c'è nessuna scelta da fare. Un registry con due dispositivi e
 * nessun nome è un errore parlante che li ELENCA, non una scelta silenziosa.
 *
 * ⛔ E la CPU non entra mai nella lista. Non è una nostra convenzione: upstream
 * rifiuta con «invalid device» qualunque nome che risolva a un dispositivo di
 * tipo CPU, sia in `arg.cpp` sia in `llama-bench`. La CPU resta comunque allo
 * scheduler come ripiego per le operazioni che l'acceleratore non regge.
 *
 * @param dispositivi il vettore che ospiterà la lista. ⛔ Deve sopravvivere a
 *     `llama_model_load_from_file`: il motore riceve `data()`, non una copia.
 * @return vero se il bersaglio è stato risolto; falso con `errore` compilato.
 */

/**
 * ⭐⭐⭐ B1 — la domanda che conta per `gpuLayersEffective` NON è "è stato
 * chiesto un bersaglio esplicito" - `talos_risolvi_bersaglio` torna
 * `scelto="auto"` (non vuoto!) anche nel percorso di produzione, quello che
 * NON chiede niente e lascia decidere a `llama.cpp` da sé
 * (`model_params.devices = nullptr`, vedi il commento sopra). Un test
 * strumentato REALE l'ha scoperto (`runtimeSnapshotAgreesWithTheSeparate
 * GettersItReplaces`, fallito la prima volta con `bersaglioScelto="auto"`
 * su un'apertura CPU pura) - non dedotto rileggendo il codice.
 *
 * La domanda giusta: esiste ALMENO UN dispositivo non-CPU registrato in
 * QUESTA build? Se la risposta è no (questa build di debug, senza
 * `-PtalosResearchBackend=opencl`, non ha `libggml-opencl.so`), nessun
 * `gpuLayers` richiesto - esplicito o «auto» - può aver spostato niente:
 * non c'è nessun posto dove spostarlo.
 */
/**
 * ⛔ QUANTI, non «ce n'è almeno uno» — e la differenza serve a chi legge.
 *
 * Zero è un fatto forte: significa che in QUESTA build nessuna richiesta di
 * offload può essere stata onorata, quindi «gira su CPU» si sa per
 * costruzione invece di doverlo dedurre. Uno o più significa che un bersaglio
 * esiste, e allora — se nessuno lo ha NOMINATO — dove siano finiti gli strati
 * resta una cosa che l'header pubblico di llama.cpp non dice: verificato il
 * 2026-09-10, `include/llama.h` non espone nessuna funzione che leghi un
 * tensore al dispositivo che lo ospita, solo una riga di log
 * (`src/llama-model.cpp:1678`).
 *
 * ⇒ Il conteggio è ciò che permette al lato TS di distinguere «CPU per
 * costruzione» da «non lo so», invece di scrivere «CPU» in tutti e due i
 * casi. Un «non lo so» scritto come «CPU» è esattamente il difetto che questa
 * campagna sta togliendo di mezzo.
 */
static int talos_conta_dispositivi_offload() {
    int quanti = 0;
    for (size_t reg_index = 0; reg_index < ggml_backend_reg_count(); reg_index += 1) {
        ggml_backend_reg_t reg = ggml_backend_reg_get(reg_index);
        if (reg == nullptr) continue;
        for (size_t dev_index = 0; dev_index < ggml_backend_reg_dev_count(reg); dev_index += 1) {
            ggml_backend_dev_t device = ggml_backend_reg_dev_get(reg, dev_index);
            if (device == nullptr) continue;
            if (ggml_backend_dev_type(device) != GGML_BACKEND_DEVICE_TYPE_CPU) quanti += 1;
        }
    }
    return quanti;
}

static bool talos_esiste_dispositivo_offload() {
    return talos_conta_dispositivi_offload() > 0;
}

static bool talos_risolvi_bersaglio(const std::string & backend,
                                    const std::string & dispositivo,
                                    int gpuLayers,
                                    std::vector<ggml_backend_dev_t> & dispositivi,
                                    std::string & errore,
                                    std::string & scelto) {
    dispositivi.clear();
    scelto.clear();

    // Nessuna richiesta: il motore decide come ha sempre fatto.
    if (backend.empty() && dispositivo.empty()) {
        /*
         * ⛔⛔ 0.1.52, cura 2 — TRANNE con zero strati: allora la CPU si nomina.
         *
         * Con `devices = nullptr` llama.cpp aggiunge da sé OGNI GPU registrata
         * (`src/llama.cpp:221-285`), anche con `n_gpu_layers = 0`; e in AUTO
         * basta un dispositivo senza `caps.mmap_support` per spegnere mmap
         * (`src/llama-model.cpp:1576-1585`). OpenCL lo dichiara falso
         * (`ggml-opencl.cpp:14211`) ⇒ ogni apertura CPU leggeva il file intero
         * (`load_mode = none`), il doppio della RAM al picco, e un OOM su
         * Qwen3-4B (`LEDGER-MOTORE-A3…:139-140`).
         * `[nullptr]` è la lista vuota terminata che llama.cpp legge a
         * `src/llama.cpp:181`: nessuna GPU nel modello, AUTO resta mmap. Gli
         * strati da spostare sono zero, quindi non si perde niente: OpenCL e
         * Hexagon non hanno `offload_op` (`ggml-opencl.cpp:14286`,
         * `ggml-hexagon.cpp:9612`), nessuna operazione andava comunque lì.
         * ⛔ Solo `== 0`: `-1` vuol dire «tutti» e quell'apertura resta «auto».
         */
        if (gpuLayers == 0) {
            dispositivi.push_back(nullptr);
            scelto = "none";
            return true;
        }
        scelto = "auto";
        return true;
    }

    // «none» e «cpu» dicono la stessa cosa — non spostare niente — e la dicono
    // ad alta voce. Il solo `nullptr` è la forma che llama.cpp riconosce.
    if (backend == "none" || backend == "cpu") {
        if (!dispositivo.empty()) {
            errore = "backend `" + backend + "` non accetta un dispositivo (`" + dispositivo + "`)";
            return false;
        }
        dispositivi.push_back(nullptr);
        scelto = "none";
        return true;
    }

    if (!dispositivo.empty()) {
        ggml_backend_dev_t trovato = ggml_backend_dev_by_name(dispositivo.c_str());
        if (trovato == nullptr) {
            errore = "nessun dispositivo si chiama `" + dispositivo + "`";
            return false;
        }
        if (ggml_backend_dev_type(trovato) == GGML_BACKEND_DEVICE_TYPE_CPU) {
            errore = "`" + dispositivo + "` è una CPU: non è un bersaglio di offload";
            return false;
        }
        if (!backend.empty()) {
            ggml_backend_reg_t reg = ggml_backend_dev_backend_reg(trovato);
            const char * nome = reg == nullptr ? nullptr : ggml_backend_reg_name(reg);
            // Un dispositivo giusto sotto il registry sbagliato è il modo in cui
            // una corsa etichettata «vulkan» finisce per misurare OpenCL.
            if (nome == nullptr || backend != nome) {
                errore = std::string("`") + dispositivo + "` sta sotto il registry `"
                         + (nome == nullptr ? "?" : nome) + "`, non sotto `" + backend + "`";
                return false;
            }
        }
        dispositivi.push_back(trovato);
        dispositivi.push_back(nullptr);
        scelto = dispositivo;
        return true;
    }

    // Solo il registry: si accetta unicamente se il dubbio non esiste.
    std::vector<ggml_backend_dev_t> candidati;
    std::string elenco;
    for (size_t index = 0; index < ggml_backend_reg_count(); index += 1) {
        ggml_backend_reg_t reg = ggml_backend_reg_get(index);
        if (reg == nullptr) continue;
        const char * nome = ggml_backend_reg_name(reg);
        if (nome == nullptr || backend != nome) continue;
        for (size_t d = 0; d < ggml_backend_reg_dev_count(reg); d += 1) {
            ggml_backend_dev_t device = ggml_backend_reg_dev_get(reg, d);
            if (device == nullptr) continue;
            if (ggml_backend_dev_type(device) == GGML_BACKEND_DEVICE_TYPE_CPU) continue;
            candidati.push_back(device);
            if (!elenco.empty()) elenco += ", ";
            elenco += ggml_backend_dev_name(device);
        }
    }
    if (candidati.empty()) {
        errore = "il registry `" + backend + "` non espone dispositivi su cui fare offload";
        return false;
    }
    if (candidati.size() > 1) {
        // ⛔ Il punto di tutta questa funzione. Scegliere qui sarebbe comodo, e
        // sarebbe la lotteria che si voleva togliere di mezzo.
        errore = "il registry `" + backend + "` espone " + std::to_string(candidati.size())
                 + " dispositivi (" + elenco + "): dinne uno";
        return false;
    }
    dispositivi.push_back(candidati[0]);
    dispositivi.push_back(nullptr);
    scelto = ggml_backend_dev_name(candidati[0]);
    return true;
}

/**
 * ⛔ SOLO RICERCA — la Flash Attention chiesta esplicitamente.
 *
 * In produzione la decide `AUTO` quando la cache leggera lo richiede, e va
 * bene: la libreria sa cosa il backend regge. Ma per QUALIFICARE un backend
 * servono i tre casi separati, perché la documentazione upstream dice
 * esplicitamente che la Flash Attention non migliora sempre OpenCL — e
 * «sempre» è una cosa che si misura, non si assume.
 *
 * @return falso se la parola non è una delle quattro.
 */
static bool talos_modalita_fa(const std::string & richiesta,
                              llama_flash_attn_type & modalita,
                              bool & imposta) {
    imposta = false;
    if (richiesta.empty() || richiesta == "default") return true;
    imposta = true;
    if (richiesta == "off")  { modalita = LLAMA_FLASH_ATTN_TYPE_DISABLED; return true; }
    if (richiesta == "auto") { modalita = LLAMA_FLASH_ATTN_TYPE_AUTO;     return true; }
    if (richiesta == "on")   { modalita = LLAMA_FLASH_ATTN_TYPE_ENABLED;  return true; }
    imposta = false;
    return false;
}

/**
 * Apre un modello. Restituisce 0 in caso di fallimento — mai un handle a metà:
 * un oggetto costruito per metà è la forma in cui i guasti sopravvivono al
 * punto in cui sono nati.
 *
 * ⛔ I tre ultimi parametri sono **solo ricerca**, e i due ingressi JNI qui
 * sotto li separano: `nativeOpen` passa richieste vuote, che significano «come
 * si è sempre fatto» e attraversano questa funzione senza toccare né la lista
 * dei dispositivi né la Flash Attention. Il comportamento di produzione non
 * cambia perché non esiste una strada in cui possa cambiare.
 */
/**
 * ⭐⭐⭐ IL LAVORO FINIRA' SU OPENCL? - e la domanda si fa ai backend REGISTRATI.
 *
 * Serve per spegnere la Flash Attention **solo** li'. ⛔ La richiesta esplicita
 * di bersaglio (`backendRichiesto`) esiste solo nella build di ricerca: in
 * produzione e' vuota, e allora e' llama.cpp a scegliere. ⇒ La domanda va
 * fatta a chi la risposta ce l'ha davvero, cioe' al registro dei backend.
 *
 * ⛔ Due condizioni, ed entrambe servono:
 *   1. si sta offloadando (`gpuLayers > 0`) - senza, il lavoro resta su CPU
 *      e questa manopola non c'entra;
 *   2. fra i dispositivi registrati c'e' un acceleratore di nome OpenCL.
 *
 * ⛔⛔ E NON si generalizza oltre. `docs/backend/OPENCL.md` di upstream
 * elenca *"Flash attention does not always improve performance"* fra i difetti
 * noti e *"Improve flash attention"* fra i TODO: e' una proprieta' di QUESTO
 * backend su QUESTA GPU **oggi**. Su Vulkan o CUDA si rimisura, e la manopola
 * `talosFlashAttn` esiste apposta per farlo.
 */
static bool talos_bersaglio_e_opencl(int gpuLayers, const std::string & backendRichiesto) {
    if (gpuLayers <= 0) return false;
    /* Una richiesta esplicita vince: e' il caso della build di ricerca. */
    if (!backendRichiesto.empty()) {
        std::string b = backendRichiesto;
        std::transform(b.begin(), b.end(), b.begin(),
                       [](unsigned char c) { return (char) std::tolower(c); });
        return b.find("opencl") != std::string::npos;
    }
    for (size_t i = 0; i < ggml_backend_dev_count(); i += 1) {
        ggml_backend_dev_t dev = ggml_backend_dev_get(i);
        if (dev == nullptr) continue;
        if (ggml_backend_dev_type(dev) != GGML_BACKEND_DEVICE_TYPE_GPU) continue;
        const char * nome = ggml_backend_dev_name(dev);
        if (nome == nullptr) continue;
        std::string n = nome;
        std::transform(n.begin(), n.end(), n.begin(),
                       [](unsigned char c) { return (char) std::tolower(c); });
        if (n.find("opencl") != std::string::npos) return true;
    }
    return false;
}

/**
 * ⭐⭐⭐ COME i pesi entrano in memoria — la manopola che non esisteva.
 *
 * ## Il fatto, e perche' e' un buco e non una svista
 *
 * `llama_model_params.load_mode` decide se i pesi vengano **mappati** dal file
 * (mmap), **letti e basta** (none), **inchiodati** in RAM (mlock), o le
 * combinazioni. Fino a oggi TALOS non lo toccava: restava il predefinito di
 * upstream, `LLAMA_LOAD_MODE_AUTO` (`third_party/llama.cpp/src/llama-model.cpp:2488`).
 * ⛔ Non era una scelta — era l'ASSENZA di una scelta, e le due cose si
 * distinguono solo quando qualcuno prova a cambiarla e scopre che non si puo'.
 *
 * ## ⛔ L'API E' CAMBIATA: `use_mmap`/`use_mlock` NON esistono piu'
 *
 * Chi cerca quei due booleani in questo file non li trova, e non perche' li
 * abbiamo dimenticati: nel llama.cpp pinnato (`third_party/llama.cpp`, commit
 * `dc72703`, 20/08/2026) sono stati fusi in un enum unico, `llama_load_mode`
 * (`include/llama.h:206-211`). Upstream li tiene solo come alias deprecati
 * sulla riga di comando e lo dice a voce alta: *"DEPRECATED: --mlock is
 * deprecated. use --load-mode mlock instead"* (`common/arg.cpp:2640-2660`,
 * letto nel submodule il 2026-09-10). ⇒ Chi arriva qui con in testa i vecchi
 * nomi sta leggendo documentazione vecchia di un anno.
 *
 * ## La differenza che conta fra `mlock` e `mmap+mlock`
 *
 * Non sono gradazioni della stessa cosa: **`mlock` da solo NON accende mmap**,
 * legge il file intero in RAM — caricamento piu' lento, RAM piena subito —
 * mentre `mmap+mlock` mappa (istantaneo) e poi inchioda le pagine mappate.
 * Fonte: discussione upstream ggml-org/llama.cpp#27912, 28/08/2026, dove sta
 * anche la traduzione dei vecchi flag (*"`--load-mode mlock` is the closest
 * replacement for the old `--no-mmap --mlock`"*). Verificabile qui senza
 * fidarsi di nessuno: `src/llama-model-loader.cpp:554` accende `use_mmap`
 * solo per `MMAP`, `MMAP_MLOCK` e `AUTO`.
 *
 * ## Che cosa fa AUTO davvero — cioe' che cosa facciamo noi oggi
 *
 * Tre passaggi, non uno. Il caricatore parte da `use_mmap = true`
 * (`llama-model-loader.cpp:554`); lo spegne se la piattaforma non regge mmap
 * (`:817`); e poi, **solo** se la modalita' e' AUTO, `llama-model.cpp:1292`
 * lo rispegne se anche un solo dispositivo del bersaglio dichiara
 * `props.caps.mmap_support == false`. ⇒ AUTO vuol dire «mmap, tranne dove non
 * si puo'» — e non vuol dire mlock **mai**. Oggi, su TALOS, nessuno inchioda
 * niente in RAM: il sistema puo' comprimere o buttare fuori le pagine dei pesi
 * fra un messaggio e l'altro, e rileggerle costa alla prima parola.
 *
 * ## ⛔ IL PREDEFINITO NON SI DECIDE QUI, E NON SI DECIDE OGGI
 *
 * Vuoto e `default` significano entrambi **«non toccare»**, cioe' AUTO, cioe'
 * esattamente cio' che TALOS ha sempre fatto. La manopola diventa
 * raggiungibile; il comportamento non cambia di un millesimo finche' non c'e'
 * la MISURA — la matrice `auto/none/mmap/mmap+mlock` × CPU/GPU × Q4_0/Q4_K_M
 * sul Pad vero, che sta girando adesso e finira' in
 * `.claude/TACCUINO-VELOCITA-LOCALE-2026-09-10.md`. Un predefinito scelto a
 * tavolino sarebbe una previsione su dispositivi che non abbiamo mai visto, ed
 * e' la stessa classe di errore per cui e' stato tolto
 * `TALOS_LOCAL_MAX_CONTEXT_TOKENS` (vedi il commento lungo in
 * `src/lib/models/localContextPolicy.ts`, owner 2026-08-05: «TALOS e' dinamico
 * e adattabile a ogni modello — una cosa scritta a mano non potrebbe mai
 * esistere»).
 * ⇒ Quando il numero arriva, si cambia **UNA RIGA SOLA**, e non e' in questo
 * file: e' il predefinito di `loadMode` in `TalosLlamaPlugin.open()`. Questa
 * funzione deve continuare a voler dire «come oggi».
 *
 * ## I nomi accettati NON sono scritti a mano qui
 *
 * Li riconosce `llama_load_mode_from_str()` di upstream (`src/llama.cpp:67`):
 * se domani upstream ne aggiunge uno, lo accettiamo senza toccare questo file.
 * ⛔ Quella funzione LANCIA su una stringa sconosciuta — ed e' l'unico motivo
 * del `try/catch`: un nome sbagliato non deve far morire il processo, deve
 * tornare «non l'ho capito» a chi ha chiesto.
 *
 * @return false SOLO se una richiesta c'era ed era incomprensibile.
 */
static bool talos_modalita_caricamento(const std::string & richiesta,
                                       llama_load_mode & modalita,
                                       bool & imposta) {
    imposta = false;
    if (richiesta.empty() || richiesta == "default") return true;
    try {
        modalita = llama_load_mode_from_str(richiesta.c_str());
        imposta = true;
        return true;
    } catch (const std::exception &) {
        return false;
    }
}

/**
 * ⛔⛔⛔ LA KV DI UN IBRIDO — quanti strati ce l'hanno DAVVERO, e con quante teste.
 *
 * ## Il difetto, misurato sul Pad il 2026-09-10
 *
 * Con `LFM2.5-2.6B-Q4_0` la chat metteva **31 s** al primo token e riusava **0
 * token su 2.847**; con gemma3 (transformer puro) **3,1 s** e **2.933 su
 * 3.257**. La differenza: gemma ha un prefisso congelato su disco, LFM2 no —
 * e non ce l'ha perche' `congelaSePossibile()` esce muto quando la forma del
 * modello e' nulla, e la forma era nulla perche' `kvHeads` valeva **0**.
 *
 * ## Perche' valeva zero — provato alla fonte, non dedotto
 *
 * LFM2 e' **ibrido**: alcuni strati sono convoluzioni ricorrenti senza KV, gli
 * altri sono attenzione GQA. Il GGUF lo dichiara con un array PER-STRATO.
 * Letto dal logcat del Pad al caricamento vero (2026-09-10, 16:08):
 *
 *     lfm2.block_count             u32         = 30
 *     lfm2.attention.head_count    u32         = 32
 *     lfm2.attention.head_count_kv arr[i32,30] = [0, 0, 8, 0, 0, 8, 0, 0, 0, 8, 0, 0, ...]
 *
 * Lo stesso dump sta in un'issue upstream su LFM2-2.6B:
 * https://github.com/ggml-org/llama.cpp/issues/16278 (letto il 2026-09-10).
 *
 * E llama.cpp usa proprio quell'array per decidere chi e' ricorrente —
 * `src/models/lfm2.cpp:9-11` del sottomodulo pinnato (letto il 2026-09-10):
 *
 *     for (uint32_t il = 0; il < hparams.n_layer(); ++il) {
 *         hparams.is_recr_impl[il] = hparams.n_head_kv(il) == 0;
 *     }
 *
 * Ma l'API pubblica NON prende uno strato: `llama_model_n_head_kv(model)` e'
 * `hparams.n_head_kv()` (`src/llama-model.cpp:2545`) e la firma ha il valore
 * predefinito `il = 0` (`src/llama-hparams.h:342`), cioe' **legge lo strato 0**.
 * Su LFM2 lo strato 0 e' convoluzionale ⇒ l'API risponde **0**. Non e' un bug
 * di upstream: e' una domanda che su un ibrido non ha una risposta sola.
 *
 * ⛔ E non e' aggirabile coi metadati del modello gia' aperto:
 * `llama_model_meta_val_str` non legge gli array — l'header lo dice
 * (`include/llama.h`, «GGUF array values are not supported by these
 * functions») e la ragione sta in `src/llama-model.cpp:1090-1092`, dove
 * `gguf_kv` viene riempita **saltando** ogni chiave di tipo ARRAY.
 *
 * ⛔ Nessuna API pubblica dice «quanti strati hanno la KV»: cercata
 * nell'header pinnato (nessun accessore per-strato in tutto `include/llama.h`)
 * e online il 2026-09-10 — upstream la geometria per-strato la tiene
 * internamente (`llama_memory_hybrid` + `layer_filter_cb`), non la espone.
 * ⇒ La sola strada che «chiede al modello» invece di tabellare per
 * architettura e' rileggere l'array dal GGUF con l'API pubblica di `gguf.h`.
 *
 * ## Cosa restituisce, e da che parte sbaglia
 *
 * `strati` = quanti strati hanno `head_count_kv > 0`; `teste` = il **massimo**
 * fra quei valori. Il massimo e non la media: se un giorno un ibrido avesse
 * strati di attenzione disuguali, il massimo SOVRASTIMA la cache, e
 * sovrastimare abbassa il tetto del contesto — l'errore innocuo dei due.
 * Sottostimare lo alzerebbe, e farebbe aprire modelli che non ci stanno.
 *
 * ⛔ Quello che questo conteggio NON copre: lo stato degli strati ricorrenti.
 * Su LFM2 e' `n_embd * (shortconv.l_cache - 1)` per strato
 * (`src/llama-hparams.cpp:187-189`), cioe' con `l_cache = 3` e `n_embd = 2048`
 * circa 4096 elementi per strato — **costante nel contesto, non per token**.
 * Contarlo dentro un «byte per token» lo moltiplicherebbe per il contesto e
 * gonfierebbe la stima invece di correggerla. Resta fuori di proposito, ed e'
 * un addendo fisso di ordine centinaia di KB, non misurato sul dispositivo.
 *
 * @param strati_totali quanti strati ha il modello — usato quando il file NON
 *     dichiara un array per-strato (allora la KV ce l'hanno tutti).
 * @param teste_uniformi le teste KV quando sono uguali ovunque; `<= 0` fa
 *     ripiegare su `teste_totali` (un file senza `head_count_kv` e' MHA, ed e'
 *     esattamente cio' che fa upstream in `src/llama-model.cpp:1182`:
 *     `hparams.n_head_kv_arr = hparams.n_head_arr` prima di riprovare la chiave).
 */
struct talos_geometria_kv {
    int64_t strati = 0;
    int64_t teste  = 0;
    /** Il file dichiara la KV strato per strato: cioe' il modello e' ibrido. */
    bool    per_strato = false;
};

/** Un elemento di un array numerico dei metadati, qualunque larghezza abbia. */
static int64_t talos_gguf_elemento(const gguf_context * gguf, int64_t indice, size_t j) {
    const enum gguf_type tipo = gguf_get_arr_type(gguf, indice);
    // ⛔ `gguf_get_arr_data` ASSERISCE su un array di stringhe
    // (`ggml/src/gguf.cpp`, letto il 2026-09-10): qui morirebbe il processo,
    // non tornerebbe un errore. Si controlla prima di chiedere.
    if (tipo == GGUF_TYPE_STRING || tipo == GGUF_TYPE_ARRAY) return -1;
    const void * dati = gguf_get_arr_data(gguf, indice);
    if (dati == nullptr) return -1;
    switch (tipo) {
        case GGUF_TYPE_UINT8:  return (int64_t) ((const uint8_t  *) dati)[j];
        case GGUF_TYPE_INT8:   return (int64_t) ((const int8_t   *) dati)[j];
        case GGUF_TYPE_UINT16: return (int64_t) ((const uint16_t *) dati)[j];
        case GGUF_TYPE_INT16:  return (int64_t) ((const int16_t  *) dati)[j];
        case GGUF_TYPE_UINT32: return (int64_t) ((const uint32_t *) dati)[j];
        case GGUF_TYPE_INT32:  return (int64_t) ((const int32_t  *) dati)[j];
        case GGUF_TYPE_UINT64: return (int64_t) ((const uint64_t *) dati)[j];
        case GGUF_TYPE_INT64:  return (int64_t) ((const int64_t  *) dati)[j];
        default:               return -1;
    }
}

static talos_geometria_kv talos_geometria_kv_di(const gguf_context * gguf,
                                                const std::string & architettura,
                                                int64_t strati_totali,
                                                int64_t teste_uniformi,
                                                int64_t teste_totali) {
    talos_geometria_kv geometria;
    geometria.strati = strati_totali;
    geometria.teste  = teste_uniformi > 0 ? teste_uniformi : teste_totali;

    if (gguf == nullptr || architettura.empty()) return geometria;

    const std::string chiave = architettura + ".attention.head_count_kv";
    const int64_t indice = gguf_find_key(gguf, chiave.c_str());
    if (indice < 0) return geometria;
    if (gguf_get_kv_type(gguf, indice) != GGUF_TYPE_ARRAY) return geometria;

    const size_t quanti = gguf_get_arr_n(gguf, indice);
    if (quanti == 0) return geometria;

    int64_t conStato = 0;
    int64_t massimo  = 0;
    for (size_t j = 0; j < quanti; ++j) {
        const int64_t teste = talos_gguf_elemento(gguf, indice, j);
        // Un tipo che non sappiamo leggere non e' «zero teste»: e' «non lo so»,
        // e su «non lo so» si tiene la risposta uniforme invece di inventare
        // una geometria piu' piccola — che alzerebbe il tetto del contesto.
        if (teste < 0) return geometria;
        if (teste > 0) { conStato++; massimo = std::max(massimo, teste); }
    }

    geometria.per_strato = true;
    geometria.strati     = conStato;
    geometria.teste      = massimo;
    return geometria;
}

/**
 * La stessa domanda, partendo dal percorso: apre i soli metadati e li chiude.
 *
 * `gguf_init_from_file` con `no_alloc` legge intestazione e chiavi, nessun
 * tensore — la stessa lettura che `nativeArchitectureOf` fa gia' da mesi su
 * ogni file del selettore. Costa una volta per apertura, accanto a secondi di
 * caricamento dei pesi.
 */
static talos_geometria_kv talos_geometria_kv_dal_file(const std::string & path,
                                                      int64_t strati_totali,
                                                      int64_t teste_uniformi,
                                                      int64_t teste_totali) {
    talos_geometria_kv geometria;
    geometria.strati = strati_totali;
    geometria.teste  = teste_uniformi > 0 ? teste_uniformi : teste_totali;
    if (path.empty()) return geometria;

    gguf_init_params params = { /*.no_alloc =*/ true, /*.ctx =*/ nullptr };
    gguf_context * gguf = gguf_init_from_file(path.c_str(), params);
    if (gguf == nullptr) return geometria;

    std::string architettura;
    const int64_t chiave = gguf_find_key(gguf, "general.architecture");
    if (chiave >= 0) architettura = gguf_get_val_str(gguf, chiave);

    geometria = talos_geometria_kv_di(gguf, architettura, strati_totali,
                                      teste_uniformi, teste_totali);
    gguf_free(gguf);
    return geometria;
}

static jlong talos_apri_modello(JNIEnv * env, jstring modelPath,
                                jint threads, jint contextTokens, jint gpuLayers,
                                jboolean deterministic, jint threadsBatch,
                                jint microBatch, jstring kvType,
                                const std::string & backendRichiesto,
                                const std::string & deviceRichiesto,
                                const std::string & faRichiesta,
                                const std::string & caricamentoRichiesto,
                                jint ripacchettamento) {
    talos_last_open_error.clear();
    const std::string path = jstring_to_utf8(env, modelPath);
    if (path.empty()) {
        talos_last_open_error = "path";
        TALOS_LOGE("percorso del modello vuoto");
        return 0;
    }

    llama_model_params model_params = llama_model_default_params();
    model_params.n_gpu_layers = gpuLayers;

    /*
     * La modalita' di caricamento, se qualcuno l'ha chiesta. Il perche' per
     * esteso — API cambiata, che cosa fa AUTO, perche' il predefinito e' in
     * attesa di una misura — sta su `talos_modalita_caricamento()`.
     *
     * ⛔ Un nome sconosciuto FA FALLIRE l'apertura, e non e' severita' fine a
     * se stessa: la strada alternativa sarebbe ignorarlo e caricare come
     * sempre, cioe' far credere a chi misura di aver misurato `mmap` mentre
     * misurava `auto`. E' esattamente il difetto «misurato-ma-non-usato» che
     * questo file ha gia' pagato una volta (vedi B1, `gpu_layers_effective`):
     * una manopola che non morde e' peggio di una manopola che non c'e'.
     */
    llama_load_mode modalitaCarico = LLAMA_LOAD_MODE_AUTO;
    bool imponiCarico = false;
    if (!talos_modalita_caricamento(caricamentoRichiesto, modalitaCarico, imponiCarico)) {
        talos_last_open_error = "load-mode";
        TALOS_LOGE("modalita' di caricamento sconosciuta: %s", caricamentoRichiesto.c_str());
        return 0;
    }
    if (imponiCarico) {
        model_params.load_mode = modalitaCarico;
        TALOS_LOGI("modalita' di caricamento richiesta: %s",
                   llama_load_mode_name(modalitaCarico));
    }

    /**
     * ⭐⭐⭐ IL RIPACCHETTAMENTO DEI PESI — ed e' una manopola SEPARATA.
     *
     * ## La domanda era lecita, la risposta e' nel codice
     *
     * Era ragionevole aspettarsi che il repack fosse una CONSEGUENZA di
     * `load_mode`. **Non lo e'.** Ha un campo suo,
     * `llama_model_params.use_extra_bufts` (`include/llama.h:338`, dove il
     * commento di upstream dice testualmente *"use extra buffer types (used
     * for weight repacking)"*), predefinito `true`
     * (`src/llama-model.cpp:2496`), e sulla riga di comando e' il flag
     * `-nr/--no-repack`, che scrive `params.no_extra_bufts = !value`
     * (`common/arg.cpp:2413-2416`, letto nel submodule il 2026-09-10).
     * ⇒ Due manopole, non una. Riportato perche' TROVATO, non perche' atteso.
     *
     * ## ⛔ Ma NON sono indipendenti, e questo e' il fatto che serve sapere
     *
     * I tensori ripacchettati finiscono in un buffer «extra»
     * (`make_cpu_buft_list`, `llama-model.cpp:948`), e la strada veloce — quella
     * che mappa il file direttamente dentro il buffer del backend — pretende
     * `is_default_buft` (`llama-model.cpp:1608`). Un buffer extra NON e' quello
     * di default ⇒ per quei tensori la mmap non serve a niente: vanno letti e
     * trasformati comunque, e la memoria la si paga due volte (la mappa piu' la
     * copia ripacchettata). E' per questo che upstream, quando i due si
     * incrociano, avvisa da solo: *"tensor overrides to CPU are used with mmap
     * enabled - consider using --load-mode none for better performance"*
     * (`llama-model-loader.cpp:1186-1190`).
     * ⇒ Che e' la stessa cosa, detta al contrario, che PocketPal scrive
     * all'utente sotto il suo interruttore: il repack conviene **quando la
     * mmap e' spenta**.
     *
     * ## Perche' ci riguarda piu' di quanto sembri
     *
     * Non e' un caso di nicchia da Q4_0 su server ARM. Il nostro llama.cpp
     * ripacchetta anche **Q4_K** e **Q2_K** (`ggml/src/ggml-cpu/repack.cpp`,
     * `repack_q4_K_to_q4_K_8_bl` e vicini) — cioe' il formato dominante del
     * nostro catalogo, i `*-Q4_K_M.gguf`.
     *
     * ## Perche' TRI-STATO e non un booleano
     *
     * `-1` vuol dire «non l'ho chiesto», e non e' la stessa cosa di «l'ho
     * chiesto acceso»: solo cosi' il predefinito resta quello di upstream
     * anche il giorno in cui upstream lo cambia. Un booleano ci costringerebbe
     * a scrivere `true` da qualche parte, cioe' a scolpire oggi una scelta
     * altrui.
     */
    if (ripacchettamento >= 0) {
        model_params.use_extra_bufts = ripacchettamento != 0;
        TALOS_LOGI("ripacchettamento dei pesi richiesto: %s",
                   model_params.use_extra_bufts ? "acceso" : "spento");
    }

    /**
     * ⛔ IL VETTORE VIVE FINO AL CARICAMENTO, e non un'istruzione di meno.
     *
     * `model_params.devices` riceve `data()`, non una copia: se il vettore
     * morisse prima di `llama_model_load_from_file` il motore leggerebbe
     * memoria liberata. Sta qui, nello stesso ambito della chiamata, per lo
     * stesso motivo per cui upstream lo tiene nell'ambito del suo ciclo.
     */
    std::vector<ggml_backend_dev_t> dispositivi;
    std::string bersaglioScelto;
    {
        std::string errore;
        if (!talos_risolvi_bersaglio(backendRichiesto, deviceRichiesto, gpuLayers,
                                     dispositivi, errore, bersaglioScelto)) {
            talos_last_open_error = "backend-target";
            TALOS_LOGE("bersaglio non risolto: %s", errore.c_str());
            return 0;
        }
        if (!dispositivi.empty()) {
            model_params.devices = dispositivi.data();
            TALOS_LOGI("bersaglio di offload richiesto: %s", bersaglioScelto.c_str());
        }
    }

    /*
     * ⛔ Armata QUI e non in cima alla funzione: fra i due punti ci sono
     * quattro rami che possono uscire con `return 0`, e ognuno lascerebbe il
     * contatore a un valore che dice «sto caricando» mentre nessuno carica.
     */
    g_carico_permille.store(0, std::memory_order_relaxed);
    g_carico_annullato.store(false, std::memory_order_relaxed);
    model_params.progress_callback = talos_progresso_carico;
    model_params.progress_callback_user_data = nullptr;

    llama_model * model = llama_model_load_from_file(path.c_str(), model_params);

    // ⛔ `exchange` e non `load` + `store`: chi preme annulla lo fa da un altro
    // thread, e fra le due operazioni separate ci starebbe una pressione che
    // resterebbe accesa per il caricamento SUCCESSIVO.
    const bool annullato = g_carico_annullato.exchange(false, std::memory_order_relaxed);
    g_carico_permille.store(-1, std::memory_order_relaxed);

    if (model == nullptr) {
        // ⛔ Annullato e fallito NON sono la stessa cosa, e a schermo diventano
        // due frasi diverse: «l'hai fermato tu» non e' «non ce l'ha fatta».
        talos_last_open_error = annullato ? "load-cancelled" : "model-load";
        TALOS_LOGE("modello non caricato (%s): %s",
                   annullato ? "annullato da chi usa l'app" : "errore", path.c_str());
        return 0;
    }

    llama_context_params ctx_params = llama_context_default_params();
    // 0 significa "quello con cui il modello è stato addestrato": la scelta
    // giusta quando il chiamante non ha motivo di imporne un'altra.
    ctx_params.n_ctx           = contextTokens > 0 ? (uint32_t) contextTokens : 0;
    // Non è il tetto di quanto prompt si può mandare — è la dimensione dei
    // pezzi in cui `nativeGenerate` lo taglia. Tenerla piccola tiene piccoli i
    // buffer di calcolo su un telefono; era pericolosa solo finché qualcuno
    // consegnava il prompt intero in una volta.
    ctx_params.n_batch         = 512;
    /**
     * ⛔ IL MICROBATCH, che finora non esisteva.
     *
     * `n_batch` è il batch LOGICO — quanti token si possono consegnare a
     * `llama_decode` in una volta. `n_ubatch` è quello FISICO — quanti ne
     * entrano davvero in un lancio di kernel. Erano lo stesso numero solo
     * perché nessuno impostava il secondo, e la libreria lo lasciava al suo
     * valore da scrivania.
     *
     * Contano due cose opposte: un microbatch grande fa correre il prefill e
     * gonfia i buffer di calcolo; uno piccolo tiene bassa la memoria e rende
     * Stop più pronto, perché l'attesa massima per fermarsi è **un microbatch
     * intero**. Su un telefono con 4,5 GB liberi la seconda metà pesa quanto la
     * prima, e va scelta guardando, non ereditata.
     */
    ctx_params.n_ubatch        = microBatch > 0 ? (uint32_t) microBatch : 256;
    /**
     * ⭐ DUE NUMERI, non uno.
     *
     * Erano lo stesso valore, e sono due carichi opposti. Il **prefill** macina
     * matrici per matrici: si spalma sui core e vuole tutti quelli che il
     * sistema concede. La **generazione** produce un token per volta ed è
     * legata alla banda di memoria: oltre un certo punto i thread in più non
     * calcolano di più, si contendono la stessa memoria e rubano tempo
     * all'interfaccia.
     *
     * MISURATO sul Pad 2026-08-06: otto core, sei a capacità 792 e due a 1024,
     * nessuno lento. Non è il classico big.LITTLE, e trattarlo come tale
     * sarebbe stato sbagliato in entrambe le direzioni. Chi chiama passa i due
     * numeri; qui non si indovina più.
     */
    ctx_params.n_threads       = threads > 0 ? threads : 4;
    ctx_params.n_threads_batch = threadsBatch > 0 ? threadsBatch : ctx_params.n_threads;
    ctx_params.no_perf         = true;

    /**
     * ⛔ FERMARE DAVVERO, non fra un pezzo e l'altro.
     *
     * Il flag `cancelled` c'era già, ma veniva letto SOLO fra un chunk di
     * prefill e il successivo. Dentro una singola `llama_decode` non c'è niente
     * che guardi: con un prompt lungo, premere Stop non fermava niente per
     * secondi, ed è esattamente ciò che l'owner ha visto sul dispositivo.
     *
     * Questa callback llama.cpp la interroga MENTRE calcola. Quando dice sì,
     * `llama_decode` torna 2 e il lavoro si ferma dov'è.
     *
     * ⚠️ L'header dichiara, testuale: «currently works only with CPU
     * execution». Se un giorno accenderemo un backend GPU o NPU, questa strada
     * smette di funzionare e Stop torna a essere quello di prima. Va saputo
     * adesso, non scoperto allora.
     */
    ctx_params.abort_callback = nullptr;   // armata sotto, quando la sessione esiste
    ctx_params.abort_callback_data = nullptr;

    /**
     * ⭐ LA CACHE DELLE CHIAVI, più leggera — se questo modello lo permette.
     *
     * La KV è il secondo consumatore di memoria dopo i pesi, e su un contesto
     * lungo diventa il primo: per un modello con 28 strati, 8 teste KV e testa
     * da 128, in f16 sono **112 KiB per token** — cioè 1,63 GB a 14.202 token,
     * su un telefono che ne ha 4,5 liberi. In `q8_0` scende del **47%**, e
     * quello che si libera diventa contesto: quasi il doppio di conversazione
     * nella stessa memoria.
     *
     * ⛔ Ma `type_k` e `type_v` sono marcati `[EXPERIMENTAL]` nell'header, e la
     * compatibilità dipende dalla combinazione backend × modello × tipo K ×
     * tipo V × Flash Attention. Non si deduce da una tabella: **la creazione
     * del contesto È il collaudo**. Se fallisce, si riprova in f16 e si dice
     * quale ha vinto — un modello che non regge la cache leggera deve
     * funzionare comunque, solo con meno contesto.
     */
    const std::string tipoKv = jstring_to_utf8(env, kvType);
    const bool vuoleLeggera = tipoKv == "q8_0";
    if (vuoleLeggera) {
        ctx_params.type_k = GGML_TYPE_Q8_0;
        ctx_params.type_v = GGML_TYPE_Q8_0;
        // Alcune combinazioni con V quantizzata passano solo per la strada
        // della Flash Attention. `AUTO` lascia decidere alla libreria, che sa
        // cosa questo backend sa fare; imporla sarebbe indovinare al posto suo.
        ctx_params.flash_attn_type = LLAMA_FLASH_ATTN_TYPE_AUTO;
    }

    /**
     * ⛔ SOLO RICERCA, e viene DOPO la cache leggera di proposito.
     *
     * Una richiesta esplicita vince sulla `AUTO` che il ramo `q8_0` imposta:
     * è l'unico modo di misurare i tre casi separatamente, che è ciò che serve
     * per qualificare un backend. Senza richiesta questo blocco non fa niente,
     * e la produzione passa di qui senza accorgersene.
     */
    if (!faRichiesta.empty() && faRichiesta != "default") {
        llama_flash_attn_type modalita = LLAMA_FLASH_ATTN_TYPE_AUTO;
        bool imposta = false;
        if (!talos_modalita_fa(faRichiesta, modalita, imposta)) {
            talos_last_open_error = "flash-attn-mode";
            TALOS_LOGE("modalita' Flash Attention sconosciuta: %s", faRichiesta.c_str());
            llama_model_free(model);
            return 0;
        }
        if (imposta) {
            ctx_params.flash_attn_type = modalita;
            TALOS_LOGI("Flash Attention richiesta: %s (%s)", faRichiesta.c_str(),
                       llama_flash_attn_type_name(modalita));
        }
    }

    /**
     * ⭐⭐⭐ FLASH ATTENTION SPENTA SUI BERSAGLI OPENCL - e non e' un compromesso.
     *
     * ⛔ Nessuno l'aveva mai scelta: `llama_context_default_params()` mette
     * `AUTO`, e su Adreno 830 `AUTO` risolve in **acceso**. Era il default della
     * libreria, non una nostra decisione.
     *
     * Misurato il 2026-08-20, cinque giri per configurazione, telefono freddo a
     * ogni blocco, su **tre** architetture (Llama 3.2 3B, Gemma 3 4B, Qwen3 1.7B):
     *
     * ```
     *                                    off        auto/on
     *   primo inferire del processo   1.646 ms     8.230 ms
     *   prefill 512                     312 t/s        307
     *   decodifica dopo 2048 token     15,9 t/s        8,1     <- due volte
     * ```
     *
     * ⛔ Il costo **cresce con la lunghezza della KV**: su un prompt corto le
     * due configurazioni sono indistinguibili, su 2.048 token la differenza e'
     * doppia. Ed e' il caso d'uso vero, non quello di laboratorio.
     *
     * I cinque secondi del primo messaggio li spiega il motore da se': sette
     * compilazioni pigre di kernel `flash_attn`, di cui **quattro buttate
     * subito** perche' la GPU non le regge - e **nessuna** finisce nella cache
     * su disco, perche' tutti e quattordici i punti di compilazione passano da
     * `build_program_from_source_ex`, che la cache non la consulta e non la
     * salva. ⇒ Ogni processo ripaga quei 5,8 secondi.
     *
     * ⭐ E le parole non cambiano: suite golden sul dispositivo, tre modelli,
     * **20 casi su 20 identici** alla produzione di oggi.
     *
     * ⛔ Sta DOPO la richiesta esplicita di proposito: chi misura deve poter
     * chiedere `on` e ottenerlo, o la qualificazione di un backend nuovo
     * diventerebbe impossibile.
     */
    if (faRichiesta.empty() || faRichiesta == "default") {
        if (talos_bersaglio_e_opencl((int) gpuLayers, backendRichiesto)) {
            ctx_params.flash_attn_type = LLAMA_FLASH_ATTN_TYPE_DISABLED;
            TALOS_LOGI("Flash Attention spenta: bersaglio OpenCL");
        }
    }

    const bool swa_piena = talos_applica_esperimenti(ctx_params, model, gpuLayers != 0);
    llama_context * ctx = llama_init_from_model(model, ctx_params);
    if (ctx == nullptr && vuoleLeggera) {
        // Il collaudo ha risposto no. Non è un guasto: è il modo in cui si
        // scopre, e l'unico che non richieda una tabella di modelli da tenere
        // aggiornata a mano.
        TALOS_LOGI("cache KV q8_0 rifiutata da questo modello: si torna a f16");
        ctx_params.type_k = GGML_TYPE_F16;
        ctx_params.type_v = GGML_TYPE_F16;
        ctx = llama_init_from_model(model, ctx_params);
    }
    if (ctx == nullptr) {
        talos_last_open_error = "context";
        TALOS_LOGE("contesto non creato");
        llama_model_free(model);
        return 0;
    }

    /**
     * COME SI SCEGLIE IL TOKEN. Qui stava metà del difetto che l'owner ha visto.
     *
     * La catena era `greedy` e basta — nessuna temperatura, nessun top-p,
     * nessun min-p, nessuna penalità — e il commento diceva perché: serviva a
     * far produrre a CPU e GPU *lo stesso identico testo*, altrimenti il
     * confronto fra backend non dice nulla. È un requisito vero, ma del BANCO
     * DI PROVA, e si era preso anche la chat.
     *
     * Greedy prende sempre l'argmax. Su un 4B quantizzato a 4 bit l'errore di
     * quantizzazione sposta i logit di poco, e quando due candidati sono quasi
     * pari greedy si impegna su quello che sta avanti di un millesimo — senza
     * alcun pavimento che rifiuti i token implausibili. Un modello multilingue
     * ha token quasi gemelli fra alfabeti diversi, e da lì escono
     * «non sono in grado di известны il futuro» e «l'es如果你对 su dispositivo»:
     * non traduzioni sbagliate, ma token sbagliati scelti a metà parola
     * ([[local-model-think-tags-and-token-soup]]).
     *
     * I valori NON sono inventati: sono i predefiniti di `common_params_sampling`,
     * cioè esattamente quelli con cui gira `llama-cli` — top_k 40, top_p 0,95,
     * **min_p 0,05**, temp 0,80. Il min_p è il pezzo che conta: scarta ogni
     * token sotto il 5% della probabilità del migliore, che è precisamente il
     * meccanismo che avrebbe tagliato «известны».
     *
     * Il banco di prova non perde niente: con `temp = 0` la catena a monte
     * finisce comunque su `dist`, ma la distribuzione è un solo picco, quindi
     * l'esito è l'argmax e resta deterministico. I filtri prima (top_k, top_p,
     * min_p) non possono togliere il massimo, per costruzione.
     */
    common_params_sampling sampling;
    if (deterministic) sampling.temp = 0.0f;
    common_sampler * sampler = common_sampler_init(model, sampling);
    if (sampler == nullptr) {
        talos_last_open_error = "sampler";
        TALOS_LOGE("campionatore non costruito");
        llama_free(ctx);
        llama_model_free(model);
        return 0;
    }

    auto * session = new talos_session();
    session->model   = model;
    session->ctx     = ctx;
    session->sampler = sampler;
    session->vocab   = llama_model_get_vocab(model);
    session->sampling = sampling;
    // Quale cache ha VINTO, non quale era stata chiesta. Chi calcola quanto
    // contesto ci sta deve sapere quanto pesa un token davvero, e dopo un
    // ripiego silenzioso i due numeri sarebbero diversi.
    session->kv_type = ctx_params.type_k == GGML_TYPE_Q8_0 ? "q8_0" : "f16";

    /*
     * ⛔ D-45 — vedi il cappello su `riuso_kv_vietato`. La condizione e' la
     * congiunzione MISURATA: scaricato fuori dalla CPU **e** finestra
     * scorrevole. Nessuna delle due da sola ha mai sbagliato sul Pad, e
     * vietare su una sola pagherebbe il prefill dove non serve.
     */
    {
        const int32_t finestra = llama_model_n_swa(model);
        // D-45: con la cache SWA a dimensione piena (esperimento) il riuso si
        // RIAPRE, apposta — e' l'unico modo di misurare se la cura funziona.
        session->riuso_kv_vietato = gpuLayers != 0 && finestra > 0 && !swa_piena;
        if (session->riuso_kv_vietato) {
            TALOS_LOGI("riuso della KV VIETATO: finestra scorrevole %d e %d strati fuori "
                       "dalla CPU (D-45: su questa combinazione il riuso ha dato "
                       "risposte vuote o senza senso)",
                       (int) finestra, (int) gpuLayers);
        }
    }
    /*
     * ⛔⛔ La geometria della KV, chiesta al FILE e non allo strato 0.
     *
     * Si legge qui e non a ogni `nativeModelShape` perche' e' un fatto
     * immutabile del modello aperto, e perche' una lettura di metadati dentro
     * una funzione di stato la renderebbe cara proprio dove viene chiamata
     * spesso. `llama_model_n_head(model)` entra come ultimo ripiego: quando un
     * file non dichiara `head_count_kv` upstream fa esattamente questo
     * (`src/llama-model.cpp:1182`, `n_head_kv_arr = n_head_arr`, letto il
     * 2026-09-10) — e per LFM2 vale 32 perche' quella chiave e' uno **scalare**
     * (letto sul Pad: `lfm2.attention.head_count u32 = 32`), quindi
     * `get_key_or_arr` la replica su tutti gli strati
     * (`src/llama-model-loader.cpp:479-484`): su questo modello non c'e'
     * nessuna divisione per zero mascherata dentro `headDim`.
     */
    const talos_geometria_kv geometriaKv = talos_geometria_kv_dal_file(
        path,
        (int64_t) llama_model_n_layer(model),
        (int64_t) llama_model_n_head_kv(model),
        (int64_t) llama_model_n_head(model));
    session->kv_layers = geometriaKv.strati;
    session->kv_heads  = geometriaKv.teste;
    if (geometriaKv.per_strato) {
        // Una riga sola, e solo per gli ibridi: e' il numero che nessuna API
        // pubblica sa dire, e senza vederlo una diagnosi sul contesto di LFM2
        // ripartirebbe da capo ogni volta.
        TALOS_LOGI("KV per-strato: %lld strati su %d hanno cache, %lld teste",
                   (long long) geometriaKv.strati, llama_model_n_layer(model),
                   (long long) geometriaKv.teste);
    }
    // B1: il modello e il contesto sono aperti a questo punto - se
    // gpuLayers!=0 era richiesto e un vero acceleratore e' registrato in
    // questa build, llama_model_load_from_file sarebbe FALLITO invece di
    // ripiegare in silenzio su meno strati (verificato prima di scrivere
    // questo campo). ⛔ NON si controlla `bersaglioScelto.empty()`: un test
    // strumentato REALE ha scoperto che vale "auto" (non vuoto!) anche sul
    // percorso di produzione che non chiede nulla di esplicito - la domanda
    // giusta e' se un acceleratore esiste DAVVERO in questa build, vedi
    // talos_esiste_dispositivo_offload().
    session->gpu_layers_effective =
        (gpuLayers != 0 && talos_esiste_dispositivo_offload()) ? (int) gpuLayers : 0;
    // ⛔⛔ B2, scoperto da una riga VERA scritta dal banco di prova, non da
    // rilettura: `bersaglioScelto == "auto"` non basta. `talos_risolvi_
    // bersaglio()` ha un SECONDO valore sentinella - "none" - quando il
    // chiamante chiede esplicitamente backend="none"/"cpu" (e' la strada
    // presa da OGNI riga del banco: TalosLocalBaselineDeviceTest.
    // backendRichiesto() traduce la richiesta vuota in "none" prima di
    // scendere). Una riga reale sul Pad portava backendDevice:"none"
    // (stringa) invece di null su un'apertura CPU pura - lo stesso difetto
    // di "auto", una seconda volta, con un nome diverso. Cercata online
    // un'API upstream che dica direttamente "nessun device reale in questo
    // llama_model_params" (nessuna, nell'header pubblico): la cura resta
    // locale. Non e' aggiungere una seconda stringa da confrontare: e'
    // smettere di confrontare stringhe. La domanda vera e' se `dispositivi`
    // porta un device reale - vuoto (auto) e [nullptr] (none/cpu) dicono
    // entrambi "nessuno"; ogni ramo che risolve un bersaglio vero lo mette
    // SEMPRE per primo (tre volte, sopra in questo file).
    bool haBersaglioEffettivo = !dispositivi.empty() && dispositivi.front() != nullptr;
    session->backend_target_effective = haBersaglioEffettivo ? bersaglioScelto : "";
    session->flash_attn_effective = llama_flash_attn_type_name(ctx_params.flash_attn_type);
    /*
     * ⛔ Letti da `model_params`, non dalle variabili dei rami che l'hanno
     * riempito: e' la stessa disciplina di `flash_attn_effective` qui sopra —
     * si dichiara cio' che e' stato PASSATO alla libreria, non cio' che si
     * credeva di passare. Se domani un ramo nuovo tocca `model_params` e si
     * dimentica di aggiornare una variabile locale, questi campi restano veri.
     * Il limite di `load_mode_effective` — `auto` non dice se mmap sia poi
     * stata scelta — sta dichiarato sul campo, nella struttura della sessione.
     */
    session->load_mode_effective     = llama_load_mode_name(model_params.load_mode);
    session->weight_repack_effective = model_params.use_extra_bufts;
    session->mmap_supported          = llama_supports_mmap();
    session->mlock_supported         = llama_supports_mlock();

    // Armata QUI e non nei parametri del contesto: la callback ha bisogno
    // dell'indirizzo della sessione, che un istante fa non esisteva ancora.
    // `llama_set_abort_callback` fa esattamente questo, e senza ricreare niente.
    llama_set_abort_callback(ctx, talos_deve_fermarsi, session);

    // P1-1 blocco 2: stesso motivo dell'abort callback appena sopra — il
    // pool si aggancia DOPO che la sessione esiste, non prima. Se fallisce,
    // il log lo dice e il contesto resta sul pool interno di default: non
    // è un motivo per far fallire l'apertura del modello.
    talos_avvia_threadpool(session, ctx, ctx_params.n_threads, ctx_params.n_threads_batch);

    // Costruito una volta, all'apertura: compilare un template Jinja a ogni
    // messaggio sarebbe lavoro rifatto identico per tutta la conversazione.
    // Un modello senza template non è un errore fatale — la formattazione lo
    // dirà al chiamante — ma è un fatto da registrare qui, dove si vede.
    try {
        session->templates = common_chat_templates_init(model, "");
    } catch (const std::exception & failure) {
        TALOS_LOGE("template non inizializzabile: %s", failure.what());
    }

    g_open_count.fetch_add(1, std::memory_order_relaxed);
    TALOS_LOGI("modello aperto: %s (contesto %u, thread %d gen / %d prefill, microbatch %u)",
               path.c_str(), llama_n_ctx(ctx), ctx_params.n_threads,
               ctx_params.n_threads_batch, llama_n_ubatch(ctx));
    return reinterpret_cast<jlong>(session);
}

/**
 * L'apertura di PRODUZIONE.
 *
 * ## ⭐⭐⭐ 2026-09-10 — la produzione può NOMINARE il bersaglio
 *
 * Fino a oggi questa porta passava richieste VUOTE, e vuoto significa «come
 * si è sempre fatto»: nessuna lista di dispositivi, quindi `gpuLayers` che
 * dice *quanti* strati spostare e nessuno che dica *dove*. Con un solo
 * acceleratore compilato nell'APK la differenza non si vedeva. Diventa
 * decisiva appena ce ne sono due — ed è la direzione in cui questo progetto
 * sta andando: l'owner ha deciso il 2026-09-10 che l'utente sceglie fra
 * **CPU, GPU e Hexagon**, quindi OpenCL e HTP possono convivere nello stesso
 * artefatto.
 *
 * ⛔ Con due acceleratori registrati, «sposta tutti gli strati» senza un nome
 * è una lotteria decisa dall'ordine di caricamento delle `.so` — sta scritto
 * per esteso in `TalosBackendInventory.java`, e questa è la porta da cui
 * quella lotteria entrerebbe in produzione.
 *
 * ⇒ Nominare ha un secondo effetto, ed è quello che serviva davvero:
 * `talos_risolvi_bersaglio()` risolve un dispositivo VERO, quindi
 * `backend_target_effective` smette di essere vuoto e la snapshot può dire
 * **quale** motore sta girando invece di lasciarlo dedurre. E un nome che non
 * si risolve fa FALLIRE l'apertura invece di ripiegare in silenzio sulla CPU
 * — che è precisamente il difetto («backend selezionabile non equivale a
 * backend realmente utilizzato») che stiamo togliendo di mezzo.
 *
 * ⛔ Vuoto resta «come si è sempre fatto». Chi non nomina niente attraversa
 * questa funzione senza toccare né la lista dei dispositivi né la Flash
 * Attention, esattamente come prima.
 *
 * @param backendName vuoto = nessuna richiesta · `none`/`cpu` = nessun
 *     offload, detto ad alta voce · altrimenti il nome di un registry come
 *     lo dichiara ggml (`OpenCL`, `Vulkan`, `HTP`).
 * @param deviceName vuoto = accettato solo se il registry espone UN solo
 *     dispositivo di offload; altrimenti il nome esatto.
 */
JNIEXPORT jlong JNICALL
Java_ai_talos_TalosLlamaNative_nativeOpen(JNIEnv * env, jclass, jstring modelPath,
                                          jint threads, jint contextTokens, jint gpuLayers,
                                          jboolean deterministic, jint threadsBatch,
                                          jint microBatch, jstring kvType,
                                          jstring loadMode, jint weightRepack,
                                          jstring backendName, jstring deviceName) {
    return talos_apri_modello(env, modelPath, threads, contextTokens, gpuLayers,
                              deterministic, threadsBatch, microBatch, kvType,
                              jstring_to_utf8(env, backendName),
                              jstring_to_utf8(env, deviceName),
                              /* Flash Attention: resta SOLO RICERCA. La decide
                               * `AUTO` in produzione, e il perché sta su
                               * `talos_modalita_fa()`. */
                              std::string(),
                              jstring_to_utf8(env, loadMode), weightRepack);
}

/**
 * ⛔ SOLO RICERCA — l'apertura che dice DOVE, non solo quanto.
 *
 * Stessa apertura di sopra, con tre parole in più: quale registry, quale
 * dispositivo, quale Flash Attention. Serve a qualificare un backend, e la
 * qualificazione è esattamente il lavoro in cui «la GPU» non è una risposta.
 *
 * @param backendName  vuoto = come oggi · `none`/`cpu` = nessun offload,
 *     esplicitamente · altrimenti il nome di un registry, es. `OpenCL`.
 * @param deviceName   vuoto = accettato solo se il registry espone UN solo
 *     dispositivo · altrimenti il nome canonico esatto.
 * @param flashAttentionMode `default` · `off` · `auto` · `on`.
 */
JNIEXPORT jlong JNICALL
Java_ai_talos_TalosLlamaNative_nativeOpenTargeted(JNIEnv * env, jclass, jstring modelPath,
                                                  jint threads, jint contextTokens, jint gpuLayers,
                                                  jboolean deterministic, jint threadsBatch,
                                                  jint microBatch, jstring kvType,
                                                  jstring backendName, jstring deviceName,
                                                  jstring flashAttentionMode) {
    return talos_apri_modello(env, modelPath, threads, contextTokens, gpuLayers,
                              deterministic, threadsBatch, microBatch, kvType,
                              jstring_to_utf8(env, backendName),
                              jstring_to_utf8(env, deviceName),
                              jstring_to_utf8(env, flashAttentionMode),
                              /*
                               * ⛔ Firma NON toccata, e di proposito: nove
                               * `androidTest` chiamano questa funzione, e
                               * allargarla li spegnerebbe tutti in una volta.
                               * Vuoto e `-1` valgono «come oggi», cioe' AUTO
                               * col repack di upstream — il riferimento contro
                               * cui la matrice del taccuino si misura.
                               */
                              std::string(), -1);
}

/**
 * ⛔ SOLO RICERCA — la GRAMMATICA, misurata invece che raccontata dai log.
 *
 * ⛔⛔ IL BUCO CHE CHIUDE. Il taccuino porta il numero che fa male — 46 attrezzi
 * producevano **55.871 byte** di GBNF e il parser li rifiutava con «number of
 * rules that are going to be repeated multiplied by the new repetition exceeds
 * sane defaults» — e porta anche il difetto rimasto aperto dall'8 agosto:
 * «Grammar still awaiting trigger» per tutta la generazione, cioè una
 * grammatica **pigra con un innesco solo** che non si accende mai.
 *
 * Ma quei due fatti stavano solo in logcat. Un numero che si può leggere solo
 * mentre succede non è una misura: non si mette in un artifact, non si confronta
 * con quello di ieri, e non diventa il rosso di una cura.
 *
 * Qui gli stessi fatti diventano una risposta ripetibile:
 *
 *  - quanto pesa la GBNF, in byte;
 *  - se è pigra, e con **quali** inneschi — tipo e parola, uno per uno, perché
 *    «pigra» da sola non dice se quella parola il modello la produce;
 *  - quanti token protetti sono davvero atomici: uno che il vocabolario rende
 *    con due token non è protetto a metà, non lo è affatto;
 *  - e soprattutto **se compila**, provandolo davvero.
 *
 * ⛔ La compilazione si PROVA, non si indovina. `common_sampler_init` non
 * segnala una GBNF non compilabile con `nullptr`: lancia. Il campionatore di
 * prova viene liberato subito e la sessione non viene toccata — questa domanda
 * non deve cambiare la risposta.
 *
 * @return {@code null} se nessun template è stato ancora applicato: la
 *     grammatica nasce lì, e prima non esiste una domanda da fare.
 */
JNIEXPORT jstring JNICALL
Java_ai_talos_TalosLlamaNative_nativeGrammarDiagnostics(JNIEnv * env, jclass, jlong handle) {
    std::lock_guard<std::mutex> serratura(g_motore);
    talos_session * session = as_session(handle);
    if (session == nullptr || !session->chat_ready) return nullptr;

    nlohmann::ordered_json out;

    /**
     * ⛔⛔ IL FORMATO PRIMA DELLA GRAMMATICA, e non è un dettaglio d'ordine.
     *
     * MISURATO il 2026-08-20: con Llama 3.2 la GBNF esce **vuota** per 1, 8, 24
     * e 46 attrezzi. Da sola quella riga sembra un guasto — «nessun vincolo,
     * quindi il modello può inventare» — e manderebbe a cercare una cura dove
     * non serve.
     *
     * Il pin che spediamo non usa più una GBNF per famiglia: i formati sono
     * `PEG_*`, e il vincolo lo fa un parser, non una grammatica. Quindi «GBNF
     * vuota» va letta **insieme** al formato scelto: con un formato PEG è la
     * risposta giusta; con un formato che la grammatica ce l'ha, è un difetto.
     *
     * ⇒ Senza questo campo il numero accanto non è interpretabile, e un numero
     * non interpretabile in un artifact è peggio di un campo assente.
     */
    const char * nome_formato = common_chat_format_name(session->chat.format);
    out["format"] = (int) session->chat.format;
    out["formatName"] = nome_formato == nullptr ? "" : nome_formato;
    out["supportsThinking"] = session->chat.supports_thinking;
    out["thinkingStartTag"] = session->chat.thinking_start_tag;

    /**
     * ⛔ Del parser PEG si misura la TAGLIA, non si copia l'albero.
     *
     * Con 46 attrezzi `parser` è un albero JSON da oltre cento kilobyte. Metterlo
     * in un artifact renderebbe il file illeggibile e, peggio, illeggibile
     * proprio dove serve leggerlo: nessuno diffa centomila caratteri per
     * accorgersi che un formato è cambiato.
     *
     * ⇒ Byte e nome del formato bastano a vedere una deriva; l'albero, se
     * servirà, si ricava rifacendo la stessa chiamata.
     */
    // llama.cpp v0.7.0 (22/10/2026): il lettore è un `common_peg_arena` (`common/chat.h:310`), non più il suo JSON: si contano i
    // nodi, non i byte, e la testa del testo non esiste più
    out["parserNodi"] = (uint64_t) session->chat.parser.size();

    const std::string & gbnf = session->chat.grammar;
    out["grammarBytes"] = (uint64_t) gbnf.size();
    out["grammarEmpty"] = gbnf.empty();
    out["grammarLazy"] = session->chat.grammar_lazy;

    nlohmann::ordered_json inneschi = nlohmann::ordered_json::array();
    for (const common_grammar_trigger & innesco : session->chat.grammar_triggers) {
        nlohmann::ordered_json uno;
        uno["type"] = (int) innesco.type;
        uno["value"] = innesco.value;
        inneschi.push_back(uno);
    }
    out["triggers"] = inneschi;
    out["triggerCount"] = (uint64_t) session->chat.grammar_triggers.size();

    // I token protetti si contano DUE volte: quanti ne chiede il template, e
    // quanti il vocabolario di questo modello rende con un token solo. La
    // differenza fra i due numeri è quella che sparisce in silenzio.
    size_t atomici = 0;
    nlohmann::ordered_json scartati = nlohmann::ordered_json::array();
    for (const std::string & piece : session->chat.preserved_tokens) {
        const std::vector<llama_token> ids =
                common_tokenize(session->vocab, piece, /*add_special*/ false,
                                /*parse_special*/ true);
        if (ids.size() == 1) atomici += 1;
        else scartati.push_back(piece);
    }
    out["preservedTokensRequested"] = (uint64_t) session->chat.preserved_tokens.size();
    out["preservedTokensAtomic"] = (uint64_t) atomici;
    out["preservedTokensDropped"] = scartati;

    // ⛔ La prova, non la previsione.
    if (gbnf.empty()) {
        out["compiles"] = true;
        out["compileError"] = nullptr;
    } else {
        common_params_sampling prova = session->sampling;
        prova.grammar = common_grammar(COMMON_GRAMMAR_TYPE_TOOL_CALLS, gbnf);
        prova.grammar_lazy = session->chat.grammar_lazy;
        prova.grammar_triggers = session->chat.grammar_triggers;
        prova.preserved_tokens.clear();
        for (const std::string & piece : session->chat.preserved_tokens) {
            const std::vector<llama_token> ids =
                    common_tokenize(session->vocab, piece, false, true);
            if (ids.size() == 1) prova.preserved_tokens.insert(ids[0]);
        }
        common_sampler * campione = nullptr;
        try {
            campione = common_sampler_init(session->model, prova);
            out["compiles"] = campione != nullptr;
            out["compileError"] = nullptr;
        } catch (const std::exception & guasto) {
            out["compiles"] = false;
            out["compileError"] = guasto.what();
        }
        if (campione != nullptr) common_sampler_free(campione);
    }

    // I primi byte: bastano a riconoscere una grammatica vuota, troncata o di
    // un'altra forma, senza portarsi dietro 55 KB in un artifact.
    out["grammarHead"] = gbnf.substr(0, 200);
    return env->NewStringUTF(out.dump().c_str());
}

JNIEXPORT jstring JNICALL
Java_ai_talos_TalosLlamaNative_nativeLastOpenError(JNIEnv * env, jclass) {
    const char * stage = talos_last_open_error.empty()
            ? "unknown"
            : talos_last_open_error.c_str();
    return env->NewStringUTF(stage);
}

JNIEXPORT jint JNICALL
Java_ai_talos_TalosLlamaNative_nativeTokensProduced(JNIEnv *, jclass, jlong handle) {
    talos_session * session = as_session(handle);
    return session == nullptr ? 0 : session->produced.load(std::memory_order_relaxed);
}

/**
 * ⛔⛔ Se l'ULTIMA corsa e' stata mollata dal motore, e non fermata da noi.
 *
 * Vedi {@code talos_session::abortita_dal_motore}: `llama_decode` torna 2 sia
 * quando la persona preme Stop sia quando il backend abbandona il grafo, e
 * queste due cose non possono contare allo stesso modo. Chi misura deve poter
 * rifiutare una corsa del secondo tipo invece di registrarla come prova che
 * quel motore funziona.
 *
 * ⛔ Si legge DOPO la corsa e prima della successiva: la prossima `run` lo
 * azzera.
 */
JNIEXPORT jboolean JNICALL
Java_ai_talos_TalosLlamaNative_nativeEngineAborted(JNIEnv *, jclass, jlong handle) {
    talos_session * session = as_session(handle);
    return session != nullptr
            && session->abortita_dal_motore.load(std::memory_order_relaxed);
}

/**
 * Formatta una conversazione col template DEL MODELLO.
 *
 * Non è rifinitura: ogni famiglia di modelli è stata addestrata su una
 * punteggiatura di ruoli sua — `<|im_start|>`, `[INST]`, `<|start_header_id|>` —
 * e darle quella sbagliata non produce un errore, produce risposte peggiori.
 * Il difetto si presenta come «questo modello locale è scarso», che è il modo
 * più costoso in cui un difetto possa presentarsi, perché manda a cambiare
 * modello invece che a cambiare prompt.
 *
 * Il template sta dentro il GGUF: lo chiediamo al modello invece di indovinarlo.
 * Se il file non ne porta uno, restituiamo stringa vuota e lo dice il chiamante:
 * inventare un formato «ragionevole» sarebbe esattamente l'errore descritto qui
 * sopra, commesso di proposito.
 */
JNIEXPORT jstring JNICALL
Java_ai_talos_TalosLlamaNative_nativeApplyChatTemplate(JNIEnv * env, jclass, jlong handle,
                                                       jstring messagesJson,
                                                       jstring toolsJson, jboolean pensa) {
    std::lock_guard<std::mutex> serratura(g_motore);
    talos_session * session = as_session(handle);
    if (session == nullptr) return env->NewStringUTF("");

    if (session->templates == nullptr) {
        TALOS_LOGE("il GGUF non porta un template di chat");
        return env->NewStringUTF("");
    }

    common_chat_templates_inputs inputs;
    inputs.add_generation_prompt = true;
    const std::string messages = jstring_to_utf8(env, messagesJson);
    try {
        inputs.messages = common_chat_msgs_parse_oaicompat(common_json::parse(messages));
    } catch (const std::exception &) {
        // Anche il testo dell'eccezione di un parser può citare il frammento
        // rifiutato: il codice stabile basta, la conversazione non va in log.
        TALOS_LOGE("messaggi chat non interpretabili");
        return env->NewStringUTF("");
    }
    if (inputs.messages.empty()) return env->NewStringUTF("");
    /**
     * I TOOL, passati al template invece che descritti a parole nel prompt.
     *
     * Owner 2026-08-03: «i locali devono avere le stesse possibilita' dei key».
     * Ogni famiglia annuncia una chiamata a modo suo — `<tool_call>`, JSON
     * puro, blocchi speciali — e quel formato sta nel template del GGUF. Qui i
     * tool arrivano nella forma OpenAI che il registro produce gia' per gli
     * altri provider, e il template li rende nella sintassi che QUESTO modello
     * e' stato addestrato a produrre.
     *
     * Un tool illeggibile non spegne la conversazione: si registra e si va
     * avanti senza. Meglio un modello che non puo' chiamare niente di un
     * modello che non risponde.
     */
    const std::string tools = jstring_to_utf8(env, toolsJson);
    if (!tools.empty()) {
        try {
            inputs.tools = common_chat_tools_parse_oaicompat(common_json::parse(tools));
            inputs.tool_choice = COMMON_CHAT_TOOL_CHOICE_AUTO;
        } catch (const std::exception & failure) {
            TALOS_LOGE("tool non interpretabili, procedo senza: %s", failure.what());
        }
    }
    // Il punto di tutta la faccenda: il Jinja del modello viene ESEGUITO,
    // invece di essere annusato per indovinare una famiglia.
    inputs.use_jinja = true;
    // Il ragionamento lo gestisce il template, e quindi il parser: è così che
    // i tag smettono di comparire nel corpo della risposta.
    inputs.reasoning_format = COMMON_REASONING_FORMAT_AUTO;
    /**
     * ⛔ IL RAGIONAMENTO SI CHIEDE, e non lo chiedevamo mai.
     *
     * `enable_thinking` nasce a `true` in llama.cpp e noi non lo toccavamo:
     * quindi TALOS domandava a Qwen3 di ragionare **anche per «ciao»**,
     * ignorando l'impostazione della persona. MISURATO sul Pad il 2026-08-08:
     * per rispondere «Ciao! Come posso aiutarti oggi?» il modello ha prodotto
     * **105 token**, di cui una decina di risposta e il resto di pensiero — a
     * 4,3 token al secondo sono venticinque secondi spesi per non dire niente.
     *
     * Non e' censura del ragionamento: e' non pagarlo dove nessuno l'ha
     * chiesto. Chi lo accende continua ad averlo.
     */
    inputs.enable_thinking = pensa == JNI_TRUE;
    try {
        session->chat = common_chat_templates_apply(session->templates.get(), inputs);
        session->chat_ready = true;
    } catch (const std::exception & failure) {
        // Un template Jinja è codice, e codice può rompersi su un modello che
        // non abbiamo mai visto. Detto per nome invece che come prompt vuoto:
        // «questo modello non si formatta» è un'informazione, un prompt vuoto è
        // un mistero.
        TALOS_LOGE("template di chat non applicabile: %s", failure.what());
        /*
         * ⛔⛔ E LA SEQUENZA DEI RUOLI, che è l'unica cosa che serve per capire.
         *
         * MISURATO sul Pad il 2026-08-19 con Gemma 3: il template rifiuta con
         * «Conversation roles must alternate user/assistant/…» e il messaggio
         * dell'eccezione non dice QUALE sequenza gli è arrivata. Senza quella
         * riga si tira a indovinare: due user di fila? un `tool` che il template
         * non conosce? un `system` che sposta gli indici pari?
         *
         * Si stampano SOLO i ruoli — mai il contenuto: una conversazione in
         * logcat sarebbe la cosa peggiore che questo file possa fare.
         */
        std::string ruoli;
        for (const auto & messaggio : inputs.messages) {
            if (!ruoli.empty()) ruoli += ">";
            ruoli += messaggio.role;
        }
        TALOS_LOGE("ruoli ricevuti: %s", ruoli.c_str());
        session->chat_ready = false;
        return env->NewStringUTF("");
    }

    applyGrammar(session);

    TALOS_LOGI("formato di chat: %s (ragionamento: %s, tool: %zu, grammatica: %s)",
               common_chat_format_name(session->chat.format),
               session->chat.supports_thinking ? "si" : "no",
               inputs.tools.size(),
               session->chat.grammar.empty() ? "no" : (session->chat.grammar_lazy ? "pigra" : "sempre"));
    return env->NewStringUTF(session->chat.prompt.str().c_str());
}

/**
 * Rilegge la risposta separando ciò che il modello ha PENSATO da ciò che ha
 * DETTO.
 *
 * Owner 2026-08-03, con Holo-3.1-4B: la risposta si apriva con `<think></think>`
 * stampati come testo. TALOS ha il cassetto «Ragionamento» e lo usa con i
 * provider di rete; sul motore locale non riconosceva i tag di questo modello e
 * finivano nel corpo.
 *
 * Non è una ripulitura a stringhe, ed è deliberato: la documentazione di Qwen
 * avverte di NON usare parser basati su parole d'arresto per i modelli che
 * ragionano, «because the model may output stopwords in the thought section».
 * Il formato lo conosce il template, quindi la lettura la fa chi il template
 * l'ha applicato.
 *
 * Restituisce JSON perché attraversare JNI una volta con un oggetto costa meno
 * di attraversarlo tre volte con tre stringhe, e perché il prossimo passo
 * aggiunge qui le chiamate ai tool senza cambiare la firma.
 */
JNIEXPORT jstring JNICALL
Java_ai_talos_TalosLlamaNative_nativeParseReply(JNIEnv * env, jclass, jlong handle, jstring reply) {
    std::lock_guard<std::mutex> serratura(g_motore);
    talos_session * session = as_session(handle);
    const std::string text = jstring_to_utf8(env, reply);
    if (session == nullptr || !session->chat_ready) {
        // Senza un formato non si inventa una lettura: si restituisce il testo
        // come sta, che è ciò che accadeva prima e almeno non perde nulla.
        nlohmann::ordered_json plain;
        plain["content"] = text;
        plain["reasoning"] = "";
        plain["toolCalls"] = nlohmann::ordered_json::array();
        return env->NewStringUTF(plain.dump().c_str());
    }

    nlohmann::ordered_json out;
    try {
        common_chat_parser_params parsing(session->chat);
        // llama.cpp v0.7.0: il ragionamento lo decide il template (`inputs.reasoning_format`), il lettore si copia com'è
        parsing.parser = session->chat.parser;
        // `is_partial` falso: questa è la risposta finita. Lo streaming continua
        // a mostrare il testo grezzo mentre arriva, ed è corretto — è alla fine
        // che si decide che cosa era ragionamento.
        common_chat_msg parsed = common_chat_parse(common_chat_input(text), false, parsing);

        /*
         * ââ LA CHIAMATA CHE IL PARSER LASCIAVA CADERE, e con lei la verita'.
         *
         * ## Il difetto, riprodotto sul Pad il 2026-08-08
         *
         * Modello locale, tool offerti, grammatica pigra con un solo innesco:
         * `<tool_call>`, tipo parola. Chiesto Â«accendi la torciaÂ», il modello
         * rispondeva Â«Fatto, torcia accesaÂ» e la torcia restava spenta â
         * nessuna scheda di consenso, nessun evento in `dumpsys media.camera`.
         *
         * ## La causa, che sta a monte di noi
         *
         * llama.cpp, issue #20260: il parser `peg-native` riceve TUTTO l'output,
         * e la radice della sua grammatica si aspetta di cominciare da
         * `<tool_call>`. Qualsiasi testo prima â e un modello che ragiona ne
         * produce SEMPRE â fa fallire la lettura. Il fallimento non Ã¨ rumoroso:
         * torna un messaggio senza chiamate, la prosa sopravvive, e quella prosa
         * dice Â«fattoÂ».
         *
         * â Un difetto che trasforma un tool mancato in una BUGIA Ã¨ peggio di
         * un tool che non parte: chi legge Â«fattoÂ» smette di controllare.
         *
         * ## La cura, e perche' questa
         *
         * Se il parser non ha trovato chiamate ma nel testo c'Ã¨ l'innesco, si
         * rilegge DAL marcatore: al parser si consegna esattamente cio' che la
         * sua radice sa leggere. Il ragionamento e la prosa restano quelli della
         * prima lettura, perche' quelli il parser li aveva presi bene.
         *
         * Non tocchiamo llama.cpp e non indoviniamo un formato: usiamo l'innesco
         * che il TEMPLATE ha dichiarato, quindi la correzione vale per ogni
         * modello, anche per quelli che useremo domani.
         */
        std::string testo_visibile = parsed.content;
        if (parsed.tool_calls.empty()) {
            for (const common_grammar_trigger & innesco : session->chat.grammar_triggers) {
                if (innesco.value.empty()) continue;
                const size_t dove = text.find(innesco.value);
                // `dove == 0` vuol dire che il parser aveva gia' il testo giusto
                // e non ha trovato niente lo stesso: non e' questo il caso.
                if (dove == std::string::npos || dove == 0) continue;

                const common_chat_msg riletto =
                        common_chat_parse(common_chat_input(text.substr(dove)), false, parsing);
                if (riletto.tool_calls.empty()) continue;

                TALOS_LOGI("chiamata recuperata: il parser era inciampato su %zu byte di prefisso "
                           "(innesco \"%.40s\", %zu chiamate)",
                           dove, innesco.value.c_str(), riletto.tool_calls.size());
                parsed.tool_calls = riletto.tool_calls;

                // La prosa si ferma dove comincia la chiamata: il blocco della
                // chiamata non e' testo per la persona.
                const size_t nel_contenuto = testo_visibile.find(innesco.value);
                if (nel_contenuto != std::string::npos) {
                    testo_visibile.erase(nel_contenuto);
                }
                break;
            }
        }

        /*
         * â E se nemmeno cosi' si recupera, lo si DICE.
         *
         * Il caso peggiore non e' la chiamata persa: e' la chiamata persa in
         * silenzio. Finche' questo ramo taceva, l'unica traccia del difetto era
         * una risposta sbagliata in chat, che nessun registro spiegava.
         */
        if (parsed.tool_calls.empty()) {
            for (const common_grammar_trigger & innesco : session->chat.grammar_triggers) {
                if (!innesco.value.empty() && text.find(innesco.value) != std::string::npos) {
                    TALOS_LOGE("â il testo contiene l'innesco \"%.40s\" ma il parser non ha trovato "
                               "NESSUNA chiamata: la risposta che segue potrebbe affermare il falso",
                               innesco.value.c_str());
                    break;
                }
            }
        }

        out["content"] = testo_visibile;
        out["reasoning"] = parsed.reasoning_content;
        /**
         * Le chiamate ai tool, che uscivano di qui gia' prima e venivano
         * buttate.
         *
         * `common_chat_msg` porta `tool_calls` accanto a `content` e
         * `reasoning_content`, popolate dallo stesso parser che conosce il
         * formato di QUESTO modello. Non serviva scrivere un lettore per
         * famiglia — e la documentazione di Qwen avverte esplicitamente di non
         * provarci con parser a parole d'arresto, «because the model may output
         * stopwords in the thought section».
         */
        nlohmann::ordered_json calls = nlohmann::ordered_json::array();
        for (const common_chat_tool_call & call : parsed.tool_calls) {
            nlohmann::ordered_json entry;
            entry["name"] = call.name;
            entry["arguments"] = call.arguments;
            entry["id"] = call.id;
            calls.push_back(std::move(entry));
        }
        out["toolCalls"] = std::move(calls);
    } catch (const std::exception & failure) {
        // Una risposta che non si lascia leggere non è una risposta persa.
        TALOS_LOGE("risposta non interpretabile: %s", failure.what());
        out["content"] = text;
        out["reasoning"] = "";
        out["toolCalls"] = nlohmann::ordered_json::array();
    }
    return env->NewStringUTF(out.dump().c_str());
}

/**
 * ⛔ CODICE COL MOTORE LOCALE (ledger `LEDGER-CODICE-MOTORE-LOCALE-2026-10-18.md`, emendamento «streaming senza compute_diffs»):
 * la lettura PARZIALE di una risposta che sta ancora arrivando, per lo streaming verso r4 (`TalosMotoreOspite`). Solo testo e
 * ragionamento: le chiamate agli attrezzi escono alla fine, da `nativeParseReply`, che ha il rimedio a llama.cpp #20260 (il parser
 * `peg-native` che non vede una chiamata dopo del testo). Qui quel difetto farebbe passare il markup della chiamata come testo: per
 * questo il testo si TAGLIA al primo innesco del template, e una coda che è l'inizio di un innesco (`<tool_`) si trattiene finché non
 * si sa che cosa diventa — come fa `llama-server` con le parole d'arresto.
 *
 * ⛔ È una VEDETTA (vedi `g_motore`): non prende la serratura del motore, perché `nativeGenerate` la tiene per tutto il giro e la
 * lettura serve proprio MENTRE il giro va avanti. Legge `session->chat`, che durante la generazione nessuno scrive (`chatPrompt` e
 * `close` prendono la serratura e aspettano la fine). Il testo arriva da `nativeTextSoFar`, già tagliato a un carattere intero.
 */
size_t talos_utf8_intero(const std::string & testo);  // definita più sotto, con la sua storia

static size_t talos_coda_di_innesco(const std::string & testo, const std::vector<common_grammar_trigger> & inneschi) {
    size_t trattenere = 0;
    for (const common_grammar_trigger & innesco : inneschi) {
        const std::string & v = innesco.value;
        if (v.empty()) continue;
        const size_t massimo = std::min(v.size() - 1, testo.size());
        for (size_t n = massimo; n > trattenere; --n) {
            if (testo.compare(testo.size() - n, n, v, 0, n) == 0) {
                trattenere = n;
                break;
            }
        }
    }
    return trattenere;
}

JNIEXPORT jstring JNICALL
Java_ai_talos_TalosLlamaNative_nativeParseReplyPartial(JNIEnv * env, jclass, jlong handle, jstring reply) {
    talos_session * session = as_session(handle);
    const std::string text = jstring_to_utf8(env, reply);
    nlohmann::ordered_json out;
    out["content"] = "";
    out["reasoning"] = "";
    if (session == nullptr || !session->chat_ready) return env->NewStringUTF(out.dump().c_str());
    try {
        common_chat_parser_params parsing(session->chat);
        // llama.cpp v0.7.0: il ragionamento lo decide il template (`inputs.reasoning_format`), il lettore si copia com'è
        parsing.parser = session->chat.parser;
        const common_chat_msg parsed = common_chat_parse(common_chat_input(text), true, parsing);
        std::string testo = parsed.content;
        for (const common_grammar_trigger & innesco : session->chat.grammar_triggers) {
            if (innesco.value.empty()) continue;
            const size_t dove = testo.find(innesco.value);
            if (dove != std::string::npos) testo.erase(dove);
        }
        testo.erase(testo.size() - talos_coda_di_innesco(testo, session->chat.grammar_triggers));
        // un taglio può cadere a metà di un carattere: la macchina virtuale non lo perdona (`talos_utf8_intero`)
        testo.erase(talos_utf8_intero(testo));
        std::string ragionamento = parsed.reasoning_content;
        ragionamento.erase(talos_utf8_intero(ragionamento));
        out["content"] = testo;
        out["reasoning"] = ragionamento;

        /*
         * Le chiamate IN CORSO (sessione lunga sul Pad, 21/10/2026: un `scrivi` lungo teneva r4 senza dati per più di 300 s e il
         * guardiano dei dati chiudeva la richiesta). Come la lettura finale, si rilegge DAL primo innesco (rimedio a llama.cpp #20260),
         * qui con `is_partial`: nome e argomenti fin dove sono arrivati. Java manda solo le aggiunte in coda e trattiene la coda
         * incerta (`TalosMotoreOspiteFlusso.avanzaChiamate`). Una lettura che non riesce non dice niente: aspetta la prossima.
         */
        nlohmann::ordered_json chiamate = nlohmann::ordered_json::array();
        try {
            std::vector<common_chat_tool_call> trovate = parsed.tool_calls;
            if (trovate.empty()) {
                for (const common_grammar_trigger & innesco : session->chat.grammar_triggers) {
                    if (innesco.value.empty()) continue;
                    const size_t dove = text.find(innesco.value);
                    if (dove == std::string::npos || dove == 0) continue;
                    trovate = common_chat_parse(common_chat_input(text.substr(dove)), true, parsing).tool_calls;
                    break;
                }
            }
            for (const common_chat_tool_call & call : trovate) {
                std::string argomenti = call.arguments;
                argomenti.erase(talos_utf8_intero(argomenti));
                nlohmann::ordered_json entry;
                entry["name"] = call.name;
                entry["arguments"] = argomenti;
                entry["id"] = call.id;
                chiamate.push_back(std::move(entry));
            }
        } catch (const std::exception & failure) {
            TALOS_LOGI("lettura parziale delle chiamate non riuscita: %s", failure.what());
        }
        out["toolCalls"] = std::move(chiamate);
    } catch (const std::exception & failure) {
        // una lettura parziale che non riesce non dice niente: il flusso aspetta la prossima, o la finale
        TALOS_LOGI("lettura parziale non riuscita: %s", failure.what());
    }
    return env->NewStringUTF(out.dump().c_str());
}

/**
 * ⛔ Quanti byte di `testo` si possono consegnare a Java SENZA tagliare a metà
 * un carattere.
 *
 * ## Il difetto, con il messaggio della macchina virtuale
 *
 * RIPRODOTTO sul Pad il 2026-08-08. L'app muore, e il tombstone dice:
 *
 * ```
 * JNI DETECTED ERROR IN APPLICATION: input is not valid Modified UTF-8:
 * illegal continuation byte 0
 * ```
 * sul filo `talos-llama-watch`, cioe' quello che fotografa il testo mentre la
 * generazione va avanti per mostrarlo in chat.
 *
 * La causa e' semplice e inevitabile: un token non e' un carattere. «è» sta in
 * due byte, un'emoji in quattro, e llama.cpp li puo' emettere in token
 * diversi. Se la fotografia cade in mezzo, l'ultimo carattere e' monco —
 * `NewStringUTF` lo rifiuta e la macchina virtuale **abbatte il processo**.
 * Non e' un carattere sbagliato a schermo: e' l'app che sparisce, e sparisce
 * piu' spesso quanto piu' si scrive in italiano.
 *
 * ## Perche' TAGLIARE e non aggiustare
 *
 * I byte che mancano non sono persi: arrivano col token successivo, e la
 * fotografia dopo li conterra' tutti. Trattenere una coda incompleta per
 * qualche decina di millisecondi e' invisibile; consegnarla e' fatale.
 *
 * Il conto e' quello di UTF-8 e basta: un byte iniziale dice quanti byte segue
 * (110xxxxx due, 1110xxxx tre, 11110xxx quattro), e se dall'ultimo inizio non
 * ce ne sono abbastanza, il carattere non e' ancora arrivato.
 */
size_t talos_utf8_intero(const std::string & testo) {
    const size_t n = testo.size();
    // Si guardano al massimo gli ultimi tre byte: piu' indietro un carattere
    // non puo' cominciare.
    const size_t minimo = n >= 3 ? n - 3 : 0;
    for (size_t i = n; i > minimo; --i) {
        const unsigned char b = (unsigned char) testo[i - 1];
        if ((b & 0xC0) == 0x80) continue;          // byte di continuazione
        const size_t attesi = (b & 0x80) == 0x00 ? 1
                            : (b & 0xE0) == 0xC0 ? 2
                            : (b & 0xF0) == 0xE0 ? 3
                            : (b & 0xF8) == 0xF0 ? 4
                            : 1;                    // byte invalido: passa e basta
        const size_t disponibili = n - (i - 1);
        return disponibili >= attesi ? n : i - 1;
    }
    return n;
}

/**
 * Il testo prodotto finora. Interrogabile mentre la generazione è in corso: è
 * così che la chat mostra le parole mentre arrivano.
 */
JNIEXPORT jstring JNICALL
Java_ai_talos_TalosLlamaNative_nativeTextSoFar(JNIEnv * env, jclass, jlong handle) {
    talos_session * session = as_session(handle);
    if (session == nullptr) return env->NewStringUTF("");
    std::lock_guard<std::mutex> guard(session->text_lock);
    // ⛔ Mai un carattere a meta': la macchina virtuale non lo perdona.
    return env->NewStringUTF(session->text.substr(0, talos_utf8_intero(session->text)).c_str());
}

/**
 * ⭐⭐⭐ IL DELTA VERO — solo i byte mai consegnati prima.
 *
 * `nativeTextSoFar` copiava tutta la risposta a ogni sguardo (ogni 90 ms), e
 * Java ne mandava a Vue solo la coda nuova. Ma il costo era GIA' stato pagato:
 * il pezzo caro e' la copia native->Java, e quella era l'intera stringa. Su una
 * risposta lunga i byte attraversati crescono col QUADRATO della lunghezza.
 *
 * Questa funzione consegna soltanto i byte da `text_drained` in poi, e avanza il
 * puntatore. Il totale copiato attraverso il ponte torna LINEARE.
 *
 * ⛔ E il confine UTF-8 e' il punto delicato: se la coda nuova finisce a meta' di
 * un carattere multibyte, quel resto NON si manda — si lascia in `text`, non si
 * avanza `drained` oltre, e il prossimo giro lo raccogliera' completo. Mandare
 * mezzo carattere alla macchina virtuale e' un crash, non un carattere strano.
 *
 * ⛔ `nativeTextSoFar` resta: il benchmark e il recupero da errore leggono il
 * testo intero, e non e' quella la strada calda. Questa e' per lo streaming.
 */
JNIEXPORT jstring JNICALL
Java_ai_talos_TalosLlamaNative_nativeDrainText(JNIEnv * env, jclass, jlong handle) {
    talos_session * session = as_session(handle);
    if (session == nullptr) return env->NewStringUTF("");
    std::lock_guard<std::mutex> guard(session->text_lock);

    const size_t totale = session->text.size();
    // Niente di nuovo: la coda e' vuota, e restituire "" costa una stringa vuota
    // invece dell'intera risposta.
    if (session->text_drained >= totale) return env->NewStringUTF("");

    // I byte non ancora consegnati, tagliati all'ultimo carattere COMPLETO.
    const std::string coda = session->text.substr(session->text_drained);
    const size_t completi = talos_utf8_intero(coda);
    if (completi == 0) {
        // La coda e' solo l'inizio di un carattere multibyte: si aspetta il
        // resto. `drained` NON avanza, cosi' il prossimo giro riparte da qui.
        return env->NewStringUTF("");
    }

    session->text_drained += completi;
    return env->NewStringUTF(coda.substr(0, completi).c_str());
}


JNIEXPORT void JNICALL
Java_ai_talos_TalosLlamaNative_nativeCancel(JNIEnv *, jclass, jlong handle) {
    talos_session * session = as_session(handle);
    if (session != nullptr) session->cancelled.store(true, std::memory_order_relaxed);
}

JNIEXPORT jint JNICALL
Java_ai_talos_TalosLlamaNative_nativeContextTokens(JNIEnv *, jclass, jlong handle) {
    std::lock_guard<std::mutex> serratura(g_motore);
    talos_session * session = as_session(handle);
    return session == nullptr ? 0 : (jint) llama_n_ctx(session->ctx);
}

/**
 * La cache che è stata creata davvero: `"q8_0"` oppure `"f16"`.
 *
 * Chiedere non è ottenere — la creazione del contesto è il collaudo, e un
 * ripiego silenzioso lascerebbe chi calcola il tetto di contesto convinto che
 * un token pesi la metà di quanto pesa.
 */
/**
 * ⭐ QUESTO FILE È UN MODELLO CON CUI SI PUÒ PARLARE?
 *
 * ## Il difetto
 *
 * Owner 2026-08-06: nel selettore compariva **`mmproj-F16.gguf`**, e sceglierlo
 * dava «questo file non può essere aperto come modello GGUF compatibile». Non è
 * un modello: è il **proiettore** che accompagna un modello visivo, e da solo
 * non risponde a niente. Peggio: appena installato, all'avvio veniva scelto da
 * solo — MISURATO sul Pad, chip a `mmproj-F16` su un'app appena aperta.
 *
 * ## Perché non si filtra il nome
 *
 * «Se si chiama mmproj» è una stringa scritta a mano, contro la regola che
 * TALOS si adatta: un proiettore chiamato in un altro modo passerebbe lo
 * stesso, e un modello vero che contenesse quella parola verrebbe nascosto.
 *
 * Si chiede al file. Un modello di linguaggio **dichiara quanti strati ha**;
 * un proiettore dichiara l'architettura `clip` e non ha `<arch>.block_count`.
 * Non serve enumerare le architetture buone — che sarebbe la stessa lista
 * scritta a mano, spostata — basta chiedere se c'è ciò che serve per parlare.
 *
 * ## Perché costa quasi niente
 *
 * `gguf_init_from_file` con `no_alloc` legge **solo i metadati**: nessun
 * tensore entra in memoria. È la differenza fra guardare la copertina e
 * caricare in RAM otto gigabyte per scoprire che non era un libro.
 */
JNIEXPORT jstring JNICALL
Java_ai_talos_TalosLlamaNative_nativeArchitectureOf(JNIEnv * env, jclass, jstring modelPath) {
    const std::string path = jstring_to_utf8(env, modelPath);
    if (path.empty()) return nullptr;

    gguf_init_params params = { /*.no_alloc =*/ true, /*.ctx =*/ nullptr };
    gguf_context * gguf = gguf_init_from_file(path.c_str(), params);
    if (gguf == nullptr) return nullptr;

    std::string architettura;
    const int64_t chiave = gguf_find_key(gguf, "general.architecture");
    if (chiave >= 0) architettura = gguf_get_val_str(gguf, chiave);

    // Quanti strati: la domanda che separa un modello da tutto il resto. Un
    // proiettore ha la sua architettura e non ha questo, e un file che non lo
    // dichiara non puo' generare nemmeno un token.
    int64_t strati = 0;
    if (!architettura.empty()) {
        const std::string chiaveStrati = architettura + ".block_count";
        const int64_t indice = gguf_find_key(gguf, chiaveStrati.c_str());
        if (indice >= 0) strati = (int64_t) gguf_get_val_u32(gguf, indice);
    }
    /*
     * ⭐⭐⭐ IL FORMATO DEI PESI, e serve PRIMA di aprire il modello.
     *
     * Misurato sul Pad l'11/09/2026 — stesso modello, stesso giorno, cambia
     * solo questo numero:
     *
     *   Qwen3-4B  Q4_0    (ftype 2)   NPU  lettura 1126 t/s
     *   Qwen3-4B  Q4_K_M  (ftype 15)  NPU  lettura   55,7      ← venti volte piu' piano
     *                                 GPU  lettura  206
     *
     * ⛔ Va letto QUI e non a modello aperto: la scelta del motore si fa prima
     * dell'apertura, e aprire per sapere dove aprire sarebbe pagare i pesi due
     * volte — lo stesso difetto che il ledger ha gia' registrato una volta
     * («il modello veniva aperto DUE volte»).
     *
     * ⛔ `-1` quando la chiave manca: non e' zero, che e' `F32` ed e' un
     * formato vero. Chi legge deve poter distinguere «non dichiarato» da «non
     * quantizzato».
     */
    int64_t ftype = -1;
    {
        const int64_t indice = gguf_find_key(gguf, "general.file_type");
        if (indice >= 0) ftype = (int64_t) gguf_get_val_u32(gguf, indice);
    }
    gguf_free(gguf);

    char json[256];
    snprintf(json, sizeof(json),
             "{\"architecture\":\"%s\",\"layers\":%lld,\"fileType\":%lld}",
             architettura.c_str(), (long long) strati, (long long) ftype);
    return env->NewStringUTF(json);
}

/**
 * La forma del modello, letta dai METADATI e senza aprire niente.
 *
 * ⛔ Non da `llama_model_n_ctx_train` & co. quando si e' aperto con
 * `vocab_only`: upstream `load_hparams` esce alla riga «everything past this
 * point is not vocab-related» e gli iperparametri restano a zero. Non e' un
 * difetto nostro ne' loro — un modello di solo vocabolario non ha iperparametri
 * per definizione. I numeri pero' esistono lo stesso, nelle chiavi
 * `<arch>.*`, e leggerli dai metadati non costa niente.
 *
 * MISURATO il 2026-08-07: senza questa lettura il piano rispondeva
 * `trainedContext: 0`, cioe' avrebbe fatto aprire ogni modello al minimo.
 *
 * `headDim` si ricava da `n_embd / n_head`, la stessa relazione che usa la
 * sonda a modello aperto: una relazione sola, non due che poi divergono.
 */
struct talos_forma_gguf {
    int64_t layers          = 0;
    int64_t kvHeads         = 0;
    int64_t headDim         = 0;
    int64_t trainedContext  = 0;
    int64_t weightBytes     = 0;
};

/** Un intero dai metadati, qualunque larghezza abbia dichiarato chi ha scritto il file. */
static int64_t talos_gguf_intero(const gguf_context * gguf, const std::string & chiave) {
    const int64_t indice = gguf_find_key(gguf, chiave.c_str());
    if (indice < 0) return 0;
    switch (gguf_get_kv_type(gguf, indice)) {
        case GGUF_TYPE_UINT32: return (int64_t) gguf_get_val_u32(gguf, indice);
        case GGUF_TYPE_INT32:  return (int64_t) gguf_get_val_i32(gguf, indice);
        case GGUF_TYPE_UINT64: return (int64_t) gguf_get_val_u64(gguf, indice);
        case GGUF_TYPE_INT64:  return (int64_t) gguf_get_val_i64(gguf, indice);
        case GGUF_TYPE_UINT16: return (int64_t) gguf_get_val_u16(gguf, indice);
        default: return 0;
    }
}

static talos_forma_gguf talos_forma_dai_metadati(const std::string & path) {
    talos_forma_gguf forma;

    gguf_init_params params = { /*.no_alloc =*/ true, /*.ctx =*/ nullptr };
    gguf_context * gguf = gguf_init_from_file(path.c_str(), params);
    if (gguf == nullptr) return forma;

    std::string architettura;
    const int64_t chiave = gguf_find_key(gguf, "general.architecture");
    if (chiave >= 0) architettura = gguf_get_val_str(gguf, chiave);

    if (!architettura.empty()) {
        forma.trainedContext = talos_gguf_intero(gguf, architettura + ".context_length");

        /*
         * ⛔⛔ LO STESSO DIFETTO, UNA SECONDA VOLTA — e da qui passa il
         * `planPrompt`, cioe' la scelta del contesto PRIMA di caricare i pesi.
         *
         * `talos_gguf_intero()` sceglie sul tipo della chiave e cade nel
         * `default: return 0` appena il tipo e' ARRAY. Su LFM2
         * `attention.head_count_kv` **e'** un array (`arr[i32,30]`, letto sul
         * Pad il 2026-09-10) ⇒ `kvHeads` usciva 0 esattamente come dall'altra
         * strada, e per la stessa ragione: una domanda per-strato a cui si
         * rispondeva con un numero solo.
         *
         * `layers` qui vuol dire la stessa cosa che vuol dire in
         * `nativeModelShape`: gli strati **che hanno la cache**. Su un
         * transformer e' `block_count`; su un ibrido e' il conteggio dei
         * `head_count_kv > 0`.
         */
        const int64_t blocchi = talos_gguf_intero(gguf, architettura + ".block_count");
        const talos_geometria_kv geometria = talos_geometria_kv_di(
            gguf, architettura, blocchi,
            talos_gguf_intero(gguf, architettura + ".attention.head_count_kv"),
            talos_gguf_intero(gguf, architettura + ".attention.head_count"));
        forma.layers  = geometria.strati;
        forma.kvHeads = geometria.teste;

        // La testa: dichiarata quando c'e', altrimenti dedotta come fa il
        // lettore ufficiale. Zero resta zero — «non misurabile» e' un esito.
        forma.headDim = talos_gguf_intero(gguf, architettura + ".attention.key_length");
        if (forma.headDim <= 0) {
            const int64_t embedding = talos_gguf_intero(gguf, architettura + ".embedding_length");
            const int64_t teste     = talos_gguf_intero(gguf, architettura + ".attention.head_count");
            if (teste > 0) forma.headDim = embedding / teste;
        }
    }
    gguf_free(gguf);

    /*
     * Il peso e' quello del FILE, non la somma dei tensori: con `vocab_only`
     * nessun tensore e' stato caricato, e cio' che occupera' la memoria e'
     * comunque quello che sta sul disco.
     */
    struct stat info {};
    if (stat(path.c_str(), &info) == 0) forma.weightBytes = (int64_t) info.st_size;

    return forma;
}

/**
 * ⭐⭐ QUANTO CONTESTO SERVE — chiesto PRIMA di caricare i pesi.
 *
 * ## Perche' esiste
 *
 * Il contesto giusto per una conversazione si conosce solo dopo aver applicato
 * il template del modello e contato i token. Ma applicare il template richiedeva
 * un modello aperto, e aprirlo richiede di sapere quanto contesto dargli: un
 * cerchio. La soluzione era: apri col predefinito, scopri che serve di piu',
 * riapri. **Due aperture per un messaggio.**
 *
 * La prima cura ha tolto la seconda LETTURA DAL DISCO ricostruendo il solo
 * contesto — MISURATO: 2875 ms risparmiati su un modello da 1,8 GB, e molti di
 * piu' su uno grande. Restava comunque un contesto costruito e buttato, che su
 * un prompt lungo vale un altro secondo e mezzo di allocazione di cache.
 *
 * ## La cura vera: `vocab_only`
 *
 * `llama_model_params.vocab_only` carica **soltanto il vocabolario, nessun
 * tensore** — l'header lo dice in una riga, e la discussione upstream #7783
 * conferma che i metadati restano leggibili. Cioe' si puo' applicare il
 * template, tokenizzare e contare **senza toccare i gigabyte**.
 *
 * Con questo il cerchio si spezza: prima si conta, poi si apre UNA volta col
 * contesto giusto. Nessun contesto costruito per essere buttato.
 *
 * ⛔ E si chiude subito. Un vocabolario e' qualche megabyte, ma tenerlo aperto
 * accanto al modello vero sarebbe una seconda copia della stessa cosa che
 * nessuno usa.
 */
JNIEXPORT jstring JNICALL
Java_ai_talos_TalosLlamaNative_nativePlanPrompt(JNIEnv * env, jclass, jstring modelPath,
                                                jstring messagesJson,
                                                jstring toolsJson, jboolean pensa) {
    const std::string path = jstring_to_utf8(env, modelPath);
    if (path.empty()) return nullptr;

    llama_model_params model_params = llama_model_default_params();
    // Solo il vocabolario: nessun tensore entra in memoria.
    model_params.vocab_only = true;
    llama_model * model = llama_model_load_from_file(path.c_str(), model_params);
    if (model == nullptr) return nullptr;

    std::string prompt;
    int32_t token = -1;
    common_chat_templates_ptr templates;
    try {
        templates = common_chat_templates_init(model, "");
    } catch (const std::exception &) {
        llama_model_free(model);
        return nullptr;
    }
    if (templates) {
        prompt = talos_apply_chat_template(templates.get(), env, messagesJson, toolsJson,
                                           pensa == JNI_TRUE);
    }
    if (!prompt.empty()) {
        const llama_vocab * vocab = llama_model_get_vocab(model);
        token = -llama_tokenize(vocab, prompt.c_str(), (int32_t) prompt.size(),
                                nullptr, 0, true, true);
    }
    llama_model_free(model);
    const talos_forma_gguf forma = talos_forma_dai_metadati(path);

    if (token <= 0) return nullptr;
    char json[384];
    snprintf(json, sizeof(json),
             "{\"promptTokens\":%d,\"trainedContext\":%lld,\"layers\":%lld,"
             "\"kvHeads\":%lld,\"headDim\":%lld,\"weightBytes\":%lld}",
             (int) token, (long long) forma.trainedContext, (long long) forma.layers,
             (long long) forma.kvHeads, (long long) forma.headDim,
             (long long) forma.weightBytes);
    return env->NewStringUTF(json);
}

/**
 * Legge le capability del template senza caricare i tensori. È un preflight:
 * chi usa il risultato decide se passare il contratto OpenAI direttamente al
 * Jinja o usare il profilo prompt; non costruisce né restituisce un prompt.
 */
JNIEXPORT jstring JNICALL
Java_ai_talos_TalosLlamaNative_nativeTemplateCapabilities(JNIEnv * env, jclass,
                                                          jstring modelPath) {
    const std::string path = jstring_to_utf8(env, modelPath);
    if (path.empty()) return nullptr;

    llama_model_params model_params = llama_model_default_params();
    model_params.vocab_only = true;
    llama_model * model = llama_model_load_from_file(path.c_str(), model_params);
    if (model == nullptr) return nullptr;

    std::string capabilities;
    try {
        common_chat_templates_ptr templates = common_chat_templates_init(model, "");
        capabilities = talos_template_capabilities_json(templates.get());
    } catch (const std::exception &) {
        TALOS_LOGE("capability del template non inizializzabili");
    }
    llama_model_free(model);
    return capabilities.empty() ? nullptr : env->NewStringUTF(capabilities.c_str());
}

/**
 * ⭐ IL CONTESTO SI RIFA', IL MODELLO RESTA.
 *
 * ## Il difetto, letto dal registro dell'owner
 *
 * MISURATO il 2026-08-06: **111 secondi** prima della prima parola al primo
 * messaggio, e **195 millisecondi** ai giri successivi dello stesso invio. La
 * causa non era il prefill: era che il modello veniva aperto **due volte**. Una
 * col contesto predefinito, e subito dopo di nuovo per allargarlo — perche' il
 * fabbisogno vero si conosce solo dopo aver applicato il template, che richiede
 * un modello gia' aperto.
 *
 * ## Perche' era evitabile
 *
 * `llama_model` e `llama_context` sono due cose separate: i pesi da una parte, la
 * cache e i buffer dall'altra. Allargare il contesto **non** richiede rileggere
 * due gigabyte dal disco — richiede buttare il contesto e farne uno nuovo. Erano
 * i nostri `open()` a liberarli insieme, non llama.cpp a pretenderlo.
 *
 * ⛔ Il campionatore invece va rifatto: e' costruito sul modello ma tiene lo
 * stato delle penalita' di ripetizione, e uno stato che sopravvive a un contesto
 * azzerato parla di una conversazione che non esiste piu'.
 *
 * @return il contesto ottenuto, o 0 se la ricostruzione e' fallita — nel qual
 *     caso la sessione resta **senza contesto** e chi chiama deve riaprire tutto.
 */
JNIEXPORT jint JNICALL
Java_ai_talos_TalosLlamaNative_nativeReopenContext(JNIEnv * env, jclass, jlong handle,
                                                   jint threads, jint contextTokens,
                                                   jint threadsBatch, jint microBatch,
                                                   jstring kvType, jboolean deterministic) {
    std::lock_guard<std::mutex> serratura(g_motore);
    talos_session * session = as_session(handle);
    if (session == nullptr || session->model == nullptr) return 0;

    llama_context_params ctx_params = llama_context_default_params();
    ctx_params.n_ctx           = contextTokens > 0 ? (uint32_t) contextTokens : 0;
    ctx_params.n_batch         = 512;
    ctx_params.n_ubatch        = microBatch > 0 ? (uint32_t) microBatch : 256;
    ctx_params.n_threads       = threads > 0 ? threads : 4;
    ctx_params.n_threads_batch = threadsBatch > 0 ? threadsBatch : ctx_params.n_threads;
    ctx_params.no_perf         = true;

    const std::string tipoKv = jstring_to_utf8(env, kvType);
    const bool vuoleLeggera = tipoKv == "q8_0";
    if (vuoleLeggera) {
        ctx_params.type_k = GGML_TYPE_Q8_0;
        ctx_params.type_v = GGML_TYPE_Q8_0;
        ctx_params.flash_attn_type = LLAMA_FLASH_ATTN_TYPE_AUTO;
    }

    // D-45: stessa regola della prima apertura, o il contesto ricostruito
    // perderebbe la cache SWA piena mentre il divieto di riuso resta sollevato.
    talos_applica_esperimenti(ctx_params, session->model, session->gpu_layers_effective != 0);
    llama_context * nuovo = llama_init_from_model(session->model, ctx_params);
    if (nuovo == nullptr && vuoleLeggera) {
        ctx_params.type_k = GGML_TYPE_F16;
        ctx_params.type_v = GGML_TYPE_F16;
        nuovo = llama_init_from_model(session->model, ctx_params);
    }
    if (nuovo == nullptr) {
        TALOS_LOGE("contesto non ricostruito a %d token", contextTokens);
        return 0;
    }

    common_params_sampling sampling;
    if (deterministic) sampling.temp = 0.0f;
    common_sampler * campionatore = common_sampler_init(session->model, sampling);
    if (campionatore == nullptr) {
        // Meglio nessun contesto nuovo che un contesto senza chi sceglie i
        // token: chi chiama riapre tutto, che e' lento ma corretto.
        llama_free(nuovo);
        TALOS_LOGE("campionatore non ricostruito");
        return 0;
    }

    // P1-1 blocco 2: il pool VECCHIO e' agganciato al ctx VECCHIO — va
    // fermato mentre session->ctx e' ancora lui, prima che la riga sotto lo
    // sostituisca. Fermarlo dopo la sostituzione chiamerebbe
    // llama_detach_threadpool sul contesto SBAGLIATO (il nuovo, che non ha
    // ancora nessun pool esterno agganciato).
    talos_ferma_threadpool(session);

    // Da qui in poi si sostituisce, e l'ordine conta: prima si stacca il
    // vecchio dalla sessione, poi lo si libera. Un contesto liberato ma ancora
    // puntato e' un uso dopo la liberazione che si manifesta a caso.
    llama_context * vecchio = session->ctx;
    common_sampler * vecchioCampionatore = session->sampler;
    session->ctx     = nuovo;
    session->sampler = campionatore;
    session->sampling = sampling;
    session->kv_type = ctx_params.type_k == GGML_TYPE_Q8_0 ? "q8_0" : "f16";
    // B1: gpuLayers/backend NON cambiano qui - session->model non viene
    // ricaricato, solo il contesto. Flash Attention invece si ricalcola a
    // ogni ricostruzione, come kv_type sulla riga sopra.
    session->flash_attn_effective = llama_flash_attn_type_name(ctx_params.flash_attn_type);
    // ⛔ La cache e' nuova, quindi VUOTA. Non azzerare qui vorrebbe dire che il
    // turno successivo calcola il prefisso comune su token che non esistono piu'.
    session->cached.clear();
    if (vecchioCampionatore != nullptr) common_sampler_free(vecchioCampionatore);
    if (vecchio != nullptr) llama_free(vecchio);

    // P1-1 blocco 2: session->ctx e' gia' il nuovo, qui sopra — il pool
    // nuovo si aggancia a LUI, mai al vecchio che e' appena stato liberato.
    talos_avvia_threadpool(session, nuovo, ctx_params.n_threads, ctx_params.n_threads_batch);

    llama_set_abort_callback(nuovo, talos_deve_fermarsi, session);
    g_context_rebuild_count.fetch_add(1, std::memory_order_relaxed);
    TALOS_LOGI("contesto rifatto: %u token, thread %d gen / %d prefill, cache %s (modello NON ricaricato)",
               llama_n_ctx(nuovo), ctx_params.n_threads, ctx_params.n_threads_batch,
               session->kv_type.c_str());
    return (jint) llama_n_ctx(nuovo);
}

/** Quante volte il contesto e' stato rifatto tenendo il modello in memoria. */
JNIEXPORT jint JNICALL
Java_ai_talos_TalosLlamaNative_nativeContextRebuilds(JNIEnv *, jclass) {
    return (jint) g_context_rebuild_count.load(std::memory_order_relaxed);
}

/**
 * I numeri di esecuzione del contesto aperto, chiesti a lui.
 *
 * Non si ripete cio' che era stato CHIESTO: la cache q8_0 puo' non essere stata
 * accettata, il contesto puo' essere stato ridotto. Una diagnostica che mostra
 * la richiesta invece del risultato racconta la bugia che esiste per scoprire.
 */
JNIEXPORT jlongArray JNICALL
Java_ai_talos_TalosLlamaNative_nativeRuntimeConfig(JNIEnv * env, jclass, jlong handle) {
    std::lock_guard<std::mutex> serratura(g_motore);
    talos_session * session = as_session(handle);
    if (session == nullptr || session->ctx == nullptr) return nullptr;
    jlong valori[3] = {
        (jlong) llama_n_threads(session->ctx),
        (jlong) llama_n_threads_batch(session->ctx),
        (jlong) llama_n_ubatch(session->ctx),
    };
    jlongArray fuori = env->NewLongArray(3);
    if (fuori == nullptr) return nullptr;
    env->SetLongArrayRegion(fuori, 0, 3, valori);
    return fuori;
}

/** Quante volte un modello e' stato aperto da quando il processo e' partito. */
JNIEXPORT jint JNICALL
Java_ai_talos_TalosLlamaNative_nativeOpensSinceStart(JNIEnv *, jclass) {
    return (jint) g_open_count.load(std::memory_order_relaxed);
}

/**
 * A che punto e' il caricamento, in millesimi. **`-1` = nessun caricamento in
 * corso**, e non e' lo stesso di `0`.
 *
 * ⛔ Si INTERROGA, non arriva da sola: vedi il commento su `g_carico_permille`.
 * Chi la chiama lo fa da un thread diverso da quello che carica — ed e' il
 * motivo per cui il valore e' atomico e non un `float` qualunque.
 */
JNIEXPORT jint JNICALL
Java_ai_talos_TalosLlamaNative_nativeLoadProgressPermille(JNIEnv *, jclass) {
    return (jint) g_carico_permille.load(std::memory_order_relaxed);
}

/**
 * Ferma il caricamento in corso, se ce n'e' uno.
 *
 * ⛔ Non interrompe a meta' un tensore e non lascia il modello mezzo aperto:
 * `llama_model_load_from_file` torna `nullptr` e libera tutto lui, come per un
 * errore qualunque (`src/llama.cpp:314`, «-2 on cancellation»). L'unica
 * differenza che resta e' `nativeLastOpenError`, che dice `load-cancelled`.
 *
 * ⛔ Chiamarla quando non sta caricando niente non e' un errore: il flag viene
 * azzerato all'inizio di ogni apertura, quindi non puo' avvelenare la prossima.
 */
JNIEXPORT void JNICALL
Java_ai_talos_TalosLlamaNative_nativeCancelLoad(JNIEnv *, jclass) {
    g_carico_annullato.store(true, std::memory_order_relaxed);
}

JNIEXPORT jstring JNICALL
Java_ai_talos_TalosLlamaNative_nativeKvCacheType(JNIEnv * env, jclass, jlong handle) {
    std::lock_guard<std::mutex> serratura(g_motore);
    talos_session * session = as_session(handle);
    if (session == nullptr) return nullptr;
    return env->NewStringUTF(session->kv_type.c_str());
}

/**
 * B1 — un'unica snapshot versionata, invece di un JNI method per ogni knob
 * (il piano sorgente lo chiede esplicitamente, §4.5: "creare un'unica
 * snapshot versionata, invece di aggiungere un JNI method per ogni knob").
 *
 * Ogni campo qui è ciò che il motore ha DAVVERO applicato, letto dalla
 * sessione o dal contesto vivo - mai ciò che qualcuno gli aveva chiesto.
 * `schema` esiste perché un domani un campo nuovo non deve essere confuso
 * con `false`/`0`: un lettore vecchio vede solo `schema:1` e sa di non
 * aspettarsi i campi di uno schema successivo.
 */
JNIEXPORT jstring JNICALL
Java_ai_talos_TalosLlamaNative_nativeRuntimeSnapshot(JNIEnv * env, jclass, jlong handle) {
    std::lock_guard<std::mutex> serratura(g_motore);
    talos_session * session = as_session(handle);
    if (session == nullptr || session->ctx == nullptr) return nullptr;

    nlohmann::ordered_json out;
    /*
     * ⛔ SCHEMA 3 — e il numero sale ogni volta che nascono campi nuovi, per
     * la ragione che lo schema 1 aveva già scritto: chi legge una snapshot
     * vecchia non deve poter confondere «campo assente» con «zero».
     *
     * Lo schema 2 aveva aggiunto le quattro manopole di caricamento. Il 3
     * aggiunge i due fatti che rispondono a «e allora dove sta girando
     * DAVVERO?»: `offloadDevices` (quanti acceleratori esistono in questa
     * build — zero rende la risposta certa) e `threadPoolSplit` (due insiemi
     * di thread veri, o uno solo).
     */
    out["schema"] = 3;
    out["backendDevice"] = session->backend_target_effective.empty()
        ? nullptr : nlohmann::ordered_json(session->backend_target_effective);
    out["gpuLayersEffective"] = session->gpu_layers_effective;
    out["flashAttnEffective"] = session->flash_attn_effective;
    out["kvCacheType"] = session->kv_type;
    out["contextTokens"] = (uint32_t) llama_n_ctx(session->ctx);
    out["threads"] = llama_n_threads(session->ctx);
    out["threadsBatch"] = llama_n_threads_batch(session->ctx);
    out["microBatch"] = (uint32_t) llama_n_ubatch(session->ctx);
    /*
     * Le manopole di CARICAMENTO. Stanno nella snapshot e non in un metodo
     * JNI dedicato per la stessa ragione delle altre (§4.5 del piano
     * sorgente): un varco solo, versionato.
     *
     * ⛔ `loadMode` e' la modalita' RICHIESTA al caricatore. Per ogni valore
     * esplicito e' anche quella applicata; per `auto` no, e il limite e'
     * dichiarato sul campo della sessione invece di essere nascosto qui.
     * `mmapSupported`/`mlockSupported` servono a leggerlo: un `auto` su una
     * build senza mmap non puo' che essere degenerato in `none`.
     */
    out["loadMode"] = session->load_mode_effective;
    out["weightRepack"] = session->weight_repack_effective;
    out["mmapSupported"] = session->mmap_supported;
    out["mlockSupported"] = session->mlock_supported;
    /*
     * ⛔⛔ SCELTO non è IN USO — i due fatti che permettono di distinguerli.
     *
     * `offloadDevices` è chiesto ADESSO al registro dei backend, non
     * memorizzato all'apertura: i backend sono `.so` caricati a runtime e il
     * registro è la sola fonte che sa quanti ne siano davvero entrati. Zero
     * significa che nessuna richiesta di offload può essere stata onorata in
     * questa build, e allora «gira su CPU» è un fatto, non una deduzione.
     *
     * `threadPoolSplit` è la stessa domanda posta ai thread: due insiemi
     * distinti, o uno solo condiviso. Vedi il campo nella struttura della
     * sessione per il perché non coincide con «i due numeri erano diversi».
     */
    out["offloadDevices"] = talos_conta_dispositivi_offload();
    out["threadPoolSplit"] = session->thread_pool_split;
    return env->NewStringUTF(out.dump().c_str());
}

/**
 * Un metadato del modello APERTO come testo, con l'API pubblica di llama.cpp
 * (`llama_model_meta_val_str`, `include/llama.h:627`). Vuoto = «non dichiarato».
 */
static std::string talos_meta_testo(const llama_model * model, const char * chiave) {
    char valore[256] = {0};
    const int32_t n = llama_model_meta_val_str(model, chiave, valore, sizeof(valore));
    return n > 0 ? std::string(valore) : std::string();
}

/** Un metadato intero del modello APERTO; 0 = «non dichiarato» o non leggibile come intero positivo. */
static int64_t talos_meta_intero(const llama_model * model, const std::string & chiave) {
    char valore[64] = {0};
    if (llama_model_meta_val_str(model, chiave.c_str(), valore, sizeof(valore)) <= 0) return 0;
    char * fine = nullptr;
    const long long letto = std::strtoll(valore, &fine, 10);
    return (fine != valore && letto > 0) ? (int64_t) letto : 0;
}

/**
 * La FORMA del modello che è in memoria, dichiarata da lui stesso.
 *
 * ## Perché esiste
 *
 * Il tetto di contesto della chat era `8192`, scritto a mano, uguale per ogni
 * modello e ogni telefono. Su un tablet da 12 GB con un 3B quantizzato rifiutava
 * conversazioni che il dispositivo reggeva comodamente; su un telefono da 4 GB
 * con un 7B avrebbe promesso più di quanto potesse mantenere. Un numero solo non
 * può essere giusto per entrambi, perché non è una politica: è un *fatto*, e i
 * fatti si leggono.
 *
 * `fit.ts` sa già calcolare quel tetto — RAM disponibile, soglia di sfratto di
 * Android, margine, peso dei pesi, byte di cache KV per token — e gli mancava
 * solo la forma del modello. Sul catalogo del Hub la ricava da una lettura
 * parziale del GGUF via HTTP; per un modello *installato* quella strada non
 * c'è, perché il file è di gigabyte e il ponte dei file di Capacitor legge solo
 * tutto-o-niente.
 *
 * Ma qui la lettura è già stata fatta: `llama_model_load_from_file` ha
 * attraversato l'intestazione per costruire il modello. Chiedere a lui costa
 * cinque accessi a campi già in memoria, e soprattutto risponde con ciò che il
 * motore *userà davvero*, non con ciò che un secondo lettore avrebbe dedotto.
 *
 * ## ⛔⛔ `layers` sono gli strati CHE HANNO LA KV, non tutti gli strati
 *
 * Su un transformer sono la stessa cosa e questa distinzione non si vede. Su un
 * IBRIDO no: `LFM2.5-2.6B` ha **30** blocchi, e solo quelli con
 * `head_count_kv > 0` allocano una cache — gli altri sono convoluzioni
 * ricorrenti con uno stato piccolo e **costante nel contesto**. Riportare 30 qui
 * moltiplicherebbe per cinque il costo per token e taglierebbe il contesto
 * offerto; riportare `llama_model_n_head_kv()` — che risponde per lo **strato
 * 0**, ricorrente ⇒ **0** — faceva scartare tutta la forma a valle, e con lei il
 * prefisso congelato: **31 s** al primo token invece di **3,1**, misurati sul
 * Pad il 2026-09-10.
 *
 * ⇒ Gli unici tre lettori di `layers` in tutta l'app lo usano ESCLUSIVAMENTE
 * dentro `layers × kvHeads × headDim × 2 × byteElemento`
 * (`lib/models/fit.ts:166` e `:170`, `lib/models/engineDiagnostics.ts:130`):
 * il numero che serve li' e' quello degli strati con cache, e nessun lettore
 * chiede «quanto e' profondo il modello». Il conteggio lo fa
 * `talos_geometria_kv_di()`, che legge l'array per-strato dal GGUF — un fatto
 * chiesto al file, mai una tabella per architettura.
 *
 * ⛔ Un modello INTERAMENTE ricorrente (Mamba, RWKV) conta zero strati con KV, e
 * la forma resta scartata come oggi. È voluto: li' l'aritmetica «byte per
 * token» non descrive la memoria, e farla tornare zero renderebbe il tetto del
 * contesto **infinito**. «Non lo so» e' l'unica risposta prudente.
 *
 * ## L'ordine, e perché long
 *
 * `[layers, kvHeads, headDim, trainedContext, weightBytes]`. Long per tutti
 * perché l'ultimo è un conteggio di byte che supera i due miliardi appena il
 * modello passa i 2 GB — un `int` lo farebbe diventare negativo proprio sui
 * modelli grandi, cioè quelli in cui il tetto conta di più.
 *
 * `weightBytes` è `llama_model_size`, i byte dei tensori residenti: più esatto
 * della sottrazione «file meno intestazione» che fa il lettore GGUF, e giusto
 * anche per un modello diviso in più file.
 *
 * ⛔⛔ `headDim` è `<architettura>.attention.key_length` DICHIARATO dal file, letto
 * dal modello aperto con l'API pubblica (`llama_model_meta_val_str`), come fa il
 * lettore GGUF della pianificazione; `n_embd / n_head` è solo il ripiego per i
 * file che non lo dichiarano. Prima era sempre `n_embd / n_head`, con un
 * commento che lo diceva «dalla parte prudente»: misurato sul Pad il 02/10/2026
 * era il contrario. Spark-X2.5-4B dichiara 256 e la divisione dà 160; la RAM
 * libera col contesto aperto a 2048 e a 8192 dà ~147.100 byte a token =
 * 2 × 36 × 4 × 256 × 2. Con 160 la cache era sotto-stimata del 37,5% e il tetto
 * saliva oltre il vero (REG-COMP-12, `formaDelModelloAperto.test.ts`). Un
 * `n_head` non valido resta «non lo so» (zero), mai una divisione per zero.
 *
 * Restituisce `nullptr` quando non c'è nessun modello aperto: «non lo so», che
 * non è «zero» e non deve mai diventarlo.
 */
JNIEXPORT jlongArray JNICALL
Java_ai_talos_TalosLlamaNative_nativeModelShape(JNIEnv * env, jclass, jlong handle) {
    std::lock_guard<std::mutex> serratura(g_motore);
    talos_session * session = as_session(handle);
    if (session == nullptr || session->model == nullptr) return nullptr;

    const llama_model * model = session->model;
    const std::string architettura = talos_meta_testo(model, "general.architecture");
    jlong headDim = architettura.empty()
        ? 0
        : (jlong) talos_meta_intero(model, architettura + ".attention.key_length");
    if (headDim <= 0) {
        const int32_t embedding = llama_model_n_embd(model);
        const int32_t heads     = llama_model_n_head(model);
        // Non un caso da aggiustare con un valore di comodo: senza teste la
        // divisione non ha senso, e uno zero qui diventerebbe una divisione per
        // zero a valle. Passa come zero e chi legge lo riconosce come «non
        // misurabile».
        headDim = heads > 0 ? (jlong) (embedding / heads) : 0;
    }

    // Misurata all'apertura leggendo l'array per-strato del GGUF; zero vuol
    // dire «non misurata», e solo allora si ripiega sull'API pubblica — che su
    // un transformer da' la stessa risposta e su un ibrido darebbe quella dello
    // strato 0.
    const jlong strati = session->kv_layers > 0
        ? (jlong) session->kv_layers
        : (jlong) llama_model_n_layer(model);
    const jlong testeKv = session->kv_heads > 0
        ? (jlong) session->kv_heads
        : (jlong) llama_model_n_head_kv(model);

    const jlong values[5] = {
        strati,
        testeKv,
        headDim,
        (jlong) llama_model_n_ctx_train(model),
        (jlong) llama_model_size(model),
    };

    jlongArray result = env->NewLongArray(5);
    if (result == nullptr) return nullptr;
    env->SetLongArrayRegion(result, 0, 5, values);
    return result;
}

/**
 * Conta il prompt con lo stesso tokenizer e gli stessi flag della generazione.
 * Il chiamante può così scegliere il contesto prima del decode senza stimare
 * token da byte o caratteri, che cambia risposta proprio tra famiglie diverse.
 */
JNIEXPORT jint JNICALL
Java_ai_talos_TalosLlamaNative_nativePromptTokens(JNIEnv * env, jclass, jlong handle,
                                                  jstring promptText) {
    std::lock_guard<std::mutex> serratura(g_motore);
    talos_session * session = as_session(handle);
    if (session == nullptr || promptText == nullptr) return 0;
    const std::string prompt = jstring_to_utf8(env, promptText);
    const int wanted = -llama_tokenize(session->vocab, prompt.c_str(), (int32_t) prompt.size(),
                                       nullptr, 0, true, true);
    return wanted > 0 ? (jint) wanted : 0;
}

/**
 * ⛔⛔⛔ SOLO RICERCA — P2-1 blocco B (CR-11). Raggiungibile SOLO se
 * `session->speculator` esiste, cioè SOLO dopo una chiamata esplicita a
 * `nativeConstructSpeculatorForResearch` — mai da `nativeOpen`, il percorso
 * di produzione (vedi `talos_speculator.hpp`, blocco A). Zero effetto su
 * ogni sessione che non l'abbia richiesto esplicitamente.
 *
 * Segue `examples/speculative-simple/speculative-simple.cpp` upstream riga
 * per riga per la SEQUENZA delle chiamate (begin/draft/decode/process/
 * sample_and_accept_n/accept) — CR-11 vieta di reinventare la semantica di
 * accettazione, e questa non lo fa. Confermato via ricerca web che questa è
 * la sequenza riconosciuta anche fuori da questa sessione (draft → batch
 * [id_last, bozza...] → decode → sample_and_accept_n → seq_rm di ciò che
 * non è stato accettato) — nessuna sorpresa, nessun passo mancante.
 *
 * ⛔ Tre semplificazioni DICHIARATE rispetto all'esempio intero, non
 * sviste:
 * 1. **Ramo SEMPLICE di rimozione sequenza, mai i checkpoint**
 *    (`common_prompt_checkpoint`, `use_ckpt_tgt`/`use_ckpt_dft`
 *    dell'esempio). Confermato sufficiente dal diagnostico P2-1: i tre
 *    modelli spediti tornano tutti `"part"` per `common_context_can_seq_rm`,
 *    mai `"full"` — la macchina a checkpoint esiste nell'esempio solo per
 *    chi ha `"full"`, non è il nostro caso, verificato prima di scrivere
 *    questa funzione, non presunto.
 * 2. **Il primo token generato resta il percorso ESISTENTE**: campionato
 *    subito dopo il prefill (il chiamante lo fa PRIMA di entrare qui),
 *    zero decode aggiuntivo — esattamente come il ramo non speculativo.
 *    Solo dal secondo token in poi il ciclo diventa bozza/verifica. Evita
 *    di riscrivere il prefill (già provato, già misurato) e i due percorsi
 *    restano identici sul primo token: `tempo_primo_token` non cambia
 *    significato.
 * 3. **Lo speculatore non viene innescato dal prompt**
 *    (`common_speculative_process` sul prefill, come fa l'esempio su
 *    `batch_prompt`): ngram-mod è self-speculativo e si scalda da solo sui
 *    token GENERATI nello stesso giro. Le prime bozze di un turno saranno
 *    vuote — non un guasto: `draft.empty()` è il ramo iniziale ORDINARIO
 *    anche nell'esempio upstream, non un caso d'eccezione. Innescare anche
 *    dal prompt resta un miglioramento possibile, non fatto qui.
 *
 * ⛔ Stop: il controllo di cancellazione resta UNA VOLTA per ciclo
 * bozza/verifica, non per token — un ciclo produce al più `n_draft_max + 1`
 * token fra un controllo e l'altro, non uno solo come nel ramo ordinario.
 * Dichiarato nel piano sorgente stesso ("la speculazione allunga il lavoro
 * fra due controlli di cancellazione — Stop va rimisurato"): la misura
 * reale resta da fare sul device, non assunta qui.
 */
static void talos_genera_speculativo(talos_session * session, int limit, bool stopAtEndOfGeneration,
                                     llama_token id_last, int & produced, std::string & answer,
                                     long long & tempo_primo_token,
                                     const std::chrono::steady_clock::time_point & avvio) {
    common_speculative * spec = session->speculator->handle();
    const llama_seq_id   seq_id = 0;
    llama_memory_t        memoria = llama_get_memory(session->ctx);
    const int             budget  = (int) llama_n_ctx(session->ctx);

    /*
     * ⛔⛔⛔ RISCRITTA sul device dopo DUE giri falliti, non a tavolino.
     *
     * Giro 1: `id_last` arrivava già decodificato dal bootstrap (il ramo
     * ordinario lo scrive nella KV PRIMA di passare qui) — ridecodificarlo
     * "una casella dopo" apriva un buco mai scritto: `Paris` giusto, poi
     * divergenza netta, zero errori in log (corruzione silenziosa).
     * Giro 2: corretta la posizione a "una casella prima", ma `id_last` era
     * ANCORA già nella KV da quella stessa posizione — `llama_decode` ha
     * rifiutato il batch (`ret=-1`, "failed to initialize batch"): scrivere
     * due volte alla STESSA posizione non è tollerato, non solo sprecato.
     *
     * ⇒ La causa vera in entrambi i casi era la stessa: il chiamante
     * (`nativeGenerate`) decodificava SEMPRE il primo token generato prima
     * di offrire il ramo speculativo. Questa funzione ora si aspetta
     * `id_last` MAI ancora decodificato — il chiamante campiona e basta,
     * la decodifica (insieme alla bozza, nello stesso batch) è compito
     * esclusivo di qui, esattamente come fa l'esempio upstream (il loro
     * `id_last` non è MAI decodificato fuori dal ciclo speculativo).
     */
    int n_past = (int) session->cached.size();

    common_speculative_begin(spec, seq_id, session->cached);

    // b11312 (01/10/2026): `common_batch_clear/add` e `llama_batch` per la
    // speculativa sono stati tolti a monte; `common_speculative_process` vuole
    // un `common_batch`. Stessa forma di `examples/speculative-simple` di b11312
    // (righe 152, 222-236): `common_batch` + `llama_process(…DECODE…)`.
    common_batch    batch_tgt(session->ctx);
    llama_tokens    draft;
    char            piece[256];
    bool            fine = false;

    while (!fine && produced < limit) {
        if (session->cancelled.load(std::memory_order_relaxed)) break;

        int n_draft_max = budget - n_past - 2;
        n_draft_max = std::min(n_draft_max, limit - produced - 1);
        n_draft_max = std::max(n_draft_max, 0);

        common_speculative_get_draft_params(spec, seq_id) = {
            /* .drafting = */ true,
            /* .n_max    = */ n_draft_max,
            /* .pos0     = */ n_past,
            /* .id_last  = */ id_last,
            /* .prompt   = */ &session->cached,
            /* .result   = */ &draft,
        };
        common_speculative_draft(spec);

        // `id_last` alla SUA posizione vera (`n_past`, mai scritta prima
        // d'ora), poi la bozza subito dopo — la stessa forma dell'esempio
        // upstream, senza il loro trucco del post-incremento su `n_past`:
        // qui resta esplicito, `n_past` non cambia finché non lo dice la
        // riga dedicata più sotto.
        batch_tgt.clear();
        batch_tgt.add(id_last, n_past, seq_id, true);
        for (size_t i = 0; i < draft.size(); ++i) {
            batch_tgt.add(draft[i], n_past + 1 + (int) i, seq_id, true);
        }

        if (llama_process(session->ctx, LLAMA_PROCESS_TYPE_DECODE, batch_tgt.get()) != 0) {
            // Stessa cura del ramo ordinario: la KV va riportata su ciò che
            // `cached` dice, mai lasciata a metà di un batch mai confermato.
            if (!llama_memory_seq_rm(memoria, seq_id, (llama_pos) session->cached.size(), -1)) {
                llama_memory_clear(memoria, true);
                session->cached.clear();
            }
            TALOS_LOGE("decode speculativo fallito dopo %d token", produced);
            break;
        }

        if (!common_speculative_process(spec, batch_tgt)) {
            TALOS_LOGE("common_speculative_process fallito, fine speculazione");
            break;
        }

        // ⛔ sample_and_accept_n GIÀ chiama common_sampler_accept() per ogni
        // token che restituisce (verificato leggendo `sampling.cpp` prima di
        // scrivere questa riga, non presunto) — chiamarlo di nuovo qui
        // sarebbe un doppio accept sullo stesso token: le penalità di
        // ripetizione lo conterebbero due volte per uno. Torna SEMPRE almeno
        // un token: quello che il campionatore vero avrebbe prodotto
        // comunque, bozza accettata o no.
        // GRAM-01: stessa grammatica, stessa eccezione possibile (solo ricerca: qui si chiude la speculazione).
        std::vector<llama_token> ids;
        try {
            ids = common_sampler_sample_and_accept_n(session->sampler, session->ctx, draft);
        } catch (const std::exception & grammatica) {
            TALOS_LOGE("speculazione fermata dalla grammatica: %s", grammatica.what());
            break;
        }
        common_speculative_accept(spec, seq_id, (uint16_t) (ids.size() - 1));

        /*
         * ⭐ Perché "spingi il VECCHIO id_last, poi assegna il nuovo" — non
         * "spingi ids[i]" direttamente. Ogni `ids[i]` tranne l'ultimo È
         * davvero confermato alla sua posizione dal decode qui sopra (ha
         * combaciato con la bozza). L'ULTIMO `ids[]`, invece, non lo è mai:
         * o è la correzione di un disaccordo (la sua posizione nella KV
         * contiene ancora il token di bozza SBAGLIATO), o è la previsione
         * dopo l'ultima bozza accettata (la sua posizione non è mai stata
         * scritta). In entrambi i casi resta "in sospeso" come nuovo
         * `id_last`, decodificato per davvero al PROSSIMO giro — mai
         * spinto in `cached` finché non lo è.
         */
        for (size_t i = 0; i < ids.size() && produced < limit; ++i) {
            session->cached.push_back(id_last);
            id_last = ids[i];
            if (stopAtEndOfGeneration && llama_vocab_is_eog(session->vocab, id_last)) { fine = true; break; }

            const int written = llama_token_to_piece(session->vocab, id_last, piece, sizeof(piece), 0, true);
            if (written < 0) { TALOS_LOGE("token speculativo non convertibile in testo"); fine = true; break; }
            answer.append(piece, (size_t) written);
            {
                std::lock_guard<std::mutex> guard(session->text_lock);
                session->text.append(piece, (size_t) written);
            }
            produced += 1;
            session->produced.store(produced, std::memory_order_relaxed);
        }
        n_past += (int) ids.size();
        draft.clear();

        // Tutto ciò che il decode ha scritto OLTRE l'ultimo confermato
        // descrive bozza RIFIUTATA (o non ancora richiesta) — va tolto, o
        // il giro dopo la troverebbe ancora lì.
        if (!llama_memory_seq_rm(memoria, seq_id, (llama_pos) n_past, -1)) {
            llama_memory_clear(memoria, true);
            session->cached.clear();
            fine = true;
        }
    }

    // `id_last` finale È nella KV per davvero (decodificato in un batch di
    // un giro qualunque sopra) ma mai spinto in `cached`: il prossimo turno
    // lo aspetta lì, o il prefisso comune lo perderebbe.
    session->cached.push_back(id_last);

    if (tempo_primo_token < 0) tempo_primo_token = talos_da(avvio);
}

/**
 * Genera, e restituisce il testo prodotto. `null` significa fallimento e non
 * "niente da dire": il chiamante deve poterli distinguere, perché uno è un
 * backend rotto e l'altro è un modello silenzioso.
 */
JNIEXPORT jstring JNICALL
Java_ai_talos_TalosLlamaNative_nativeGenerate(JNIEnv * env, jclass, jlong handle,
                                              jstring promptText, jint maxTokens,
                                              jboolean stopAtEndOfGeneration,
                                              jboolean reusePrefix) {
    std::lock_guard<std::mutex> serratura(g_motore);
    talos_session * session = as_session(handle);
    if (session == nullptr) return nullptr;

    const auto        avvio  = std::chrono::steady_clock::now();
    const std::string prompt = jstring_to_utf8(env, promptText);

    session->produced.store(0, std::memory_order_relaxed);
    session->cancelled.store(false, std::memory_order_relaxed);
    // Azzerato con gli altri: una corsa non eredita il guasto di quella prima.
    session->abortita_dal_motore.store(false, std::memory_order_relaxed);
    {
        // Azzerato QUI e non a fine generazione: chi guarda deve vedere la
        // risposta nuova crescere da zero, non la coda di quella prima.
        std::lock_guard<std::mutex> guard(session->text_lock);
        session->text.clear();
        session->text_drained = 0;
    }
    /*
     * ⛔⛔⛔ LA SPIA DEL TAGLIO RIFIUTATO SI SPEGNE QUI, a ogni giro.
     *
     * `session->tempi` NON viene azzerato all'ingresso, di proposito: finché
     * questa generazione non pubblica i suoi tempi, chi interroga vede ancora
     * quelli del giro PRECEDENTE, che è meglio di un blocco vuoto. Ma per una
     * SPIA quella regola si rovescia: un rifiuto avvenuto ieri resterebbe acceso
     * per sempre, e una spia che non si spegne più non dice niente —
     * esattamente come una che non si accende mai.
     *
     * ⛔ Ed è il motivo per cui l'undicesimo valore delle due pubblicazioni più
     * sotto NON può essere `session->tempi.taglio_rifiutato` riletto: rileggerlo
     * sembrerebbe «conservare» e invece renderebbe la spia appiccicosa.
     */
    {
        std::lock_guard<std::mutex> guard(session->tempi_lock);
        session->tempi.taglio_rifiutato = false;
    }
    /**
     * ⭐ LE DUE MODALITÀ, dichiarate invece che sottintese.
     *
     * Questa funzione serve due padroni con esigenze opposte, e per mesi ne ha
     * servito uno solo. **Il banco di prova** deve partire da zero: due giri
     * con stati diversi non sono confrontabili, e una misura non confrontabile
     * non è una misura. **La chat** deve fare l'esatto contrario: il prompt del
     * turno nuovo comincia con tutto il turno vecchio, e ricalcolarlo significa
     * far aspettare una persona per un lavoro già fatto.
     *
     * Vinceva il banco di prova, perché il motore è nato per misurare. Da qui
     * in poi la modalità si dichiara: `reusePrefix` è la chat, il suo contrario
     * è la misura. Un `if` che si vede, e non due comportamenti che dipendono
     * da chi ha chiamato.
     */
    if (!reusePrefix) {
        llama_memory_clear(llama_get_memory(session->ctx), true);
        session->cached.clear();
    }

    const int wanted = -llama_tokenize(session->vocab, prompt.c_str(), (int32_t) prompt.size(),
                                       nullptr, 0, true, true);
    if (wanted <= 0) {
        TALOS_LOGE("prompt non tokenizzabile");
        return nullptr;
    }

    std::vector<llama_token> tokens((size_t) wanted);
    if (llama_tokenize(session->vocab, prompt.c_str(), (int32_t) prompt.size(),
                       tokens.data(), (int32_t) tokens.size(), true, true) < 0) {
        TALOS_LOGE("tokenizzazione fallita");
        return nullptr;
    }
    const long long tempo_tokenizzazione = talos_da(avvio);

    const int budget = (int) llama_n_ctx(session->ctx);
    if (wanted >= budget) {
        /**
         * SI LANCIA, non si restituisce niente.
         *
         * Prima questo ramo tornava `nullptr`, che sopra diventa una stringa
         * vuota — indistinguibile da «il modello non ha avuto niente da dire».
         * Misurato il 2026-08-04: la sintesi di una ricerca con autore locale
         * falliva con `TALOS_RESEARCH_NO_CLAIMS`, e per sapere che il vero
         * motivo era «11009 token in un contesto da 4096» e' servito leggere il
         * logcat nativo. Un limite superato e' un fatto che il chiamante puo'
         * spiegare all'utente; il silenzio non lo e'.
         */
        TALOS_LOGE("prompt di %d token oltre il contesto di %d", wanted, budget);
        char messaggio[160];
        snprintf(messaggio, sizeof(messaggio),
                 "TALOS_LOCAL_PROMPT_TOO_LONG: %d token, il contesto ne regge %d",
                 wanted, budget);
        jclass eccezione = env->FindClass("java/lang/IllegalStateException");
        if (eccezione != nullptr) env->ThrowNew(eccezione, messaggio);
        return nullptr;
    }
    const int limit = maxTokens > 0 ? maxTokens : 64;

    /**
     * IL PROMPT ENTRA A PEZZI. Questa è la riga che valeva l'applicazione.
     *
     * `n_ctx` e `n_batch` sono due tetti diversi e il codice ne controllava uno
     * solo. Il contesto qui è 4096, la batch 512: un prompt di 1200 token sta
     * comodamente nel contesto, e passarlo a `llama_decode` in un colpo solo
     * viola la batch. llama.cpp in quel caso non restituisce un errore —
     * chiama `abort()`, e con lui se ne va il processo dell'applicazione.
     *
     * Il prompt di sistema di TALOS supera i 512 token da solo, quindi non era
     * un caso limite: OGNI invio in chat uccideva l'app, in modo deterministico,
     * e il tombstone diceva `ggml_abort` dentro `llama_decode` senza dire perché
     * (il messaggio di ggml va su stderr, che su Android non esiste).
     *
     * A pezzi invece che rifiutando: un prompt che sta nel contesto DEVE poter
     * essere elaborato, e spezzarlo è esattamente ciò che fa llama.cpp a monte.
     * I logit servono solo dopo l'ultimo pezzo, ed è ciò che `llama_batch_get_one`
     * già fa da sé quando non gli si chiede altro.
     */
    const int slice = (int) llama_n_batch(session->ctx);
    if (slice <= 0) {
        TALOS_LOGE("batch di dimensione non valida");
        return nullptr;
    }
    /**
     * ⭐ QUANTO DI QUESTO PROMPT IL CONTESTO HA GIÀ VISTO.
     *
     * In una chat il prompt del turno nuovo è il turno vecchio più due
     * messaggi. Il prefisso comune copre quasi tutto, e ciò che resta da
     * decodificare sono le poche decine di token aggiunti.
     *
     * `llama_memory_seq_rm` dal punto di divergenza in avanti: la KV oltre quel
     * punto descrive una conversazione che non è più quella. Se la rimozione
     * parziale fallisce — l'API dice che per alcuni tipi di memoria può — si
     * butta tutto e si ricomincia, che è lento ma sempre corretto. Il contrario
     * (tenere una KV di cui non ci si fida) darebbe una risposta sbagliata
     * senza dirlo a nessuno.
     */
    llama_memory_t memoria = llama_get_memory(session->ctx);
    /*
     * ⛔⛔⛔ LA VERITÀ DI QUESTO GIRO STA IN UNA LOCALE, e prima non stava da
     * nessuna parte.
     *
     * ## Il difetto che questa riga chiude — vissuto indisturbato dal giorno uno
     *
     * Le due pubblicazioni dei tempi più sotto sono INIZIALIZZAZIONI AGGREGATE
     * (`session->tempi = { ... }`) ed elencavano DIECI valori per UNDICI membri.
     * Non è un elenco «incompleto» che il compilatore completa a caso: lo
     * standard dice esattamente cosa succede al membro lasciato fuori. C++17
     * (`set(CMAKE_CXX_STANDARD 17)`, `cpp/CMakeLists.txt:14`), N4659
     * [dcl.init.aggr]/8, letto il 2026-09-10:
     *
     *     «If there are fewer initializer-clauses in the list than there are
     *      elements in a non-union aggregate, then each element not explicitly
     *      initialized is initialized as follows: If the element has a default
     *      member initializer, the element is initialized from that
     *      initializer.»
     *
     * ⇒ `taglio_rifiutato` ha `= false` come default member initializer, quindi
     * il `true` scritto qui sotto veniva **riazzerato** poche righe dopo, nella
     * STESSA chiamata. `"partialTrimRefused"` nel JSON di `nativeLastTimings`
     * non diceva «non è successo»: era `false` SEMPRE, per costruzione. Una
     * spia scritta e cancellata tre righe dopo.
     *
     * ## Perché nessuno se n'è accorto
     *
     * Perché nessuno poteva. Il compilatore tace di proposito:
     * `-Wmissing-field-initializers` NON scatta quando il membro mancante ha un
     * default member initializer — per clang non c'è niente di «missing», il
     * valore c'è (llvm/llvm-project#147582, letto il 2026-09-10) — e il nostro
     * `CMakeLists.txt` non accende comunque né `-Wall` né `-Wextra`. In build di
     * rilascio il JNI non scrive in logcat, quindi nemmeno il `TALOS_LOGI` qui
     * sotto poteva smentire il JSON. E `false` è un valore PLAUSIBILE: nessun
     * controllo si insospettisce davanti a una risposta ragionevole.
     *
     * ⛔ Questa è la forma di difetto peggiore che esista in una diagnosi: non
     * uno strumento rotto che tace, ma uno che risponde sempre la stessa cosa
     * con l'aria di aver misurato. Il 2026-09-10 stava per essere usato come
     * PROVA che la cache funzionasse, e avrebbe fatto concludere il contrario
     * del vero.
     */
    bool taglio_rifiutato = false;
    // ⛔ D-45: il divieto passa DA QUI, l'unico punto in cui il riuso nasce.
    // Metterlo nei chiamanti vorrebbe dire ricordarselo in ognuno.
    size_t riusati = (reusePrefix && !session->riuso_kv_vietato)
            ? talos_prefisso_comune(session->cached, tokens)
            : 0;
    if (reusePrefix) {
        if (riusati < session->cached.size()
            && !llama_memory_seq_rm(memoria, 0, (llama_pos) riusati, -1)) {
            TALOS_LOGI("taglio parziale rifiutato: si riparte da zero");
            taglio_rifiutato = true;
            /*
             * ⛔ SOTTO CHIAVE, e prima non lo era — era l'unica delle quattro
             * scritture di `session->tempi` a farne a meno.
             *
             * Non è simmetria per bellezza: la disciplina dei lock dichiarata
             * su `g_motore` mette `nativeLastTimings` fra le VEDETTE, cioè fra
             * chi NON prende la serratura del motore proprio per poter
             * rispondere MENTRE la generazione va avanti. ⇒ Un altro thread
             * legge `session->tempi` esattamente mentre questa riga lo scrive.
             * Due accessi non sincronizzati allo stesso oggetto, uno in
             * scrittura: è una data race, e in C++ una data race è
             * comportamento indefinito anche su un `bool` — non «un valore
             * vecchio», proprio indefinito.
             *
             * ⭐ E la si scrive QUI, non solo alla fine, perché è adesso che
             * serve: dopo un rifiuto il prefill ricalcola l'intero prompt da
             * zero — su LFM2.5 sono 2.934 token — ed è durante quell'attesa che
             * qualcuno chiede «perché ci mette tanto?». Una spia che si accende
             * solo a cose finite arriva dopo la domanda.
             */
            {
                std::lock_guard<std::mutex> guard(session->tempi_lock);
                session->tempi.taglio_rifiutato = true;
            }
            llama_memory_clear(memoria, true);
            riusati = 0;
        }
        session->cached.resize(riusati);
    }
    const long long tempo_prefisso = talos_da(avvio);

    for (size_t fed = riusati; fed < (size_t) wanted; ) {
        const int chunk = std::min((size_t) slice, (size_t) wanted - fed);
        llama_batch head = llama_batch_get_one(tokens.data() + fed, (int32_t) chunk);
        const int32_t esito = llama_decode(session->ctx, head);
        if (esito == 0) {
            fed += chunk;
            session->cached.insert(session->cached.end(),
                                   tokens.begin() + (long) (fed - chunk),
                                   tokens.begin() + (long) fed);
            continue;
        }
        /**
         * ⛔ 2 = interrotta. E qui sta la parte che è facile sbagliare: gli
         * `ubatch` già elaborati **restano nella KV**. Andarsene senza pulire
         * lascerebbe il contesto convinto di aver letto mezza domanda, e il
         * turno successivo risponderebbe a una frase troncata.
         *
         * `session->cached` è la nostra verità su cosa c'è dentro; la KV va
         * riportata esattamente lì. Se il taglio non riesce, si azzera: perdere
         * il prefisso costa secondi, tenerne uno falso costa la risposta.
         */
        if (esito == 2) {
            if (!llama_memory_seq_rm(memoria, 0, (llama_pos) session->cached.size(), -1)) {
                llama_memory_clear(memoria, true);
                session->cached.clear();
            }
            if (!session->cancelled.load(std::memory_order_relaxed)) {
                session->abortita_dal_motore.store(true, std::memory_order_relaxed);
            }
            TALOS_LOGI("prefill interrotto a %zu/%d token (chiesto da noi: %s)",
                       fed, wanted,
                       session->cancelled.load(std::memory_order_relaxed) ? "si" : "NO");
            // Anche un lavoro interrotto lascia la sua traccia: «quanto ci ha
            // messo a fermarsi» è una domanda legittima, e un blocco di tempi
            // vuoto la renderebbe senza risposta.
            {
                std::lock_guard<std::mutex> guard(session->tempi_lock);
                session->tempi = {
                    tempo_tokenizzazione, tempo_prefisso, talos_da(avvio), -1,
                    talos_da(avvio), wanted, (int) riusati, (int) (fed - riusati), 0,
                    reusePrefix == JNI_TRUE,
                    // ⛔ UNDICESIMO. `talos_cronometro` ha UNDICI membri: se
                    // questa lista ne elenca dieci, [dcl.init.aggr]/8 rimette
                    // l'ultimo al suo `= false` e la spia si spegne in silenzio
                    // — nessun avviso del compilatore, nessun errore, un valore
                    // plausibile. Chi aggiunge un membro allunga ENTRAMBE le
                    // pubblicazioni, o ne perde uno allo stesso modo.
                    taglio_rifiutato,
                };
            }
            return env->NewStringUTF("");
        }
        TALOS_LOGE("decode del prompt fallito a %zu/%d token (esito %d)", fed, wanted, esito);
        llama_memory_clear(memoria, true);
        session->cached.clear();
        return nullptr;
    }
    const long long tempo_prefill = talos_da(avvio);
    /*
     * ⭐⭐⭐ DUE numeri, e prima ne diceva UNO SOLO - quello sbagliato.
     *
     * ⛔⛔ Questa riga stampava `slice`, cioe `llama_n_batch`, chiamandolo
     * "pezzi". Ma `n_batch` e il batch LOGICO ed e fisso a 512: la cosa che
     * governa l'attesa dello Stop e `n_ubatch`, il microbatch FISICO.
     *
     * ⇒ Il 2026-08-21 ho portato il microbatch a 192 e ho letto questo log
     * per verificarlo: diceva "pezzi da 512", e ho concluso che la modifica
     * non fosse arrivata. Era arrivata; era il log a guardare altrove.
     *
     * ⛔ Un numero mostrato al posto di un altro non e un dettaglio di
     * formattazione: e una misura che manda a cercare un difetto che non c'e.
     */
    TALOS_LOGI("prompt: %d token, %zu riusati, %zu nuovi (batch %d, microbatch %d, contesto %d)",
               wanted, riusati, (size_t) wanted - riusati,
               slice, (int) llama_n_ubatch(session->ctx), budget);

    std::string answer;
    char piece[256];
    // La batch successiva punta a QUESTA variabile, non a una locale del giro:
    // llama_batch_get_one conserva il puntatore e lo legge alla decodifica
    // seguente, quindi ciò che punta deve sopravvivere all'iterazione.
    llama_token sampled = 0;
    long long   tempo_primo_token = -1;

    for (int produced = 0; produced < limit; ) {
        if (session->cancelled.load(std::memory_order_relaxed)) break;

        /*
         * ⛔ GRAM-01 (Pad, 02/10/2026, Spark-X2.5-4B): la grammatica delle chiamate agli attrezzi può lanciare
         * `std::runtime_error("Unexpected empty grammar stack after accepting piece: …")` da
         * `llama_grammar_accept_token`. Non catturata, attraversa tutto e l'app muore (SIGABRT). A monte non si
         * corregge (ggml-org/llama.cpp#29715, «not planned»; gemelle #27619, #26737, #13690). Qui diventa
         * un'eccezione Java: il plugin la porta a TALOS_LLAMA_GENERATION_FAILED, cioè un errore con «Riprendi».
         */
        try {
            sampled = common_sampler_sample(session->sampler, session->ctx, -1);
            if (tempo_primo_token < 0) tempo_primo_token = talos_da(avvio);
            // Il token va DICHIARATO al campionatore, non solo campionato: le
            // penalità di ripetizione e la grammatica tengono uno stato, e senza
            // questa riga non vedono mai ciò che è stato prodotto — cioè sono
            // presenti nella catena e inerti.
            common_sampler_accept(session->sampler, sampled, true);
        } catch (const std::exception & grammatica) {
            TALOS_LOGE("campionatore fermato dalla grammatica dopo %d token: %s", produced, grammatica.what());
            jclass errore = env->FindClass("java/lang/IllegalStateException");
            if (errore != nullptr) env->ThrowNew(errore, "TALOS_LLAMA_GRAMMAR_FAILED");
            return nullptr;
        }
        // Durante una MISURA la fine-generazione non ferma niente, e non è una
        // scorciatoia: un modello piccolo decide di tacere dopo un secondo, e un
        // benchmark che finisce quando il modello ha finito misura la sua
        // loquacità invece della velocità del telefono. È quello che fa
        // llama-bench a monte. In chat, invece, EOG è sacro.
        if (stopAtEndOfGeneration && llama_vocab_is_eog(session->vocab, sampled)) break;

        const int written = llama_token_to_piece(session->vocab, sampled, piece, sizeof(piece), 0, true);
        if (written < 0) {
            TALOS_LOGE("token non convertibile in testo");
            return nullptr;
        }
        answer.append(piece, (size_t) written);
        {
            std::lock_guard<std::mutex> guard(session->text_lock);
            session->text.append(piece, (size_t) written);
        }

        produced += 1;
        // Pubblicato DOPO che il testo è nell'accumulatore: chi interroga il
        // contatore non deve mai vedere un token che non esiste ancora.
        session->produced.store(produced, std::memory_order_relaxed);

        /*
         * ⛔⛔⛔ SOLO RICERCA — P2-1 blocco B. Il primo token resta il
         * percorso ordinario: campionato e cronometrato come sempre, ma
         * QUI — PRIMA di essere decodificato — se `session->speculator`
         * esiste (SOLO dopo una chiamata esplicita a
         * `nativeConstructSpeculatorForResearch`, mai in produzione) il
         * resto della generazione passa a `talos_genera_speculativo`, che
         * possiede la SUA decodifica per intero (mai duplicata qui — un
         * secondo `llama_decode` sullo stesso token, alla stessa posizione,
         * è quello che ha rifiutato il batch la prima volta che ci ho
         * provato: `ret=-1`, "failed to initialize batch").
         */
        if (session->speculator && session->speculator->pronto()) {
            talos_genera_speculativo(session, limit, stopAtEndOfGeneration, sampled,
                                     produced, answer, tempo_primo_token, avvio);
            break;
        }

        // Il contesto è un tetto duro: superarlo non è un degrado, è un errore.
        // Controllato PRIMA di dare in pasto il token appena campionato, perché
        // è quella decodifica a occupare la casella successiva.
        if (wanted + produced + 1 > budget) break;

        llama_batch next = llama_batch_get_one(&sampled, 1);
        const int32_t esito = llama_decode(session->ctx, next);
        if (esito != 0) {
            // Interrotta o guasta, la KV va riportata su ciò che `cached` dice.
            if (!llama_memory_seq_rm(memoria, 0, (llama_pos) session->cached.size(), -1)) {
                llama_memory_clear(memoria, true);
                session->cached.clear();
            }
            if (esito == 2) {
                if (!session->cancelled.load(std::memory_order_relaxed)) {
                    session->abortita_dal_motore.store(true, std::memory_order_relaxed);
                    TALOS_LOGE("generazione ABORTITA DAL MOTORE dopo %d token, "
                               "nessuno aveva chiesto lo stop", produced);
                }
                break;
            }
            TALOS_LOGE("decode fallito dopo %d token", produced);
            return nullptr;
        }
        // Anche il token appena generato ORA sta nella KV: se non lo si
        // registra, il turno dopo calcolerebbe il prefisso comune su una
        // fotografia più corta della realtà e taglierebbe nel posto sbagliato.
        session->cached.push_back(sampled);
    }

    {
        std::lock_guard<std::mutex> guard(session->tempi_lock);
        session->tempi = {
            tempo_tokenizzazione,
            tempo_prefisso,
            tempo_prefill,
            tempo_primo_token,
            talos_da(avvio),
            wanted,
            (int) riusati,
            wanted - (int) riusati,
            session->produced.load(std::memory_order_relaxed),
            reusePrefix == JNI_TRUE,
            // ⛔ UNDICESIMO — stessa ragione dell'altra pubblicazione: senza,
            // [dcl.init.aggr]/8 lo riporta al suo `= false` e la diagnosi che
            // esce da `nativeLastTimings` mente sempre nello stesso verso.
            taglio_rifiutato,
        };
    }

    /*
     * ⛔ D-45 — la riga che dice COSA E' USCITO, e perche' e' spenta di serie.
     *
     * Il 10/09 `gemma-4-E2B-it-Q4_0` ha risposto **vuoto** dal secondo turno in
     * poi, quattro volte di fila, con numeri ottimi (490 ms al primo token,
     * 2.802 token riusati). Il prefisso congelato e' scagionato — succede anche
     * con la cache viva — e su `LFM2.5-2.6B` non succede. Per sapere se il
     * modello non genera niente o se qualcuno scarta cio' che genera serve il
     * testo grezzo, e oggi **nessun log lo stampa**: il ponte JS usa
     * `console.info`, che a logcat non arriva.
     *
     * ⛔ SPENTA DI SERIE, e non per prudenza generica: qui dentro c'e' la
     * conversazione di una persona, e logcat lo legge `adbd`, che registra
     * tutto ([[il-segreto-passa-da-adbd-e-adbd-logga]]). Si accende a mano, da
     * chi ha gia' il telefono in mano:
     *
     *     adb shell setprop log.tag.TalosLlama D
     *
     * ⛔ E si stampa la LUNGHEZZA sempre che il livello sia acceso, il testo
     * solo troncato: la lunghezza da sola distingue gia' «zero caratteri» da
     * «caratteri che qualcuno scarta dopo», che e' la domanda di D-45.
     */
    if (talos_log_debug_acceso()) {
        std::string assaggio = answer.substr(0, 200);
        for (char & c : assaggio) {
            if (c == '\n' || c == '\r' || c == '\t') c = ' ';
        }
        TALOS_LOGD("uscita grezza: %zu caratteri, primi %zu: <<%s>>",
                   answer.size(), assaggio.size(), assaggio.c_str());
    }

    return env->NewStringUTF(answer.c_str());
}

/**
 * ⭐ QUANTI THREAD, chiesto al telefono invece che deciso a tavolino.
 *
 * ## Perché non basta una regola
 *
 * Il numero giusto di thread non è una proprietà del chip: è una proprietà del
 * **chip più questo modello più questa quantizzazione più la temperatura di
 * adesso**. Una costante «ragionevole» è una previsione sul futuro, e sarà
 * sbagliata per qualcuno — di solito per chi ha l'hardware che non avevamo in
 * mano. Quindi si misura.
 *
 * ## Perché si può misurare gratis
 *
 * `llama_set_n_threads` cambia i due valori **su un contesto già aperto**.
 * Senza quella funzione ogni combinazione costerebbe una riapertura del
 * modello — secondi, e la KV buttata — e una taratura del genere non si
 * potrebbe fare mentre qualcuno aspetta. Con quella, un giro completo costa
 * qualche decina di prefill brevi.
 *
 * ## Le due misure sono separate perché i due carichi sono opposti
 *
 * Il **prefill** macina matrici: più core, più veloce, finché la memoria o il
 * calore non dicono basta. La **generazione** fa un token per volta ed è legata
 * alla banda: i thread in più si contendono la stessa memoria e non producono
 * niente. Misurarle insieme e prendere un numero solo è il modo di perdere due
 * volte.
 *
 * ⛔ Distrugge la conversazione in memoria — è un banco di prova, e come ogni
 * banco di prova parte da zero. Chi lo chiama deve saperlo: si tara **prima**
 * di parlare, non in mezzo a una chat.
 */
JNIEXPORT jstring JNICALL
Java_ai_talos_TalosLlamaNative_nativeTuneThreads(JNIEnv * env, jclass, jlong handle,
                                                 jintArray candidates, jint probeTokens) {
    std::lock_guard<std::mutex> serratura(g_motore);
    talos_session * session = as_session(handle);
    if (session == nullptr) return nullptr;

    const jsize quanti = env->GetArrayLength(candidates);
    if (quanti <= 0) return nullptr;
    std::vector<jint> valori((size_t) quanti);
    env->GetIntArrayRegion(candidates, 0, quanti, valori.data());

    // Un token qualunque, ripetuto: qui si misura il MOTORE, non il modello.
    // Il testo non conta, conta quanti token attraversano quanti core.
    const int lunghezza = probeTokens > 0 ? probeTokens : 256;
    const llama_token campione = llama_vocab_bos(session->vocab) >= 0
        ? llama_vocab_bos(session->vocab)
        : 0;
    std::vector<llama_token> prova((size_t) lunghezza, campione);

    llama_memory_t memoria = llama_get_memory(session->ctx);
    const int32_t threads_prima = llama_n_threads(session->ctx);
    const int32_t batch_prima   = llama_n_threads_batch(session->ctx);

    std::string righe;
    int   miglior_prefill = threads_prima;
    int   miglior_decode  = threads_prima;
    double top_prefill = 0.0;
    double top_decode  = 0.0;

    for (jint n : valori) {
        if (n <= 0) continue;
        // Ogni candidato parte dalla stessa condizione, o si misurerebbe
        // l'ordine in cui li abbiamo provati.
        llama_memory_clear(memoria, true);
        llama_set_n_threads(session->ctx, n, n);

        const auto inizio_pp = std::chrono::steady_clock::now();
        const int passo = (int) llama_n_batch(session->ctx);
        bool intero = true;
        for (int fed = 0; fed < lunghezza && intero; ) {
            const int pezzo = std::min(passo, lunghezza - fed);
            llama_batch b = llama_batch_get_one(prova.data() + fed, (int32_t) pezzo);
            if (llama_decode(session->ctx, b) != 0) intero = false;
            fed += pezzo;
        }
        const double pp_ms = (double) talos_da(inizio_pp);
        if (!intero || pp_ms <= 0.0) continue;
        const double pp = (double) lunghezza * 1000.0 / pp_ms;

        // Otto token generati bastano a separare i candidati e non fanno
        // aspettare: qui si cerca un ordine, non un numero da pubblicare.
        llama_token uno = campione;
        const auto inizio_tg = std::chrono::steady_clock::now();
        int generati = 0;
        for (; generati < 8; generati++) {
            llama_batch b = llama_batch_get_one(&uno, 1);
            if (llama_decode(session->ctx, b) != 0) break;
        }
        const double tg_ms = (double) talos_da(inizio_tg);
        const double tg = (generati > 0 && tg_ms > 0.0) ? (double) generati * 1000.0 / tg_ms : 0.0;

        if (pp > top_prefill) { top_prefill = pp; miglior_prefill = n; }
        if (tg > top_decode)  { top_decode  = tg; miglior_decode  = n; }

        char riga[128];
        snprintf(riga, sizeof(riga), "%s{\"threads\":%d,\"prefill\":%.1f,\"decode\":%.2f}",
                 righe.empty() ? "" : ",", (int) n, pp, tg);
        righe += riga;
    }

    // Il contesto torna com'era trovato, tranne la memoria: quella è persa per
    // costruzione, e chi ha chiamato lo sa.
    llama_memory_clear(memoria, true);
    session->cached.clear();
    llama_set_n_threads(session->ctx, threads_prima, batch_prima);

    char json[1024];
    snprintf(json, sizeof(json),
             "{\"threads\":%d,\"threadsBatch\":%d,\"prefillPerSecond\":%.1f,"
             "\"decodePerSecond\":%.2f,\"grid\":[%s]}",
             miglior_decode, miglior_prefill, top_prefill, top_decode,
             righe.c_str());
    return env->NewStringUTF(json);
}

/**
 * La cronometria dell'ultima generazione, in JSON.
 *
 * Serve a rispondere a una domanda sola, che finora non aveva risposta: quando
 * il primo token tarda nove secondi, **quale** dei cinque stadi li ha presi.
 * Prefisso alto e prefill basso vuol dire che si sta ricalcolando ciò che era
 * già in memoria; prefill alto con prefisso a zero vuol dire che il prompt è
 * grande davvero; primo token lontano dal prefill vuol dire scheduler o pesi
 * ancora freddi. Sono tre malattie con tre cure diverse, e senza questi numeri
 * si tirava a indovinare.
 */
JNIEXPORT jstring JNICALL
Java_ai_talos_TalosLlamaNative_nativeLastTimings(JNIEnv * env, jclass, jlong handle) {
    talos_session * session = as_session(handle);
    if (session == nullptr) return nullptr;
    talos_session::talos_cronometro tempi;
    {
        std::lock_guard<std::mutex> guard(session->tempi_lock);
        tempi = session->tempi;
    }
    char json[512];
    snprintf(json, sizeof(json),
             "{\"tokenizeMs\":%lld,\"prefixMs\":%lld,\"prefillMs\":%lld,"
             "\"firstTokenMs\":%lld,\"totalMs\":%lld,\"promptTokens\":%d,"
             "\"reusedTokens\":%d,\"newTokens\":%d,\"producedTokens\":%d,"
             "\"reusedContext\":%s,\"partialTrimRefused\":%s}",
             tempi.tokenizzazione_ms, tempi.prefisso_ms, tempi.prefill_ms,
             tempi.primo_token_ms, tempi.totale_ms, tempi.token_prompt,
             tempi.token_riusati, tempi.token_nuovi, tempi.token_prodotti,
             tempi.contesto_riusato ? "true" : "false",
             tempi.taglio_rifiutato ? "true" : "false");
    return env->NewStringUTF(json);
}

/**
 * ⭐ IL PREFISSO CONGELATO — si scrive la cache su disco, coi suoi token.
 *
 * MISURATO il 2026-08-07 sul Pad: «ciao» costa **8.410 token di prompt**, di
 * cui ~8.250 sono i trentotto schemi dei tool. Calcolarli costa **150
 * secondi**, l'88% dell'attesa, e sono **identici in ogni conversazione**.
 *
 * Si calcolano una volta e si rileggono. Non e' una potatura: al modello
 * arrivano tutti e trentotto gli strumenti come prima — cambia solo quante
 * volte li paghiamo.
 *
 * ⭐ Si salvano anche i TOKEN, e non e' un dettaglio: `session->cached` e' cio'
 * su cui 8A calcola il prefisso comune. Tenendoli nello stesso file di
 * llama.cpp non esiste un secondo file da mantenere in sincronia — e due file
 * che possono divergere sono un difetto in attesa di succedere.
 */
JNIEXPORT jlong JNICALL
Java_ai_talos_TalosLlamaNative_nativeSaveState(JNIEnv * env, jclass, jlong handle,
                                               jstring pathJ) {
    std::lock_guard<std::mutex> serratura(g_motore);
    talos_session * session = as_session(handle);
    if (session == nullptr || session->ctx == nullptr) return 0;
    // Una cache vuota si salverebbe benissimo e non servirebbe a nulla: il giro
    // dopo si rileggerebbe zero token credendo di aver risparmiato.
    if (session->cached.empty()) {
        TALOS_LOGI("prefisso congelato: niente da salvare, la cache e' vuota");
        return 0;
    }
    const std::string path = jstring_to_utf8(env, pathJ);
    if (path.empty()) return 0;

    const size_t scritti = llama_state_seq_save_file(
            session->ctx, path.c_str(), /* seq_id */ 0,
            session->cached.data(), session->cached.size());
    if (scritti == 0) {
        TALOS_LOGE("prefisso congelato: scrittura fallita su %s", path.c_str());
        return 0;
    }
    // D-LOC-3: il file contiene esattamente la cache di adesso.
    session->prefisso_percorso = path;
    session->prefisso_token = session->cached;
    TALOS_LOGI("prefisso congelato: %zu token, %zu byte su %s",
               session->cached.size(), scritti, path.c_str());
    return (jlong) scritti;
}

/**
 * ⭐⭐ POTA E CONGELA: tiene i primi `quanti` token e salva SOLO quelli.
 *
 * ## Perche' esiste, invece di un riscaldamento a parte
 *
 * Il prefisso da congelare — prompt di sistema piu' i trentotto schemi — e' un
 * PREFISSO di cio' che la cache contiene gia' dopo il primo messaggio. Un
 * riscaldamento dedicato lo ricalcolerebbe da zero: altri 150 secondi, un altro
 * gigabyte riletto dal disco, e due modelli in memoria insieme.
 *
 * Qui invece si potano i token della conversazione e si salva cio' che resta.
 * **Costo aggiuntivo: zero.** Il calcolo e' gia' stato fatto per rispondere.
 *
 * ## Il prezzo, che va detto
 *
 * ⛔ Dopo la potatura la cache non contiene piu' i turni della conversazione:
 * il messaggio SUCCESSIVO di questa stessa chat li riprocessa. Sono qualche
 * centinaio di token contro gli ottomila che si risparmiano a ogni chat nuova
 * — un baratto che conviene, ma e' un baratto, non un pasto gratis.
 *
 * Per questo si chiama a risposta CONSEGNATA, mai prima: chi sta leggendo ha
 * gia' tutto, e la potatura non gli toglie niente che stia aspettando.
 *
 * ## ⛔ Perche' prende il PROMPT e non un numero di token
 *
 * La prima versione prendeva `quanti`, calcolato da chi chiama. Sbagliato, e il
 * motivo si vede solo guardando il template: `add_generation_prompt` e' **true**
 * ovunque, quindi il rendering del solo sistema finisce con il marcatore
 * dell'assistente — `<|im_start|>assistant` — mentre quello completo, in quel
 * punto, ha il turno dell'utente.
 *
 * ⇒ Il rendering del solo sistema **non e' un prefisso** di quello completo, e
 * un numero ricavato da li' avrebbe tagliato DENTRO il turno dell'utente: nel
 * file sarebbe finita una briciola di conversazione, e ogni chat nuova
 * l'avrebbe ereditata come se l'avesse scritta lei.
 *
 * Un difetto silenzioso: nessun errore, nessun crash, solo un modello che
 * ricorda una frase che nessuno gli ha detto.
 *
 * Qui il confine lo trova il tokenizzatore, con la stessa `talos_prefisso_comune`
 * che 8A usa fra un turno e l'altro. Una macchina sola per una domanda sola.
 */
JNIEXPORT jlong JNICALL
Java_ai_talos_TalosLlamaNative_nativeTrimAndSaveState(JNIEnv * env, jclass, jlong handle,
                                                      jstring pathJ, jstring prefissoJ) {
    std::lock_guard<std::mutex> serratura(g_motore);
    talos_session * session = as_session(handle);
    if (session == nullptr || session->ctx == nullptr) return 0;
    /*
     * ⛔ D-45 — non si congela uno stato che non si potra' riusare, e
     * soprattutto non si scrive su disco una KV nata dalla combinazione che
     * ha prodotto risposte senza senso: quel file sopravvivrebbe al divieto e
     * verrebbe riletto piu' avanti su un contesto sano.
     */
    if (session->riuso_kv_vietato) {
        TALOS_LOGI("pota e congela: saltato, il riuso della KV e' vietato su questa "
                   "combinazione (D-45)");
        return 0;
    }
    const std::string prefisso = jstring_to_utf8(env, prefissoJ);
    if (prefisso.empty() || session->cached.empty()) return 0;

    // Il prefisso, tokenizzato con lo stesso vocabolario della conversazione.
    const int voluti = -llama_tokenize(session->vocab, prefisso.c_str(),
                                       (int32_t) prefisso.size(),
                                       nullptr, 0, /*add_special*/ true,
                                       /*parse_special*/ true);
    if (voluti <= 0) return 0;
    std::vector<llama_token> token_prefisso(voluti);
    if (llama_tokenize(session->vocab, prefisso.c_str(), (int32_t) prefisso.size(),
                       token_prefisso.data(), voluti, true, true) < 0) {
        return 0;
    }

    const size_t quanti = talos_prefisso_comune(session->cached, token_prefisso);
    if (quanti == 0 || quanti > session->cached.size()) {
        TALOS_LOGI("pota e congela: nessun prefisso comune fra la cache (%zu) e il "
                   "testo dato (%d)", session->cached.size(), voluti);
        return 0;
    }
    const std::string path = jstring_to_utf8(env, pathJ);
    if (path.empty()) return 0;

    // ⛔ Prima la cache, poi l'elenco. Se la potatura fallisce si esce senza
    // aver toccato `cached`: un elenco piu' corto della KV vera farebbe
    // calcolare il prefisso comune su token che il contesto ha ancora, e il
    // turno dopo risponderebbe a partire da uno stato che nessuno ha chiesto.
    llama_memory_t memoria = llama_get_memory(session->ctx);
    if (!llama_memory_seq_rm(memoria, 0, (llama_pos) quanti, -1)) {
        /*
         * ⛔⛔⛔ D-KV-2 — QUI, PRIMA, CI ARRENDEVAMO. E arrendersi qui voleva
         * dire che su un modello ibrido il prefisso congelato **non poteva
         * nascere**, mai: la prova sul Pad del 2026-09-10 e' che in tutto il
         * telefono esisteva **un solo** file `.prefix`, e stava nella cartella
         * del transformer.
         *
         * ## Perche' la potatura viene rifiutata, e perche' NON e' un difetto
         *
         * Un'architettura ricorrente/ibrida (LFM2.5: 18 strati a convoluzione
         * ricorrente senza KV + 6 GQA) porta uno stato **che rotola**, non una
         * tabella indirizzabile per posizione: «togli tutto dopo il token N»
         * non e' un'operazione che esista. Upstream lo dichiara e propone come
         * strada le **istantanee ai confini naturali** — testuale, *«save
         * recurrent state snapshots at natural boundaries (e.g. after system
         * message)»* —
         * https://github.com/ggml-org/llama.cpp/discussions/19264 (letto il
         * 2026-09-10), con https://github.com/ggml-org/llama.cpp/issues/24055
         * (letto il 2026-09-10) sullo stesso difetto visto da fuori.
         *
         * ## ⛔ E il flag che avevo scelto era quello sbagliato
         *
         * `LLAMA_STATE_SEQ_FLAGS_PARTIAL_ONLY` serve al rollback della
         * decodifica speculativa, non a congelare un prefisso: su un ibrido
         * scrive SOLO la parte ricorrente e **butta via la KV di attenzione**
         * (`llama-memory-hybrid.cpp:190-195`, letto nel nostro submodule
         * pinnato il 2026-09-10). Per un prefisso serve lo stato **intero**,
         * cioe' `flags = 0` — che e' gia' quello che `llama_state_seq_save_file`
         * usa (`llama-context.cpp:3166`).
         *
         * ⇒ Non serviva un flag nuovo. Serviva **non potare**.
         *
         * ## La cura: si ricostruisce il confine invece di ritagliarlo
         *
         * Il prefisso e' un PREFISSO del prompt. Se non si puo' tornare
         * indietro fino a lui, ci si arriva **in avanti**: memoria pulita, si
         * decodificano i soli token del prefisso, e si fotografa li'. Lo stato
         * che ne esce e' esattamente quello che serve.
         *
         * ⛔ Costa un prefill in piu', UNA VOLTA per combinazione (modello,
         * contesto, tipo di cache, ragionamento). Non lo paga chi scrive: questa
         * funzione e' chiamata a risposta gia' consegnata
         * (`localAdapter.ts:1558`, `void congelaSePossibile(...)`), quindi il
         * lavoro avviene mentre la persona legge. Da li' in poi ogni turno parte
         * dal prefisso ripristinato.
         *
         * ⭐ E il turno dopo non tocca `llama_memory_seq_rm` nemmeno di
         * striscio: la cache ripristinata contiene ESATTAMENTE il prefisso,
         * quindi in `nativeGenerate` `riusati == session->cached.size()`, la
         * condizione `riusati < session->cached.size()` e' falsa, e il ramo che
         * gli ibridi rifiutano non viene mai preso.
         */
        /*
         * ⛔⛔⛔ `quanti`, NON `token_prefisso.size()` — e la prima volta l'ho
         * sbagliato, con la prova sul Pad a smentirmi in dieci minuti.
         *
         * ## Cosa e' successo davvero, il 2026-09-10 alle 16:44
         *
         * Ricostruivo il prefisso decodificando **tutti** i token del testo
         * dato. Il file nasceva — 2.787 token, 46 MB, primo `.prefix` di LFM2
         * mai scritto — e il turno dopo il telefono diceva:
         *
         *     prefisso congelato: 2787 token ripristinati … (46068016 byte)
         *     taglio parziale rifiutato: si riparte da zero
         *     prompt: 2853 token, 0 riusati, 2853 nuovi
         *
         * Ripristinato **e** buttato via nello stesso respiro.
         *
         * ## Perche', ed era gia' scritto sopra questa funzione
         *
         * Il rendering del **solo sistema** non e' un prefisso del prompt
         * completo: il template chiude col marcatore dell'assistente
         * (`<|im_start|>assistant`), che nel prompt vero in quel punto non c'e'
         * — li' c'e' il turno dell'utente. ⇒ Gli ultimi token del testo dato
         * **divergono**.
         *
         * Congelandoli tutti, la cache ripristinata (2.787) risultava piu'
         * lunga del prefisso davvero comune, quindi al turno dopo
         * `riusati < session->cached.size()` tornava VERO, si chiedeva un
         * taglio parziale, e un ibrido lo rifiuta: azzerato tutto.
         *
         * ⭐ `quanti` e' esattamente quel confine — lo calcola
         * `talos_prefisso_comune` venti righe sopra, contro la cache del turno
         * vero. Congelare fin li' e non oltre e' cio' che rende la cache
         * ripristinata **identica** al proprio prefisso comune: al turno dopo
         * `riusati == session->cached.size()`, la condizione e' falsa, e il ramo
         * che gli ibridi rifiutano non viene mai preso.
         *
         * ⛔ Il commento in testa a questa funzione lo diceva gia', per il
         * taglio. Vale identico per la ricostruzione, e non l'avevo letto fino
         * in fondo.
         */
        token_prefisso.resize(quanti);
        TALOS_LOGI("pota e congela: potatura rifiutata (cache non potabile a meta'), "
                   "ricostruisco il prefisso in avanti: %zu token comuni su %d dati",
                   quanti, voluti);
        llama_memory_clear(memoria, true);
        session->cached.clear();

        const int passo = (int) llama_n_batch(session->ctx);
        for (size_t fed = 0; fed < token_prefisso.size(); ) {
            const int pezzo = std::min((size_t) passo, token_prefisso.size() - fed);
            llama_batch b = llama_batch_get_one(token_prefisso.data() + fed, (int32_t) pezzo);
            if (llama_decode(session->ctx, b) != 0) {
                /*
                 * ⛔ Un prefill fallito a meta' lascia dentro gli ubatch gia'
                 * elaborati. Non si puo' tornare indietro (e' proprio il motivo
                 * per cui siamo in questo ramo), quindi si azzera: perdere il
                 * riuso e' un rallentamento, tenere una KV incoerente e' una
                 * risposta sbagliata.
                 */
                TALOS_LOGE("pota e congela: prefill del prefisso fallito a %zu/%zu",
                           fed, token_prefisso.size());
                llama_memory_clear(memoria, true);
                session->cached.clear();
                return 0;
            }
            fed += (size_t) pezzo;
        }
        session->cached = token_prefisso;
        const size_t scritti_avanti = llama_state_seq_save_file(
                session->ctx, path.c_str(), /* seq_id */ 0,
                session->cached.data(), session->cached.size());
        if (scritti_avanti == 0) {
            TALOS_LOGE("pota e congela: ricostruito ma scrittura fallita su %s", path.c_str());
            return 0;
        }
        session->prefisso_percorso = path;  // D-LOC-3
        session->prefisso_token = session->cached;
        TALOS_LOGI("pota e congela: prefisso RICOSTRUITO, %zu token, %zu byte su %s",
                   session->cached.size(), scritti_avanti, path.c_str());
        return (jlong) scritti_avanti;
    }
    session->cached.resize((size_t) quanti);

    const size_t scritti = llama_state_seq_save_file(
            session->ctx, path.c_str(), /* seq_id */ 0,
            session->cached.data(), session->cached.size());
    if (scritti == 0) {
        TALOS_LOGE("pota e congela: scrittura fallita su %s", path.c_str());
        return 0;
    }
    session->prefisso_percorso = path;  // D-LOC-3
    session->prefisso_token = session->cached;
    TALOS_LOGI("pota e congela: %zu token su %d del testo dato, %zu byte su %s",
               quanti, voluti, scritti, path.c_str());
    return (jlong) scritti;
}

/**
 * Rilegge un prefisso congelato nel contesto aperto.
 *
 * ⛔ Chi chiama DEVE aver gia' verificato che il file appartenga a questo
 * modello e a questi parametri. Qui non e' verificabile: il formato di
 * llama.cpp non porta l'impronta del nostro prompt, e uno stato caricato sul
 * modello sbagliato **non da' errore** — da' risposte sbagliate, che e' il modo
 * peggiore di fallire, perche' nessuno va a cercare la causa nella cache.
 *
 * La capienza e' il contesto: un file piu' grande di cosi' non ci starebbe
 * comunque, e chiederlo a llama.cpp con una capienza onesta e' meglio che
 * scoprirlo con una scrittura fuori dai limiti.
 */
JNIEXPORT jint JNICALL
Java_ai_talos_TalosLlamaNative_nativeLoadState(JNIEnv * env, jclass, jlong handle,
                                               jstring pathJ) {
    std::lock_guard<std::mutex> serratura(g_motore);
    talos_session * session = as_session(handle);
    if (session == nullptr || session->ctx == nullptr) return 0;
    // ⛔ D-45: stesso divieto del congelamento, dall'altro verso. Zero token
    // ripristinati e' l'esito corretto qui, non un guasto.
    if (session->riuso_kv_vietato) {
        TALOS_LOGI("prefisso congelato: NON ripristinato, il riuso della KV e' vietato "
                   "su questa combinazione (D-45)");
        return 0;
    }
    const std::string path = jstring_to_utf8(env, pathJ);
    if (path.empty()) return 0;

    /*
     * ⛔⛔ D-LOC-3 — LA CACHE VIVA VINCE SUL DISCO (vedi `talos_session::prefisso_token`). Se la cache comincia già con
     * il prefisso di QUESTO file ed è più lunga, rileggerlo butterebbe proprio la parte in più: il giro prima, con la
     * sua risposta. Si tiene, e la generazione trova da sola il prefisso comune con la richiesta nuova.
     */
    if (!session->prefisso_token.empty() && session->prefisso_percorso == path
        && session->cached.size() > session->prefisso_token.size()
        && std::equal(session->prefisso_token.begin(), session->prefisso_token.end(), session->cached.begin())) {
        TALOS_LOGI("prefisso congelato: gia' nella cache viva (%zu token), non lo rileggo: tengo %zu token",
                   session->prefisso_token.size(), session->cached.size());
        return (jint) session->prefisso_token.size();
    }

    const size_t capienza = (size_t) llama_n_ctx(session->ctx);

    /*
     * ⛔⛔⛔ D-KV-1 — PRIMA SI GUARDA SENZA TOCCARE, e per mesi non l'abbiamo
     * fatto. Misurato sul Pad il 2026-09-10: era la causa della lentezza di
     * LFM2.5 (33,9 s alla prima parola, 0 token riusati su 2.841 al SECONDO
     * messaggio della stessa chat, contro 3,1 s e 2.933 su 3.257 di gemma3).
     *
     * ## I tre casi che trattavamo come uno solo
     *
     *   - il file **non esiste**            -> il contesto e' INTATTO
     *   - l'intestazione non e' leggibile   -> il contesto e' INTATTO
     *   - `state_seq_read_data` fallisce    -> la memoria e' modificata A META'
     *
     * Solo il terzo giustifica un azzeramento. I primi due sono la condizione
     * **normale**: la prima volta, dopo ogni cambio di modello, di contesto o di
     * tipo di cache. E su un modello **ibrido** sono TUTTI I TURNI, perche' il
     * file non riesce a nascere (`nativeTrimAndSaveState` vuole un taglio
     * parziale che un ibrido rifiuta) — quindi buttavamo via, a ogni singolo
     * messaggio, una cache buona per un file che non e' mai esistito.
     *
     * ⛔ Che per i ricorrenti il riuso parziale NON sia una API pronta, ma una
     * proposta con istantanee «ai confini naturali», e' dichiarato upstream:
     * https://github.com/ggml-org/llama.cpp/discussions/19264 (letto il
     * 2026-09-10). Vedi anche
     * https://github.com/ggml-org/llama.cpp/issues/24055 (letto il 2026-09-10).
     *
     * ## Che il contesto sia intatto non e' un'ipotesi: e' scritto nel sorgente
     *
     * Se il file manca, `llama_file` **lancia** alla costruzione
     * (`llama-mmap.cpp:89`) e il wrapper C **cattura e torna 0**
     * (`llama-context.cpp:4110-4117`) **prima** di arrivare a
     * `state_seq_read_data`. Letto nel nostro submodule pinnato il 2026-09-10,
     * non dedotto.
     *
     * ## La sonda che non tocca esisteva gia', ed e' documentata
     *
     * `include/llama.h:888`, testuale: *«If tokens_out is NULL, only the token
     * count is reported through n_token_count_out and no state is loaded»*.
     * ⇒ Con `tokens_out = nullptr` si leggono magic, versione e conteggio, e
     * **non si carica niente**. Se questa fallisce, si esce senza aver toccato
     * un byte del contesto. Avevamo l'attrezzo giusto in casa e usavamo l'altro.
     */
    size_t quanti_sonda = 0;
    if (llama_state_seq_load_file(session->ctx, path.c_str(), /* dest_seq_id */ 0,
                                  /* tokens_out */ nullptr, capienza, &quanti_sonda) == 0
        || quanti_sonda == 0 || quanti_sonda > capienza) {
        // ⛔ NIENTE azzeramento: il contesto non e' stato toccato, e cio' che
        // c'e' dentro puo' ancora servire al prefisso comune di questo turno.
        TALOS_LOGI("prefisso congelato: %s assente o illeggibile, si tiene la cache viva (%zu token)",
                   path.c_str(), session->cached.size());
        return 0;
    }

    std::vector<llama_token> token(capienza);
    size_t quanti = 0;
    const size_t letti = llama_state_seq_load_file(
            session->ctx, path.c_str(), /* dest_seq_id */ 0,
            token.data(), capienza, &quanti);
    if (letti == 0 || quanti == 0) {
        // ⛔ QUI si azzera, e adesso e' giustificato: la sonda ha appena detto
        // che il file c'e' ed e' leggibile, quindi un fallimento a questo punto
        // e' avvenuto DENTRO `state_seq_read_data`, cioe' con la memoria gia'
        // modificata a meta'. Ripartire da una cache mezza scritta darebbe un
        // prefisso comune calcolato su token che il contesto non ha davvero.
        TALOS_LOGE("prefisso congelato: %s leggibile ma il ripristino e' fallito, azzero",
                   path.c_str());
        llama_memory_clear(llama_get_memory(session->ctx), true);
        session->cached.clear();
        return 0;
    }
    token.resize(quanti);
    session->cached = std::move(token);
    // D-LOC-3: da qui la cache viva comincia con questo prefisso.
    session->prefisso_percorso = path;
    session->prefisso_token = session->cached;
    TALOS_LOGI("prefisso congelato: %zu token ripristinati da %s (%zu byte)",
               quanti, path.c_str(), letti);
    return (jint) quanti;
}

JNIEXPORT void JNICALL
Java_ai_talos_TalosLlamaNative_nativeClose(JNIEnv *, jclass, jlong handle) {
    std::lock_guard<std::mutex> serratura(g_motore);
    talos_session * session = as_session(handle);
    if (session == nullptr) return;
    // P1-1 blocco 2: il pool si stacca e si libera PRIMA di llama_free —
    // stesso ordine del percorso "targeted", stesso motivo (§2.3 della
    // consegna: un uso dopo la liberazione che si manifesta a caso, non
    // sempre).
    talos_ferma_threadpool(session);
    if (session->sampler != nullptr) common_sampler_free(session->sampler);
    if (session->ctx != nullptr) llama_free(session->ctx);
    if (session->model != nullptr) llama_model_free(session->model);
    delete session;
}

} // extern "C"
