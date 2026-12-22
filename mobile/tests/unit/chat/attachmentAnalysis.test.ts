import { describe, expect, it } from 'vitest'
import { analyzeTalosMobileAttachment } from '@/lib/chat/attachmentAnalysis'
import JSZip from 'jszip'
import { realDocxFixture, realPdfFixture } from '../../fixtures/attachmentDocuments'
import { generateTalosDocument } from '@/lib/documents/documentGenerator'

describe('analyzeTalosMobileAttachment', () => {
    it('AV-05 accepts bounded UTF-8 text and returns a real SHA-256 digest', async () => {
        const analysis = await analyzeTalosMobileAttachment({
            bytes: new TextEncoder().encode('hello TALOS'),
            name: 'notes.txt',
            declaredMediaType: 'text/plain',
        })
        expect(analysis).toEqual({
            mediaType: 'text/plain',
            extension: 'txt',
            sha256: 'a48e86e183887f66f525acbef8cba3512de5d5dc7501c726370ca3185de4a5a3',
            extractedText: 'hello TALOS',
            pageCount: null,
        })
    })

    it('AV-05 rejects invalid UTF-8 instead of silently repairing it', async () => {
        await expect(analyzeTalosMobileAttachment({
            bytes: new Uint8Array([0xc3, 0x28]),
            name: 'broken.txt',
            declaredMediaType: 'text/plain',
        })).rejects.toThrow('TALOS_ATTACHMENT_TEXT_INVALID_UTF8')
    })

    it('AV-05 detects a PNG signature and rejects a spoofed declared PDF type', async () => {
        const png = new Uint8Array([
            0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
            0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
            0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
            0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4,
            0x89,
        ])
        await expect(analyzeTalosMobileAttachment({
            bytes: png,
            name: 'spoofed.pdf',
            declaredMediaType: 'application/pdf',
        })).rejects.toThrow('TALOS_ATTACHMENT_TYPE_MISMATCH')
    })

    it('AV-05 extracts bounded text and page count from a real PDF fixture', async () => {
        const analysis = await analyzeTalosMobileAttachment({
            bytes: realPdfFixture(),
            name: 'evidence.pdf',
            declaredMediaType: 'application/pdf',
        })

        expect(analysis.mediaType).toBe('application/pdf')
        expect(analysis.extension).toBe('pdf')
        expect(analysis.extractedText).toBe('TALOS PDF evidence')
        expect(analysis.pageCount).toBe(1)
        expect(analysis.sha256).toMatch(/^[a-f0-9]{64}$/)
    }, 15_000)

    it('AV-05 extracts bounded text from a real DOCX fixture', async () => {
        const analysis = await analyzeTalosMobileAttachment({
            bytes: realDocxFixture(),
            name: 'evidence.docx',
            declaredMediaType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        })

        expect(analysis.mediaType).toBe('application/vnd.openxmlformats-officedocument.wordprocessingml.document')
        expect(analysis.extension).toBe('docx')
        expect(analysis.extractedText?.trim()).toBe('TALOS DOCX evidence')
        expect(analysis.pageCount).toBeNull()
        expect(analysis.sha256).toMatch(/^[a-f0-9]{64}$/)
    })

    /*
     * ⛔ Terza revisione privacy 0.1.54 (B3): un .pptx/.xlsx veniva accettato se file-type vedeva un ZIP col tipo giusto in
     * [Content_Types].xml; un pacchetto Android (classes.dex, META-INF/) o uno script travestito passava come presentazione.
     * Ora serve la parte principale dichiarata (ppt/presentation.xml, xl/workbook.xml) e niente parti di un eseguibile.
     */
    const PPTX = 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
    const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    function tipi(principale: string, parte: string): string {
        return '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
            + `<Override PartName="/${parte}" ContentType="${principale}"/></Types>`
    }
    async function zip(voci: Record<string, string>): Promise<Uint8Array> {
        const z = new JSZip()
        z.file('[Content_Types].xml', voci['[Content_Types].xml']!)
        for (const [nome, corpo] of Object.entries(voci)) if (nome !== '[Content_Types].xml') z.file(nome, corpo)
        return z.generateAsync({ type: 'uint8array' })
    }

    it('B3-POLY-01 un pptx poliglotta (solo i tipi, con classes.dex e META-INF) si rifiuta', async () => {
        const bytes = await zip({
            '[Content_Types].xml': tipi('application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml', 'ppt/presentation.xml'),
            'classes.dex': 'dex\n035\0', 'META-INF/MANIFEST.MF': 'Manifest-Version: 1.0', 'payload.sh': '#!/bin/sh\necho x',
        })
        await expect(analyzeTalosMobileAttachment({ bytes, name: 'presentazione.pptx', declaredMediaType: PPTX }))
            .rejects.toThrow('TALOS_ATTACHMENT_TYPE_MISMATCH')
    })

    it('B3-POLY-02 la parte principale c è ma accanto a un eseguibile Android: rifiutato', async () => {
        const bytes = await zip({
            '[Content_Types].xml': tipi('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml', 'xl/workbook.xml'),
            'xl/workbook.xml': '<workbook/>', 'classes.dex': 'dex\n035\0',
        })
        await expect(analyzeTalosMobileAttachment({ bytes, name: 'conti.xlsx', declaredMediaType: XLSX }))
            .rejects.toThrow('TALOS_ATTACHMENT_TYPE_MISMATCH')
        const conMeta = await zip({
            '[Content_Types].xml': tipi('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml', 'xl/workbook.xml'),
            'xl/workbook.xml': '<workbook/>', 'META-INF/CERT.RSA': 'x',
        })
        await expect(analyzeTalosMobileAttachment({ bytes: conMeta, name: 'conti.xlsx', declaredMediaType: XLSX }))
            .rejects.toThrow('TALOS_ATTACHMENT_TYPE_MISMATCH')
    })

    it('B3-POLY-03 i tipi dicono xlsx ma la parte principale manca: rifiutato', async () => {
        const bytes = await zip({
            '[Content_Types].xml': tipi('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml', 'xl/workbook.xml'),
            'payload.sh': '#!/bin/sh',
        })
        await expect(analyzeTalosMobileAttachment({ bytes, name: 'conti.xlsx', declaredMediaType: XLSX }))
            .rejects.toThrow('TALOS_ATTACHMENT_TYPE_MISMATCH')
    })

    it('B3-POLY-05 la parte principale c è ma i tipi la registrano altrove: rifiutato', async () => {
        const bytes = await zip({
            '[Content_Types].xml': tipi('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml', 'xl/altro.xml'),
            'xl/workbook.xml': '<workbook/>', 'xl/altro.xml': '<x/>',
        })
        await expect(analyzeTalosMobileAttachment({ bytes, name: 'conti.xlsx', declaredMediaType: XLSX }))
            .rejects.toThrow('TALOS_ATTACHMENT_TYPE_MISMATCH')
    })

    it('B3-POLY-04 pptx e xlsx veri passano ancora', async () => {
        for (const format of ['pptx', 'xlsx'] as const) {
            const documento = await generateTalosDocument({
                format, title: 'Prova', body: 'corpo', rows: [['a', 'b'], ['1', '2']], slides: [{ title: 'Uno', bullets: ['x'] }],
            })
            const analysis = await analyzeTalosMobileAttachment({ bytes: documento.bytes, name: documento.fileName, declaredMediaType: documento.mediaType })
            expect(analysis.extension).toBe(format)
        }
    }, 60_000)
})
