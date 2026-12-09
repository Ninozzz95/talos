export type TalosMobileSettingsTabId =
    | 'models'
    | 'ai_defaults'
    | 'search'
    | 'browser'
    | 'appearance'
    | 'voice'
    | 'language'
    | 'privacy'
    | 'backup'
    | 'account'
    | 'agent_tools'
    | 'legal'
    | 'updates'

/** Compatibility id for `/settings?tab=models`; its visible row is routed. */
export const TALOS_MOBILE_SETTINGS_MODEL_LAB_TAB = 'models' as const

export type TalosMobileSettingsTab = {
    id: TalosMobileSettingsTabId
    label: string
    description: string
    group?: 'Admin'
}

export const TALOS_MOBILE_SETTINGS_TABS: readonly TalosMobileSettingsTab[] = Object.freeze([
    { id: 'models', label: 'Models', description: 'Provider keys, profiles and the default chat model.' },
    { id: 'ai_defaults', label: 'AI Defaults', description: 'Tone, vision and Library context.' },
    // Was `gated`, with the reason "the local search worker is not installed".
    // That stopped being true the day web search shipped, and the entry went on
    // announcing its own absence while the working configuration lived under AI
    // Defaults — so the one place named Search was the one place that said no.
    // The description no longer promises research extraction budgets either:
    // those genuinely are not here, and a description is not the place to ship
    // an intention.
    { id: 'search', label: 'Search', description: 'Which service answers a web search, and its key.' },
    { id: 'browser', label: 'Browser', description: 'Manual browsing, interaction policy and trusted-node evidence controls.' },
    { id: 'appearance', label: 'Appearance', description: '' },
    /**
     * ⛔ LA VOCE ESCE DA «ASPETTO» — owner 2026-08-10, parole sue: «l'impostazione
     * della voce si trova su aspetto. Deve avere un'impostazione fuori».
     *
     * E ha ragione per un motivo che vale oltre questo caso: «Aspetto» è come
     * TALOS **appare**, la voce è come TALOS **si comporta**. Erano insieme
     * perché la voce era nata come un dettaglio; adesso è una capacità intera —
     * legge, ascolta, e un domani risponde quando la chiami (#29) — e una
     * capacità che vive dentro la pagina di un'altra non la trova nessuno.
     *
     * MISURATO lo stesso giorno, ed è la prova che stava nel posto sbagliato:
     * il selettore mostrava **0 voci** (leggeva il Web Speech API) mentre il
     * motore che parla ne aveva **473** ed era fermo sulla generica. Un
     * pannello nascosto in fondo a un'altra pagina è un pannello che nessuno
     * apre, e un difetto lì dentro può vivere per mesi.
     */
    { id: 'voice', label: 'Voice', description: 'Which voice reads aloud, how fast, and the dictation language.' },
    { id: 'language', label: 'Language', description: 'The language used by TALOS menus, settings and controls.' },
    { id: 'privacy', label: 'Privacy and permissions', description: 'What TALOS can ask the device for, and what leaves it.' },
    { id: 'backup', label: 'Backup and restore', description: 'Take everything with you, and bring it back.' },
    { id: 'account', label: 'Account', description: 'Local workspace identity, app lock and introduction replay.' },
    // ⛔ Note legali (owner, 01/10/2026): avviso Qualcomm (PKLA 3.8) e licenze di tutto ciò che è spedito.
    { id: 'legal', label: 'Legal notices', description: 'Licences of the included software and Qualcomm terms.' },
    // Aggiornamento automatico (owner 22/10/2026): la versione, «Controlla ora» e un interruttore; il resto sotto «Avanzate».
    { id: 'updates', label: 'Updates', description: 'Version, automatic updates and checks.' },
    { id: 'agent_tools', label: 'Agent Tools', description: 'Choose which capabilities the chat agent may use.', group: 'Admin' },
])

export function talosMobileSettingsTab(id: TalosMobileSettingsTabId): TalosMobileSettingsTab {
    return TALOS_MOBILE_SETTINGS_TABS.find((tab) => tab.id === id) ?? TALOS_MOBILE_SETTINGS_TABS[0]
}

// Owner 2026-07-24 (Claude-style Settings): the Account tab becomes the summary
// card at the top; the rest are organized into grouped rounded cards.
export const TALOS_MOBILE_SETTINGS_ACCOUNT_TAB: TalosMobileSettingsTabId = 'account'

export interface TalosMobileSettingsGroup {
    label: string
    tabIds: readonly TalosMobileSettingsTabId[]
}

/**
 * Owner 2026-12-02 (line 0.1.52): no entry leads to a panel that says "not available yet". The four that did
 * (Integrations, Email, Reminders, System) are gone with their section; an entry comes back when what it opens works.
 */
export const TALOS_MOBILE_SETTINGS_GROUPS: readonly TalosMobileSettingsGroup[] = Object.freeze([
    { label: 'Intelligence', tabIds: ['models', 'ai_defaults', 'agent_tools'] },
    { label: 'Connections', tabIds: ['search', 'browser'] },
    { label: 'Interface', tabIds: ['appearance', 'voice', 'language'] },
    // Its own group: a privacy claim is TALOS's central promise, and burying it
    // under Interface would say the opposite.
    { label: 'Privacy', tabIds: ['privacy', 'backup', 'updates', 'legal'] },
])
