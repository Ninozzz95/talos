import { talosStripPromptEnvelope } from '@/lib/chat/promptEnvelope'
import { altreChatDi, trovatiNelleChat } from '@/lib/tools/azioniTalos/altreChat'
import type { TalosFontiAzioni } from '@/lib/tools/azioniTalos/azioni'
import { fraseDellaScheda as t, mega, nomePulito, sullaScheda } from '@/lib/tools/azioniTalos/scheda'
import type { TalosToolResult } from '@/lib/tools/registry'

/**
 * Una chiamata controllata: o dice perché non si può, o sa che cosa scrivere sulla scheda e come si esegue. La frase è una
 * funzione quando costa una lettura: la fa solo la scheda.
 */
export type TalosPreparata =
    | { readonly no: string }
    | {
        readonly frase: string | (() => Promise<string>)
        readonly esegui: () => Promise<TalosToolResult>
        /** Che cosa la carta nomina, com'è adesso: se cambia fra il sì e l'esecuzione, si rifiuta (`attrezzi.ts`). Non esce mai. */
        readonly segno?: string
    }

const VOCI = 50
export const errore = (content: string, code = 'TALOS_ACTION_NOT_APPLIED'): TalosToolResult => ({ ok: false, content, code })
export const fatto = (content: string, evidence?: Record<string, unknown>): TalosToolResult => ({ ok: true, content, ...(evidence ? { evidence } : {}) })
export const gia = (content: string): TalosToolResult => ({ ok: true, content, senzaEffetto: true })
export const elenco = (testa: string, righe: readonly string[]) => fatto([
    `${testa}${righe.length > VOCI ? ` First ${VOCI} shown: use value to narrow.` : ''}`, ...righe.slice(0, VOCI),
].join('\n'))
/** ⛔ Righe con testo di altre chat, sessioni o artefatti: la catena deve saperlo. Senza righe resta solo il conto dell'app. */
export const riportaTesto = (esito: TalosToolResult, righe: number): TalosToolResult => esito.ok && righe > 0 ? { ...esito, contentOrigin: 'external' } : esito
const contiene = (testo: string, cercato: string | undefined) => testo.toLowerCase().includes((cercato ?? '').trim().toLowerCase())
export const manca = (nome: string, target: string | undefined, da: string) => ({
    no: target ? `there is nothing with the id «${target}». Take the id from ${da}` : `${nome} needs target: the id from ${da}`,
})
const ALTRA_CHAT = 'the person is looking at another chat, and this works only on the chat on screen'

