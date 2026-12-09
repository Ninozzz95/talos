import { describe, expect, it } from 'vitest'
import {
    TALOS_MOBILE_SETTINGS_GROUPS,
    TALOS_MOBILE_SETTINGS_MODEL_LAB_TAB,
    TALOS_MOBILE_SETTINGS_TABS,
} from '@/components/talos/settings/settingsTabs'

describe('TALOS mobile settings registry', () => {
    it('keeps the models compatibility id and places its routed row first in Intelligence', () => {
        expect(TALOS_MOBILE_SETTINGS_MODEL_LAB_TAB).toBe('models')
        expect(TALOS_MOBILE_SETTINGS_TABS.some((tab) => tab.id === 'models')).toBe(true)
        expect(TALOS_MOBILE_SETTINGS_GROUPS.flatMap((group) => group.tabIds)).toContain('models')
        expect(TALOS_MOBILE_SETTINGS_GROUPS[0]?.tabIds[0]).toBe('models')
    })

    /**
     * Mobile-only categories, and why each one cannot come from the desktop.
     *
     * The parity contract below is about DRIFT: a desktop category quietly
     * disappearing or being renamed. A category the desktop cannot have is a
     * different thing, and hiding it inside the parity list would make the
     * contract stop catching what it exists to catch.
     */
    const MOBILE_ONLY: Record<string, string> = {
        // Android runtime permissions have no desktop counterpart at all, and
        // the app will be distributed, where explaining them is expected.
        privacy: 'Android runtime permissions do not exist on the desktop.',
        // The localized mobile shell ships before the desktop locale runtime.
        language: 'This release owns Android per-app and mobile UI languages.',
    }

    it('adds a mobile-only category only with a reason', () => {
        const desktopIds = TALOS_MOBILE_SETTINGS_TABS
            .map((tab) => tab.id)
            .filter((id) => !(id in MOBILE_ONLY))
        // ⭐ CAMBIATO APPOSTA il 01/10/2026: entrano le Note legali (14).
        // ⭐ CAMBIATO APPOSTA il 22/10/2026: entrano gli Aggiornamenti (15) — come il backup, NON fra i mobile-only: il desktop li
        // ha (dentro «Account, Doctor e backup»), e finché non sono una categoria sua questa riga è il ticket di parità.
        // ⭐ CAMBIATO APPOSTA il 02/12/2026 (riga 284, 0.1.52): escono Integrazioni, Email, Promemoria e Sistema (11), che
        // aprivano solo «Non ancora disponibile». Tornano quando ciò che aprono funziona.
        expect(desktopIds).toHaveLength(11)
        for (const id of Object.keys(MOBILE_ONLY)) {
            expect(TALOS_MOBILE_SETTINGS_TABS.some((tab) => tab.id === id)).toBe(true)
        }
    })

    /**
     * ⛔ `backup` e' entrato qui, e NON in MOBILE_ONLY, di proposito.
     *
     * MOBILE_ONLY e' per le categorie che il desktop **non puo' avere** — i
     * permessi runtime di Android, la lingua per-app. Il backup il desktop lo
     * puo' avere eccome, e lo deve avere: e' la parita' che D21 impone («mobile
     * prima, e a ogni fase chiusa un ticket formale per il desktop»).
     *
     * Metterlo fra i mobile-only avrebbe nascosto un debito dentro l'elenco che
     * esiste per far emergere i debiti. Sta qui, e finche' il desktop non ce
     * l'ha questa riga E' il ticket.
     */
    /**
     * ⛔ 2026-08-10: entra `voice`, e come `backup` sta QUI e non fra i
     * mobile-only. Una stazione della voce il desktop la puo' avere e la deve
     * avere — questa riga E' il ticket, finche' non ce l'ha.
     *
     * Perche' e' nata: owner, «l'impostazione della voce si trova su aspetto.
     * Deve avere un'impostazione fuori». E la misura che gli da' ragione: in
     * fondo ad Aspetto il selettore mostrava **0 voci** mentre il motore ne
     * aveva **473** ed era fermo sulla generica. Un pannello nascosto dentro
     * un altro e' un pannello che nessuno apre.
     */
    /**
     * ⛔ 2026-10-01: entra `legal`, e come `backup` e `voice` sta QUI e non fra
     * i mobile-only. Le note legali il desktop le può avere e le deve avere:
     * questa riga È il ticket. Owner: NPU Qualcomm nella release, PKLA 3.8
     * (avviso dei diritti Qualcomm) e note complete di ciò che è spedito.
     */
    it('exposes the exact desktop settings categories in order (F4-#25: no Shortcuts on a phone)', () => {
        expect(TALOS_MOBILE_SETTINGS_TABS
            .map((tab) => tab.id)
            .filter((id) => !(id in MOBILE_ONLY))).toEqual([
            'models',
            'ai_defaults',
            'search',
            'browser',
            'appearance',
            'voice',
            'backup',
            'account',
            'legal',
            'updates',
            'agent_tools',
        ])
        expect(TALOS_MOBILE_SETTINGS_TABS
            .filter((tab) => !(tab.id in MOBILE_ONLY))
            .map((tab) => tab.label)).toEqual([
            'Models',
            'AI Defaults',
            'Search',
            'Browser',
            'Appearance',
            'Voice',
            'Backup and restore',
            'Account',
            'Legal notices',
            'Updates',
            'Agent Tools',
        ])
    })

    /**
     * Owner 2026-12-02 (line 0.1.52): «togliere tutto ciò che è finto o non collegato». Integrations, Email,
     * Reminders and System opened a «Not available yet» panel; they are gone, and so is the notion of a gated entry.
     */
    it('has no entry that opens a «not available» panel', () => {
        for (const id of ['integrations', 'email', 'reminders', 'system']) {
            expect(TALOS_MOBILE_SETTINGS_TABS.some((tab) => tab.id === id)).toBe(false)
        }
        for (const tab of TALOS_MOBILE_SETTINGS_TABS) expect(tab).not.toHaveProperty('availability')
        expect(TALOS_MOBILE_SETTINGS_GROUPS.map((group) => group.label)).not.toContain('Unavailable')
    })

})
