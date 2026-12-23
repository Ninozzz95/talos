// @vitest-environment jsdom

import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import TalosMobileToolConsentSheet from '@/components/chat/TalosMobileToolConsentSheet.vue'
import { talosLibraryPolicyCardRows } from '@/lib/tools/toolLabels'
import { talosInputDellaScheda } from '@/lib/tools/inputDellaScheda'
import { talosTestT } from '../../helpers/talosTestI18n'

/*
 * ⛔⛔ Ottava revisione privacy 0.1.54, B2: la scheda della policy della Library poteva dire uno scope falso («per questa chat»
 * per una scrittura di tutte le chat) o il contrario dell'azione («usare sempre» per «non usare»), e nessuna prova lo prendeva
 * (mutanti M7-M10, M13-M15). Qui ogni azione e ogni ambito, in IT e in EN, con le parole esatte: sono le parole che la persona
 * legge prima di toccare «Consenti». E la scheda vera di App.vue e della Barra deve mostrarle (M16, M17).
 */
const it_ = talosTestT('it')
const en = talosTestT('en')

describe('B2: la scheda della policy dice a parole cosa cambia e per quali chat', () => {
    it('REV8-CARD-01 set_mode globale: «per tutte le chat» e il nome del modo', () => {
        const input = { action: 'set_mode', scope: 'global', expected_revision: 3, mode: 'smart_relevant_v1' }
        expect(talosLibraryPolicyCardRows(input, it_)).toEqual({
            'Cosa cambia': 'il modo di usare la Libreria', 'Per quali chat': 'per tutte le chat', Modo: 'Solo fonti pertinenti',
        })
        expect(talosLibraryPolicyCardRows(input, en)).toEqual({
            'What changes': 'how the Library is used', 'For which chats': 'for all chats', Mode: 'Relevant sources only',
        })
    })

    it('REV8-CARD-02 set_enabled per una risposta: «solo per questa risposta», acceso e spento al loro posto', () => {
        for (const [enabled, parolaIt, parolaEn] of [[false, 'spento', 'off'], [true, 'acceso', 'on']] as const) {
            const input = { action: 'set_enabled', scope: 'turn', expected_revision: 0, enabled }
            expect(talosLibraryPolicyCardRows(input, it_)).toEqual({
                'Cosa cambia': 'accendere o spegnere la Libreria', 'Per quali chat': 'solo per questa risposta', 'Uso della Libreria': parolaIt,
            })
            expect(talosLibraryPolicyCardRows(input, en)).toEqual({
                'What changes': 'turn the Library on or off', 'For which chats': 'only for this answer', 'Library use': parolaEn,
            })
        }
    })

    it('REV8-CARD-03 exclude_files dice «non usare», include_files «usare sempre»: mai uno per l altro', () => {
        const escludi = { action: 'exclude_files', scope: 'chat', expected_revision: 0, file_ids: ['a', 'b'] }
        expect(talosLibraryPolicyCardRows(escludi, it_)).toEqual({ 'Cosa cambia': 'non usare questi file', 'Per quali chat': 'per questa chat', File: 'a, b' })
        expect(talosLibraryPolicyCardRows(escludi, en)).toEqual({ 'What changes': 'do not use these files', 'For which chats': 'for this chat', Files: 'a, b' })
        const includi = { ...escludi, action: 'include_files' }
        expect(talosLibraryPolicyCardRows(includi, it_)?.['Cosa cambia']).toBe('usare sempre questi file')
        expect(talosLibraryPolicyCardRows(includi, en)?.['What changes']).toBe('always use these files')
    })

    it('REV8-CARD-04 clear_overrides globale e undo: l ambito vero e la ricevuta', () => {
        expect(talosLibraryPolicyCardRows({ action: 'clear_overrides', scope: 'global', expected_revision: 1 }, it_))
            .toEqual({ 'Cosa cambia': 'togliere le scelte sui singoli file', 'Per quali chat': 'per tutte le chat' })
        expect(talosLibraryPolicyCardRows({ action: 'undo', scope: 'global', expected_revision: 2, receipt_id: 'ric-1' }, en))
            .toEqual({ 'What changes': 'undo an earlier change', 'For which chats': 'for all chats', Receipt: 'ric-1' })
        // i tre ambiti sono tre parole diverse in ogni lingua
        for (const t of [it_, en]) {
            const parole = ['global', 'chat', 'turn'].map((scope) => Object.values(talosLibraryPolicyCardRows({ action: 'set_enabled', scope, enabled: true }, t)!)[1])
            expect(new Set(parole).size).toBe(3)
        }
        expect(talosLibraryPolicyCardRows({ action: 'set_enabled', scope: 'GLOBAL', enabled: true }, it_)).toBeNull()
    })

    it('REV8-CARD-05 la scheda montata mostra le righe a parole, non l input del modello', () => {
        const richiesta = {
            input: { action: 'set_mode', scope: 'global', expected_revision: 3, mode: 'smart_relevant_v1' },
            input_view: talosLibraryPolicyCardRows({ action: 'set_mode', scope: 'global', expected_revision: 3, mode: 'smart_relevant_v1' }, it_)!,
        }
        expect(talosInputDellaScheda(richiesta)).toBe(richiesta.input_view)
        expect(talosInputDellaScheda({ input: { query: 'x' } })).toEqual({ query: 'x' })
        const scheda = mount(TalosMobileToolConsentSheet, {
            props: {
                title: 'Cambiare la policy della Libreria?', description: 'Cambia come la Libreria entra nelle chat.',
                input: talosInputDellaScheda(richiesta), actions: ['write'] as const, sessionTitle: 'Chat', pendingCount: 1, allowPersistent: false,
            },
            global: { stubs: { Teleport: true } },
        })
        const testo = scheda.text()
        expect(testo).toContain('per tutte le chat')
        expect(testo).toContain('Solo fonti pertinenti')
        expect(testo).not.toMatch(/global|smart_relevant|expected_revision|scope/i)
    })

    it('REV8-CARD-06 App.vue e la Barra passano alla scheda quello che dice talosInputDellaScheda, non l input grezzo', () => {
        for (const [file, variabile] of [['src/App.vue', 'activeToolAuthorization'], ['src/components/barra/TalosBarraRoot.vue', 'consenso']] as const) {
            const sorgente = readFileSync(resolve(__dirname, '../../..', file), 'utf8')
            const legature = [...sorgente.matchAll(/:input="([^"]*)"/g)].map((m) => m[1])
            expect(legature, file).toEqual([`talosInputDellaScheda(${variabile})`])
            expect(sorgente, file).toMatch(/import \{ talosInputDellaScheda \} from '@\/lib\/tools\/inputDellaScheda'/)
        }
    })
})
