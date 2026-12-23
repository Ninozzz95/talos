package ai.talos.agent

import ai.talos.agent.ponte.TalosBersaglioDiSe
import ai.talos.agent.ponte.TalosIndirizziPropri
import ai.talos.agent.ponte.TalosSentinelle
import android.content.Context
import android.net.nsd.NsdManager
import android.net.nsd.NsdServiceInfo
import android.system.Os
import java.io.File
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

/**
 * ⭐⭐ IL PONTE IN CASA: TALOS si accoppia da solo col proprio telefono.
 *
 * ## Perché esiste
 *
 * Su OxygenOS 16 Shizuku non ci autorizzerà mai — misurato, e chiuso col
 * compito #36. Il motivo è preciso: Shizuku autorizza le app di terzi con un
 * `pm grant`, e questa ROM ha tolto alla shell il potere di concedere permessi.
 *
 * ⇒ Ma la shell **esegue benissimo** (Wi-Fi, Bluetooth, Non disturbare, tutto
 * provato). Ciò che manca non è il potere: è **qualcuno che ci dia una shell**.
 *
 * Il Debug wireless di Android ne dà una a chiunque sappia accoppiarsi. Da
 * Android 11 l'accoppiamento usa **SPAKE2 + mTLS**, e nessuna libreria Kotlin lo
 * implementa: `dadb` sa parlare con un demone già autorizzato, ma non sa
 * accoppiarsi. L'unico che sa farlo è `adb` stesso.
 *
 * ## Come si esegue un programma su Android
 *
 * Da Android 10 un'app non può eseguire un file della propria cartella dati. Può
 * eseguire solo ciò che sta in `nativeLibraryDir`, dove il sistema mette le
 * librerie native all'installazione. ⇒ `adb` viaggia nell'APK travestito da
 * libreria, col nome `libadb.so`.
 *
 * ⛔ E lo stesso travestimento crea l'unico trucco di questo file: `libz.so.1` e
 * `libzstd.so.1` **non finiscono in `.so`**, quindi Android non li estrarrebbe.
 * Li spediamo come `libz.so` e `libzstd.so`, e qui creiamo dei **collegamenti**
 * col nome vero. Si poteva anche riscrivere il binario — ma allora la sua
 * impronta non sarebbe più uguale a quella pubblicata da Termux, e la verifica
 * di provenienza (`jniLibs/PROVENIENZA.md`, compito #47) non varrebbe più
 * niente. Un collegamento costa meno di una promessa persa.
 *
 * ## ⛔⛔ COSA QUESTO PONTE FA SALTARE
 *
 * Con una shell vera in mano, la **lista bianca dei programmi** di
 * `TalosPrivilegePlugin` smette di essere una guardia: chi controlla gli
 * argomenti di `cmd` può fare molto più di ciò che quella lista lascia
 * intendere. Non è un difetto introdotto qui — è che questo ponte rende
 * finalmente vero il rischio che l'ADR #45 aveva già nominato.
 */
object TalosPonteAdb {

    /** Com'è andata, con dentro abbastanza per capire **perché**. */
    data class Esito(
        val ok: Boolean,
        val uscita: String = "",
        val errore: String = "",
        val codice: Int = -1,
        val motivo: String? = null,
    )

    /**
     * Dove `adb` tiene la sua chiave, e dove scrive i suoi registri.
     *
     * ⛔ Deve essere una cartella NOSTRA e scrivibile: `adb` genera al primo
     * avvio una coppia di chiavi RSA in `$HOME/.android/`, ed è quella chiave a
     * rendere l'accoppiamento **permanente**. Perderla significa rifare
     * l'accoppiamento a ogni avvio — cioè il contrario del punto di tutto questo.
     */
    private fun casa(context: Context): File =
        File(context.filesDir, "ponte-adb").apply { mkdirs() }

    private fun librerie(context: Context): String =
        context.applicationInfo.nativeLibraryDir

    /**
     * I collegamenti coi nomi veri, creati una volta e poi riusati.
     *
     * Si ricreano se mancano — una pulizia dei dati dell'app li porta via, e un
     * ponte che smette di funzionare dopo «cancella dati» senza dirlo sarebbe
     * peggio di un ponte che non c'è.
     */
    private fun collegamenti(context: Context): File {
        val cartella = File(casa(context), "lib").apply { mkdirs() }
        val lib = librerie(context)
        for ((vero, spedito) in NOMI_VERI) {
            val collegamento = File(cartella, vero)
            val bersaglio = File(lib, spedito).absolutePath

            /*
             * ⛔⛔ SI CONTROLLA DOVE PUNTA, non se c'è.
             *
             * ## Il difetto, visto sul Pad il 2026-08-08 alle 23:08
             *
             * Dopo un aggiornamento dell'app il ponte moriva con:
             *
             *     CANNOT LINK EXECUTABLE ".../libadb.so":
             *     library "libz.so.1" not found: needed by main executable
             *
             * Perché `nativeLibraryDir` **cambia nome a ogni installazione**:
             * `…/ai.talos.dev-0Y5YRZEd6IJ…` diventa `…-XNoQ4E1FJOrS…`. I
             * collegamenti restavano a puntare alla cartella vecchia, che non
             * esiste più.
             *
             * E la vecchia riga `if (collegamento.exists()) continue` non
             * bastava: `exists()` **segue** il collegamento, quindi su uno rotto
             * dice «no» — ma `Os.symlink` fallisce lo stesso con `EEXIST`,
             * perché il file del collegamento c'è eccome. Il `runCatching` si
             * mangiava l'errore e il ponte restava rotto in silenzio.
             *
             * ⇒ Colpisce **ogni aggiornamento dell'app**: non un caso di
             * laboratorio, la cosa più normale che possa capitare a una persona.
             */
            val giaGiusto = runCatching { Os.readlink(collegamento.absolutePath) == bersaglio }
                .getOrDefault(false)
            if (giaGiusto) continue

            // Si toglie SEMPRE prima di rifare: rotto, vecchio o copiato che sia.
            runCatching { collegamento.delete() }
            runCatching { Os.symlink(bersaglio, collegamento.absolutePath) }
                .onFailure {
                    // Se il collegamento non si può fare, si COPIA. Costa spazio
                    // ma il ponte resta in piedi, ed è l'unica cosa che conta.
                    runCatching { File(lib, spedito).copyTo(collegamento, overwrite = true) }
                }
        }
        return cartella
    }

