// @vitest-environment jsdom
/**
 * ⛔ La legge «ogni azione di TALOS si può chiedere al modello in chat», tenuta da un cancello.
 *
 * I nomi vengono dalle SORGENTI, non da un secondo elenco: un comando, uno slash, una preferenza o una funzione di store nata
 * senza voce in `catalogo.ts` fa rossa questa prova. Se sei qui per quello: la cura è decidere la voce, non toccare la prova.
 */
import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const disco = vi.hoisted(() => new Map<string, string>())
vi.mock('@capacitor/preferences', () => ({
    Preferences: {
        get: async ({ key }: { key: string }) => ({ value: disco.get(key) ?? null }),
        set: async ({ key, value }: { key: string, value: string }) => { disco.set(key, value) },
        remove: async ({ key }: { key: string }) => { disco.delete(key) },
    },
}))

// Le preferenze degli aggiornamenti le tiene Android: qui un Android finto che le ricorda.
vi.mock('@/services/appUpdates', async (vero) => {
    const stato = { soloWifi: true, avvisami: true, modo: 'scarica' }
    return {
        ...await vero<object>(),
        talosAggiornamenti: stato,
        talosRileggiAggiornamenti: async () => {},
        talosModoAggiornamenti: () => stato.modo,
        talosImpostaAggiornamenti: async (scelte: object) => { Object.assign(stato, scelte) },
        talosImpostaModoAggiornamenti: async (modo: string) => { stato.modo = modo },
    }
})

import { TALOS_AZIONI, TALOS_IMPOSTAZIONI, TALOS_LUOGHI, type TalosImpostazioneId } from '@/lib/tools/azioniTalos/azioni'
import { TALOS_CATALOGO, TALOS_SOLO_VISTA, type TalosVoce } from '@/lib/tools/azioniTalos/catalogo'
import { TALOS_IN_ATTESA, type TalosAreaInAttesa } from '@/lib/tools/azioniTalos/inAttesa'
import { talosImpostazioniDelTelefono } from '@/lib/tools/azioniTalos/impostazioni'
import { TALOS_MOBILE_SETTINGS_TABS } from '@/components/talos/settings/settingsTabs'
import { TALOS_MOBILE_COMMANDS } from '@/lib/mobileCommandRegistry'
import { toTalosMobileSlashCommands } from '@/lib/mobileSlashCommands'
import { TALOS_AGENT_TOOL_CONTROLS } from '@/lib/tools/toolControlCatalog'
import { __resetSettingsStoreForTests, useSettingsStore } from '@/stores/settings'
import { __resetThemeStoreForTests } from '@/stores/theme'
import { __resetTalosSpeechServiceForTests } from '@/services/speech'
import { __resetTalosI18nForTests, createTalosI18n } from '@/i18n'

const catalogo = TALOS_CATALOGO as Record<keyof typeof TALOS_CATALOGO, Record<string, TalosVoce>>
const leggi = (percorso: string) => readFileSync(percorso, 'utf8').replaceAll('\r\n', '\n')

/**
 * I nomi dell'ultimo oggetto reso dal corpo, scritto nel `return { … }` o con un nome (`const x = { … }` e `return x` in fondo):
 * lì ogni store mette ciò che le schermate possono chiamare.
 */
function resi(percorso: string): string[] {
    const testo = leggi(percorso)
    const colNome = [...testo.matchAll(/\n {4}const (\w+)(?:: \w+)? = \{\n/gu)].filter(([, nome]) => testo.includes(`\n    return ${nome}\n}\n`))
    const da = Math.max(testo.lastIndexOf('\n    return {\n'), colNome.at(-1)?.index ?? -1)
    const corpo = testo.slice(da, testo.indexOf('\n    }\n', da)).replace(/\/\*[\s\S]*?\*\//gu, '')
    return [...corpo.matchAll(/^ {8}(\S.*)$/gmu)].flatMap(([, riga]) => {
        const nomi = riga!.replace(/\/\/.*$/u, '').trim()
        if (/^(?:\w+,\s*)+$/u.test(nomi)) return nomi.split(',').map((nome) => nome.trim()).filter(Boolean)
        const uno = /^(?:get |async )?(\w+)(?=[,:(])/u.exec(nomi)
        return uno && !/^[}\])]/u.test(nomi) ? [uno[1]!] : []
    })
}

