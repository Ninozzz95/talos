import type { TalosChatRepository, TalosLocalVaultFile } from '@/repositories/chatRepository'
import type { TalosAttachmentFileStore } from '@/services/attachmentFileStore'

export interface TalosRigaColFile {
    id: string
    display_name: string
    private_uri: string
    size_bytes: number
    sha256: string | null
}

/**
 * Una riga ancora senza percorso: la copia è morta a metà, o la sta facendo
 * ADESSO un'altra finestra? La barra è una seconda WebView con la sua memoria
 * sullo stesso disco: solo la data del file le distingue.
 *
 * `true` = forse è in corso: la riga resta in sospeso, e se invece era morta la
 * raccoglie un avvio successivo. `false` = è morta, e il mezzo file è stato
 * tolto; se non si riesce a toglierlo la riga si segna lo stesso.
 */
export async function copiaForseInCorso(
    fileStore: TalosAttachmentFileStore,
    riga: Pick<TalosRigaColFile, 'id' | 'display_name' | 'size_bytes'>,
): Promise<boolean> {
    return !await fileStore.deleteHalfCopy(riga.id, riga.display_name, riga.size_bytes).catch(() => true)
}

/**
 * La ripresa di una riga in sospeso non è riuscita: la si segna, e solo se era
 * ANCORA in sospeso. Fra l'elenco e qui l'altra finestra può averla completata,
 * e una riga completata non torna indietro.
 *
 * ⛔ Prima la riga, poi il file: il contrario toglieva il file anche a chi lo
 * aveva appena scritto. Un guasto qui non ferma le altre righe.
 */
export async function segnaRipresaFallita(
    repository: Pick<TalosChatRepository, 'updateVaultFile'>,
    fileStore: TalosAttachmentFileStore,
    riga: Pick<TalosRigaColFile, 'id' | 'private_uri'>,
    codice: string,
): Promise<void> {
    try {
        await repository.updateVaultFile(riga.id, {
            status: 'failed', private_uri: '', sha256: null, extracted_text: null, failure_code: codice,
            only_if_status: 'pending',
        })
        if (riga.private_uri) await fileStore.deletePrivate(riga.private_uri)
    } catch {
        // Le altre righe in sospeso non c'entrano.
    }
}

/**
 * Il file non c'è più, ma il suo testo è nella riga: al modello serve quello.
 * Senza, ogni invio nella chat che lo allega falliva per sempre. La Libreria
 * continua a dire che il file manca. Un'immagine invece è i suoi byte.
 */
export function testoSenzaFile(
    file: Pick<TalosLocalVaultFile, 'status' | 'failure_code' | 'extracted_text' | 'media_type'>,
): boolean {
    return file.status === 'failed' && file.failure_code === 'TALOS_VAULT_FILE_MISSING'
        && file.extracted_text !== null && !file.media_type.startsWith('image/')
}

/**
 * La riga promette un file: la promessa regge?
 *
 * Una `stat` sola per riga, come prima. Il contenuto si legge solo quando il
 * file è più corto di quanto la riga dichiara, e serve a non accusare le righe
 * vecchie con la misura sbagliata: decide l'impronta, non la misura.
 *
 * ⛔ Senza impronta o senza misura non si accusa. Un guasto del deposito si
 * solleva: chi chiama lascia la riga com'è.
 */
export async function statoDelFile(
    fileStore: TalosAttachmentFileStore,
    riga: TalosRigaColFile,
    impronta: (bytes: Uint8Array) => Promise<string>,
): Promise<'sano' | 'assente' | 'corto'> {
    let misura = await fileStore.privateSize(riga.private_uri)
    if (misura === null) {
        // Un ripristino morto fra «cancella» e «rinomina»: il file è intero accanto, e segnarlo perso lo perderebbe davvero.
        const { RIPRISTINO_INTERO, talosRecuperaRipristinoInterrotto } = await import('@/services/ripristinoInterrotto')
        if (await fileStore.privateSize(`${riga.private_uri}${RIPRISTINO_INTERO}`) !== null) {
            // Il percorso è di questa riga: torna solo il suo file, e solo se nessuno sta ripristinando proprio adesso.
            await talosRecuperaRipristinoInterrotto(async () => new Set([riga.private_uri]), riga.private_uri)
            return 'sano'
        }
        // Fra le due misure un'altra finestra può aver finito il ripristino: il file è già al suo posto.
        misura = await fileStore.privateSize(riga.private_uri)
        if (misura === null) return 'assente'
    }
    if (!(misura < riga.size_bytes) || !riga.sha256) return 'sano'
    return await impronta(await fileStore.readPrivate(riga.private_uri)) === riga.sha256 ? 'sano' : 'corto'
}