    /** Se i pezzi ci sono davvero. Una risposta onesta prima di ogni promessa. */
    fun disponibile(context: Context): Boolean =
        File(librerie(context), "libadb.so").canExecute()

    /**
     * Esegue `adb` con gli argomenti dati, e aspetta.
     *
     * ⛔ Un ELENCO di parole, mai una riga da interpretare: gli argomenti
     * arrivano dal modello, e un testo con dentro un `;` diventerebbe un secondo
     * comando. `ProcessBuilder` prende già un array e non interpreta nulla.
     *
     * ⛔⛔⛔ `ingresso` — 10/9, IL CANALE CHE NON LASCIA TRACCIA.
     *
     * Gli `argomenti` sono pubblici, che ci piaccia o no: finiscono nel
     * `cmdline` di questo processo, in quello del server adb, e — se sono un
     * `adb shell` — nel log di sicurezza di Android, scritti da `adbd` stesso
     * (`daemon/shell_service.cpp`, `__android_log_security_bswrite(
     * SEC_TAG_ADB_SHELL_CMD, command_.c_str())`, letto il 2026-09-10). Un
     * segreto lì dentro è un segreto pubblicato: è esattamente ciò che è
     * successo con `OPENROUTER_API_KEY`, vedi `TalosPonteSegreti.kt` per la
     * catena intera.
     *
     * ⇒ Ciò che non deve essere letto passa di qui: i byte vanno sullo stdin
     * del client `adb`, che li inoltra al comando remoto come pacchetti
     * `kIdStdin` e chiude con `kIdCloseStdin` a EOF
     * (`client/commandline.cpp`, `stdin_read_thread_loop()`, stessa data).
     *
     * ⛔ `null` è il comportamento di sempre, non un ripiego: stdin si chiude
     * SUBITO, che è la cura del «girello senza fine» descritta qui sotto.
     * Anche con dei byte da scrivere, si scrive e poi si chiude — la chiusura
     * non è mai facoltativa, o `adb pair` tornerebbe ad aspettare per sempre.
     *
     * ⛔ Il payload dev'essere PICCOLO (qui: qualche centinaio di byte di JSON).
     * Sopra i 64 KiB del buffer di una pipe la scrittura si bloccherebbe finché
     * il client non legge, e non c'è nessuno a garantire che legga presto:
     * sarebbe lo stesso stallo, dall'altro verso.
     */
    fun esegui(
        context: Context,
        argomenti: List<String>,
        attesaMs: Long = 20_000,
        ingresso: ByteArray? = null,
    ): Esito {
        if (!disponibile(context)) return Esito(false, motivo = "bridge-not-packaged")

        val lib = librerie(context)
        val costruttore = ProcessBuilder(listOf(File(lib, "libadb.so").absolutePath) + argomenti)
        costruttore.environment().apply {
            /*
             * ⛔ `LD_LIBRARY_PATH` non è facoltativo: dentro `adb` sta scritto
             * che le sue librerie stanno in `/data/data/com.termux/files/usr/lib`
             * — una cartella che su questo telefono non esiste. Senza questa
             * riga il caricatore non trova niente e il processo muore prima di
             * arrivare a `main`, con un errore che non assomiglia a una causa.
             */
            put("LD_LIBRARY_PATH", "${collegamenti(context).absolutePath}:$lib")
            put("HOME", casa(context).absolutePath)
            put("TMPDIR", casa(context).absolutePath)
        }
        costruttore.redirectErrorStream(false)

        /**
         * ⛔⛔⭐ IL GIRELLO SENZA FINE — misurato sul Pad il 2026-08-09.
         *
         * ## Il difetto, e perché il timeout non serviva a niente
         *
         * La forma di prima era:
         *
         *     val uscita = processo.inputStream.readText()   // ← nessun timeout
         *     val errore = processo.errorStream.readText()   // ← nessun timeout
         *     val finito = processo.waitFor(attesaMs, …)     // ← il timeout, DOPO
         *
         * `readText()` finisce quando la pipe arriva a **fine file**, e una pipe
         * arriva a fine file quando **l'ultimo** che ne tiene l'estremità di
         * scrittura la chiude. Quindi i 30 secondi non venivano nemmeno
         * guardati: si aspettava per sempre una riga prima.
         *
         * ## Chi tiene aperta la pipe: il DEMONE
         *
         * `adb` non è un programma solo. Al primo comando **forka un server**
         * che resta vivo — ed eredita `stdout` e `stderr` del padre. Misurato:
         *
         *     ps -A | grep adb   →   27489 u0_a386 adb
         *
         * Un demone dell'app, vivo da **prima** della prova, di un tentativo di
         * accoppiamento precedente. Il comando `pair` finiva, il demone no, la
         * pipe non arrivava mai a fine file, e la promessa lato interfaccia non
         * si risolveva: **il girello girava all'infinito**.
         *
         * ## E un secondo blocco, classico, che c'era comunque
         *
         * Leggere `stdout` fino in fondo PRIMA di toccare `stderr`: se il figlio
         * riempie i 64 KiB della pipe di `stderr`, si ferma a scrivere, quindi
         * non chiude mai `stdout`, quindi il primo `readText()` non torna. Due
         * processi che si aspettano a vicenda.
         *
         * ## La cura: nessuna pipe da leggere
         *
         * Si scrive su **file**. Un demone che eredita quei descrittori non fa
         * male a nessuno, e noi non aspettiamo niente: `waitFor(attesaMs)`
         * diventa l'unico orologio, com'era sempre stato inteso. I file si
         * leggono dopo, e anche su timeout — quello che il comando ha fatto in
         * tempo a dire è la cosa più utile che abbiamo per capire perché.
         *
         * ⛔ E `stdin` si chiude subito: `adb pair` senza codice valido **chiede
         * il codice da tastiera**. Con l'estremità di scrittura in mano nostra e
         * mai chiusa, quella domanda non riceveva né risposta né fine file, e
         * restava lì. Chiusa, il comando fallisce in un istante — che è l'esito
         * giusto: un errore si mostra, un'attesa infinita no.
         */
        val cartella = casa(context)
        val fuori = File.createTempFile("ponte-out", ".txt", cartella)
        val dentro = File.createTempFile("ponte-err", ".txt", cartella)
        costruttore.redirectOutput(fuori)
        costruttore.redirectError(dentro)

        return runCatching {
            val processo = costruttore.start()
            // Senza `ingresso`: nessuno scriverà mai su questa estremità, e
            // dirlo subito trasforma una domanda interattiva in un errore
            // immediato. Con `ingresso`: si scrive e POI si chiude — la
            // chiusura resta obbligatoria, è lei a produrre il `kIdCloseStdin`
            // che fa vedere un EOF pulito al comando remoto.
            runCatching {
                processo.outputStream.use { flusso ->
                    if (ingresso != null) {
                        flusso.write(ingresso)
                        flusso.flush()
                    }
                }
            }

            val finito = processo.waitFor(attesaMs, TimeUnit.MILLISECONDS)
            if (!finito) processo.destroyForcibly()

            val uscita = leggi(fuori)
            val errore = leggi(dentro)
            // ⛔ Niente `return` qui dentro: salterebbe la pulizia dei due file
            // di appoggio, che sta nell'`also` in fondo alla catena.
            if (finito) {
                val codice = processo.exitValue()
                Esito(codice == 0, uscita, errore, codice)
            } else {
                Esito(false, uscita, errore, motivo = "bridge-timeout")
            }
        }.getOrElse {
            Esito(false, errore = it.message ?: it.javaClass.simpleName, motivo = "bridge-exec-failed")
        }.also {
            runCatching { fuori.delete() }
            runCatching { dentro.delete() }
        }
    }

