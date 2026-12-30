/*
 * Coda 149 (a) — i segreti scritti con lo spazio («--token V», «la password è V») nel risultato di una figlia e nelle uscite salvate.
 *   Le forme passano da `oscuraPerIlFile`, la porta vera: `subagent-orchestrator.mjs` e `salvaUscitaLunga` chiamano quella.
 *   I valori sono finti.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PassThrough } from 'node:stream'
import { maiMenoDi, oscuraFormeDiSegreto } from '../src/forme-di-segreto.mjs'
import { oscuraPerIlFile, salvaUscitaLunga, tagliaRisultatoDellaFiglia, TETTO_RISULTATO_FIGLIA } from '../src/kernel/uscita-su-file.mjs'
import { captureProcessOutput } from '../src/kernel/process-output-capture.mjs'
import { riassuntoTagliato } from '../src/subagent-orchestrator.mjs'
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs'

const LETTERE = 'ciliegia'
const CON_FORMA = ['hunter2xyz', 'Ciliegia!42', 'q7Zp4Lk9' + 'Wm2Xc8Vb']
const TUTTI = [...CON_FORMA, LETTERE]
const R = '[redacted]'

/* [nome, forma col segnaposto V, valori coperti] */
const OPZIONI = [
    ...['--token', '--api-key', '--api_key', '--apikey', '--client-secret', '--secret', '--auth-token', '--access-token', '--access-key',
        '--session-token', '--private-key', '--credential', '--bearer', '--pass', '--pwd', '--passwd', '--passphrase', '--password',
        '--db-password', '--DB_PASSWORD', '-password', '-Token'].map((n) => [n, `tool ${n} V`, TUTTI]),
    ['PowerShell', '& tool -Password V', TUTTI],
    ['seguita da un altra opzione', 'tool --password V --user io', TUTTI],
    ['seguita da un tubo', 'tool --password V | grep x', TUTTI],
    ['seguita da un punto e virgola', 'tool --password V; ls', TUTTI],
    ['in una sostituzione', 'x=$(tool --password V)', TUTTI],
    ['in un testo fra backtick', 'ho lanciato `tool --password V` ieri', TUTTI],
    ['dentro una stringa JSON', '{"cmd":"tool --password V","n":1}', TUTTI],
    ['in mezzo al comando', 'tool --password V run', CON_FORMA],
    ['con due spazi', 'tool --password  V', CON_FORMA],
    ['con un tab', 'tool --password\tV', CON_FORMA],
    ['virgolette doppie', 'tool --password "V" run', TUTTI],
    ['virgolette semplici', "tool --password 'V' run", TUTTI],
    ['virgolette protette in JSON', '{"cmd":"tool --password \\"V\\" run"}', TUTTI],
    ['virgolette mai chiuse', 'tool --password "V e il resto\nriga dopo', TUTTI],
    ['a capo della shell', 'tool --password \\\n  V run', CON_FORMA],
    ['a capo della shell, Windows', 'tool --password \\\r\n  V run', CON_FORMA],
    ['a capo di PowerShell', 'tool -Password `\n  V', CON_FORMA],
    ['a capo di cmd', 'tool --password ^\n  V', CON_FORMA],
    ['a capo semplice', 'tool --password\nV', CON_FORMA],
    ['lista', '["tool","--password","V"]', TUTTI],
    ['lista con lo spazio', "['tool', '--token', 'V', '-c']", TUTTI],
    ['lista su piu righe', '[\n  "--password",\n  "V"\n]', TUTTI],
]
const PROSA = [
    'La password è V', "La password e' V", 'La password é V', 'The password is V', 'The token is V', 'La chiave API è V', 'The API key is V',
    'la chiave segreta era V', "la parola d'ordine sarà V", 'The passphrase was V', 'the secret is V', 'La password del server è V',
    'The token for the db is V', 'La password è **V**',
].flatMap((f) => [[f, f, CON_FORMA], [`${f} e punto`, `${f}. Poi altro.`, CON_FORMA]]).concat([
    ['prosa fra virgolette', 'La password è "V".', TUTTI],
    ['prosa fra backtick', 'The token is `V`, use it', TUTTI],
])
const GIA_COPERTE = [
    'tool --password=V', 'DB_PASSWORD=V', 'password: V', 'docker login -p V', 'mysql -pV', 'mysql --password V', 'sshpass -p V ssh h',
    'curl -u u:V https://x.it', 'gpg --passphrase V -d f',
].map((f) => [f, f, ['hunter2xyz']])

for (const [gruppo, forme] of [['opzioni e liste', OPZIONI], ['prosa', PROSA], ['forme gia coperte', GIA_COPERTE]]) {
    for (const [nome, forma, valori] of forme) {
        test(`si copre, ${gruppo}: ${nome}`, () => {
            for (const v of valori) {
                const testo = forma.replace('V', () => v)
                const fuori = oscuraPerIlFile(testo)
                assert.ok(!fuori.includes(v), `${JSON.stringify(testo)} -> ${JSON.stringify(fuori)}`)
                assert.ok(fuori.includes(R), JSON.stringify(fuori))
                assert.equal(oscuraPerIlFile(fuori), fuori, 'la seconda passata non cambia niente')
            }
        })
    }
}

