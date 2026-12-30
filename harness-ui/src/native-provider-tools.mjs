/*
 * The tool list of the native SDK request (`native-provider-adapter.mjs`), out of `nativeProviderResponse` so that the size ratchet
 * (owner decision 18/12/2026) does not grow with the Evolution merge.
 * `strict` stays as before for every tool on the Responses wire (`false`); only the Creations tool (`creations`, EV-1 lotto F), when
 * its definition asks for it, keeps `strict: true` on Responses and on Anthropic, as the AI SDK tool option allows.
 */
import { jsonSchema } from 'ai';

/** `{ [nameOnTheWire]: { description, inputSchema, strict? } }` from the OpenAI-shaped `body.tools`. */
export function attrezziPerLoSdk(body, { provider, wireResponses, sulFilo }) {
  return Object.fromEntries((body.tools ?? []).map(({ function: f }) => {
    const strict = f.name === 'creations' && f.strict === true && (wireResponses || provider === 'anthropic');
    return [sulFilo(f.name), { description: f.description, inputSchema: jsonSchema(f.parameters), ...(strict || wireResponses ? { strict } : {}) }];
  }));
}
