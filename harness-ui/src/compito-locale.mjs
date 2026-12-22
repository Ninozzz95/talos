import { MOTORE_FISSATO } from './motore-fissato.mjs';

// llama.cpp b12359. Task hints affect local inference only. Tool results, system
// messages and earlier user instructions are never used as task selectors.
export function profiloLocale(corpo) {
  const m = Array.isArray(corpo?.messages) ? corpo.messages.findLast(v => v?.role === 'user') : null;
  const testo = typeof m?.content === 'string' ? m.content : Array.isArray(m?.content)
    ? m.content.find(p => p?.type === 'text')?.text : '';
  const q = typeof testo === 'string' ? testo.slice(0, 2048) : '';
  if (/\b(?:analiz\w*|analy[sz]\w*|dimostra\w*|prove|compute|calcola\w*|debug\w*|diagnos\w*|progetta\w*|design|ragiona\w*|reason|spiega|explain|why|plan|pianifica\w*)\b/iu.test(q)) {
    return { ragionamento: 'acceso', anticipo: 'spento' };
  }
  if (/\b(?:rinomina\w*|rename|ricopia\w*|copy|sostituisc\w*|replace|rewrite|riscrivi)\b/iu.test(q)) {
    return { ragionamento: 'spento', anticipo: 'alternativo' };
  }
  if (/\b(?:traduci|translate|riassumi|summari[sz]e|extract|estrai)\b/iu.test(q)) {
    return { ragionamento: 'spento', anticipo: 'spento' };
  }
  if (corpo?.tools?.length || /\b(?:leggi|read|list|elenca|trova|find|cerca|search|open|apri)\b/iu.test(q)) {
    return { ragionamento: 'limitato', anticipo: 'predefinito' };
  }
  return { ragionamento: 'acceso', anticipo: 'predefinito' };
}

export function templateConRagionamento(props, budgetDisponibile) {
  // With the global speculation switch off FC-SUP-06 forbids an extra --help probe.
  // Accept a known build from /props only in that case, never override a negative probe.
  if (budgetDisponibile == null) {
    const build = /\b(?:b|build\s+)(\d+)\b/iu.exec(props?.build_info ?? '');
    if (Number(build?.[1]) !== MOTORE_FISSATO.build) return false;
  } else if (!budgetDisponibile) return false;
  if (props?.chat_template_caps?.supports_thinking === false) return false;
  return props?.chat_template_caps?.supports_thinking === true ||
    [props?.chat_template, props?.chat_template_tool_use].some(t => typeof t === 'string' && /<\/think>|<\|channel\|>analysis|<\|end_think\|>/u.test(t));
}

export function ragionamentoLocale(corpo, modo = profiloLocale(corpo).ragionamento) {
  if (corpo.thinking_budget_tokens !== undefined || corpo.reasoning_budget_tokens !== undefined
    || corpo.reasoning_effort != null || corpo.reasoning != null || corpo.chat_template_kwargs?.enable_thinking !== undefined) return corpo;
  const massimo = corpo.max_completion_tokens ?? corpo.max_tokens;
  const limite = Number.isSafeInteger(massimo) && massimo > 0 ? Math.min(256, Math.floor(massimo / 4)) : 256;
  // -1 inherits the engine's unlimited default. A positive budget must leave room for the tool call.
  const budget = modo === 'spento' ? 0 : modo === 'limitato' ? limite : -1;
  return { ...corpo, thinking_budget_tokens: budget, chat_template_kwargs: { ...corpo.chat_template_kwargs, enable_thinking: budget !== 0 } };
}

export function argomentiAnticipo(anticipo, disponibile, aiuto) {
  if (!disponibile || anticipo === 'spento') return [];
  const base = ['--spec-type', 'ngram-mod'];
  const leve = ['match','min','max'].map(k => '--spec-ngram-mod-n-' + k);
  if (!['predefinito','alternativo'].includes(anticipo) || !leve.every(k => aiuto?.includes(k))) return base;
  const valori = anticipo === 'alternativo' ? ['16','16','256'] : ['24','48','64'];
  return [...base, ...leve.flatMap((k,i) => [k,valori[i]])];
}
