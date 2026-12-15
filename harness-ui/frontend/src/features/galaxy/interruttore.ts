/*
 * Galaxy V2, l'interruttore della schermata (forma FORMA-GALAXY-V2-CODICE-027-2026-12-06, riga 3; giudice v3252, v3281 e v3308; L10-A, A2).
 * UN interruttore solo, nel server: `GALAXY_V2_ACCESO` in `harness-ui/src/galaxy-campi-elenco.mjs`, SPENTO di serie. Il Doctor lo dice a
 * tutti (`labs.galaxyV2`, doctor.mjs) e la finestra lo legge da lì: qui non c'è più una costante sua, né la lettura dalla rotta della storia.
 * Spenta, la pagina è quella di oggi: nessuna voce nella barra, nessuna vista, nessuna impostazione nuova, il Cielo beta come prima.
 * La chiave delle Labs (o `?galaxy-v2=1` nell'indirizzo, che la ricorda; `?galaxy-v2=0` la toglie, come la ricerca dentro la chat in
 * `components/trova-nella-chat.js:32-40`) dice soltanto che la persona CHIEDE la Galaxy, cioè se a server spento le si dice «non c'è in questa versione» (L10-B, giudice v3728).
 */

export const CHIAVE_GALAXY_V2 = 'talos.labs.galaxyV2';

interface Memoria { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void }
export interface OpzioniInterruttore { readonly storage?: Memoria | null; readonly search?: string }

/** La persona chiede la Galaxy? L'indirizzo vince e si ricorda; poi la chiave delle Labs. Se c'è davvero lo dice il server (`galaxyDalDoctor`). */
export function galaxyV2Accesa({ storage = (globalThis as { localStorage?: Memoria }).localStorage ?? null,
  search = (globalThis as { location?: { search?: string } }).location?.search ?? '' }: OpzioniInterruttore = {}): boolean {
  let richiesta: string | null = null;
  try { richiesta = new URLSearchParams(search || '').get('galaxy-v2'); } catch { richiesta = null; }
  if (richiesta === '1' || richiesta === '0') {
    try { if (richiesta === '1') storage?.setItem(CHIAVE_GALAXY_V2, '1'); else storage?.removeItem(CHIAVE_GALAXY_V2); } catch { /* memoria rifiutata: vale l'indirizzo */ }
    return richiesta === '1';
  }
  try { return storage?.getItem(CHIAVE_GALAXY_V2) === '1'; } catch { return false; }
}

/*
 * Lo stato vero viene dal Doctor, come il computer use si legge dal lato che lo esegue (`computerUseAccesoFn`, letto dal server). Prima la
 * finestra lo indovinava dalla rotta della storia (404 = spenta): due fonti per una cosa sola. Ora il Doctor dice `labs.galaxyV2` true o
 * false; un Doctor che non lo dice, o che non risponde, non accende né spegne niente (né vista né avviso).
 */
export type RispostaGalaxy = 'accesa' | 'spenta' | 'ignota';
/** Legge `labs.galaxyV2` dal Doctor: true = accesa, false = spenta, altro o guasto = ignota. */
export async function galaxyDalDoctor(chiedi: () => Promise<unknown>): Promise<RispostaGalaxy> {
  try {
    const v = ((await chiedi()) as { labs?: { galaxyV2?: unknown } } | null)?.labs?.galaxyV2;
    return v === true ? 'accesa' : v === false ? 'spenta' : 'ignota';
  } catch { return 'ignota'; }
}

/* L10-B (giudice v3728). Un Doctor che dice «ignota» non lascia la vista muta: si richiede con attesa crescente (2 s, 4 s), tre domande al
   massimo, come i tentativi con attesa raddoppiata dei concorrenti. Poi si decide con UN interruttore solo, quello del server: accesa = la
   vista compare a tutti; spenta = l'avviso solo a chi l'ha chiesta dalle Labs o dall'indirizzo; ignota = niente. */
export async function galaxyConTetto(chiedi: () => Promise<unknown>, { tentativi = 3,
  attendi = (ms: number) => new Promise<void>((fine) => { setTimeout(fine, ms); }) }: { tentativi?: number; attendi?: (ms: number) => Promise<unknown> } = {}): Promise<RispostaGalaxy> {
  let risposta: RispostaGalaxy = 'ignota';
  for (let i = 0; i < tentativi; i += 1) {
    if (i > 0) await attendi(2000 * 2 ** (i - 1));
    risposta = await galaxyDalDoctor(chiedi);
    if (risposta !== 'ignota') return risposta;
  }
  return risposta;
}
export function decidiGalaxy(risposta: RispostaGalaxy, chiesta: boolean): 'monta' | 'avvisa' | 'niente' {
  return risposta === 'accesa' ? 'monta' : risposta === 'spenta' && chiesta ? 'avvisa' : 'niente';
}
