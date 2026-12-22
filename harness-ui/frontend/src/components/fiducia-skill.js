/*
 * Riga 117, B3 (16/12/2026; REV-B 3) — la carta in chat per le skill del progetto «da approvare». In una cartella già fidata (prima
 *   dell'aggiornamento, o per eredità dal genitore) una skill nuova o cambiata non si offre al modello finché la persona non la fida:
 *   prima stava solo in Estensioni, in silenzio. Ora la chat lo chiede UNA volta per conversazione, coi pezzi che esistono già (regola
 *   «mai inventare UI»): la carta di permesso della chat (`creaApprovazione`, come la carta della cartella in `fiducia-cartella.js`),
 *   senza «Per questa sessione», col «Sì» che fida le skill una per una dalla rotta della riga di Estensioni (l'impronta la rilegge il
 *   server dal disco) e «Non ora» che non scrive niente: restano «da approvare» in Estensioni, col loro sì.
 * Tetto di interruzioni (regola 17): al massimo 1 carta per conversazione; 0 se sono tutte fidate; 0 finché la cartella non è fidata o
 *   la sua domanda è in sospeso (il sì sulla cartella fissa già le skill: `fidaSkillDellaCartella`); 0 sul telefono e durante il rigioco.
 * Hermes carica le skill del progetto solo dalle radici fidate (`agent/skill_utils.py:509-511`, «a prompt-injection vector if
 *   auto-sourced from any clone»); Gemini CLI le spegne finché la cartella non è fidata (`packages/core/src/skills/skillManager.ts:82-86`).
 */
import { t, tn } from './lingua.js';
import { creaApprovazione, segnaEsitoApprovazione } from './conversazione.js';

/** Le skill «da approvare» dall'elenco di `GET /api/v1/sessions/:id/skills` (`fidato: false`). */
export function skillDaApprovare(dati) {
  return Array.isArray(dati?.skills) ? dati.skills.filter((s) => s && typeof s.id === 'string' && s.fidato === false) : [];
}

/**
 * La carta. `salva(skills)` fida le skill (una richiesta per skill) e torna una promessa: se fallisce, l'errore resta nella carta e i
 * pulsanti si riaccendono. `risposta`: true col «Sì» salvato, false con «Non ora».
 */
export function creaCartaFiduciaSkill(doc, { skills = [], salva } = {}) {
  const n = skills.length;
  const { scheda, pulsanti } = creaApprovazione({
    badge: tn('chat.skillTrust.titleOne', 'chat.skillTrust.titleMany', n),
    bersaglio: skills.map((s) => (typeof s.name === 'string' && s.name ? s.name : s.id)).join(', '),
    perche: t('chat.skillTrust.plain'),
    nota: tn('chat.skillTrust.noHintOne', 'chat.skillTrust.noHintMany', n),
  }, { document: doc });
  scheda.dataset.fiduciaSkill = '';
  /* Giro 3 (giudice R2): ogni skill si apre sul testo che andrà al modello (la grammatica «Dettagli» della nota di sistema e il
     blocco di codice della carta), col taglio detto, gli strumenti che chiede (mostrati, non applicati) e l'ombra su una skill di TALOS. */
  const piede = scheda.querySelector('.talos-approval__foot');
  for (const s of skills) aggiungiTestoSkill(doc, piede, s);
  const { unaVolta: si, sessione, nega: no } = pulsanti;
  sessione.remove();
  si.textContent = tn('chat.skillTrust.yesOne', 'chat.skillTrust.yesMany', n); si.dataset.fiduciaSkillSi = '';
  no.textContent = t('chat.skillTrust.no'); no.dataset.fiduciaSkillNo = '';
  let errore = null;
  let finita = false;
  const risposta = new Promise((risolvi) => {
    const rispondi = async (fida) => {
      if (finita) return;
      si.disabled = true; no.disabled = true;
      errore?.remove(); errore = null;
      if (fida) {
        try {
          await salva?.(skills);
        } catch (e) {
          if ((e?.code ?? e?.codice) === 'SKILL_CHANGED') {
            /* Il sì valeva per quello che la carta mostrava: il disco è cambiato, niente fiducia e una carta nuova. */
            finita = true;
            scheda.querySelector('.talos-approval__foot')?.remove();
            const nota = doc.createElement('p');
            nota.className = 'talos-approval__motivo talos-approval__esito';
            nota.textContent = t('chat.skillTrust.changed');
            scheda.append(nota);
            risolvi('cambiata');
            return;
          }
          errore = doc.createElement('p');
          errore.className = 'talos-approval__motivo talos-fiducia__errore';
          errore.textContent = t('chat.skillTrust.saveFailed', { errore: e?.messaggio ?? e?.message ?? '' });
          errore.setAttribute('role', 'alert');
          scheda.append(errore);
          si.disabled = false; no.disabled = false;
          return;
        }
      }
      finita = true;
      segnaEsitoApprovazione(scheda, { approvato: fida }, { document: doc });
      risolvi(fida);
    };
    si.addEventListener('click', () => { void rispondi(true); });
    no.addEventListener('click', () => { void rispondi(false); });
  });
  return { scheda, risposta };
}

