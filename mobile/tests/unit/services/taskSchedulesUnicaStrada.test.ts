/**
 * ⛔ Una strada sola per le attività. Chi segna «fatta» o elimina scrivendo da sé sul deposito non disdice Android, e
 * l'attività eliminata parte lo stesso. Qui si legge il codice: un file nuovo che scrive per conto suo fa fallire la prova.
 */
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'

const RADICE = join(__dirname, '../../../src')
/** Chi può: la strada unica, e il deposito che la esegue. */
const PUO = (file: string) => file === 'services/taskSchedules.ts' || file.startsWith('repositories/')
const SCRIVE = /\b(?:createTask|updateTask|setTaskStatus|deleteTask)\b|\b(?:insert\s+(?:or\s+\w+\s+)?into|update|delete\s+from)\s+talos_tasks\b/i
const senzaCommenti = (testo: string) => testo.replace(/\/\*[\s\S]*?\*\//g, '').replace(/<!--[\s\S]*?-->/g, '').replace(/^\s*\/\/.*$/gm, '')

it('solo taskSchedules scrive lo stato di un’attività, la cambia o la elimina', () => {
    const file = (readdirSync(RADICE, { recursive: true }) as string[]).map((nome) => nome.replace(/\\/g, '/')).filter((nome) => /\.(?:ts|vue)$/.test(nome))
    const scrivono = file.filter((nome) => SCRIVE.test(senzaCommenti(readFileSync(join(RADICE, nome), 'utf8'))))
    // Se la strada unica non si trova più, la ricerca è rotta e il verde non vuol dire niente.
    expect(scrivono).toContain('services/taskSchedules.ts')
    expect(scrivono.filter((nome) => !PUO(nome))).toEqual([])
})
