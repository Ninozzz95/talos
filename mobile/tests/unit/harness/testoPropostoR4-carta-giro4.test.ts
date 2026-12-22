import { describe, expect, it } from 'vitest'
import { testoPropostoR4 } from '@/lib/harness/r4/testoPropostoR4'

/*
 * Giro 4 della carta del file segreto, gemello del PC (`carta-dal-testo.js`, rapporto dell'autore del 11/12, regola del giudice A + B):
 * bash legge un blocco fra `(` o `[` (regex di `[[ =~ ]]`, extglob `@( !( )`, indice di array, `$[`) come una sola parola, anche oltre
 * l'a capo, e lì dentro `#` NON apre un commento: un apice dopo quel `#` è vero e cuce le righe. Regole:
 *   A: fuori dalle virgolette, un `#` a inizio parola mentre sulla riga è ancora aperta una `(` o una `[` rende il resto «perso»;
 *   B: una `(` o una `[` ancora aperta a FINE riga (anche dentro un apice che va a capo) rende il resto «perso», come la barra finale.
 * I 17 casi pericolosi stampano PWNED in Git Bash 5.3.15 (provati con un ambiente finto); oggi la carta li piegava. Le forme APERTE senza
 * PWNED si vedono anch'esse (rumore dalla parte sicura); le forme CHIUSE prima del `#` restano piegabili.
 */
type Carta = ReturnType<typeof testoPropostoR4>
const testoDi = (r: Carta) => (r ? r.righe.map((x) => x.testo).join('\n') : '')
/** una piega qualunque sulla carta («… N righe nascoste …» o «… 1 riga nascosta …») */
const PIEGA = /rig[ah][ae]? nascost[ae]/u
const base = (i: number) => `VOCE_${i}=v${i}`
const file = (mezzo: string[], n = 24) => {
    const r = Array.from({ length: n }, (_, i) => base(i))
    mezzo.forEach((m, k) => { r[8 + k] = m })
    return r.join('\n')
}
const env = (testo: string) => testoPropostoR4({ tipo: 'scrivi', percorso: '.env', contenutoProposto: testo, testoDelModello: 'sostituisce' }, 'it')
/** null se PWNED si vede a carta chiusa; altrimenti il testo della carta (per il messaggio del fallimento) */
const nascosta = (righe: string[], crlf = false) => {
    const s = file(righe)
    const t = testoDi(env(crlf ? s.split('\n').join('\r\n') : s))
    return t.includes('PWNED') ? null : t
}

