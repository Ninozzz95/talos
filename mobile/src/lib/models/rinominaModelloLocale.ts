import type { SettingsStore } from '@/stores/settings'

/** Il nome dato dalla persona a un modello scaricato, per il foglio «Rinomina» e per `talos_action`. Vuoto = torna il nome del file. */
export async function talosRinominaModelloLocale(
    settings: Pick<SettingsStore, 'state' | 'setShell'>, path: string, nome: string,
): Promise<void> {
    const scelto = nome.trim()
    const aliases = { ...settings.state.shell.local_model_aliases }
    if (scelto.length === 0) delete aliases[path]
    else aliases[path] = scelto
    await settings.setShell({ local_model_aliases: aliases })
}
