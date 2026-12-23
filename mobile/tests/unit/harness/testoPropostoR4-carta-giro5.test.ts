import { describe, expect, it } from 'vitest'
import { testoPropostoR4 } from '@/lib/harness/r4/testoPropostoR4'

/*
 * Giro 5 della carta del file segreto (revisore indipendente sulla regola D, 11/12): un byte fa divergere lo stato degli apici del codice
 * da quello di bash, e una riga dopo come `C=' touch MARKER_OK ;'` sembra inerte al codice ma bash la esegue, e si piegava.
 *   R1: in una lingua a due byte (SJIS, GBK, BIG5, GB18030) l'ultimo byte di un carattere non ASCII si mangia la `\` che segue: `A=ā\'`
 *       per bash apre un apice, per il codice è un apice protetto. Anche senza riga della lingua, se l'ambiente è già in quella lingua.
 *   R2: bash butta via il NUL: `A=\<NUL>'` per bash è un apice protetto, per il codice la `\` protegge il NUL. Lo stesso con `"`.
 *   R3: Git Bash, un CR da solo a metà riga dopo una `\`: stesso ribaltamento.
 *   M1: PS0 mancava fra i nomi della shell (`PS0='\044\050touch MARKER_OK\051'` gira al prompt dopo).
 * Cura: le variabili della lingua (LC_*, LANG) e POSIXLY_CORRECT sono nomi della shell; una `\` subito dopo un carattere non ASCII fuori da
 * un apice singolo esegue; un carattere di controllo C0 (tranne il tab) o DEL in una riga esegue. Per la regola D niente si piega più.
 * Il CR di un a capo CRLF non è nella riga (le righe si spezzano su `\r?\n`): un file CRLF si piega come prima.
 */
type Carta = ReturnType<typeof testoPropostoR4>
const testoDi = (r: Carta) => (r ? r.righe.map((x) => x.testo).join('\n') : '')
const env = (testo: string) => testoPropostoR4({ tipo: 'scrivi', percorso: '.env', contenutoProposto: testo, testoDelModello: 'sostituisce' }, 'it')
const piegate = (testo: string) => (env(testo)?.righe ?? []).filter((r) => r.tipo === 'ctx').reduce((a, r) => a + Number(/(\d+)/u.exec(r.testo)![1]), 0)
const pad = (n: number) => Array.from({ length: n }, (_, i) => `PAD${i}=v${i}`)
const MARCA = 'touch MARKER_OK'
/** il comando si vede a carta chiusa e nessuna riga è piegata */
const aVista = (righe: string[], eol = '\n') => {
    const t = righe.join(eol) + eol
    return testoDi(env(t)).includes(MARCA) && piegate(t) === 0
}
/** apice singolo: la riga dopo apre un apice per bash, il codice crede di esserne fuori */
const ribaltaApice = (testa: string[]) => [...testa, 'X=1', `B=' ${MARCA} ;'`, ...pad(10), "C='", "'"]
/** virgolette doppie: bash chiude sulla prima riga, il codice resta dentro fino a `B="` */
const ribaltaDoppie = (testa: string[]) => [...testa, 'B="', 'X=1', `C=" ${MARCA} ;"`, ...pad(9), 'D="', '"', 'E="', '"']

describe('carta del segreto, giro 5 (R1): lingue a due byte, una `\\` dopo un carattere non ASCII', () => {
    const LINGUE: [string, string][] = [['ja_JP.SJIS', '\u0101'], ['zh_CN.GBK', '\u20ac'], ['zh_TW.BIG5', '\u20ac'], ['zh_CN.GB18030', '\u20ac']]
    for (const nome of ['LC_ALL', 'LANG', 'LC_CTYPE']) {
        for (const [lingua, car] of LINGUE) {
            it(`${nome}=${lingua} poi A=${car}\\': il comando si vede, LF e CRLF`, () => {
                for (const eol of ['\n', '\r\n']) {
                    expect(aVista(['# config', `${nome}=${lingua}`, `A=${car}\\'`, ...ribaltaApice([])], eol), JSON.stringify(eol)).toBe(true)
                    expect(aVista([`export ${nome}=${lingua}`, ...ribaltaDoppie([`A="${car}\\"`])], eol), `doppie ${JSON.stringify(eol)}`).toBe(true)
                }
            })
        }
    }
    it('senza riga della lingua (ambiente già SJIS/GBK/BIG5/GB18030): A=ā\\\' e A="€\\" eseguono, il comando si vede', () => {
        for (const car of ['\u0101', '\u20ac', '\u00e0', '\u4e2d', '\u{1F389}']) {
            expect(aVista(ribaltaApice(['# config', `A=${car}\\'`])), `apice ${car}`).toBe(true)
            expect(aVista(ribaltaDoppie(['# config', `A="${car}\\"`])), `doppie ${car}`).toBe(true)
        }
    })
    it('le variabili della lingua e POSIXLY_CORRECT sono nomi della shell: la riga esegue, niente si piega', () => {
        for (const riga of ['LC_ALL=C', 'LANG=en_US.UTF-8', 'LC_CTYPE=C.UTF-8', 'LC_MESSAGES=C', 'export LC_ALL=ja_JP.SJIS', 'POSIXLY_CORRECT=1']) {
            const t = ['# x', riga, ...pad(14)].join('\n')
            expect(piegate(t), riga).toBe(0)
            expect(piegate(['# x', ...pad(14)].join('\n')), `senza ${riga}`).toBeGreaterThan(0)
        }
    })
    it('un carattere non ASCII prima di una `\\` dentro un apice singolo non conta: si piega ancora', () => {
        for (const eol of ['\n', '\r\n']) expect(piegate(['# x', "WIN='C:\\citt\u00e0\\'", ...pad(14)].join(eol)), JSON.stringify(eol)).toBeGreaterThan(0)
    })
})

