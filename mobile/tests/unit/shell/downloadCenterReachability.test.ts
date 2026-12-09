import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const surfaces = [
    'TalosMobileHeader.vue',
    'TalosMobileImmersiveChrome.vue',
    'TalosMobileSidebar.vue',
    'TalosTabletSidebar.vue',
    // ⛔ NON il foglio delle stazioni: owner 2026-09-14, campanella e download «solo dalla chat».
] as const

describe('Download Center reachability', () => {
    it('C45-RED-03 mounts the same lazy trigger in the four chrome surfaces that keep it', () => {
        for (const file of surfaces) {
            const source = readFileSync(resolve(process.cwd(), 'src/components/shell', file), 'utf8')
            expect(source, file).toContain(
                "import('@/components/shell/TalosMobileDownloadRing.vue')",
            )
            expect(source, file).toContain('<TalosMobileDownloadRing')
            expect(source, file).not.toContain(
                "import TalosMobileDownloadRing from '@/components/shell/TalosMobileDownloadRing.vue'",
            )
        }
    })
})
