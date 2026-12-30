import { decideStartup } from './startup-policy.ts';

/*
 * 0.2.10, fast start, second round: the last conversation reopens from its identifier, it does not wait for the whole list.
 * If the list is already here its row is used (name, permissions and state at once). Otherwise the list and a light question about that
 * one conversation travel together and the first answer opens it; the row completes it when the list arrives. Only a YES opens early: a
 * refusal or an error says nothing, and the list decides as it always did (gone: notice and Home; unreadable: the caller's error).
 */
export async function riapriConversazione({ id, leggiElenco, esiste, attuale, apri, completa, respiro = () => new Promise((ok) => setTimeout(ok, 0)) }) {
  const elenco = leggiElenco().then(
    (r) => ({ riga: Array.isArray(r?.items) ? r.items.find((voce) => voce.sessionId === id) ?? null : null }),
    (errore) => ({ errore }),
  );
  const primo = await Promise.race([elenco, respiro()])
    ?? await Promise.race([elenco, esiste(id).then(() => ({ esiste: true }), () => elenco)]);
  if (!attuale()) return 'superata';
  if (primo.esiste) {
    apri(null);
    void elenco.then(({ riga }) => { if (riga) completa(riga); });
    return 'aperta';
  }
  if (primo.errore) throw primo.errore;
  const decisione = decideStartup({ mode: 'standalone', restoreWorkspace: true,
    lastWorkspace: primo.riga ? { status: 'available', target: { kind: 'workspace', id } } : { status: 'missing' } });
  if (decisione.action !== 'navigate' || decisione.target.kind !== 'workspace') return 'sparita';
  apri(primo.riga);
  return 'aperta';
}
