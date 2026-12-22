import { describe, expect, it } from 'vitest'
import {
    talosBrowseRowJudgement,
    talosEtaMinutes,
    talosFitsOnDisk,
    talosMemoryFit,
    talosPageWeightBands,
    talosPickVersion,
    talosReadableModelName,
    talosRepoIdFromPath,
    talosRepoVersions,
    talosTransferFailureKind,
} from '@/lib/models/localModelsPage'

/**
 * Bozzetto «Modelli locali e Hugging Face» 0.1.52, modo «Proposta»: TALOS sceglie la versione, ciò che non entra va
 * in fondo col perché. Queste sono le regole di quella scelta.
 */
const GB = 1024 ** 3
// 7,5 GB davvero liberi: 8 di memoria disponibile meno la soglia di Android.
const device = { availableRamBytes: 8 * GB, lowMemoryThresholdBytes: 0.5 * GB, freeStorageBytes: 20 * GB }
const v = (label: string, gb: number, incomplete = false) => ({ key: `m-${label}.gguf`, label, totalBytes: gb * GB, incomplete })

describe('la memoria, separata dal disco', () => {
    it('un file da 2 GB entra con margine; uno da 7 GB no', () => {
        expect(talosMemoryFit(2 * GB, device).tone).toBe('ok')
        expect(talosMemoryFit(7 * GB, device).tone).toBe('over')
    })

    it('il margine stretto è il verdetto dell’app, non una soglia nuova', () => {
        // 5,7 GB × 1,25 ≈ 7,1 GB di lavoro su 7,5 liberi: meno di 512 MB di margine.
        expect(talosMemoryFit(5.7 * GB, device).tone).toBe('tight')
    })

    it('un disco pieno NON fa dire «non entra in memoria»', () => {
        const pieno = { ...device, freeStorageBytes: 0.1 * GB }
        expect(talosMemoryFit(2 * GB, pieno).tone).toBe('ok')
        expect(talosFitsOnDisk(2 * GB, pieno)).toBe(false)
        expect(talosFitsOnDisk(2 * GB, device)).toBe(true)
    })

    it('senza misura non inventa: tono sconosciuto, rapporto nullo', () => {
        expect(talosMemoryFit(2 * GB, null)).toMatchObject({ tone: 'unknown', ratio: null })
        expect(talosFitsOnDisk(2 * GB, { ...device, freeStorageBytes: null })).toBeNull()
    })
})

describe('la versione per questo telefono', () => {
    const sets = [v('Q8_0', 4.3), v('Q2_K', 1.5), v('Q4_K_M', 2.5), v('F16', 3), v('Q6_K', 3.3)]

    it('dalla più piccola alla più grande', () => {
        expect(talosRepoVersions(sets, device).map((x) => x.label)).toEqual(['Q2_K', 'Q4_K_M', 'F16', 'Q6_K', 'Q8_0'])
    })

    it('la più grande che entra con margine, mai la precisione piena', () => {
        expect(talosPickVersion(talosRepoVersions(sets, device))?.label).toBe('Q8_0')
        const piccolo = { ...device, availableRamBytes: 5 * GB }
        // 4,5 liberi: Q6_K (3,3 → 4,1) ha poco margine, Q4_K_M (2,5 → 3,1) entra; F16 (3 → 3,75) non conta.
        expect(talosPickVersion(talosRepoVersions(sets, piccolo))?.label).toBe('Q4_K_M')
    })

    it('se nessuna entra con margine, la più grande con poco margine', () => {
        const stretto = { ...device, availableRamBytes: 3.2 * GB, lowMemoryThresholdBytes: 0 }
        // 3,2 liberi: Q2_K (1,5 → 1,875) ok… quindi la si toglie per provare il ripiego.
        const versioni = talosRepoVersions([v('Q4_K_M', 2.3), v('Q5_K_M', 2.8)], stretto)
        expect(versioni.map((x) => x.fit.tone)).toEqual(['tight', 'over'])
        expect(talosPickVersion(versioni)?.label).toBe('Q4_K_M')
    })

    it('nessuna versione entra: nessuna scelta', () => {
        const minuscolo = { ...device, availableRamBytes: 1 * GB }
        expect(talosPickVersion(talosRepoVersions(sets, minuscolo))).toBeNull()
    })

    it('una versione a cui mancano pezzi non entra, comunque pesi', () => {
        const [rotta] = talosRepoVersions([v('Q2_K', 0.5, true)], device)
        expect(rotta!.fit.tone).toBe('over')
        expect(talosPickVersion([rotta!])).toBeNull()
    })
})