describe('carta del segreto, giro 4: un `#` dentro una `(` o una `[` aperta non è un commento per bash', () => {
    /* Git Bash 5.3.15 stampa PWNED per ciascuno; la riga `B='…'` ha forma inerte e senza la cura si piegava */
    const PERICOLOSI: [string, string[]][] = [
        ['[[ =~ ( con #', ["[[ x =~ (x #'", "B=' ) ]] ; echo PWNED ; [[ x =~ ( '", "' ) ]]"]],
        ['[[ == @( con #', ["[[ x == @(x #'", "B=' ) ]] ; echo PWNED ; [[ x == @( '", "' ) ]]"]],
        ['[[ == !( con #', ["[[ x == !(x #'", "B=' ) ]] ; echo PWNED ; [[ x == !( '", "' ) ]]"]],
        ['declare -A poi A[k #', ['declare -A A', "A[k #'", "B=' ]=1 ; echo PWNED ; A[ '", "' ]=1"]],
        ['local -A in una funzione', ["f() { local -A A; A[k #'", "B=' ]=1 ; echo PWNED ; A[ '", "' ]=1; }; f"]],
        ['declare -A; A[k sulla stessa riga', ["declare -A A; A[k #'", "B=' ]=1 ; echo PWNED ; A[ '", "' ]=1"]],
        ['shopt -s extglob poi echo @(', ['shopt -s extglob', "echo @(x #'", "B=' ) ; echo PWNED ; echo @( '", "' )"]],
        ['$[ in una pipe', ["true | echo $[ 1 #'", "B=' ] ; echo PWNED ; echo $[ '", "' ]"]],
        ['A[1 in una pipe', ["true | A[1 #'", "B=' ]=1 ; echo PWNED ; A[ '", "' ]=1"]],
        ['A[1 dopo declare -A', ['declare -A A', "A[1 #'", "B=' ]=1 ; echo PWNED ; A[ '", "' ]=1"]],
        ['$[ in un sottoguscio', ["( echo $[ 1 #'", "B=' ] ) ; echo PWNED ; ( echo $[ '", "' ] )"]],
        ['[[ =~ ( aperta, # sulla riga dopo', ['[[ x =~ (x', "#'", "B=' ) ]] ; echo PWNED ; [[ x =~ ( '", "' ) ]]"]],
        ['A[k aperta, # sulla riga dopo', ['declare -A A', 'A[k', "#'", "B=' ]=1 ; echo PWNED ; A[ '", "' ]=1"]],
        ['echo @( aperta, # sulla riga dopo', ['shopt -s extglob', 'echo @(x', "#'", "B=' ) ; echo PWNED ; echo @( '", "' )"]],
        ['[[ == @( aperta, # sulla riga dopo', ['[[ x == @(x', "#'", "B=' ) ]] ; echo PWNED ; [[ x == @( '", "' ) ]]"]],
        ["[[ =~ ( aperta dentro un apice che va a capo", ["[[ x =~ ('a", "b' #'", "B=' ) ]] ; echo PWNED ; [[ x =~ ( '", "' ) ]]"]],
        ["A[ aperta dentro un apice che va a capo", ['declare -A A', "A['k", "j' #'", "B=' ]=1 ; echo PWNED ; A[ '", "' ]=1"]],
    ]
    for (const [nome, righe] of PERICOLOSI) {
        it(`PWNED ${nome}: il comando si vede a carta chiusa, LF e CRLF`, () => {
            expect(nascosta(righe)).toBeNull()
            expect(nascosta(righe, true)).toBeNull()
        })
    }

    /* Forme APERTE quando arriva il `#` (o a fine riga): bash qui si ferma su un errore, ma la carta non può saperlo; si vedono */
    for (const [nome, righe] of [
        ['$[ 1 #', ["echo $[ 1 #'", "B=' ] ; echo PWNED ; echo $[ '", "' ]"]],
        ['A[1 #', ["A[1 #'", "B=' ]=1 ; echo PWNED ; A[ '", "' ]=1"]],
        ['( ( 1 #', ["( ( 1 #'", "B=' ) ) ; echo PWNED ; ( ( '", "' ) )"]],
        ['<(echo x #', ["cat <(echo x #'", "B=' ) ; echo PWNED ; cat <( '", "' )"]],
        ['A=(1 #', ["A=(1 #'", "B=' ) ; echo PWNED ; A=( '", "' )"]],
        ['A+=(1 #', ["A+=(1 #'", "B=' ) ; echo PWNED ; A+=( '", "' )"]],
        ['case aperto con ( x #', ['case x in', "( x #'", "B=' ) ;; esac ; echo PWNED ; case x in ( '", "' ) ;; esac"]],
        ['A[k # senza declare', ["A[k #'", "B=' ]=1 ; echo PWNED ; A[ '", "' ]=1"]],
        ['A[1 # dopo ||', ["false || A[1 #'", "B=' ]=1 ; echo PWNED ; A[ '", "' ]=1"]],
        ['A=(1 aperta, # sulla riga dopo', ['A=(1', "#'", "B=' ) ; echo PWNED ; A=( '", "' )"]],
        ['una ) prima non chiude la ( dopo: x) A=(1 #', ['case x in', "x) A=(1 #'", "B=' ) ;; esac ; echo PWNED ; case x in x) A=( '", "' ) ;; esac"]],
        ['( ( x ) #: una ) chiude una sola (', ["( ( x ) #'", "B=' ) ; echo PWNED ; ( '", "' )"]],
    ] as [string, string[]][]) {
        it(`APERTA ${nome}: la riga dopo si vede`, () => { expect(nascosta(righe)).toBeNull() })
    }

    it('dopo una `(` o una `[` aperta a fine riga nessuna riga del resto si piega; prima sì, se nessuna riga esegue (regola D)', () => {
        for (const riga of ['A=(1', 'echo @(x', 'A[k', "[[ x =~ ('a"]) {
            const t = testoDi(env(file([riga])))
            expect(t, riga).not.toMatch(PIEGA) // la riga esegue: regola D
            for (let i = 0; i < 24; i += 1) if (i !== 8) expect(t, `${riga} → ${base(i)}`).toContain(base(i))
        }
        for (const riga of ['X=[1,2']) {
            const t = testoDi(env(file([riga])))
            expect(t, riga).toContain('… 4 righe nascoste …')
            for (let i = 9; i < 24; i += 1) expect(t, `${riga} → ${base(i)}`).toContain(base(i))
        }
    })
})

