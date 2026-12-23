package ai.talos

import ai.talos.aggiornamenti.TalosRinvioAggiornamento
import ai.talos.aggiornamenti.TalosRinvioRifiutato
import android.content.Context
import android.net.Network
import android.os.SystemClock
import java.io.File
import java.io.IOException
import java.net.InetAddress
import javax.net.SocketFactory

/**
 * Lo scaricamento dell'APK di un aggiornamento: 193 MB (v0.1.43), quindi deve riprendere da dove si è fermato. Non si scrive un
 * secondo scaricatore: si riusa `TalosTransferRunner` dei modelli (ripresa dal punto esatto, indirizzi firmati che scadono, politica
 * di stallo) con uno `Slot` nella cartella `files/aggiornamenti/`. Sta in `ai.talos` perché `Slot` è visibile solo al pacchetto.
 *
 * L'impronta qui NON si controlla (il runner conosce solo SHA-256, il manifesto dà SHA-512): si controlla mentre i byte entrano
 * nella sessione d'installazione, sugli stessi byte che Android installerà (`TalosInstallatoreAggiornamento`).
 */
object TalosScaricamentoAggiornamento {

    fun cartella(context: Context): File = File(context.filesDir, "aggiornamenti")

    fun apk(context: Context, path: String): File = File(cartella(context), path)

    /** Toglie ogni file che non sia dell'APK di `path` (versioni vecchie, pezzi lasciati a metà). `path` null: tutto. */
    fun ripulisci(context: Context, path: String?) {
        val tieni = path?.let { setOf(it, it + TalosModelStore.PARTIAL_SUFFIX, it + TalosModelStore.SIDECAR_SUFFIX) } ?: emptySet()
        cartella(context).listFiles()?.forEach { if (it.name !in tieni) it.delete() }
    }

    /**
     * Bloccante. Torna null se l'APK è intero, altrimenti il motivo del runner ("stopped", "io", "no-space"…) o del rinvio
     * rifiutato ("rinvio-senza-indirizzo", "rinvio-non-sicuro", "troppi-rinvii", "TALOS_WEB_URL_BLOCKED:*": definitivi).
     */
    fun scarica(
        context: Context,
        path: String,
        size: Long,
        indirizzo: String,
        rete: Network?,
        fermati: () -> Boolean,
        avanzamento: (Long, Long) -> Unit,
    ): String? {
        ripulisci(context, path)
        val slot = TalosModelStore.Slot(apk(context, path))
        if (slot.finished.isFile && slot.finished.length() == size) return null
        try {
            slot.prepare(size, TalosStorageReservation(context))
        } catch (pieno: IOException) {
            return "no-space"
        }
        var motivo: String? = "stopped"
        var rifiuto: String? = null
        TalosTransferRunner(slot, size, null, rete, object : TalosTransferRunner.Host {
            // ⛔ D-UPD-1: GitHub dà l'APK solo dopo un 302 verso un host firmato, e il runner i rinvii non li segue. Si risolve
            // qui, a ogni RESOLVE del runner (anche quando la firma scade). Un rinvio rifiutato è definitivo: si ferma il runner.
            override fun resolve(): TalosTransferRunner.Resolved = try {
                rinvio(indirizzo, rete?.let { r -> { nome: String -> r.getAllByName(nome) } } ?: { nome -> InetAddress.getAllByName(nome) },
                    rete?.socketFactory, SystemClock::elapsedRealtime)
            } catch (rifiutato: TalosRinvioRifiutato) {
                rifiuto = rifiutato.motivo
                throw IOException(rifiutato.motivo)
            }
            override fun onProgress(haveBytes: Long, totalBytes: Long) = avanzamento(haveBytes, totalBytes)
            override fun onFinished(reason: String?) { motivo = reason }
            override fun stopRequested() = fermati() || rifiuto != null
        }).run()
        return rifiuto ?: motivo
    }

    /**
     * ⛔ 0.1.56 (11/12/2026), DNS rebinding: il passo dei rinvii usa lo stesso client protetto del download dei modelli
     * (`TalosTransferDns`, ec70bb99a): ogni risposta di `risolutore` (il resolver della rete del lavoro) passa da
     * `TalosTransferRedirectPolicy.connectAddresses` e OkHttp compone esattamente quegli indirizzi, con `prese` (le prese della
     * stessa rete), senza proxy e senza rinvii automatici. Un rifiuto esce col suo codice `TALOS_WEB_URL_BLOCKED:*`.
     */
    internal fun rinvio(
        indirizzo: String,
        risolutore: (String) -> Array<InetAddress>,
        prese: SocketFactory?,
        adesso: () -> Long,
    ): TalosTransferRunner.Resolved {
        val dns = TalosTransferDns(TalosTransferRedirectPolicy.Resolver { nome -> risolutore(nome) })
        val client = TalosTransferDns.client(prese, dns, TalosRinvioAggiornamento.ATTESA_MS, TalosRinvioAggiornamento.ATTESA_MS)
        return TalosRinvioAggiornamento.risolvi(indirizzo, client, { dns.refusal() }, adesso)
    }
}
