import { describe, expect, it } from 'vitest'
import { fraseDelMotivoR4, fraseErroreR4 } from '@/lib/harness/r4/fraseErroreR4'
import { messaggioErroreModelloR4 } from '@/lib/harness/r4/modelloR4'
import { messaggioErroreServerR4 } from '@/lib/harness/r4/pianoR4'
import tutti from '@/lib/harness/r4/testi/errori-r4.json'
import generici from '@/lib/harness/r4/testi/errori-generici-r4.json'
import { testoDelServerR4 } from '@/lib/harness/r4/testiServerR4'

/**
 * ⛔ FRASI-UNICHE (censimento «Avvisi ed errori», punto b; Desktop 27/10/2026): una regola sola, `testoErroreServer` del desktop
 * (`components/errori.js:1206` @ r4 79ea996de), per la riga d'errore, i fogli e gli avvisi. Le voci inglesi sono i testi LETTERALI del
 * server: la voce vale solo se il suo inglese coincide col testo del server, i motivi prima del codice; se no resta il testo del server.
 */
describe('FRASI-UNICHE — il rifiuto del PC nella lingua dell’app, con la regola del desktop', () => {
    it('FU-01 il testo del server che coincide con un motivo dice la frase di quel motivo, anche se il motivo manca nella busta', () => {
        const modo = { code: 'SESSION_NOT_READY', message: 'The working mode is changed between turns, not while the model is working' }
        expect(fraseErroreR4(modo, 'it')).toBe('La modalità di lavoro si cambia fra un giro e l’altro, non mentre il modello sta lavorando')
        expect(fraseErroreR4({ ...modo, reason: 'mode-change-while-running' }, 'en')).toBe(modo.message)
    })

    it('FU-02 AL CONTRARIO: un testo del server diverso resta con le sue parole, mai la frase generica del codice', () => {
        const preciso = { code: 'SESSION_NOT_READY', message: 'Wait: the summary of this chat is being written right now (3 s left)' }
        expect(fraseErroreR4(preciso, 'it')).toBe(preciso.message)
        expect(fraseErroreR4(preciso, 'it')).not.toBe('Sessione non pronta per questa azione')
    })

    it('row 133: the refusals of a yes and of an automation speak the language of the app', () => {
        for (const [code, inItaliano] of [['MCP_CHANGED', 'Il connettore è cambiato'], ['HOOK_CHANGED', "L'hook è cambiato"], ['AUTOMATION_OF_ANOTHER_DEVICE', 'Questa automazione è di un altro dispositivo'],
            ['TRUST_PROJECT_UNRESOLVED', 'Non trovo la cartella del progetto'], ['TRUST_FILE_UNAVAILABLE', 'Il file coi tuoi consensi non si può aprire']]) {
            const message = (generici.en as Record<string, string>)[`${code}.message`]
            expect(message, code).toBeTruthy()
            expect(fraseErroreR4({ code, message }, 'it')).toContain(inItaliano)
            expect(fraseErroreR4({ code, message }, 'en')).toBe(message)
        }
    })

    it('FU-03 i codici del censimento che arrivavano in inglese: SESSION_LEASED, UNKNOWN_OPERATION, i motivi di OPERATION_FAILED', () => {
        expect(fraseErroreR4({ code: 'SESSION_LEASED', message: tutti.en['SESSION_LEASED.message'] }, 'it')).toBe(tutti.it['SESSION_LEASED.message'])
        expect(fraseErroreR4({ code: 'UNKNOWN_OPERATION', message: tutti.en['UNKNOWN_OPERATION.message'] }, 'it')).toBe(tutti.it['UNKNOWN_OPERATION.message'])
        expect(fraseErroreR4({ code: 'OPERATION_FAILED', message: tutti.en['OPERATION_FAILED.timeout'] }, 'it')).toBe(tutti.it['OPERATION_FAILED.timeout'])
    })

    it('FU-04 senza testo del server la frase del codice; senza codice né testo, niente; mai un codice grezzo', () => {
        expect(fraseErroreR4({ code: 'SESSION_LEASED' }, 'it')).toBe(tutti.it['SESSION_LEASED.message'])
        expect(fraseErroreR4({}, 'it')).toBe('')
        expect(fraseErroreR4({ code: 'MAI_VISTO', message: 'Something odd' }, 'it')).toBe('Something odd')
    })

    it('FU-05 ogni voce estratta torna se stessa: l’inglese letterale del server diventa la sua frase italiana', () => {
        for (const [chiave, inglese] of Object.entries(tutti.en)) {
            if (/\{/u.test(inglese)) continue // le voci coi parametri si provano con la busta vera
            const [codice, motivo] = chiave.split('.')
            const reason = motivo === 'message' ? undefined : motivo
            expect(fraseErroreR4({ code: codice, message: inglese, reason }, 'it'), chiave).toBe((tutti.it as Record<string, string>)[chiave])
        }
    })

    it('FU-06 la riga d’errore e il foglio del modo dicono la stessa frase (una regola sola)', () => {
        const busta = { code: 'SESSION_LEASED', message: tutti.en['SESSION_LEASED.message'] }
        expect(messaggioErroreModelloR4(busta, 'it')).toBe(tutti.it['SESSION_LEASED.message'])
        expect(messaggioErroreServerR4(busta, 'it')).toBe(tutti.it['SESSION_LEASED.message'])
        const modo = { code: 'SESSION_NOT_READY', message: 'Session not ready for this action' }
        expect(messaggioErroreServerR4(modo, 'it')).toBe('Sessione non pronta per questa azione')
    })

    it('FU-07 la frase del motivo (`fraseDelMotivo`) cerca in tutte le tabelle, e vale solo se `explanation` è il suo inglese', () => {
        const precisa = 'The working mode is changed between turns, not while the model is working'
        const busta = { code: 'SESSION_NOT_READY', message: 'Session not ready for this action', reason: 'mode-change-while-running', explanation: precisa }
        // la voce sta in `errori-sessioni`, non fra i motivi dei file: prima della regola unica qui tornava ''
        expect(fraseDelMotivoR4(busta, 'it')).toBe('La modalità di lavoro si cambia fra un giro e l’altro, non mentre il modello sta lavorando')
        expect(fraseDelMotivoR4(busta, 'en')).toBe(precisa)
        expect(fraseDelMotivoR4({ ...busta, explanation: 'Session not ready for this action' }, 'it')).toBe('')
        expect(fraseDelMotivoR4({ ...busta, reason: undefined }, 'it')).toBe('')
        expect(fraseDelMotivoR4({ ...busta, reason: 'motivo-mai-visto' }, 'it')).toBe('')
    })

    /* Nucleo 0.2.9: RunError copiato da `talosHarness.mjs:24917` (la riserva arriva senza chiave). */
    it('FU-08 il modello che si ferma a metà risposta: la frase della scheda del PC, in italiano e in inglese', () => {
        const busta = { code: 'rifiuto-del-modello', message: '⛔ the model stopped and refused to continue: the text that arrived is kept.' }
        expect(messaggioErroreModelloR4(busta, 'it')).toBe('Il modello si è fermato e ha rifiutato di continuare. Il testo qui sopra è quello scritto fino a quel punto: può essere incompleto.')
        expect(messaggioErroreModelloR4(busta, 'en')).toBe('The model stopped and refused to continue. The text above is what it wrote up to that point: it may be incomplete.')
        // AL CONTRARIO: un altro testo con lo stesso codice resta com'è, senza dire «il testo qui sopra»
        expect(messaggioErroreModelloR4({ ...busta, message: 'The model refused this request.' }, 'it')).not.toContain('qui sopra')
    })

    it('FU-10 a reason the phone knows says its own phrase also when the English of the PC has changed; raw only without a known reason', () => {
        const busta = { code: 'SESSION_NOT_READY', message: 'You can change the working mode only between two turns', reason: 'mode-change-while-running' }
        expect(fraseErroreR4(busta, 'it')).toBe('La modalità di lavoro si cambia fra un giro e l’altro, non mentre il modello sta lavorando')
        expect(fraseErroreR4(busta, 'en')).toBe('The working mode is changed between turns, not while the model is working')
        expect(fraseErroreR4({ problem: busta }, 'it')).toBe('La modalità di lavoro si cambia fra un giro e l’altro, non mentre il modello sta lavorando')
        expect(fraseErroreR4({ ...busta, reason: 'never-seen' }, 'it')).toBe(busta.message)
        expect(fraseErroreR4({ ...busta, reason: undefined }, 'it')).toBe(busta.message)
        // «message» is the generic phrase of the code, not a reason
        expect(fraseErroreR4({ ...busta, reason: 'message' }, 'it')).toBe(busta.message)
    })

    it('FU-11 a phrase of the reason with a hole nobody fills is not shown: the text of the PC stays', () => {
        const conBuco = Object.entries(tutti.en).find(([k, v]) => /\{\w+\}/u.test(v) && !k.endsWith('.message') && k.split('.').length === 2)!
        const [code, reason] = conBuco[0].split('.')
        const busta = { code, reason, message: 'New words of the PC' }
        expect(fraseErroreR4(busta, 'it')).toBe(busta.message)
        const params = Object.fromEntries([...conBuco[1].matchAll(/\{(\w+)\}/gu)].map((m) => [m[1], 'X7']))
        expect(fraseErroreR4({ ...busta, params }, 'it')).toContain('X7')
    })

    it('FU-12 the engine that did not start is a sentence in a conversation too, never its code', () => {
        const spento = { code: 'TALOS_R4_IRRAGGIUNGIBILE', message: 'TALOS_R4_SPENTO' }
        expect(fraseErroreR4(spento, 'it')).toBe('Il motore del Codice su questo dispositivo non è partito. Riprova.')
        expect(fraseErroreR4(spento, 'en')).toBe('The Code engine on this device did not start. Try again.')
    })

    it('FU-13 an engine that does not answer is a sentence too, whatever the native client wrote', () => {
        for (const message of ['TALOS_R4_IRRAGGIUNGIBILE', 'Failed to connect to /127.0.0.1:4178', '']) {
            const muto = { code: 'TALOS_R4_IRRAGGIUNGIBILE', message }
            expect(fraseErroreR4(muto, 'it')).toBe('Il Codice non risponde ancora. Riprova fra poco.')
            expect(fraseErroreR4(muto, 'en')).toBe('Code is not responding yet. Try again in a moment.')
        }
        expect(fraseErroreR4(new Error('TALOS_R4_IRRAGGIUNGIBILE'), 'en')).toBe('Code is not responding yet. Try again in a moment.')
    })

    it('FU-09 il rifiuto per sicurezza informatica dice anche i due rimedi', () => {
        expect(testoDelServerR4('server.providerOutcome.refusedCyber', null, '', 'it')).toMatch(/sicurezza informatica[\s\S]*Altro modello[\s\S]*Versione difensiva/u)
        expect(testoDelServerR4('server.providerOutcome.refusedCyber', null, '', 'en')).toMatch(/cybersecurity[\s\S]*Another model[\s\S]*Defensive version/u)
    })
})
