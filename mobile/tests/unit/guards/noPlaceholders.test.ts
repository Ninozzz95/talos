/**
 * ⛔ CANCELLO «NIENTE SEGNAPOSTO, NIENTE TASTI SCOLLEGATI» (riga 284 della 0.1.52, giudice v3059).
 *
 * L'owner, 02/12/2026: «togliere tutto ciò che è finto o non collegato». Il censimento della 0.1.51 ne aveva trovati 19:
 * due pulsanti «Continua con Google/Apple · Presto» che rispondevano solo «non ancora», una sezione «In arrivo»
 * nell'introduzione, quattro voci delle impostazioni che aprivano «Non ancora disponibile», un'etichetta legale
 * «Apache-2.0 (da confermare)», due pulsanti del riquadro del browser che emettevano un evento che nessuno ascoltava,
 * un interruttore di funzione spento a vita, impostazioni salvate e mai lette, un registro di parità che mentiva.
 *
 * Questa prova legge i sorgenti come testo (nessun montaggio, nessun dispositivo) e ogni regola fallisce con
 * l'elenco `file:riga` di ciò che è tornato. Un'eccezione si aggiunge SOLO alle liste qui sotto, con il motivo.
 */
import { readFileSync, readdirSync, existsSync } from 'node:fs'
import { join, relative, resolve, sep } from 'node:path'
import { describe, expect, it } from 'vitest'
import { TALOS_EN_MESSAGES } from '@/i18n/locales/en'
import { TALOS_IT_MESSAGES } from '@/i18n/locales/it'
import { TALOS_MOBILE_SETTINGS_TABS } from '@/components/talos/settings/settingsTabs'

const MOBILE = resolve(__dirname, '../../..')
const SRC = join(MOBILE, 'src')

type Sorgente = { file: string; testo: string }

function cammina(cartella: string, fuori: (nome: string) => boolean, dentro: (nome: string) => boolean): string[] {
    const trovati: string[] = []
    for (const voce of readdirSync(cartella, { withFileTypes: true })) {
        const percorso = join(cartella, voce.name)
        if (voce.isDirectory()) {
            if (!fuori(voce.name)) trovati.push(...cammina(percorso, fuori, dentro))
        } else if (dentro(voce.name)) {
            trovati.push(percorso)
        }
    }
    return trovati
}

const CARTELLE_FUORI = new Set(['generated', 'node_modules', '__tests__'])
/** Tutti i sorgenti dell'app, senza file di prova e senza codice generato. */
function sorgenti(radice = SRC): Sorgente[] {
    return cammina(radice, (nome) => CARTELLE_FUORI.has(nome), (nome) => /\.(ts|vue)$/.test(nome) && !/\.(test|spec)\.ts$/.test(nome) && !nome.endsWith('.d.ts'))
        .map((file) => ({ file: relative(MOBILE, file).split(sep).join('/'), testo: readFileSync(file, 'utf8') }))
}

const TUTTI = sorgenti()
const VUE = TUTTI.filter((s) => s.file.endsWith('.vue'))
const FUORI_DALLE_LINGUE = TUTTI.filter((s) => !s.file.startsWith('src/i18n/locales/'))

function riga(testo: string, indice: number): number {
    return testo.slice(0, indice).split('\n').length
}

/** La parte `<template>` di un `.vue`, con i commenti HTML sostituiti da spazi (le righe restano al loro posto). */
function template(testo: string): { inizio: number; corpo: string } {
    const inizio = testo.indexOf('<template')
    const fine = testo.lastIndexOf('</template>')
    if (inizio < 0 || fine < 0) return { inizio: 0, corpo: '' }
    const corpo = testo.slice(inizio, fine).replace(/<!--[\s\S]*?-->/g, (commento) => commento.replace(/[^\n]/g, ' '))
    return { inizio, corpo }
}