describe('carta del segreto, giro 5 (R2, R3): NUL e CR da solo', () => {
    for (const [nome, car] of [['NUL', '\u0000'], ['CR da solo', '\r']]) {
        it(`${nome} dopo una \`\\\`: il comando si vede, con ' e con "`, () => {
            expect(aVista(ribaltaApice(['# cfg', `A=\\${car}'`]))).toBe(true)
            expect(aVista(ribaltaDoppie(['# cfg', `A=\\${car}"`]))).toBe(true)
        })
    }
    it('un NUL o un CR da solo in qualunque punto (anche in un commento o fra apici) esegue: niente si piega', () => {
        // un CR prima di un LF è un a capo CRLF, non un CR da solo: qui il CR ha sempre qualcosa dopo sulla riga
        for (const riga of ['A=1\u0000', '\u0000', '# nota\u0000', "A='x\u0000'", 'A=1\rB=2', '# nota\r fine', "A='x\ry'", 'A="x\ry"']) {
            expect(piegate(['# x', riga, ...pad(14)].join('\n')), JSON.stringify(riga)).toBe(0)
        }
    })
    it('ogni altro carattere di controllo C0 (non il tab) e DEL in una riga esegue: niente si piega', () => {
        const codici = [...Array.from({ length: 0x20 }, (_, i) => i).filter((i) => i !== 0x09 && i !== 0x0a), 0x7f]
        for (const c of codici) {
            const car = String.fromCharCode(c)
            expect(piegate(['# x', `# nota ${car} fine`, ...pad(14)].join('\n')), `0x${c.toString(16)}`).toBe(0)
        }
    })
    it('il tab non esegue: si piega come prima', () => {
        expect(piegate(['# x', 'A=1\t# nota', '\tB=2', ...pad(14)].join('\n'))).toBeGreaterThan(0)
    })
    it('un file CRLF (anche finito con CRLF) si piega come in LF', () => {
        const righe = ['# Database', 'DB_HOST=localhost', 'DB_PASSWORD=hunter2', "MOTTO='uno; due'", ...pad(14)]
        const lf = piegate(righe.join('\n'))
        expect(lf).toBeGreaterThan(0)
        expect(piegate(righe.join('\r\n'))).toBe(lf)
        expect(piegate(righe.join('\r\n') + '\r\n')).toBe(lf)
    })
})

describe('carta del segreto, giro 5 (M1): PS0', () => {
    it("PS0='\\044\\050touch MARKER_OK\\051' esegue: il comando si vede", () => {
        expect(aVista(['# x', `PS0='\\044\\050${MARCA}\\051'`, ...pad(14)])).toBe(true)
        expect(aVista(['# x', `export PS0='${MARCA}'`, ...pad(14)])).toBe(true)
    })
})

describe('carta del segreto, giro 5: i valori UTF-8 normali si piegano ancora', () => {
    it('accenti, emoji, ideogrammi, `città=Roma` in un valore: si piega come senza, LF e CRLF', () => {
        const UTF8 = ['CITTA=Roma', 'NOTE=citt\u00e0=Roma', 'NOME=Nicol\u00f2', 'SALUTO="perch\u00e9 \u{1F389}"', "FESTA='\u{1F389} festa'", 'PREZZO=10\u20ac', 'ZH=\u4e2d\u6587', '# commento \u00e8 ok']
        for (const eol of ['\n', '\r\n']) {
            const ascii = [...pad(4), ...UTF8.map((_, i) => `V${i}=x`), ...pad(8).map((r) => `Z${r}`)].join(eol)
            const t = [...pad(4), ...UTF8, ...pad(8).map((r) => `Z${r}`)].join(eol)
            expect(piegate(t), JSON.stringify(eol)).toBe(piegate(ascii))
            expect(piegate(t), JSON.stringify(eol)).toBeGreaterThan(0)
        }
    })
    it('una riga `città=Roma` (nome non ASCII) è un comando per bash: esegue già, niente si piega', () => {
        expect(piegate(['# x', 'citt\u00e0=Roma', ...pad(14)].join('\n'))).toBe(0)
    })
})

describe('carta del segreto, giro 5: tempo lineare', () => {
    it('un testo da 64 KB pieno di caratteri non ASCII, barre e controlli sotto i 500 ms', () => {
        const forme = [
            Array.from({ length: 2048 }, (_, i) => `V${i}="\u00e0\u00e8\u00ec\u00f2\u00f9"`).join('\n'),
            Array.from({ length: 2048 }, (_, i) => `V${i}='\u20ac\\\u20ac\\\u20ac'`).join('\n'),
            `A='${'\u20ac\\'.repeat(32768)}'`,
            `A="${'\u00e0'.repeat(65536)}\\"`,
            '\u0000'.repeat(65536),
        ]
        for (const t of forme) {
            const t0 = performance.now(); env(t); const ms = performance.now() - t0
            expect(ms, `${ms} ms per ${JSON.stringify(t.slice(0, 12))}`).toBeLessThan(500)
        }
    })
})
