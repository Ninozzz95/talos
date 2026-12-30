/**
 * The body of a «Trust» on a single skill or MCP connector (R5, 22/12/2026): `{ impronta }` and nothing else, the hash the screen SHOWED.
 * Without it nobody can tell what the person said yes to, so the request is refused (400) before the registry is asked.
 */
export function improntaMostrata(corpo) {
  const chiavi = corpo && typeof corpo === 'object' && !Array.isArray(corpo) ? Object.keys(corpo) : [];
  if (chiavi.length === 1 && chiavi[0] === 'impronta' && typeof corpo.impronta === 'string' && /^[0-9a-f]{64}$/u.test(corpo.impronta)) return corpo.impronta;
  throw Object.assign(new Error('The hash that was shown is missing or not valid'), { code: 'QUERY_INVALID' });
}