/** Ogni coppia `chiave.puntata → valore` di un catalogo delle lingue. */
function foglie(catalogo: unknown, prefisso = ''): Array<[string, string]> {
    if (typeof catalogo === 'string') return [[prefisso, catalogo]]
    if (!catalogo || typeof catalogo !== 'object') return []
    return Object.entries(catalogo as Record<string, unknown>).flatMap(([chiave, valore]) => foglie(valore, prefisso ? `${prefisso}.${chiave}` : chiave))
}

// ── Regola 1 e 9: le parole del segnaposto ───────────────────────────────────────────────────────────────────────────
/** Una promessa o un'assenza dichiarata a schermo: «presto», «in arrivo», «da confermare», «non in questa build»… */
const SEGNAPOSTO = /lorem|ipsum|coming soon|\bTODO\b|\bTBD\b|placeholder text|da confermare|to be confirmed|\bpresto\b|(?<!as |too )\bsoon\b|in arrivo|not in this build|non in questa build|on the roadmap|è prevista|not available yet|non ancora disponibile|not installed yet|non ancora installat/iu
/** «Non c'è»: una chiave che lo dice deve almeno essere mostrata da qualcuno, o è un testo morto. */
const ASSENZA = /not installed|non installat|non disponibile|unavailable|not available/iu

/**
 * Le sole chiavi che possono contenere una parola di SEGNAPOSTO, ognuna con il motivo. Nessuna è una promessa.
 */
const CHIAVI_AMMESSE: Record<string, string> = {
    // «In arrivo…»: il blocco di codice che sta arrivando in streaming, adesso (`TalosMobileStreamingReply.vue`).
    'messageMarkdown.codeIncoming': 'streaming in corso, non una promessa',
}
/** Interi rami del catalogo fuori dalla regola: frasi di esempio da leggere ad alta voce, non testi dell'app. */
const RAMI_AMMESSI = ['personalVoiceContent.']
const ammessa = (chiave: string) => chiave in CHIAVI_AMMESSE || RAMI_AMMESSI.some((ramo) => chiave.startsWith(ramo))

/** Gli attributi di un tag da `inizio` fino alla `>` che lo chiude, saltando quelle dentro le virgolette. */
function attributiDi(corpo: string, inizio: number): string {
    let i = inizio
    let virgolette: string | null = null
    for (; i < corpo.length; i++) {
        const c = corpo[i]
        if (virgolette) { if (c === virgolette) virgolette = null } else if (c === '"' || c === "'") virgolette = c; else if (c === '>') break
    }
    return corpo.slice(inizio, i)
}

/**
 * Il sorgente senza commenti (grezzo: basta per cercare nomi, non per eseguire). Prima le righe `// …` intere, così un
 * `/harness/*` scritto in un commento non apre un blocco che si mangia il file; poi i blocchi; poi i `//` in coda.
 */
