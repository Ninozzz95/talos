/**
 * Una chiamata a uno strumento scritta dal modello COME TESTO, letta e resa vera.
 *
 * ## Il difetto (D-F1-2, ledger UI Calm, 12/09/2026)
 *
 * Nella chat «Which e-ink tablets» (GLM 5.3 Flash via OpenRouter) un messaggio
 * mostrava a schermo `</arg_key><arg_value>…</tool_call>`: il modello aveva
 * scritto la chiamata nel testo della risposta invece che nel campo
 * `tool_calls`, e l'adattatore cloud la passava alla bolla così com'era. Sul
 * motore locale lo stesso blocco viene già buttato (`thinkStream.ts`); qui
 * però buttarlo non basta: nessuno l'aveva eseguita, e la persona avrebbe
 * perso quello che il modello voleva fare.
 *
 * ## Le due forme riconosciute
 *
 * - JSON, quella dei template Qwen: `{"name": "x", "arguments": {...}}`.
 * - XML di GLM 4.5/4.6/5.x (la famiglia lo dichiara nel proprio template e
 *   llama.cpp la riconosce dai tag `<arg_key>`/`<arg_value>`, PR #15904 e
 *   #16932, letti il 12/09/2026):
 *   `nome\n<arg_key>k</arg_key>\n<arg_value>v</arg_value>…`.
 *   Ogni valore si prova come JSON e, se non lo è, resta una stringa.
 *
 * Tutto il resto torna `null`: un blocco che non si capisce non diventa una
 * chiamata a caso.
 */

export interface TalosInlineToolCall {
    name: string
    /** Gli argomenti già serializzati, come li porta `TalosToolCall`. */
    arguments: string
}

const NOME_VALIDO = /^[A-Za-z_][A-Za-z0-9_.:-]{0,127}$/

function valoreGlm(grezzo: string): unknown {
    const testo = grezzo.trim()
    if (!testo) return ''
    try {
        return JSON.parse(testo)
    } catch {
        return testo
    }
}

function daJson(blocco: string): TalosInlineToolCall | null {
    let letto: unknown
    try {
        letto = JSON.parse(blocco)
    } catch {
        return null
    }
    if (!letto || typeof letto !== 'object') return null
    const nome = (letto as { name?: unknown }).name
    if (typeof nome !== 'string' || !NOME_VALIDO.test(nome)) return null
    const argomenti = (letto as { arguments?: unknown, parameters?: unknown }).arguments
        ?? (letto as { parameters?: unknown }).parameters
        ?? {}
    return {
        name: nome,
        arguments: typeof argomenti === 'string' ? argomenti : JSON.stringify(argomenti),
    }
}

function daGlm(blocco: string): TalosInlineToolCall | null {
    const primoTag = blocco.indexOf('<arg_key>')
    const nome = (primoTag < 0 ? blocco : blocco.slice(0, primoTag)).trim()
    if (!NOME_VALIDO.test(nome)) return null
    const argomenti: Record<string, unknown> = {}
    const coppia = /<arg_key>([\s\S]*?)<\/arg_key>\s*<arg_value>([\s\S]*?)<\/arg_value>/g
    let m: RegExpExecArray | null
    let trovate = 0
    while ((m = coppia.exec(blocco))) {
        const chiave = m[1]!.trim()
        if (!chiave) continue
        argomenti[chiave] = valoreGlm(m[2]!)
        trovate += 1
    }
    // Un nome senza coppie è una chiamata senza argomenti solo se non c'è
    // nessun tag: un `<arg_key>` aperto e mai chiuso è un blocco troncato.
    if (trovate === 0 && primoTag >= 0) return null
    return { name: nome, arguments: JSON.stringify(argomenti) }
}

/**
 * La forma «pythonic» di LFM2 (Liquid), dentro `<|tool_call_start|>…<|tool_call_end|>`:
 * `[nome(chiave='v', lista=["a"], n=3, sì=True)]`, anche più chiamate separate da virgole.
 * Come Ollama `model/parsers/lfm2.go:384-390` (via le quadre esterne) e `:627-661` (letterali Python:
 * stringhe con apici singoli o doppi, numeri, True/False/None, liste e dizionari). Visto sul Pad il
 * 19/12/2026 (pilota giro 7, r17 e r23). Un solo carattere fuori posto ⇒ nessuna chiamata.
 */
class LettorePython {
    private i = 0
    private readonly s: string
    constructor(s: string) {
        this.s = s
    }