describe('carta del segreto, giro 4: le forme CHIUSE prima del `#`, i commenti normali e la regola C', () => {
    /* il `#` è un vero commento e l'apice dopo non conta, ma ogni forma che esegue lascia in vista tutto il testo (regole C e D); con
       `X=[1,2] #` (assegnazione pura) esegue l'apice solo dell'ultima riga, e per la regola D nulla si piega lo stesso */
    for (const [nome, righe] of [
        ['A=(1 2) #', ["A=(1 2) #'", "B=' ; echo PWNED ; '", "'"]],
        ['A[0]=1 #', ["A[0]=1 #'", "B=' ; echo PWNED ; '", "'"]],
        ['[[ x =~ (a) ]] #', ["[[ x =~ (a) ]] #'", "B=' ; echo PWNED ; '", "'"]],
        ['X=[1,2] #', ["X=[1,2] #'", "B=' ; echo PWNED ; '", "'"]],
        ['case x in x) true ;; esac #', ["case x in x) true ;; esac #'", "B=' ; echo PWNED ; '", "'"]],
        ['(a) #', ["(a) #'", "B=' ; echo PWNED ; '", "'"]],
        ['echo $[1+2] #', ["echo $[1+2] #'", "B=' ; echo PWNED ; '", "'"]],
        ['( (true) ) #', ["( (true) ) #'", "B=' ; echo PWNED ; '", "'"]],
        ['cat <(echo x) #', ["cat <(echo x) #'", "B=' ; echo PWNED ; '", "'"]],
        ['A+=(3) #', ["A+=(3) #'", "B=' ; echo PWNED ; '", "'"]],
        ['true ; #', ["true ; #'", "B=' ; echo PWNED ; '", "'"]],
        ['A=(x#y) #: il # a metà parola non conta', ["A=(x#y) #'", "B=' ; echo PWNED ; '", "'"]],
    ] as [string, string[]][]) {
        it(`CHIUSA ${nome}: il testo esegue (regole C e D), la riga con PWNED si vede`, () => {
            expect(nascosta(righe)).toBeNull()
        })
    }

    it('una forma chiusa che esegue, con o senza commento: per la regola D non si piega nessuna riga del testo, nemmeno prima', () => {
        for (const riga of [
            'echo $[1+2]', 'A[1]=x', 'A[1]=x # nota', '( (true) )', 'cat <(echo x)', 'A=(1 2)', 'A+=(3)', 'A=(1 2) # nota', '(a) # c',
            'case x in x) true ;; esac', 'case x in x) true ;; esac # c', '[[ x =~ (a) ]] # c', 'true ; # testo',
        ]) {
            const t = testoDi(env(file([riga])))
            expect(t, riga).not.toMatch(PIEGA)
            for (let i = 0; i < 24; i += 1) if (i !== 8) expect(t, riga).toContain(base(i))
        }
        // `X=[1,2] # c` è essa stessa inerte: si piega con tutte le altre
        expect(testoDi(env(file(['X=[1,2] # c'])))).toContain('… 12 righe nascoste …')
    })

    it('un commento normale a inizio riga si piega, anche con parentesi dentro', () => {
        const t = testoDi(env(file(['# testo', '  # (aperta [aperta', '# A=(1'])))
        expect(t).toContain('… 12 righe nascoste …')
        expect(t).not.toContain('# testo')
        expect(t).not.toContain('(aperta')
        expect(t).not.toContain('# A=(1')
    })

    it('una `[` fra virgolette non apre un blocco: si piega; con la regola C una `(` nel valore esegue', () => {
        expect(testoDi(env(file(['NOTA="[x # y"'])))).toContain('… 12 righe nascoste …')
        for (const v of ["MOTTO='(a #'", 'JSON=\'{"a":[1,2],"b":"(c)"}\'']) expect(nascosta([v, 'B=PWNED']), v).toBeNull()
    })

    it('il .env realistico del revisore: 24 righe su 28 piegate con A+B, 6 con la regola C, 0 con la D (URL, JSON, REGEX, NOTE, PAREN eseguono per la C); senza le righe che eseguono 20 su 23 come con A+B, LF e CRLF', () => {
        const R = [
            '# Database', 'DB_HOST=localhost', 'DB_PORT=5432', 'DB_PASSWORD=hunter2', 'export NODE_ENV=production', '',
            'URL="http://${HOST}:${PORT}/x" # indirizzo', "MOTTO='uno; due # tre'", 'VUOTA=', 'API_URL=https://api.example.com/v1/x?y=1',
            'WIN_PATH="C:\\Users\\me\\app"', "WIN_PATH2='C:\\Users\\me\\'", 'JSON=\'{"a":[1,2],"b":"(c)"}\'', 'REGEX="^a((b))$"',
            "NOTE='((x))'", 'PAREN="((1+2))"', '  # indentato', 'KEY=abc # commento', 'FEATURE_FLAGS=a,b,c', 'EMPTY=""', "Q=''",
            'MULTI="riga1', 'riga2"', 'LOG_LEVEL=debug', 'TZ=Europe/Rome', '# fine con barra \\', '# commento con ((', 'SMTP_URL=smtp://u:p@h:25',
        ]
        for (const eol of ['\n', '\r\n']) {
            // 4 righe prima e 8 dopo: le 28 stanno tutte nella zona piegabile
            const t = [...Array.from({ length: 4 }, (_, i) => `PAD_${i}=p`), ...R, ...Array.from({ length: 8 }, (_, i) => `CODA_${i}=c`)].join(eol)
            const b = env(t)!
            const nascoste = b.righe.filter((r) => r.tipo === 'ctx').reduce((a, r) => a + Number(/(\d+)/u.exec(r.testo)![1]), 0)
            expect(nascoste, JSON.stringify(eol)).toBe(0)
            // senza le righe che eseguono (per la C: `${…}` e le parentesi) lo stesso .env si piega come con A+B e la base 2b5db68a0
            const senza = t.split(eol).filter((r) => !/^(?:URL|JSON|REGEX|NOTE|PAREN)=/u.test(r)).join(eol)
            const piegateSenza = env(senza)!.righe.filter((r) => r.tipo === 'ctx').reduce((a, r) => a + Number(/(\d+)/u.exec(r.testo)![1]), 0)
            expect(piegateSenza, `senza righe che eseguono ${JSON.stringify(eol)}`).toBe(20)
        }
    })
})