test('resta tutto il resto: il nome, il comando, la punteggiatura', () => {
    for (const [prima, dopo] of [
        ['tool --password hunter2xyz run', `tool --password ${R} run`],
        ['tool --password "a b \\"c\\" d" run', `tool --password ${R} run`],
        ["tool --password 'it'\\''s me 42' run", `tool --password ${R} run`],
        ['tool --password "mai chiusa 42\nriga dopo', `tool --password ${R}\nriga dopo`],
        ['tool --password "prima\nseconda" run', `tool --password ${R} run`],
        ['["tool","--password","a b","run"]', `["tool","--password","${R}","run"]`],
        ['La password è hunter2xyz. Poi altro.', `La password è ${R}. Poi altro.`],
        ['(the token is hunter2xyz), ok', `(the token is ${R}), ok`],
        ['{"cmd":"tool --password hunter2xyz","n":1}', `{"cmd":"tool --password ${R}","n":1}`],
    ]) assert.equal(oscuraPerIlFile(prima), dopo)
})

const IDENTICI = [
    'la password è obbligatoria', 'La password è troppo corta.', 'la password è stata cambiata ieri', 'the token is expired',
    'the password is required', 'the password is case-sensitive', 'the password is at least 8 characters', 'il token è scaduto',
    'tool --password-file C:/x/pw.txt --verbose', 'tool --password --user io', 'usage: tool --password <password> --token <token>',
    'tool --password $DB_PASSWORD run', 'tool --password "$env:PW" run', '--password     The password to use',
    '--token string   Authentication token', 'il passaggio --password legge da stdin', 'tool --token-count 42 run', '--max-tokens 4096',
    '--api-key-file k.txt', '--password-stdin', '--tokenizer bert-base', '--secret-name mio-segreto', 'docker run -p 8080:80 nginx',
    'mkdir -p src/uno/due', 'ssh -p 2222 host', 'git log -p file.txt',
    /* oltre l elenco del brief */
    '', 'nessun segreto qui, solo testo.', 'the password is 123 characters', 'The password is **required**', 'the password is REQUIRED!',
    'the token is process.env.API_TOKEN', 'the token is getToken()', 'the secret is config/secret2.yml', 'the password is $DB_PASSWORD1',
    'the token is base64-encoded', 'tool --password ${PW} run', 'tool --password %PW% run', 'tool --password ***', 'tool --token [redacted] x',
    'tool --api-key API_KEY  the key', 'le opzioni --password e --token', 'tool --password ""', 'tool --password $(cat f) run',
    'cmd = "tool --password " + pw', 'parser.add("--api-key", "--token", x)', '{"--password", "chiave": 1}', '--password\nriga dopo',
    /* falsi positivi trovati sui file del repo */
    '**Il tempo al primo token non è misurato** né qui', '**Token usage is dropped.** The row', 'LLAMA_API_KEY is `--api-key` here',
]
for (const testo of IDENTICI) test(`resta identico: ${JSON.stringify(testo)}`, () => assert.equal(oscuraPerIlFile(testo), testo))

test('limite dichiarato: una parola comune senza virgolette, nella prosa, resta', () => {
    assert.equal(oscuraPerIlFile(`la password è ${LETTERE}`), `la password è ${LETTERE}`)
})

/* Sette guasti messi apposta nella copia del modulo passavano verdi: qui l uscita è esatta, non «contiene». */
test('dopo un a capo semplice una parola senza forma di segreto resta', () => {
    const testo = '--password\nC:/x/y.txt'
    assert.equal(oscuraPerIlFile(testo), testo)
})

test('dopo un a capo semplice un valore fra virgolette senza forma di segreto resta', () => {
    const testo = `--password\n"${LETTERE}"`
    assert.equal(oscuraPerIlFile(testo), testo)
})

test('una misura non è un segreto, in inglese e in italiano', () => {
    for (const testo of ['the token limit is 128000', 'il numero di token in totale è 128000']) assert.equal(oscuraPerIlFile(testo), testo)
    /* gli stessi numeri senza la parola di misura si coprono: è quella parola a tenerli in chiaro */
    assert.equal(oscuraPerIlFile('the token is 128000'), `the token is ${R}`)
})

test('l a capo scritto barra e n dentro una stringa JSON chiude il valore', () => {
    assert.equal(oscuraPerIlFile('{"t":"La password è hunter2xyz\\nPoi altro"}'), `{"t":"La password è ${R}\\nPoi altro"}`)
})

