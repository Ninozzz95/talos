import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryChatRepository } from '@/repositories/memoryChatRepository'
import { createSqliteChatRepository } from '@/repositories/sqliteChatRepository'
import { createLazyChatRepository } from '@/repositories/lazyChatRepository'
import { createTalosEphemeralRoutingRepository } from '@/repositories/ephemeralRoutingRepository'
import type { TalosChatRepository } from '@/repositories/chatRepository'
import { TALOS_CHAT_DATABASE_UPGRADES } from '@/persistence/chatDatabaseSchema'
import { createSqlJsConnection } from './sqlJsConnection'

const ora = (minuti: number) => `2026-12-30T10:${String(minuti).padStart(2, '0')}:00.000Z`

describe.each(['memory', 'sqlite'] as const)('measureSession: stesso contratto su %s', (motore) => {
    let repository: TalosChatRepository
    let chiudi: () => void
    let interrogazioni: string[]

    beforeEach(async () => {
        chiudi = () => {}
        interrogazioni = []
        if (motore === 'memory') repository = createMemoryChatRepository()
        else {
            const connessione = await createSqlJsConnection()
            for (const passo of TALOS_CHAT_DATABASE_UPGRADES) for (const statement of passo.statements) await connessione.execute(statement)
            const query = connessione.query.bind(connessione)
            connessione.query = (async (sql: string, valori?: never) => { interrogazioni.push(sql); return query(sql, valori) }) as typeof connessione.query
            repository = createSqliteChatRepository({ platform: 'web', connect: async () => connessione, persist: async () => {}, close: async () => {} })
            chiudi = () => connessione.close()
        }
        await repository.initialize()
        for (const id of ['lunga', 'vuota']) await repository.createSession({ id, title: id, active_model_profile_id: null, created_at: ora(0) })
        for (let i = 1; i <= 6; i++) {
            await repository.appendMessage({ id: `m${i}`, session_id: 'lunga', content: 'ciao', role: i === 6 ? 'system' : i % 2 ? 'user' : 'assistant', state: 'persisted', created_at: ora(i) })
        }
    })
    afterEach(() => chiudi())

    it('conta domande e risposte e dà la data dell’ultima, non quella dei messaggi di servizio', async () => {
        expect(await repository.measureSession('lunga')).toEqual({ messages: 5, last_at: ora(5) })
        expect(await repository.measureSession('vuota')).toEqual({ messages: 0, last_at: null })
    })

    it('⛔ una sola interrogazione, senza leggere i testi', async () => {
        if (motore === 'memory') return
        interrogazioni.length = 0
        await repository.measureSession('lunga')
        expect(interrogazioni).toHaveLength(1)
        expect(interrogazioni[0]).not.toMatch(/\bcontent\b/u)
    })
})

it('passa dai due involucri di produzione, con la sua conversazione', async () => {
    const vero = createMemoryChatRepository()
    await vero.initialize()
    await vero.createSession({ id: 'una', title: 'una', active_model_profile_id: null, created_at: ora(0) })
    await vero.appendMessage({ id: 'm', session_id: 'una', content: 'ciao', role: 'user', state: 'persisted', created_at: ora(1) })
    const effimero = createMemoryChatRepository()
    await effimero.initialize()
    const spia = vi.spyOn(vero, 'measureSession')
    const pigro = createLazyChatRepository(async () => createTalosEphemeralRoutingRepository({ durable: vero, ephemeral: effimero, isEphemeral: () => false }))
    expect(await pigro.measureSession('una')).toEqual({ messages: 1, last_at: ora(1) })
    expect(spia).toHaveBeenCalledWith('una')
})
