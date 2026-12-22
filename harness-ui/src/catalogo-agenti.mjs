/*
 * ⭐ G1 A1-nucleo (13/12/2026; progetto `PROGETTO-G1-SOTTO-AGENTI-2026-12-11.md`, decisione owner 2026-11-11 23:48) — IL CATALOGO DEGLI
 *   AGENTI a cui TALOS può passare un sotto-compito. Un agente è TALOS stesso (il modello del padre) oppure un modello abilitato:
 *   locale (motore llama.cpp, Ollama, LM Studio) o in cloud (fornitore diretto, piano ChatGPT, OpenRouter).
 *
 *   ⛔ Solo gli agenti ABILITATI: l'elenco nasce da ciò che `modelli-utilizzabili.mjs` sa già usare (chiave presente, motore pronto),
 *      mai da un nome che il modello inventa. Un agente spento non c'è, e chi lo chiede riceve il rifiuto con l'elenco degli accesi
 *      (pi `examples/extensions/subagent/index.ts:385`, «Unknown agent … Available agents»; Codex `agent/role.rs:56` + `:269`).
 *   ⛔ Gli agenti esterni via ACP (fornitore `esterno`, `processo-esterno`) NON sono in questo lotto: esclusi sempre.
 *   ⛔ L'interruttore dell'amministratore della rete pubblica (`TALOS_HARNESS_UI_CATALOGO_PUBBLICO` spento, o fuori linea) vale anche
 *      qui (decisione 2348, riga 13): spento ⇒ nessun agente in cloud nell'elenco. Acceso, un agente in cloud c'è anche per una
 *      sessione sul motore locale: accendere è il consenso (decisione 2348), e il registro NON chiede il `fallbackConsent` di BC-76
 *      sulla via `agente` (la via vecchia `modello` lo chiede ancora). La riga in chat dice dove è andato il compito: il registro
 *      manda i DATI (`talos.agente-in-cloud` v2, partito e concluso con token e costo), la frase la scrive l'app nella lingua della
 *      persona.
 *   ⛔ Cura G1 A1 (13/12/2026): un agente di OpenRouter c'è solo se la chiave di OpenRouter c'è (`chiaveOpenrouter === true`). L'elenco
 *      dei modelli di OpenRouter è pubblico e arriva anche senza chiave: senza questo filtro il modello sceglieva un agente che poi si
 *      fermava con PROVIDER_KEY_MISSING (sonda sulla base: tre offerti, zero chiamate partite). Chi non sa dire se la chiave c'è passa
 *      `false`: si nasconde, mai si offre un agente che non parte (Hermes `tools/delegate_task_tool.py:262-264`: l'app decide, il
 *      modello nomina soltanto).
 *   ⛔ Il modello non sceglie MAI comando o argomenti di un agente: l'agente si nomina, il resto lo decide l'app
 *      (Hermes `tools/delegate_task_tool.py:262-264`, `_MODEL_HIDDEN_TASK_FIELDS = {"acp_command","acp_args"}`; pi `index.ts:388-396`).
 *
 *   Il catalogo è PURO: niente rete, niente disco. Chi ospita gli passa l'elenco dei modelli già letto.
 */
import { separaFonteModello } from './model-destination.mjs';
import { fornitore } from './provider-registry.mjs';

/** Il nome di TALOS stesso nell'elenco: la figlia usa il modello del padre. */
export const AGENTE_TALOS = 'talos';
/**
 * Tetto dell'elenco offerto al modello. OpenRouter da solo porta centinaia di id: un enum così pesa sul prefisso a ogni giro.
 * DeepSeek harness espone l'elenco ammesso come enum del modello (`packages/subagent/tool-subagent/README.md:53`, `allowedAgentPresets`):
 * un elenco corto e scelto. Un modello fuori dall'elenco resta raggiungibile con `modello` (C2b), come prima.
 */
export const MASSIMO_AGENTI = 24;
const LUNGHEZZA_MASSIMA_ID = 200;

/** @returns {'locale'|'cloud'|null} `null` = non è un agente di questo lotto (ACP esterno, o un id che non si sa leggere). */
export function tipoAgente(id) {
  if (typeof id !== 'string' || id.trim() === '' || id.length > LUNGHEZZA_MASSIMA_ID) return null;
  let fonte;
  try { fonte = separaFonteModello(id).fonte; } catch { return null; }
  const record = fornitore(fonte);
  if (!record || record.wire === 'acp' || record.catalogo?.fonte === 'processo-esterno') return null;
  return record.catalogo?.fonte === 'runtime-locale' ? 'locale' : 'cloud';
}

function etichettaDi(id) {
  try {
    const { fonte } = separaFonteModello(id);
    const record = fornitore(fonte);
    return typeof record?.etichetta === 'string' && record.etichetta ? record.etichetta : fonte;
  } catch { return id; }
}

/* L'ordine dell'elenco: prima i locali (il motore di casa, poi gli altri), poi i fornitori diretti e il piano, poi OpenRouter. */
function rango(id, tipo) {
  if (tipo === 'locale') return id.startsWith('local:') ? 0 : 1;
  let fonte = 'openrouter';
  try { fonte = separaFonteModello(id).fonte; } catch { /* resta openrouter */ }
  return fonte === 'openrouter' ? 3 : 2;
}

