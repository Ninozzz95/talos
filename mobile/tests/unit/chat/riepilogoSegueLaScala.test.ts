/** The mono boxes of the step summary had a fixed size: every size must follow the text size chosen in Appearance. */
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const vue = readFileSync(resolve(__dirname, '../../../src/components/chat/TalosMobileRiepilogoPassi.vue'), 'utf8')
const stile = readFileSync(resolve(__dirname, '../../../src/style.css'), 'utf8')

const SCALA = 'var(--talos-ui-scale, 1)'

/** The value of a `--text-*` token in style.css: the token is only good if it carries the scale itself. */
const valoreDelToken = (nome: string) => stile.match(new RegExp(`^\\s*${nome}:\\s*(.+);`, 'm'))?.[1] ?? ''

describe('step summary and text size', () => {
    it('has no fixed size left: each font declaration carries the scale, directly or through a --text token', () => {
        const valori = [...vue.matchAll(/(?:^|[\s;{])font(?:-size)?:\s*([^;}]+)/gm)]
            .map((m) => m[1]!.trim())
            .filter((v) => v !== 'inherit')
        // the mono boxes use the shorthand (size/line-height): if they vanish, this test looks at nothing
        expect(valori.filter((v) => /\/\d/.test(v)).length).toBeGreaterThanOrEqual(2)
        for (const valore of valori) {
            const token = valore.match(/var\((--text-[\w-]+)\)/)?.[1]
            expect(token ? valoreDelToken(token) : valore, valore).toContain(SCALA)
        }
    })
})