function senzaCommenti(testo: string): string {
    return testo
        .replace(/<!--[\s\S]*?-->/g, '')
        .replace(/^\s*\/\/[^\n]*/gm, '')
        .replace(/\/\*[^\n]*?\*\//g, ' ')
        .replace(/^\s*\/\*[\s\S]*?\*\//gm, '')
        .replace(/\s\/\/[^\n]*/g, '')
}

/** Chiavi con una parola d'assenza che nessuno mostra, lasciate con il motivo (regola 9). */
const ASSENZE_LASCIATE: Record<string, string> = {}

// ── Regola 5: eventi emessi da un tocco che nessuno ascolta ──────────────────────────────────────────────────────────
/**
 * `genitore:Componente:evento` → perché lì l'evento può restare senza ascoltatore. Quasi sempre il pulsante che lo emette
 * è dietro una condizione che QUEL genitore non accende mai. Un'eccezione che non serve più fa fallire la prova.
 * «DIFETTO APERTO»: tasto vero e scollegato trovato da questa prova il 02/12/2026, fuori dal compito D1-D4 della riga 284;
 * è in `RAPPORTO-A.md` della linea 0.1.52 e va curato in una riga sua, non nascosto.
 */
const EVENTI_FACOLTATIVI: Record<string, string> = {
    'src/App.vue:TalosMobileSidebar:update:open': 'barra `fixed` del tablet: non si apre né si chiude',
    'src/components/shell/TalosMobileRiprendi.vue:TalosMobileSpeedDial:started': 'serve al menu laterale per chiudersi; «Riprendi» è la pagina di base, la destinazione le si apre sopra e non c\'è nulla da chiudere',
    'src/components/chat/TalosMobileStreamingReply.vue:TalosMobileAttivitaDelTurno:apriFile': 'la risposta in volo non passa `apri-percorso`: nel riepilogo dei passi «Apri il file» non compare (compare a risposta salvata)',
    'src/components/chat/TalosMobileMessageList.vue:TalosMobileCompactionRow:annulla': 'la riga della compattazione NON riuscita non ha «Annulla» (`conAnnulla`); quella riuscita lo ascolta',
    'src/components/chat/TalosMobileCodaDellaChat.vue:TalosMobileCodaDelGiro:annulla': 'nella chat l\'editor si chiude da solo: solo il Codice deve rilasciare la voce presa sul PC',
    'src/components/chat/TalosMobileModelEffortDrawer.vue:TalosMobileComposerModelPicker:openModelLab': 'DIFETTO APERTO: il secondo selettore (modello esecutore) mostra «Apri laboratorio» e nessuno lo ascolta',
    'src/components/chat/TalosMobileModelEffortDrawer.vue:TalosMobileComposerModelPicker:selectModelRoutingProfile': 'il selettore dell\'esecutore non riceve profili di instradamento: la lista è vuota',
    'src/screens/CodiceR4Screen.vue:TalosMobileComposer:reviewTools': '`tool-review-count` non passato: «Rivedi N azioni» non compare',
    'src/screens/CodiceR4Screen.vue:TalosMobileMessageList:reviewAuthorization': '`pending-authorization-ids` non passato: il tasto dell\'attesa non compare',
    'src/screens/ContextScreen.vue:TalosMobileSavedLinkRow:openBrowser': 'passa sempre `actions`: il tasto del browser è il `v-else` e non compare',
    'src/screens/HarnessScreen.vue:TalosMobileStationOptionsSheet:reset': '`reset-label` non passato: niente «Ripristina»',
    'src/screens/MemoryScreen.vue:TalosMobileStationOptionsSheet:reset': '`reset-label` non passato: niente «Ripristina»',
    'src/screens/NotesScreen.vue:TalosMobileStationOptionsSheet:reset': '`reset-label` non passato: niente «Ripristina»',
    'src/screens/ResearchScreen.vue:TalosMobileStationOptionsSheet:reset': '`reset-label` non passato: niente «Ripristina»',
    'src/screens/TasksScreen.vue:TalosMobileStationOptionsSheet:reset': '`reset-label` non passato: niente «Ripristina»',
    'src/screens/HarnessSessionScreen.vue:TalosMobileComposer:reviewTools': '`tool-review-count` non passato: «Rivedi N azioni» non compare',
    'src/screens/HarnessSessionScreen.vue:TalosMobileComposer:queue': '`can-queue` non passato: «Accoda» non compare',
    'src/screens/HarnessSessionScreen.vue:TalosMobileComposer:stop': 'DIFETTO APERTO: con `sending = creatingSession` il tasto diventa «Ferma» e nessuno ascolta `stop`',
}

/**
 * Catene trovate il 02/12/2026 seguendo un tocco da figlio a genitore: il figlio emette da un tasto, un genitore lo
 * ripassa in su e un antenato non lo ascolta. Molte sono tasti nascosti in quella schermata (il compositore di Codice
 * non mostra il potenziatore), ma nessuna è stata verificata una per una: fuori dal compito D1-D4, elencate in
 * `RAPPORTO-A.md`. La lista è congelata: una catena NUOVA fa fallire la prova; una che sparisce va tolta da qui.
 */
const CATENE_DA_VERIFICARE = new Set<string>([
    'src/components/chat/TalosMobileChatMediaPanel.vue:TalosMobileImageViewer:openOriginChat',
    'src/components/chat/TalosMobileChatMediaPanel.vue:TalosMobileSavedLinkRow:action',
    'src/screens/ChatScreen.vue:TalosMobileComposer:selectExecutorModelProfile',
    'src/screens/ChatScreen.vue:TalosMobileComposer:selectModelRoutingProfile',
    'src/screens/ChatScreen.vue:TalosMobileMessageList:apriAllegato',
    'src/screens/ChatsScreen.vue:TalosMobileStationOptionsSheet:update:show',
    'src/screens/CodiceR4Screen.vue:TalosMobileComposer:updateLibraryTurnOverride',
    'src/screens/CodiceR4Screen.vue:TalosMobileComposer:selectExecutorModelProfile',
    'src/screens/CodiceR4Screen.vue:TalosMobileComposer:selectSlashCommand',
    'src/screens/CodiceR4Screen.vue:TalosMobileComposer:selectModelRoutingProfile',
    'src/screens/CodiceR4Screen.vue:TalosMobileComposer:enhancePrompt',
    'src/screens/CodiceR4Screen.vue:TalosMobileComposer:cancelPromptEnhancement',
    'src/screens/CodiceR4Screen.vue:TalosMobileComposer:insertPromptEnhancement',
    'src/screens/CodiceR4Screen.vue:TalosMobileComposer:replacePromptEnhancement',
    'src/screens/CodiceR4Screen.vue:TalosMobileComposer:updateEnhancerDepth',
    'src/screens/CodiceR4Screen.vue:TalosMobileComposer:updateEnhancerEffort',
    'src/screens/CodiceR4Screen.vue:TalosMobileMessageList:continueAfterLimit',
    'src/screens/CodiceR4Screen.vue:TalosMobileMessageList:resend',
    'src/screens/CodiceR4Screen.vue:TalosMobileMessageList:retry',
    'src/screens/CodiceR4Screen.vue:TalosMobileMessageList:saveToLibrary',
    'src/screens/CodiceR4Screen.vue:TalosMobileMessageList:details',
    'src/screens/CodiceR4Screen.vue:TalosMobileMessageList:delete',
    'src/screens/HarnessScreen.vue:TalosMobileStationOptionsSheet:update:show',
    'src/screens/HarnessSessionScreen.vue:TalosMobileComposer:removeAttachment',
    'src/screens/HarnessSessionScreen.vue:TalosMobileComposer:dismissAttachmentError',
    'src/screens/HarnessSessionScreen.vue:TalosMobileComposer:updateLibraryTurnOverride',
    'src/screens/HarnessSessionScreen.vue:TalosMobileComposer:selectModelRoutingProfile',
    'src/screens/MemoryScreen.vue:TalosMobileStationOptionsSheet:update:show',
    'src/screens/MemoryScreen.vue:TalosMobileStationOptionsSheet:update:group',
    'src/screens/NotesScreen.vue:TalosMobileStationOptionsSheet:update:show',
    'src/screens/NotesScreen.vue:TalosMobileStationOptionsSheet:update:group',
    'src/screens/ResearchScreen.vue:TalosMobileStationOptionsSheet:update:group',
    'src/screens/TasksScreen.vue:TalosMobileStationOptionsSheet:update:show',
    'src/screens/TasksScreen.vue:TalosMobileStationOptionsSheet:update:group',
])

// ── Regola 7: impostazioni salvate e mai lette ───────────────────────────────────────────────────────────────────────
/** Chiave di `stores/settings.ts` → perché resta senza lettori. Un'eccezione che non serve più fa fallire la prova. */
const CHIAVI_SENZA_LETTORI: Record<string, string> = {
    utility_model_mode: 'censimento #12: dato invisibile (le tendine sono già tolte); `stores/settings.ts` è condiviso con altre corsie della 0.1.52, si toglie in una riga sua',
    research_model_mode: 'censimento #12: come sopra',
    personal_rate: 'censimento #13: dato invisibile, la voce personale usa `voice.rate`; si toglie in una riga sua',
    scelte_da_rifare: 'lo legge avvisaScelteDaRifare nel negozio: lo dice alla persona e poi lo spegne',
    presentation_v2: 'segno di una migrazione già fatta: lo legge il negozio, non è una scelta',
    provider_ready: 'segno della migrazione a «ricerca del fornitore» (31/12/2026): lo legge parseSearchPreferences nel negozio, non è una scelta',
    type_defaults_v1: 'come sopra',
    ponte_sempre_acceso: 'censimento #14: lo stato vero vive nel plugin nativo; si toglie in una riga sua',
}

/** `feature_id` del registro → un file che prova che la funzione è nel codice: con quel file la voce non è `blocked`/`planned`. */
const PROVE_NEL_CODICE: Record<string, string> = {
    research: 'src/lib/research/researchJournal.ts',
    models_runtime: 'src/services/localEngine.ts',
}

describe('cancello: niente segnaposto, niente tasti scollegati (telefono)', () => {
    it('1 · le lingue non promettono né rimandano («presto», «in arrivo», «da confermare», «non in questa build»)', () => {
        const trovati: string[] = []
        for (const [lingua, catalogo] of [['en', TALOS_EN_MESSAGES], ['it', TALOS_IT_MESSAGES]] as const) {
            for (const [chiave, valore] of foglie(catalogo)) {
                if (ammessa(chiave)) continue
                if (SEGNAPOSTO.test(valore)) trovati.push(`${lingua}:${chiave} = ${JSON.stringify(valore.slice(0, 90))}`)
            }
        }
        expect(trovati).toEqual([])
    })

    it('2 · nessun testo segnaposto scritto a mano nei template', () => {
        const PAROLE = new RegExp(`${SEGNAPOSTO.source}|\\bFIXME\\b|\\bXXX\\b`, 'iu')
        const trovati: string[] = []
        for (const { file, testo } of VUE) {
            const { inizio, corpo } = template(testo)
            // Solo il testo fra i tag, non gli attributi (`placeholder=` di un campo è un suggerimento, non un dato finto).
            for (const m of corpo.matchAll(/>([^<>]+)</g)) {
                // Le interpolazioni `{{ t('tasks.state.todo') }}` sono chiavi, già sotto la regola 1.
                const scritto = m[1]!.replace(/\{\{[\s\S]*?\}\}/g, ' ')
                if (PAROLE.test(scritto)) trovati.push(`${file}:${riga(testo, inizio + m.index!)} ${m[1]!.trim().slice(0, 80)}`)
            }
        }
        expect(trovati).toEqual([])
    })

    it('3 · nessun gestore vuoto e nessun tasto che risponde solo con un avviso', () => {
        const trovati: string[] = []
        for (const { file, testo } of VUE) {
            const { inizio, corpo } = template(testo)
            for (const m of corpo.matchAll(/(?:@|v-on:)([\w:.-]+)="\s*(\(\s*\)\s*=>\s*\{\s*\}|\{\s*\}|undefined|null|noop|)\s*"/g)) {
                trovati.push(`${file}:${riga(testo, inizio + m.index!)} @${m[1]}="${m[2]}"`)
            }
            // Un `@click="nome"` la cui funzione fa SOLO `toasts.push(…)`: il «Continua con Google · Presto» della 0.1.51.
            for (const m of corpo.matchAll(/@click="(\w+)"/g)) {
                const corpoFunzione = new RegExp(`function ${m[1]}\\s*\\([^)]*\\)[^{]*\\{((?:\\s*//[^\\n]*)*)\\s*toasts\\.push\\([^;]*?\\)\\s*;?\\s*\\}`)
                if (corpoFunzione.test(testo)) trovati.push(`${file}:${riga(testo, inizio + m.index!)} @click="${m[1]}" mostra solo un avviso`)
            }
        }
        expect(trovati).toEqual([])
    })

    it('4 · ogni tag che si tocca porta da qualche parte', () => {
        // L'onda del tocco (`@pointerdown="onda.onPointerDown"`) è solo un effetto: non porta da nessuna parte.
        const DESTINAZIONE = /(?:@|v-on:)(?:click|pointerup|pointerdown(?!="onda.)|select|keydown|change|toggle|activate|update:[\w-]+)\b|type="submit"|:to=|\bto="|:href=|\bhref="|v-bind="|as-child|\bv-on="/
        const trovati: string[] = []
        for (const { file, testo } of VUE) {
            const { inizio, corpo } = template(testo)
            for (const m of corpo.matchAll(/<(button|Button|DropdownMenuItem|RouterLink|a)(?=[\s>])/g)) {
                const attributi = attributiDi(corpo, m.index! + m[0].length)
                if (DESTINAZIONE.test(attributi)) continue
                // Figlio di un `…Trigger as-child` / `DialogClose as-child`: il gestore è del genitore (reka).
                if (/<[\w.-]+[^<>]*\bas-child\b[^<>]*>\s*$/.test(corpo.slice(Math.max(0, m.index! - 400), m.index!))) continue
                trovati.push(`${file}:${riga(testo, inizio + m.index!)} <${m[1]}${attributi.replace(/\s+/g, ' ').slice(0, 100)}`)
            }
        }
        expect(trovati).toEqual([])
    })

    it('5 · ogni evento che un componente emette da un tocco è ascoltato da chi lo monta', () => {
        const kebab = (s: string) => s.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase()
        const nomeDi = (file: string) => file.split('/').at(-1)!.replace(/\.vue$/, '')
        /** Gli eventi che il valore di un gestore emette: `emit('x')` scritto lì, o dentro la funzione che chiama. */
        const emitDi = (valore: string, testo: string): string[] => {
            const nomi = [...valore.matchAll(/\$?emit\(\s*'([\w:-]+)'/g)].map((e) => e[1]!)
            const chiamata = /^\s*(\w+)\s*(?:\([^"]*\))?\s*$/.exec(valore)
            const funzione = chiamata && new RegExp(`function ${chiamata[1]}\\s*\\([^)]*\\)[^{]*\\{([\\s\\S]*?)\\n\\}`).exec(testo)
            for (const e of funzione?.[1]?.matchAll(/\bemit\(\s*'([\w:-]+)'/g) ?? []) nomi.push(e[1]!)
            return nomi
        }
        // Eventi che nascono da un tocco (`@click`, `@pointerup`): emessi lì o dalla funzione che il tocco chiama…
        const emessi = new Map<string, Set<string>>()
        const aggiungi = (componente: string, evento: string) => {
            const nomi = emessi.get(componente) ?? new Set<string>()
            if (nomi.has(evento)) return false
            emessi.set(componente, nomi.add(evento))
            return true
        }
        for (const { file, testo } of VUE) {
            for (const gestore of template(testo).corpo.matchAll(/(?:@|v-on:)(?:click|pointerup)(?:\.[\w.]+)?="([^"]*)"/g)) {
                for (const evento of emitDi(gestore[1]!, testo)) aggiungi(nomeDi(file), evento)
            }
        }
        // …e quelli che un genitore ripassa in su quando un figlio emette un evento nato da un tocco
        // (`@open-live="emit('openLive', $event)"`): la catena si segue fino a chi la lascia cadere.
        for (let cambiato = true; cambiato;) {
            cambiato = false
            for (const { file, testo } of VUE) {
                const { corpo } = template(testo)
                for (const [figlio, eventi] of [...emessi]) {
                    for (const uso of corpo.matchAll(new RegExp(`<${figlio}(?=[\\s/>])`, 'g'))) {
                        const attributi = attributiDi(corpo, uso.index! + uso[0].length)
                        for (const ascolto of attributi.matchAll(/(?:@|v-on:)([\w:-]+)(?:\.[\w.]+)?="([^"]*)"/g)) {
                            if (![...eventi].some((e) => e === ascolto[1] || kebab(e) === ascolto[1])) continue
                            for (const evento of emitDi(ascolto[2]!, testo)) cambiato = aggiungi(nomeDi(file), evento) || cambiato
                        }
                    }
                }
            }
        }
        const trovati: string[] = []
        const eccezioniUsate = new Set<string>()
        for (const { file, testo } of VUE) {
            const { inizio, corpo } = template(testo)
            for (const [componente, eventi] of emessi) {
                for (const uso of corpo.matchAll(new RegExp(`<${componente}(?=[\\s/>])`, 'g'))) {
                    const attributi = attributiDi(corpo, uso.index! + uso[0].length)
                    if (/\bv-on="/.test(attributi)) continue
                    for (const evento of eventi) {
                        if (evento.startsWith('update:') && new RegExp(`v-model(?::${evento.slice(7)})?=`).test(attributi)) continue
                        if (new RegExp(`(?:@|v-on:)(?:${evento}|${kebab(evento)})(?=[=\\s.>])`).test(attributi)) continue
                        const chiave = `${file}:${componente}:${evento}`
                        if (chiave in EVENTI_FACOLTATIVI || CATENE_DA_VERIFICARE.has(chiave)) { eccezioniUsate.add(chiave); continue }
                        trovati.push(`${file}:${riga(testo, inizio + uso.index!)} <${componente}> non ascolta «${evento}»`)
                    }
                }
            }
        }
        expect(trovati).toEqual([])
        expect(Object.keys(EVENTI_FACOLTATIVI).filter((chiave) => !eccezioniUsate.has(chiave)), 'eccezioni che non servono più').toEqual([])
        expect([...CATENE_DA_VERIFICARE].filter((chiave) => !eccezioniUsate.has(chiave)), 'catene che non ci sono più').toEqual([])
    })

    it('6 · nessun interruttore di funzione spento a vita', () => {
        const trovati: string[] = []
        for (const { file, testo } of TUTTI) {
            for (const m of testo.matchAll(/const\s+[A-Z][A-Z0-9_]*_(?:PRONTA|PRONTO|READY|ENABLED|ATTIVA|ATTIVO)\s*=\s*false\b/g)) {
                trovati.push(`${file}:${riga(testo, m.index!)} ${m[0]}`)
            }
        }
        expect(trovati).toEqual([])
    })

    it('7 · ogni impostazione salvata ha almeno un lettore fuori dal suo negozio', () => {
        const negozio = readFileSync(join(SRC, 'stores/settings.ts'), 'utf8')
        const chiavi = new Map<string, number>()
        negozio.split('\n').forEach((testo, indice) => {
            const m = /^\s{4,8}(?:readonly\s+)?([a-z][a-z0-9]*_[a-z0-9_]+)\??:\s*[A-Z'a-z(]/.exec(testo)
            if (m && !chiavi.has(m[1]!)) chiavi.set(m[1]!, indice + 1)
        })
        // Un commento che nomina la chiave non è un lettore.
        // Nemmeno il catalogo delle azioni: nomina OGNI chiave, e coprirebbe le impostazioni scollegate.
        const altri = TUTTI.filter((s) => s.file !== 'src/stores/settings.ts' && s.file !== 'src/lib/tools/azioniTalos/catalogo.ts').map((s) => senzaCommenti(s.testo))
        const orfane = [...chiavi].filter(([chiave]) => !altri.some((testo) => new RegExp(`\\b${chiave}\\b`).test(testo)))
        expect(chiavi.size).toBeGreaterThan(20)
        expect(orfane.filter(([chiave]) => !(chiave in CHIAVI_SENZA_LETTORI)).map(([chiave, n]) => `src/stores/settings.ts:${n} ${chiave}`)).toEqual([])
        expect(Object.keys(CHIAVI_SENZA_LETTORI).filter((chiave) => !orfane.some(([o]) => o === chiave)), 'eccezioni che non servono più').toEqual([])
    })

    it('8 · nessuna voce delle impostazioni porta a un pannello «non disponibile»', () => {
        const chiuse = TALOS_MOBILE_SETTINGS_TABS.filter((tab: object) => (tab as { availability?: string }).availability !== undefined
            && (tab as { availability?: string }).availability !== 'available').map((tab: { id: string }) => tab.id)
        expect(chiuse).toEqual([])
        expect(existsSync(join(SRC, 'components/talos/settings/TalosMobileSettingsCapabilityPanel.vue'))).toBe(false)
    })

    it('9 · una chiave che dice «non c\'è» è mostrata da qualcuno, o non esiste', () => {
        const usi = FUORI_DALLE_LINGUE.map((s) => s.testo).join('\n')
        // Chiavi composte a runtime (`settingsCenter.tabs.${tab.id}.label`) → modello.
        const modelli = [...usi.matchAll(/`([a-zA-Z]\w*\.[^`\s]*\$\{[^`]*)`/g)].map((m) => new RegExp(`^${m[1]!
            .split(/\$\{[^}]*\}/).map((pezzo) => pezzo.replace(/[.*+?^()|[\]\\]/g, '\\$&')).join('[\\w-]+')}$`))
        const trovati: string[] = []
        const lasciateUsate = new Set<string>()
        for (const [lingua, catalogo] of [['en', TALOS_EN_MESSAGES], ['it', TALOS_IT_MESSAGES]] as const) {
            for (const [chiave, valore] of foglie(catalogo)) {
                if (!SEGNAPOSTO.test(valore) && !ASSENZA.test(valore)) continue
                if (usi.includes(`'${chiave}'`) || usi.includes(`"${chiave}"`) || usi.includes(`\`${chiave}\``)) continue
                if (modelli.some((m) => m.test(chiave))) continue
                if (chiave in ASSENZE_LASCIATE) { lasciateUsate.add(chiave); continue }
                trovati.push(`${lingua}:${chiave} = ${JSON.stringify(valore.slice(0, 80))}`)
            }
        }
        expect(trovati).toEqual([])
        expect(Object.keys(ASSENZE_LASCIATE).filter((chiave) => !lasciateUsate.has(chiave)), 'eccezioni che non servono più').toEqual([])
    })

    it('10 · il registro di parità dice il vero sul codice di oggi', () => {
        const registro = JSON.parse(readFileSync(join(MOBILE, 'docs/feature-parity.json'), 'utf8')) as {
            payload: { generated_at: string; features: Array<{ feature_id: string; status: string; mobile_surface: string }> }
        }
        const nomiDiFile = new Set(TUTTI.map((s) => s.file.split('/').at(-1)!.replace(/\.(vue|ts)$/, '')))
        const trovati: string[] = []
        for (const voce of registro.payload.features) {
            if (/honest unavailable|not installed|unavailable state/i.test(voce.mobile_surface)) {
                trovati.push(`${voce.feature_id}: la superficie dichiara un'assenza («${voce.mobile_surface.slice(0, 60)}…»)`)
            }
            const prova = PROVE_NEL_CODICE[voce.feature_id]
            if (prova && (voce.status === 'blocked' || voce.status === 'planned') && existsSync(join(MOBILE, prova))) {
                trovati.push(`${voce.feature_id}: «${voce.status}» mentre la funzione è nel codice (${prova})`)
            }
            if (voce.status === 'implemented' || voce.status === 'verified') {
                for (const m of voce.mobile_surface.matchAll(/\b[A-Z]\w+(?:Screen|Panel|Center|Tray|Picker)\b/g)) {
                    if (!nomiDiFile.has(m[0])) trovati.push(`${voce.feature_id}: «${m[0]}» non esiste in src`)
                }
                if (/\beditor\b/i.test(voce.mobile_surface) && !TUTTI.some((s) => /(?:Theme|Tema)\w*Editor\.(vue|ts)$/.test(s.file))) {
                    trovati.push(`${voce.feature_id}: dichiara un editor che non esiste`)
                }
            }
        }
        expect(trovati).toEqual([])
        // Avviso, non cancello: un registro vecchio non è falso per forza, ma va riletto.
        const giorni = (Date.now() - Date.parse(registro.payload.generated_at)) / 86_400_000
        if (giorni > 60) console.warn(`feature-parity.json: generated_at ${registro.payload.generated_at}, ${Math.round(giorni)} giorni fa — va riletto contro il codice`)
    })
})