    /**
     * Il contenuto di un file di appoggio, limitato.
     *
     * ⛔ Il tetto non è pigrizia: `adb` in errore sa scrivere molto, questo testo
     * finisce in un esito che attraversa il ponte fino all'interfaccia, e un
     * messaggio da megabyte non aiuta nessuno a capire cosa è andato storto.
     */
    private fun leggi(file: File): String = runCatching {
        val testo = file.readText()
        if (testo.length > MAX_USCITA) testo.take(MAX_USCITA) else testo
    }.getOrDefault("").trim()

    /**
     * L'accoppiamento: il codice a sei cifre che il telefono mostra una volta
     * sola.
     *
     * ## Perché servono DUE porte, e perché non è colpa nostra
     *
     * Il Debug wireless ne apre due: una per l'**accoppiamento**, che vive
     * quanto dura la finestrella e cambia ogni volta, e una per il
     * **collegamento**, che resta. La finestra ne mostra una, la schermata
     * dietro ne mostra l'altra, e chiunque le abbia usate le ha scambiate almeno
     * una volta. ⇒ Qui le chiediamo separate e dette per nome.
     */
    fun accoppia(context: Context, indirizzo: String, codice: String): Esito {
        if (!indirizzo.matches(INDIRIZZO)) return Esito(false, motivo = "bad-address")
        if (!codice.matches(SEI_CIFRE)) return Esito(false, motivo = "bad-code")
        // `adb pair` legge il codice da stdin oppure lo prende come argomento:
        // come argomento e' l'unica forma che non richiede di tenere aperta una
        // pipe interattiva, che qui non abbiamo.
        return esegui(context, listOf("pair", indirizzo, codice), attesaMs = 30_000)
    }

    /** Il collegamento vero e proprio, quello che poi dura. */
    fun collega(context: Context, indirizzo: String): Esito {
        if (!indirizzo.matches(INDIRIZZO)) return Esito(false, motivo = "bad-address")
        val esito = esegui(context, listOf("connect", indirizzo), attesaMs = 20_000)
        /*
         * ⛔ `adb connect` esce con 0 anche quando fallisce, e scrive
         * «failed to connect» sull'uscita normale. È lo stesso difetto di forma
         * di `cmd` e `settings` con le SecurityException: il codice di uscita
         * non dice la verità, e crederci significa dichiarare collegato un
         * telefono che non lo è.
         */
        val riuscito = esito.uscita.contains("connected to", ignoreCase = true)
            && !esito.uscita.contains("failed", ignoreCase = true)
        return esito.copy(ok = riuscito, motivo = if (riuscito) null else "connect-refused")
    }

