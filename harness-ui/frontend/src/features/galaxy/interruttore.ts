/*
 * Galaxy V2, l'interruttore della schermata (forma FORMA-GALAXY-V2-CODICE-027-2026-12-06, riga 3; giudice v3252, v3281 e v3308; L10-A, A2).
 * UN interruttore solo, nel server: `GALAXY_V2_ACCESO` in `harness-ui/src/galaxy-campi-elenco.mjs`, ACCESO di serie dalla 0.2.9 (owner 18/12 13:23); la persona la spegne in Impostazioni o nelle Labs. Il Doctor lo dice a
 * tutti (`labs.galaxyV2`, doctor.mjs) e la finestra lo legge da lì: qui non c'è più una costante sua, né la lettura dalla rotta della storia.
 * Spenta, la pagina è quella di oggi: nessuna voce nella barra, nessuna vista, nessuna impostazione nuova, il Cielo beta come prima.
 * La chiave delle Labs (o `?galaxy-v2=1` nell'indirizzo, che la ricorda; `?galaxy-v2=0` la toglie, come la ricerca dentro la chat in
 * `components/trova-nella-chat.js:32-40`) dice soltanto che la persona CHIEDE la Galaxy, cioè se a server spento le si dice «non c'è in questa versione» (L10-B, giudice v3728).
 */

export const CHIAVE_GALAXY_V2 = 'talos.labs.galaxyV2';

interface Memoria { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void }
export interface OpzioniInterruttore { readonly storage?: Memoria | null; readonly search?: string }

/*
 * La scelta della persona (owner 18/12 13:23 «accesa di serie nella 0.2.9»; giudice 18/12 13:31, scelta (a)): una sola chiave, quella delle
 * Labs, con tre valori. '1' = la vuole (e a server spento le si dice perché non c'è), '0' = l'ha spenta, assente = di serie, cioè accesa se il
 * server la dà. Due porte la scrivono: la riga «Galaxy» in Impostazioni (`mettiRigaGalaxy`) e le Labs (la chiave, o `?galaxy-v2=1` / `=0`
 * nell'indirizzo, che si ricorda). Hermes ricorda nella memoria del browser cosa la persona toglie dalla barra (`apps/desktop/src/store/agent-sidebar-preferences.ts:17`, `persistentAtom('hermes.desktop.hiddenSidebarAgents.v1', …)`).
 */