describe('la riga del Hub dice quello che dirà la sua pagina', () => {
    // Qwen/Qwen3-0.6B-GGUF: una sola versione, Q8_0 da circa 640 MB; nessuna Q4, quindi browseVariant nullo.
    const QWEN06 = 'Qwen/Qwen3-0.6B-GGUF'
    const soloQ8 = (sizeBytes: number | null, parameters: number | null = null) => ({
        id: QWEN06, browseVariant: null, gguf: parameters === null ? null : { parameters },
        siblings: [{ path: 'Qwen3-0.6B-Q8_0.gguf', sizeBytes, sha256: null }, { path: 'README.md', sizeBytes: null, sha256: null }],
    })

    it('⛔ revisore 09/12: solo Q8_0 da 640 MB entra, come la Q8_0 che la pagina sceglie', () => {
        const riga = talosBrowseRowJudgement(soloQ8(639_446_688), device)
        const pagina = talosPickVersion(talosRepoVersions([v('Q8_0', 639_446_688 / GB)], device))
        expect(pagina?.label).toBe('Q8_0')
        expect(riga.verdict).toBe('fits')
        expect(riga.version?.label).toBe(pagina?.label)
    })

    it('senza i byte dal Hub la misura si stima dai parametri, anche per una Q8', () => {
        expect(talosBrowseRowJudgement(soloQ8(null, 751_632_384), device).verdict).toBe('fits')
    })

    it('se la Q4 non entra ma una versione più piccola sì, la riga entra (la pagina sceglierebbe quella)', () => {
        const riga = {
            id: 'x/Big-GGUF', gguf: null,
            browseVariant: { quantisation: 'Q4_K_M', fileBytes: 9 * GB, workingBytes: 9 * GB * 1.25 },
            siblings: [{ path: 'Big-Q4_K_M.gguf', sizeBytes: 9 * GB, sha256: null }, { path: 'Big-Q2_K.gguf', sizeBytes: 4 * GB, sha256: null }],
        }
        expect(talosBrowseRowJudgement(riga, device)).toMatchObject({ verdict: 'fits', version: { label: 'Q2_K' } })
    })

    it('«non entra» solo se nessuna versione di misura nota entra; senza nessuna misura non si giudica', () => {
        expect(talosBrowseRowJudgement({ id: 'unsloth/Qwen3.8-27B-GGUF', browseVariant: null, siblings: [], gguf: null }, device).verdict).toBe('over')
        expect(talosBrowseRowJudgement({ id: 'someone/Flash-Next-GGUF', browseVariant: null, siblings: [], gguf: null }, device).verdict).toBe('unsized')
        // Né i byte né i parametri (nemmeno nel nome): nessuna misura, non «non entra».
        expect(talosBrowseRowJudgement({ ...soloQ8(null), id: 'x/Tiny-GGUF' }, device).verdict).toBe('unsized')
    })

    it('⛔ 0.1.54: un 27B in NVFP4 senza byte va fra «non entra», non fra «senza misura»', () => {
        const riga = (id: string, file: string) => ({
            id, browseVariant: null, gguf: null,
            siblings: [{ path: file, sizeBytes: null, sha256: null }, { path: 'mmproj-F16.gguf', sizeBytes: null, sha256: null }],
        })
        expect(talosBrowseRowJudgement(riga('cdiamond/Qwen3.8-27B-iMatrix-NVFP4-MTP-GGUF', 'Qwen3.8-27B-iMatrix-NVFP4-MTP.gguf'), device).verdict).toBe('over')
        expect(talosBrowseRowJudgement(riga('x/Big-27B-GGUF', 'Big-27B-MXFP4.gguf'), device).verdict).toBe('over')
        // Un formato che nessuna tabella conosce: nemmeno a 2 bit per peso 27 miliardi entrano in 7,5 GB.
        expect(talosBrowseRowJudgement(riga('x/Big-27B-GGUF', 'Big-27B-ZZ9.gguf'), device).verdict).toBe('over')
        // Un 1B ignoto a 2 bit entrerebbe, ma il limite basso non è una misura: resta senza misura.
        expect(talosBrowseRowJudgement(riga('x/Tiny-1B-GGUF', 'Tiny-1B-ZZ9.gguf'), device).verdict).toBe('unsized')
        // Un 1B in NVFP4 si stima e entra.
        expect(talosBrowseRowJudgement(riga('x/Tiny-1B-GGUF', 'Tiny-1B-NVFP4.gguf'), device).verdict).toBe('fits')
    })

    it('⛔ 0.1.54: la versione dice se i suoi byte sono veri o stimati (604 MB stimati contro 610 veri)', () => {
        expect(talosBrowseRowJudgement(soloQ8(639_446_688), device).version?.estimated).toBe(false)
        expect(talosBrowseRowJudgement(soloQ8(null, 596_049_920), device).version?.estimated).toBe(true)
        expect(talosBrowseRowJudgement({ id: 'x/Small-1B-GGUF', browseVariant: null, siblings: [], gguf: null }, device).version?.estimated).toBe(true)
    })

    it('un dispositivo non ancora misurato non sposta il modello', () => {
        expect(talosBrowseRowJudgement(soloQ8(639_446_688), null).verdict).toBe('fits')
    })
})

