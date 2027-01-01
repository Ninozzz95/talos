import { describe, expect, it } from 'vitest'
import { validateTalosLocalTool } from '@/lib/tools/dynamic/validator'
import type { TalosLocalToolManifestV1 } from '@/lib/tools/dynamic/contracts'

const manifest: TalosLocalToolManifestV1 = {
    schema: 'talos.local-tool.v1', id: 'notes_digest', version: 1, title: 'Digest',
    description: 'Local digest', createdAt: new Date().toISOString(), parentVersion: null,
    execution: 'declarative-flow', installScope: 'device',
    network: { mode: 'forbidden', domains: [] }, credentialRequirements: [],
    flow: {
        entry: 'list', maxTransitions: 8,
        nodes: [
            { id: 'list', type: 'capability', capability: 'notes.list', input: {}, target: '$.notes', next: 'done' },
            { id: 'done', type: 'return', value: { $ref: '$.notes' } },
        ],
    },
}

describe('Tool Forge validator', () => {
    it('derives permissions from reachable capabilities', () => {
        const result = validateTalosLocalTool(manifest)
        expect(result.ok).toBe(true)
        expect(result.actions).toEqual(['read'])
    })

    it('rejects arbitrary capability names', () => {
        const broken = structuredClone(manifest)
        ;(broken.flow.nodes[0] as any).capability = 'shell.exec'
        expect(validateTalosLocalTool(broken).ok).toBe(false)
    })

    /**
     * ⛔⛔⛔ Owner 2026-08-27 — i tre bug riprodotti a mano prima del fix,
     * ognuno col comportamento ESATTO che aveva prima (per non perderlo di
     * nuovo in un refactor futuro) e quello che ha ora.
     */
    describe('regressioni — i bug riprodotti a mano prima del fix', () => {
        it('un target/$ref che tenta __proto__ è rifiutato con un diagnostico, non installato', () => {
            const broken = structuredClone(manifest)
            broken.flow.nodes[0]!.target = '__proto__.polluted' as any
            const result = validateTalosLocalTool(broken)
            expect(result.ok).toBe(false)
            expect(result.diagnostics.some((d) => d.code === 'FORGE_TARGET_UNSAFE')).toBe(true)
            expect(({} as Record<string, unknown>).polluted).toBeUndefined()
        })

        it('outboundScope mancante: prima lanciava TypeError, ora un diagnostico pulito — MAI un\'eccezione', () => {
            const broken: any = structuredClone(manifest)
            broken.credentialRequirements = [{ id: 'svc', kind: 'api_profile', purpose: 'x' }] // outboundScope omesso
            expect(() => validateTalosLocalTool(broken)).not.toThrow()
            const result = validateTalosLocalTool(broken)
            expect(result.ok).toBe(false)
            expect(result.diagnostics.some((d) => d.code === 'FORGE_MANIFEST_STRUCTURE')).toBe(true)
        })

        it('network.domains come stringa: prima iterava i CARATTERI come domini, ora un diagnostico strutturale solo', () => {
            const broken: any = structuredClone(manifest)
            broken.network = { mode: 'allowlist', domains: 'evil.com' }
            const result = validateTalosLocalTool(broken)
            expect(result.ok).toBe(false)
            // Un solo diagnostico strutturale sul campo, non 8 FORGE_DOMAIN_INVALID
            // (uno per carattere di "evil.com") come avrebbe prodotto il vecchio
            // codice iterando `"evil.com".entries()`.
            expect(result.diagnostics.filter((d) => d.code === 'FORGE_DOMAIN_INVALID')).toHaveLength(0)
            expect(result.diagnostics.some((d) => d.code === 'FORGE_MANIFEST_STRUCTURE' && d.path.includes('domains'))).toBe(true)
        })
    })

    describe('gate strutturale — chiavi sconosciute e forma sbagliata', () => {
        it('rifiuta una chiave di primo livello non dichiarata (stessa difesa allowlist dei path)', () => {
            const broken: any = { ...structuredClone(manifest), extraneous: true }
            expect(validateTalosLocalTool(broken).ok).toBe(false)
        })

        it('non lancia mai, qualunque cosa arrivi — null, un numero, un array', () => {
            for (const candidate of [null, undefined, 42, 'x', [], {}]) {
                expect(() => validateTalosLocalTool(candidate)).not.toThrow()
                expect(validateTalosLocalTool(candidate).ok).toBe(false)
            }
        })
    })

    /**
     * ⛔⛔ Owner 2026-08-27 (Fase 2, finding critico #4): prima bastava che
     * la capability di compensazione ESISTESSE nel catalogo — una
     * scrittura poteva dichiarare arbitrariamente una compensazione non
     * correlata. Ora deve essere registrata come compensatrice DI QUELLA
     * capability (`compensatesFor` in capabilityCatalog.ts).
     */
    describe('la compensazione deve compensare DAVVERO quel nodo, non una capability qualsiasi', () => {
        it('rifiuta una compensazione che esiste ma non è registrata per quella capability', () => {
            const broken = structuredClone(manifest)
            ;(broken.flow.nodes[0] as any).compensation = { capability: 'notes.create', input: {} } // esiste, ma non compensa notes.list
            const result = validateTalosLocalTool(broken)
            expect(result.ok).toBe(false)
            expect(result.diagnostics.some((d) => d.code === 'FORGE_COMPENSATION_MISMATCH')).toBe(true)
        })

        it('nessuna capability built-in dichiara ancora compensatesFor — un flow di scrittura non è mai "compensable" oggi', () => {
            const write = structuredClone(manifest)
            write.flow.nodes[0]!.capability = 'tasks.create' as any
            const result = validateTalosLocalTool(write)
            expect(result.allWritesCompensated).toBe(false)
        })
    })

    /** Titolo e descrizione finiscono nella carta di permesso: non devono poter fingere un altro testo o un altro pulsante. */
    describe('titolo e descrizione senza segni che ingannano l’occhio', () => {
        const esito = (campo: 'title' | 'description', testo: string) => (
            validateTalosLocalTool({ ...structuredClone(manifest), [campo]: testo })
        )

        it.each([
            ['un controllo', 'Digest\u0007ok', 'U+0007'],
            ['l’inversione del verso', 'Digest \u202Eitnesnoc', 'U+202E'],
            ['un isolamento del verso', 'Digest \u2066ok\u2069', 'U+2066'],
            ['uno spazio invisibile', 'Dig\u200Best', 'U+200B'],
            ['un separatore di riga', 'Digest\u2028Allow', 'U+2028'],
            ['un riempitivo vuoto', 'Digest\u3164', 'U+3164'],
            ['un giuntore fra lettere latine', 'Dig\u200Dest', 'U+200D'],
            ['etichette nascoste senza bandiera', 'Digest\u{E0041}', 'U+E0041'],
        ])('FV-01 rifiuta %s nel titolo e nella descrizione, col motivo', (_nome, testo, codice) => {
            for (const [campo, atteso] of [
                ['title', 'FORGE_TITLE_CHARACTERS'], ['description', 'FORGE_DESCRIPTION_CHARACTERS'],
            ] as const) {
                const risultato = esito(campo, testo)
                expect(risultato.ok).toBe(false)
                expect(risultato.diagnostics.find((d) => d.code === atteso)?.message).toContain(codice)
            }
        })

        it('FV-02 l’a capo è rifiutato nel titolo e resta nella descrizione', () => {
            for (const testo of ['Digest\nAllow', 'Digest\r\nAllow']) {
                expect(esito('title', testo).ok).toBe(false)
                expect(esito('description', testo).ok).toBe(true)
            }
            expect(esito('description', 'Digest\rAllow').ok).toBe(false)
        })

        it.each([
            ['famiglia', '\u{1F468}\u200D\u{1F469}\u200D\u{1F467}'],
            ['cuore in fiamme', '\u2764\uFE0F\u200D\u{1F525}'],
            ['medico con carnagione', '\u{1F469}\u{1F3FD}\u200D\u2695\uFE0F'],
            ['tasto uno', '1\uFE0F\u20E3'],
            ['bandiera della Scozia', '\u{1F3F4}\u{E0067}\u{E0062}\u{E0073}\u{E0063}\u{E0074}\u{E007F}'],
            ['persiano con ZWNJ', '\u0645\u06CC\u200C\u062E\u0648\u0627\u0647\u0645'],
            ['hindi con ZWJ', '\u0915\u094D\u200D\u0937'],
            ['malayalam con ZWJ in fondo', '\u0D28\u0D4D\u200D'],
            ['ebraico', '\u05E9\u05DC\u05D5\u05DD'],
            ['variante di un ideogramma', '\u845B\u{E0100}'],
            ['italiano accentato', 'Perché no? È già qui'],
        ])('FV-03 %s passa nella descrizione e nel titolo', (_nome, testo) => {
            expect(esito('title', testo).diagnostics).toEqual([])
            expect(esito('description', testo).diagnostics).toEqual([])
        })
    })

    describe('itemVar/indexVar di un foreach seguono la stessa grammatica di path', () => {
        it('rifiuta un itemVar pericoloso', () => {
            const broken = structuredClone(manifest)
            broken.flow.nodes.unshift({
                id: 'each', type: 'foreach', source: { $ref: '$.notes' },
                itemVar: '__proto__', maxItems: 10, body: [], next: 'list',
            } as any)
            broken.flow.entry = 'each'
            const result = validateTalosLocalTool(broken)
            expect(result.ok).toBe(false)
            expect(result.diagnostics.some((d) => d.code === 'FORGE_VAR_UNSAFE')).toBe(true)
        })
    })
})