    /**
     * Se il ponte è vivo ADESSO — non se lo era prima.
     *
     * Il Debug wireless si spegne al riavvio del telefono, e un valore ricordato
     * racconterebbe un mondo che non c'è più. È la stessa regola che vale per
     * Shizuku, per la stessa ragione.
     */
    fun collegato(context: Context): Boolean {
        /*
         * ⛔⛔ «Collegato» vuol dire che c'è il NOSTRO transport (audit 11/12, riga 42): prima bastava una riga
         * qualunque in stato `device`, anche di un altro telefono. La regola sta in `TalosBersaglioDiSe`.
         */
        val collegati = transportCollegati(context)
        val propri = TalosIndirizziPropri.delDispositivo()
        if (TalosBersaglioDiSe.decidi(collegati, propri) !is TalosBersaglioDiSe.Bersaglio.Legato) return false
        /*
         * ⭐ L'INDIRIZZO DEL PROSSIMO RIAGGANCIO SI IMPARA QUI, GRATIS.
         *
         * `adb devices` stampa `192.0.2.95:45853 device`: la prima colonna è
         * esattamente ciò che servirà a `adb connect` quando il ponte cadrà. E
         * questo comando gira comunque a ogni battito, quindi impararlo non
         * costa niente — né pacchetti multicast, né attesa.
         *
         * Il perché in una riga: la sentinella mDNS accesa NEL momento della
         * caduta non ha ancora sentito nulla, e il riaggancio ricadeva nel
         * censimento da sei secondi. Vedi `TalosSentinellaMdns.ricorda`.
         *
         * ⛔ Si impara il primo transport PROPRIO, mai quello di un altro telefono.
         */
        collegati.firstOrNull { TalosBersaglioDiSe.decidi(listOf(it), propri) is TalosBersaglioDiSe.Bersaglio.Legato }
            ?.let { TalosSentinelle.collegamento.ricorda(it) }
        return true
    }

    /** I transport in stato `device` con un `ip:porta`, come li stampa `adb devices`. */
    private fun transportCollegati(context: Context): List<String> =
        TalosBersaglioDiSe.collegatiDa(esegui(context, listOf("devices"), attesaMs = 10_000).uscita)

    /** Il bersaglio del prossimo `-s`: il nostro transport, o perché non c'è. */
    private fun bersaglioDiSe(context: Context): TalosBersaglioDiSe.Bersaglio =
        TalosBersaglioDiSe.decidi(transportCollegati(context), TalosIndirizziPropri.delDispositivo())

    /**
     * La prima colonna di `adb devices`, se è davvero un `indirizzo:porta`.
     *
     * ⛔ Si controlla che sia una coppia con una porta numerica: un seriale USB
     * finirebbe in `adb connect` come indirizzo, e fallirebbe ogni volta senza
     * dire perché.
     */
    internal fun indirizzoDi(riga: String): String? = TalosBersaglioDiSe.indirizzoDi(riga)

    /**
     * ⭐ La shell. È il punto di tutto il file.
     *
     * ⛔ La lista bianca dei programmi si applica **anche qui**, e per una
     * ragione più forte che altrove: da questa parte del ponte non c'è nessun
     * server di Shizuku a fare da secondo giudice. Se non filtrassimo noi, non
     * filtrerebbe nessuno.
     */
    fun shell(
        context: Context,
        comando: List<String>,
        ammessi: Set<String>,
        /**
         * ⛔⭐ SE FALSO, NON SI RIAGGANCIA — e serve a una cosa precisa.
         *
         * Owner 2026-08-09, misurato col campionatore di pile a ogni avvio:
         *
         *     802 ms   exec("shell ...")          il guardiano interroga
         *     4029 ms  scopri (mDNS)              riaggancio: SEI secondi
         *     10093 ms bridgeStatus               e appena finisce, riparte
         *
         * A OGNI apertura dell'app il ponte faceva un giro di riaggancio da
         * dieci secondi. Non blocca piu' la chat — quello e' curato — ma sono
         * dieci secondi di lavoro per una DOMANDA: il guardiano delle capacita'
         * vuole solo sapere se il ponte c'e', non aprirlo.
         *
         * ⇒ Chi CHIEDE passa `riagganciaSeStaccato = false` e ha la risposta
         * subito; chi AGISCE lo lascia vero, e allora il riaggancio e' giusto
         * perche' senza non potrebbe fare la cosa che gli e' stata chiesta.
         *
         * La distinzione e' la stessa di `leggi()` contro `chiedi()` sui
         * permessi: una domanda non deve avere effetti.
         */
        riagganciaSeStaccato: Boolean = true,
        /**
         * ⛔⛔ I byte che il comando remoto leggerà sul proprio stdin — l'unico
         * canale che non finisce né in `cmdline` né nel log di sicurezza che
         * `adbd` scrive per OGNI `adb shell` (vedi `esegui()` e
         * `TalosPonteSegreti.kt`). `null` = comportamento di sempre.
         *
         * ⛔ Si passa a ENTRAMBI i tentativi, non solo al primo: dopo un
         * riaggancio il comando riparte da zero, e un secondo giro senza
         * ingresso vedrebbe uno stdin vuoto — cioè un ambiente senza chiavi,
         * proprio nel caso in cui il ponte era già in difficoltà. Difetto da
         * manuale del «riprova» che non ritenta la stessa cosa.
         */
        ingresso: ByteArray? = null,
    ): Esito {
        if (comando.isEmpty()) return Esito(false, motivo = "no-command")
        if (comando[0] !in ammessi) return Esito(false, motivo = "program-not-allowed")

        /*
         * ⛔⛔ LEGATO A QUESTO DISPOSITIVO, con `-s` (audit 11/12, riga 42). `adb shell` nudo lascia scegliere ad adb:
         * con la porta fissa e il TLS insieme fallisce con «more than one device», e con un solo transport estraneo
         * agirebbe sull'altro telefono. Se il nostro non c'è si prova il riaggancio (che si collega solo a indirizzi
         * propri) e, se ancora non c'è, non si esegue.
         */
        var bersaglio = when (val b = bersaglioDiSe(context)) {
            is TalosBersaglioDiSe.Bersaglio.Legato -> b.indirizzo
            else -> {
                val perche = if (b is TalosBersaglioDiSe.Bersaglio.SoloEstranei) "bridge-foreign-only" else "bridge-not-connected"
                if (!riagganciaSeStaccato || !riaggancia(context)) return Esito(false, motivo = perche)
                (bersaglioDiSe(context) as? TalosBersaglioDiSe.Bersaglio.Legato)?.indirizzo
                    ?: return Esito(false, motivo = perche)
            }
        }
        var esito = esegui(context, listOf("-s", bersaglio, "shell") + comando, attesaMs = 30_000, ingresso = ingresso)
        if (riagganciaSeStaccato && staccato(esito) && riaggancia(context)) {
            // Dopo un riaggancio il transport può avere un indirizzo nuovo: si rilegge, non si riusa quello caduto.
            bersaglio = (bersaglioDiSe(context) as? TalosBersaglioDiSe.Bersaglio.Legato)?.indirizzo ?: bersaglio
            esito = esegui(context, listOf("-s", bersaglio, "shell") + comando, attesaMs = 30_000, ingresso = ingresso)
        }
        if (staccato(esito)) return esito.copy(motivo = "bridge-not-connected")
        // Stessa trappola del percorso Shizuku: `cmd` e `settings` escono con 0
        // e stampano la SecurityException su stderr.
        val negato = esito.errore.contains("SecurityException")
        return if (negato) esito.copy(ok = false, motivo = "denied-by-system") else esito
    }

