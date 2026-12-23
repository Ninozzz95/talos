// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { TALOS_NATIVE_COMPONENTS } from '@/lib/legal/nativeComponents'
import { TALOS_EN_MESSAGES } from '@/i18n/locales/en'
import { TALOS_IT_MESSAGES } from '@/i18n/locales/it'
import { TALOS_MODELLO_NEMOTRON } from '@/lib/voice/modelloNemotron'
import type { TalosAsrLocalePonte } from '@/services/dictationLocale'

/**
 * Funzione 029 (owner 18/12/2026) — il lato nativo del testo dal vivo, controllato senza Gradle: la build e il telefono
 * non si possono usare in questo giro, quindi si legge il Kotlin come testo e si controlla che dica le stesse cose del JS.
 * Ciò che resta NON controllato (compilazione, R8, il riconoscitore vero sul telefono) è scritto nel rapporto.
 */
const radice = resolve(__dirname, '../../../android/app')
const plugin = readFileSync(resolve(radice, 'src/main/java/ai/talos/agent/TalosAsrLocalePlugin.kt'), 'utf8')
const vivo = readFileSync(resolve(radice, 'src/main/java/ai/talos/agent/TalosAsrDalVivo.kt'), 'utf8')
const gradle = readFileSync(resolve(radice, 'build.gradle'), 'utf8')
const proguard = readFileSync(resolve(radice, 'proguard-rules.pro'), 'utf8')
const scheda = readFileSync(resolve(radice, 'src/main/jniLibs/PROVENIENZA-ASR.md'), 'utf8')

/** The five methods the JS bridge declares as optional; the type keeps the list honest if one is renamed in TS. */
const METODI = ['statoDalVivo', 'installaDalVivo', 'ascoltaDalVivo', 'fermaDalVivo', 'rimuoviDalVivo'] as const satisfies ReadonlyArray<keyof TalosAsrLocalePonte>

function costante(nome: string): string {
    const m = new RegExp(`const val ${nome} =\\s*"?([^"\\n]+)"?`, 'u').exec(vivo)
    expect(m, nome).not.toBeNull()
    return m![1]!.trim()
}

/** The body of one Kotlin function, up to the next `@PluginMethod` or private helper. */
function corpo(nome: string): string {
    const inizio = plugin.indexOf(`fun ${nome}(`)
    expect(inizio, nome).toBeGreaterThan(-1)
    const fine = plugin.slice(inizio + 1).search(/\n {4}(@PluginMethod|private fun |override fun |companion object)/u)
    return plugin.slice(inizio, fine < 0 ? undefined : inizio + 1 + fine)
}

