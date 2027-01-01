/**
 * I nomi che un file della Libreria ha mentre un ripristino lo rimette a posto,
 * e che cosa fare di quelli rimasti quando il ripristino si è fermato a metà.
 *
 * `.ripristino.parte` = si sta ancora scrivendo: può essere mezzo.
 * `.ripristino`       = è intero, e aspetta di prendere il posto del file.
 */
export const RIPRISTINO_INTERO = '.ripristino'
export const RIPRISTINO_PARTE = '.ripristino.parte'

const CARTELLA = 'talos-vault/files'

/*
 * ⛔ Uno scrive, e nessun altro tocca i suoi provvisori.
 *
 * `siScrive` vale in questa finestra: chi esce dalla schermata e ci rientra non
 * può avviare un secondo ripristino. La Web Lock vale fra le finestre: la barra
 * è una seconda WebView sullo stesso disco, e può controllare la Libreria.
 * Se la finestra muore, il browser la toglie da solo (come in
 * `lib/chat/parzialeDelGiro.ts`). Una WebView prima della 69 ha solo `siScrive`.
 */
const SERRATURA = 'talos-restore'
const serrature = (): LockManager | undefined => (typeof navigator === 'undefined' ? undefined : navigator.locks)
let siScrive = false

/** Il recupero di un'altra finestra tiene la serratura un attimo: si riprova per tre secondi, poi è un ripristino. */
const PROVE = 15
const PAUSA_MS = 200

async function conLaSerratura<T>(serratura: LockManager, scrivi: () => Promise<T>, occupato: () => Error): Promise<T> {
    for (let prova = 1; ; prova += 1) {
        const esito = await serratura.request(SERRATURA, { ifAvailable: true },
            async (presa) => presa ? { valore: await scrivi() } : null)
        if (esito) return esito.valore
        if (prova === PROVE) throw occupato()
        await new Promise((riprova) => setTimeout(riprova, PAUSA_MS))
    }
}

/** Tiene il blocco finché `scrivi` è finito, riuscito o no. Se un altro ripristino scrive già, `occupato`. */
export async function talosMentreSiRipristina<T>(scrivi: () => Promise<T>, occupato: () => Error): Promise<T> {
    if (siScrive) throw occupato()
    siScrive = true
    try {
        const presi = serrature()
        return await (presi ? conLaSerratura(presi, scrivi, occupato) : scrivi())
    } finally {
        siScrive = false
    }
}

/** Fa `gesto` solo se nessuno sta ripristinando, qui o in un'altra finestra. */
async function seNessunoRipristina(gesto: () => Promise<void>): Promise<void> {
    if (siScrive) return
    const presi = serrature()
    if (!presi) return gesto()
    await presi.request(SERRATURA, { ifAvailable: true }, async (presa) => { if (presa) await gesto() })
}

/**
 * Un `.ripristino` senza il suo file è l'unica copia rimasta: torna al suo
 * posto, ma solo se una riga del database possiede quel percorso. Senza riga il
 * file l'ha tolto la persona, e non deve ricomparire. Se il file c'è, il resto
 * si toglie. Mezzo resto non si usa mai.
 *
 * `posseduti` si legge prima di toccare il disco: se il database non risponde
 * non si sa di chi sono, e non si tocca niente. Con `solo` si guarda soltanto
 * il provvisorio di quel file.
 *
 * ⛔ Non solleva: chi apre il ripristino non deve restare fuori per un resto.
 */
export async function talosRecuperaRipristinoInterrotto(
    posseduti: () => Promise<ReadonlySet<string>>,
    solo?: string,
): Promise<void> {
    try {
        await seNessunoRipristina(async () => {
            const diQualcuno = await posseduti()
            const { Directory, Filesystem } = await import('@capacitor/filesystem')
            const { files } = await Filesystem.readdir({ path: CARTELLA, directory: Directory.Data })
            const nomi = new Set(files.map((file) => file.name))
            for (const nome of nomi) {
                const intero = nome.endsWith(RIPRISTINO_INTERO)
                if (!intero && !nome.endsWith(RIPRISTINO_PARTE)) continue
                const path = `${CARTELLA}/${nome}`
                if (solo !== undefined && path !== `${solo}${RIPRISTINO_INTERO}`) continue
                // Un ripristino partito adesso, dove le Web Lock non ci sono: da qui in poi il disco è suo.
                if (siScrive) return
                const file = nome.slice(0, -RIPRISTINO_INTERO.length)
                const gesto = intero && !nomi.has(file) && diQualcuno.has(`${CARTELLA}/${file}`)
                    ? Filesystem.rename({
                        from: path, to: `${CARTELLA}/${file}`, directory: Directory.Data, toDirectory: Directory.Data,
                    })
                    : Filesystem.deleteFile({ path, directory: Directory.Data })
                await gesto.catch(() => undefined)
            }
        })
    } catch { /* la cartella non c'è ancora, o non si legge: niente da recuperare */ }
}

/**
 * La persona toglie un file: anche i suoi provvisori, o l'ultimo tornerebbe col
 * nome vero. Mentre un ripristino scrive sono suoi: li finisce lui, e se muore
 * lì il recupero li toglie, perché nessuna riga li possiede più.
 */
export async function talosTogliProvvisori(
    fileStore: { deletePrivate(privateUri: string): Promise<unknown> },
    privateUri: string,
): Promise<void> {
    await seNessunoRipristina(async () => {
        for (const resto of [RIPRISTINO_INTERO, RIPRISTINO_PARTE]) {
            await fileStore.deletePrivate(`${privateUri}${resto}`).catch(() => undefined)
        }
    }).catch(() => undefined)
}