describe('i nomi', () => {
    it('dal file: il nome con la taglia, e la versione a parte', () => {
        expect(talosReadableModelName('/x/models/unsloth/Qwen3.5-2B-GGUF/main/Qwen3.5-2B-Q4_K_M.gguf'))
            .toEqual({ name: 'Qwen3.5 2B', quant: 'Q4_K_M' })
    })

    it('dal repository: senza l’editore e senza «GGUF»', () => {
        expect(talosReadableModelName('unsloth/Qwen3.5-4B-GGUF')).toEqual({ name: 'Qwen3.5 4B', quant: null })
    })

    it('il repository dal percorso; un file importato a mano non ne ha', () => {
        expect(talosRepoIdFromPath('/storage/emulated/0/Android/data/ai.talos.dev/files/models/unsloth/Qwen3.5-2B-GGUF/main/a.gguf'))
            .toBe('unsloth/Qwen3.5-2B-GGUF')
        expect(talosRepoIdFromPath('/storage/emulated/0/Android/data/ai.talos.dev/files/models/a.gguf')).toBeNull()
    })
})

describe('download e filtri', () => {
    it('lo spazio finito e la rete hanno due frasi diverse', () => {
        expect(talosTransferFailureKind('ENOSPC: no space left on device')).toBe('space')
        expect(talosTransferFailureKind('insufficient storage')).toBe('space')
        expect(talosTransferFailureKind('timeout')).toBe('net')
        expect(talosTransferFailureKind(null)).toBe('net')
    })

    it('«oltre 8 miliardi» copre le due fasce dell’app sopra gli 8', () => {
        expect(talosPageWeightBands('oltre-8')).toEqual(['8-16', 'oltre-16'])
        expect(talosPageWeightBands('1-4')).toEqual(['1-4'])
        expect(talosPageWeightBands('')).toEqual([])
    })

    it('i minuti che mancano dal ritmo visto, mai prima di due secondi', () => {
        expect(talosEtaMinutes(null, { bytes: 10, at: 5_000 }, 100)).toBeNull()
        expect(talosEtaMinutes({ bytes: 0, at: 0 }, { bytes: 10, at: 1_000 }, 100)).toBeNull()
        // 1 MB/s, mancano 120 MB: due minuti.
        expect(talosEtaMinutes({ bytes: 0, at: 0 }, { bytes: 10_000_000, at: 10_000 }, 130_000_000)).toBe(2)
    })
})