test('un opzione dentro un valore già coperto non si copre una seconda volta', () => {
    assert.equal(oscuraPerIlFile('tool --password "x --token hunter2xyz y" run'), `tool --password ${R} run`)
})

test('una virgoletta che si chiude più giù copre le righe in mezzo solo entro 512 caratteri', () => {
    const righe = (quanti) => `prima\n${'riga in mezzo\n'.repeat(60)}`.slice(0, quanti)
    /* il contenuto lungo 511 ha la virgoletta che chiude al carattere 512, l ultimo che si guarda */
    assert.equal(oscuraPerIlFile(`tool --password "${righe(511)}" run`), `tool --password ${R} run`)
    for (const quanti of [512, 800]) {
        const dopo = righe(quanti).slice('prima'.length)
        assert.equal(oscuraPerIlFile(`tool --password "${righe(quanti)}" run`), `tool --password ${R}${dopo}" run`)
    }
})

test('un nome attaccato a un altra parola non è un opzione', () => {
    const testo = 'npm run reset-password utente42'
    assert.equal(oscuraPerIlFile(testo), testo)
})

test('due passate danno il testo della prima, su ogni combinazione di pezzi', () => {
    const pezzi = ['--password', '"--token"', ' ', '\n', ',', '"', "'", '`', '\\', 'hunter2xyz', LETTERE, '$X', '[redacted]', ' password è ', '|']
    for (const a of pezzi) for (const b of pezzi) for (const c of pezzi) for (const d of pezzi) {
        const testo = `--password${a}${b}${c}${d}`
        const una = oscuraPerIlFile(testo)
        const due = oscuraPerIlFile(una)
        if (due !== una) assert.fail(`${JSON.stringify(testo)} -> ${JSON.stringify(una)} -> ${JSON.stringify(due)}`)
    }
})

/* ---- gli otto difetti della rilettura avversaria del 25/12/2026: ogni uscita è esatta ---- */
const S = 'hunter2xyz'
const inJson = (a) => JSON.stringify({ a })
const annidato = (a) => JSON.stringify({ log: inJson(a) })
const comando = (c) => JSON.stringify({ c, n: 1 })
const comandoAnnidato = (c) => JSON.stringify({ d: comando(c) })
const ESATTE = [
    /* 1: l a capo della shell scritto dentro una stringa JSON */
    ...['\\\n  ', '\\\r\n  ', '`\n  ', '^\n  '].map((capo) => [inJson(`tool --password ${capo}${S}`), inJson(`tool --password ${capo}${R}`)]),
    /* 2: un valore con lo spazio dentro si copre intero */
    ['The password is "hunter2 xyz9"', `The password is "${R}"`],
    ['The password is `hunter2 xyz9`, ok', `The password is \`${R}\`, ok`],
    [inJson('The password is "hunter2 xyz9"'), inJson(`The password is "${R}"`)],
    ...['hunter2\\ xyz9', 'hunter2` xyz9', 'hunter2^ xyz9', 'ab"cd ef9"', '“hunter2 xyz9”']
        .map((v) => [`tool --password ${v} run`, `tool --password ${R} run`]),
    [inJson('tool --password "hunt\\"er2 xyz9" run'), inJson(`tool --password ${R} run`)],
    [inJson('tool --password hunter2\\ xyz9 run'), inJson(`tool --password ${R} run`)],
    [`ho lanciato \`tool --password ${S}\` ieri`, `ho lanciato \`tool --password ${R}\` ieri`],
    /* 3: la barra davanti alla virgoletta resta con lei */
    ...['', '.'].flatMap((punto) => [inJson, annidato].map((f) => [f(`The password is "${S}"${punto}`), f(`The password is "${R}"${punto}`)])),
    /* 5: dopo un a capo semplice */
    [`tool --password\n${S}`, `tool --password\n${R}`],
    [`tool --password\n${S}\nfatto`, `tool --password\n${R}\nfatto`],
    [`tool --password\n${S} --user io`, `tool --password\n${R} --user io`],
    /* 6: nomi */
    ...['--secret-key', '--encryption-key', '--signing_key', '--passwords', '--passphrases', '--secrets', '--credentials', '--api-keys',
        '-AdminPassword', '--dbpassword', '--key'].map((n) => [`tool ${n} ${S} run`, `tool ${n} ${R} run`]),
    /* 7: liste */
    [`args:\n- --password\n- ${S}\n- run`, `args:\n- --password\n- ${R}\n- run`],
    [`args:\n    - tool\n    - "--password"\n    - "${S}"\n`, `args:\n    - tool\n    - "--password"\n    - "${R}"\n`],
    [`args: [tool, --password, ${S}, run]`, `args: [tool, --password, ${R}, run]`],
    [`args: [--password, "${S}"]`, `args: [--password, "${R}"]`],
    [`"tool" "--password" "${S}" "run"`, `"tool" "--password" "${R}" "run"`],
    [inJson(`"--password" "${S}"`), inJson(`"--password" "${R}"`)],
    /* 8: l opzione dopo un a capo o un tab scritti */
    ...['\\\n', '\n', '\t', '\r\n'].map((capo) => [inJson(`tool ${capo}--password ${S}`), inJson(`tool ${capo}--password ${R}`)]),
    /* 9: l a capo scritto chiude il valore di un opzione */
    ...[S, LETTERE].map((v) => [inJson(`tool --password ${v}\ncd C:/lavoro`), inJson(`tool --password ${R}\ncd C:/lavoro`)]),
    /* 10: il valore è un JSON fra virgolette, da solo e dentro una o due stringhe JSON */
    ...[`{"k":"${S}"}`, `{"a":1,"v":"${S}"}`, `["a","${S}"]`, `[1,{"k":"${S}"}]`, `{k:"${S}","z":"${S}"}`, `{\n  "k": "${S}"\n}`]
        .map((v) => [`tool --secret '${v}' run`, `tool --secret ${R} run`]),
    [`tool --credentials '{"k":"${S}"}' run`, `tool --credentials ${R} run`],
    [`['tool','--secret','{"k":"${S}"}']`, `['tool','--secret','${R}']`],
    [`["tool","--secret","{\\"k\\":\\"${S}\\"}"]`, `["tool","--secret","${R}"]`],
    ...[`{"k":"${S}"}`, `[1,{"k":"${S}"}]`, `{\n  "k": "${S}"\n}`].flatMap((v) => [comando, comandoAnnidato]
        .map((f) => [f(`tool --secret '${v}' run`), f(`tool --secret ${R} run`)])),
    /* 11: una virgoletta protetta non passa l a capo vero */
    [`x --password \\"ab12cd\nriga due visibile\\" fine`, `x --password ${R}\nriga due visibile\\" fine`],
]
for (const [prima, dopo] of ESATTE) test(`uscita esatta: ${JSON.stringify(prima)}`, () => assert.equal(oscuraPerIlFile(prima), dopo))

