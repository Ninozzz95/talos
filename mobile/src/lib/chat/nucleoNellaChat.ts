/**
 * A saved key is a provider of the chat (owner, 31/12/2026: the Z.AI key was «used only by Code»). For every provider of the registry
 * with a key and without an adapter of its own in the chat this gives the controller what the other eight have from the start: the
 * adapter (one for all of them, through the engine of the app) and a catalog.
 *
 * The engine is never started for this: until the person asks for something the models are the last list the engine gave, or those of
 * the registry. Loaded on demand: the extract of the registry must not enter the first load (AVVIO-03).
 */
import type { TalosMobileProviderId } from '@/components/chat/mobileChatTypes'
import { riserveDelNucleo } from '@/lib/chat/modelliDelNucleo'
import type { TalosMobileProviderAdapter, TalosMobileProviderModel } from '@/lib/chat/providerContracts'
import { ADATTATORI_DEL_NUCLEO, TALOS_MOBILE_PROVIDER_ADAPTERS } from '@/lib/chat/providerRegistry'
import { fraseNucleo } from '@/lib/chat/providers/nucleoTesti'
import { fornitoriConChiaveR4, nomeDelFornitoreR4, NUCLEO_CON_LA_CHAT } from '@/lib/harness/r4/fornitoriR4'
import { talosR4Disponibile } from '@/lib/harness/terminalePonte'
import { talosCurrentLocale } from '@/i18n'
import type { ProviderCatalogState } from '@/stores/chatController'

const ELENCHI = 'talos.nucleo.modelli'
const SENZA_CHAT = 'talos.nucleo.senza-chat'
/** The engine cannot answer a chat at all: its models must not be offered. */
const NON_PUO = new Set(['TALOS_NUCLEO_SENZA_CHAT', 'TALOS_NUCLEO_ASSENTE'])
const DELLA_CHAT: ReadonlySet<string> = new Set(Object.keys(TALOS_MOBILE_PROVIDER_ADAPTERS))

interface StatoDellaChat {
    secrets: Record<string, boolean>
    catalogs: Record<string, ProviderCatalogState>
    endpoints: Record<string, string | null>
}

// a storage that does not answer costs only the memory of the last list
function ricordato(chiave: string): string | null {
    try { return localStorage.getItem(chiave) } catch { return null }
}
function ricorda(chiave: string, valore: string | null): void {
    try {
        if (valore === null) localStorage.removeItem(chiave)
        else localStorage.setItem(chiave, valore)
    } catch { /* see above */ }
}
function elenchi(): Record<string, TalosMobileProviderModel[]> {
    try {
        const letti: unknown = JSON.parse(ricordato(ELENCHI) ?? '{}')
        return letti && typeof letti === 'object' ? letti as Record<string, TalosMobileProviderModel[]> : {}
    } catch { return {} }
}

/** The engine travels inside the app: what an old one could not do counts only until the app is updated. */
async function versioneDellApp(): Promise<string> {
    try {
        const { version, build } = await (await import('@capacitor/app')).App.getInfo()
        return `${version} ${build}`
    } catch { return '?' }
}

function conLaMemoria(adattatore: TalosMobileProviderAdapter, catalogs: StatoDellaChat['catalogs']): TalosMobileProviderAdapter {
    const { provider } = adattatore
    return {
        ...adattatore,
        async listModels(credential, transport) {
            try {
                const catalogo = await adattatore.listModels(credential, transport)
                ricorda(SENZA_CHAT, null)
                ricorda(ELENCHI, JSON.stringify({ ...elenchi(), [provider]: catalogo.models }))
                return catalogo
            } catch (guasto) {
                const { code } = guasto as { code?: string }
                if (code && NON_PUO.has(code)) {
                    if (catalogs[provider]) catalogs[provider].models = []
                    if (code === 'TALOS_NUCLEO_SENZA_CHAT') ricorda(SENZA_CHAT, await versioneDellApp())
                }
                throw guasto
            }
        },
    }
}

/** Gives the chat the providers with a key it does not have yet; the ones it already has stay as they are. */
export async function aggancia(chat: StatoDellaChat, haChiave: (id: TalosMobileProviderId) => Promise<boolean>): Promise<void> {
    // the engine of this app cannot answer the chat: everything stays as it was, «Only Code uses it» included
    if (!NUCLEO_CON_LA_CHAT || !await talosR4Disponibile()) return
    const conChiave = await fornitoriConChiaveR4((id) => haChiave(id as TalosMobileProviderId), DELLA_CHAT)
    // a key removed elsewhere (the Hugging Face token of the downloads) takes its provider away; a store that does not answer does not
    for (const id of Object.keys(chat.catalogs)) {
        if (!chat.catalogs[id]?.nome || conChiave.has(id)) continue
        if (await haChiave(id as TalosMobileProviderId).catch(() => true)) continue
        delete chat.catalogs[id]
        chat.secrets[id] = false
    }
    const nuovi = [...conChiave].filter((id) => !chat.catalogs[id])
    if (!nuovi.length) return
    const { nucleoAdapter } = await import('@/lib/chat/providers/nucleoAdapter')
    const segno = ricordato(SENZA_CHAT)
    const vecchio = segno !== null && segno === await versioneDellApp()
    const ultimi = elenchi()
    const lingua = talosCurrentLocale()
    for (const id of nuovi) {
        if (chat.catalogs[id]) continue // another call was faster
        const provider = id as TalosMobileProviderId
        const nome = nomeDelFornitoreR4(id, lingua) ?? id
        ADATTATORI_DEL_NUCLEO.set(id, conLaMemoria(nucleoAdapter(provider), chat.catalogs))
        chat.secrets[id] = true
        chat.endpoints[id] = null
        chat.catalogs[id] = {
            status: vecchio ? 'error' : 'ready',
            models: vecchio ? [] : (Array.isArray(ultimi[id]) && ultimi[id].length ? ultimi[id] : riserveDelNucleo(id)),
            error: vecchio ? fraseNucleo('vecchio', lingua, { provider: nome }) : null,
            errorDetail: null,
            updatedAt: null,
            configured: true,
            nome,
        }
    }
}
