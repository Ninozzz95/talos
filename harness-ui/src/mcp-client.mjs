/**
 * FASE E — MCP client. Prima fetta: connessione stdio a UN server MCP
 * reale, elenco dei suoi tool, chiamata di un tool. Il server (FASE
 * successiva) resta fuori da questo file.
 *
 * ⛔ `@modelcontextprotocol/client` (v2), NON `@modelcontextprotocol/sdk`
 * (v1) — verificato con ctx7 il 29/8 PRIMA di scrivere una riga: l'SDK
 * si è diviso in pacchetti scoped a metà 2026, e il pacchetto v1 resta
 * pubblicato ma è esplicitamente "legacy support... should not be
 * included in new projects" (doc ufficiale). Il primo ledger di questa
 * fase (piano, sezione FASE E) nominava `@modelcontextprotocol/sdk` —
 * scritto A MEMORIA prima che questa fase si aprisse per davvero, mai
 * verificato alla fonte. Corretto qui, non lì: il piano resta la
 * cronaca di quando è stato scritto, questo file è quello che conta.
 *
 * Filtro di sicurezza per-server (già ricercato,
 * `elegant-spinning-dongarra.md` §2.2): un server MCP collegato non
 * espone MAI i suoi tool al modello senza una allowlist esplicita —
 * vedi `filtraToolMcp`.
 */
