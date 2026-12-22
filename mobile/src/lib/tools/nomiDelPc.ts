/*
 * ⭐⭐⭐ 0.1.54 (owner 10/12/2026 12:36, «Tutto nella 0.1.54») — GLI ATTREZZI DELLA CHAT HANNO I NOMI DEL PC.
 *
 * Il modello della chat del telefono vedeva `library_list`, `library_search`, `notes_list`, `tasks_list`,
 * `memory_search`, `research_list`, `research_pause|resume|cancel` e `web_read`; il PC, dalla fusione C5
 * (`harness-ui/src/kernel/talosHarness.mjs`, `ATTREZZI_RINOMINATI`), vede `library_find`, `notes_find`,
 * `tasks_find`, `memory_find`, `research_find`, `research_control` e `naviga`. Stessa persona, stesso lavoro, due
 * vocabolari: un'abitudine presa su un lato era un errore sull'altro.
 *
 * ⛔ QUESTO È L'UNICO POSTO in cui un nome di prima diventa quello nuovo. Interruttori salvati, consensi «sempre»,
 * richieste in attesa, etichette delle conversazioni salvate e la chiamata di un modello che ricorda il nome vecchio
 * passano tutti da qui — un'altra tabella altrove sarebbe la deriva che questo file chiude.
 *
 * Il modello che chiama un nome di prima riceve la frase del PC (`fraseAttrezzoRinominato`, parola per parola) e
 * NIENTE viene eseguito: come il PC, un nome vecchio non è un alias silenzioso.
 *
 * `research_control` è il nome che il MODELLO vede; sotto restano `research_pause|resume|cancel`, uno per azione,
 * come fa il PC all'ingresso del dispaccio: interruttori, consensi, rischio e ricevute restano per azione
 * (riprendere esce dal telefono, mettere in pausa no).
 *
 * Concorrenti (copie del 02/12 in `TALOS-RICERCHE/concorrenti`): Codex tiene UN nome canonico e gli alias di
 * compatibilità solo interni (`codex-rs/core/src/tools/hook_names.rs:1`), e risolve ancora il prefisso vecchio
 * `mcp__` in un punto solo (`codex-rs/core/src/tools/handlers/mcp.rs:55,177`); Hermes registra gli alias nel registro
 * unico (`tools/registry.py:631`); pi agent ha un solo elenco di nomi (`packages/coding-agent/src/core/tools/index.ts:95`);
 * Claude Code, rinominando, tiene il nome vecchio funzionante «and prints a notice» (`CHANGELOG.md:4416`).
 *
 * PURO: niente import, così lo leggono le impostazioni (primo pezzo del pacchetto) senza tirarsi dietro altro.
 * Ciò che serve solo quando il modello CHIAMA (la frase, `research_control`, l'ingresso del dispatch) sta in
 * `chiamataDelModello.ts`, che si carica col toolset: qui resta solo ciò che legge l'avvio (pezzo d'avvio, 0.1.54).
 */

export interface TalosNomeDiPrima {
    /** Il nome che il modello vede adesso. */
    readonly nuovo: string
    /** Per `research_control`: l'azione che il nome di prima faceva. */
    readonly azione?: 'pause' | 'resume' | 'cancel'
    /** Argomenti d'esempio per il nome nuovo: quelli del PC, dove il PC li ha. */
    readonly esempio: string
}

export const TALOS_NOMI_DI_PRIMA: Readonly<Record<string, TalosNomeDiPrima>> = Object.freeze({
    library_list: { nuovo: 'library_find', esempio: '{"file_type": "document"}' },
    library_search: { nuovo: 'library_find', esempio: '{"query": "words to find"}' },
    notes_list: { nuovo: 'notes_find', esempio: '{"limit": 20}' },
    tasks_list: { nuovo: 'tasks_find', esempio: '{"status": "open"}' },
    memory_search: { nuovo: 'memory_find', esempio: '{"query": "words to find"}' },
    research_list: { nuovo: 'research_find', esempio: '{"status": "running"}' },
    research_pause: { nuovo: 'research_control', azione: 'pause', esempio: '{"id": "…", "action": "pause"}' },
    research_resume: { nuovo: 'research_control', azione: 'resume', esempio: '{"id": "…", "action": "resume"}' },
    research_cancel: { nuovo: 'research_control', azione: 'cancel', esempio: '{"id": "…", "action": "cancel"}' },
    // Il PC non ha mai avuto `web_read`: l'esempio è il nostro, nella forma dello schema di `naviga`.
    web_read: { nuovo: 'naviga', esempio: '{"url": "https://example.org/docs"}' },
})