    /** Il riconoscimento vive in `TalosPonteStato`, dove si prova senza telefono. */
    private fun staccato(esito: Esito): Boolean =
        TalosPonteStato.staccato(esito.ok, esito.errore)

    /**
     * ⭐⭐ SI RIPROVA A COLLEGARSI, UNA VOLTA, PRIMA DI RIPIEGARE.
     *
     * ## Il difetto, misurato sul Pad il 2026-08-09
     *
     * «Accendi il risparmio energetico» dalla chat: TALOS apriva il pannello di
     * sistema e diceva che il ponte non era collegato. Ma il Debug wireless era
     * **acceso** (`192.0.2.95:33331`), TALOS era **fra i dispositivi
     * accoppiati** (`u0_a386@OP6190L1`), e il binario era al suo posto. Tutto
     * quello che serviva c'era: mancava soltanto un `adb connect`.
     *
     * La connessione non sopravvive al riavvio dell'app né a quello del
     * telefono, e nessuno la rifaceva: `shell()` trovava «no devices» e
     * ripiegava. Da quel momento OGNI comando privilegiato degradava al
     * pannello — per sempre — finché qualcuno non fosse andato in
     * Impostazioni → Ponte a premere «Ricollega», che è una schermata dove non
     * si va per caso.
     *
     * ⇒ È l'ultimo centimetro di [[il ponte in casa]]: una capacità che c'è,
     * che la persona ha già autorizzato, e che si perde per un passo che il
     * programma sapeva fare da sé.
     *
     * ## ⛔ Perché UNA volta, e solo dopo un fallimento
     *
     * Perché la scoperta dell'annuncio costa fino a **6 secondi** (`scopri`), e
     * pagarli prima di ogni comando li farebbe pagare anche ai telefoni dove il
     * ponte è collegato benissimo. Qui si pagano solo quando la strada buona è
     * già fallita, e una volta sola: se il riaggancio non riesce, il ripiego
     * parte come prima e dice la verità.
     */
    /**
     * ⛔ PUBBLICA da 2026-08-16: la vigilanza di «mantieni acceso» la chiama
     * dal nativo, quando la scossa dice che il debug wireless è tornato. Fino
     * a ieri l'unico riaggancio era quello dentro un comando che una persona
     * aveva chiesto — e fuori dalla schermata Controllo telefono nessuno
     * guardava.
     */
    fun riaggancia(context: Context): Boolean {
        /*
         * ⭐ Prima quello che la sentinella ha già visto arrivare.
         *
         * MISURATO sul Pad il 2026-08-09: col censimento 9.131 ms, con
         * l'indirizzo noto 3.124 ms. Qui la differenza si sente il doppio,
         * perché questo riaggancio sta **dentro** un comando che una persona ha
         * chiesto in chat: sono sei secondi in cui non succede niente a schermo.
         */
        /*
         * ⭐⭐⭐ PRIMA DI TUTTO LA PORTA FISSA, SE C'È.
         *
         * È dentro il telefono, quindi non passa dalla rete, non aspetta mDNS e
         * non dipende dal Debug wireless — che è il punto: se la persona ha
         * acceso «Mantieni acceso», questa riga è l'unica che serve, e il
         * riaggancio diventa immediato invece di un censimento da sei secondi.
         *
         * ⛔ Se la porta non è fissata, `adb connect` su una porta chiusa
         * fallisce subito (connessione rifiutata): costa un tentativo, non
         * un'attesa. Chiedere prima «è fissata?» costerebbe di più, perché
         * quella domanda vuole a sua volta una shell, cioè un ponte.
         */
        if (collega(context, INDIRIZZO_LOCALE).ok) return true

        val subito = TalosSentinelle.collegamento.indirizzoPronto()
        if (subito != null && collega(context, subito).ok) return true
        // ⛔ Il censimento resta come ripiego: un indirizzo visto mezz'ora fa
        // può essere scaduto, e senza questo il comando fallirebbe per una
        // cache invece che per un ponte assente.
        return scopri(context, ANNUNCIO_COLLEGAMENTO).filter { it != subito }
            .any { collega(context, it).ok }
    }

    /** La porta fissa su cui chiediamo ad adbd di restare in ascolto. */
    const val PORTA_FISSA = 5555

    /** Dove ci si riaggancia una volta fissata la porta: dentro il telefono. */
    const val INDIRIZZO_LOCALE = "127.0.0.1:$PORTA_FISSA"