/** `null` = l'azione non è di questo gruppo. Non tocca niente: esegue solo `esegui`. */
export async function preparaAltra(
    fonti: TalosFontiAzioni, name: string, target: string | undefined, value: string | undefined, consentita?: string,
): Promise<TalosPreparata | null> {
    const nome = nomePulito(talosStripPromptEnvelope(value ?? ''))
    if (name.startsWith('code.')) return preparaCodice(fonti, name, target, nome)

    switch (name) {
        case 'chat.search': {
            if (!nome) return { no: 'chat.search needs value: the words to find' }
            return {
                frase: t('cercaChat', { title: nome }),
                async esegui() {
                    const trovati = await trovatiNelleChat(fonti, nome)
                    const altre = await altreChatDi(fonti, name, target, value)
                    // ⛔ Le altre chat si leggono solo col sì della persona, e solo quelle che la sua carta nominava.
                    const tutte = altre === null || altre.fileId === consentita
                    const visibili = tutte ? trovati : trovati.filter((voce) => voce.chat === fonti.chatInCorso())
                    return riportaTesto(elenco(
                        `${visibili.length} messages found.${tutte ? '' : ' Other conversations matched too, but the user has not allowed reading them: search again to ask.'}`,
                        visibili.map((voce) => `- «${nomePulito(voce.titolo)}» · id ${voce.chat}: ${voce.brano.replace(/\s+/gu, ' ').slice(0, 200)}`),
                    ), visibili.length)
                },
            }
        }
        case 'chat.move': {
            const ordine = fonti.ordineChat()
            const chat = fonti.chat().find((voce) => voce.id === (target ?? fonti.chatInCorso()))
            if (!chat) return manca(name, target, 'chat.list')
            if (!ordine.includes(chat.id)) return { no: `«${chat.titolo}» is archived, so it has no position in the list` }
            const posto = Number(nome)
            if (!nome || !Number.isInteger(posto) || posto < 1 || posto > ordine.length) return { no: `chat.move needs value: a position from 1 to ${ordine.length}` }
            return {
                frase: t('spostaChat', { title: chat.titolo, to: String(posto) }),
                async esegui() {
                    const prima = ordine.indexOf(chat.id) + 1
                    if (prima === posto) return gia(`«${chat.titolo}» is already number ${posto}.`)
                    const nuovo = ordine.filter((id) => id !== chat.id)
                    nuovo.splice(posto - 1, 0, chat.id)
                    await fonti.riordinaChat(nuovo)
                    return fonti.ordineChat().indexOf(chat.id) === posto - 1
                        ? fatto(`«${chat.titolo}» is now number ${posto} in the list (it was ${prima}).`, { id: chat.id, before: prima, after: posto })
                        : errore('The order did not change.')
                },
            }
        }
        case 'chat.turns': return {
            frase: '',
            async esegui() {
                const turni = fonti.turni()
                return turni
                    ? elenco(`${turni.length} earlier questions in the loaded part of this conversation.`, turni.map((turno) => `- id ${turno.id}: ${turno.testo.slice(0, 120)}`).reverse())
                    : errore(`Not read: ${ALTRA_CHAT}.`, 'TALOS_ACTION_NOT_POSSIBLE')
            },
        }
        case 'chat.hide_turn':
        case 'chat.keep_turn': {
            const turni = fonti.turni()
            if (!turni) return { no: ALTRA_CHAT }
            const turno = turni.find((voce) => voce.id === target)
            // Il turno in corso non è fra questi: toglierlo cancellerebbe la risposta che lo sta facendo.
            if (!turno) return { no: `${target ? `«${target}» is not an earlier question` : `${name} needs target: the id`} from chat.turns. The current question cannot be removed while it is being answered` }
            const title = sullaScheda(turno.testo)
            if (name === 'chat.keep_turn') return {
                frase: t('lasciaTurno', { title }),
                esegui: async () => fonti.lasciaTurno(turno.id)
                    ? fatto(`Kept: «${title}» will not be removed.`)
                    : gia(`«${title}» was not waiting to be removed. Nothing changed.`),
            }
            return {
                frase: t('togliTurno', { title }),
                async esegui() {
                    fonti.togliTurnoDopo(turno.id)
                    return fatto(`Not done yet: «${title}» and its answer are removed when this answer ends. The user then has 5 seconds to undo. Until then, chat.keep_turn cancels it.`, { id: turno.id })
                },
            }
        }
        case 'artifact.list': return {
            frase: '',
            async esegui() {
                const voci = await fonti.artefatti()
                return riportaTesto(elenco(`${voci.length} visuals in this conversation.`, voci.map((voce) => `- «${voce.titolo}» · id ${voce.id}`)), voci.length)
            },
        }
        case 'artifact.save': {
            const artefatto = (await fonti.artefatti()).find((voce) => voce.id === target)
            if (!artefatto) return manca(name, target, 'artifact.list')
            const titolo = nome || artefatto.titolo
            return {
                frase: t('salvaArtefatto', { title: titolo }),
                async esegui() {
                    const esito = await fonti.salvaArtefatto(artefatto.id, titolo)
                    return esito.ok ? fatto(`«${titolo}» is in the Library.`, { id: artefatto.id }) : errore(`Not saved: ${esito.reason}.`)
                },
            }
        }
        case 'picker.list': return {
            frase: '',
            async esegui() {
                const voci = fonti.selettore().filter((voce) => contiene(`${voce.nome} ${voce.id}`, nome))
                return elenco(`${voci.length} models.`, voci.map((voce) => `- ${voce.nome} · id ${voce.id}${voce.visibile ? '' : ' · hidden'}${voce.scelto ? ' · selected' : ''}`))
            },
        }
        case 'picker.show':
        case 'picker.hide':
        case 'picker.rename': {
            const cerca = () => fonti.selettore().find((voce) => voce.id === target)
            const modello = cerca()
            if (!modello) return manca(name, target, 'picker.list')
            // An empty value puts the original name back; a missing one is a mistake of the model.
            if (name === 'picker.rename' && !nome && value?.trim() !== '') return { no: 'picker.rename needs value: the new name, or an empty value for the original one' }
            if (name === 'picker.rename') return {
                frase: nome ? t('rinominaModello', { title: modello.nome, to: nome }) : t('nomeOriginale', { title: modello.nome }),
                async esegui() {
                    await fonti.nomeNelSelettore(modello.id, nome)
                    const dopo = cerca()?.nome
                    if (!nome && dopo === modello.nome) return gia(`The name is still «${dopo}»: no other name to put back.`)
                    return !dopo || (nome && dopo !== nome) ? errore('The name did not change.') : fatto(`«${modello.nome}» is now called «${dopo}».`, { id: modello.id, before: modello.nome, after: dopo })
                },
            }
            const mostra = name === 'picker.show'
            if (!mostra && modello.scelto) return { no: `${modello.nome} is the selected model. Choose another one first` }
            return {
                frase: t(mostra ? 'mostraModello' : 'nascondiModello', { title: modello.nome }),
                async esegui() {
                    if (modello.visibile === mostra) return gia(`${modello.nome} was already ${mostra ? 'shown' : 'hidden'}.`)
                    await fonti.mostraNelSelettore(modello.id, mostra)
                    return cerca()?.visibile === mostra
                        ? fatto(`${modello.nome} is ${mostra ? 'shown in' : 'hidden from'} the picker. Undo with ${mostra ? 'picker.hide' : 'picker.show'}.`, { id: modello.id })
                        : errore('Nothing changed.')
                },
            }
        }
        case 'model.rename': {
            const cerca = async () => (await fonti.modelli()).modelli.find((voce) => voce.id === target)
            const modello = await cerca()
            if (!modello) return manca(name, target, 'model.list')
            return {
                frase: nome ? t('rinominaModello', { title: modello.nome, to: nome }) : t('nomeOriginale', { title: modello.nome }),
                async esegui() {
                    if (!await fonti.rinominaModello(modello.id, nome)) return errore(`${modello.nome} is no longer on this device.`)
                    const dopo = (await cerca())?.nome
                    return dopo === undefined || (nome && dopo !== nome) ? errore('The name did not change.') : fatto(`«${modello.nome}» is now called «${dopo}». The file is the same.`, { id: modello.id, before: modello.nome, after: dopo })
                },
            }
        }
        case 'motion.reset': return {
            frase: t('animazioniDiSerie'),
            async esegui() {
                return await fonti.animazioniDiSerie()
                    ? fatto('Every animation setting is back to its default.')
                    : errore('The animation settings are not back to their defaults.')
            },
        }
        case 'download.list': return {
            frase: '',
            async esegui() {
                const voci = await fonti.scaricamenti()
                return elenco(`${voci.length} downloads.`, voci.map((voce) => `- ${voce.nome} · id ${voce.id} · ${voce.fase} · ${voce.percento}%`))
            },
        }
        case 'download.stop':
        case 'download.resume': {
            const voce = (await fonti.scaricamenti()).find((altra) => altra.id === target)
            if (!voce) return manca(name, target, 'download.list')
            const ferma = name === 'download.stop'
            if (!(ferma ? voce.fermabile : voce.riprendibile)) return { no: `the download of ${voce.nome} is «${voce.fase}» and cannot be ${ferma ? 'paused' : 'resumed'} now` }
            const quanto = () => voce.mancano === null ? t('mancaIgnoto') : t('mancano', { left: mega(voce.mancano) })
            return {
                frase: ferma ? t('fermaScaricamento', { title: voce.nome }) : `${t('riprendiScaricamento', { title: voce.nome })} ${quanto()}`,
                async esegui() {
                    const esito = await (ferma ? fonti.fermaScaricamento : fonti.riprendiScaricamento)(voce.id)
                    if (!esito.ok) return errore(`${voce.nome} was not ${ferma ? 'paused' : 'resumed'}: ${esito.reason}.`)
                    return fatto(ferma ? `${voce.nome} is pausing at ${voce.percento}%. Resume with download.resume.` : `${voce.nome} is downloading again from ${voce.percento}%.`, { id: voce.id })
                },
            }
        }
        default: return (await fonti.preparaSecondo?.(name, target, talosStripPromptEnvelope(value ?? ''))) ?? null
    }
}

