import { describe, expect, it } from 'vitest'
import estratto from '@/lib/harness/r4/testi/fornitori-r4.json'
import {
    FONTI_R4,
    FORNITORI_DEL_TELEFONO_R4,
    ID_APP_DEL_TELEFONO_R4,
    fornitoreDelTelefonoR4,
    nomeAScermoDelFornitore,
    nomeDelFornitoreR4,
    profiliDelNucleoR4,
    fornitoriConChiaveR4,
    fornitoriSoloDelCodiceR4,
} from '@/lib/harness/r4/fornitoriR4'
import { FONTI_DI_CHAT_R4, FORNITORI_DEL_CODICE_R4, modelloR4DelProfilo, profiloDelModelloR4 } from '@/lib/harness/r4/modelloR4'

/**
 * ⛔ Riga 281 (owner v3058, giudice v3059): i 26 fornitori del telefono vengono dal registro del nucleo (il segno `telefono`), non da
 * un elenco a mano. Che l'estratto `fornitori-r4.json` sia il registro (al commit dichiarato e a HEAD) lo provano TSR4-06/07 in
 * `scripts/kernel-r4/testi-server-r4.test.mjs`: l'app non legge i file delle altre lane (LANE-01).
 */
const I_26_APP = [
    'openai', 'chatgpt', 'deepseek', 'kimi', 'minimax', 'qwen', 'zai', 'anthropic', 'gemini', 'openrouter', 'ollama', 'lmstudio',
    'groq', 'cerebras', 'mistral', 'together', 'fireworks', 'deepinfra', 'novita', 'nebius', 'xai', 'ollama-cloud', 'huggingface',
    'zai-anthropic', 'minimax-anthropic', 'local',
]

