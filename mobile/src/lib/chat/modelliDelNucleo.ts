/**
 * The models of the providers the chat reaches through the engine of the app. The list of providers is the extract of the registry
 * (`fornitori-r4.json`), never one written here; the id in the app has no source in front (`glm-5.4`, not `zai:glm-5.4`), like every
 * other profile of the chat, and the adapter puts it back.
 */
import type { TalosMobileProviderId } from '@/components/chat/mobileChatTypes'
import type { TalosMobileProviderModel } from '@/lib/chat/providerContracts'
import { fornitoreDelTelefonoR4 } from '@/lib/harness/r4/fornitoriR4'

const parole = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])
const positivo = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null)

/** A model as `GET /api/v1/providers/{id}/models` tells it; `null` when the entry has no usable id. */
export function modelloDelNucleo(provider: string, voce: unknown): TalosMobileProviderModel | null {
    if (!voce || typeof voce !== 'object') return null
    const v = voce as Record<string, unknown>
    const fonte = `${provider}:`
    const id = typeof v.id === 'string' ? (v.id.startsWith(fonte) ? v.id.slice(fonte.length) : v.id) : ''
    if (!id) return null
    // OpenRouter-like catalogs declare `reasoning.supportedEfforts`, direct providers `livelliRagionamento` (`modelliDelPc.ts`)
    const dichiarati = parole((v.reasoning as { supportedEfforts?: unknown } | null | undefined)?.supportedEfforts)
    const livelli = dichiarati.length ? dichiarati : parole(v.livelliRagionamento)
    const ingressi = parole(v.inputModalities)
    const nome = [v.nome, v.name].find((n): n is string => typeof n === 'string' && n !== '')
    return {
        id,
        provider: provider as TalosMobileProviderId,
        displayName: nome ?? id,
        chatCompatibility: 'unknown',
        contextLength: positivo(v.contextLength),
        maxOutputTokens: positivo(v.maxOutputTokens),
        inputModalities: ingressi.length ? ingressi : ['text'],
        outputModalities: ['text'],
        supportedParameters: livelli.length ? ['tools', 'reasoning'] : ['tools'],
        reasoning: livelli.length ? { mandatory: !livelli.includes('none'), supportedEfforts: livelli } : null,
    }
}

/** The models of the registry: shown before the live list arrives, and for a provider that has no catalog. */
export function riserveDelNucleo(provider: string): TalosMobileProviderModel[] {
    return (fornitoreDelTelefonoR4(provider)?.modelli ?? []).flatMap((m) => modelloDelNucleo(provider, m) ?? [])
}
