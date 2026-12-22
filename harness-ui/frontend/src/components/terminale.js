/*
 * Le schede del Terminale (B1, K-G — 06/09): la barra `.talos-terminal__tabs` e il piede
 * `.talos-terminal__foot` del mockup, «a partire dai dati». Il corpo (dove vive xterm.js) NON è
 * di questo componente: chi lo monta decide cosa ci va.
 *
 *   <div class="talos-terminal__tabs talos-schede" role="tablist">
 *     <button class="talos-terminal__tab talos-schede__tab" role="tab" aria-selected="true"><span class="talos-dot talos-dot--live"></span>agente · giro 7</button>
 *     <button class="talos-terminal__tab talos-schede__tab" role="tab" aria-selected="false"><span class="talos-dot talos-dot--success"></span>tu · PowerShell</button>
 *     <button class="talos-terminal__tab talos-schede__tab" role="tab" aria-selected="false"><svg class="i i--sm"><use href="#i-plus"/></svg>Nuovo</button>
 *     <span class="talos-grow"></span>
 *     <span class="talos-badge talos-badge--success talos-badge--sm">Isolato · sandbox locale</span>
 *     <span class="talos-badge talos-badge--sm">harness-ui/</span>
 *   </div>
 *   <div class="talos-terminal__foot"><span>Lanciato dall'agente al giro 7</span><span>·</span><span class="talos-mono">41 s</span><span>·</span><span>in corso</span><span class="talos-grow"></span><span>Ogni comando dichiara chi l'ha lanciato e dove.</span></div>
 *
 * Ricerca fatta prima di scrivere (letta il 06/09/2026): clic seleziona, clic centrale o
 * Ctrl/⌘+clic chiude, menu contestuale
 * «Chiudi · Chiudi le altre · Chiudi tutte», rinomina (il nome della shell resta finché la persona
 * non ne sceglie uno), alla chiusura il fuoco passa alla vicina che prende il posto
 * (`next[index] ?? next[index-1]`), Ctrl+` mostra il terminale e Ctrl+Shift+` ne apre uno nuovo.
 * In più rispetto a quello stato dell'arte: tastiera dentro la lista (WAI-ARIA tabs: frecce, Home/End, Canc chiude,
 * F2 rinomina), e ogni scheda dichiara dove sta e chi l'ha aperta (piede).
 *
 * ⭐ 17/09/2026, BC-63 — la MECCANICA delle linguette (giro di disegno, roving tabindex, tastiera,
 *   menu contestuale, scorrimento) è uscita da qui ed è finita in `schede.js`, che adesso usano sia
 *   questo file sia la Revisione. Qui resta solo ciò che è del Terminale: il pallino di stato, la
 *   «×» disegnata dal CSS, la rinomina dal vivo, il «+ Nuovo», i badge e il piede. Il DOM prodotto
 *   è lo STESSO di prima, più la classe condivisa `talos-schede__tab` sulle linguette.
 */

import { t } from './lingua.js';
import { accorciaPercorso, cicla, creaMenuContestuale, apriMenuContestuale, creaSchede, nomeSchedaValido, prossimaAttivaDopoChiusura } from './schede.js';

/* Gli aiuti che stavano qui e ora vivono in `schede.js`: si ri-esportano perché i chiamanti (e le
   prove) li importano da questo modulo da settembre, e una rinomina di percorso non è la cura di
   BC-63 — sarebbe solo un diff più grande su file che non c'entrano. */
export { accorciaPercorso, cicla, creaMenuContestuale, apriMenuContestuale, nomeSchedaValido, prossimaAttivaDopoChiusura };

export const ZONA_CHIUSURA_PX = 26; // la larghezza della «×» disegnata dal CSS in coda alla scheda
export const SCHEDE_MASSIME = 8; // stesso tetto di `SCHEDE_MASSIME_PER_SESSIONE` del server (conhost superstiti su Windows)