test('una graffa o una quadra fra virgolette mai chiusa non esce dalla stringa JSON', () => {
    for (const apre of ['{', '[']) {
        const testo = JSON.stringify({ c: `tool --secret '${apre}`, n: 'visibile' })
        assert.equal(JSON.parse(oscuraPerIlFile(testo)).n, 'visibile', testo)
    }
})

const IDENTICI_DELLA_RILETTURA = [
    'the password is "at least 8 characters"', 'la password è "di almeno 8 caratteri"', 'the token is `sent in the header`',
    'the password is "changed on 2026-12-25"', inJson('the password is "at least 8 characters"'),
    'src/lib/foo.mjs:12:  usa --token\nsrc/lib/foo2.mjs:13:const a = 1', 'missing --token\nsrc/lib/foo2.mjs:13:',
    ...['2026-12-25 10:00:01', '2026-12-25', 'HTTP/1.1 401', 'HTTP/1.1', '3f2a9c1d (HEAD)', '42:const', '42:const a = 1', 'user@host:~$', 'user@host:~$ ls']
        .map((riga) => `missing --token\n${riga}`),
    'tool --key name', 'sort --key 2', 'tool --key ./k.pem', `tool --tokens ${S} run`,
    'args:\n- --password\n- --user\n- io', 'args: [--password, --user, io]', 'args:\n- --password\n- $(DB_PASSWORD)',
    'Opzioni: --password\n- abc12345\n- altro',
    'C:\\new-token x', 'C:\\\\new-token x', JSON.stringify({ p: `C:\\new-token ${S}` }), JSON.stringify({ p: `C:\\n--password ${S}` }),
    'ansible --ask-pass site.yml', 'psql --no-password mydb', 'gh auth login --with-token token.txt',
]
for (const testo of IDENTICI_DELLA_RILETTURA) test(`resta identico: ${JSON.stringify(testo)}`, () => assert.equal(oscuraPerIlFile(testo), testo))

test('una virgoletta mai chiusa non esce dalla stringa JSON che la contiene', () => {
    const log = 'riga utile '.repeat(90_000)
    assert.equal(oscuraPerIlFile(JSON.stringify({ cmd: "tool --password 'hunter2 (troncato", log })), JSON.stringify({ cmd: `tool --password ${R}`, log }))
    const vuota = JSON.stringify({ a: 'tool --password "', b: 'testo lungo utile', c: 'dice "ciao"' })
    assert.equal(oscuraPerIlFile(vuota), vuota)
    const piena = (v) => JSON.stringify({ a: `tool --password ${v}`, b: 'testo lungo utile', c: 'dice "ciao"' })
    assert.equal(oscuraPerIlFile(piena('"hunter2 xyz9')), piena(R))
    /* nemmeno per finire la parola in corso */
    assert.equal(oscuraPerIlFile(piena(`"${'q7Zp4'.repeat(180)}`)), piena(R))
})

