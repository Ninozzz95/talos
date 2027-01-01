import type { TalosMobileProviderId } from '@/components/chat/mobileChatTypes'
import { talosCurrentLocale } from '@/i18n'
import { TalosMobileProviderError, type TalosMobileProviderOperation } from '@/lib/chat/providerErrors'
import { fraseNucleo } from '@/lib/chat/providers/nucleoTesti'
import { nomeDelFornitoreR4 } from '@/lib/harness/r4/fornitoriR4'

/**
 * The key, read from the key store at the moment it is used. A key store that does not answer is not a key that is not there: the
 * request stops, and the sentence says so (`null` stays the only «no key»).
 */
export async function leggiLaChiave(
    provider: TalosMobileProviderId,
    operation: TalosMobileProviderOperation,
    leggi: () => Promise<string | null>,
): Promise<string | null> {
    try {
        return (await leggi())?.trim() || null
    } catch (guasto) {
        if ((guasto as Error | null)?.name === 'AbortError') throw guasto
        const lingua = talosCurrentLocale()
        throw new TalosMobileProviderError({
            provider, operation, code: 'TALOS_KEYSTORE_UNREADABLE',
            message: fraseNucleo('portachiavi', lingua, { provider: nomeDelFornitoreR4(provider, lingua) ?? provider }),
        })
    }
}