    /**
     * ⭐⭐⭐ IL PONTE SMETTE DI DIPENDERE DAL DEBUG WIRELESS.
     *
     * ## La domanda era sbagliata, e per settimane
     *
     * Owner 2026-08-16, due volte: «trova un modo per abilitare automaticamente
     * il debug wireless», e davanti al mio no: **«impossibile NON ESISTE»**.
     *
     * Aveva ragione. Avevo misurato tre porte chiuse — `settings put
     * adb_wifi_enabled`, `setprop persist.adb.*`, `pm grant
     * WRITE_SECURE_SETTINGS` — e concluso «non si può». Ma erano tre modi di
     * fare **la stessa domanda**: come accendo l'interruttore. Nessuno chiedeva:
     * come faccio a non averne bisogno.
     *
     * ## Cosa fa davvero questa funzione
     *
     * `tcpip` non tocca l'interruttore: chiede ad **adbd** di riavviarsi in
     * ascolto su una porta TCP fissa. Da quel momento il ponte si riaggancia a
     * `127.0.0.1:5555` con la chiave che è già autorizzata.
     *
     * MISURATO sul Pad il 2026-08-16, in quest'ordine:
     *
     *     tcpip 5555                             «restarting in TCP mode»
     *     getprop service.adb.tcp.port           5555
     *     settings put global adb_wifi_enabled 0    ← SPENTO
     *     getprop service.adb.tcp.port           5555      ancora
     *     connessione da 127.0.0.1               risponde
     *
     * ⇒ Col Debug wireless a **zero** il ponte vive lo stesso.
     *
     * ## ⛔ Il prezzo, che va detto e non nascosto
     *
     * adbd finisce in ascolto su **tutte** le interfacce, non solo su
     * localhost: chi è sulla stessa rete vede la porta. Non entra — servirebbe
     * una chiave autorizzata, e l'autenticazione RSA di adb resta — ma è una
     * superficie più larga del Debug wireless, che invece è protetto da TLS.
     *
     * ⇒ Per questo NON si fa da soli: lo accende la persona, con la casella
     * «Mantieni acceso», e la riga glielo dice.
     *
     * ## ⛔ E il confine che resta
     *
     * `service.adb.tcp.port` non è `persist.`, e `persist.adb.tcp.port` è
     * rifiutata da SELinux (`u:object_r:default_prop:s0` contro
     * `u:r:shell:s0`, misurato). Dopo un riavvio la persona deve riaccendere il
     * Debug wireless **una volta**: da lì in poi non serve più.
     *
     * @return `true` se la porta risulta fissata E il ponte è riagganciato lì.
     */
    fun fissaLaPorta(context: Context): Boolean {
        /*
         * ⛔ LA SONDA STA QUI PERCHÉ SENZA HO GIRATO IN TONDO.
         *
         * 2026-08-16: la casella entrava nelle preferenze, il ponte risultava
         * collegato, e la porta restava a zero. Tre ipotesi diverse, tutte
         * plausibili rileggendo il codice, tutte sbagliate. La regola vale
         * anche per me: si STRUMENTA prima di ipotizzare.
         *
         * Ogni passo dice il suo esito con `adb logcat -s TalosPonte`.
         */
        val prima = esegui(context, listOf("devices"), attesaMs = 10_000)
        android.util.Log.i(
            "TalosPonte",
            "fissaLaPorta: dispositivi ok=${prima.ok} uscita=${prima.uscita.replace("\n", " | ").take(160)}",
        )
        if (giaFissata(context) && collega(context, INDIRIZZO_LOCALE).ok) return true

        /*
         * ⛔ `tcpip` RIAVVIA adbd, quindi la connessione da cui parte muore
         * subito dopo. Non è un errore: è il modo in cui funziona. Per questo
         * subito sotto ci si ricollega, e il verdetto lo dà quella connessione,
         * non l'uscita di questo comando.
         */
        val acceso = esegui(context, listOf("tcpip", PORTA_FISSA.toString()), attesaMs = 15_000)
        android.util.Log.i(
            "TalosPonte",
            "fissaLaPorta: tcpip ok=${acceso.ok} motivo=${acceso.motivo} uscita=${acceso.uscita.replace("\n", " | ").take(200)}",
        )

        /*
         * ⛔⛔ PRIMA CI SI RICOLLEGA, POI SI CHIEDE — e l'ordine non è
         * stilistico.
         *
         * La prima versione era `giaFissata(context) && collega(…)`. Sembrava
         * a posto rileggendola, ed era rotta sempre: `giaFissata` gira un
         * `getprop` **attraverso il ponte**, e il ponte lo ha appena ucciso
         * `tcpip` un microsecondo prima. La domanda arrivava a una connessione
         * morta, rispondeva «no», e la funzione dichiarava fallita una cosa
         * che era riuscita.
         *
         * ⇒ Chi verifica un riavvio non può usare il canale che il riavvio
         * chiude. Prima si riapre il canale, poi gli si parla.
         */
        if (!collega(context, INDIRIZZO_LOCALE).ok) return false
        return giaFissata(context)
    }

    /**
     * adbd sta già ascoltando sulla porta fissa?
     *
     * ⛔ Si chiede al telefono, non a un valore ricordato: il ponte può essere
     * stato fissato in una sessione precedente, e può essere caduto con un
     * riavvio. Vale la stessa regola di `collegato()`.
     */
    fun giaFissata(context: Context): Boolean {
        val esito = shell(
            context,
            listOf("getprop", "service.adb.tcp.port"),
            ammessi = setOf("getprop"),
            riagganciaSeStaccato = false,
        )
        return esito.ok && esito.uscita.trim() == PORTA_FISSA.toString()
    }