function metodi(percorso: string, interfaccia: string): string[] {
    const testo = leggi(percorso)
    const da = testo.indexOf(`\nexport interface ${interfaccia} {`)
    return [...testo.slice(da, testo.indexOf('\n}\n', da)).matchAll(/^ {4}(\w+)\(/gmu)].map((voce) => voce[1]!)
}

const esportate = (percorso: string) =>
    [...leggi(percorso).matchAll(/^export (?:async )?function (talos\w+)/gmu)].map((voce) => voce[1]!)

/** Anche quelle senza `talos` davanti; fuori solo gli aiuti delle prove. */
const tutteLeEsportate = (percorso: string) =>
    [...leggi(percorso).matchAll(/^export (?:async )?function (\w+)/gmu)].map((voce) => voce[1]!).filter((nome) => !/^__|PerTest$/u.test(nome))

const SORGENTI: Record<Exclude<keyof typeof TALOS_CATALOGO, 'preferenze' | 'altrove'>, () => string[]> = {
    comandi: () => TALOS_MOBILE_COMMANDS.map((comando) => comando.id),
    slash: () => toTalosMobileSlashCommands(TALOS_MOBILE_COMMANDS).map((comando) => comando.slash),
    controllore: () => resi('src/stores/chatController.ts').filter((nome) => !TALOS_SOLO_VISTA.controllore.includes(nome)),
    conversazioni: () => resi('src/stores/chat.ts').filter((nome) => !TALOS_SOLO_VISTA.conversazioni.includes(nome)),
    connessioni: () => resi('src/lib/remoto/computerRemoti.ts').filter((nome) => !TALOS_SOLO_VISTA.connessioni.includes(nome)),
    tema: () => metodi('src/stores/theme.ts', 'ThemeStore'),
    impostazioni: () => metodi('src/stores/settings.ts', 'SettingsStore'),
    modelliLocali: () => esportate('src/stores/localModels.ts'),
}

const voci = Object.entries(catalogo).flatMap(([parte, elenco]) => Object.entries(elenco).map(([nome, voce]) => ({ dove: `${parte}.${nome}`, voce })))

/** Quante sono oggi e quante mancano. ⛔ `MANCANO` può solo accorciarsi: si toglie una riga quando la cosa si può chiedere. */
const QUANTE = 261
const MANCANO: string[] = []
/** Le azioni del pezzo dopo (`inAttesa.ts`): il numero scende quando una diventa vera. */
const IN_ATTESA = 36
/** Letture che servono solo a dare gli id a un'altra azione: nessun bottone le chiama da sole. */
const DI_SERVIZIO: Record<string, string> = {
    'notification.list': 'notification.seen',
    // La stessa funzione di `appUpdates.ts` scrive tutte e due.
    'set.updates_notices': 'set.updates_wifi_only',
}
/** Le voci «mai», contate per motivo (la prima parola del motivo). */
const MAI = { ingranaggio: 25, lettura: 7, salvataggio: 4, valore: 2 }

describe('⛔ ogni azione di TALOS ha una voce', () => {
    it.each(Object.keys(SORGENTI) as (keyof typeof SORGENTI)[])('%s: le sorgenti e il catalogo dicono gli stessi nomi', (parte) => {
        const nomi = SORGENTI[parte]()
        // Una lettura che non trova niente darebbe due insiemi vuoti e una prova verde per sbaglio.
        expect(nomi.length).toBeGreaterThan(3)
        expect(Object.keys(catalogo[parte]).sort()).toEqual([...new Set(nomi)].sort())
    })

    it('uno stato tolto dagli store se ne va anche da qui', () => {
        for (const [parte, percorso] of [
            ['controllore', 'src/stores/chatController.ts'], ['conversazioni', 'src/stores/chat.ts'], ['connessioni', 'src/lib/remoto/computerRemoti.ts'],
        ] as const) expect(resi(percorso)).toEqual(expect.arrayContaining([...TALOS_SOLO_VISTA[parte]]))
    })

    it('ogni preferenza salvata ha la sua voce', () => {
        const stato = useSettingsStore().state as unknown as Record<string, object>
        const campi = Object.entries(stato).flatMap(([sezione, valore]) => Array.isArray(valore)
            ? [`${sezione}.`]
            : Object.keys(valore).map((campo) => `${sezione}.${campo}`))
        const scoperti = campi.filter((campo) => !vocePerCampo(campo))
        expect(scoperti).toEqual([])
        const morte = Object.keys(catalogo.preferenze).filter((nome) => nome.endsWith('.*')
            ? !(nome.slice(0, -2) in stato)
            : !campi.includes(nome))
        expect(morte).toEqual([])
    })

    it('i bottoni fuori dagli store esistono ancora dove il catalogo li mette', () => {
        for (const nome of Object.keys(catalogo.altrove)) {
            const [percorso, funzione] = nome.split('#') as [string, string]
            expect(leggi(percorso), nome).toMatch(new RegExp(`export (?:async )?function ${funzione}\\b`, 'u'))
        }
    })

    it('ogni voce porta da qualche parte: attrezzo vero, luogo vero, motivo scritto', () => {
        const attrezzi = new Set<string>(TALOS_AGENT_TOOL_CONTROLS.map((voce) => voce.id))
        for (const { dove, voce } of voci) {
            if ('fa' in voce) {
                expect(voce.fa.length, dove).toBeGreaterThan(0)
                for (const nome of voce.fa) {
                    const mia = /^talos_action:(.+)$/u.exec(nome)?.[1]
                    expect(mia ? Object.hasOwn(TALOS_AZIONI, mia) || Object.hasOwn(TALOS_IMPOSTAZIONI, mia) : attrezzi.has(nome), `${dove} -> ${nome}`).toBe(true)
                }
            } else if ('apre' in voce) expect(Object.hasOwn(TALOS_LUOGHI, voce.apre), dove).toBe(true)
            else expect(('mai' in voce ? voce.mai : voce.manca).length, dove).toBeGreaterThan(15)
        }
    })

    it('⛔ «apre» porta dove il bottone sta davvero: la scheda che chiama la funzione dello store', () => {
        const pannelli = { 'settings.account': 'Account', 'settings.privacy': 'Privacy' } as const
        const bottoni = {
            'settings.account': { segno: 'replayIntroduction', voci: [['impostazioni', 'setOnboarding'], ['preferenze', 'onboarding.*']] },
            'settings.privacy': { segno: 'settings.setLocalEngineProbeConsent', voci: [['impostazioni', 'setLocalEngineProbeConsent'], ['preferenze', 'local_engine_probe.*']] },
        } as const
        for (const [luogo, { segno, voci: mie }] of Object.entries(bottoni)) {
            expect(leggi(`src/components/talos/settings/TalosMobileSettings${pannelli[luogo as keyof typeof pannelli]}Panel.vue`)).toContain(segno)
            for (const [gruppo, nome] of mie) expect((catalogo as Record<string, Record<string, TalosVoce>>)[gruppo]![nome], nome).toEqual({ apre: luogo })
        }
    })

    it('ogni luogo ha una rotta e una scheda che esistono', () => {
        const rotte = [...leggi('src/lib/mobileRoutes.ts').matchAll(/name: '([\w-]+)'/gu)].map((voce) => voce[1])
        const schede = TALOS_MOBILE_SETTINGS_TABS.map((scheda) => scheda.id as string)
        for (const [id, luogo] of Object.entries(TALOS_LUOGHI)) {
            expect(rotte, id).toContain(luogo.rotta)
            if ('scheda' in luogo) expect(schede, id).toContain(luogo.scheda)
        }
    })

    it('ciò che l’attrezzo sa fare è tutto nel catalogo', () => {
        const citate = new Set([
            ...voci.flatMap(({ voce }) => 'fa' in voce ? voce.fa : []),
            ...Object.values(TALOS_IN_ATTESA as Record<string, TalosAreaInAttesa>).flatMap(({ fatte = {} }) => Object.values(fatte).map((id) => `talos_action:${id}`)),
        ])
        const sole = [...Object.keys(TALOS_AZIONI), ...Object.keys(TALOS_IMPOSTAZIONI)]
            .filter((id) => !citate.has(`talos_action:${id}`) && !Object.hasOwn(DI_SERVIZIO, id))
        expect(sole).toEqual([])
    })

    it('⛔ ciò che manca può solo accorciarsi', () => {
        expect(voci.filter(({ voce }) => 'manca' in voce).map(({ dove }) => dove).sort()).toEqual(MANCANO)
        expect(voci).toHaveLength(QUANTE)
    })

    it.each(Object.entries(TALOS_IN_ATTESA) as [string, TalosAreaInAttesa][])('⛔ in attesa, %s: ogni funzione del file è nell’elenco, col suo motivo', (_area, { file, legge, attesa, fatte = {}, apre = {}, interne = [] }) => {
        const nomi = legge === 'resi' ? resi(file) : legge === 'esportate' ? tutteLeEsportate(file) : metodi(file, legge.interfaccia)
        expect(nomi.length).toBeGreaterThan(0)
        const scritti = [...Object.keys(attesa), ...Object.keys(fatte), ...Object.keys(apre), ...interne]
        for (const [nome, luogo] of Object.entries(apre)) expect(Object.hasOwn(TALOS_LUOGHI, luogo), nome).toBe(true)
        expect(new Set(scritti).size, 'un nome sta in un posto solo').toBe(scritti.length)
        expect(scritti.sort()).toEqual([...new Set(nomi)].sort())
        for (const [nome, motivo] of Object.entries(attesa)) expect(motivo.length, nome).toBeGreaterThan(15)
        for (const [nome, azione] of Object.entries(fatte)) expect(Object.hasOwn(TALOS_AZIONI, azione) || Object.hasOwn(TALOS_IMPOSTAZIONI, azione), nome).toBe(true)
    })

    it('⛔ l’elenco in attesa può solo accorciarsi', () => {
        expect(Object.values(TALOS_IN_ATTESA as Record<string, TalosAreaInAttesa>).reduce((somma, { attesa }) => somma + Object.keys(attesa).length, 0)).toBe(IN_ATTESA)
    })

    it('⛔ «mai» resta solo a ciò che non ha un bottone né una schermata, e può solo accorciarsi', () => {
        const mai = voci.flatMap(({ voce }) => 'mai' in voce ? [voce.mai] : [])
        const conti = Object.fromEntries([...new Set(mai)].map((motivo) => [motivo.split(' ')[0], mai.filter((altro) => altro === motivo).length]))
        expect(conti).toEqual(MAI)
    })
})

function vocePerCampo(campo: string): TalosVoce | undefined {
    return catalogo.preferenze[campo] ?? catalogo.preferenze[`${campo.split('.')[0]}.*`]
}

describe('⛔ le preferenze, sugli store veri', () => {
    const scelta = { modello: 'a', livello: 'high', esteso: false }

    beforeEach(async () => {
        disco.clear()
        __resetSettingsStoreForTests()
        __resetThemeStoreForTests()
        await __resetTalosI18nForTests()
        await createTalosI18n()
        await useSettingsStore().hydrate()
        Object.assign(scelta, { modello: 'a', livello: 'high', esteso: false })
        // jsdom non ha voci: un dispositivo vero sì.
        vi.stubGlobal('SpeechSynthesisUtterance', function Frase() {})
        vi.stubGlobal('speechSynthesis', {
            getVoices: () => ['voce-1', 'voce-2'].map((id) => ({ voiceURI: id, name: id, lang: 'it-IT' })),
            addEventListener: () => {},
        })
        __resetTalosSpeechServiceForTests()
    })

    afterEach(() => {
        vi.unstubAllGlobals()
        __resetTalosSpeechServiceForTests()
    })

    const preferenze = () => talosImpostazioniDelTelefono({
        profili: () => ['a', 'b'].map((id) => ({ id, show_in_composer: true, status: 'available', provider: 'openai', has_secret: true }) as never),
        modello: () => scelta.modello,
        ragionamento: () => scelta.livello as never,
        scalini: () => ['low', 'high'],
        esteso: () => scelta.esteso,
        estesoDisponibile: () => true,
        scegliModello: async (id) => { scelta.modello = id },
        scegliRagionamento: async (livello) => { scelta.livello = livello },
        scegliEsteso: async (acceso) => { scelta.esteso = acceso },
    })

    const campi = () => new Map(Object.entries(useSettingsStore().state as unknown as Record<string, object>)
        .flatMap(([sezione, valore]) => Object.entries(valore).map(([campo, dato]) => [`${sezione}.${campo}`, JSON.stringify(dato)] as const)))

    it.each(Object.keys(TALOS_IMPOSTAZIONI) as TalosImpostazioneId[])('%s scrive, si rilegge e non tocca altro', async (id) => {
        const voce = preferenze()[id]
        const adesso = voce.leggi()
        const ammessi = voce.valori()
        const nuovo = 'min' in ammessi
            ? String(Number(adesso) === ammessi.min ? ammessi.max : ammessi.min)
            : ammessi.find((valore) => valore !== adesso)
        expect(nuovo).toBeDefined()
        const prima = campi()
        await voce.scrivi(nuovo!)
        expect(voce.leggi()).toBe(nuovo)
        // Dopo la scrittura cambiano SOLO i campi che il catalogo assegna a questa preferenza.
        for (const [campo, valore] of campi()) {
            if (valore === prima.get(campo)) continue
            const sua = vocePerCampo(campo)
            expect(sua && 'fa' in sua ? sua.fa : [], `${id} ha cambiato ${campo}`).toContain(`talos_action:${id}`)
        }
    })

    it('⛔ il modello non ha una strada per privacy, permessi, PIN, chiavi e attrezzi', () => {
        const protetti = [
            'security', 'tools', 'agent_tools', 'tools_chosen', 'tool_authorizations', 'search', 'browser', 'local_engine_probe', 'model_lab',
            'shell.library_access', 'shell.memory_write_access', 'shell.image_attachment_consent', 'shell.library_context_enabled',
            'shell.library_context_policy', 'shell.plan_scope',
        ]
        for (const nome of protetti) {
            const sue = Object.entries(catalogo.preferenze).filter(([campo]) => campo === nome || campo.startsWith(`${nome}.`))
            expect(sue.length, nome).toBeGreaterThan(0)
            for (const [campo, voce] of sue) expect('fa' in voce, campo).toBe(false)
        }
    })
})
