import type { TalosLocalTask } from '@/repositories/chatRepository'
import type { TalosTaskOutcome } from '@/services/taskRuns'

/**
 * Android può riconsegnare la coda dopo una chiusura fra scrittura e conferma.
 * TalosTaskStore identifica ogni giro con id e istante d’avvio. Riprendiamo dopo
 * quel giro per ciascuna attività, nell’ordine della coda anche se cambia l’ora.
 */
export function esitiDaRegistrare(esiti: TalosTaskOutcome[], righe: TalosLocalTask[]) {
    const ultimi = new Map(righe.map(riga => [riga.id, riga.last_run_at]))
    const registrati = new Map<string, number>()
    esiti.forEach(({ id, ranAtMillis }, indice) => {
        const ultimo = ultimi.get(id)
        if (ultimo && Date.parse(ultimo) === ranAtMillis) registrati.set(id, indice)
    })
    return esiti.filter(({ id }, indice) => indice > (registrati.get(id) ?? -1))
}
