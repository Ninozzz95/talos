// @vitest-environment node
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { talosEphemeralSessionId } from '@/lib/chat/ephemeralSession'
import { TALOS_EN_MESSAGES as en } from '@/i18n/locales/en'
import { TALOS_IT_MESSAGES as italiano } from '@/i18n/locales/it'
import { talosLeggiRottaNotifica, talosRottaDellaChat, talosRottaDellaSuperficie } from '@/lib/notifications/rottaNotifica'
import {
    talosAnteprimaPerNotifica, talosFraseDelGiro, talosStrumentoPerNotifica, talosTitoloChatPerNotifica,
    type TalosTraduttoreNotifica,
} from '@/lib/notifications/testoNotifica'
import { TALOS_TOOL_LABEL_KEYS } from '@/lib/tools/toolLabels'

const plugin = vi.hoisted(() => ({
    start: vi.fn(async (_: unknown) => ({ ok: true })),
    update: vi.fn(async (_: unknown) => ({ ok: true })),
    stop: vi.fn(async () => ({ ok: true })),
}))
vi.mock('@capacitor/core', async (originale) => ({
    ...await originale<typeof import('@capacitor/core')>(),
    registerPlugin: () => plugin,
}))

/**
 * ⛔⛔ Riga 343 (owner 31/12/2026, «da sistemare anche le notifiche mobile, a regola d'arte»): la notifica del lavoro in
 * corso diceva «tool_details», il nome con cui il modello chiama uno strumento. Questo cancello legge le frasi vere in tutte
 * e due le lingue E i sorgenti: una notifica nuova scritta a mano, con un nome interno, l'icona di Android o senza versione
 * per lo schermo bloccato lo fa diventare rosso.
 */
function traduttore(albero: unknown): TalosTraduttoreNotifica {
    return (chiave, parametri = {}) => {
        const voce = chiave.split('.').reduce<unknown>((nodo, pezzo) => (nodo as Record<string, unknown> | undefined)?.[pezzo], albero)
        if (typeof voce !== 'string') return chiave
        return voce.replace(/\{(\w+)\}/g, (intero, nome: string) => String(parametri[nome] ?? intero))
    }
}
const LINGUE = [['it', traduttore(italiano)], ['en', traduttore(en)]] as const

const CREATI_O_ESTERNI = [
    'tool_details', 'strumento_mai_visto', 'mcp__github__create_issue', 'github__create_issue', 'mcp_notion_search',
    'dyn_conta_spese', 'custom_conta_spese', 'contaSpese', 'constructor', '__proto__', '',
]

