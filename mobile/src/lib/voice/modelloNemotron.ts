/**
 * 029 (owner 18/12/2026 10:40) — the «live text» model: **Nemotron 3.5 ASR streaming 0.6B, 560 ms chunk, int8**, in the
 * sherpa-onnx format, run by the OnlineRecognizer. Parakeet stays the default; this one is downloaded ONLY when the user
 * turns the «live text» switch on.
 *
 * ⛔ Facts PINNED AT THE SOURCE, measured on 18/12/2026 (C:/T/misure-dettatura-pad-029): one archive from the official
 * sherpa-onnx release `asr-models`, size and sha256 equal to the published digest, then the four extracted files hashed one
 * by one. A file with another sha256 is not the model and is never used, even with the right name and size.
 *
 * Measured on the Pad (80 Italian sentences): WER 8.86% (5.97% without digits) against Parakeet 6.01% (5.36%); wait after
 * stop p50 88 ms against 658 ms; peak memory 788 MB against 1045 MB; about 5x the energy. Language «auto» wrote one sentence
 * in Devanagari, so Italian is forced.
 *
 * Model license: OpenMDW-1.1 (NVIDIA). It goes in the legal notes with sherpa-onnx (Apache-2.0).
 */
import { fileDelModelloVerificato, type TalosFileMisurato } from '@/lib/voice/modelloParakeet'

export interface TalosFileEstratto { nome: string, byte: number, sha256: string }

const NOME_ARCHIVIO = 'sherpa-onnx-nemotron-3.5-asr-streaming-0.6b-560ms-int8-2026-06-11.tar.bz2'
const file = (nome: string, byte: number, sha256: string): TalosFileEstratto => Object.freeze({ nome, byte, sha256 })

const FILE: readonly TalosFileEstratto[] = Object.freeze([
    file('encoder.int8.onnx', 657_601_403, '012e9321373af99021415e0b0eb3ec827b4be3153be6f30d9b448fe65e896e68'),
    file('decoder.int8.onnx', 14_978_075, '19f9c98fc6d0a2c33a65a43b36fdb2e914c26c0aa9764be3aebc502a1e982fb0'),
    file('joiner.int8.onnx', 9_504_438, '4101c7c679a0bc30483794b27a059e34e79232aa2068d78d51231a22c8b0d7ce'),
    file('tokens.txt', 131_440, '729cc103155bafa785f9cd45746cd41cabe97eab7182fc04d594129587958f8a'),
])

export const TALOS_MODELLO_NEMOTRON = Object.freeze({
    id: 'nemotron-3.5-asr-streaming-0.6b-560ms-int8',
    nome: 'Nemotron 3.5 ASR streaming 0.6B',
    archivio: Object.freeze({
        nome: NOME_ARCHIVIO,
        indirizzo: `https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/${NOME_ARCHIVIO}`,
        byte: 475_271_763,
        sha256: 'c6bf5e0df765f9d5b43bc9e0536d4b4b3e7d40bdf5ecf13e45f134c51c05ae3a',
    }),
    lingua: 'it' as const,
    licenza: 'OpenMDW-1.1',
    file: FILE,
    byteTotali: FILE.reduce((somma, f) => somma + f.byte, 0),
})

/** The live model is used only if ALL its files are on the phone and verified. */
export function modelloNemotronCompleto(misurati: Readonly<Record<string, TalosFileMisurato | undefined>>): boolean {
    return TALOS_MODELLO_NEMOTRON.file.every((f) => fileDelModelloVerificato({ ...f, indirizzo: '' }, misurati[f.nome]))
}
