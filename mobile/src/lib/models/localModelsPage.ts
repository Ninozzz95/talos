/**
 * Modelli locali e Hugging Face — le regole della pagina, fuori dai componenti.
 *
 * Il bozzetto approvato il 02/12/2026 (0.1.52, modo «Proposta») sceglie da sé la versione per il telefono e mette in
 * fondo, in grigio e col perché, ciò che non entra. Queste funzioni sono quella scelta, scritte una volta: la lista del
 * Hub, la pagina del repository e la riga dei miei modelli dicono così la stessa cosa dello stesso file.
 *
 * Il verdetto è quello dell'app (`talosEstimatedCapacity` → `talosFitBadge`), non le soglie dimostrative del bozzetto:
 * qui si chiede solo della MEMORIA, perché lo spazio su disco è una domanda separata che la pagina pone a parte («Servono
 * X di spazio, ne restano Y»), e mescolarle direbbe «non entra in memoria» di un modello che non entra nel disco.
 */
import { talosEstimatedCapacity, type TalosDeviceCapacity } from '@/lib/models/fit'
import { talosFitBadge, type TalosFitTone } from '@/lib/models/fitBadge'
import { talosNomeBreveDelProfilo } from '@/lib/models/nomeModelloUmano'
import { talosBrowseCapacitySize, type TalosBrowsableModel } from '@/lib/models/browseFilters'
import { talosParametersFromName, type TalosBrowseSibling } from '@/lib/models/browseVariant'
import { talosGroupGgufFiles } from '@/lib/models/ggufSet'
import { talosBitsPerWeight, talosQuantisationInName } from '@/lib/models/sizeFromName'

/** Quanto costa USARE un file rispetto a tenerlo: lo stesso 1,25 della pagina del repository di prima. */
export const TALOS_WORKING_FACTOR = 1.25

export type TalosLocalDevice = Pick<TalosDeviceCapacity, 'availableRamBytes' | 'lowMemoryThresholdBytes' | 'freeStorageBytes'>

export interface TalosMemoryFit {
    tone: TalosFitTone
    /** Quanto del disponibile occupa; oltre 1 sfora. `null` quando manca una misura. */
    ratio: number | null
    /** Memoria che chiede per girare. */
    needBytes: number | null
    /** Memoria che resta davvero (meno la soglia sotto cui Android chiude le app). */
    freeBytes: number | null
}

/** Entra in memoria? Solo memoria: il disco si chiede a parte con `talosFitsOnDisk`. */
export function talosMemoryFit(fileBytes: number | null, device: TalosLocalDevice | null | undefined): TalosMemoryFit {
    const working = fileBytes === null ? null : fileBytes * TALOS_WORKING_FACTOR
    const verdict = talosEstimatedCapacity({
        fileBytes,
        workingBytes: working,
        // Il disco fuori dal conto: qui la domanda è la memoria.
        device: device ? { ...device, freeStorageBytes: Number.MAX_SAFE_INTEGER } : null,
    })
    const badge = talosFitBadge(verdict)
    if (verdict.state === 'unknown') return { tone: 'unknown', ratio: null, needBytes: working, freeBytes: null }
    return { tone: badge.tone, ratio: badge.ratio, needBytes: verdict.needsBytes, freeBytes: verdict.availableBytes }
}

export type TalosBrowseRowVerdict = 'fits' | 'over' | 'unsized'
export type TalosBrowseRow = TalosBrowsableModel & {
    siblings?: readonly TalosBrowseSibling[]
    gguf?: { parameters: number } | null
}