/*
 * ⛔ I VALORI di `TESTI` e di `ETICHETTA_STATO` sono CHIAVI STABILI del dizionario (`processi.terminal.…`), non frasi: `src/legacy/app.js`
 *   li importa (`TESTI_TERMINALE`, `ETICHETTA_STATO_TERMINALE`) e li passa a `tr(...)`, con gli stessi segnaposto di sempre
 *   (`{n}` per `troppeSchede`, `{giro}` per `lanciataDallAgente`). Così `tr()` li risolve nella lingua corrente, e una chiave
 *   che mancasse in una lingua ricade sull'inglese.
 */
export const TESTI = Object.freeze({
  nuovo: 'processi.terminal.new',
  nuovaScheda: 'processi.terminal.newTab',
  nuovaSchedaSenzaSessione: 'processi.terminal.newTabNoSession',
  troppeSchede: 'processi.terminal.tooManyTabs', // {n} = SCHEDE_MASSIME
  chiudi: 'processi.terminal.close',
  chiudiAltre: 'processi.terminal.closeOthers',
  chiudiTutte: 'processi.terminal.closeAll',
  rinomina: 'processi.terminal.rename',
  nessunaScheda: 'processi.terminal.noTabs',
  nota: 'processi.terminal.note',
  apertaDaTe: 'processi.terminal.openedByYou',
  /* PO-10 passo 2 (02/10/2026): le schede AGENTE, in sola lettura — il piede dice chi le ha lanciate, e che si guardano */
  lanciataDallAgente: 'processi.terminal.launchedByAgentTurn', // {giro}
  lanciataDallAgenteSenzaGiro: 'processi.terminal.launchedByAgent',
  solaLettura: 'processi.terminal.readOnly',
  schedaAgente: 'processi.terminal.agentTab',
});

/** Lo stato di una scheda → il pallino del mockup. */
export const PALLINO = Object.freeze({
  live: 'talos-dot--live',
  connesso: 'talos-dot--success',
  connessione: 'talos-dot--warning',
  attesa: '',
  disconnesso: 'talos-dot--danger',
  terminato: 'talos-dot--danger',
  /* PO-10, owner 02/10/2026: finito il giro, verde se tutti i comandi sono riusciti, rosso se almeno uno no */
  concluso: 'talos-dot--success',
  'con-errori': 'talos-dot--danger',
});

export const ETICHETTA_STATO = Object.freeze({
  live: 'processi.terminal.stateRunning',
  connesso: 'processi.terminal.stateConnected',
  connessione: 'processi.terminal.stateConnecting',
  attesa: 'processi.terminal.stateWaiting',
  disconnesso: 'processi.terminal.stateDisconnected',
  terminato: 'processi.terminal.stateShellClosed',
  concluso: 'processi.terminal.stateFinished',
  'con-errori': 'processi.terminal.stateWithErrors',
});

/** Il nome umano della shell che il server dichiara (`enforcement` di `sceltaShell`). */
export function nomeShell(enforcement, comando = '') {
  if (enforcement === 'git-bash') return 'Git Bash';
  if (enforcement === 'cmd-fallback') return 'cmd.exe';
  if (enforcement === 'posix-shell') { const base = String(comando).split(/[\\/]/).pop(); return base || 'shell'; }
  return 'shell';
}

/**
 * Il titolo di una scheda: quello scelto dalla persona, altrimenti «tu · <shell>», numerato quando
 * più schede senza nome condividono la stessa shell (lo stesso approccio adotta il nome della
 * shell finché non si rinomina).
 */
export function titoloScheda(voce, tutte = [voce]) {
  if (voce.titolo) return voce.titolo;
  /* ⭐ BUG-23 (06/10): UNA scheda «agente» per sessione — il giro CORRENTE lo dice il piede, non la linguetta. */
  if (voce.origine === 'agente') return t('processi.terminal.tabAgent');
  const shell = nomeShell(voce.shell, voce.comando);
  const omonime = tutte.filter((v) => !v.titolo && v.origine !== 'agente' && nomeShell(v.shell, v.comando) === shell);
  const posizione = omonime.indexOf(voce);
  return `${t('processi.terminal.tabYou')} · ${shell}${omonime.length > 1 && posizione > 0 ? ` ${posizione + 1}` : ''}`;
}

function svgIcona(nome, classi = 'i i--sm') {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', classi);
  const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  use.setAttribute('href', `#${nome}`);
  svg.append(use);
  return svg;
}

