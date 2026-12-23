// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { PERCORSI_SEGRETI, eUnFileSegreto } from '../../../../harness-ui/src/path-policy.mjs'
import { ePercorsoSegretoDelNucleo, percorsoDaCoprire } from '@/lib/harness/r4/percorsoSegretoR4'
import elenco from '@/lib/harness/r4/testi/percorsi-segreti-r4.json'

/** La grammatica del telefono contro quella VERA del nucleo. I percorsi non esistono: il nucleo decide solo dal nome. */
const NOMI = [
    '.env', '.ENV', '.env.local', '.env.example', '.env.sample.production', 'prod.env', 'prod.example.env', 'environment.ts', '.envrc',
    'id_rsa', 'id_rsa.pub', 'id_rsa.pub.bak', 'ID_ED25519', 'id_rsa.template.bak', 'server.pem', 'server.dist.pem', 'x.KEY', 'x.key.example', 'a.pfx', 'a.ppk',
    'service-account.json', 'my_service_account-12.json', 'service-account.example.json', 'serviceaccount.yaml', 'config.json', 'config', 'credentials',
    'secrets.json', 'tokens.ts', 'prezzo.mjs', 'keys', 'login.keychain-db', 'cmdkey', 'VaultCmd', 'secret-tool', 'app.sample.yaml', 'README.md', 'a.pem:stream', '.netrc', '.npmrc', '.pgpass',
    ...PERCORSI_SEGRETI.nomiFile, ...PERCORSI_SEGRETI.prefissiNome, ...PERCORSI_SEGRETI.estensioni.map((e: string) => `nome${e}`),
]
const CARTELLE = [
    '', './', 'src/', '/home/x/', 'C:\\Users\\X\\', 'C:', '.ssh/', '/home/x/.SSH/', 'C:\\Users\\X\\.aws\\', '.docker/', 'a/.docker/b/', '.kube/', '.gnupg/', 'keyrings/',
    '/Users/x/Library/Keychains/', 'C:\\Users\\X\\AppData\\Roaming\\Microsoft\\Credentials\\', 'Microsoft/Vault/', 'https://x.invalid/.ssh/', '../', '~/.ssh/', '"', ' ',
]

describe('i percorsi segreti del nucleo, sul telefono', () => {
    it('PSEG-01 stessa risposta di eUnFileSegreto su ogni cartella per ogni nome', () => {
        const diversi: string[] = []
        let segreti = 0
        for (const cartella of CARTELLE) {
            for (const nome of NOMI) {
                const percorso = `${cartella}${nome}`
                const nucleo = eUnFileSegreto(percorso, { home: 'Z:/casa-che-non-esiste', cartella: 'Z:/progetto-che-non-esiste' })
                if (nucleo) segreti += 1
                if (ePercorsoSegretoDelNucleo(percorso) !== nucleo) diversi.push(`${percorso}: nucleo ${nucleo}`)
            }
        }
        expect(diversi).toEqual([])
        expect(segreti).toBeGreaterThan(300)
        expect(segreti).toBeLessThan(CARTELLE.length * NOMI.length - 100)
    })

    it('PSEG-02 l’elenco del telefono è quello del nucleo di oggi: se cambia là, qui è rosso', () => {
        const { frasiPortachiavi, ...dati } = PERCORSI_SEGRETI
        expect(frasiPortachiavi).toHaveLength(1) // comandi, non percorsi
        expect(elenco.elenco).toEqual(JSON.parse(JSON.stringify(dati)))
    })

    it('PSEG-03 le barre raddoppiate e i prefissi di Windows contano anche quando il telefono guida un PC', () => {
        for (const s of ['C:\\\\Users\\\\X\\\\.ssh\\\\id_ed25519', '\\\\?\\C:\\\\Users\\\\X\\\\.ssh\\\\a', 'C:.env::$DATA']) expect(ePercorsoSegretoDelNucleo(s), s).toBe(true)
    })

    it('PSEG-04 regola del giudice: secret, password o credentials nel nome del file, non nella cartella', () => {
        for (const s of ['secrets.json', 'a/My-Password.txt', 'C:\\x\\CREDENTIALS.old', 'a/passwords/']) expect(percorsoDaCoprire(s), s).toBe(true)
        for (const s of ['src/prezzo.mjs', 'secret/readme.md', '.env.example', 'id_rsa.pub']) expect(percorsoDaCoprire(s), s).toBe(false)
    })
})