export type PreferenzaGalaxy = 'accesa' | 'spenta' | 'di-serie';
export function preferenzaGalaxy({ storage = (globalThis as { localStorage?: Memoria }).localStorage ?? null,
  search = (globalThis as { location?: { search?: string } }).location?.search ?? '' }: OpzioniInterruttore = {}): PreferenzaGalaxy {
  let richiesta: string | null = null;
  try { richiesta = new URLSearchParams(search || '').get('galaxy-v2'); } catch { richiesta = null; }
  if (richiesta === '1' || richiesta === '0') {
    try { storage?.setItem(CHIAVE_GALAXY_V2, richiesta); } catch { /* memoria rifiutata: vale l'indirizzo */ }
    return richiesta === '1' ? 'accesa' : 'spenta';
  }
  let v: string | null = null;
  try { v = storage?.getItem(CHIAVE_GALAXY_V2) ?? null; } catch { v = null; }
  return v === '1' ? 'accesa' : v === '0' ? 'spenta' : 'di-serie';
}
/** La persona chiede la Galaxy esplicitamente? (decide solo l'avviso «non c'è in questa versione» a server spento) */
export function galaxyV2Accesa(o: OpzioniInterruttore = {}): boolean { return preferenzaGalaxy(o) === 'accesa'; }
/** La scrive la riga delle Impostazioni: accesa = '1', spenta = '0'. Falso se la memoria la rifiuta. */
export function impostaGalaxyDellaPersona(storage: Memoria | null | undefined, accesa: boolean): boolean {
  try { storage?.setItem(CHIAVE_GALAXY_V2, accesa ? '1' : '0'); return Boolean(storage); } catch { return false; }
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
export function decidiGalaxy(risposta: RispostaGalaxy, chiesta: boolean, spentaDallaPersona = false): 'monta' | 'avvisa' | 'niente' {
  if (spentaDallaPersona) return 'niente'; /* la scelta della persona vince anche sul server acceso */
  return risposta === 'accesa' ? 'monta' : risposta === 'spenta' && chiesta ? 'avvisa' : 'niente';
}

/*
 * L'avvio della Galaxy nell'app: la scelta della persona si legge PRIMA di tutto. Spenta: nessuna domanda al Doctor, nessuna vista, nessun
 * ciclo (il ciclo nasce solo col montaggio). Altrimenti il Doctor con il tetto di tre domande, poi `decidiGalaxy`.
 */
export interface AvvioGalaxy {
  readonly storage?: Memoria | null; readonly search?: string; readonly chiedi: () => Promise<unknown>;
  readonly monta: () => void; readonly avvisa: () => void; readonly attendi?: (ms: number) => Promise<unknown>;
}
export async function avviaGalaxySeVoluta({ storage = null, search = '', chiedi, monta, avvisa, attendi }: AvvioGalaxy):
  Promise<{ readonly risposta: RispostaGalaxy | null; readonly azione: 'monta' | 'avvisa' | 'niente' | 'spenta' }> {
  const scelta = preferenzaGalaxy({ storage, search });
  if (scelta === 'spenta') return { risposta: null, azione: 'spenta' };
  const risposta = await galaxyConTetto(chiedi, attendi ? { attendi } : {});
  const azione = decidiGalaxy(risposta, scelta === 'accesa', false);
  if (azione === 'monta') monta(); else if (azione === 'avvisa') avvisa();
  return { risposta, azione };
}

/*
 * La porta della schermata: la riga «Galaxy» in Impostazioni, prima di «Nuova sessione si apre in», con la grammatica di oggi (talos-setting +
 * talos-switch, come le opzioni della Galaxy in `aggancio.ts` e `components/aggiornamenti.js:159`). C'è anche a Galaxy non montata: è così
 * che la si riaccende. Riaccesa, l'app la monta subito; spenta, va via subito (`aggancio.ts`, `smonta`), senza ripartire.
 */
interface Nodo { append(...n: unknown[]): void; setAttribute(k: string, v: string): void; addEventListener(t: string, f: () => void): void;
  className: string; textContent: string; dataset: Record<string, string>; before?(n: unknown): void; closest?(s: string): Nodo | null }
interface Casella extends Nodo { type: string; id: string; checked: boolean }
interface Etichetta extends Nodo { htmlFor: string }
interface DocRiga { createElement(t: string): unknown; querySelector(s: string): unknown; getElementById(id: string): unknown }
export function mettiRigaGalaxy({ doc, storage, T, cambia }: { readonly doc: DocRiga; readonly storage: Memoria | null | undefined;
  readonly T: (k: string) => string; readonly cambia: (accesa: boolean) => void }): unknown {
  const gia = doc.querySelector('[data-gx-preferenza]'); if (gia) return gia;
  const ancora = (doc.querySelector('[data-setting-row="newSessionViewSelect"]') as Nodo | null)
    ?? (doc.getElementById('newSessionViewSelect') as Nodo | null)?.closest?.('label') ?? null;
  if (!ancora?.before) return null;
  const riga = doc.createElement('div') as Nodo; riga.className = 'talos-setting'; riga.dataset.c = 'SettingRow'; riga.dataset.gxPreferenza = '';
  const c = doc.createElement('input') as Casella; c.type = 'checkbox'; c.className = 'talos-switch'; c.dataset.c = 'Switch'; c.setAttribute('role', 'switch');
  c.id = 'gxPreferenza'; c.checked = preferenzaGalaxy({ storage, search: '' }) !== 'spenta';
  const testo = doc.createElement('div') as Nodo; const l = doc.createElement('label') as Etichetta; l.className = 'talos-setting__label'; l.htmlFor = c.id; l.textContent = T('settingsOnOff');
  const aiuto = doc.createElement('p') as Nodo; aiuto.className = 'talos-setting__help'; aiuto.textContent = T('settingsOnOffHint'); testo.append(l, aiuto);
  c.addEventListener('change', () => { impostaGalaxyDellaPersona(storage, c.checked); cambia(c.checked); });
  riga.append(testo, c); ancora.before(riga);
  return riga;
}