test('sulla stessa riga: chiusa entro 4096 si copre fino a lei, se no 512 e la parola in corso', () => {
    const contenuto = (n) => 'parola '.repeat(700).slice(0, n)
    for (const n of [600, 4095]) assert.equal(oscuraPerIlFile(`tool --password "${contenuto(n)}" run`), `tool --password ${R} run`)
    /* il carattere 512 cade dentro la parola 74, che finisce al 517: mai chiusa, e chiusa oltre 4096 */
    assert.equal(oscuraPerIlFile(`tool --password "${contenuto(4000)}`), `tool --password ${R}${contenuto(4000).slice(517)}`)
    assert.equal(oscuraPerIlFile(`tool --password "${contenuto(4097)}" run`), `tool --password ${R}${contenuto(4097).slice(517)}" run`)
    /* un gettone senza spazi non lascia nessuna coda */
    assert.equal(oscuraPerIlFile(`tool --password "${'q7Zp4'.repeat(180)}`), `tool --password ${R}`)
    assert.equal(oscuraPerIlFile(`tool --password "${'q7Zp4'.repeat(180)} altro\nriga dopo`), `tool --password ${R} altro\nriga dopo`)
    const chiave = 'q7Zp4'.repeat(1_000)
    assert.equal(oscuraPerIlFile(`tool --password "${chiave}" run`), `tool --password ${R}" run`)
    assert.equal(oscuraPerIlFile(JSON.stringify(['--password', chiave, 1])), JSON.stringify(['--password', R, 1]))
})

/* Un JSON valido resta valido con la stessa forma, anche dentro una stringa che era a sua volta un oggetto JSON. */
function differenza(prima, dopo, dove = '$') {
    if (typeof prima === 'string') {
        if (dopo === prima) return null
        if (typeof dopo !== 'string' || !dopo.includes(R)) return `${dove}: stringa cambiata senza ${R}`
        return dove === '$.log' ? differenzaJson(prima, dopo, '$.log(annidato)') : null
    }
    if (prima === null || typeof prima !== 'object') return Object.is(prima, dopo) ? null : `${dove}: valore cambiato`
    if (dopo === null || typeof dopo !== 'object' || Array.isArray(prima) !== Array.isArray(dopo)) return `${dove}: tipo cambiato`
    const nomi = Object.keys(prima)
    if (nomi.join('\n') !== Object.keys(dopo).join('\n')) return `${dove}: campi cambiati`
    for (const n of nomi) {
        const d = differenza(prima[n], dopo[n], `${dove}.${n}`)
        if (d) return d
    }
    return null
}
function differenzaJson(prima, dopo, dove = '$') {
    let letto
    try { letto = JSON.parse(dopo) } catch (e) { return `${dove}: ${e.message}` }
    return differenza(JSON.parse(prima), letto, dove)
}

test('ogni JSON valido resta valido, con la stessa struttura', (t) => {
    for (const [testo] of ESATTE) {
        if (testo.startsWith('{"')) assert.equal(differenzaJson(testo, oscuraPerIlFile(testo)), null, testo)
    }
    const SEME = 20261225
    let stato = SEME
    const caso = (n) => { // mulberry32
        stato = (stato + 0x6D2B79F5) | 0
        let x = Math.imul(stato ^ (stato >>> 15), 1 | stato)
        x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x
        return ((x ^ (x >>> 14)) >>> 0) % n
    }
    const pezzi = ['--password', '--token', '-Password', '--key', ' --password ', ' --secret "', "--password '", '[--password, ', '- --password\n- ',
        '"--password" "', S, LETTERE, 'Ciliegia!42', '$X', R, '"', '"', "'", "'", '`', '\\', '\\', '\\\\', '\n', '\r\n', '\t', ' ', ' ', ' ', ',', ', ',
        ':', '.', ';', '|', '^', '(', ')', '[', ']', '{', '}', '“', '”', 'è', 'n', 'The password is ', 'la password è "', 'the token is `', 'testo utile', '12345678',
        " --secret '", "'{\"'", "'[\"a\"'", "'\"}\\''"]
    const stringa = () => Array.from({ length: 1 + caso(9) }, () => pezzi[caso(pezzi.length)]).join('')
    let rottiDallaBase = 0
    for (let giro = 0; giro < 20_000; giro++) {
        const valore = { a: stringa(), n: caso(1e9), l: [stringa(), stringa(), 12345678, true, stringa()], o: { b: stringa(), v: null }, z: stringa() }
        const testo = [() => JSON.stringify(valore), () => JSON.stringify(valore, null, 2),
            () => JSON.stringify({ log: JSON.stringify(valore), n: 1 })][giro % 3]()
        const fuori = oscuraPerIlFile(testo)
        const d = differenzaJson(testo, fuori)
        if (!d) continue
        /* i difetti di `oscuraFormeDiSegreto` da sola (condivisa) non sono di questo modulo */
        if (differenzaJson(testo, oscuraFormeDiSegreto(testo))) { rottiDallaBase++; continue }
        assert.fail(`seme ${SEME}, giro ${giro}, ${d}\nentra ${testo}\nesce  ${fuori}`)
    }
    t.diagnostic(`rotti gia dalla base: ${rottiDallaBase} su 20000`)
})