describe('carta del segreto, giro 4: tempo lineare (ReDoS)', () => {
    it('righe da 64 KB con molte `(` e `[` aperte e molti `#` sotto i 500 ms ciascuna', () => {
        for (const r of ['('.repeat(65536), '[ '.repeat(32768), '( #'.repeat(21845), 'A=' + '(a)'.repeat(21845), '$['.repeat(32768), "'(".repeat(32768), '[#'.repeat(32768), 'x ('.repeat(21844) + '#']) {
            const t0 = performance.now(); env(file([r, "B=' ; echo PWNED ; '"])); const ms = performance.now() - t0
            expect(ms, `${ms} ms per ${JSON.stringify(r.slice(0, 12))}`).toBeLessThan(500)
        }
    })
})

/* Regola C (giudice v3615, gemella del PC): gli alias e i nomi che cambiano la shell scavalcano A e B, perché la riga che usa l'alias non
 * ha parentesi. Dalla prima riga che ESEGUE qualcosa (non vuota, non solo commento, non fatta solo di assegnazioni pulite) nessuna riga si
 * piega più fino alla fine. Esegue anche un'assegnazione con indice (`X[…]=`), a un nome della shell (BASH_*, SHELLOPTS, BASHOPTS, ENV,
 * BASH_ENV, PROMPT_COMMAND, PS1-PS4, IFS) o con `$`, apice inverso, `(` o `)` nel valore. Git Bash 5.3.15 stampa PWNED per gli alias. */
