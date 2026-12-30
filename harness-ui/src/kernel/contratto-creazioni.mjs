// Dati puri condivisi con la descrizione del nucleo. Nessun import del servizio desktop.
const lettura = Object.freeze({ tipo: 'lettura', esce: false, interna: false, bersaglio: false });
/** @type {Readonly<Record<string, { tipo: string, esce: boolean, interna: boolean, bersaglio: boolean, rete?: boolean }>>} */
export const CAPACITA = Object.freeze({
  'tasks.list': lettura, 'notes.list': lettura, 'memory.search': lettura,
  'library.list': lettura, 'sessions.list': lettura, 'projects.list': lettura, 'automations.status': lettura,
  'web.get': Object.freeze({ tipo: 'lettura', esce: true, interna: false, bersaglio: false, rete: true }),
  'mcp.read': Object.freeze({ tipo: 'lettura', esce: true, interna: false, bersaglio: true }),
  'files.read': lettura,
  ...Object.fromEntries(['tasks.create', 'tasks.setStatus', 'notes.create', 'notes.update', 'memory.create']
    .map((n) => [n, Object.freeze({ tipo: 'scrittura', esce: false, interna: true, bersaglio: false })])),
  'chat.send': Object.freeze({ tipo: 'messaggio', esce: false, interna: false, bersaglio: false }),
  'link.open': Object.freeze({ tipo: 'navigazione', esce: true, interna: false, bersaglio: false }),
  'tool.run': Object.freeze({ tipo: 'scrittura', esce: true, interna: false, bersaglio: true }),
  'mcp.call': Object.freeze({ tipo: 'scrittura', esce: true, interna: false, bersaglio: true }),
});

/**
 * Gli attrezzi che una creazione può chiamare, per capacità; il nome si confronta com'è, senza grafie alternative.
 * `tool.run`: gli attrezzi del nucleo che leggono i dati di TALOS (`kernel/talosHarness.mjs`, nomi degli attrezzi), e nient'altro.
 */
export const ATTREZZI_AMMESSI = Object.freeze({
  'tool.run': Object.freeze(['time_now', 'notes_find', 'notes_read', 'tasks_find', 'memory_find', 'library_find', 'library_read', 'conversation_search',
    'research_find', 'research_read', 'goal_status', 'automation_list', 'automation_runs']),
  'mcp.call': Object.freeze([]),
  /* `mcp.read`: le letture dei server MCP di riferimento, ora (`time`) e grafo della memoria (`memory`), senza rete né file; come
     `tools.include` di Hermes, chi non è nell'elenco non esiste. */
  'mcp.read': Object.freeze(['get_current_time', 'read_graph', 'search_nodes', 'open_nodes']),
});

export const TIPI_DI_POSTO = Object.freeze(['voce', 'pagina', 'pannello', 'impostazioni', 'chat', 'comando', 'home', 'barra-del-titolo', 'barra-di-stato', 'finestra', 'regione',
  'libero']);

export const AZIONI = Object.freeze(['list', 'propose', 'write', 'patch', 'check', 'submit', 'disable', 'request_rollback'])
const oggetto = (properties, required = Object.keys(properties)) => ({ type: 'object', properties, required, additionalProperties: false })
const lista = items => ({ type: 'array', items })
const scelta = valori => ({ type: 'string', enum: valori })
const testo = { type: 'string' }

// Un contratto per azione. Sul filo strict i vincoli scalari non portabili
// rimangono descrizioni, sul PC sono verificati anche per una chiamata diretta.
export function contrattiCreazioni(strict = false) {
  const stringa = vincoli => strict ? testo : { ...testo, ...vincoli }
  const formato = '^crz_[0-9A-Za-z]{6,40}$'
  const id = strict ? { ...testo, description: formato } : stringa({ pattern: formato })
  const nome = stringa({ pattern: '^[A-Za-z_][A-Za-z0-9_]{0,63}$' })
  const dominio = strict ? { ...testo, description: 'HTTPS origin, no path' } : stringa({ pattern: '^https://[a-z0-9.-]+(:[0-9]{1,5})?$' })
  const positivo = strict ? { type: 'integer', description: 'At least 1' } : { type: 'integer', minimum: 1 }
  const voce = leggi => {
    const nomi = Object.keys(CAPACITA).filter(k => (CAPACITA[k].tipo === 'lettura') === leggi)
    const normale = nomi.filter(k => !CAPACITA[k].bersaglio && !CAPACITA[k].rete)
    // I metadati facoltativi del manifesto non cambiano la selezione
    // del bersaglio. Solo le voci del catalogo lo possono dichiarare.
    const extra = strict ? {} : leggi
      ? { aggiornaOgni: positivo, cartella: stringa({ minLength: 1, maxLength: 400 }) }
      : { carta: scelta(['di-sempre']) }
    const dichiarazione = (base, opzionali = {}) => oggetto({ ...base, ...extra, ...opzionali }, Object.keys(base))
    const varianti = [dichiarazione({ id: nome, capacita: scelta(normale) })]
    for (const k of nomi) {
      const base = { id: nome, capacita: scelta([k]) }
      if (CAPACITA[k].rete) varianti.push(dichiarazione({ ...base, dominio }))
      if (ATTREZZI_AMMESSI[k]?.length) varianti.push(dichiarazione({ ...base, attrezzo: scelta(ATTREZZI_AMMESSI[k]) },
        !strict && k.startsWith('mcp.') ? { server: stringa({ minLength: 1, maxLength: 200 }) } : {}))
    }
    return lista({ anyOf: varianti })
  }
  const tipo = scelta(TIPI_DI_POSTO)
  const posto = strict
    ? { anyOf: [oggetto({ tipo }), oggetto({ tipo, luogo: testo })] }
    : oggetto({ tipo, luogo: testo, dopo: testo, prima: testo, superficie: nome, etichetta: nome, apre: oggetto({ superficie: nome }),
        icona: stringa({ pattern: '^i-[a-z0-9-]{1,40}$' }), comando: stringa({ pattern: '^[a-z][a-z0-9-]{0,40}$' }) }, ['tipo'])
  const esteso = {
    gradino: scelta(['L0', 'L1']), posti: lista(posto),
    capacita: oggetto({ legge: voce(true), fa: voce(false), rete: lista(dominio) }, strict ? undefined : []),
    criteri: lista(testo),
  }
  const intento = { ...stringa({ pattern: '\\S', maxLength: 500 }), description: '1–500 characters' }
  const edits = lista(oggetto({ old: stringa({ minLength: 1 }), new: testo }))
  const campi = {
    list: {}, propose: { intento }, write: { id, source: stringa({ pattern: '\\S' }) },
    patch: { id, edits: { ...edits, ...(!strict && { minItems: 1 }), description: 'One or more edits. Each nonempty old must occur exactly once.' } },
    check: { id }, submit: { id }, disable: { id }, request_rollback: { id, versione: positivo },
  }
  const avanzata = oggetto({ action: scelta(['propose']), intento, ...esteso }, strict ? undefined : ['action', 'intento'])
  const contratti = AZIONI.map(action => !strict && action === 'propose' ? avanzata : oggetto({ action: scelta([action]), ...campi[action] }))
  return strict ? [...contratti, avanzata] : contratti
}

// Entrambi i fornitori vogliono un oggetto alla radice, senza combinatori.
// L'unione è sotto call. La proposta semplice non paga campi opzionali o null.
export function schemaCreazioni(azioni = AZIONI) {
  return oggetto({ call: { anyOf: contrattiCreazioni(true).filter(s => azioni.includes(s.properties.action.enum[0])) } })
}