/* Niente tetto in ms (dipende dalla macchina): quattro volte il testo costa circa 4 volte se il tempo è lineare, 16 se è quadratico; la
   soglia 8 sta in mezzo. Il minimo di più giri toglie il rumore. Col solo doppio (2 contro 4, soglia 3) uno scatto dell orologio bastava
   a fare un rosso falso: 31 ms contro 109, rapporto 3,01, con la crescita misurata lineare fino a 16 MB. A 1 MB la misura valeva uno
   scatto di orologio (circa 15 ms) e il rapporto grezzo arrivava a 8,3; fra 4 e 16 MB il peggiore misurato il 25/12/2026 è 5,1.
   L orologio di processore di Windows va a scatti di circa 15,6 ms: uno si toglie dal tempo a 16 MB, e il tempo a 4 MB vale almeno due.
   Con uno solo un rosso falso c è stato: «spazi e opzioni», 16 ms a 4 MB (uno scatto contato) e 156 a 16 MB, rapporto 8,78, mentre il
   tempo vero cresceva di 4,14 volte; con due il rapporto è 4,5. Limite: un quadratico che a 4 MB costa meno di circa 17 ms può passare. */
const MB = 1024 * 1024
const rapportoDeiTempi = (quattro, sedici) => Math.max(0, sedici - 15_600) / Math.max(quattro, 31_200)
const costo = (funzione, testo) => {
    let minimo = Infinity
    for (let giro = 0; giro < 3; giro++) {
        const inizio = process.cpuUsage()
        funzione(testo)
        const { user, system } = process.cpuUsage(inizio)
        minimo = Math.min(minimo, user + system)
    }
    return minimo
}

test('misura del tempo: uno scatto solo a 4 MB non è un quadratico, un quadratico vero si vede', () => {
    const falso = rapportoDeiTempi(16_000, 156_000)
    assert.ok(falso < 8, `rosso falso misurato: rapporto ${falso.toFixed(2)}`)
    const vero = rapportoDeiTempi(31_200, 499_200)
    assert.ok(vero > 8, `quadratico: rapporto ${vero.toFixed(2)}`)
})

test('misura del tempo: una funzione quadratica vera supera la soglia, una lineare no', (t) => {
    let resto = 0
    /* passi contati e ognuno dipende da quello prima: il motore non può saltarli; il risultato si usa */
    const lavora = (passi) => {
        let x = 1
        for (let i = 0; i < passi; i++) x = Math.imul(x ^ i, 16777619)
        resto ^= x
    }
    const misura = (funzione) => {
        const quattro = costo(funzione, 'a'.repeat(4 * MB))
        const sedici = costo(funzione, 'a'.repeat(16 * MB))
        const rapporto = rapportoDeiTempi(quattro, sedici)
        return { rapporto, detto: `${quattro} us a 4 MB, ${sedici} us a 16 MB, rapporto ${rapporto.toFixed(2)}` }
    }
    /* a 4 MB le due fanno gli stessi 67.108.864 passi; a 16 MB la quadratica ne fa sedici volte tanti, la lineare quattro */
    const quadratica = misura((testo) => lavora(4 * (testo.length / 1024) ** 2))
    const lineare = misura((testo) => lavora(16 * testo.length))
    t.diagnostic(`quadratica: ${quadratica.detto}`)
    t.diagnostic(`lineare: ${lineare.detto}`)
    assert.ok(Number.isInteger(resto))
    assert.ok(quadratica.rapporto >= 8, `quadratica: ${quadratica.detto}`)
    assert.ok(lineare.rapporto < 8, `lineare: ${lineare.detto}`)
})

