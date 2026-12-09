import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * ⭐⭐⭐ 0.1.52, riga 282, cura 2 — LA CPU TORNA A MAPPARE IL FILE.
 *
 * ## Il fatto
 *
 * Un'apertura CPU (`gpuLayers = 0`, nessun bersaglio nominato) lasciava
 * `model_params.devices = nullptr`. Con la lista nulla llama.cpp aggiunge da sé
 * ogni GPU registrata (`third_party/llama.cpp/src/llama.cpp:221-285`), anche con
 * zero strati — e sul Pad c'è OpenCL. Poi `src/llama-model.cpp:1576-1585`: in
 * AUTO basta UN dispositivo con `caps.mmap_support == false` per spegnere mmap,
 * e OpenCL lo dichiara falso (`ggml-opencl.cpp:14211`). Risultato: ogni apertura
 * CPU leggeva il file intero in RAM anonima (`load_mode = none`), il doppio della
 * memoria al picco, e un OOM su Qwen3-4B.
 *
 * ## La cura, e perché nel risolutore del bersaglio
 *
 * Con zero strati e nessun nome, il risolutore nomina la CPU per esteso:
 * `devices = [nullptr]`, la lista vuota terminata che llama.cpp legge in
 * `src/llama.cpp:181` («per ogni dispositivo fino al nullptr»). Nessuna GPU entra
 * nel modello, AUTO resta mmap. È la stessa forma che il ramo `none`/`cpu`
 * usava già: un'apertura CPU chiesta per nome e una dedotta dai numeri diventano
 * la stessa apertura.
 *
 * ## ⛔ Perché questa prova legge il C++
 *
 * Il nativo non si compila in Vitest. Ciò che si difende è una POSIZIONE e una
 * CONDIZIONE: la nomina esplicita della CPU vive nel risolutore, e scatta SOLO con
 * zero strati. Il verso contrario è quello che morde: un'apertura GPU
 * (`gpuLayers != 0`) senza nome deve restare «auto», cioè esattamente com'era.
 */
const jni = readFileSync(resolve(
    process.cwd(),
    'android/app/src/main/cpp/talos_llama_jni.cpp',
), 'utf8')

/** Il corpo di una funzione C++, dalla firma alla graffa che la chiude. */
function corpoDi(firma: string): string {
    const inizio = jni.indexOf(firma)
    expect(inizio, `manca ${firma}`).toBeGreaterThanOrEqual(0)
    const apertura = jni.indexOf('{', inizio)
    let profondita = 0
    for (let i = apertura; i < jni.length; i += 1) {
        if (jni[i] === '{') profondita += 1
        if (jni[i] === '}') {
            profondita -= 1
            if (profondita === 0) return jni.slice(inizio, i + 1)
        }
    }
    throw new Error(`graffa non chiusa per ${firma}`)
}

/** Il ramo «nessuna richiesta», cioè il blocco dopo il test dei due nomi vuoti. */
function ramoSenzaNomi(): string {
    const corpo = corpoDi('static bool talos_risolvi_bersaglio(')
    const test = corpo.indexOf('if (backend.empty() && dispositivo.empty())')
    expect(test, 'il ramo «nessuna richiesta» deve esistere').toBeGreaterThanOrEqual(0)
    const apertura = corpo.indexOf('{', test)
    let profondita = 0
    for (let i = apertura; i < corpo.length; i += 1) {
        if (corpo[i] === '{') profondita += 1
        if (corpo[i] === '}') {
            profondita -= 1
            if (profondita === 0) return corpo.slice(test, i + 1)
        }
    }
    throw new Error('ramo non chiuso')
}

describe('cura 2 — con zero strati la CPU si nomina e mmap resta acceso', () => {
    it('MMAP-01 il risolutore riceve gli strati richiesti', () => {
        const corpo = corpoDi('static bool talos_risolvi_bersaglio(')
        const firma = corpo.slice(0, corpo.indexOf('{'))
        expect(firma).toMatch(/\bgpuLayers\b/)
        // E chi apre il modello glieli passa davvero: quelli dell'apertura.
        expect(jni).toMatch(/talos_risolvi_bersaglio\(backendRichiesto,\s*deviceRichiesto,\s*gpuLayers,/)
    })

    it('MMAP-02 senza nomi e con zero strati: devices = [nullptr] e bersaglio «none»', () => {
        const ramo = ramoSenzaNomi()
        const cpu = ramo.match(/if \(gpuLayers == 0\) \{([\s\S]*?)\}/)
        expect(cpu, 'manca il ramo a zero strati').not.toBeNull()
        expect(cpu![1]).toContain('dispositivi.push_back(nullptr);')
        expect(cpu![1]).toContain('scelto = "none";')
        expect(cpu![1]).toContain('return true;')
    })

    it('MMAP-03 AL CONTRARIO: con strati sulla GPU e nessun nome resta «auto», lista vuota', () => {
        const ramo = ramoSenzaNomi()
        // Dopo il ramo a zero strati, il predefinito di sempre: «auto», nessun push.
        const dopoCpu = ramo.slice(ramo.indexOf('if (gpuLayers == 0)'))
        const resto = dopoCpu.slice(dopoCpu.indexOf('}') + 1)
        expect(resto).toContain('scelto = "auto";')
        expect(resto).not.toContain('push_back')
        // Il ramo CPU deve dipendere SOLO da zero strati: `-1` (tutti) o un
        // numero positivo non devono mai entrarci.
        expect(ramo).not.toMatch(/gpuLayers\s*<=\s*0/)
        expect(ramo).not.toMatch(/gpuLayers\s*!=\s*-1/)
    })

    it('MMAP-04 i rami che NOMINANO un bersaglio non leggono gli strati: OpenCL e HTP restano come erano', () => {
        const corpo = corpoDi('static bool talos_risolvi_bersaglio(')
        const dopoSenzaNomi = corpo.slice(corpo.indexOf(ramoSenzaNomi()) + ramoSenzaNomi().length)
        expect(dopoSenzaNomi).not.toMatch(/\bgpuLayers\b/)
    })

    it('MMAP-05 la lista viene passata al motore quando non è vuota, anche se porta solo nullptr', () => {
        // `[nullptr]` non è vuota: `model_params.devices = dispositivi.data()`
        // scatta e llama.cpp legge la lista terminata invece di riempirla da sé.
        expect(jni).toMatch(/if \(!dispositivi\.empty\(\)\) \{\s*model_params\.devices = dispositivi\.data\(\);/)
        // E la sessione continua a dire «nessun bersaglio vero» per la CPU.
        expect(jni).toContain('bool haBersaglioEffettivo = !dispositivi.empty() && dispositivi.front() != nullptr;')
    })
})