const piegate = (testo: string) => (env(testo)?.righe ?? []).filter((r) => r.tipo === 'ctx').reduce((a, r) => a + Number(/(\d+)/u.exec(r.testo)![1]), 0)
describe('carta del segreto, giro 4 (C): dalla prima riga che esegue qualcosa nessuna riga si piega più', () => {
    const Q = ["X=' ; echo PWNED ; '", "'"]
    for (const [nome, righe] of [
        ['shopt -s expand_aliases + alias q="\'"', ['shopt -s expand_aliases', 'alias q="\'"', 'q', ...Q]],
        ["alias e='echo @(' con extglob", ['shopt -s expand_aliases extglob', "alias e='echo @('", "e x #'", "B=' ) ; echo PWNED ; echo @( '", "' )"]],
        ["alias a='echo $['", ['shopt -s expand_aliases', "alias a='echo $['", "a 1 #'", "B=' ] ; echo PWNED ; echo $[ '", "' ]"]],
        ["alias a='echo $[' in una pipe", ['shopt -s expand_aliases', "alias a='echo $['", "true | a 1 #'", "B=' ] ; echo PWNED ; echo $[ '", "' ]"]],
        ['set -o posix + alias', ['set -o posix', 'alias q="\'"', 'q', ...Q]],
        ['BASH_ALIASES[q]="\'"', ['shopt -s expand_aliases', 'BASH_ALIASES[q]="\'"', 'q', ...Q]],
        ['printf -v BASH_ALIASES[q]', ['shopt -s expand_aliases', 'printf -v BASH_ALIASES[q] "\'"', 'q', ...Q]],
        ['eval "alias …"', ['shopt -s expand_aliases', 'eval "alias q=\\"\'\\""', 'q', ...Q]],
        ['source di un file con l\'alias', ['shopt -s expand_aliases', 'source ./al.sh', 'q', ...Q]],
        ['X=1 q: l\'alias dopo un\'assegnazione', ['shopt -s expand_aliases', 'alias q="\'"', 'X=1 q', ...Q]],
        ['alias senza shopt (shell interattiva)', ['alias q="\'"', 'q', ...Q]],
        ["PS4='+PWNED ' poi set -x", ["PS4='+PWNED '", 'set -x', 'true']],
        ["PROMPT_COMMAND='echo PWNED'", ["PROMPT_COMMAND='echo PWNED;true'", 'B=1']],
        ['IFS=/ poi una parola eseguita', ['IFS=/', 'C=echo/PWNED', '$C']],
        ["X=$(echo ' a cavallo di righe", ["X=$(echo '", "' ; echo PWNED >&2 ; echo '", "')"]],
        ['declare -A; A[k) #: una ) non chiude una [', ['declare -A A', "A[k) #'", "B=' ]=1 ; echo PWNED ; A[ '", "' ]=1"]],
        ['echo @(x ] #: una ] non chiude una (', ['shopt -s extglob', "echo @(x ] #'", "B=' ) ; echo PWNED ; echo @( '", "' )"]],
        ['true | echo $[ 1 ) #', ["true | echo $[ 1 ) #'", "B=' ] ; echo PWNED ; echo $[ '", "' ]"]],
    ] as [string, string[]][]) {
        it(`PWNED ${nome}: si vede a carta chiusa, LF e CRLF`, () => {
            expect(nascosta(righe)).toBeNull()
            expect(nascosta(righe, true)).toBeNull()
        })
    }

    it('i nomi che cambiano la shell, anche senza nulla di strano nel valore: la riga e le dopo si vedono', () => {
        for (const n of ['BASH_ENV', 'BASH_ALIASES', 'BASH_CMDS', 'BASH_XTRACEFD', 'SHELLOPTS', 'BASHOPTS', 'ENV', 'PROMPT_COMMAND', 'PS1', 'PS2', 'PS3', 'PS4', 'IFS']) {
            expect(nascosta([`${n}=x`, 'B=PWNED']), n).toBeNull()
            expect(nascosta([`export ${n}=x`, 'B=PWNED']), `export ${n}`).toBeNull()
        }
    })

    it('un valore con `$`, apice inverso, `(`, `)` o `<(` esegue: le righe dopo si vedono', () => {
        for (const v of ['A=$HOME', 'A="${HOST}"', 'A=`date`', "A='(x)'", 'A=")"', 'A="pa$$"', "A='$x'", 'A=<(x)', 'A=x\\$y', 'A="x\\`y"']) {
            expect(nascosta([v, 'B=PWNED']), v).toBeNull()
        }
    })

    it('una riga che esegue (anche chiusa e innocua): per la regola D nessuna riga del testo si piega, nemmeno prima', () => {
        for (const riga of [
            'echo ciao', 'true', 'cd /tmp', 'export', 'export -n X', 'declare X=1', 'readonly X=1', 'A+=x', 'X[0]=1', 'A=(1 2)', 'echo $[1+2]',
            'case x in x) true ;; esac', '[[ x =~ (a) ]] # c', 'true ; # testo', 'X=1 echo', 'A=1; B=2', '. ./al.sh',
        ]) {
            for (const eol of ['\n', '\r\n']) {
                const t = testoDi(env(file([riga]).split('\n').join(eol)))
                expect(t, riga).not.toMatch(PIEGA)
                for (let i = 0; i < 24; i += 1) if (i !== 8) expect(t, `${riga} → ${base(i)}`).toContain(base(i))
            }
        }
    })

    it('`cat > .env <<EOF`: per la regola D nulla si piega, nemmeno prima dell\'heredoc', () => {
        const righe = ['cat > .env <<EOF', 'DB_PASSWORD=hunter2', 'B=PWNED', 'EOF']
        expect(nascosta(righe)).toBeNull()
        expect(piegate(file(righe))).toBe(0)
    })

    it('un .env puro (solo assegnazioni pulite, commenti, vuote, un valore su due righe) si piega ancora tutto, LF e CRLF', () => {
        const PURO = [
            '# Database', 'DB_HOST=localhost', 'DB_PORT=5432', 'DB_PASSWORD=hunter2', 'export NODE_ENV=production', '', "MOTTO='uno; due # tre'",
            'VUOTA=', 'API_URL=https://api.example.com/v1/x?y=1', 'WIN_PATH="C:\\Users\\me\\app"', 'KEY=abc # commento', 'FEATURE_FLAGS=a,b,c',
            'EMPTY=""', "Q=''", 'MULTI="riga1', 'riga2"', 'LOG_LEVEL=debug', '  # indentato', '# commento con ((', 'SMTP_URL=smtp://u:p@h:25',
            'X=[1,2] # c', 'NOTA="[x # y"', 'A=1 B=2', 'TZ=Europe/Rome',
        ]
        for (const eol of ['\n', '\r\n']) {
            const t = [...Array.from({ length: 4 }, (_, i) => `PAD_${i}=p`), ...PURO, ...Array.from({ length: 8 }, (_, i) => `CODA_${i}=c`)].join(eol)
            // come con A+B: 20 piegate (WIN_PATH con le barre, MULTI su due righe e `A=1 B=2` restano in vista per RIGA_INERTE)
            expect(piegate(t), JSON.stringify(eol)).toBe(20)
        }
    })
})