test('tempo lineare: quattro volte ogni testo ostile costa meno di otto volte', async () => {
    const { oscuraSegretiNelTesto } = await import('../src/kernel/segreti-nel-testo.mjs')
    for (const [nome, prima, pezzo] of [
        ['opzione ripetuta', '', '--password '],
        ['nome ripetuto', '', 'password '],
        ['prosa ripetuta', '', 'password del server is '],
        ['virgolette mai chiuse', '', '--password "x\n'],
        ['virgolette di due tipi', '', '--password "x\n--token \'y\n'],
        ['una virgoletta mai chiusa', '--password "', 'a '],
        ['solo virgolette', '--password ', '"'],
        ['spazi dopo un opzione', '--password', ' '],
        ['solo spazi', '', ' '],
        ['spazi e opzioni', '', `--password${' '.repeat(500)}`],
        ['righe vuote', '--password', '\n'],
        ['liste aperte', '', '"--password", "x'],
        ['parola lunga', '--password ', ';a'],
        ['solo trattini', '', '-'],
        ['trattini e lettere', '', '-a'],
        ['barre', '--password ', '\\'],
        ['voci YAML', '', '- --password\n- '],
        ['virgoletta protetta mai chiusa', '', '--password "x\\\\\\"'],
        ['virgoletta in prosa mai chiusa', '', 'The password is "'],
        ['spazi protetti', '--password ', 'hunter2\\ '],
        ['spazi protetti da un backtick', '--password ', 'a` '],
        ['virgolette in mezzo alla parola', '--password a', 'b"c\'d\\"e '],
        ['chiavi senza forma', '', '--key "x '],
        ['lista YAML su una riga', '[', '--password, '],
        ['JSON fra virgolette mai chiuso', '', '--secret \'{"'],
        ['JSON fra virgolette', '', '--secret \'{"k":"a","b":"c"}\' '],
        ['lista fra virgolette mai chiusa', '', '--password \'["a","b"'],
    ]) {
        const testo = (quanto) => prima + pezzo.repeat(Math.ceil(quanto / pezzo.length))
        const quattro = costo(oscuraSegretiNelTesto, testo(4 * MB))
        const sedici = costo(oscuraSegretiNelTesto, testo(16 * MB))
        const rapporto = rapportoDeiTempi(quattro, sedici)
        assert.ok(rapporto < 8, `${nome}: ${quattro} us a 4 MB, ${sedici} us a 16 MB, rapporto ${rapporto.toFixed(2)}`)
    }
})

const cartellaDiProva = (t) => {
    const cartella = realpathSync.native(mkdtempSync(join(tmpdir(), 'talos-segreti-')))
    t.after(() => rimuoviCartellaDiProva(cartella))
    return cartella
}

test('il file salvato su disco non contiene nessun valore', async (t) => {
    const cartella = cartellaDiProva(t)
    const righe = [...OPZIONI, ...PROSA].flatMap(([, forma, valori]) => valori.map((v) => forma.replace('V', () => v)))
    const corpo = righe.map((r, i) => `${r}\n\nriga ${i} ${'x'.repeat(30)}`).join('\n')
    const s = await salvaUscitaLunga({ cartella, attrezzo: 'shell', corpo, soglia: 2_000 })
    const scritto = readFileSync(s.uscitaSalvata.percorso, 'utf8')
    assert.ok(scritto.includes('riga 0 '))
    for (const v of TUTTI) {
        assert.ok(!scritto.includes(v), `${v} nel file`)
        assert.ok(!s.anteprima.includes(v), `${v} nell anteprima`)
    }
})

/* Il processo scrive a pezzi: la cattura li riunisce PRIMA di `salvaUscitaLunga`, quindi un taglio fra due pezzi non conta. */
test('un segreto spezzato fra due pezzi di uscita, in ogni punto, non esce nemmeno a meta', async (t) => {
    const cartella = cartellaDiProva(t)
    for (const riga of ['tool --password hunter2xyz run', 'La password è hunter2xyz.']) {
        const byte = Buffer.from(riga)
        for (let taglio = 1; taglio < byte.length; taglio++) {
            const figlio = { stdout: new PassThrough(), stderr: new PassThrough() }
            const cattura = captureProcessOutput(figlio, { onBytes: () => {} })
            figlio.stdout.write(byte.subarray(0, taglio))
            await new Promise((r) => setImmediate(r))
            figlio.stdout.end(Buffer.concat([byte.subarray(taglio), Buffer.from(`\n${'x'.repeat(400)}`)]))
            figlio.stderr.end()
            const corpo = (await cattura.settled).stdout.text
            const s = await salvaUscitaLunga({ cartella, attrezzo: 'shell', corpo, soglia: 200 })
            const visto = readFileSync(s.uscitaSalvata.percorso, 'utf8') + s.anteprima
            assert.ok(visto.includes(R) && !/hunt|2xyz/u.test(visto), `taglio ${taglio}: ${visto.slice(0, 80)}`)
        }
    }
})

test('un taglio dell anteprima o del risultato di una figlia, in ogni punto, non lascia mezzo segreto', async (t) => {
    const cartella = cartellaDiProva(t)
    const riga = 'tool --password hunter2xyz run'
    const pulito = (testo, dove) => assert.ok(!/hunt|2xyz/u.test(testo), `${dove}: ${/.{0,30}(?:hunt|2xyz).{0,20}/u.exec(testo)?.[0]}`)
    for (let k = 0; k <= 60; k++) {
        const s = await salvaUscitaLunga({ cartella, attrezzo: 'shell', corpo: `${'a'.repeat(570 + k)} ${riga} ${'b'.repeat(900)}`, soglia: 1_000 })
        pulito(s.anteprima, `anteprima ${k}`)
        const testa = `${'a'.repeat(400 + k * 3)} ${riga} ${'b'.repeat(900)}`
        pulito(riassuntoTagliato(testa, 800, 'figlia'), `riassunto, testa ${k}`)
        pulito(riassuntoTagliato(`${'a'.repeat(900)} ${riga} ${'b'.repeat(60 + k * 2)}`, 800, 'figlia'), `riassunto, coda ${k}`)
    }
    for (let k = 0; k <= 60; k += 4) {
        const grezzo = `${'a'.repeat(TETTO_RISULTATO_FIGLIA - 300 + k * 5)} ${riga} ${'b'.repeat(900)}`
        pulito(tagliaRisultatoDellaFiglia(grezzo).testo, `figlia ${k}`)
    }
})

