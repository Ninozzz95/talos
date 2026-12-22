import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * ⛔⛔ F-18 (audit 11/12, righe 41 e 69) — «CONDIVIDI» NON PUÒ FAR USCIRE UN FILE
 * PRIVATO DELL'APP.
 *
 * ## Il fatto
 *
 * `file_paths.xml` dichiarava `<files-path path="." />`: la radice del
 * `FileProvider` era tutta `filesDir`. E il confine nativo di `condividiFile`
 * era la stessa `filesDir`. Sotto `filesDir` non c'è solo la Libreria: c'è la
 * chiave RSA del ponte adb (`ponte-adb/.android/adbkey`) e lo stato dei
 * plugin. Un percorso relativo che ci puntasse passava il controllo e
 * diventava un `content://` concesso a un'altra app.
 *
 * ## La cura, su due livelli che non possono divergere
 *
 * 1. Il `FileProvider` espone di `filesDir` SOLO `talos-vault/files/`, la
 *    cartella vera della Libreria (`attachmentFileStore.ts`, `PRIVATE_PREFIX`).
 *    Anche il plugin Share di Capacitor, che crea URI col nostro stesso
 *    provider, non può più arrivare altrove in `filesDir`.
 * 2. `condividiFile` chiede a `fileDellaLibreria` (pura, provata su JVM in
 *    `TalosFileCondivisibileTest.kt`) e, prima di `getUriForFile`, a
 *    `condivisibile`: il file da mandare deve stare nella Libreria o fra le
 *    copie col nome vero (`cacheDir/talos-condivisi/`), dopo il confronto
 *    canonico.
 *
 * ## ⛔ Perché questa prova legge l'XML e il Kotlin
 *
 * Il nativo non si compila in Vitest. Ciò che si difende qui è la POSIZIONE:
 * la riga `files-path` stretta, e le due guardie dentro `condividiFile` PRIMA
 * della fabbrica dell'URI. La logica dei percorsi la prova il test JVM.
 */
const radice = process.cwd()
const xml = readFileSync(resolve(radice, 'android/app/src/main/res/xml/file_paths.xml'), 'utf8')
const plugin = readFileSync(resolve(radice, 'android/app/src/main/java/ai/talos/agent/TalosDevicePlugin.kt'), 'utf8')
const puro = readFileSync(resolve(radice, 'android/app/src/main/java/ai/talos/agent/TalosFileCondivisibile.kt'), 'utf8')
const archivio = readFileSync(resolve(radice, 'src/services/attachmentFileStore.ts'), 'utf8')

/** Le righe vere dell'XML, senza i commenti (che citano apposta la forma vecchia). */
const elementi = xml.replace(/<!--[\s\S]*?-->/g, '')

/** Il corpo di `condividiFile`, dalla firma alla funzione dopo. */
function corpoDi(sorgente: string, nome: string): string {
    const inizio = sorgente.indexOf(`fun ${nome}(`)
    expect(inizio, `${nome} non trovata`).toBeGreaterThan(-1)
    const dopo = sorgente.indexOf('@PluginMethod', inizio)
    return sorgente.slice(inizio, dopo === -1 ? undefined : dopo)
}

describe('F-18 — la condivisione dei file resta nella Libreria', () => {
    it('il FileProvider non espone più tutta filesDir', () => {
        const filesPath = [...elementi.matchAll(/<files-path\b[^>]*>/g)].map((m) => m[0])
        expect(filesPath).toHaveLength(1)
        expect(filesPath[0]).toMatch(/path="talos-vault\/files\/"/)
        expect(elementi).not.toMatch(/<files-path\b[^>]*path="\.\/?"/)
        expect(elementi).not.toMatch(/<root-path\b/)
    })

    it('la cartella dichiarata è la stessa che la Libreria usa davvero', () => {
        expect(archivio).toMatch(/const PRIVATE_PREFIX = 'talos-vault\/files\/'/)
        expect(puro).toMatch(/internal const val CARTELLA_LIBRERIA = "talos-vault\/files"/)
        expect(puro).toMatch(/internal const val CARTELLA_COPIE_CONDIVISE = "talos-condivisi"/)
    })

    it('condividiFile risolve il percorso con fileDellaLibreria, non contro filesDir', () => {
        const corpo = corpoDi(plugin, 'condividiFile')
        expect(corpo).toMatch(/fileDellaLibreria\(context\.filesDir, percorso\)/)
        expect(corpo).not.toMatch(/val radice = context\.filesDir/)
    })

    it('la copia col nome vero va nella cartella che la guardia conosce', () => {
        const corpo = corpoDi(plugin, 'condividiFile')
        expect(corpo).toMatch(/java\.io\.File\(context\.cacheDir, CARTELLA_COPIE_CONDIVISE\)/)
    })

    it('la guardia finale sta PRIMA della fabbrica del content://', () => {
        const corpo = corpoDi(plugin, 'condividiFile')
        const guardia = corpo.indexOf('condivisibile(context.filesDir, context.cacheDir, daMandare)')
        const fabbrica = corpo.indexOf('FileProvider.getUriForFile(')
        expect(guardia).toBeGreaterThan(-1)
        expect(fabbrica).toBeGreaterThan(guardia)
    })

    it('il confronto è canonico e col separatore finale', () => {
        expect(puro).toMatch(/canonicalPath/)
        expect(puro).toMatch(/\+ File\.separator/)
    })
})