/**
 * Una riga del Hub: entra (consigliabile), non entra, o non ha nessuna misura? Lo stesso giudizio della sua pagina.
 *
 * Pad 09/12/2026: senza una versione che entra la riga non è un consiglio. Revisore 09/12: ma `browseVariant` guarda
 * solo le Q4, e `Qwen/Qwen3-0.6B-GGUF` (sola Q8_0, 640 MB) finiva fra «non entra» mentre la sua pagina sceglie
 * proprio quella Q8. Qui si fanno le versioni come la pagina (`talosGroupGgufFiles` → `talosRepoVersions` →
 * `talosPickVersion`), coi byte del Hub o, se mancano, stimati dai parametri; più la misura del filtro «ci sta»
 * (`talosBrowseCapacitySize`, anche per le righe salvate prima di `browseVariant`). «Non entra» solo se nessuna
 * versione di misura nota entra; nessuna misura è `unsized`. Il dispositivo non ancora misurato non sposta la riga.
 *
 * 0.1.54: un formato che il nome del file dice ma il parser no (`…-NVFP4-MTP.gguf`) si cerca nella tabella dei bit; e
 * se nemmeno quella lo conosce ma i parametri ci sono, 2 bit per peso fanno da limite basso: se neanche così entra, la
 * riga «non entra» invece di restare senza misura. Ogni versione dice se i suoi byte sono veri o stimati.
 */
export function talosBrowseRowJudgement(
    model: TalosBrowseRow,
    device: TalosLocalDevice | null | undefined,
): { verdict: TalosBrowseRowVerdict, version: TalosVersion | null } {
    const parameters = model.gguf?.parameters ?? talosParametersFromName(model.id)
    const estimate = (q: string | null) => {
        const bits = q && parameters ? talosBitsPerWeight(q) : null
        return bits && parameters ? Math.ceil((parameters * bits) / 8) : null
    }
    const files = (model.siblings ?? []).map((s) => ({ ...s, sizeBytes: s.sizeBytes ?? Number.NaN, xetHash: null, security: null }))
    const inputs: TalosVersionInput[] = talosGroupGgufFiles(files).flatMap((set) => {
        const estimated = !Number.isFinite(set.totalBytes)
        const totalBytes = estimated ? estimate(set.quantisation ?? talosQuantisationInName(set.paths[0]!)) : set.totalBytes
        return totalBytes ? [{ key: set.paths[0]!, label: set.label, totalBytes, incomplete: set.incomplete, estimated }] : []
    })
    const size = talosBrowseCapacitySize(model)
    const q4 = size?.fileBytes ?? (files.length ? null : estimate('Q4_K_M'))
    if (q4) inputs.push({ key: '', label: model.browseVariant?.quantisation ?? 'Q4_K_M', totalBytes: q4, incomplete: false, estimated: size?.estimated ?? true })
    if (!inputs.length) {
        const floor = parameters ? talosMemoryFit(Math.ceil((parameters * 2) / 8), device).tone : null
        return { verdict: floor === 'over' ? 'over' : 'unsized', version: null }
    }
    const versions = talosRepoVersions(inputs, device)
    if (versions.some((v) => v.fit.tone === 'unknown')) return { verdict: 'fits', version: null }
    const version = talosPickVersion(versions)
    return { verdict: version ? 'fits' : 'over', version }
}

/** C'è posto sul disco per il file? `null` quando lo spazio non si è potuto misurare. */
export function talosFitsOnDisk(fileBytes: number, device: TalosLocalDevice | null | undefined): boolean | null {
    const free = device?.freeStorageBytes
    if (free === null || free === undefined || !Number.isFinite(free)) return null
    return free >= fileBytes
}

/** Le versioni a precisione piena non sono mai «la versione per il telefono»: pesano il doppio per una differenza che non si sente. */
export function talosIsFullPrecision(label: string): boolean {
    return /^(?:B?F16|F32)$/i.test(label.trim())
}

export interface TalosVersionInput {
    key: string
    label: string
    totalBytes: number
    incomplete: boolean
    /** Token al secondo misurati dall'esame dell'header, quando c'è. */
    tokensPerSecond?: number | null
    /** `true` quando i byte sono stimati dai parametri, non letti dal Hub: chi li mostra lo dice («~604 MB»). */
    estimated?: boolean
}

export interface TalosVersion extends TalosVersionInput {
    fit: TalosMemoryFit
}