/* Oltre 4 MB la cattura toglie il mezzo PRIMA della redazione (`process-output-capture.mjs:38`): la parte prima del taglio si copre,
   quella dopo no, perché l opzione che la spiegava non c è più. Limite dichiarato nella testata di `segreti-nel-testo.mjs`. */
test('la cattura tagliata nel mezzo: la parte del segreto prima del taglio e coperta', () => {
    const fuori = oscuraPerIlFile('tool --password hunter2\n[900 UTF-16 code units omitted from this preview]\nresto')
    assert.equal(fuori, `tool --password ${R}\n[900 UTF-16 code units omitted from this preview]\nresto`)
})

/* 27/12/2026: con «Authorization: Bearer <chiave>» e un a capo SCRITTO la regola delle forme copriva anche «--token», e il segreto dopo,
   che solo quel nome spiega, si leggeva. Le due letture si uniscono per posizione. */
test('una chiave coperta non si mangia il nome dell opzione dopo un a capo scritto', () => {
    const chiave = 'q7Zp4Lk9' + 'Wm2Xc8VbQ7zP4lK9wM2xC8vB', altro = 'mUov7rZj' + 'Hb8ukMsp'
    for (const schema of ['Authorization: Bearer', 'Authorization: Basic', 'Authorization: token', 'Bearer', 'token'])
        for (const aCapo of ['\\n', '\\r\\n', '\\t', '\n', ' '])
            for (const opzione of ['--token', '--password', '--api-key']) {
                const fuori = oscuraPerIlFile(`prima ${schema} ${chiave}${aCapo}${opzione} ${altro} dopo`)
                assert.ok(!fuori.includes(altro) && !fuori.includes(chiave), `${schema} ${JSON.stringify(aCapo)} ${opzione}: ${fuori}`)
                assert.ok(fuori.startsWith('prima ') && fuori.endsWith(`${R} dopo`), fuori)
            }
    /* i nomi si leggono anche DOPO le forme: qui solo il testo già coperto mostra che il secondo valore è di un'opzione */
    assert.ok(!oscuraPerIlFile(`Authorization:Bearer -token "-token","${altro}${chiave}`).includes(altro))
    /* la coda attaccata a un valore che le forme coprono solo in parte; ciò che viene dopo un valore coperto da prima resta */
    for (const coda of [`,${altro}`, `:${altro}`, `\\\\nhttps://u:${altro}`])
        assert.equal(oscuraPerIlFile(`--token ${chiave}]Bearer ${chiave}x${coda}`), `--token ${R}`)
    for (const coda of [`;--token '${altro}`, `\\--token "${altro}`])
        assert.equal(oscuraPerIlFile(`--token ${chiave}${coda}`), `--token ${R} ${R}`)
    assert.equal(oscuraPerIlFile(`--token ${R},user=mario`), `--token ${R},user=mario`)
    /* il valore coperto dalle forme non lascia leggibile la coda che copriva la regola dei nomi */
    for (const coda of [`"https://u:${altro}`, `,${altro}`, `\\${altro}`]) {
        const fuori = oscuraPerIlFile(`--token ${chiave}${coda}`)
        assert.ok(!fuori.includes(altro), `${coda}: ${fuori}`)
    }
    /* virgolette annidate: qui le letture nuove da sole lasciavano leggibile la coda, che la regola di prima copriva */
    for (const inizio of ['Authorization:token w\\t-token :-token ', "\\tmysql{--token 'pass:' ", `token --${chiave}--token "pass:" `, `Authorization:Bearer ${chiave}{-token "PASS=" `])
        assert.ok(!oscuraPerIlFile(`${inizio}${altro}\\n`).includes(altro), inizio)
})
test('l unione con la lettura di prima non perde mai ciò che quella copriva', () => {
    assert.equal(maiMenoDi('uno due tre', `uno ${R} tre`, `${R} due tre`), `${R} ${R} tre`)
    assert.equal(maiMenoDi('uno due tre', `uno ${R}] tre`, `${R}] due tre`), `${R} ${R} tre`, 'la nostra «]» rimasta non impedisce di allineare')
    /* se la lettura nuova non si allinea al testo, vale quella di prima: mai la nuova da sola */
    assert.equal(maiMenoDi('uno due tre', 'altro', `${R} due tre`), `${R} due tre`)
})
