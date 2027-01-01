import { talosLocalModelDelete } from '@/services/localEngine'
import type { SettingsStore } from '@/stores/settings'

/**
 * Eliminare un modello scaricato, per i due bottoni (elenco e scheda del modello) e per `talos_action`: il file, il nome dato
 * dalla persona, e i proiettori rimasti senza modello. L'avviso al catalogo lo dà chi chiama, dopo aver riletto l'elenco.
 *
 * @returns false = il file non c'era già più.
 */
export async function talosEliminaModelloLocale(
    settings: Pick<SettingsStore, 'state' | 'setShell'>,
    path: string,
    orfani: readonly { path: string }[] = [],
): Promise<boolean> {
    const tolto = await talosLocalModelDelete(path)
    const aliases = { ...settings.state.shell.local_model_aliases }
    delete aliases[path]
    await settings.setShell({ local_model_aliases: aliases })
    for (const orfano of orfani) await talosLocalModelDelete(orfano.path)
    return tolto
}