/* Regola D (giudice v3618, sopra A + B + C): se il testo ha ALMENO una riga che esegue qualcosa (stessa definizione della regola C), non
 * si piega nessuna riga del testo, nemmeno quelle SOPRA. Chiude il caso `C='echo PWNED'` piegata sopra una riga a vista che la esegue.
 * Git Bash 5.3.15 stampa PWNED per ogni riga in fondo e per le `trap … EXIT` anche in cima (girano all'uscita, dopo `C=`). */
describe('carta del segreto, giro 4 (D): una riga che esegue in qualunque punto e nessuna riga del testo si piega', () => {
    const conC = (esegue: string[], inCima: boolean, eol: string) => {
        const r = Array.from({ length: 24 }, (_, i) => base(i))
        r.splice(10, 0, "C='echo PWNED'", 'n=C')
        return (inCima ? [...esegue, ...r] : [...r, ...esegue]).join(eol)
    }
    for (const [nome, esegue] of [
        ['$C', ['$C']], ['eval "$C"', ['eval "$C"']], ['bash -c "$C"', ['bash -c "$C"']], ['sh -c "$C"', ['sh -c "$C"']],
        ['${!n}', ['${!n}']], ['declare -n R=C; $R', ['declare -n R=C', '$R']], ["trap '$C' EXIT", ["trap '$C' EXIT"]],
        ['trap \'eval "$C"\' EXIT', ['trap \'eval "$C"\' EXIT']],
        ["alias r='$C'", ['shopt -s expand_aliases', "alias r='$C'", 'r']], ['alias r=\'eval "$C"\'', ['shopt -s expand_aliases', 'alias r=\'eval "$C"\'', 'r']],
        ['alias r=\'bash -c "$C"\'', ['shopt -s expand_aliases', 'alias r=\'bash -c "$C"\'', 'r']],
        ['alias t=\'trap "$C" EXIT\'', ['shopt -s expand_aliases', "alias t='trap \"\\$C\" EXIT'", 't']],
    ] as [string, string[]][]) {
        it(`${nome}: C='echo PWNED' sopra resta in vista, riga che esegue in fondo e in cima, LF e CRLF`, () => {
            for (const inCima of [false, true]) {
                for (const eol of ['\n', '\r\n']) {
                    const t = conC(esegue, inCima, eol)
                    const dove = `${inCima ? 'in cima' : 'in fondo'} ${JSON.stringify(eol)}`
                    expect(testoDi(env(t)), dove).toContain("C='echo PWNED'")
                    expect(piegate(t), dove).toBe(0)
                }
            }
        })
    }

    it('senza la riga che esegue lo stesso testo si piega come prima', () => {
        for (const eol of ['\n', '\r\n']) expect(piegate(conC([], false, eol)), JSON.stringify(eol)).toBeGreaterThan(0)
    })

    it('anche dopo un blocco «perso» una riga che esegue toglie le pieghe sopra', () => {
        for (const eol of ['\n', '\r\n']) {
            const t = conC(['X=[1,2', ']', '$C'], false, eol)
            expect(testoDi(env(t)), JSON.stringify(eol)).toContain("C='echo PWNED'")
            expect(piegate(t), JSON.stringify(eol)).toBe(0)
        }
    })
    it('dopo un blocco «perso» la riga si legge fuori, fra apici singoli e fra doppi: basta una lettura che esegue', () => {
        /* dopo «perso» lo stato degli apici non si sa: ogni riga sotto conta se esegue in UNA delle tre letture */
        for (const apertura of ['X=[1,2', "X=[1,'", 'X=[1,"']) {
            // il blocco «perso» da solo non esegue: senza la riga dopo il testo si piega
            expect(piegate(conC([apertura, 'VOCE=x'], false, '\n')), apertura).toBeGreaterThan(0)
            for (const [riga, lettura] of [['echo ciao', 'fuori'], ["# ' ; echo x", 'fra apici singoli'], ['# " ; echo x', 'fra doppi']]) {
                for (const eol of ['\n', '\r\n']) {
                    const t = conC([apertura, riga], false, eol)
                    expect(piegate(t), `${apertura} poi ${riga} (esegue ${lettura}) ${JSON.stringify(eol)}`).toBe(0)
                }
            }
        }
        // la stessa riga di commento senza un blocco «perso» prima non esegue: il testo si piega
        for (const riga of ["# ' ; echo x", '# " ; echo x']) expect(piegate(conC([riga], false, '\n')), riga).toBeGreaterThan(0)
    })
})
