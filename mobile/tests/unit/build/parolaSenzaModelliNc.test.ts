import { describe, expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

/**
 * ⛔⛔ RIGA 279 — nessun modello non commerciale nell'APK della parola di attivazione.
 *
 * Fino alla 0.1.52 `melspectrogram.onnx` ed `embedding_model.onnx` si scaricavano dal rilascio v0.5.1 di openWakeWord,
 * il cui README dice che tutti i modelli inclusi sono CC BY-NC-SA 4.0 (non commerciale). Il 09/12/2026 sono stati rifatti
 * da noi dalla fonte Google `speech-embedding` (Apache-2.0) con `scripts/parola/rifai_modelli_parola.py`, e stanno nel repo.
 *
 * Questo file fallisce se uno di quei file torna: per impronta sha256, non per nome. Un nome si cambia in un attimo,
 * un'impronta no. Le impronte sono scritte QUI e nella scheda: togliere la lista dalla scheda fa fallire il test, non
 * spegne il cancello.
 */

const RADICE = resolve(__dirname, '../../..')
const leggi = (f: string): string => readFileSync(resolve(RADICE, f), 'utf8')
const sha256 = (dati: Buffer): string => createHash('sha256').update(dati).digest('hex')

const SCHEDA = 'android/app/src/main/jniLibs/PROVENIENZA-PAROLA.md'
const CARTELLA_MODELLI = 'android/app/src/main/parola'

/** openWakeWord v0.5.1, CC BY-NC-SA 4.0 (README, sezione License). */
const IMPRONTE_NC: Record<string, string> = {
    ba2b0e0f8b7b875369a2c89cb13360ff53bac436f2895cced9f479fa65eb176f: 'openWakeWord v0.5.1 melspectrogram.onnx',
    '70d164290c1d095d1d4ee149bc5e00543250a7316b59f31d056cff7bd3075c1f': 'openWakeWord v0.5.1 embedding_model.onnx',
    '94a13cfe60075b132f6a472e7e462e8123ee70861bc3fb58434a73712ee0d2cb': 'openWakeWord v0.5.1 hey_jarvis_v0.1.onnx',
}

const righeVietate = (scheda: string): string[] =>
    [...scheda.matchAll(/^\|\s*`([0-9a-f]{64})`\s*\|\s*([^|]+?)\s*\|.*\|$/gm)].map((m) => m[1])

const righeAccettate = (scheda: string): Array<{ apk: string; impronta: string; sorgente?: string; byte: number }> => [
    ...[...scheda.matchAll(/^\|\s*`(parola\/[^`]+)`\s*\|\s*(\d+)\s*\|\s*`([0-9a-f]{64})`\s*\|$/gm)]
        .map((m) => ({ apk: m[1], byte: Number(m[2]), impronta: m[3] })),
    ...[...scheda.matchAll(/^\|\s*`(parola\/[^`]+)`\s*\|\s*`([^`]+)`\s*\|\s*(\d+)\s*\|\s*`([0-9a-f]{64})`\s*\|$/gm)]
        .map((m) => ({ apk: m[1], sorgente: m[2], byte: Number(m[3]), impronta: m[4] })),
]

describe('⛔ riga 279: nessun modello CC BY-NC-SA nella parola di attivazione', () => {
    it('la scheda elenca le impronte vietate, tutte', () => {
        const vietate = righeVietate(leggi(SCHEDA))
        for (const impronta of Object.keys(IMPRONTE_NC)) {
            expect(vietate, `manca dalla scheda l'impronta vietata di ${IMPRONTE_NC[impronta]}`).toContain(impronta)
        }
    })

    it('nessuna riga accettata dalla scheda ha un\'impronta vietata', () => {
        const accettate = righeAccettate(leggi(SCHEDA))
        expect(accettate.length).toBeGreaterThanOrEqual(3)
        for (const r of accettate) {
            expect(IMPRONTE_NC[r.impronta], `${r.apk} è ${IMPRONTE_NC[r.impronta]}`).toBeUndefined()
        }
    })

    it('ogni modello nel repo è dichiarato con la sua impronta vera, e nessuno è un file vietato', () => {
        const accettate = righeAccettate(leggi(SCHEDA))
        const file = readdirSync(resolve(RADICE, CARTELLA_MODELLI)).filter((f) => f.endsWith('.onnx'))
        expect(file.sort()).toEqual(['embedding_model.onnx', 'melspectrogram.onnx', 'talos.onnx'])
        for (const f of file) {
            const dati = readFileSync(resolve(RADICE, CARTELLA_MODELLI, f))
            const impronta = sha256(dati)
            expect(IMPRONTE_NC[impronta], `${f} è ${IMPRONTE_NC[impronta]}`).toBeUndefined()
            const riga = accettate.find((r) => r.apk === `parola/${f}`)
            expect(riga, `${f} non è dichiarato nella scheda`).toBeTruthy()
            expect(riga?.sorgente).toBe(`src/main/parola/${f}`)
            expect(riga?.byte).toBe(dati.length)
            expect(riga?.impronta).toBe(impronta)
        }
    })

    it('niente si scarica più dal rilascio di openWakeWord', () => {
        const scheda = leggi(SCHEDA)
        expect(scheda).not.toMatch(/^Base: `[^`]*openWakeWord[^`]*`$/m)
    })

    it('il cancello di Gradle ferma un\'impronta vietata, dichiarata o vera', () => {
        const gradle = leggi('android/app/build.gradle')
        const compito = gradle.slice(gradle.indexOf("tasks.register('preparaOrecchioParola')"))
        expect(compito).toContain('def fermaSeVietata = { String nome, String impronta ->')
        expect(compito).toContain('attesi.each { apk, dati -> fermaSeVietata(apk, dati[1]) }')
        expect(compito).toContain('inCasa.each { apk, dati -> fermaSeVietata(apk, dati[2]) }')
        expect(compito.match(/fermaSeVietata\(apk, vera\)/g)?.length).toBe(2)
        // Senza impronte vietate nella scheda la build si ferma: la lista non può sparire in silenzio.
        expect(compito).toMatch(/\|\| vietate\.isEmpty\(\)\) \{/)
    })

    it('il generatore e la sua prova stanno nel repo, con la fonte Google fissata per impronta', () => {
        const script = leggi('scripts/parola/rifai_modelli_parola.py')
        expect(script).toContain('FONTE_SHA256 = "0f626c42009c1eb916401b7b2800229a211e43100115bc591b9afbf1b60da27f"')
        expect(script).toContain('google/speech-embedding')
        expect(leggi('scripts/parola/confronta_modelli_parola.py')).toContain('class Orecchio')
    })
})