/* Un id che non si sa leggere conta come OpenRouter, come in `rango`: senza chiave resta fuori. */
function eDiOpenrouter(id) {
  try { return separaFonteModello(id).fonte === 'openrouter'; } catch { return true; }
}

/**
 * Costruisce il catalogo degli agenti abilitati.
 * @param {object} p
 * @param {string[]|null} p.modelli ciò che l'app sa usare adesso (`modelliUtilizzabili.elenco()`); `null` = non si sa ⇒ solo TALOS
 * @param {boolean} [p.cloudSpento] interruttore dell'amministratore (o sessione locale senza consenso) ⇒ niente cloud
 * @param {string|null} [p.modelloTalos] il modello del padre, solo per dire di che tipo è TALOS in questa sessione
 * @param {boolean} [p.chiaveOpenrouter] la chiave di OpenRouter c'è; solo `true` fa entrare gli agenti di OpenRouter
 * @param {number} [p.massimo]
 * @returns {{id: string, tipo: 'talos'|'locale'|'cloud', etichetta: string}[]} sempre con TALOS in testa
 */
export function costruisciCatalogoAgenti({ modelli = null, cloudSpento = false, modelloTalos = null, chiaveOpenrouter = false, massimo = MASSIMO_AGENTI } = {}) {
  const talos = { id: AGENTE_TALOS, tipo: 'talos', etichetta: 'TALOS' };
  const tipoTalos = typeof modelloTalos === 'string' ? tipoAgente(modelloTalos) : null;
  if (tipoTalos) talos.esegueIn = tipoTalos;
  const visti = new Set([AGENTE_TALOS]);
  const scelti = [];
  for (const id of Array.isArray(modelli) ? modelli : []) {
    if (typeof id !== 'string' || visti.has(id)) continue;
    const tipo = tipoAgente(id);
    if (tipo === null || (tipo === 'cloud' && cloudSpento === true)) continue;
    if (tipo === 'cloud' && chiaveOpenrouter !== true && eDiOpenrouter(id)) continue;
    visti.add(id);
    scelti.push({ id, tipo, etichetta: etichettaDi(id), rango: rango(id, tipo) });
  }
  /* Cura 029, delega stabile (16/12/2026): inside a rank the order is the id, never the order of arrival. The sources behind
     `modelliUtilizzabili.elenco()` answer the same set in different orders, and this list is the enum of `delega_sottotask`: an order
     that moved changed the tool bytes at every turn and the provider cache restarted (measured on the 4174: three turns, three
     fingerprints). Past the cap the order also picks WHICH agents enter. Code-unit order, not `localeCompare`: no locale in a prefix. */
  scelti.sort((a, b) => a.rango - b.rango || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const tetto = Number.isInteger(massimo) && massimo > 1 ? massimo - 1 : MASSIMO_AGENTI - 1;
  return [talos, ...scelti.slice(0, tetto).map(({ id, tipo, etichetta }) => ({ id, tipo, etichetta }))];
}

/** Gli id, nell'ordine del catalogo: l'enum del parametro `agente` di `delega_sottotask`. */
export function idDegliAgenti(catalogo) {
  return Array.isArray(catalogo) ? catalogo.map((voce) => voce?.id).filter((id) => typeof id === 'string' && id !== '') : [];
}

/**
 * Il controllo di chi ospita, sul catalogo VIVO (un agente spento a metà giro non parte, anche se l'enum del giro lo offriva).
 * @returns {{ok: true, agente: {id, tipo, etichetta}} | {ok: false, codice: string, ritentabile: false, motivo: string}}
 */
export function risolviAgenteChiesto(catalogo, agente) {
  const accesi = idDegliAgenti(catalogo);
  const elenco = accesi.length ? accesi.join(', ') : AGENTE_TALOS;
  if (typeof agente !== 'string' || agente.trim() === '') {
    return { ok: false, codice: 'DELEGATION_AGENT_INVALID', ritentabile: false, motivo: `agente must be the name of an enabled agent. Enabled agents: ${elenco}.` };
  }
  const nome = agente.trim();
  const voce = Array.isArray(catalogo) ? catalogo.find((v) => v?.id === nome) : null;
  if (!voce) {
    return { ok: false, codice: 'DELEGATION_AGENT_OFF', ritentabile: false,
      motivo: `the agent "${nome}" is not enabled in this app. Enabled agents: ${elenco}. Omit agente to use TALOS, or ask the person to enable that agent.` };
  }
  return { ok: true, agente: { id: voce.id, tipo: voce.tipo, etichetta: voce.etichetta } };
}

// G1 A2a e cura G1 A1: la riga «TALOS ha passato il compito a <agente>, in cloud» la disegna l interfaccia (EN/IT,
// frontend/src/components/context-separator.js `aggiornaRigaAgenteInCloud`) dall evento durevole talos.agente-in-cloud v2:
// il server manda dati, non frasi.