describe('fornitori del telefono dal registro del nucleo (riga 281)', () => {
    it('FR-01 l\'estratto porta la sua provenienza: il registro di r4 a un commit, con l\'impronta', () => {
        expect(estratto.schema).toBe('talos.mobile.fornitori-r4.v1')
        expect(estratto.origine.percorso).toMatch(/\/provider-registry\.mjs$/u)
        expect(estratto.origine.commit).toMatch(/^[0-9a-f]{40}$/u)
        expect(estratto.origine.sha256).toMatch(/^[0-9a-f]{64}$/u)
    })

    it('FR-02 sono i 26 dell\'owner; Tencent, Azure, Bedrock, Vertex no; `locale-ospite` è il motore dell\'app', () => {
        expect(FORNITORI_DEL_TELEFONO_R4).toHaveLength(26)
        expect([...ID_APP_DEL_TELEFONO_R4]).toEqual(I_26_APP)
        for (const fuori of ['azure', 'bedrock', 'vertex', 'tencent', 'esterno']) expect(fornitoreDelTelefonoR4(fuori)).toBeNull()
        expect(fornitoreDelTelefonoR4('local')?.id).toBe('locale-ospite')
        expect(fornitoreDelTelefonoR4('groq')).toMatchObject({ id: 'groq', app: 'groq', chiave: true, indirizzo: false })
        expect(fornitoreDelTelefonoR4('lmstudio')).toMatchObject({ chiave: false, indirizzo: true })
    })

    it('FR-03 il Codice e la chat leggono lo stesso elenco: niente più liste a mano in modelloR4', () => {
        expect([...FORNITORI_DEL_CODICE_R4]).toEqual(I_26_APP)
        expect(FONTI_DI_CHAT_R4).toBe(FONTI_R4)
        expect(FONTI_R4).toEqual(estratto.fonti)
        // ogni fornitore del telefono è anche una fonte che r4 riconosce davanti ai due punti
        for (const f of FORNITORI_DEL_TELEFONO_R4) expect(FONTI_R4).toContain(f.id)
    })

    it('FR-04 il nome nelle due lingue: dal registro, o dal dizionario del PC per chi ha un\'etichetta tradotta', () => {
        expect(nomeDelFornitoreR4('groq', 'it')).toBe('Groq')
        expect(nomeDelFornitoreR4('zai-anthropic', 'en')).toBe('Z.AI (Anthropic port)')
        expect(nomeDelFornitoreR4('zai-anthropic', 'it')).toBe('Z.AI (porta Anthropic)')
        expect(nomeDelFornitoreR4('sconosciuto', 'it')).toBeNull()
    })

    /*
     * I fornitori che la chat del telefono non ha (Groq, Mistral, xAI…): nel Codice coi modelli di riserva del registro, quando l'app
     * ha la loro chiave. Quelli della chat restano coi profili della chat (niente doppioni).
     */
    const DELLA_CHAT = new Set(['openai', 'chatgpt', 'deepseek', 'anthropic', 'gemini', 'openrouter', 'ollama', 'local'])

    it('FR-05 il Codice offre i modelli dei fornitori nuovi solo con la chiave nell\'app, e senza doppioni della chat', () => {
        const profili = profiliDelNucleoR4({ conChiave: new Set(['groq', 'zai-anthropic', 'openai']), giaNellaChat: DELLA_CHAT })
        expect(profili.map((p) => p.id)).toEqual(['r4:groq:openai/gpt-oss-20b', 'r4:zai-anthropic:glm-5.3-flash', 'r4:zai-anthropic:glm-5.3'])
        expect(profili[0]).toMatchObject({ provider: 'groq', model: 'openai/gpt-oss-20b', display_name: 'GPT OSS 20B', has_secret: true, show_in_composer: true })
        // la scelta torna a r4 con la sua fonte, e la sessione ritrova lo stesso profilo
        expect(modelloR4DelProfilo(profili[0])).toBe('groq:openai/gpt-oss-20b')
        expect(profiloDelModelloR4('zai-anthropic:glm-5.3', profili)).toBe(profili[2])
        // senza chiave, nessun profilo: il foglio non promette un modello che non può rispondere
        expect(profiliDelNucleoR4({ conChiave: new Set(), giaNellaChat: DELLA_CHAT })).toEqual([])
    })

    it('FR-06 i fornitori nuovi del Codice: i 26 meno gli 8 della chat, e LM Studio aspetta il catalogo vivo', () => {
        const tutti = new Set(FORNITORI_DEL_TELEFONO_R4.map((f) => f.app))
        const profili = profiliDelNucleoR4({ conChiave: tutti, giaNellaChat: DELLA_CHAT })
        const fornitori = new Set(profili.map((p) => p.provider))
        expect([...fornitori].every((f) => !DELLA_CHAT.has(f))).toBe(true)
        // LM Studio non ha modelli di riserva nel registro: si sceglie dopo, dal catalogo vivo (resta da fare)
        expect(fornitori.size).toBe(17)
        expect(fornitori.has('lmstudio')).toBe(false)
    })

    it('FR-07 quali fornitori nuovi hanno la chiave: si chiede solo per quelli che ne vogliono una e che la chat non ha; un guasto è «no»', async () => {
        const chiesti: string[] = []
        const conChiave = await fornitoriConChiaveR4(async (id) => {
            chiesti.push(id)
            if (id === 'xai') throw new Error('archivio chiuso')
            return id === 'groq' || id === 'mistral'
        }, DELLA_CHAT)
        expect([...conChiave].sort()).toEqual(['groq', 'mistral'])
        expect(chiesti).toHaveLength(17)
        for (const id of ['openai', 'lmstudio', 'local', 'chatgpt']) expect(chiesti).not.toContain(id)
    })
    it('FR-08 la scheda dei fornitori ha una riga per la chiave di ogni fornitore nuovo: i 17 che ne vogliono una e che la chat non ha', () => {
        const righe = fornitoriSoloDelCodiceR4(DELLA_CHAT)
        expect(righe).toHaveLength(17)
        expect(righe.map((f) => f.app)).toEqual([
            'kimi', 'minimax', 'qwen', 'zai', 'groq', 'cerebras', 'mistral', 'together', 'fireworks', 'deepinfra', 'novita', 'nebius', 'xai',
            'ollama-cloud', 'huggingface', 'zai-anthropic', 'minimax-anthropic',
        ])
        // ogni riga sa dove si prende la chiave (la pagina del registro), e il nome è quello del registro
        expect(righe.every((f) => f.chiave && typeof f.paginaChiavi === 'string' && f.paginaChiavi.startsWith('https://'))).toBe(true)
        expect(righe.find((f) => f.app === 'groq')?.paginaChiavi).toBe('https://console.groq.com/keys')
        // FR-07 chiede le chiavi degli stessi fornitori: una sola regola per «chi è nuovo»
        expect(fornitoriSoloDelCodiceR4(new Set(ID_APP_DEL_TELEFONO_R4))).toEqual([])
    })
})

// ⛔ Riga 281 (owner v3058): i fornitori che vengono dal registro di r4 (Groq, Z.AI porta Anthropic…) hanno il loro nome, nella lingua
// dell'app, non «Fornitore sconosciuto»; quelli che l'app disegna da sé tengono il nome dell'app. Sta in `fornitoriR4.ts`, non in
// `mobileProviders.ts`, perché l'estratto non entri nel pezzo d'avvio (AVVIO-03).
describe('FR-09 il nome a schermo dei fornitori del registro di r4', () => {
    const t = (chiave: string) => `[${chiave}]`
    it('FR-09 un fornitore del registro ha il suo nome nelle due lingue; uno ignoto resta ignoto', () => {
        expect(nomeAScermoDelFornitore('groq', t, 'it')).toBe('Groq')
        expect(nomeAScermoDelFornitore('zai-anthropic', t, 'it')).toBe('Z.AI (porta Anthropic)')
        expect(nomeAScermoDelFornitore('zai-anthropic', t, 'en')).toBe('Z.AI (Anthropic port)')
        expect(nomeAScermoDelFornitore('zai-anthropic', t, 'fr')).toBe('Z.AI (Anthropic port)')
        expect(nomeAScermoDelFornitore('openai', t, 'it')).toBe('OpenAI')
        expect(nomeAScermoDelFornitore('azure', t, 'it')).toBe('[models.unknownProvider]')
        expect(nomeAScermoDelFornitore('local', t, 'it')).toBe('[models.localEngineLabel]')
        expect(nomeAScermoDelFornitore(null, t, 'it')).toBe('[models.unknownProvider]')
    })
})
