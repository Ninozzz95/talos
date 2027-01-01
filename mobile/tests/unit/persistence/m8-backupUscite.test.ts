import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

/*
 * M8-25 (PC 0.2.8, condizione T8): le uscite lunghe che il nucleo r4 salva in `files/codice-r4/state/sessions-store/uscite/`
 * (`TalosR4Avvio.kt`: `TALOS_HARNESS_UI_SESSIONS_DIR`, e il nucleo le mette in `<cartella delle sessioni>/uscite/<id>`) possono
 * portare testo privato: restano sul dispositivo, fuori dal backup e dal trasferimento fra dispositivi, dentro OGNI sezione.
 */
const xml = (nome: string) => readFileSync(resolve(process.cwd(), `android/app/src/main/res/xml/${nome}`), 'utf8')
const USCITE = /<exclude domain="file" path="codice-r4\/state\/sessions-store\/uscite\/"\s*\/>/g
const sezione = (testo: string, tag: string) => new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, 'u').exec(testo)?.[1] ?? ''

describe('M8-25 regole di backup', () => {
    it('le uscite salvate sono escluse in backup_rules.xml e in entrambe le sezioni di data_extraction_rules.xml', () => {
        const vecchie = xml('backup_rules.xml')
        expect(sezione(vecchie, 'full-backup-content').match(USCITE)).toHaveLength(1)
        const nuove = xml('data_extraction_rules.xml')
        expect(sezione(nuove, 'cloud-backup').match(USCITE)).toHaveLength(1)
        expect(sezione(nuove, 'device-transfer').match(USCITE)).toHaveLength(1)
        expect(nuove.match(USCITE)).toHaveLength(2)
    })

    it.each(['talos-db-migration.json', 'talos-db-migration.json.tmp', 'talos-db-kept/'])('le chat esportate in %s non escono dal telefono', (percorso) => {
        const riga = `<exclude domain="file" path="${percorso}" />`
        expect(sezione(xml('backup_rules.xml'), 'full-backup-content')).toContain(riga)
        expect(sezione(xml('data_extraction_rules.xml'), 'cloud-backup')).toContain(riga)
        expect(sezione(xml('data_extraction_rules.xml'), 'device-transfer')).toContain(riga)
    })

    it('la cartella è quella che il nucleo r4 usa davvero', () => {
        const avvio = readFileSync(resolve(process.cwd(), 'android/app/src/main/java/ai/talos/terminal/TalosR4Avvio.kt'), 'utf8')
        expect(avvio).toContain('File(context.filesDir, "codice-r4")')
        expect(avvio).toContain('stato = File(r, "state")')
        expect(avvio).toContain('a["TALOS_HARNESS_UI_SESSIONS_DIR"] = File(d.stato, "sessions-store").path')
        const registro = readFileSync(resolve(process.cwd(), '../harness-ui/src/session-store.mjs'), 'utf8')
        expect(registro).toMatch(/join\(cartellaStore, 'uscite', /u)
    })
})
