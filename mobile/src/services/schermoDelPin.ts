import { Preferences } from '@capacitor/preferences'

/**
 * «Protect screen» comes on with the PIN. When it was off before, this mark remembers that the PIN alone turned it on, so that removing
 * the PIN gives the person their setting back; a touch on the switch makes it their own choice and drops the mark. Without a mark
 * (a PIN armed before 0.1.56, storage that does not answer) the protection stays on.
 */
const SEGNO = 'talos.screen_secure.by_pin.v1'

export async function talosScreenProtectionWillComeFromPin(wasOn: boolean): Promise<void> {
    await (wasOn ? Preferences.remove({ key: SEGNO }) : Preferences.set({ key: SEGNO, value: '1' })).catch(() => {})
}

/** True only once: the mark goes away with the reading. */
export async function talosScreenProtectionCameFromPin(): Promise<boolean> {
    try {
        const { value } = await Preferences.get({ key: SEGNO })
        await Preferences.remove({ key: SEGNO })
        return value === '1'
    } catch {
        return false
    }
}
