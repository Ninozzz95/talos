// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { TALOS_MODELLO_NEMOTRON, modelloNemotronCompleto } from '@/lib/voice/modelloNemotron'

/**
 * 029 (owner 18/12/2026) — the «live text» model: Nemotron 3.5 ASR streaming 0.6B, 560 ms chunk, int8, from the OFFICIAL
 * sherpa-onnx release `asr-models`. Facts measured on 18/12 (C:/T/misure-dettatura-pad-029): archive size and sha256 equal
 * to the published digest, and the four extracted files hashed one by one.
 */
describe('029 — the Nemotron live model pinned at the source', () => {
    it('DALVIVO-MODEL-01: one archive from the official sherpa-onnx release, with its exact size and sha256', () => {
        const a = TALOS_MODELLO_NEMOTRON.archivio
        expect(a.nome).toBe('sherpa-onnx-nemotron-3.5-asr-streaming-0.6b-560ms-int8-2026-06-11.tar.bz2')
        expect(a.indirizzo).toBe(`https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/${a.nome}`)
        expect(a.byte).toBe(475_271_763)
        expect(a.sha256).toBe('c6bf5e0df765f9d5b43bc9e0536d4b4b3e7d40bdf5ecf13e45f134c51c05ae3a')
    })

    it('DALVIVO-MODEL-02: the four extracted files, each with size and sha256; the language is forced to Italian', () => {
        const m = TALOS_MODELLO_NEMOTRON
        expect(m.file.map((f) => [f.nome, f.byte, f.sha256])).toEqual([
            ['encoder.int8.onnx', 657_601_403, '012e9321373af99021415e0b0eb3ec827b4be3153be6f30d9b448fe65e896e68'],
            ['decoder.int8.onnx', 14_978_075, '19f9c98fc6d0a2c33a65a43b36fdb2e914c26c0aa9764be3aebc502a1e982fb0'],
            ['joiner.int8.onnx', 9_504_438, '4101c7c679a0bc30483794b27a059e34e79232aa2068d78d51231a22c8b0d7ce'],
            ['tokens.txt', 131_440, '729cc103155bafa785f9cd45746cd41cabe97eab7182fc04d594129587958f8a'],
        ])
        expect(m.byteTotali).toBe(657_601_403 + 14_978_075 + 9_504_438 + 131_440)
        // «auto» wrote one sentence in Devanagari on the Pad (RAPPORTO.md, 18/12): Italian is forced
        expect(m.lingua).toBe('it')
        expect(m.licenza).toBe('OpenMDW-1.1')
    })

    it('DALVIVO-MODEL-03 THE OTHER WAY: one file with the right size but another sha256 is not the model', () => {
        const buoni = Object.fromEntries(TALOS_MODELLO_NEMOTRON.file.map((f) => [f.nome, { byte: f.byte, sha256: f.sha256 }]))
        expect(modelloNemotronCompleto(buoni)).toBe(true)
        expect(modelloNemotronCompleto({ ...buoni, 'joiner.int8.onnx': { byte: 9_504_438, sha256: '0'.repeat(64) } })).toBe(false)
        expect(modelloNemotronCompleto({ ...buoni, 'tokens.txt': undefined })).toBe(false)
        expect(modelloNemotronCompleto({ ...buoni, 'decoder.int8.onnx': { byte: 1, sha256: TALOS_MODELLO_NEMOTRON.file[1]!.sha256 } })).toBe(false)
    })
})