describe('le parole di una notifica', () => {
    for (const [lingua, t] of LINGUE) {
        it(`NOTIFICA-01 [${lingua}] nessuno strumento, noto o no, compare col suo nome interno`, () => {
            const nomi = [...Object.keys(TALOS_TOOL_LABEL_KEYS), ...CREATI_O_ESTERNI]
            expect(nomi.length).toBeGreaterThan(80)
            const sbagliate = nomi.map((nome) => [nome, talosStrumentoPerNotifica(nome, t)] as const).filter(([nome, frase]) =>
                frase.trim() === '' || /[_{}]|\w\.\w/.test(frase) || (nome !== '' && frase.toLowerCase() === nome.toLowerCase()))
            expect(sbagliate).toEqual([])
        })
    }

    it('NOTIFICA-02 più strumenti insieme sono una frase sola, col numero vero e il singolare giusto', () => {
        const [[, it_], [, en_]] = LINGUE
        const primo = talosStrumentoPerNotifica('library_search', it_)
        expect(talosFraseDelGiro(['library_search'], it_)).toBe(primo)
        expect(talosFraseDelGiro(['library_search', 'tool_details'], it_)).toBe(`${primo} e un’altra azione`)
        expect(talosFraseDelGiro(['library_search', 'tool_details', 'library_search'], it_)).toBe(`${primo} e altre 2 azioni`)
        expect(talosFraseDelGiro(['x_y', 'tool_details'], en_)).toMatch(/ and one more action$/)
        expect(talosFraseDelGiro(['x_y', 'tool_details', 'a_b', 'c_d'], en_)).toMatch(/ and 3 more actions$/)
        expect(talosFraseDelGiro([], it_)).toBe('Scrivo la risposta')
    })

    it('NOTIFICA-03 di una chat temporanea non esce né il titolo né la risposta; di una senza nome non esce il segnaposto', async () => {
        const t = LINGUE[0][1]
        const id = talosEphemeralSessionId('1')
        expect(talosTitoloChatPerNotifica({ id, titolo: 'Analisi del sangue', daIntitolare: false }, t)).not.toContain('sangue')
        expect(await talosAnteprimaPerNotifica(id, 'I valori sono nella norma', t)).toBe('La risposta è pronta.')
        expect(talosTitoloChatPerNotifica({ id: 'c1', titolo: 'Nuova chat', daIntitolare: true }, t)).toBe(t('chat.newChat'))
        expect(talosTitoloChatPerNotifica({ id: 'c1', titolo: '  ', daIntitolare: false }, t)).toBe(t('chat.newChat'))
        expect(talosTitoloChatPerNotifica({ id: 'c1', titolo: 'Viaggio', daIntitolare: false }, t)).toBe('Viaggio')
    })

    it('NOTIFICA-04 l’anteprima della risposta non porta i segni del markdown e resta corta', async () => {
        const t = LINGUE[0][1]
        const corta = await talosAnteprimaPerNotifica('c1', '## Ecco il piano\n\n- **Lunedì**: `treno`', t)
        expect(corta).toContain('Ecco il piano')
        expect(corta).not.toMatch(/[*#`]/)
        expect((await talosAnteprimaPerNotifica('c1', 'parola '.repeat(100), t)).length).toBeLessThanOrEqual(180)
        expect(await talosAnteprimaPerNotifica('c1', '   ', t)).toBe('La risposta è pronta.')
    })
})

describe('la notifica del lavoro in corso', () => {
    beforeEach(() => { vi.resetModules(); for (const f of Object.values(plugin)) f.mockClear() })

    it('NOTIFICA-05 dice chat, passo e pagina; con due lavori resta vera; alla fine se ne va', async () => {
        const { talosCustodeDellaChat } = await import('@/services/custodeDellaChat')
        const t = LINGUE[0][1]
        const viaggio = talosCustodeDellaChat({ id: 'a 1', titolo: 'Viaggio', daIntitolare: false }, t)
        const spesa = talosCustodeDellaChat({ id: 'b', titolo: 'Spesa', daIntitolare: false }, t)
        viaggio.risponde()
        expect(plugin.start).not.toHaveBeenCalled()
        viaggio.strumenti([{ name: 'tool_details' }])
        expect(plugin.start).toHaveBeenLastCalledWith({ title: 'Viaggio', text: 'Cerco come si fa', route: '/?chat=a%201' })
        spesa.strumenti([{ name: 'tool_details' }, { name: 'dyn_conta' }])
        viaggio.risponde()
        spesa.release()
        // resta il primo, con il SUO passo di adesso: scrive, non usa più lo strumento
        expect(plugin.update).toHaveBeenLastCalledWith({ title: 'Viaggio', text: 'Scrivo la risposta', route: '/?chat=a%201' })
        expect(plugin.stop).not.toHaveBeenCalled()
        viaggio.release()
        expect(plugin.stop).toHaveBeenCalledTimes(1)
        viaggio.strumenti([{ name: 'tool_details' }])
        const inviati = [...plugin.start.mock.calls, ...plugin.update.mock.calls].map(([v]) => JSON.stringify(v)).join('\n')
        expect(inviati).not.toMatch(/tool_details|dyn_conta/)
    })
})

describe('dove porta il tocco', () => {
    it('NOTIFICA-06 una chat torna quella chat, il resto resta la sua pagina', () => {
        expect(talosLeggiRottaNotifica(talosRottaDellaChat('a&b=c'))).toEqual({ path: '/', query: {}, chat: 'a&b=c' })
        expect(talosRottaDellaSuperficie('chat:a 1')).toBe('/?chat=a%201')
        expect(talosRottaDellaSuperficie('chat:')).toBeNull()
        expect(talosRottaDellaSuperficie('files')).toBeNull()
        expect(talosRottaDellaSuperficie(null)).toBeNull()
        expect(talosLeggiRottaNotifica('/research/r1?da=x')).toEqual({ path: '/research/r1', query: { da: 'x' }, chat: null })
        expect(talosLeggiRottaNotifica('')).toBeNull()
    })
})

// ------------------------------------------------------------------------------------------------ i sorgenti

const RADICE = join(import.meta.dirname, '../../..')
function file(cartella: string, estensioni: RegExp): string[] {
    return readdirSync(cartella).flatMap((nome) => {
        const percorso = join(cartella, nome)
        return statSync(percorso).isDirectory() ? file(percorso, estensioni) : estensioni.test(nome) ? [percorso] : []
    })
}
const corto = (percorso: string) => relative(RADICE, percorso).replace(/\\/g, '/')
/** Via i commenti: spiegano i difetti di ieri con le parole di ieri. */
const senzaCommenti = (testo: string) => testo.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1')

describe('nei sorgenti', () => {
    it('NOTIFICA-07 il testo di una notifica viene dalle lingue: mai una frase scritta a mano, mai il nome di uno strumento', () => {
        const righe = file(join(RADICE, 'src'), /\.(ts|vue)$/).flatMap((percorso) =>
            senzaCommenti(readFileSync(percorso, 'utf8')).split('\n').map((riga) => [corto(percorso), riga.trim()] as const))
        const chiamate = righe.filter(([, riga]) => /(\bcreateTalosRunKeeper|\b(keeper|custode)\??\.(engage|describe))\(/.test(riga))
        // se il motivo smette di trovare le chiamate il cancello non guarda più niente
        expect(chiamate.length).toBeGreaterThanOrEqual(9)
        const aMano = chiamate.filter(([, riga]) => {
            const dopo = riga.replace(/^.*?(createTalosRunKeeper|\.(engage|describe))\(/, '')
            return /^['"`]/.test(dopo) && !dopo.startsWith("'TALOS'") || /\.map\([^)]*\.name\)\.join/.test(dopo)
        })
        expect(aMano).toEqual([])
    })

    /** Testi fissi e uguali per tutti, senza niente della persona: a schermo bloccato dicono già solo il genere. */
    const SENZA_VERSIONE_PUBBLICA: Record<string, string> = {
        'aggiornamenti/TalosNotificaAggiornamento.kt': 'versione nuova di TALOS',
        'agent/TalosAccoppiamentoNotifica.kt': 'istruzioni per scrivere il codice, mai il codice',
        'parola/TalosParola.kt': 'il microfono è acceso',
        'TalosNotificaAspetto.java': 'è la versione pubblica',
    }
    const JAVA = join(RADICE, 'android/app/src/main/java/ai/talos')
    const costruttori = file(JAVA, /\.(java|kt)$/)
        .map((percorso) => ({ nome: relative(JAVA, percorso).replace(/\\/g, '/'), testo: senzaCommenti(readFileSync(percorso, 'utf8')) }))
        .filter(({ testo }) => /Notification(Compat)?\.Builder\(/.test(testo))

    it('NOTIFICA-08 ogni notifica nativa ha il simbolo di TALOS, parole dalle risorse e un codice suo per il tocco', () => {
        expect(costruttori.length).toBeGreaterThanOrEqual(9)
        for (const { nome, testo } of costruttori) {
            expect(testo.match(/setSmallIcon\((?!(ai\.talos\.)?TalosNotificaAspetto\.ICONA\)|ICONA\))[^)]*\)/g), nome).toBeNull()
            expect(testo.match(/set(ContentTitle|ContentText|SubText)\(\s*"[^"]*"/g), nome).toBeNull()
            expect(testo.match(/PendingIntent\.get(Activity|Broadcast|Service)\(\s*\w+,\s*0\s*,/g), nome).toBeNull()
        }
    })

    it('NOTIFICA-09 a schermo bloccato ogni notifica ha la sua versione pubblica, oppure non ha niente di privato', () => {
        for (const { nome, testo } of costruttori) {
            if (SENZA_VERSIONE_PUBBLICA[nome]) continue
            const quante = (testo.match(/Notification(Compat)?\.Builder\(/g) ?? []).length
            // la versione pubblica può essere costruita qui accanto: un costruttore per la notifica, uno per la sua pubblica
            const pubbliche = (testo.match(/\.setPublicVersion\(/g) ?? []).length
            const costruiteQui = (testo.match(/val pubblica = NotificationCompat\.Builder\(/g) ?? []).length
            expect(pubbliche, nome).toBeGreaterThanOrEqual(quante - costruiteQui)
        }
    })

    it('NOTIFICA-10 le frasi native usate dalle notifiche ci sono in tutte e due le lingue', () => {
        const leggi = (cartella: string) => readFileSync(join(RADICE, `android/app/src/main/res/${cartella}/strings.xml`), 'utf8')
        const inglese = leggi('values')
        const ita = leggi('values-it')
        const usate = new Set(costruttori.flatMap(({ testo }) => [...testo.matchAll(/R\.string\.(\w+)/g)].map((m) => m[1]!)))
        expect(usate.size).toBeGreaterThan(20)
        const mancanti = [...usate].filter((nome) => {
            const voce = inglese.match(new RegExp(`<string name="${nome}"([^>]*)>`))
            return !voce || (!voce[1]!.includes('translatable="false"') && !ita.includes(`<string name="${nome}"`))
        })
        expect(mancanti).toEqual([])
        // il motivo grezzo di un download (un codice, un errore inglese) non esce più
        expect(inglese + ita).not.toMatch(/talos_download_fine_fermato">[^<]*%/)
        for (const nome of ['talos_attivita_errore_pubblica', 'talos_attivita_mancata_pubblica']) {
            expect(inglese.includes(`"${nome}"`) && ita.includes(`"${nome}"`), nome).toBe(true)
        }
    })

    it('NOTIFICA-12 la rotta di un tocco parte sempre col gettone di TALOS e si legge solo dove il gettone è controllato', () => {
        const sorgenti = file(JAVA, /\.(java|kt)$/)
            .map((percorso) => ({ nome: relative(JAVA, percorso).replace(/\\/g, '/'), testo: senzaCommenti(readFileSync(percorso, 'utf8')) }))
        const conta = (testo: string, forma: RegExp) => (testo.match(forma) ?? []).length
        const partenze = sorgenti.filter(({ testo }) => /putExtra\((TalosDoneNotification\.)?EXTRA_ROUTE\b/.test(testo))
        expect(partenze.map(({ nome }) => nome).sort()).toEqual(['TalosNotificaAspetto.java', 'remoto/TalosSvegliaNotifiche.kt'])
        for (const { nome, testo } of partenze) {
            expect(conta(testo, /putExtra\((TalosNotificaAspetto\.)?EXTRA_GETTONE, (TalosNotificaAspetto\.)?gettone\(context\)\)/g), nome)
                .toBe(conta(testo, /putExtra\((TalosDoneNotification\.)?EXTRA_ROUTE\b/g))
        }
        expect(sorgenti.filter(({ testo }) => /getStringExtra\((TalosDoneNotification\.)?EXTRA_ROUTE\b/.test(testo)).map(({ nome }) => nome))
            .toEqual(['TalosNotificaAspetto.java'])
        expect(conta(sorgenti.find(({ nome }) => nome === 'TalosDonePlugin.java')!.testo, /TalosNotificaAspetto\.rottaDi\(getContext\(\), intent\)/g)).toBe(2)
    })

    it('NOTIFICA-13 col PIN di TALOS acceso titolo e testo passano dal segno `riservata`, anche negli avvisi già in tendina', () => {
        const di = (nome: string) => costruttori.find((voce) => voce.nome === nome)!.testo
        for (const nome of ['TalosNotificationCentre.java', 'TalosDoneNotification.java', 'TalosRunService.java']) {
            expect(di(nome), nome).toContain('TalosNotificaAspetto.parole(context, ')
            expect(di(nome), nome).not.toMatch(/(setContentTitle|setContentText|bigText)\(body\)/)
        }
        expect(di('TalosDoneNotification.java')).not.toMatch(/(setContentTitle|setContentText|bigText)\((title|text)\)/)
        expect(di('TalosRunService.java')).toMatch(/title = mostrate\[0\];\s+final String text = mostrate\[1\];/)
        expect(di('TalosNotificaAspetto.java')).toContain('TalosNotificaTesto.parole(TalosSveglia.INSTANCE.riservata(context), ')
        const sveglia = senzaCommenti(readFileSync(join(JAVA, 'remoto/TalosSveglia.kt'), 'utf8'))
        const accesa = sveglia.slice(sveglia.indexOf('fun impostaRiservata('), sveglia.indexOf('synchronized(lucchetto)', sveglia.indexOf('fun impostaRiservata(')))
        expect(accesa).toContain('TalosRunService.rinfresca(context)')
        expect(accesa).toContain('TalosNotificaAspetto.togliDettagli(context)')
    })
})