/** Dalla più piccola alla più grande, ciascuna col suo verdetto; una versione incompleta non entra, comunque pesi. */
export function talosRepoVersions(
    sets: readonly TalosVersionInput[],
    device: TalosLocalDevice | null | undefined,
): TalosVersion[] {
    return [...sets]
        .sort((a, b) => a.totalBytes - b.totalBytes)
        .map((set) => {
            const fit = talosMemoryFit(set.incomplete ? null : set.totalBytes, device)
            return { ...set, fit: set.incomplete ? { ...fit, tone: 'over' as const } : fit }
        })
}

/** La versione per questo telefono: la più grande che entra con margine; se nessuna, la più grande con poco margine. */
export function talosPickVersion(versions: readonly TalosVersion[]): TalosVersion | null {
    const usable = versions.filter((v) => !talosIsFullPrecision(v.label))
    const ok = usable.filter((v) => v.fit.tone === 'ok')
    if (ok.length) return ok[ok.length - 1]!
    const tight = usable.filter((v) => v.fit.tone === 'tight')
    return tight.length ? tight[tight.length - 1]! : null
}

const QUANT = /^(?:IQ\d\w*|Q\d(?:_\d)?(?:_[A-Z]+)*|B?F(?:16|32))$/i

/**
 * Il nome che si legge e la versione, da un file `.gguf` o dal nome di un repository.
 *
 * La regola è quella della pillola della chat (`talosNomeBreveDelProfilo`, la stessa del desktop): la pagina e la chat
 * chiamano lo stesso file con lo stesso nome. Qui la taglia resta nel nome («Qwen3.5 2B») e la versione va a parte.
 */
export function talosReadableModelName(fileOrRepo: string): { name: string, quant: string | null } {
    const last = fileOrRepo.split(/[\\/]/u).filter(Boolean).pop() ?? fileOrRepo
    const file = /\.gguf$/i.test(last) ? last : `${last.replace(/[-_.]gguf$/i, '')}.gguf`
    const testo = talosNomeBreveDelProfilo(
        { provider: 'local', model: file, display_name: last },
        (totali) => totali,
    )
    const parti = testo.split(' · ')
    const quant = parti.length > 1 && QUANT.test(parti[parti.length - 1]!) ? parti.pop()! : null
    return { name: parti.join(' ') || last, quant }
}

/** `owner/repo` dal percorso di un file scaricato (`…/models/<owner>/<repo>/…`); `null` per un file importato a mano. */
export function talosRepoIdFromPath(path: string): string | null {
    const pezzi = path.split(/[\\/]/u)
    const i = pezzi.lastIndexOf('models')
    if (i < 0 || pezzi.length < i + 4) return null
    const owner = pezzi[i + 1]
    const repo = pezzi[i + 2]
    return owner && repo ? `${owner}/${repo}` : null
}

/** Perché un download si è fermato: lo spazio finito o la rete. Il bozzetto ha due frasi, non un codice. */
export function talosTransferFailureKind(failure: string | null | undefined): 'space' | 'net' {
    return /space|storage|disk|ENOSPC/i.test(failure ?? '') ? 'space' : 'net'
}

/** Le quattro taglie del bozzetto, sopra le cinque fasce dell'app («oltre 8» = 8-16 più oltre 16). */
export const TALOS_PAGE_WEIGHTS = ['', 'fino-1', '1-4', '4-8', 'oltre-8'] as const
export type TalosPageWeight = typeof TALOS_PAGE_WEIGHTS[number]

export function talosPageWeightBands(weight: string): readonly string[] {
    if (weight === 'oltre-8') return ['8-16', 'oltre-16']
    return weight === '' ? [] : [weight]
}

/** Minuti che mancano, dal ritmo visto da quando la pagina guarda: `null` finché non c'è un ritmo da dire. */
export function talosEtaMinutes(
    first: { bytes: number, at: number } | null,
    now: { bytes: number, at: number },
    totalBytes: number,
): number | null {
    if (!first || now.at - first.at < 2_000 || now.bytes <= first.bytes || totalBytes <= now.bytes) return null
    const rate = (now.bytes - first.bytes) / (now.at - first.at)
    return Math.max(1, Math.round((totalBytes - now.bytes) / rate / 60_000))
}