    /**
     * Richiude la porta fissa: adbd torna ad ascoltare solo dal cavo.
     *
     * ⛔ È il verso contrario di `fissaLaPorta`, e senza di lui quella casella
     * sarebbe un interruttore che va solo in su. Su una cosa che apre una porta
     * sulla rete locale, «si accende e non si spegne» è peggio che non averla.
     *
     * ⛔ Il ponte cade qui dentro, perché `usb` riavvia adbd. È voluto: chi
     * toglie la spunta sta chiedendo esattamente questo. Se il Debug wireless è
     * acceso il riaggancio riparte da solo; se è spento il ponte resta giù, ed
     * è lo stato che la persona ha scelto.
     */
    fun chiudiLaPorta(context: Context): Boolean {
        /*
         * ⛔⛔ `-s <indirizzo>`, NON `usb` nudo — ed è la stessa lezione del
         * `git -C <percorso>` invece di `cd … ; git push`.
         *
         * MISURATO sul Pad il 2026-08-16: spegnendo la levetta la preferenza
         * andava a `false` e la porta restava a 5555. Il comando `usb` nudo
         * chiede al server adb di parlare al «dispositivo», e se il server ne
         * ha più d'uno — qui c'è la porta fissa, e può esserci ancora il
         * trasporto TLS — fallisce con «more than one device» **senza che si
         * veda**: l'uscita non arriva a nessuno, e l'interruttore diventa a
         * senso unico.
         *
         * ⇒ Un comando che agisce su una cosa deve NOMINARE quella cosa. Se
         * l'indirizzo è sbagliato adb si ferma; se è ambiguo il contesto,
         * nessuno se ne accorge.
         */
        val chiuso = esegui(context, listOf("-s", INDIRIZZO_LOCALE, "usb"), attesaMs = 15_000)
        android.util.Log.i(
            "TalosPonte",
            "chiudiLaPorta: ok=${chiuso.ok} uscita=${chiuso.uscita.replace("\n", " | ").take(160)}",
        )
        return !giaFissata(context)
    }

    /** Chiude il server, e con esso la porta locale che teneva aperta. */
    fun spegni(context: Context): Esito = esegui(context, listOf("kill-server"), attesaMs = 10_000)

