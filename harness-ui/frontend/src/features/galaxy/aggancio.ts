/*
 * Galaxy V2, l'aggancio all'app (lotto 6). Solo con l'interruttore acceso (interruttore.ts): spento, l'app non chiama niente di qui e resta
 * identica a oggi. Acceso: una vista `galaxy` creata a runtime (NON in navigation.ts: `bridge/legacy-dom.js` vuole un modello di pagina per
 * ogni voce di SCREEN_BY_VIEW, e la vista c'è solo con l'interruttore), la voce della barra sotto «Bacheca» con la bolla «ti serve», e in
 * Impostazioni «Nuova sessione si apre in: Finestra · Galaxy» (oggi «Cielo (Beta)»), «Aspetto della Galaxy» e le 4 opzioni.
 * Le impostazioni della Galaxy stanno in una chiave sua (`talos.galaxy.v1`): le impostazioni di oggi non cambiano forma.
 * Hermes mette la mappa fra le voci della barra (`apps/desktop/src/app/starmap/star-map.tsx`); Claude e Codex aprono la sessione dal loro
 * elenco: qui la Galaxy apre le sessioni con le stesse strade della Bacheca.
 */
import { leggiComposizione, type Automatico } from './capacita.ts';
import { ico } from './dom.ts';
import { ASPETTI, OPZIONI, leggiImpostazioniGalaxy, salvaImpostazioniGalaxy, type Aspetto } from './impostazioni.ts';
import { tg } from './testi.ts';
import { montaGalaxy, type Porte, type SchermataGalaxy } from './vista.ts';

export interface DipendenzeAggancio {
  readonly doc: Document; readonly porte: Porte; readonly views: HTMLElement[]; readonly setView: (v: string) => void; readonly storage: Storage | null;
  /** solo per le prove: chi monta la schermata (di serie `montaGalaxy`) */
  readonly montaSchermata?: (doc: Document, contenitore: HTMLElement, porte: Porte) => SchermataGalaxy;
}
export interface Aggancio {
  readonly schermata: SchermataGalaxy; readonly sezione: HTMLElement;
  vista(view: string): void; aggiorna(): void; apri(): void; impostazioni(): void;
  /** Giudice 18/12 13:44: spenta dalla persona a vista aperta, va via SUBITO: ciclo, sonda e ascoltatori fermi (`SchermataGalaxy.chiudi`),
      voce, vista e riquadro di Impostazioni tolti, e si torna alla vista di prima. Dopo, ogni chiamata è muta. */
  smonta(): void;
}
const ASPETTO_CHIAVE: Readonly<Record<Aspetto, string>> = Object.freeze({ auto: 'lookAuto', rich: 'lookRich', minimal: 'lookMinimal' });
const OPZIONE_CHIAVE: Readonly<Record<string, string>> = Object.freeze({ tokmag: 'optTokmag', capitali: 'optCapitali', ronda: 'optRonda', grana: 'optGrana' });

