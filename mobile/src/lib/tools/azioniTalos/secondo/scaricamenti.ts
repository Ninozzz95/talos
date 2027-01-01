import { fraseDellaScheda as t, mega, nomePulito } from '@/lib/tools/azioniTalos/scheda'
import { elenco, errore, fatto, manca, riportaTesto, type TalosGruppo } from '@/lib/tools/azioniTalos/secondo/comune'
import { talosDiscardModelTransfer, talosModelTransferLeftovers } from '@/services/modelTransfer'
import { talosCancelManagedModelTransfer, talosModelTransfers, talosRefreshModelTransfer } from '@/stores/modelTransfers'

const nomeDelFile = (path: string) => nomePulito(path.split(/[\\/]/u).filter(Boolean).pop() ?? path)

export const preparaScaricamenti: TalosGruppo = async ({ name, target }) => {
    if (name === 'download.cancel') {
        await talosRefreshModelTransfer()
        const voce = target ? talosModelTransfers.items.find(({ id }) => id === target) : undefined
        if (!voce) return manca(name, target, 'download.list')
        return {
            frase: t('annullaScaricamento', { title: voce.modelName ?? nomeDelFile(voce.paths[0] ?? voce.id), size: mega(voce.haveBytes) }),
            segno: JSON.stringify([voce.id, voce.modelName]),
            async esegui() {
                const esito = await talosCancelManagedModelTransfer(voce.id)
                return esito.ok
                    ? fatto(`The download ${voce.id} was cancelled and what had arrived was thrown away.`, { id: voce.id })
                    : errore(`The download ${voce.id} was not cancelled: ${esito.reason}.`)
            },
        }
    }
    if (name !== 'download.leftovers' && name !== 'download.clean') return null
    const { items, totalBytes } = await talosModelTransferLeftovers()
    if (name === 'download.leftovers') return {
        frase: '',
        esegui: async () => riportaTesto(elenco(
            `${items.length} pieces of interrupted downloads, ${mega(totalBytes)}.`, items.map((voce) => `- «${nomeDelFile(voce.path)}» · ${mega(voce.bytes)}`),
        ), items.length),
    }
    if (!items.length) return { no: 'there are no pieces of interrupted downloads' }
    return {
        frase: t('togliAvanzi', { count: String(items.length), size: mega(totalBytes) }),
        segno: JSON.stringify(items.map(({ path }) => path).sort()),
        async esegui() {
            for (const { path } of items) await talosDiscardModelTransfer(path)
            const rimasti = (await talosModelTransferLeftovers()).items.filter(({ path }) => items.some((voce) => voce.path === path)).length
            return rimasti
                ? errore(`${items.length - rimasti} pieces were deleted, ${rimasti} are still there.`)
                : fatto(`${items.length} pieces were deleted, ${mega(totalBytes)} freed.`)
        },
    }
}