    /**
     * ⭐⭐ LE PORTE SE LE TROVA DA SÉ. La persona digita solo il codice.
     *
     * ## Il problema, e perché tutti gli altri lo scaricano sull'utente
     *
     * Il Debug wireless apre **due** porte: una per l'accoppiamento, che vive
     * quanto la finestrella e cambia ogni volta, e una per il collegamento. La
     * finestra ne mostra una, la schermata dietro l'altra, e nessuna delle due
     * è indovinabile — sono assegnate a caso a ogni accensione.
     *
     * LADB e le app simili chiedono di trascriverle a mano. È il pezzo che fa
     * abbandonare la procedura: tre numeri copiati da due schermate diverse,
     * mentre una finestrella scade.
     *
     * ## ⛔ E il modo ovvio non funziona: misurato
     *
     * ```
     * adb mdns services  →  error: unknown host service 'mdns:services'
     * getprop | grep adb →  nessuna service.adb.tls.port
     * ```
     *
     * La build Termux di `adb` è compilata **senza** mDNS, e questa ROM non
     * pubblica la porta fra le proprietà di sistema.
     *
     * ## La cura: chiederlo ad Android, che lo sa
     *
     * Il telefono **annuncia da sé** `_adb-tls-pairing._tcp` (mentre la
     * finestrella è aperta) e `_adb-tls-connect._tcp`. `NsdManager` è dentro
     * Android dal 2012, non chiede permessi, e non aggiunge una riga di
     * dipendenze. ⇒ Le porte le troviamo noi, e alla persona resta da leggere
     * **un numero solo**: quello che la finestrella le sta già mostrando.
     */
    /**
     * ## ⛔ E perché torna un ELENCO e non un indirizzo
     *
     * Perché gli annunci **invecchiano**, e l'ho misurato prima di scrivere una
     * riga di schermata. Interrogando la rete il 2026-08-08:
     *
     * ```
     * _adb-tls-connect._tcp → adb-abc12345-f4k3tst        porta 38737
     *                       → adb-abc12345-f4k3tst (2)    ← il «(2)» dice tutto
     * ```
     *
     * Il porto vero era **43053**: quello annunciato dal nome senza suffisso era
     * un residuo di una sessione precedente ancora in cache, e collegarcisi dava
     * `Connection refused`. Il `(2)` compare proprio perché adbd si è
     * ri-registrato trovando il vecchio nome ancora occupato.
     *
     * ⇒ Prendere «il primo che risponde» avrebbe dato un ponte che fallisce a
     * caso, in un modo che alla persona sembra colpa sua. Si raccolgono tutti i
     * candidati e si prova finché uno apre.
     */
    /**
     * ⛔⛔ SI RISOLVE UNO PER VOLTA, perché `NsdManager` non sa fare altro.
     *
     * ## Il difetto, misurato sul Pad il 2026-08-09
     *
     * Interrogando la rete dal PC, il telefono annunciava **tre** record per lo
     * stesso servizio:
     *
     * ```
     * adb-abc12345-f4k3tst (2)  → 192.0.2.95:43053   morto
     * adb-abc12345-f4k3tst      → 192.0.2.95:38737   morto
     * adb-abc12345-f4k3tst (3)  → 192.0.2.95:33331   VIVO
     * ```
     *
     * Il registro dell'`adb` impacchettato mostrava che TALOS ne aveva provato
     * **uno solo**, e per giunta uno morto: `failed to connect to
     * '192.0.2.95:38737': Connection refused`. La porta viva, 33331, non
     * compariva **nemmeno una volta** in tutto il registro.
     *
     * ## La causa
     *
     * `resolveService` accetta **una risoluzione alla volta**. I tre annunci
     * arrivano nello stesso istante, la prima parte e le altre due tornano
     * `FAILURE_ALREADY_ACTIVE` — su un `onResolveFailed` che qui era `= Unit`,
     * cioè le buttava via in silenzio. Il commento sopra prometteva «si
     * raccolgono tutti i candidati»: ne raccoglieva uno.
     *
     * ⇒ Un ponte accoppiato, autorizzato e con la porta aperta si comportava
     * come un ponte assente — e la persona vedeva solo il pannello di sistema.
     *
     * ## La cura
     *
     * Una **coda**: chi arriva mentre un'altra risoluzione è in corso aspetta il
     * suo turno invece di essere scartato. Un tetto sui tentativi perché una
     * rimessa in coda che fallisse sempre girerebbe a vuoto per tutta la
     * finestra.
     */
    fun scopri(context: Context, tipo: String, attesaMs: Long = 6_000): List<String> {
        val nsd = context.getSystemService(Context.NSD_SERVICE) as? NsdManager ?: return emptyList()
        val trovati = java.util.Collections.synchronizedSet(LinkedHashSet<String>())
        val calma = CountDownLatch(1)

        val coda = java.util.concurrent.ConcurrentLinkedQueue<NsdServiceInfo>()
        val occupato = java.util.concurrent.atomic.AtomicBoolean(false)
        // ⛔ Il tetto: senza, una risoluzione che fallisce sempre e si rimette in
        // coda girerebbe a vuoto per tutta la finestra di sei secondi.
        val tentativi = java.util.concurrent.atomic.AtomicInteger(0)
        var risolutore: NsdManager.ResolveListener? = null

        fun prossimo() {
            if (!occupato.compareAndSet(false, true)) return
            val info = coda.poll()
            val ascoltatore = risolutore
            if (info == null || ascoltatore == null || tentativi.incrementAndGet() > TETTO_RISOLUZIONI) {
                occupato.set(false)
                return
            }
            runCatching { @Suppress("DEPRECATION") nsd.resolveService(info, ascoltatore) }
                .onFailure { occupato.set(false); prossimo() }
        }

        risolutore = object : NsdManager.ResolveListener {
            override fun onResolveFailed(info: NsdServiceInfo?, codice: Int) {
                // Occupato: non è un no, è un «più tardi». Torna in coda.
                if (codice == NsdManager.FAILURE_ALREADY_ACTIVE && info != null) coda.add(info)
                occupato.set(false)
                prossimo()
            }

            override fun onServiceResolved(info: NsdServiceInfo?) {
                val porta = info?.port
                val ospite = info?.host?.hostAddress
                // ⛔ Solo IPv4: `adb connect` con un IPv6 senza parentesi non sa
                // dove finisce l'indirizzo e dove comincia la porta.
                // ASS-149 D1: solo gli annunci di QUESTO dispositivo, mai quelli di un altro telefono della rete
                if (porta != null && ospite != null && !ospite.contains(':') &&
                    ai.talos.agent.ponte.TalosIndirizziPropri.eProprio(ospite, ai.talos.agent.ponte.TalosIndirizziPropri.delDispositivo())
                ) {
                    trovati.add("$ospite:$porta")
                }
                occupato.set(false)
                prossimo()
            }
        }

        val cercatore = object : NsdManager.DiscoveryListener {
            override fun onStartDiscoveryFailed(t: String?, codice: Int) = calma.countDown()
            override fun onStopDiscoveryFailed(t: String?, codice: Int) = Unit
            override fun onDiscoveryStarted(t: String?) = Unit
            override fun onDiscoveryStopped(t: String?) = Unit
            override fun onServiceLost(info: NsdServiceInfo?) = Unit
            override fun onServiceFound(info: NsdServiceInfo?) {
                if (info == null) return
                coda.add(info)
                prossimo()
            }
        }

        return runCatching {
            nsd.discoverServices(tipo, NsdManager.PROTOCOL_DNS_SD, cercatore)
            // Si aspetta la finestra intera: chi arriva per secondo e' spesso
            // quello vivo, e fermarsi al primo e' esattamente l'errore misurato.
            calma.await(attesaMs, TimeUnit.MILLISECONDS)
            runCatching { nsd.stopServiceDiscovery(cercatore) }
            // ⭐ In coda per ultimo l'annuncio piu' recente: adbd si ri-registra
            // in fondo, e quello vecchio resta davanti nella cache.
            trovati.toList().reversed()
        }.getOrElse { emptyList() }
    }

    /**
     * Quante risoluzioni al massimo in una finestra di scoperta.
     *
     * Sul Pad gli annunci vivi e morti erano **tre**; dodici lascia spazio a
     * qualche rimessa in coda senza permettere a un fallimento ripetuto di
     * girare a vuoto per sei secondi.
     */
    private const val TETTO_RISOLUZIONI = 12

    /** Il servizio che il telefono annuncia mentre la finestrella è aperta. */
    const val ANNUNCIO_ACCOPPIAMENTO = "_adb-tls-pairing._tcp"

    /** Quello che resta, e serve per collegarsi. */
    const val ANNUNCIO_COLLEGAMENTO = "_adb-tls-connect._tcp"

    /** nome che il caricatore cerca → nome col quale l'abbiamo spedito. */
    private val NOMI_VERI = mapOf(
        "libz.so.1" to "libz.so",
        "libzstd.so.1" to "libzstd.so",
    )

    /**
     * ⛔ L'indirizzo si valida, e stretto: finisce in un `ProcessBuilder`, e
     * anche se lì non c'è una shell a interpretarlo, un argomento che il modello
     * può scegliere liberamente è la cosa che va guardata per prima.
     */
    private val INDIRIZZO = Regex("""^[0-9a-fA-F.:\[\]]{3,45}:\d{1,5}$""")
    private val SEI_CIFRE = Regex("""^\d{6}$""")

    /** Quanto testo di un comando ha senso portarsi dietro. */
    private const val MAX_USCITA = 64_000
}
