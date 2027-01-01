import { existsSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

/*
 * AVVIO (25/09/2026, owner «procedi in ordine», punto 1: i tetti del pezzo d'avvio erano a 96 byte di JS e 33 di CSS).
 * Regola dell'owner del 14/08 (`scripts/verify-initial-chunk.mjs`): prima peso vero, poi pezzi a richiesta, mai un
 * contratto accorciato, il tetto per ultimo. Misurato sulla build (sourcemap + blocchi CSS di primo livello):
 * - `talos-motion-v6-simple.css` (le scene animate di sfondo dei temi, 16.819 byte nel CSS d'avvio) era importato da
 *   `main.ts`, ma le sue classi le usa solo lo sfondo (`TalosProceduralBackground` → `TalosMotionStage`), che `App.vue`
 *   carica già a richiesta. Vite carica il CSS di un pezzo a richiesta prima di eseguirlo: nessuno sfondo senza stile.
 * - i loghi dei fornitori sotto i 4 KB venivano incorporati come data URL nel JS d'avvio (Vite `assetsInlineLimit`);
 *   i tre più grossi escono con `?no-inline` (https://vite.dev/guide/assets, letto il 25/09/2026). Il riquadro del logo
 *   ha misura fissa: niente spostamenti mentre arriva.
 */
const src = (percorso: string) => readFileSync(resolve(__dirname, '../../../src', percorso), 'utf8')

/** Il grafo del pezzo d'avvio: gli import statici da `main.ts` (non `import type`, non `import()`), come fa Vite; `padre` dice chi ha portato dentro chi. */
function grafoDAvvio(): { radice: string; padre: Map<string, string | null> } {
    const radice = resolve(__dirname, '../../../src')
    const risolvi = (da: string, spec: string): string | null => {
        const base = spec.startsWith('@/') ? join(radice, spec.slice(2)) : spec.startsWith('.') ? resolve(dirname(da), spec) : null
        if (!base) return null
        const pulito = base.replace(/\?.*$/u, '')
        for (const e of ['', '.ts', '.vue', '.js', '.json', '/index.ts']) {
            if (existsSync(pulito + e) && statSync(pulito + e).isFile()) return pulito + e
        }
        return null
    }
    const padre = new Map<string, string | null>([[join(radice, 'main.ts'), null]])
    const coda = [join(radice, 'main.ts')]
    while (coda.length) {
        const file = coda.shift() as string
        if (!/\.(ts|vue|js)$/u.test(file)) continue
        let testo = readFileSync(file, 'utf8')
        if (file.endsWith('.vue')) testo = [...testo.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/gu)].map((m) => m[1]).join('\n')
        for (const m of testo.matchAll(/^\s*(?:import|export)\s+(?!type\b)(?:[^'";]*?\sfrom\s+)?['"]([^'"]+)['"]/gmu)) {
            const figlio = risolvi(file, m[1])
            if (figlio && !padre.has(figlio)) { padre.set(figlio, file); coda.push(figlio) }
        }
    }
    return { radice, padre }
}

describe('AVVIO — ciò che serve solo dopo non viaggia nel pezzo d’avvio', () => {
    it('AVVIO-01 le scene di sfondo le importa lo sfondo, non main.ts', () => {
        const importa = /^import\s+['"]@\/css\/talos-motion-v6-simple\.css['"]/m
        expect(src('main.ts')).not.toMatch(importa)
        expect(src('components/talos/workspace/TalosProceduralBackground.vue')).toMatch(importa)
    })

    it('AVVIO-02 i loghi più grossi dei fornitori non sono incorporati', () => {
        const icona = src('components/models/TalosMobileProviderIcon.vue')
        for (const logo of ['deepseek', 'openai', 'anthropic']) {
            expect(icona).toContain(`@/assets/providers/${logo}.svg?no-inline`)
        }
    })

    /*
     * ⛔ Riga 281 (owner v3058): l'estratto del registro di r4 (`fornitori-r4.json`, ~11 KB coi modelli di riserva) serve al Codice e
     * alle impostazioni, non all'avvio. Un import da `mobileProviders.ts` (che `stores/chatController.ts` carica dall'avvio) lo
     * portava nel pezzo d'avvio, sopra il tetto di `scripts/verify-initial-chunk.mjs` che ha meno di mille byte di margine.
     * Si seguono gli import statici da `main.ts` (non `import type`, non `import()`), come fa Vite per il pezzo d'avvio.
     */
    it('AVVIO-03 l’estratto dei fornitori di r4 non entra nel pezzo d’avvio', () => {
        const { radice, padre } = grafoDAvvio()
        // il grafo è quello vero: il negozio della chat e l'elenco dei fornitori ci sono
        expect(padre.has(join(radice, 'stores', 'chatController.ts'))).toBe(true)
        expect(padre.has(join(radice, 'lib', 'mobileProviders.ts'))).toBe(true)
        const estratto = join(radice, 'lib', 'harness', 'r4', 'testi', 'fornitori-r4.json')
        const catena: string[] = []
        for (let f: string | null | undefined = estratto; f; f = padre.get(f)) catena.unshift(relative(radice, f))
        expect(padre.has(estratto) ? catena.join(' -> ') : 'fuori dall’avvio').toBe('fuori dall’avvio')
    })

    /*
     * ⛔ Pezzo d'avvio 0.1.54 (owner 10/12, «Tutto nella 0.1.54»): 672.001 byte su 669.000. La crescita era dei nomi del PC
     * (`nomiDelPc.ts` +2.678 byte, l'ingresso del dispatch compreso) e del giro della chat; il tetto non si alza. Escono ciò che
     * serve solo DOPO: la chiamata del modello (`chiamataDelModello.ts`, col toolset), la regola del piano (al primo consenso),
     * gli appunti e il foglio di condivisione (al tocco), la carta «Memoria del modello» (a richiesta, nelle impostazioni).
     */
    it('AVVIO-04 chiamata del modello, piano, appunti, condivisione e Memoria del modello non entrano nel pezzo d’avvio', () => {
        const { radice, padre } = grafoDAvvio()
        expect(padre.has(join(radice, 'lib', 'tools', 'nomiDelPc.ts'))).toBe(true) // le impostazioni lo leggono all'avvio
        for (const fuori of [
            ['lib', 'tools', 'chiamataDelModello.ts'],
            ['lib', 'tools', 'plan.ts'],
            ['services', 'clipboard.ts'],
            ['lib', 'chat', 'messageShare.ts'],
            ['components', 'talos', 'models', 'TalosMobileMemoriaModelloR4.vue'],
            ['lib', 'search', 'fotoDellaPagina.ts'], // riga 160: le foto delle pagine web, solo quando naviga legge
            ['..', '..', 'harness-ui', 'src', 'kernel', 'chiavi-negli-indirizzi.mjs'], // riga 160: le chiavi negli indirizzi delle foto, con le foto
            ['lib', 'search', 'chiaviNegliIndirizzi.ts'], // riga 160: le chiavi nel testo del web, solo quando una via del web parte
        ]) {
            const file = join(radice, ...fuori)
            expect(existsSync(file)).toBe(true)
            const catena: string[] = []
            for (let f: string | null | undefined = file; f; f = padre.get(f)) catena.unshift(relative(radice, f))
            expect(padre.has(file) ? catena.join(' -> ') : 'fuori dall’avvio').toBe('fuori dall’avvio')
        }
    })
    // Giudice 0.1.54, secondo giro (≤ 655.000 byte): sorgenti del dispositivo, notifiche e archivio del web (caricati
    // accanto al toolset), la voce che si zittisce, l'icona che segue il tema, il profilo locale e il registro delle
    // chat «nuove». La forma canonica degli indirizzi resta all'avvio perché la Libreria la usa.
    it('AVVIO-05 dispositivo, notifiche, archivio del web, voce, icona, profilo e novità non entrano nel pezzo d’avvio', () => {
        const { radice, padre } = grafoDAvvio()
        expect(padre.has(join(radice, 'lib', 'search', 'webSourceUrl.ts'))).toBe(true)
        for (const fuori of [
            ['lib', 'device', 'devicePlugin.ts'],
            ['lib', 'device', 'notificationSources.ts'],
            ['lib', 'search', 'webSourceArchive.ts'],
            ['composables', 'useTalosSpeech.ts'],
            ['services', 'launcherIcon.ts'],
            ['stores', 'account.ts'],
            ['stores', 'chatNovita.ts'],
        ]) {
            const file = join(radice, ...fuori)
            expect(existsSync(file)).toBe(true)
            const catena: string[] = []
            for (let f: string | null | undefined = file; f; f = padre.get(f)) catena.unshift(relative(radice, f))
            expect(padre.has(file) ? catena.join(' -> ') : 'fuori dall’avvio').toBe('fuori dall’avvio')
        }
    })
    it('AVVIO-06 i passi di una ricerca e il suo rapporto non entrano nel pezzo d’avvio', () => {
        const { radice, padre } = grafoDAvvio()
        expect(padre.has(join(radice, 'stores', 'chatController.ts'))).toBe(true)
        for (const nome of ['ricercaRapporto.ts', 'ricercaPassi.ts']) {
            const file = join(radice, 'stores', nome)
            expect(existsSync(file), nome).toBe(true)
            expect(padre.has(file), nome).toBe(false)
        }
    })
})
