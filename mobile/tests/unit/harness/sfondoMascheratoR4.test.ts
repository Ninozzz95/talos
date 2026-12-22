import { describe, expect, it } from 'vitest'
import { testoVoceCodaR4, vociDellaStrisciaR4 } from '@/lib/harness/r4/codaR4'
import { processiDagliEventiR4 } from '@/lib/harness/r4/processiR4'

/*
 * ⛔ Cura 0.2.9 (giudice, 19/12/2026 notte): un comando in sottofondo che finisce mentre l'agente lavora entra nella striscia della coda
 * («Comando in sottofondo finito «curl -H "Authorization: Bearer sk-…" …: completato»») com'era, coi segreti. La striscia ora lo mostra
 * con la maschera dei comandi del telefono (`comandoPerLoSchermoR4`, la forma della carta del nucleo); il modello legge sempre il vero.
 * E la riga dei Processi che prende il comando dal risultato (gli argomenti non l'avevano) passa dalla stessa maschera: qui una prova.
 */
const SEGRETI: Array<[string, string]> = [
    ['curl -H "Authorization: Bearer sk-abcdefghijklmnopqrstuvwxyz0123" https://x.example &', 'sk-abcdefghijklmnopqrstuvwxyz0123'],
    ['mysql -u root --password hunter2secret db', 'hunter2secret'],
    ['AWS_SECRET_ACCESS_KEY=wJalrXUtnFEMIK7MDENGbPxRfiCYEXAMPLEKEY aws s3 ls', 'wJalrXUtnFEMIK7MDENGbPxRfiCYEXAMPLEKEY'],
    ['curl "https://api.example.com/v1?token=abcd1234efgh5678ijkl"', 'abcd1234efgh5678ijkl'],
    ['git clone https://user:Sup3rS3cretPass@host.example/repo.git', 'Sup3rS3cretPass'],
    ['echo {"password":"hun', 'hun'],
    // giro 2 (revisore): il segreto sulla seconda riga, così una maschera che copre solo la prima riga muore
    ['cd x\ncurl -H "Authorization: Bearer sk-zyxwvutsrqponmlkjihgfedcba9876" https://y.example &', 'sk-zyxwvutsrqponmlkjihgfedcba9876'],
]
const voceSfondo = (comando: string) => ({
    id: 'v1', testo: `The background command \`${comando}\` completed (exit code 0).`, origine: 'sfondo', toolCallId: 'call_1',
    sfondo: { comando, esito: 'riuscito', codice: 0 },
})

describe('sfondo mascherato: la striscia della coda e la riga dei Processi', () => {
    it('SFM-01 la striscia non mostra il segreto di un comando in sottofondo finito, in ogni forma', () => {
        for (const [comando, segreto] of SEGRETI) {
            for (const lingua of ['it', 'en']) {
                const [voce] = vociDellaStrisciaR4({ voci: [voceSfondo(comando)] }, { sessioneId: null, lingua, ora: '00:00' })
                expect(voce.testo, comando).not.toContain(segreto)
                expect(voce.testo, comando).toContain('[redacted]')
                expect(testoVoceCodaR4(voceSfondo(comando), { sessioneId: null, lingua })).not.toContain(segreto)
            }
        }
    })

    it('SFM-02 un comando innocuo resta identico nella striscia', () => {
        expect(testoVoceCodaR4(voceSfondo('npm test'), { sessioneId: null, lingua: 'en' })).toContain('«npm test: ')
        expect(testoVoceCodaR4(voceSfondo('ls -la | grep x > out.txt'), { sessioneId: null, lingua: 'it' })).toContain('«ls -la | grep x > out.txt: ')
    })

    it('SFM-03 Processi: il comando preso dal risultato (gli argomenti non lo avevano) è coperto', () => {
        for (const [comando, segreto] of SEGRETI) {
            const [p] = processiDagliEventiR4([
                { type: 'ToolCallStart', toolCallId: 'call_r', toolCallName: 'shell' },
                { type: 'ToolCallArgs', toolCallId: 'call_r', delta: '{}' },
                { type: 'ToolCallResult', toolCallId: 'call_r', uscita: 0, comando },
            ] as never, { adesso: 0 })
            expect(p.comando, comando).not.toContain(segreto)
            expect(p.comando, comando).toContain('[redacted]')
        }
        const [innocuo] = processiDagliEventiR4([
            { type: 'ToolCallStart', toolCallId: 'call_n', toolCallName: 'shell' },
            { type: 'ToolCallResult', toolCallId: 'call_n', uscita: 0, comando: '  npm test  ' },
        ] as never, { adesso: 0 })
        expect(innocuo.comando).toBe('npm test')
    })

    it('SFM-04 un comando innocuo lungo, tagliato dentro un apice: la striscia parte dal comando, senza la riga di dubbio della carta', () => {
        const lungo = `echo "${'a'.repeat(600)}`.slice(0, 500)
        for (const lingua of ['it', 'en']) {
            const testo = testoVoceCodaR4(voceSfondo(lungo), { sessioneId: null, lingua })
            expect(testo).toContain('«echo "aaaa')
            expect(testo).not.toContain('la carta non riesce')
        }
        // un comando che comincia davvero con una riga fra parentesi quadre resta intero
        expect(testoVoceCodaR4(voceSfondo('[ -f x ]\nnpm test'), { sessioneId: null, lingua: 'en' })).toContain('«[ -f x ] npm test: ')
    })
})
