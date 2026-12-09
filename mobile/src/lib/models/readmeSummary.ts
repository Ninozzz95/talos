import { talosStripReadmeFrontmatter } from '@/lib/models/modelCardMarkdown'

const TALOS_README_SUMMARY_MAX_LENGTH = 320

/**
 * Riga 285: «BF16 &middot; NVFP4» sul Pad. Il README mescola HTML e markdown, e togliere i tag lasciava le entita'.
 * Si decodificano in TESTO, in un passo solo (`&amp;middot;` resta `&middot;`), e il riassunto si mostra con
 * `{{ }}`, mai con `v-html`: un `&lt;script&gt;` diventa i caratteri «<script>», non un elemento.
 */
const TALOS_README_ENTITIES: Readonly<Record<string, string>> = Object.freeze({
    amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', middot: '·', bull: '•', hellip: '…',
    mdash: '—', ndash: '–', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', laquo: '«', raquo: '»',
    times: '×', copy: '©', reg: '®', trade: '™', deg: '°', rarr: '→', larr: '←', check: '✓',
})

const TALOS_README_ENTITY = /&(#\d{1,7}|#x[0-9a-f]{1,6}|[a-z]+);/gi

function talosDecodeReadmeEntity(entity: string, body: string): string {
    if (body[0] !== '#') return TALOS_README_ENTITIES[body.toLowerCase()] ?? entity
    const code = body[1] === 'x' || body[1] === 'X' ? parseInt(body.slice(2), 16) : Number(body.slice(1))
    return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : entity
}

function talosCleanReadmeBlock(block: string): string {
    return block
        .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
        .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
        .replace(/<[^>]*>/g, ' ')
        .replace(/^[#>\s]*/, '')
        .replace(/^[-*+]\s+/gm, '')
        .replace(/[*_`]/g, '')
        .replace(/https?:\/\/\S+/g, ' ')
        .replace(TALOS_README_ENTITY, talosDecodeReadmeEntity)
        .replace(/\s+/g, ' ')
        .trim()
}

function talosReadmeWordCount(text: string): number {
    return (text.match(/[\p{L}]{3,}/gu) ?? []).length
}

export function talosReadmeSummary(markdown: string): string | null {
    if (typeof markdown !== 'string' || markdown.trim() === '') return null
    // Lo stesso taglio che usa la scheda intera: il riassunto e la scheda devono
    // essere d'accordo su dove comincia il testo.
    const withoutFrontmatter = talosStripReadmeFrontmatter(markdown)
    const summary = withoutFrontmatter
        .split(/\r?\n\s*\r?\n/)
        .map((block) => block.trim())
        .filter((block) => block !== '' && !/^(?:```|~~~|\|)/.test(block))
        .map(talosCleanReadmeBlock)
        .find((text) => text.length > 40 && talosReadmeWordCount(text) >= 8)

    if (!summary) return null
    return summary.slice(0, TALOS_README_SUMMARY_MAX_LENGTH).trim()
}
