/**
 * Tailwind reads the app and the mockups that borrow its sheet, never the
 * vendored submodules.
 *
 * ## The defect this test keeps closed (06/11/2026)
 *
 * The phone build stopped at the initial-CSS gate: 240138 bytes over a 240000
 * ceiling. Measured, not guessed: the lane head built in a fresh worktree
 * gives 154024 bytes. The other 86114 were not the app's: Tailwind v4 scans
 * every non-ignored file under `mobile/`, and the llama.cpp submodule (checked
 * out on every machine that builds the APK, because Gradle needs it) carries
 * its own Svelte web UI written with shadcn and Tailwind (`tools/ui`). 657 of
 * its utilities landed in the phone's render-blocking first sheet (+85961);
 * an uncommitted mockup added the last 153 (three `--text-*` variables).
 * The three merges suspected at first added 0 bytes.
 *
 * The mockups are NOT excluded, on purpose: each one imports `src/style.css`
 * from its `mockup.css` and gets its Tailwind classes from that sheet's scan,
 * so excluding `mockup/` would leave the approved mockups unstyled. They cost
 * 1550 bytes; the first draft of this cure excluded them and was reverted.
 *
 * The gate alone cannot keep this closed: in a worktree without the submodule
 * checked out it stays green. This test reads the source instead, so it is red
 * on every machine.
 *
 * Pattern: opencode `packages/ui/src/styles/tailwind/index.css:4-19` (source
 * registered explicitly, `@source not` for what is not the app); Hermes
 * `web/src/index.css:11-13` registers its design-system bundle by hand for the
 * same reason, Tailwind scanning only what it is told belongs to the UI.
 */
import { describe, expect, it } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join, relative, resolve, sep } from 'node:path'

const MOBILE = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const REPO = join(MOBILE, '..')
const STYLE = join(MOBILE, 'src', 'style.css')

/** Folders excluded with `@source not "<path>"`, resolved from the stylesheet. */
function excluded(): string[] {
    const css = readFileSync(STYLE, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
    return [...css.matchAll(/@source\s+not\s+["']([^"']+)["']\s*;/g)].map((m) =>
        resolve(dirname(STYLE), m[1]),
    )
}

const covered = (path: string, by: string[]) =>
    by.some((dir) => path === dir || path.startsWith(dir + sep))

/** Submodules that live under `mobile/`, from the repo's `.gitmodules`. */
function mobileSubmodules(): string[] {
    const text = readFileSync(join(REPO, '.gitmodules'), 'utf8')
    return [...text.matchAll(/^\s*path\s*=\s*(\S+)\s*$/gm)]
        .map((m) => resolve(REPO, m[1]))
        .filter((p) => p.startsWith(MOBILE + sep))
}

function filesUnder(dir: string): string[] {
    const out: string[] = []
    for (const name of readdirSync(dir)) {
        const p = join(dir, name)
        if (statSync(p).isDirectory()) out.push(...filesUnder(p))
        else out.push(p)
    }
    return out
}

describe('Tailwind source scope of the phone first sheet', () => {
    it('excludes every git submodule under mobile/ (llama.cpp ships its own Tailwind web UI)', () => {
        const subs = mobileSubmodules()
        expect(subs.length).toBeGreaterThan(0)
        const not = excluded()
        const missing = subs.filter((p) => !covered(p, not)).map((p) => relative(MOBILE, p))
        expect(missing).toEqual([])
    })

    it('keeps scanning every mockup that borrows this sheet (excluding one leaves it unstyled)', () => {
        const not = excluded()
        const dir = join(MOBILE, 'mockup')
        const borrowers = readdirSync(dir)
            .map((name) => join(dir, name, 'mockup.css'))
            .filter((css) => {
                try { return /@import\s+["']\.\.\/\.\.\/src\/style\.css["']/.test(readFileSync(css, 'utf8')) } catch { return false }
            })
            .map((css) => dirname(css))
        expect(borrowers.length).toBeGreaterThan(0)
        expect(borrowers.filter((d) => covered(d, not)).map((d) => relative(MOBILE, d))).toEqual([])
    })

    it('never excludes app code: no app file imports from an excluded folder, and src/ itself is scanned', () => {
        const not = excluded()
        expect(not.length).toBeGreaterThan(0)
        expect(covered(join(MOBILE, 'src'), not)).toBe(false)
        expect(covered(join(MOBILE, 'index.html'), not)).toBe(false)
        const offenders: string[] = []
        for (const file of filesUnder(join(MOBILE, 'src'))) {
            if (!/\.(vue|ts|tsx|js|mjs|css)$/.test(file)) continue
            const text = readFileSync(file, 'utf8')
            // `from '…'`, side-effect `import '…'`, `import('…')` and CSS `@import '…'` (mutant M7 of 06/11: a bare
            // side-effect import slipped past a pattern that knew only `from`)
            for (const m of text.matchAll(/(?:from\s+|import\s*\(?\s*|@import\s+)["']([^"']+)["']/g)) {
                const spec = m[1]
                if (!spec.startsWith('.')) continue
                if (covered(resolve(dirname(file), spec), not)) offenders.push(`${relative(MOBILE, file)} -> ${spec}`)
            }
        }
        expect(offenders).toEqual([])
    })
})
