import {
    getForgeTool, listForgeAudit, listForgeTools, removeForgeTool, rollbackForgeTool, setForgeToolEnabled, type ForgeInstalledRecord,
} from '@/lib/tools/dynamic/forgeRegistryRepository'
import { fraseDellaScheda as t, nomePulito } from '@/lib/tools/azioniTalos/scheda'
import { elenco, errore, fatto, gia, manca, riportaTesto, type TalosGruppo, type TalosPreparata } from '@/lib/tools/azioniTalos/secondo/comune'

const DEFINIZIONE_MASSIMA = 3000

/** ⛔ Titoli e definizioni li ha scritti un modello o chi ha dato l'attrezzo: escono sempre marcati come testo di altri. */
export const preparaForge: TalosGruppo = async ({ name, target }) => {
    if (name === 'forge.list') return {
        frase: '',
        async esegui() {
            const voci = await listForgeTools()
            return riportaTesto(elenco(`${voci.length} tools in the Forge.`, voci.map(({ manifest, enabled, previousVersions }) =>
                `- «${nomePulito(manifest.title)}» · id ${manifest.id} · version ${manifest.version} · ${enabled ? 'on' : 'off'}${previousVersions.length ? ` · earlier: ${previousVersions.map((voce) => voce.version).join(', ')}` : ''}`)), voci.length)
        },
    }
    if (!['forge.read', 'forge.audit', 'forge.disable', 'forge.remove', 'forge.rollback'].includes(name)) return null
    const voce = target ? await getForgeTool(target) : null
    if (!voce) return manca(name, target, 'forge.list')
    const { manifest } = voce
    if (name === 'forge.audit') return {
        frase: '',
        async esegui() {
            const righe = await listForgeAudit(manifest.id)
            return riportaTesto(elenco(`${righe.length} changes of ${manifest.id}, newest first.`, righe.map((riga) =>
                `- ${riga.at} · ${riga.kind}${Object.entries(riga.detail).map(([campo, valore]) => ` · ${nomePulito(`${campo} ${String(valore)}`).slice(0, 200)}`).join('')}`)), righe.length)
        },
    }
    if (name !== 'forge.read') return cambiaForge(name, voce)
    return {
        frase: '',
        async esegui() {
            const definizione = JSON.stringify(manifest)
            return riportaTesto(fatto([
                `${manifest.id}: version ${manifest.version}, ${voce.enabled ? 'on' : 'off'}, installed ${voce.installedAt}. Earlier versions kept: ${voce.previousVersions.length}.`,
                definizione.slice(0, DEFINIZIONE_MASSIMA),
                ...(definizione.length > DEFINIZIONE_MASSIMA ? [`(first ${DEFINIZIONE_MASSIMA} of ${definizione.length} characters)`] : []),
            ].join('\n')), 1)
        },
    }
}

/** Le tre che tolgono: dopo, si rilegge sempre che cosa c'è davvero. ⛔ Accendere e installare danno nuovi poteri al modello: li conclude la persona. */
function cambiaForge(name: string, { manifest, enabled, previousVersions }: ForgeInstalledRecord): TalosPreparata {
    const { id, title, version } = manifest
    if (name === 'forge.disable') return {
        frase: t('spegniForge', { title }),
        async esegui() {
            if (!enabled) return gia(`${id} is already off.`)
            await setForgeToolEnabled(id, false)
            return (await getForgeTool(id))?.enabled === false
                ? fatto(`${id} is off. To turn it on again the user does it in the Forge: open toolforge.`, { id })
                : errore(`${id} is still on.`)
        },
    }
    if (name === 'forge.remove') return {
        frase: t('togliForge', { title }),
        segno: JSON.stringify([id, title, version]),
        async esegui() {
            await removeForgeTool(id)
            return await getForgeTool(id) ? errore(`${id} is still in the Forge.`) : fatto(`${id} was removed from the Forge.`, { id })
        },
    }
    const prima = previousVersions.at(-1)
    if (!prima) return { no: `${id} has no earlier version to go back to` }
    return {
        frase: t('forgeIndietro', { title, from: String(version), to: String(prima.version) }),
        segno: JSON.stringify([id, title, version, prima.version]),
        async esegui() {
            await rollbackForgeTool(id)
            return (await getForgeTool(id))?.manifest.version === prima.version
                ? fatto(`${id} is back to version ${prima.version}. It is off until the user turns it on in the Forge: open toolforge.`, { id, before: version, after: prima.version })
                : errore(`${id} is not back to version ${prima.version}.`)
        },
    }
}
