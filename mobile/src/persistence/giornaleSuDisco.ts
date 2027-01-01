import { fileNonTrovato } from '@/lib/fileNonTrovato'

export const MIGRATION_FILE = 'talos-db-migration.json'
const KEPT_FOLDER = 'talos-db-kept'

/**
 * Il giornale di una migrazione interrotta, o `null` se non ce n'è nessuno.
 * La stringa vuota è un'altra cosa ancora: il file c'è, e dentro non c'è niente.
 *
 * ⛔ Solo «il file non esiste» vuol dire nessun giornale. Ogni altro guasto si
 * solleva: lì dentro può esserci l'unica copia dei dati, e preso per assente
 * faceva aprire un database vuoto al suo posto.
 *
 * ⛔ NIENTE RITENTATIVI QUI DENTRO, ed è una conclusione, non una svista.
 *
 * Per un giorno intero questa lettura è sembrata il difetto: partiva a
 * 172 ms e tornava a 10.048 ms, tagliata di netto dal recinto da dieci
 * secondi del ponte. Ci ho scritto sopra un giro di richiami che
 * bussava finché il Filesystem non rispondeva, e funzionava.
 *
 * Non era sua la colpa. Capacitor esegue i metodi di **tutti** i plugin
 * su un thread solo, e il ponte ADB lo teneva occupato per dieci
 * secondi a ogni avvio: questa lettura stava semplicemente in coda
 * dietro di lui (la storia intera sta su `TalosFilaPonte`).
 *
 * Tolto il tappo vero, misurato sul telefono dell'owner: **12 ms**, con
 * la chiamata secca. Il giro di richiami è stato rimosso — un rimedio al
 * sintomo che sopravvive alla sua causa non è una difesa, è un posto
 * dove il prossimo blocco si nasconde invece di farsi vedere.
 */
export async function leggiGiornale(): Promise<string | null> {
    try {
        const { Filesystem, Directory, Encoding } = await import('@capacitor/filesystem')
        const file = await Filesystem.readFile({
            path: MIGRATION_FILE, directory: Directory.Data, encoding: Encoding.UTF8,
        })
        return typeof file.data === 'string' ? file.data : ''
    } catch (errore) {
        if (fileNonTrovato(errore)) return null
        throw errore
    }
}

/**
 * Toglie di mezzo un giornale che non si può né importare né buttare: il
 * database è in uso e qualche sua riga non c'è. Cambia nome, non contenuto,
 * perché può essere l'unica copia; e la barra, che si ferma finché il giornale
 * c'è, non resta ferma per sempre.
 *
 * ⛔ Sono chat, a volte in chiaro: la cartella è esclusa dalle copie di Android
 * (`backup_rules.xml`, `data_extraction_rules.xml`), che non accettano nomi con
 * l'asterisco. Nessuno le cancella da solo: la Diagnostica dice che ci sono.
 */
export async function mettiDaParteIlGiornale(): Promise<void> {
    const { Filesystem, Directory } = await import('@capacitor/filesystem')
    // Se la cartella c'è già Android lo dà come errore. Se manca davvero, fallisce il `rename`.
    await Filesystem.mkdir({ path: KEPT_FOLDER, directory: Directory.Data, recursive: true }).catch(() => {})
    await Filesystem.rename({
        from: MIGRATION_FILE, to: `${KEPT_FOLDER}/${Date.now()}.json`,
        directory: Directory.Data, toDirectory: Directory.Data,
    })
}

/** Quando è stata messa da parte l'ultima copia, o `null` se non ce n'è nessuna. */
export async function ultimaCopiaDaParte(): Promise<Date | null> {
    try {
        const { Filesystem, Directory } = await import('@capacitor/filesystem')
        const { files } = await Filesystem.readdir({ path: KEPT_FOLDER, directory: Directory.Data })
        const quando = Math.max(...files.map(({ name }) => Number.parseInt(name, 10)).filter(Number.isFinite))
        return Number.isFinite(quando) ? new Date(quando) : null
    } catch (errore) {
        if (fileNonTrovato(errore)) return null
        throw errore
    }
}