function proprio(nome: unknown): TalosNomeDiPrima | null {
    return typeof nome === 'string' && Object.prototype.hasOwnProperty.call(TALOS_NOMI_DI_PRIMA, nome)
        ? TALOS_NOMI_DI_PRIMA[nome]!
        : null
}

/** Il nome di prima, se lo è; `null` per tutto il resto. */
export function talosNomeDiPrima(nome: unknown): TalosNomeDiPrima | null {
    return proprio(nome)
}

/**
 * Il nome con cui una cosa SALVATA (interruttore, consenso, etichetta) va letta oggi.
 *
 * ⛔ I tre `research_*` restano se stessi: sono ancora i nomi interni per azione, e una scelta salvata su
 * `research_resume` vale ancora per `research_resume`.
 */
export function talosNomeAttuale(nome: string): string {
    const vecchio = proprio(nome)
    if (!vecchio || vecchio.azione) return nome
    return vecchio.nuovo
}

/**
 * Interruttori salvati con i nomi di prima → i nomi di oggi.
 *
 * Le regole sono quelle del PC (`migraPermessiPerAttrezzo`): un nome nuovo già scelto dalla persona vince; fra più
 * nomi vecchi che diventano uno solo vince il più stretto (uno spento basta a spegnere). I nomi interni restano.
 */
export function talosInterruttoriDiPrima(record: Readonly<Record<string, unknown>>): Record<string, unknown> {
    const fuori: Record<string, unknown> = { ...record }
    const scelti = new Map<string, boolean>()
    for (const [chiave, valore] of Object.entries(record)) {
        const nuovo = talosNomeAttuale(chiave)
        if (nuovo === chiave || typeof valore !== 'boolean') continue
        delete fuori[chiave]
        scelti.set(nuovo, (scelti.get(nuovo) ?? true) && valore)
    }
    for (const [nuovo, valore] of scelti) {
        if (typeof record[nuovo] !== 'boolean') fuori[nuovo] = valore
    }
    return fuori
}

/**
 * Consensi «sempre» salvati coi nomi di prima → i nomi di oggi.
 *
 * Il nome nuovo già concesso vince; se più nomi vecchi diventano uno solo, resta solo ciò che TUTTI concedevano
 * (la scelta più stretta, come sul PC). `tool` dentro la voce segue la chiave.
 */
export function talosConsensiDiPrima(grants: Readonly<Record<string, unknown>>): Record<string, unknown> {
    const fuori: Record<string, unknown> = { ...grants }
    const raccolti = new Map<string, Array<Record<string, unknown>>>()
    for (const [chiave, valore] of Object.entries(grants)) {
        const nuovo = talosNomeAttuale(chiave)
        if (nuovo === chiave) continue
        delete fuori[chiave]
        if (!valore || typeof valore !== 'object' || Array.isArray(valore)) continue
        const voce = valore as Record<string, unknown>
        if (voce.tool !== chiave) continue
        raccolti.set(nuovo, [...(raccolti.get(nuovo) ?? []), voce])
    }
    for (const [nuovo, voci] of raccolti) {
        if (Object.prototype.hasOwnProperty.call(grants, nuovo)) continue
        const insieme = voci
            .map((voce) => (Array.isArray(voce.actions) ? voce.actions : []))
            .reduce((comuni, azioni) => comuni.filter((azione) => azioni.includes(azione)))
        if (insieme.length === 0) continue
        const prima = voci[0]!
        fuori[nuovo] = { ...prima, tool: nuovo, actions: insieme }
    }
    return fuori
}

/**
 * Le tabelle di parole e icone (etichette, chiavi di traduzione) imparano anche i nomi di prima, puntando alla voce
 * del nome di oggi: una conversazione salvata prima della 0.1.54 mostra «Lettura di una pagina web», non `web_read`.
 * Modifica la tabella sul posto e la restituisce.
 */
export function talosConINomiDiPrima<T>(tabella: Record<string, T>): Record<string, T> {
    for (const vecchio of Object.keys(TALOS_NOMI_DI_PRIMA)) {
        const attuale = talosNomeAttuale(vecchio)
        if (attuale !== vecchio && !(vecchio in tabella) && attuale in tabella) tabella[vecchio] = tabella[attuale]!
    }
    return tabella
}
