// @vitest-environment jsdom

import { describe, expect, it } from 'vitest'
import { vi } from 'vitest'
import {
    TALOS_DOCUMENT_FORMATS,
    TALOS_SOURCE_TEXT_FORMATS,
    generateTalosDocument,
} from '@/lib/documents/documentGenerator'
import { analyzeTalosMobileAttachment } from '@/lib/chat/attachmentAnalysis'
import { createAttachmentFileStore, type TalosFilesystemPort } from '@/services/attachmentFileStore'

/**
 * Owner testing 2026-07-26: the model reported saving a PDF to the Library and
 * no file appeared; the same for xlsx; docx worked.
 *
 * The generator is not the problem — `documentGeneration.test.ts` reopens every
 * format and finds it valid. The SINK is: a generated file goes through the same
 * ingestion pipeline as a user upload, and that pipeline has an allowlist built
 * for uploads. TALOS was generating formats it then refused to store.
 *
 * So this test asserts the thing nobody had asserted: that what the generator
 * produces can actually be INGESTED. A document that cannot be saved is not a
 * document, and a tool that reports success for one is worse than a tool that
 * fails — the model repeats the claim to the user.
 */
const SPEC = {
    title: 'Report Annuale 2025',
    body: ['# Report', '', 'Fatturato 2.480.000 euro, crescita del 18,4 per cento.'].join('\n'),
    rows: [['Trimestre', 'Ricavi'], ['Q1', '510000'], ['Q2', '590000']],
    slides: [{ title: 'Sintesi', bullets: ['Fatturato in crescita'] }],
}

const BINARY = ['docx', 'xlsx', 'pptx', 'pdf'] as const

describe('every generated format survives the ingestion pipeline', () => {
    for (const format of BINARY) {
        it(`${format}: is accepted by the analyser that guards the Library`, async () => {
            const document = await generateTalosDocument({ format, ...SPEC })

            const analysis = await analyzeTalosMobileAttachment({
                bytes: document.bytes,
                name: document.fileName,
                declaredMediaType: document.mediaType,
            })

            expect(analysis.sha256).toMatch(/^[0-9a-f]{64}$/)
            expect(analysis.extension).toBe(format)
        }, 60_000)
    }

    for (const format of ['md', 'csv', 'html'] as const) {
        it(`${format}: the text formats too`, async () => {
            const document = await generateTalosDocument({ format, ...SPEC })
            const analysis = await analyzeTalosMobileAttachment({
                bytes: document.bytes,
                name: document.fileName,
                declaredMediaType: document.mediaType,
            })
            expect(analysis.extractedText.length).toBeGreaterThan(0)
        }, 30_000)
    }
})

describe('the exact document the owner asked for', () => {
    it('SOURCE-FILE-03 every advertised source extension survives the real ingestion guard', async () => {
        for (const format of TALOS_SOURCE_TEXT_FORMATS) {
            const body = `sample for .${format}\n`
            const document = await generateTalosDocument({
                format,
                title: `source.${format}`,
                body,
            })
            const analysis = await analyzeTalosMobileAttachment({
                bytes: document.bytes,
                name: document.fileName,
                declaredMediaType: document.mediaType,
            })

            expect(analysis.extension).toBe(format)
            expect(analysis.extractedText).toBe(body)
        }
    })

    it('SOURCE-FILE-03 a generated Python file survives the real ingestion guard', async () => {
        const document = await generateTalosDocument({
            format: 'py',
            title: 'patch_mock_gps_iterm.py',
            body: 'print("caffè")\n',
        })
        const analysis = await analyzeTalosMobileAttachment({
            bytes: document.bytes,
            name: document.fileName,
            declaredMediaType: document.mediaType,
        })

        expect(analysis.extension).toBe('py')
        expect(analysis.mediaType).toBe('text/plain')
        expect(analysis.extractedText).toBe('print("caffè")\n')
    })

    it('a long title with an en-dash still yields a storable pdf', async () => {
        // His file was "Report Annuale 2025 – Aurora Coffee Italia.pdf". The
        // dash and the length are the only differences from the case that
        // passes, so they are what gets tested rather than guessed at.
        const document = await generateTalosDocument({
            format: 'pdf',
            title: 'Report Annuale 2025 – Aurora Coffee Italia',
            body: Array.from({ length: 120 }, (_, index) =>
                `Riga ${index}: fatturato in crescita del 18,4 per cento sull'anno precedente.`).join('\n'),
        })
        expect(document.fileName).toBe('Report Annuale 2025 – Aurora Coffee Italia.pdf')
        const analysis = await analyzeTalosMobileAttachment({
            bytes: document.bytes,
            name: document.fileName,
            declaredMediaType: document.mediaType,
        })
        expect(analysis.extension).toBe('pdf')
    }, 60_000)
})

/*
 * ⭐⭐ Prova dell owner 10/12: «Crea presentazione» ⇒ il .pptx passava l analizzatore ma la COPIA PRIVATA
 * (attachmentFileStore, la sua lista di estensioni) lo rifiutava con TALOS_ATTACHMENT_EXTENSION_UNSUPPORTED.
 * Il test sopra guardava solo l analizzatore: qui ogni formato di document_create passa anche dalla copia.
 */
describe('DOC-STORE-01 ogni formato di document_create entra anche nella copia privata della Library', () => {
    function filesystem(): TalosFilesystemPort {
        return {
            mkdir: vi.fn().mockResolvedValue(undefined),
            readFile: vi.fn(),
            writeFile: vi.fn().mockResolvedValue(undefined),
            appendFile: vi.fn().mockResolvedValue(undefined),
            deleteFile: vi.fn().mockResolvedValue(undefined),
            stat: vi.fn(),
        }
    }
    for (const format of TALOS_DOCUMENT_FORMATS) {
        it(`${format}: la copia privata lo accetta`, async () => {
            const store = createAttachmentFileStore({ filesystem: filesystem() })
            const bytes = new TextEncoder().encode('x')
            const copy = await store.copyToPrivate({
                name: `Documento.${format}`, declaredMediaType: 'application/octet-stream', sizeBytes: bytes.byteLength,
                source: { kind: 'web-blob', blob: new Blob([bytes]) },
            }, 'file-1')
            expect(copy.privateUri).toBe(`talos-vault/files/file-1.${format}`)
        })
    }
    it('la copia rifiuta ancora ciò che nessuno produce', async () => {
        const store = createAttachmentFileStore({ filesystem: filesystem() })
        await expect(store.copyToPrivate({
            name: 'x.exe', declaredMediaType: 'application/octet-stream', sizeBytes: 1,
            source: { kind: 'web-blob', blob: new Blob([new Uint8Array([1])]) },
        }, 'file-1')).rejects.toThrow('TALOS_ATTACHMENT_EXTENSION_UNSUPPORTED')
    })
    it('un .pptx che non è una presentazione resta rifiutato dal controllo del contenuto', async () => {
        const docx = await generateTalosDocument({ format: 'docx', ...SPEC })
        await expect(analyzeTalosMobileAttachment({
            bytes: docx.bytes, name: 'Finta.pptx',
            declaredMediaType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
        })).rejects.toThrow('TALOS_ATTACHMENT_TYPE_MISMATCH')
        // anche senza un tipo dichiarato: decide la firma del contenuto, non il nome
        await expect(analyzeTalosMobileAttachment({ bytes: docx.bytes, name: 'Finta.pptx', declaredMediaType: '' }))
            .rejects.toThrow('TALOS_ATTACHMENT_TYPE_MISMATCH')
    }, 60_000)
})