/**
 * ⭐⭐ BC-68, 17/09/2026 — CHE COSA SI SCRIVE IN CODA AL PIEDE, come regola con un nome.
 *
 * La regola è del 07/09 («dove c'è un dato vero, lo spazio è suo: la frase generica resta solo
 * quando non c'è un percorso da mostrare») e viveva dentro `renderizza`, cioè dentro una chiusura,
 * dove nessuna prova poteva chiamarla. La scheda di BC-68 la dava per rotta: **non lo è** — la
 * misura del 17/09 sulla app viva mostra il piede con «Nessuna scheda aperta» e l'invito, senza
 * percorso, cioè il caso in cui i due NON convivono. Ma una regola che nessuno può interrogare è
 * una regola che il prossimo giro può rompere in silenzio: esce dalla chiusura e prende la sua
 * prova (`tests/unit/terminale.test.mjs`).
 *
 * @param {{nota?:string, dettaglio?:string}} piede
 * @returns {string} la frase in coda, o stringa vuota
 */
export function codaDelPiede(piede = {}) {
  const nota = piede?.nota;
  if (typeof nota === 'string') return nota;        // chi passa una nota comanda, anche se è vuota
  return piede?.dettaglio ? '' : t(TESTI.nota);     // niente percorso ⇒ la spiegazione ha senso
}

/**
 * @param {HTMLElement} pane `.talos-terminal`
 * @param {object} opzioni
 * @param {{seleziona:Function, nuova:Function, chiudi:Function, chiudiAltre?:Function, chiudiTutte?:Function, rinomina:Function}} opzioni.azioni
 */