export function agganciaGalaxy({ doc, porte, views, setView, storage, montaSchermata = montaGalaxy }: DipendenzeAggancio): Aggancio {
  let smontata = false; let prima = 'dashboard'; let scatola: HTMLElement | null = null;
  const T = tg(porte.t);
  const casa = views[0]?.parentElement ?? doc.body;
  const sezione = doc.createElement('section'); sezione.className = 'view-pane gx-pane'; sezione.dataset.view = 'galaxy'; sezione.hidden = true;
  const radice = doc.createElement('div'); sezione.append(radice); casa.append(sezione); views.push(sezione);
  /* L8: «Automatico» sui PC deboli. La composizione la posa il guscio (desktop/canale-gpu.mjs; nel browser non c'è: «ignota»); la decisione della
     sonda si salva con le altre impostazioni della Galaxy, una volta */
  const salvaAutomatico = (a: Automatico): void => { salvaImpostazioniGalaxy(storage, { ...leggiImpostazioniGalaxy(storage), automatico: a }); };
  const schermata = montaSchermata(doc, radice, { ...porte, composizione: porte.composizione ?? (() => leggiComposizione(doc.defaultView)), salvaAutomatico: porte.salvaAutomatico ?? salvaAutomatico });

  /* la voce della barra, sotto «Bacheca»; la barra si ridisegna spesso: la voce si rimette se sparisce */
  const voce = doc.createElement('button'); voce.type = 'button'; voce.className = 'talos-nav-item gx-nav'; voce.dataset.gxNav = '';
  const etichetta = doc.createElement('span'); etichetta.className = 'talos-nav-item__label';
  const bolla = doc.createElement('span'); bolla.className = 'gx-bolla'; bolla.hidden = true;
  voce.append(ico(doc, 'galaxy'), etichetta, bolla);
  voce.addEventListener('click', () => setView('galaxy'));
  const scriviVoce = (): void => {
    etichetta.textContent = T('nav'); const n = schermata.contaServe();
    bolla.hidden = n === 0; bolla.textContent = n === 1 ? T('bubbleOne') : T('bubbleMany', { n });
  };
  const metti = (): void => {
    if (smontata || voce.isConnected) return; const bacheca = doc.querySelector('#sessionsPanel .talos-nav-item[data-vaia="board"]');
    if (bacheca) bacheca.after(voce);
  };
  const pannello = doc.getElementById('sessionsPanel');
  const osservatore = pannello && typeof MutationObserver === 'function' ? new MutationObserver(() => metti()) : null;
  osservatore?.observe(pannello!, { childList: true, subtree: true });
  scriviVoce(); metti();

  const impostazioni = (): void => {
    if (smontata) return;
    const riga = doc.querySelector<HTMLElement>('[data-setting-row="newSessionViewSelect"]') ?? doc.getElementById('newSessionViewSelect')?.closest<HTMLElement>('label') ?? null;
    const sel = doc.getElementById('newSessionViewSelect') as HTMLSelectElement | null; if (!sel) return;
    const lab = sel.labels?.[0]?.querySelector('span') ?? sel.closest('label')?.querySelector('span'); if (lab) lab.textContent = T('settingsOpensIn');
    for (const o of sel.options) o.textContent = o.value === 'sky' ? T('settingsGalaxy') : o.value === 'window' ? T('settingsWindow') : o.textContent;
    doc.querySelectorAll<HTMLElement>('[data-settings-segmented="newSessionViewSelect"] [data-value]').forEach((b) => { b.textContent = b.dataset.value === 'sky' ? T('settingsGalaxy') : T('settingsWindow'); });
    if (!riga || riga.nextElementSibling?.matches('[data-gx-impo]')) return;
    doc.querySelector('[data-gx-impo]')?.remove();
    const imp = leggiImpostazioniGalaxy(storage); const box = doc.createElement('div'); box.className = 'gx-impo'; box.dataset.gxImpo = '';
    const titolo = doc.createElement('span'); titolo.className = 'gx-impo-tit'; titolo.id = 'gxImpoAspetto'; titolo.textContent = T('settingsLook');
    const gruppo = doc.createElement('div'); gruppo.className = 'settings-segmented'; gruppo.setAttribute('role', 'radiogroup'); gruppo.setAttribute('aria-labelledby', 'gxImpoAspetto');
    const bottoni = ASPETTI.map((a) => {
      const b = doc.createElement('button'); b.type = 'button'; b.className = 'settings-segmented__option'; b.setAttribute('role', 'radio'); b.dataset.value = a; b.textContent = T(ASPETTO_CHIAVE[a]);
      b.setAttribute('aria-checked', String(imp.aspetto === a)); b.tabIndex = imp.aspetto === a ? 0 : -1;
      b.addEventListener('click', () => { salvaImpostazioniGalaxy(storage, { ...leggiImpostazioniGalaxy(storage), aspetto: a }); bottoni.forEach((x) => { const su = x === b; x.setAttribute('aria-checked', String(su)); x.tabIndex = su ? 0 : -1; }); schermata.ridisegna(true); });
      return b;
    });
    gruppo.addEventListener('keydown', (e) => { const passo = ({ ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 } as Record<string, number>)[e.key]; if (!passo) return; const i = bottoni.indexOf(doc.activeElement as HTMLButtonElement); if (i < 0) return; e.preventDefault(); const p = bottoni[(i + passo + bottoni.length) % bottoni.length]!; p.focus(); p.click(); });
    gruppo.append(...bottoni);
    /* L8: la scelta di Automatico si vede (forma: «Automatico: Minimal su questo PC»); prima della sonda, quando si sceglie */
    const nota = doc.createElement('small'); nota.dataset.gxAutomatico = imp.automatico?.disegno ?? '';
    nota.textContent = T(imp.automatico ? (imp.automatico.disegno === 'minimal' ? 'lookAutoMinimal' : 'lookAutoRich') : 'lookHint');
    const op = doc.createElement('fieldset'); op.className = 'gx-impo-op'; const leg = doc.createElement('legend'); leg.textContent = T('settingsOptions'); op.append(leg);
    /* G8 (giudice v3287): ogni opzione è una riga di Impostazioni come le altre (talos-setting + talos-switch, components/aggiornamenti.js:159), mai una casella nativa */
    for (const k of OPZIONI) {
      const riga1 = doc.createElement('div'); riga1.className = 'talos-setting'; riga1.dataset.c = 'SettingRow';
      const c = doc.createElement('input'); c.type = 'checkbox'; c.className = 'talos-switch'; c.dataset.c = 'Switch'; c.setAttribute('role', 'switch'); c.id = `gxOpzione${k}`; c.checked = imp.opzioni[k]; c.dataset.gxOpzione = k;
      const testo = doc.createElement('div'); const l = doc.createElement('label'); l.className = 'talos-setting__label'; l.htmlFor = c.id; l.textContent = T(OPZIONE_CHIAVE[k] ?? k);
      const s = doc.createElement('p'); s.className = 'talos-setting__help'; s.textContent = T(`${OPZIONE_CHIAVE[k] ?? k}Hint`); testo.append(l, s);
      c.addEventListener('change', () => { const ora = leggiImpostazioniGalaxy(storage); salvaImpostazioniGalaxy(storage, { ...ora, opzioni: { ...ora.opzioni, [k]: c.checked } }); schermata.ridisegna(true); });
      riga1.append(testo, c); op.append(riga1);
    }
    box.append(titolo, gruppo, nota, op); riga.after(box); scatola = box;
  };

  let aperta = false;
  return {
    schermata, sezione,
    vista(view) {
      if (smontata) return; if (view !== 'galaxy') prima = view;
      const su = view === 'galaxy'; if (su) voce.setAttribute('aria-current', 'page'); else voce.removeAttribute('aria-current');
      if (su && !aperta) { aperta = true; schermata.mostra(); } else if (!su && aperta) { aperta = false; schermata.nascondi(); }
      /* la pagina delle Impostazioni si disegna dopo setView (e di nuovo al cambio di sezione): la riga si cerca ancora per un secondo */
      if (view === 'settings') { const w = doc.defaultView ?? globalThis; w.requestAnimationFrame(() => impostazioni()); for (const ms of [250, 1000]) w.setTimeout(() => impostazioni(), ms); }
    },
    aggiorna() { if (smontata) return; schermata.aggiorna(); scriviVoce(); metti(); },
    apri() { if (!smontata) setView('galaxy'); },
    impostazioni,
    smonta() {
      if (smontata) return; smontata = true; const eraAperta = aperta; aperta = false;
      schermata.chiudi(); osservatore?.disconnect();
      voce.remove(); sezione.remove(); scatola?.remove(); scatola = null;
      const i = views.indexOf(sezione); if (i >= 0) views.splice(i, 1);
      if (eraAperta) setView(prima);
    },
  };
}
