import { describe, expect, it } from 'vitest'
import { talosReadGgufHeader } from '@/lib/models/gguf'
import { talosFailureKey } from '@/lib/models/presentation'
import { talosTestT } from '../../helpers/talosTestI18n'

/**
 * ⭐⭐ 0.1.52, riga 282, cura 6 (seconda metà) — I VECCHI Q4_0_4_4 / Q4_0_4_8 /
 * Q4_0_8_8 SI DICHIARANO PRIMA, invece di fallire all'apertura.
 *
 * Il motore fissato non li apre più: `third_party/llama.cpp/ggml/src/ggml.c:905`
 * scrive «TYPE_Q4_0_4_4 REMOVED, use Q4_0 with runtime repacking», con dimensione
 * di blocco zero. Tipi di tensore 31, 32, 33 (`ggml/include/ggml.h:421-423`);
 * tipi di file 33, 34, 35 (`include/llama.h:152-154`). Oggi l'header si leggeva
 * bene (il tipo diventava `unknown-31`), il file si scaricava per intero, e solo
 * l'apertura falliva — con un motivo generico. Qui il motivo arriva PRIMA, e dice
 * cosa scegliere al suo posto.
 */
const enum Tipo { UINT32 = 4, STRING = 8 }

function gguf(opzioni: { tensori: number[]; fileType?: number }): ArrayBuffer {
    const parti: Uint8Array[] = []
    const u32 = (v: number) => { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, v, true); parti.push(b) }
    const u64 = (v: number) => { const b = new Uint8Array(8); new DataView(b.buffer).setBigUint64(0, BigInt(v), true); parti.push(b) }
    const testo = (s: string) => { const e = new TextEncoder().encode(s); u64(e.length); parti.push(e) }
    const campi: Array<[string, Tipo, number | string]> = [
        ['general.architecture', Tipo.STRING, 'llama'],
        ['llama.block_count', Tipo.UINT32, 16],
        ['llama.context_length', Tipo.UINT32, 4096],
        ['llama.embedding_length', Tipo.UINT32, 2048],
        ['llama.attention.head_count', Tipo.UINT32, 32],
        ['llama.attention.head_count_kv', Tipo.UINT32, 8],
    ]
    if (opzioni.fileType !== undefined) campi.push(['general.file_type', Tipo.UINT32, opzioni.fileType])
    parti.push(new TextEncoder().encode('GGUF'))
    u32(3)
    u64(opzioni.tensori.length)
    u64(campi.length)
    for (const [chiave, tipo, valore] of campi) {
        testo(chiave)
        u32(tipo)
        if (tipo === Tipo.STRING) testo(String(valore)); else u32(Number(valore))
    }
    opzioni.tensori.forEach((tipo, i) => {
        testo(`blk.${i}.weight`)
        u32(2); u64(2048); u64(2048)
        u32(tipo)
        u64(0)
    })
    const totale = parti.reduce((s, p) => s + p.length, 0)
    const out = new Uint8Array(totale + 64)
    let at = 0
    for (const p of parti) { out.set(p, at); at += p.length }
    return out.buffer
}

describe('formati rimossi dal motore — Q4_0_4_4, Q4_0_4_8, Q4_0_8_8', () => {
    it.each([
        [31, 'Q4_0_4_4'],
        [32, 'Q4_0_4_8'],
        [33, 'Q4_0_8_8'],
    ])('RIMOSSI-01 un tensore di tipo %i rende il file «formato rimosso» (%s)', (tipo, nome) => {
        const letto = talosReadGgufHeader(gguf({ tensori: [2, tipo, 2] }), 2_000_000_000)
        expect(letto).toEqual({ ok: false, reason: 'removed-format', format: nome })
    })

    it.each([
        [33, 'Q4_0_4_4'],
        [34, 'Q4_0_4_8'],
        [35, 'Q4_0_8_8'],
    ])('RIMOSSI-02 basta anche il tipo di file %i, che il modello dichiara di sé (%s)', (fileType, nome) => {
        const letto = talosReadGgufHeader(gguf({ tensori: [2, 2], fileType }), 2_000_000_000)
        expect(letto).toEqual({ ok: false, reason: 'removed-format', format: nome })
    })

    it('RIMOSSI-03 AL CONTRARIO: un Q4_0 vero, e i tipi vicini, si leggono come sempre', () => {
        // 2 = Q4_0 (tensore e file), 34/35 come TENSORI sono TQ1_0/TQ2_0, vivi.
        for (const tensori of [[2, 2], [34, 35], [30, 39]]) {
            const letto = talosReadGgufHeader(gguf({ tensori, fileType: 2 }), 2_000_000_000)
            expect(letto.ok).toBe(true)
        }
        // 36-38 come TIPI DI FILE sono TQ1_0, TQ2_0, MXFP4: vivi anche loro.
        for (const fileType of [32, 36, 37, 38]) {
            expect(talosReadGgufHeader(gguf({ tensori: [2], fileType }), 2_000_000_000).ok).toBe(true)
        }
    })

    it('RIMOSSI-04 il motivo diventa una frase, in inglese e in italiano, che nomina cosa scegliere', () => {
        const chiave = talosFailureKey('removed-format')
        expect(chiave).toBe('localModels.reasonRemovedFormat')
        const en = talosTestT('en')(chiave!)
        const it = talosTestT('it')(chiave!)
        expect(en).not.toBe(chiave)
        expect(it).not.toBe(chiave)
        expect(en).not.toBe(it)
        for (const frase of [en, it]) {
            expect(frase).toContain('Q4_0_4_4')
            expect(frase).toContain('Q4_0_8_8')
            // L'azione: la versione Q4_0 dello stesso modello.
            expect(frase).toMatch(/\bQ4_0\b(?!_)/)
        }
    })
})