export function creaSchedeTerminale(pane, { azioni = {}, root = document.body } = {}) {
  const tabs = pane.querySelector('.talos-terminal__tabs');
  const foot = pane.querySelector('.talos-terminal__foot');
  let stato = { schede: [], attiva: null, puoAprire: true, motivoNoNuova: '', badges: [], piede: null, kaliAttiva: false };
  let inRinomina = null;

  const schede = creaSchede(tabs, {
    root,
    chiave: 'terminaleId',
    classe: 'talos-terminal__tab talos-schede__tab',
    idMenu: 'menuSchedaTerminale',
    chiudibile: true,
    rinominabile: true,
    identifica: (voce) => voce.terminalId,
    /* BC-68, 17/09: il corpo del terminale è il pannello che la linguetta governa (uno solo,
       riusato: `aria-labelledby` segue la scheda scelta). */
    controlla: () => 'pannelloSchedaTerminale',
    etichetta: (voce, tutte) => titoloScheda(voce, tutte),
    suggerimento: (voce, indice, tutte) => [`${indice + 1}. ${titoloScheda(voce, tutte)}`, voce.cartella].filter(Boolean).join(' — '),
    inerte: (voce) => inRinomina === voce.terminalId,
    contenuto: disegnaLinguetta,
    coda: disegnaCoda,
    suClick: (voce, e, b) => {
      // la «×» è un ::after in CSS (la struttura resta quella del mockup): un clic nella zona destra della scheda chiude
      const sullaX = e.clientX > 0 && e.clientX >= b.getBoundingClientRect().right - ZONA_CHIUSURA_PX;
      if (sullaX) { azioni.chiudi?.(voce.terminalId); return true; }
      return false;
    },
    suDoppioClick: (voce) => avviaRinomina(voce),
    /* ⛔ PO-10, owner 02/10/2026: una scheda agente si chiude soltanto — «agente · giro N» dice da dove vengono i comandi */
    vociMenu: (voce) => [
      ...(voce.origine === 'agente' ? [] : [[t(TESTI.rinomina), () => avviaRinomina(voce), true]]),
      [t(TESTI.chiudi), () => azioni.chiudi?.(voce.terminalId), true],
      [t(TESTI.chiudiAltre), () => azioni.chiudiAltre?.(voce.terminalId), stato.schede.length > 1],
      [t(TESTI.chiudiTutte), () => azioni.chiudiTutte?.(), stato.schede.length > 0],
    ],
    azioni: {
      seleziona: (id) => azioni.seleziona?.(id),
      chiudi: (id) => azioni.chiudi?.(id),
      tastieraSospesa: () => Boolean(inRinomina),
    },
  });

  function avviaRinomina(voce) {
    if (voce?.origine === 'agente') return; // doppio clic e F2 passano da qui: la scheda agente non si rinomina
    inRinomina = voce.terminalId;
    renderizza();
    const input = tabs.querySelector('.talos-terminal__rinomina');
    if (input) { input.focus(); input.select(); }
  }

  function chiudiRinomina(salva) {
    const input = tabs.querySelector('.talos-terminal__rinomina');
    const id = inRinomina; inRinomina = null;
    if (salva && input && id && nomeSchedaValido(input.value)) azioni.rinomina?.(id, input.value.trim());
    renderizza();
    if (id) schede.bottoneDi(id)?.focus();
  }

  function disegnaLinguetta(b, voce) {
    const titolo = titoloScheda(voce, stato.schede);
    const dot = document.createElement('span');
    dot.className = `talos-dot ${PALLINO[voce.stato] ?? ''}`.trim();
    b.append(dot);
    /* PO-10: la scheda agente si riconosce prima di leggerne il titolo — l'icona dello sprite, come Hermes distingue le
       sue (`right-sidebar/terminal/rail.tsx:144-145`, icona «agent» sulle schede `kind === 'agent'`) */
    if (voce.origine === 'agente') {
      b.dataset.origine = 'agente';
      b.append(svgIcona('i-robot', 'i i--sm talos-terminal__tab-icona'));
      b.setAttribute('aria-description', t(TESTI.schedaAgente));
    } else {
      delete b.dataset.origine;
    }
    if (inRinomina === voce.terminalId) {
      const input = document.createElement('input');
      input.className = 'talos-input talos-terminal__rinomina';
      input.value = voce.titolo || titolo;
      input.maxLength = 40;
      input.setAttribute('aria-label', t(TESTI.rinomina));
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); chiudiRinomina(true); }
        if (e.key === 'Escape') { e.preventDefault(); chiudiRinomina(false); }
        e.stopPropagation();
      });
      input.addEventListener('blur', () => { if (inRinomina === voce.terminalId) chiudiRinomina(true); });
      input.addEventListener('click', (e) => e.stopPropagation());
      b.append(input);
      return;
    }
    b.append(document.createTextNode(titolo));
  }

  function disegnaCoda() {
    const nodi = [];
    const nuovo = document.createElement('button');
    nuovo.className = 'talos-terminal__tab talos-schede__tab talos-schede__nuova';
    /*
     * ⛔⛔ BC-68, 17/09/2026 — «+ Nuovo» NON è più `role="tab"`, e non ha più `aria-selected`.
     *   Misurato prima: con nessuna shell aperta la striscia del Terminale conteneva UNA sola cosa
     *   con `role="tab"`, ed era questo pulsante — cioè un lettore di schermo annunciava «scheda 1
     *   di 1» su una striscia senza nessuna scheda. Non è una scheda: è il comando che ne crea una,
     *   esattamente come `#browserNuovaScheda` nel Browser, che infatti non l'ha mai avuto.
     *   ⇒ Resta un `<button>` normale, raggiungibile con Tab; le frecce continuano a saltarlo,
     *   perché la tastiera di `schede.js` si muove solo fra i `[role=tab]` con l'id della scheda.
     */
    nuovo.type = 'button';
    nuovo.dataset.terminaleNuova = '';
    nuovo.append(svgIcona('i-plus'), document.createTextNode(t(TESTI.nuovo)));
    nuovo.disabled = !stato.puoAprire;
    nuovo.title = stato.puoAprire ? `${t(TESTI.nuovaScheda)} (Ctrl+Shift+\`)` : (stato.motivoNoNuova || t(TESTI.nuovaSchedaSenzaSessione));
    nuovo.setAttribute('aria-label', nuovo.title);
    nuovo.addEventListener('click', () => azioni.nuova?.());
    /* B5-UI giro 2 (16/12/2026), bozzetto B «una colonna»: la scheda «Kali» accanto alle shell. Solo se chi monta il Terminale sa
       aprire la Console (`azioni.apriKali`): niente bottoni morti. Non è `role="tab"` (non è una shell): `aria-pressed` dice se è aperta. */
    if (typeof azioni.apriKali === 'function') {
      const kali = document.createElement('button');
      kali.type = 'button';
      kali.className = `talos-terminal__tab talos-schede__tab talos-schede__kali${stato.kaliAttiva ? ' tk-scheda-kali--on' : ''}`;
      kali.dataset.terminaleKali = '';
      kali.setAttribute('aria-pressed', String(stato.kaliAttiva === true));
      kali.title = t('cyber.tab.kaliTitolo');
      const punto = document.createElement('span'); punto.className = 'talos-dot talos-dot--warning'; punto.setAttribute('aria-hidden', 'true');
      kali.append(punto, document.createTextNode(t('cyber.tab.kali')));
      kali.addEventListener('click', (e) => { if (e.isTrusted === true) azioni.apriKali(); });
      nodi.push(kali);
    }
    nodi.push(nuovo);
    const grow = document.createElement('span'); grow.className = 'talos-grow';
    nodi.push(grow);
    /* Giro 3 (bozzetto B): con Kali aperta, il modello e «Ferma tutto» stanno qui nella striscia, come nel bozzetto. */
    if (stato.kaliAttiva === true && typeof azioni.fermaKali === 'function') {
      const m = document.createElement('span');
      m.className = 'talos-badge talos-badge--sm';
      m.dataset.badge = 'kali-modello';
      m.textContent = t('cyber.barra.modello', { nome: stato.kaliModello || 'Claude' });
      const ferma = document.createElement('button');
      ferma.type = 'button';
      ferma.className = 'talos-button talos-button--danger talos-button--sm';
      ferma.dataset.azione = 'ferma-tutto';
      ferma.title = t('cyber.barra.fermaTuttoTitolo');
      ferma.textContent = t('cyber.barra.fermaTutto');
      ferma.addEventListener('click', (e) => { if (e.isTrusted === true) azioni.fermaKali(); });
      nodi.push(m, ferma);
    }
    for (const badge of stato.badges) {
      const s = document.createElement('span');
      s.className = `talos-badge${badge.tono ? ` talos-badge--${badge.tono}` : ''} talos-badge--sm`;
      s.textContent = badge.testo;
      if (badge.titolo) s.title = badge.titolo;
      if (badge.chiave) s.dataset.badge = badge.chiave;
      nodi.push(s);
    }
    return nodi;
  }

  function renderizza() {
    schede.aggiorna(stato.schede, stato.attiva);
    if (foot) {
      foot.replaceChildren();
      const p = stato.piede;
      if (p) {
        const span = (testo, classe) => { const s = document.createElement('span'); if (classe) s.className = classe; s.textContent = testo; return s; };
        foot.append(span(p.chi));
        if (p.dettaglio) { const d = span(accorciaPercorso(p.dettaglio), 'talos-mono'); d.title = p.dettaglio; foot.append(span('·'), d); }
        if (p.stato) foot.append(span('·'), span(p.stato));
        const g = document.createElement('span'); g.className = 'talos-grow';
        // ⛔ La frase generica solo quando NON c'è un percorso da mostrare: dove c'è un dato vero,
        //    lo spazio è suo. Una spiegazione che ruba posto al fatto che spiega è di troppo.
        //    ⭐ 17/09, BC-68: la regola ha un nome e una prova sua — `codaDelPiede`.
        const coda = codaDelPiede(p);
        foot.append(g, ...(coda ? [span(coda)] : []));
      }
    }
  }

  return {
    /** @param {object} nuovo {schede, attiva, puoAprire, motivoNoNuova, badges, piede} */
    aggiorna(nuovo) {
      stato = { ...stato, ...nuovo };
      if (inRinomina && !stato.schede.some((v) => v.terminalId === inRinomina)) inRinomina = null;
      renderizza();
    },
    fuocoSullaAttiva() { schede.fuocoSullaAttiva(); },
    chiudiMenu: schede.chiudiMenu,
    get stato() { return stato; },
  };
}