import { resolve } from 'node:path'
import { Client, SSEClientTransport, SdkErrorCode, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'
import { StdioClientTransport, getDefaultEnvironment } from '@modelcontextprotocol/client/stdio'
import { VARIABILE_DIFESA_RICERCA, risolviProgrammaSenzaCartella } from './difesa-ricerca-programmi.mjs'
import { fermaAlberoWindows, segnalaProcesso } from './impronta-processo.mjs'
import { ambienteDelLanciatore } from './lanciatore-connettore.mjs'
import { connettiRemoto, erroreDelRemoto } from './mcp-trasporto-remoto.mjs'

/**
 * Apre una connessione stdio verso un server MCP e ne fa l'handshake.
 *
 * `config`: `{ comando, argomenti?, cwd?, nome?, versione? }` — `comando` è
 * l'eseguibile del server (es. `npx`), `argomenti` i suoi parametri
 * (es. `['-y', '@modelcontextprotocol/server-filesystem', cartella]`),
 * `cwd` la cartella del progetto che lo dichiara (D2, 22/12/2026).
 *
 * `deps.ClientCls`/`deps.TransportCls` — stesso pattern DI già in uso
 * per `spawnPtyFn` in `pty-terminal.mjs`: default alle classi vere
 * dell'SDK, iniettabili nei test per non spawnare mai un processo reale
 * a unità (la verifica CON un processo reale vive in uno script a parte,
 * non nella suite `node --test`).
 *
 * Torna `{ client, chiudi, termina }` — `chiudi()` chiude il transport e il
 * processo figlio che lo serviva (l'SDK gli lascia fino a 4 s); `termina()`
 * uccide subito quel processo, se è ancora vivo (allo spegnimento, quando il
 * tempo è finito). Non cattura errori di connect: un
 * server che non parte deve fallire in modo visibile a chi chiama, non
 * sparire in un `null`.
 */
export async function connettiServerMcp(config, deps = {}) {
    const ClientCls = deps.ClientCls ?? Client
    const TransportCls = deps.TransportCls ?? StdioClientTransport
    /*
     * ⛔ 02/10/2026 — ELICITATION (owner: patch del kernel, poi la CLI; registro 12). La capacità si dichiara SOLO se qualcuno
     * può rispondere (`deps.onElicitazione`): un client che la dichiara senza gestirla fa fallire il server («Method not
     * found», Gemini CLI #22249) e uno che rifiuta in automatico tradisce la persona (Codex app-server #45621).
     */
    const onElicitazione = typeof deps.onElicitazione === 'function' ? deps.onElicitazione : null
    const creaClient = () => {
        const client = new ClientCls({
            name: config.nome ?? 'talos-harness-desktop',
            version: config.versione ?? '1.0.0',
        }, ...(onElicitazione ? [{ capabilities: { elicitation: { form: {}, url: {} } } }] : []))
        if (onElicitazione) client.setRequestHandler('elicitation/create', async (richiesta) => onElicitazione(richiesta?.params ?? {}))
        return client
    }
    /* Riga 117, L4 (22/12/2026): `{ url, trasporto?, segnale? }` = un server remoto. `deps.TransportCls` resta quello dei programmi
       locali; `risolvi`, i tetti e i tempi si iniettano solo nelle prove. */
    if (config.url !== undefined) {
        const { risolvi, tettoByte, attesaMs, attesaConnessioneMs, freno } = deps
        return connettiRemoto({
            url: config.url, trasporto: config.trasporto, segnale: config.segnale, creaClient, attesaConnessioneMs,
            trasporti: { http: StreamableHTTPClientTransport, sse: SSEClientTransport }, rete: { risolvi, tettoByte, attesaMs, freno },
        })
    }
    const client = creaClient()
    /* ⛔ R1 (CLI 0.6.8, S1): il nome si risolve QUI sul solo PATH (`risolviProgrammaSenzaCartella`): cross-spawn lo cercherebbe prima
       nella cartella corrente, dove un `node.cmd` piantato dopo la fiducia girerebbe. E il server riceve la difesa nel suo ambiente,
       così anche i SUOI figli (un MCP git che lancia `git`) non cercano nella cartella. */
    const programma = risolviProgrammaSenzaCartella(config.comando)
    const transport = new TransportCls({
        /* D2: a path (it has a bar; a bare name is absolute here, or refused above) is read from the project. Absolute, because
           cross-spawn drops the `./` of a `.cmd` and cmd.exe, with the defence, does not look in the folder */
        command: config.cwd && /[\\/]/u.test(programma) ? resolve(config.cwd, programma) : programma,
        args: config.argomenti ?? [],
        env: { ...getDefaultEnvironment(), [VARIABILE_DIFESA_RICERCA]: '1', ...ambienteDelLanciatore(config) },
        ...(config.cwd ? { cwd: config.cwd } : {}),
    })
    /* il PID si legge adesso (`close()` lo dimentica) e l'uscita si segna: mai un segnale a un PID che il sistema ha già ridato.
       L'SDK tiene l'`onclose` messo prima di `connect` e lo chiama all'uscita del processo. */
    let uscito = false
    transport.onclose = () => { uscito = true }
    await client.connect(transport)
    const pid = transport.pid ?? null
    return {
        client,
        chiudi: () => client.close(),
        termina: async () => {
            if (uscito || pid === null) return false
            return process.platform === 'win32' ? fermaAlberoWindows(pid) : segnalaProcesso(pid, 'SIGKILL')
        },
    }
}

/**
 * L'elenco dei tool che il server offre, con paginazione automatica
 * (il client la fa da solo — vedi doc ufficiale `listTools()`).
 * Torna l'array grezzo `{name, description, inputSchema}[]`: la
 * traduzione verso lo schema attrezzi di `talosHarness.mjs` è compito
 * di chi chiama, non di questo modulo (stesso confine già usato per
 * `document-generator.mjs`: qui solo il protocollo, mai la policy).
 *
 * `fresco`: l'elenco si chiede al server anche se quello di prima non è
 * scaduto. L'SDK 2.0.0 tiene l'elenco per il `ttlMs` che il server manda e
 * di serie risponde da lì, senza chiedere: chi vuole sapere se il server è
 * vivo non lo saprebbe. `segnale` e `attesaMs` valgono per ogni pagina.
 */
export async function elencaToolMcp({ client }, { fresco = false, segnale, attesaMs } = {}) {
    const opzioni = { ...(fresco ? { cacheMode: 'refresh' } : {}), ...(segnale ? { signal: segnale } : {}), ...(attesaMs ? { timeout: attesaMs } : {}) }
    try {
        const { tools } = await (Object.keys(opzioni).length ? client.listTools(undefined, opzioni) : client.listTools())
        return tools
    } catch (errore) { throw erroreDelRemoto(client, errore, segnale) }
}

/** Pura: la richiesta è scaduta (60 s di serie nell'SDK). Il server può non averla finita: per lui è come uno Stop. */
export const eScadenzaMcp = (errore) => errore?.code === SdkErrorCode.RequestTimeout

/**
 * ⛔⛔⛔ IL FILTRO DI SICUREZZA — mai un tool MCP remoto esposto al
 * modello senza revisione esplicita. Lo stato dell'arte lo fa per-server
 * prima di esporre i tool remoti (ricerca già fatta); stesso principio qui, più
 * semplice: un'allowlist di nomi. Un nome non nell'allowlist non
 * compare mai nell'elenco filtrato — non un "nascosto ma chiamabile",
 * proprio assente.
 */
export function filtraToolMcp(tool, allowlist) {
    return tool.filter((t) => allowlist.includes(t.name))
}

/**
 * Chiama un tool del server. `argomenti` è l'oggetto già validato
 * contro `inputSchema` da chi chiama (questo modulo non valida: non
 * conosce lo schema di un tool arbitrario meglio del server stesso).
 *
 * Torna il risultato grezzo del protocollo — `content` (blocchi
 * testo/immagine) e `isError` se il tool stesso ha fallito (un
 * `isError:true` NON lancia: è un esito del tool, non un guasto del
 * trasporto — stessa distinzione già in uso nel kernel fra
 * "fallito" e "erroreDellHarness").
 */
export async function chiamaToolMcp({ client }, nome, argomenti, { segnale } = {}) {
    // `segnale` (lo Stop del giro): l'SDK interrompe l'attesa e manda `notifications/cancelled` al server
    try {
        return await (segnale ? client.callTool({ name: nome, arguments: argomenti }, { signal: segnale }) : client.callTool({ name: nome, arguments: argomenti }))
    } catch (errore) { throw erroreDelRemoto(client, errore, segnale, { chiamata: true }) }
}