describe('029 — il testo dal vivo dal lato nativo', () => {
    it('DV-N-01: i cinque metodi del ponte esistono nel plugin, pubblici, con la firma di Capacitor', () => {
        for (const nome of METODI) {
            expect(plugin, nome).toMatch(new RegExp(`@PluginMethod\\s*\\n\\s*fun ${nome}\\(call: PluginCall\\)`, 'u'))
        }
    })

    it('DV-N-02: le risposte e gli eventi hanno i nomi che il JS legge', () => {
        expect(corpo('statoDalVivo')).toMatch(/put\("file"[\s\S]*put\("sigilli"[\s\S]*put\("caricato"/u)
        expect(corpo('installaDalVivo')).toContain('"talosAsrDalVivoScarico"')
        for (const campo of ['"fase"', '"fatti"', '"totali"']) expect(corpo('installaDalVivo'), campo).toContain(campo)
        expect(corpo('ascoltaDalVivo')).toContain('put("campionamento"')
        expect(corpo('ascoltaDalVivo')).toContain('"talosAsrLivello"')
        for (const campo of ['"testo"', '"audioMs"', '"attesaMs"']) expect(corpo('fermaDalVivo'), campo).toContain(campo)
        expect(corpo('rimuoviDalVivo')).toContain('put("tolti"')
        expect(plugin).toContain('notifyListeners("talosAsrDalVivo", JSObject().put("text"')
    })

    it('DV-N-03: archivio e quattro file fissati nel Kotlin uguali a quelli del JS, e il nativo rifiuta una fonte diversa', () => {
        const a = TALOS_MODELLO_NEMOTRON.archivio
        expect(costante('BYTE_ARCHIVIO').replace(/_|L$/gu, '')).toBe(String(a.byte))
        expect(costante('SHA256_ARCHIVIO')).toBe(a.sha256)
        expect(vivo).toContain(`"${a.indirizzo.replace(`/${a.nome}`, '')}/`)
        expect(vivo).toContain(a.nome)
        const attesi = [...vivo.matchAll(/FileAtteso\("([^"]+)", ([\d_]+)L, "([0-9a-f]{64})"\)/gu)]
            .map((m) => ({ nome: m[1]!, byte: Number(m[2]!.replace(/_/gu, '')), sha256: m[3]! }))
        expect(attesi).toEqual(TALOS_MODELLO_NEMOTRON.file.map((f) => ({ nome: f.nome, byte: f.byte, sha256: f.sha256 })))
        // la fonte che arriva dal JS deve coincidere con quella fissata, altrimenti rifiuto prima di scaricare
        expect(corpo('installaDalVivo')).toMatch(/if \(!TalosAsrDalVivo\.stessaFonte\([\s\S]*?CODICE_FONTE/u)
        expect(vivo).toMatch(/fun stessaFonte\([\s\S]*?indirizzo == INDIRIZZO && byte == BYTE_ARCHIVIO && sha256 == SHA256_ARCHIVIO && file == FILE/u)
    })

    it('DV-N-04: il riconoscitore è l OnlineRecognizer con italiano forzato, 128 feature, senza fine automatica', () => {
        expect(costante('LINGUA')).toBe(TALOS_MODELLO_NEMOTRON.lingua)
        expect(corpo('ascoltaDalVivo')).toMatch(/getString\("lingua"\) != TalosAsrDalVivo\.LINGUA[\s\S]{0,120}CODICE_FONTE/u)
        expect(plugin).toMatch(/OnlineRecognizer\([^)]*config = TalosAsrDalVivo\.configurazione\(/u)
        expect(plugin).toMatch(/createStream\(\)\.apply \{ setOption\("language", TalosAsrDalVivo\.LINGUA\) \}/u)
        expect(costante('DIMENSIONE_FEATURE')).toBe('128')
        expect(vivo).toContain('featureDim = DIMENSIONE_FEATURE')
        expect(vivo).toContain('enableEndpoint = false')
        expect(vivo).toMatch(/OnlineTransducerModelConfig\([\s\S]*encoder\.int8\.onnx[\s\S]*decoder\.int8\.onnx[\s\S]*joiner\.int8\.onnx/u)
    })

    it('DV-N-05: lo scarico controlla peso e impronta e cancella ciò che non torna; i file si sigillano solo dopo', () => {
        expect(vivo).toMatch(/MessageDigest\.getInstance\("SHA-256"\)/u)
        expect(vivo).toMatch(/!= BYTE_ARCHIVIO \|\| [\s\S]{0,80}!= SHA256_ARCHIVIO/u)
        expect(vivo).toContain('TarArchiveInputStream(IngressoLimitato(BZip2CompressorInputStream(') // capped since DV-N-08
        const sigillo = vivo.indexOf('TalosModelSeal.seal(')
        const verifica = vivo.indexOf('"verifica"')
        expect(verifica).toBeGreaterThan(-1)
        expect(sigillo).toBeGreaterThan(verifica)
    })

    it('DV-N-06: build, R8 e provenienza dichiarano ciò che il nativo usa', () => {
        expect(gradle).toMatch(/implementation "org\.apache\.commons:commons-compress:1\.27\.1"/u)
        for (const pacco of ['org.tukaani.xz', 'com.github.luben.zstd', 'org.brotli.dec']) expect(proguard, pacco).toContain(`-dontwarn ${pacco}.**`)
        expect(proguard).toContain('-keep class com.k2fsa.sherpa.onnx.** { *; }')
        for (const kt of ['OnlineRecognizer.kt', 'OnlineStream.kt']) {
            expect(scheda, kt).toMatch(new RegExp(`^\\|\\s*\`kotlin/${kt.replace('.', '\\.')}\`\\s*\\|\\s*\\d+\\s*\\|\\s*\`[0-9a-f]{64}\`\\s*\\|$`, 'mu'))
        }
        expect(scheda).toContain(TALOS_MODELLO_NEMOTRON.archivio.sha256)
    })

    it('DV-N-07: le Note legali nominano il modello con la sua licenza, in inglese e in italiano', () => {
        const voce = TALOS_NATIVE_COMPONENTS.find((c) => c.name.includes('Nemotron'))
        expect(voce?.license).toBe(TALOS_MODELLO_NEMOTRON.licenza)
        expect(voce?.noteKey).toBe('legal.nativeNotes.nemotron')
        const en = (TALOS_EN_MESSAGES as any).legal.nativeNotes.nemotron as string
        const it = (TALOS_IT_MESSAGES as any).legal.nativeNotes.nemotron as string
        expect(en).toMatch(/Live text/u)
        expect(it).toMatch(/testo dal vivo/u)
    })

    /** The body of one function in TalosAsrDalVivo.kt, up to the next member at the same depth. */
    function corpoVivo(nome: string): string {
        const inizio = vivo.search(new RegExp(`\\n {4}(private )?fun ${nome}\\(`, 'u'))
        expect(inizio, nome).toBeGreaterThan(-1)
        const fine = vivo.slice(inizio + 1).search(/\n {4}(\/\*\*|(private |internal )?(fun|val|const val|class) )/u)
        return vivo.slice(inizio, fine < 0 ? undefined : inizio + 1 + fine)
    }

    it('DV-N-08 (giudice 12:12, a): l estrazione prende solo i 4 nomi interi, rifiuta nomi e voci pericolose, scrive a parte e rinomina, ha un tetto', () => {
        const a = TALOS_MODELLO_NEMOTRON.archivio
        // the four names are compared as the WHOLE entry name: «<archive folder>/<file>», never the part after the last slash
        expect(costante('CARTELLA_ARCHIVIO')).toBe(a.nome.replace(/\.tar\.bz2$/u, ''))
        const estrai = corpoVivo('estrai')
        expect(estrai).not.toContain('substringAfterLast')
        expect(estrai).toMatch(/FILE\.associateBy \{ "\$CARTELLA_ARCHIVIO\/\$\{it\.nome\}" \}/u)
        expect(estrai).toMatch(/attesi\[voce\.name\]/u)
        // every entry's name is checked BEFORE anything else, the skipped ones too
        const controlloNome = estrai.search(/if \(!nomeSicuro\(voce\.name\)\) throw Rifiuto\(CODICE_IMPRONTA/u)
        expect(controlloNome).toBeGreaterThan(-1)
        expect(controlloNome).toBeLessThan(estrai.indexOf('attesi[voce.name]'))
        const sicuro = corpoVivo('nomeSicuro')
        for (const pezzo of ['".."', "startsWith('/')", "'\\\\'", 'Regex("^[A-Za-z]:")', 'isEmpty()']) expect(sicuro, pezzo).toContain(pezzo)
        // links and anything that is not a plain file or a folder stop the whole archive
        expect(estrai).toMatch(/if \(voce\.isSymbolicLink \|\| voce\.isLink\) throw Rifiuto\(CODICE_IMPRONTA/u)
        expect(estrai).toMatch(/if \(!voce\.isFile && !voce\.isDirectory\) throw Rifiuto\(CODICE_IMPRONTA/u)
        expect(estrai).toMatch(/if \(voce\.size != atteso\.byte\) throw Rifiuto\(CODICE_IMPRONTA/u)
        // written to «.part» while hashing, checked, then moved atomically
        expect(estrai).toMatch(/val temporaneo = File\(cartella, "\$\{atteso\.nome\}\.part"\)/u)
        expect(estrai).toMatch(/conto\.update\(tampone, 0, letti\)/u)
        expect(estrai).toMatch(/!= atteso\.byte \|\| [^\n]*!= atteso\.sha256\) throw Rifiuto\(CODICE_IMPRONTA/u)
        expect(estrai).toMatch(/Files\.move\(temporaneo\.toPath\(\), File\(cartella, atteso\.nome\)\.toPath\(\), StandardCopyOption\.ATOMIC_MOVE\)/u)
        // a cap on everything the decompressor gives out, skipped entries included
        expect(estrai).toMatch(/TarArchiveInputStream\(IngressoLimitato\(BZip2CompressorInputStream\(/u)
        const tetto = Number(costante('TETTO_ESTRATTO').replace(/_|L$/gu, ''))
        const file = TALOS_MODELLO_NEMOTRON.file.reduce((s, f) => s + f.byte, 0)
        expect(tetto).toBeGreaterThan(file)
        expect(tetto).toBeLessThan(file + 256 * 1024 * 1024)
        expect(vivo).toMatch(/class IngressoLimitato\([\s\S]*?if \(letti > tetto\) throw Rifiuto\(CODICE_IMPRONTA/u)
    })

    it('DV-N-09 (giudice 12:12, b): solo https, redirezioni solo verso host fissati, ripresa con controllo o da zero, spazio prima di scaricare', () => {
        expect(costante('INDIRIZZO')).toMatch(/^https:\/\/github\.com\//u)
        // OkHttp never follows a redirect by itself: the loop does, one hop at a time, checking scheme and host
        const cliente = corpoVivo('cliente')
        expect(cliente).toContain('.followRedirects(false)')
        expect(cliente).toContain('.followSslRedirects(false)')
        expect(vivo).not.toContain('followRedirects(true)')
        expect(vivo).toMatch(/val HOST_AMMESSI = setOf\("github\.com", "release-assets\.githubusercontent\.com", "objects\.githubusercontent\.com"\)/u)
        const apri = corpoVivo('apri')
        expect(apri).toMatch(/if \(!indirizzo\.isHttps \|\| indirizzo\.host !in HOST_AMMESSI\) throw Rifiuto\(CODICE_FONTE/u)
        expect(apri).toMatch(/risposta\.isRedirect[\s\S]*header\("Location"\)[\s\S]*indirizzo\.resolve\(/u)
        expect(apri).toMatch(/repeat\(PASSI_MASSIMI\)/u)
        // resume: Range from what is already there, a 206 only if Content-Range is exactly ours, a 200 restarts from zero
        const scarica = corpoVivo('scarica')
        expect(scarica).toMatch(/header\("Range", "bytes=\$gia-"\)/u)
        expect(scarica).toMatch(/header\("Content-Range"\) == "bytes \$gia-\$\{BYTE_ARCHIVIO - 1\}\/\$BYTE_ARCHIVIO"/u)
        expect(scarica).toMatch(/code == 200[\s\S]{0,200}gia = 0L/u)
        expect(scarica).toMatch(/FileOutputStream\(destinazione, gia > 0\)/u)
        // the partial survives only a network failure; a wrong archive is deleted
        const installa = corpoVivo('installa')
        expect(installa).toMatch(/catch \(rifiuto: Rifiuto\) \{\s*parziale\.delete\(\)\s*throw rifiuto/u)
        expect(installa).not.toMatch(/finally \{[^}]*parziale\.delete\(\)/u)
        // free space BEFORE the download, net of what is already downloaded, with a code the page turns into words
        expect(installa).toMatch(/if \(radice\.usableSpace < SPAZIO_NECESSARIO - gia\) throw Rifiuto\(CODICE_SPAZIO/u)
        expect(installa.indexOf('CODICE_SPAZIO')).toBeLessThan(installa.indexOf('scarica('))
    })
})
