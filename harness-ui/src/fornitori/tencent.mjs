/**
 * Riga 286 dell'owner (02/12/2026): Tencent Hy, diretto. Un modulo suo, importato da provider-registry.mjs
 * (regola dei file giganti: la logica nuova va in un modulo nuovo). Fonti (lette il 18/12/2026):
 *   - Hermes hermes-agent-2026-12-02/hermes_cli/auth.py:229 base https://tokenhub.tencentmaas.com/v1, TOKENHUB_API_KEY,
 *     TOKENHUB_BASE_URL; plugins/model-providers/tencent-tokenhub/__init__.py:1-4 «OpenAI-compatible», `reasoning_effort` in cima
 *     (low|medium|high); hermes_cli/models_catalog_static.py:207 modelli hy4-preview, hy3, hy3-preview;
 *     agent/model_metadata.py:360 contesto hy4-preview 1048576, hy3 262144.
 *   - OpenRouter /api/v1/models (18/12): tencent/hy4 e tencent/hy4-flash, contesto 1048576 ⇒ via OpenRouter arrivano già.
 * La porta Anthropic di TokenPlan (api.lkeap.cloud.tencent.com) resta fuori: un abbonamento diverso. Telefono: dopo, come la riga dice.
 * Cura della rilettura (19/12/2026):
 *   - livelliRagionamento low/medium/high su ogni modello: max e xhigh scendono a high, «spento» toglie il campo
 *     (hermes agent/reasoning_effort.py:243-247 tokenhub_effort; tencent-tokenhub/__init__.py:32-33 enabled False: nessun campo).
 *   - sonda spenta come Vertex: tencent-tokenhub/__init__.py:38 supports_health_check=False.
 */
const congela = (valore) => Object.freeze(valore);
const FONTE_PLUGIN = 'https://github.com/NousResearch/hermes-agent/blob/main/plugins/model-providers/tencent-tokenhub/__init__.py';
const FONTE_CATALOGO = 'https://github.com/NousResearch/hermes-agent/blob/main/hermes_cli/models_catalog_static.py';
const FONTE_LIVELLI = 'https://github.com/NousResearch/hermes-agent/blob/main/agent/reasoning_effort.py';

export const FORNITORE_TENCENT = congela({
  id: 'tencent', etichetta: 'Tencent Hy',
  descrizione: 'Tencent Hy models, direct connection through TokenHub.',
  paginaChiavi: 'https://tokenhub.tencentmaas.com',
  modelliDiRiserva: congela([
    congela({ id: 'hy4-preview', nome: 'Hy4 Preview', toolCalling: true, fonte: FONTE_CATALOGO, data: '2026-12-18' }),
    congela({ id: 'hy3', nome: 'Hy3', toolCalling: true, fonte: FONTE_CATALOGO, data: '2026-12-18' }),
  ]),
  modelloAusiliario: 'hy4-preview', modelsDevId: null,
  wire: 'openai-chat', baseUrl: 'https://tokenhub.tencentmaas.com/v1',
  indirizzoModificabile: true, envIndirizzo: congela(['TOKENHUB_BASE_URL']),
  auth: congela({ tipo: 'bearer', header: 'Authorization', nomeVariabile: congela(['TOKENHUB_API_KEY']) }),
  chiaveObbligatoria: true, formaIdModello: 'nome', oauth: null,
  endpoint: congela({ chat: '/chat/completions', modelli: '/models' }),
  streaming: 'dichiarato', toolCalling: 'dichiarato',
  cache: congela({ marcatore: null, letturaUsage: congela(['prompt_tokens_details.cached_tokens']),
    scritturaUsage: congela([]), inclusiNelTotale: true, scontoDichiarato: null,
    etichetta: 'Cache declared by the provider; no count: not measured.', fonte: FONTE_PLUGIN, data: '2026-12-18' }),
  richiestaCompatibile: congela({ limiteUscita: null, ragionamento: 'effort',
    modelli: congela({
      'hy4-preview': congela({ livelliRagionamento: congela(['low', 'medium', 'high']) }),
      'hy3': congela({ livelliRagionamento: congela(['low', 'medium', 'high']) }),
    }),
    fonte: FONTE_LIVELLI, data: '2026-12-19' }),
  catalogo: congela({ fonte: 'fornitore', forma: 'openai-data', percorso: '/models', inUI: true }),
  prezzi: congela({ fonte: 'nessuna' }),
  limiti: congela({ timeoutPredefinitoSecondi: 60, tempoMassimoModificabile: true }),
  sonda: congela({ attiva: false, auth: 'bearer', percorso: null, urlAssoluto: null, conta: () => null }),
  destinazioneChat: true, telefono: false, credenziale: true, esecuzione: 'collegato',
});
