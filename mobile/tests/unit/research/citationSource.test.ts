import { readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { citationSource } from '@/lib/research/citationSource'

describe('the source behind a saved citation number', () => {
    const sources = ['first', 'second', 'third']

    it('CITATION-01 counts from 1 and gives the array position beside the source', () => {
        expect(citationSource(sources, 1)).toEqual({ source: 'first', index: 0 })
        expect(citationSource(sources, 3)).toEqual({ source: 'third', index: 2 })
    })

    it('CITATION-02 never invents a source for a number that leads nowhere', () => {
        for (const number of [0, -1, 4, 1.5, Number.NaN, '1', null, undefined]) {
            expect(citationSource(sources, number), String(number)).toBeNull()
        }
        expect(citationSource([], 1)).toBeNull()
    })

    it('CITATION-03 gate: no other file turns the saved number into a position by itself', () => {
        const root = resolve(process.cwd(), 'src')
        const own = /\[[^\]\n]*\bsourceIndex\b[^\]\n]*\]|\bsourceIndex\s*-\s*1\b/u
        const files = readdirSync(root, { recursive: true, encoding: 'utf8' })
            .filter((name) => /\.(?:ts|vue)$/u.test(name))
        expect(files.length).toBeGreaterThan(100)
        const offenders = files
            .filter((name) => !name.replaceAll('\\', '/').endsWith('lib/research/citationSource.ts'))
            .filter((name) => own.test(readFileSync(join(root, name), 'utf8')))
        expect(offenders).toEqual([])
    })
})
