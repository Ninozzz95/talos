import { describe, expect, it } from 'vitest'
import { talosDettaglioDelPasso, talosPassiDelCodice, talosTitoloDelPasso, type TalosVoceDelCodice } from '@/lib/chat/riepilogoDeiPassi'

/*
 * ⛔ Porto della cura 0.2.9 sulla linea del telefono (giudice, 19/12/2026 notte): il «Riepilogo dei passi» del Codice riceve dalla pagina
 * (`public/harness-ui/app.js`, `vociDelRiepilogo`) il BERSAGLIO di ogni chiamata, calcolato dagli argomenti grezzi (`bersaglioAttrezzo`:
 * per `shell` il comando tagliato a 60). Gli argomenti qui passano dalle maschere, il bersaglio no: diventava `detail` del passo
 * (`riepilogoDeiPassi.ts`, `talosPassiDelCodice`), e la riga del foglio, il titolo di un passo interrotto e il testo del comando senza
 * argomenti (`comandoDelPasso`, il ripiego su `attrezzo.detail`) mostravano il segreto in chiaro.
 */
const SEGRETI: Array<[string, string]> = [
    ['curl -H "Authorization: Bearer sk-abcdefghijklmnopqrstuvwxyz0123" https://x', 'sk-abcdefghijklmnopqrstuvwxyz0123'],
    ['mysql -u root --password hunter2secret db', 'hunter2secret'],
    ['AWS_SECRET_ACCESS_KEY=wJalrXUtnFEMIK7MDENGbPxRfiCYEXAMPLEKEY aws s3 ls', 'wJalrXUtnFEMIK7MDENGbPxRfiCYEXAMPLEKEY'],
    ['https://api.example.com/v1?token=abcd1234efgh5678ijkl', 'abcd1234efgh5678ijkl'],
    ['git clone https://user:Sup3rS3cretPass@host.example/r…', 'Sup3rS3cretPass'],
    // il segreto sulla seconda riga: una maschera che copre solo la prima riga muore
    ['cd x\ncurl -H "Authorization: Bearer sk-zyxwvutsrqponmlkjihgfedcba9876"', 'sk-zyxwvutsrqponmlkjihgfedcba9876'],
]
const t = (chiave: string, valori?: Record<string, string | number>) => `${chiave}${valori ? ` ${JSON.stringify(valori)}` : ''}`
const voce = (nome: string, bersaglio: string, argomenti = '', altro: Partial<TalosVoceDelCodice> = {}): TalosVoceDelCodice => ({
    nome, bersaglio, argomenti, esito: 'exit 0', problema: false, file: null, ...altro,
})

describe('riepilogo del Codice: il bersaglio della pagina passa dalla maschera dei comandi', () => {
    it('RBM-01 un comando senza argomenti (il ripiego sul bersaglio) non mostra il segreto: testo, riga, titolo interrotto', () => {
        for (const [bersaglio, segreto] of SEGRETI) {
            const [passo] = talosPassiDelCodice([voce('shell', bersaglio)])
            expect(passo!.comando?.testo, bersaglio).not.toContain(segreto)
            expect(passo!.comando?.testo, bersaglio).toContain('[redacted]')
            expect(talosDettaglioDelPasso(passo!), bersaglio).not.toContain(segreto)
            const [fermo] = talosPassiDelCodice([voce('shell', bersaglio, '', { esito: null, interrotta: true })])
            expect(talosTitoloDelPasso(fermo!, t), bersaglio).not.toContain(segreto)
        }
    })

    it('RBM-02 con gli argomenti coperti, il bersaglio grezzo non resta nel passo (dettaglio, sito, tutto il passo)', () => {
        for (const [bersaglio, segreto] of SEGRETI) {
            for (const nome of ['shell', 'naviga', 'web_search', 'leggi', 'note_create']) {
                const [passo] = talosPassiDelCodice([voce(nome, bersaglio, JSON.stringify({ comando: bersaglio, url: bersaglio, query: bersaglio, percorso: bersaglio }))])
                expect(passo!.dettaglio ?? '', `${nome} ${bersaglio}`).not.toContain(segreto)
                expect(JSON.stringify(passo), `${nome} ${bersaglio}`).not.toContain(segreto)
                expect(talosDettaglioDelPasso(passo!) ?? '', `${nome} ${bersaglio}`).not.toContain(segreto)
            }
        }
    })

    it('RBM-03 un bersaglio innocuo resta identico; uno tagliato dentro un apice parte dal comando, senza la riga di dubbio', () => {
        expect(talosPassiDelCodice([voce('leggi', 'src/app.ts')])[0]!.dettaglio).toBe('src/app.ts')
        expect(talosPassiDelCodice([voce('shell', 'npm test')])[0]!.comando?.testo).toBe('npm test')
        expect(talosPassiDelCodice([voce('web_search', '"meteo a roma"')])[0]!.dettaglio).toBe('"meteo a roma"')
        const tagliato = `echo "${'a'.repeat(80)}`.slice(0, 59) + '…'
        const [passo] = talosPassiDelCodice([voce('shell', tagliato)])
        expect(passo!.comando?.testo.startsWith('echo "aaaa'), passo!.comando?.testo).toBe(true)
        expect(passo!.dettaglio).toBe(passo!.comando?.testo)
        expect(talosPassiDelCodice([voce('shell', '')])[0]!.dettaglio).toBeNull()
    })
})
