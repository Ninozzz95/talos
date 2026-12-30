/**
 * mcp-attrezzo-esposto.mjs: one tool of an MCP server as the session hands it to the kernel, out of `preparaToolMcpPerSessione`
 * (`mcp-session.mjs`), which connects the servers and decides which tools pass. Pure: no connection, no file, no state.
 * What a third-party server says is reduced here to what the kernel may trust: a cleaned schema and two signs, nothing else.
 */
import { schemaIngressoAttrezzo } from './tool-schema-normalize.mjs';

/** I segni che il nucleo può leggere, dalle annotazioni dichiarate dal server: `{ annotations }`, oppure niente. */
function segniDichiarati(annotazioni) {
  /* P018 giro 2 (owner 11/11/2026 13:50, «Come Claude Code»): il segno di sola lettura che il server dichiara qui, alla connessione,
     e nient'altro delle sue annotazioni; il nucleo lo legge SOLO in «Solo lettura» (`segnoDiSolaLetturaStabile`). */
  /* P018 nella 0.2.2, revisore A RA-12 (13/11/2026): uno strumento che si dice di lettura E distruttivo non porta il segno, come
     Codex (`codex-rs/core/src/mcp_tool_call.rs:2595-2599`: `destructive_hint == Some(true)` chiede prima di leggere `read_only_hint`). */
  /* Dopo il controllore (mutante C5): il segno solo con destructiveHint assente o esattamente false; «"true"», 1, un oggetto o
     null chiedono (lo schema MCP lo vuole booleano; si sbaglia dalla parte della domanda, mai da quella dell'esecuzione). */
  const senzaDistruttivo = annotazioni?.destructiveHint === undefined || annotazioni?.destructiveHint === false;
  /* Compiti lunghi, A (owner 13/11/2026 04:35; giudice v1759 b): anche il segno «non distruttivo», SOLO con destructiveHint
     esattamente false. Il nucleo lo legge per una cosa sola: se le chiamate uguali di una risposta possono stare in UNA carta
     (`raggruppabileMcp`); non toglie mai una carta. Assente, true o non booleano: niente segno, una carta per ogni chiamata
     (lo schema MCP 2025-06-18: «destructiveHint … Default: true»). */
  const segni = {
    ...(annotazioni?.readOnlyHint === true && senzaDistruttivo ? { readOnlyHint: true } : {}),
    ...(annotazioni?.destructiveHint === false ? { destructiveHint: false } : {}),
  };
  return Object.keys(segni).length ? { annotations: segni } : {};
}

/**
 * P018 (11/11/2026): il server e il nome originale viaggiano con lo strumento, per la carta e per il «sì per questo strumento»
 * (`chiaveAttrezzoMcp`, per coppia); il modello riceve sempre e solo nome, descrizione e schema (`attrezziMcpOpenAI`).
 * Riga 316, F2a: anche l'impronta della dichiarazione del server. Con un comando o un indirizzo diverso lo stesso nome non è più lo stesso
 * strumento, e il sì tardivo dato alla carta di prima non vale.
 */
export function attrezzoPerIlNucleo({ serverId, nomeEsposto, attrezzo, improntaServer }) {
  return {
    name: nomeEsposto,
    description: attrezzo.description,
    /*
     * ⛔ Stessa cura degli attrezzi Forge, e qui serve ancora di più: questo
     * schema arriva da un server MCP di TERZI, che non abbiamo scritto noi e
     * non possiamo correggere. Passarlo intatto a un motore che ne costruisce
     * una grammatica fa fallire l'intera richiesta — non solo quell'attrezzo.
     */
    inputSchema: schemaIngressoAttrezzo(attrezzo.inputSchema),
    serverId,
    nomeOriginale: attrezzo.name,
    ...(typeof improntaServer === 'string' && improntaServer ? { improntaServer } : {}),
    ...segniDichiarati(attrezzo.annotations),
  };
}