    private spazi(): void {
        while (this.i < this.s.length && /\s/.test(this.s[this.i]!)) this.i += 1
    }

    private prendi(c: string): boolean {
        this.spazi()
        if (this.s[this.i] !== c) return false
        this.i += 1
        return true
    }

    private nome(): string | null {
        this.spazi()
        const m = /^[A-Za-z_][A-Za-z0-9_.:-]{0,127}/.exec(this.s.slice(this.i))
        if (!m) return null
        this.i += m[0].length
        return m[0]
    }

    private stringa(): string | null {
        const apice = this.s[this.i]
        let fuori = ''
        for (this.i += 1; this.i < this.s.length; this.i += 1) {
            const c = this.s[this.i]!
            if (c === apice) {
                this.i += 1
                return fuori
            }
            if (c === '\\' && this.i + 1 < this.s.length) {
                this.i += 1
                const e = this.s[this.i]!
                fuori += e === 'n' ? '\n' : e === 't' ? '\t' : e
                continue
            }
            fuori += c
        }
        return null
    }

    private elenco<T>(chiusa: string, uno: () => T | undefined): T[] | undefined {
        const voci: T[] = []
        if (this.prendi(chiusa)) return voci
        for (;;) {
            const v = uno()
            if (v === undefined) return undefined
            voci.push(v)
            if (this.prendi(chiusa)) return voci
            if (!this.prendi(',')) return undefined
            if (this.prendi(chiusa)) return voci
        }
    }

    /** `undefined` = non è un valore Python. */
    valore(): unknown {
        this.spazi()
        const c = this.s[this.i]
        if (c === "'" || c === '"') return this.stringa() ?? undefined
        if (c === '[') {
            this.i += 1
            return this.elenco(']', () => this.valore())
        }
        if (c === '{') {
            this.i += 1
            const coppie = this.elenco('}', () => {
                this.spazi()
                const q = this.s[this.i]
                const chiave = q === "'" || q === '"' ? this.stringa() : null
                if (chiave === null || !this.prendi(':')) return undefined
                const v = this.valore()
                return v === undefined ? undefined : [chiave, v] as const
            })
            return coppie ? Object.fromEntries(coppie) : undefined
        }
        const numero = /^-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/.exec(this.s.slice(this.i))
        if (numero) {
            this.i += numero[0].length
            return Number(numero[0])
        }
        const parola = this.nome()
        if (parola === 'True' || parola === 'true') return true
        if (parola === 'False' || parola === 'false') return false
        if (parola === 'None' || parola === 'null') return null
        return undefined
    }

    chiamata(): TalosInlineToolCall | undefined {
        const nome = this.nome()
        if (!nome || !NOME_VALIDO.test(nome) || !this.prendi('(')) return undefined
        const coppie = this.elenco(')', () => {
            const chiave = this.nome()
            if (!chiave || !this.prendi('=')) return undefined
            const v = this.valore()
            return v === undefined ? undefined : [chiave, v] as const
        })
        if (!coppie) return undefined
        return { name: nome, arguments: JSON.stringify(Object.fromEntries(coppie)) }
    }

    chiamate(): TalosInlineToolCall[] {
        const quadre = this.prendi('[')
        const lette = quadre
            ? this.elenco(']', () => this.chiamata())
            : (() => { const una = this.chiamata(); return una ? [una] : undefined })()
        this.spazi()
        return lette && this.i === this.s.length ? lette : []
    }
}

/**
 * Tutte le chiamate di un blocco: JSON (una), GLM (una) o pythonic di LFM2 (una o più).
 * Vuoto se il blocco non è nessuna delle tre.
 */
export function talosParseInlineToolCalls(blocco: string): TalosInlineToolCall[] {
    const testo = blocco.trim()
    if (!testo) return []
    if (testo.startsWith('{')) {
        const una = daJson(testo)
        return una ? [una] : []
    }
    if (testo.startsWith('[') || /^[A-Za-z_][A-Za-z0-9_.:-]*\s*\(/.test(testo)) {
        return new LettorePython(testo).chiamate()
    }
    const glm = daGlm(testo)
    return glm ? [glm] : []
}

/**
 * Legge il CONTENUTO di un blocco `<tool_call>…</tool_call>` (senza i tag) e
 * torna la prima chiamata, o `null` se non è JSON, la forma di GLM né quella di LFM2.
 */
export function talosParseInlineToolCall(blocco: string): TalosInlineToolCall | null {
    return talosParseInlineToolCalls(blocco)[0] ?? null
}