async function preparaCodice(fonti: TalosFontiAzioni, name: string, target: string | undefined, nome: string): Promise<TalosPreparata | null> {
    const { codice } = fonti
    if (name === 'code.list') return {
        frase: '',
        async esegui() {
            const posti = await codice.elenco()
            let riportate = 0
            const testo = posti.flatMap((posto) => {
                const luogo = posto.luogo ?? 'This device'
                if ('guasto' in posto) {
                    riportate++
                    return [`${luogo}: could not be read (${posto.guasto}). Its sessions are not in this list.`]
                }
                const righe = posto.righe.filter((riga) => contiene(riga.titolo, nome))
                riportate += righe.length
                return [
                    `${luogo}: ${righe.length} sessions${righe.length > VOCI ? `, first ${VOCI} shown: use value to narrow` : ''}.`,
                    ...righe.slice(0, VOCI).map((riga) => `- «${riga.titolo}» · id ${riga.id} · ${riga.aggiornata.slice(0, 10)} · ${riga.stato}${riga.fissata ? ' · pinned' : ''}`),
                ]
            })
            return riportaTesto(fatto(testo.join('\n')), riportate)
        },
    }
    if (!['code.rename', 'code.pin', 'code.unpin', 'code.delete'].includes(name)) return null
    if (!target) return manca(name, target, 'code.list')
    const posto = await codice.posto(target)
    if ('guasto' in posto) return { no: `${posto.luogo ? `the computer ${posto.luogo} cannot be reached` : 'the session cannot be read'}: ${posto.guasto}. Tell the user, and try again when it answers` }
    const sessione = posto.righe.find((riga) => riga.id === target)
    if (!sessione) return manca(name, target, 'code.list')
    const title = sessione.titolo
    const place = posto.luogo ?? t('questoDispositivo')
    const dove = posto.luogo ? `the computer ${posto.luogo}` : 'this device'
    switch (name) {
        case 'code.rename': return nome ? {
            frase: t('rinominaCodice', { title, to: nome, place }),
            async esegui() {
                await codice.rinomina(sessione.id, nome)
                return fatto(`Renamed the Code session «${title}» to «${nome}» on ${dove}.`, { id: sessione.id, before: title, after: nome })
            },
        } : { no: 'code.rename needs value: the new title' }
        case 'code.delete': return {
            frase: t('eliminaCodice', { title, place }),
            async esegui() {
                if (await codice.elimina(sessione.id) === 'non si sa') {
                    return errore(`I do not know whether «${title}» was deleted from ${dove}: the answer was lost and the list cannot be read now. Tell the user to check it in Code before trying again.`, 'TALOS_ACTION_UNKNOWN_OUTCOME')
                }
                return fatto(`Deleted the Code session «${title}» from ${dove} for good.`, { id: sessione.id, title })
            },
        }
        default: {
            const fissa = name === 'code.pin'
            return {
                frase: t(fissa ? 'fissaCodice' : 'sbloccaCodice', { title, place }),
                async esegui() {
                    if (sessione.fissata === fissa) return gia(`«${title}» was already ${fissa ? 'pinned' : 'not pinned'}.`)
                    await codice.fissa(sessione.id, fissa)
                    return fatto(`«${title}» on ${dove} is ${fissa ? 'pinned. Undo with code.unpin' : 'no longer pinned'}.`, { id: sessione.id })
                },
            }
        }
    }
}