function aggiungiTestoSkill(doc, piede, s) {
  const apri = doc.createElement('details');
  apri.className = 'talos-system-note__tecnico';
  const titolo = doc.createElement('summary');
  const nome = typeof s.name === 'string' && s.name ? s.name : s.id;
  titolo.textContent = typeof s.percorso === 'string' && s.percorso ? `${nome} · ${s.percorso}` : nome;
  apri.append(titolo);
  const riga = (testo) => { const p = doc.createElement('p'); p.className = 'talos-approval__motivo'; p.textContent = testo; apri.append(p); };
  if (typeof s.testo === 'string') {
    const pre = doc.createElement('pre');
    pre.className = 'talos-approval__codice';
    pre.textContent = `${typeof s.description === 'string' ? s.description : ''}\n\n${s.testo}`;
    apri.append(pre);
    if (Number.isFinite(s.testoTotale) && s.testoTotale > s.testo.length) riga(t('chat.skillTrust.cut', { mostrati: s.testo.length, totali: s.testoTotale }));
  }
  if (typeof s.strumentiChiesti === 'string' && s.strumentiChiesti) riga(t('chat.skillTrust.tools', { strumenti: s.strumentiChiesti }));
  if (s.copreIntegrata === true) riga(t('chat.skillTrust.shadowsBuiltIn', { nome }));
  piede?.before(apri);
}

/** La carta serve? Solo per la conversazione aperta, a cartella fidata e senza la sua domanda in sospeso, mai due volte. */
export function serveLaCartaSkill(fiducia, { sessioneAperta = null, chieste = new Set(), telefono = false, cartaCartellaAperta = false } = {}) {
  return !telefono && Boolean(sessioneAperta) && fiducia?.sessionId === sessioneAperta && fiducia.cartellaNonFidata !== true
    && fiducia.fiduciaDaChiedere !== true && !cartaCartellaAperta && !chieste.has(sessioneAperta);
}

/**
 * La domanda di una conversazione aperta, fuori da app.js perché si possa provare: `leggi(sessionId)` torna l'elenco delle skill,
 * `salva(sessionId, skills)` le fida, `metti(scheda)` la mette in chat, `dopoLaRisposta(sessionId, si)` ridisegna Estensioni.
 * La conversazione si prenota PRIMA della lettura (due fotografie di fila non fanno due carte); se intanto la persona ha cambiato chat
 * o è cominciato il rigioco, la prenotazione si scioglie e la carta arriva alla prossima occasione.
 */
export function creaDomandaSkill({ document: doc, leggi, salva, metti, dopoLaRisposta } = {}) {
  const chieste = new Set();
  const api = {
    async chiedi(domanda = {}) {
      const { sessionId, fiducia, telefono = false, inRigiocata = () => false, cartaCartellaAperta = false, ancoraLei = () => true } = domanda;
      if (inRigiocata()) return false;
      if (!serveLaCartaSkill(fiducia, { sessioneAperta: sessionId, chieste, telefono, cartaCartellaAperta })) return false;
      chieste.add(sessionId);
      let dati = null;
      try { dati = await leggi(sessionId); } catch { return false; } // Estensioni resta la porta: niente carta, niente nuove letture
      const daApprovare = skillDaApprovare(dati);
      if (!ancoraLei(sessionId) || inRigiocata()) { chieste.delete(sessionId); return false; }
      if (daApprovare.length === 0) return false;
      const { scheda, risposta } = creaCartaFiduciaSkill(doc, { skills: daApprovare, salva: (lista) => salva(sessionId, lista) });
      metti(scheda);
      void risposta.then((si) => {
        if (si === 'cambiata') { chieste.delete(sessionId); void api.chiedi(domanda); return; } // la carta nuova mostra il disco di adesso
        dopoLaRisposta?.(sessionId, si);
      });
      return true;
    },
  };
  return api;
}
