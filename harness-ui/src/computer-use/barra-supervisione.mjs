import { setTimeout as attendi } from 'node:timers/promises';
import { richiediHud } from './preparazione-guscio.mjs';
import { eUnoStop } from './esito-oggettivo.mjs';
import { preventivoStandard } from './riscontro-compito.mjs';
import { creaRecupero, eUnaPausa } from './recupero.mjs';
import { creaPassaggio } from './passaggio-controllo.mjs';
import { dollariDaUsage, sommaDollari } from '../kernel/costo-in-dollari.mjs';

const errore = status => Object.assign(Error('Computer use control unavailable'), { status });
const valido = r => r && [r.x,r.y,r.w,r.h].every(Number.isFinite) && r.w > 0 && r.h > 0;
const punto = p => p && Number.isFinite(p.x) && Number.isFinite(p.y);
const breve = s => typeof s === 'string' ? s.slice(0, 120) : null;
const guida = ['correct','recheck','extendTime','closeBlocked'];
const azioni = new Set([...guida,'pause','resume','take','move','steps','submit','stop','return','resumeHandoff','sendAnswer']);
// P11: le sole risposte della carta d'invio. «Annulla tutto» e «Faccio io» non diventano mai un sì (AZIONI_CARTA della porta d'invio).
const RISPOSTE_INVIO = new Set(['send','deny','cancelAll','take']);
export const azioneHud = azione => azioni.has(azione);

function misura(r) {
  const eta = Date.now() - r?.at;
  return r?.ok === true && Number.isSafeInteger(r.at) && eta >= 0 && eta <= 500
    && Number.isSafeInteger(r.epoch) && r.epoch >= 0 && typeof r.fuoco === 'boolean'
    && Array.isArray(r.zone) && r.zone.length === 1 && valido(r.zone[0]);
}

function sovrapposto(z, p) {
  if (!punto(p)) return true;
  if (valido(p)) return p.x < z.x + z.w && p.x + p.w > z.x && p.y < z.y + z.h && p.y + p.h > z.y;
  return p.x >= z.x && p.x < z.x + z.w && p.y >= z.y && p.y < z.y + z.h;
}

// Solo dati pubblicabili. Niente albero, screenshot, valori dei campi,
// contenuto della coda o titolo della finestra sul canale del guscio.
export function creaHud({ ids, richiedi = richiediHud, scaduto = () => false, accoda, ferma,
  pubblica = () => {}, locale = false, nuovaRevisione, proc = process, privateHandoff = false, liveSteering = false, paymentReceipt = false,
  sendReview = false, alwaysConfirmSend = true }) {
  const inizio = Date.now();
  const lavoro = privateHandoff ? 'working' : 'active';
  const s = { ...ids, version: 1, phase: lavoro, step: 0, totalSteps: null, modelCost: locale ? 0 : null,
    ...(privateHandoff && { locale, capture: true, microphone: false }),
    alto: false, passi: false, storia: [], finestra: null };
  let letto, attivo = false, chiuso = false, guasto = false, timer, occupato = false;
  let porte = {};
  const visti = new Set();
  let interruzione = new AbortController();
  const costi = [];
  function consumo(usage) {
    if (locale || chiuso) return;
    costi.push(dollariDaUsage(usage));
    s.modelCost = sommaDollari(costi);
    s.currency = 'USD';
  }
  function fuoco(m) {
    if (!attivo || chiuso || m?.tipo !== 'cu-hud-fuoco' || m.version !== 1
      || m.sessionId !== s.sessionId || m.runId !== s.runId || m.toolCallId !== s.toolCallId) return;
    // Il fuoco della carta è atteso. L'input resta sospeso fino al rilascio
    // e alla successiva lettura della finestra del compito.
    if (s.payment?.status === 'requested' || s.send?.status === 'requested') return;
    interruzione.abort();
    invalida();
  }
  proc.on('message', fuoco);
  const tempo = () => recupero ? recupero.tempo() : Date.now() - inizio;
  const vivo = () => !chiuso && !guasto && !scaduto();
  const avanza = () => { s.revision = nuovaRevisione?.() ?? s.revision + 1; };
  const recupero = privateHandoff && liveSteering ? creaRecupero({ s, porte: () => porte, vivo, cambia() {
    interruzione.abort();
    invalida();
    avanza();
    pubblica('stato', { ...ids, revision: s.revision, phase: s.phase, issue: s.issue,
      checked: s.checked, verified: s.verified, capture: s.capture, microphone: false });
    if (s.issue && !s.checked) pubblica('pausa', { ...ids, revision: s.revision, motivo: s.issue, outcome: 'paused' });
    queueMicrotask(() => { void aggiorna(); });
  } }) : null;
  const passaggio = privateHandoff ? creaPassaggio({ stato: s, vivo, cambia() {
    interruzione.abort();
    invalida();
    recupero?.passaggio();
    avanza();
    pubblica('stato', { ...ids, revision: s.revision, phase: s.phase, reason: s.reason,
      capture: s.capture, microphone: false, error: s.error });
    void aggiorna();
  } }) : null;
  const istantanea = () => structuredClone({ ...s, elapsedMs: tempo(),
    ...(s.payment && s.phase === lavoro && { phase:'payment',espansa:true, capture:s.payment.status !== 'requested' }),
    ...(s.send && !s.payment && s.phase === lavoro && { phase:'send',espansa:true }) });
  // P11. La carta d'invio sullo schermo della persona. Solo con l'interruttore (spento di serie). Il gettone resta nella porta:
  // qui arriva solo la carta pubblica. La risposta passa SOLO da `comanda` (rotta `control`: cookie di sessione, stessa origine)
  // e vale solo per QUESTA carta: requestId, revision e fingerprint uguali, una volta, prima del tetto. Altrimenti null.
  let invio = null;
  const risposteInvio = new Set();
  function chiudiInvio(esito, togli = true) {
    const x = invio;
    if (!x) return;
    invio = null;
    clearTimeout(x.timer);
    risposteInvio.add(x.requestId);
    if (togli && s.send) { delete s.send; delete s.requestId; avanza(); void aggiorna(); }
    x.risolvi(esito);
  }
  function mostraInvio(dati, { tettoMs = 120000 } = {}) {
    if (sendReview !== true || chiuso || !vivo() || !dati || typeof dati !== 'object' || s.payment) return null;
    const c = dati.send;
    chiudiInvio(null, false);
    if (c?.status === 'cancelled' && c.reason === 'hidden') {
      s.send = { status:'cancelled', reason:'hidden', why: typeof c.why === 'string' ? c.why.slice(0, 20) : 'unreadable' };
      delete s.requestId;
      avanza();
      void aggiorna();
      return null;
    }
    if (!c || c.status !== 'requested' || typeof c.requestId !== 'string' || !c.requestId || c.requestId.length > 256
      || c.requestId !== dati.requestId || risposteInvio.has(c.requestId) || !Number.isSafeInteger(c.revision)
      || !/^[0-9a-f]{64}$/u.test(c.fingerprint ?? '') || 'approvalToken' in c) return null;
    s.send = structuredClone(c);
    s.requestId = c.requestId;
    s.app = breve(dati.app) ?? s.app;
    avanza();
    return new Promise(risolvi => {
      invio = { requestId: c.requestId, revision: c.revision, fingerprint: c.fingerprint, risolvi,
        timer: setTimeout(() => { if (invio?.requestId === c.requestId) chiudiInvio(null); }, Number.isFinite(tettoMs) && tettoMs > 0 ? tettoMs : 120000) };
      invio.timer.unref?.();
      void aggiorna();
    });
  }
  function mostraPagamento(status, payment, domanda) {
    if (!paymentReceipt || chiuso) return;
    if (status === 'requested') {
      s.requestId = domanda.requestId;
      s.revision = domanda.revision;
      s.payment = { ...payment,revision:s.revision,status };
      letto = null;
    } else {
      if (!s.payment) return;
      delete s.requestId;
      avanza();
      if (status) s.payment.status = status;
      else delete s.payment;
    }
    pubblica('stato',{ ...ids,revision:s.revision,phase:istantanea().phase,requestId:s.requestId,paymentStatus:status });
    void aggiorna();
  }
  function rifiuta() {
    if (guasto || chiuso) return false;
    guasto = true;
    pubblica('prova', { ...ids, source: 'overlay', outcome: 'blocked' });
    porte.perdiFreno?.();
    return false;
  }
  async function interroga(azione) {
    if (!vivo()) return null;
    try {
      const r = await richiedi(azione, azione === 'stato' ? istantanea() : {});
      if (vivo() && misura(r)) return r;
    } catch { /* canale perso */ }
    rifiuta();
    return null;
  }
  async function aggiorna() {
    if (!attivo || !vivo()) return;
    await interroga('stato');
  }
  function invalida() {
    letto = null;
    porte.invalida?.();
  }
  async function osserva(v, totale) {
    if (!vivo()) throw errore(503);
    if (attivo && passaggio?.privato()) return [];
    if (recupero && s.phase !== lavoro) return letto?.zone ?? [];
    if (Number.isSafeInteger(totale) && totale > 0) s.totalSteps = totale;
    s.app = breve(v.app);
    s.origin = breve(recupero && v.browser ? v.origineFresca : v.dominio);
    if (recupero && s.standard) s.quote = preventivoStandard(v,porte.obiettivo());
    s.finestra = valido(v.finestra) ? v.finestra : null;
    attivo = true;
    const r = await interroga('stato');
    if (!r) throw errore(503);
    if (letto && !uguale(r, letto)) invalida();
    letto = r;
    if (!timer) {
      let inCorso = false;
      timer = setInterval(async () => {
        if (inCorso || chiuso || guasto) return;
        inCorso = true;
        try { await aggiorna(); } finally { inCorso = false; }
      }, 500);
      timer.unref?.();
    }
    return r.zone;
  }
  const uguale = (r,b) => r.epoch === b.epoch && ['x','y','w','h'].every(k => r.zone[0][k] === b.zone[0][k]);
  async function primaDiCatturare() {
    if (!attivo || s.payment?.status === 'requested' || (recupero && !recupero.disponibile())) return false;
    const r = await interroga('misura');
    if (!r || !letto || s.phase !== lavoro) return false;
    if (r.fuoco || !uguale(r, letto)) { invalida(); return false; }
    return true;
  }
  async function primaDiInviare(nome, args, target) {
    if (s.payment && s.payment.status !== 'intended') return false;
    if ((recupero && !recupero.disponibile()) || !vivo() || interruzione.signal.aborted || s.phase !== lavoro || !letto) return false;
    const r = await interroga('misura');
    if (!r || !letto || s.phase !== lavoro || !vivo()) return false;
    if (r.fuoco !== false || !uguale(r, letto)) { invalida(); return false; }
    if (['click','scroll'].includes(nome) && sovrapposto(r.zone[0], target)) return false;
    return true;
  }
  // Nessun intervallo di grazia. La prima lettura dopo il rilascio
  // ricostruisce il piano, compresi i consensi puntuali.
  async function attesa(fermato) {
    if (!attivo) await osserva({});
    while (vivo() && !fermato()) {
      const r = await interroga('misura');
      if (!r) return false;
      if (recupero?.bloccato()) return false;
      if (!r.fuoco && !occupato) recupero?.ripianifica();
      if (!r.fuoco && s.phase === lavoro && (!recupero || (!occupato && recupero.disponibile()))) {
        if (letto && !uguale(r,letto)) invalida();
        if (interruzione.signal.aborted) interruzione = new AbortController();
        letto = r;
        return true;
      }
      if (letto) invalida();
      await attendi(80);
    }
    return false;
  }
  function evento(nome, d) {
    if (recupero && nome === 'talos.computer-use-passo' && d.fase === 'esito' && d.dispatch === 'verified') s.verified++;
    if (passaggio?.privato() || (recupero && s.phase !== lavoro)) return;
    if (nome === 'talos.computer-use-passo' && d.fase === 'annuncio') {
      if (recupero) s.delivered = false;
      s.step = d.n;
      s.tipo = breve(d.tipo);
      s.target = breve(d.bersaglio?.nome);
      s.storia = [...s.storia.slice(-19), { elapsedMs: tempo(), tipo: s.tipo, target: s.target }];
    } else if (nome === 'talos.computer-use-annuncio' && punto(d.punto)) {
      s.punto = { x: d.punto.x, y: d.punto.y };
      s.bersaglio = valido(d.bersaglio) ? d.bersaglio : null;
      s.t0 = d.t0; s.durata = d.durata;
    } else if (nome === 'talos.computer-use-pausa' && d.motivo === 'mano-della-persona') s.phase = 'taken';
    else return;
    void aggiorna();
  }
  async function comanda(b) {
    let { action } = b;
    const { commandId, payload } = b;
    const testo = action === 'submit' || action === 'correct';
    const risposta = action === 'sendAnswer';
    if (Object.keys(b).length !== 7 || !azioni.has(action) || !payload || typeof payload !== 'object' || Array.isArray(payload)
      || typeof commandId !== 'string' || !commandId || commandId.length > 256 || !Number.isSafeInteger(b.expectedRevision)
      || Object.keys(payload).length !== (testo ? 1 : risposta ? 4 : 0)) throw errore(400);
    if (risposta && (!RISPOSTE_INVIO.has(payload.action) || typeof payload.requestId !== 'string'
      || !Number.isSafeInteger(payload.revision) || typeof payload.fingerprint !== 'string')) throw errore(400);
    if (testo && (typeof payload.text !== 'string' || !payload.text.trim() || payload.text.length > 180
      || /[\x00-\x1f]/u.test(payload.text))) throw errore(400);
    if (!recupero && guida.includes(action)) throw errore(409);
    if (recupero && testo) {
      const t = payload.text.trim();
      action = eUnoStop(t) || /^(?:fermati|ferma|stop|annulla|basta|cancel)\b/iu.test(t) ? 'stop'
        : eUnaPausa(t) ? 'pause' : 'correct';
    }
    if (s.payment && s.phase === lavoro && action !== 'stop') throw errore(409);
    // P11: con la carta d'invio aperta si risponde alla carta o si ferma; nient'altro.
    if (s.send?.status === 'requested' && !['sendAnswer','stop'].includes(action)) throw errore(409);
    if (risposta && (!invio || s.send?.status !== 'requested' || s.phase !== lavoro || risposteInvio.has(payload.requestId)
      || payload.requestId !== invio.requestId || payload.revision !== invio.revision || payload.fingerprint !== invio.fingerprint)) throw errore(409);
    if (chiuso || !attivo || s.sessionId !== b.sessionId || s.toolCallId !== b.toolCallId || s.runId !== b.runId
      || visti.has(commandId) || (action !== 'stop' && (!vivo() || occupato || s.revision !== b.expectedRevision))) throw errore(409);
    if (!recupero && ((action === 'resume' && s.phase !== 'paused') || (action === 'pause' && s.phase !== lavoro))) throw errore(409);
    if (!passaggio && ['return','resumeHandoff'].includes(action)) throw errore(409);
    if (passaggio?.privato() && !['return','resumeHandoff','stop'].includes(action)
      && !(action === 'take' && s.phase === 'review')) throw errore(409);
    visti.add(commandId);
    occupato = true;
    let accettata;
    const traccia = status => pubblica('comando', { ...ids, revision: accettata ?? s.revision, action, commandId, status });
    try {
      if (risposta) {
        chiudiInvio({ action: payload.action, requestId: payload.requestId, revision: payload.revision, fingerprint: payload.fingerprint });
      } else if (action === 'stop') {
        if (!ferma?.(s.sessionId)) throw errore(409);
        chiudiInvio(null);
        recupero?.chiudi();
        interruzione.abort();
        passaggio?.chiudi();
      } else if (recupero && (guida.includes(action) || ['pause','resume'].includes(action))) {
        accettata = await recupero.comanda(action,payload.text?.trim(),commandId) ?? s.revision;
        traccia('accepted');
      } else if (passaggio && ['take','return','resumeHandoff'].includes(action)) {
        if (action === 'take') porte.prendiControllo('barra');
        if (action === 'return') await passaggio.restituisciControllo();
        if (action === 'resumeHandoff') await passaggio.confermaRipresa();
      } else {
        if (action === 'submit') {
          const esito = accoda?.(s.sessionId, payload.text.trim());
          if (!esito || 'erroreAvvio' in esito) throw errore(409);
        }
        if (action === 'move') s.alto = !s.alto;
        if (action === 'steps') s.passi = !s.passi;
        if (action === 'pause') s.phase = 'paused';
        if (action === 'resume') s.phase = lavoro;
        if (action === 'take') { s.phase = 'taken'; porte.prendiControllo('barra'); }
        invalida();
        avanza();
        await aggiorna();
      }
      traccia('applied');
      return { status: 'applied', commandId, revision: accettata ?? s.revision };
    } catch (e) { traccia('rejected'); throw e; }
    finally { occupato = false; }
  }
  function chiudi() {
    if (chiuso) return;
    chiuso = true;
    chiudiInvio(null, false);
    recupero?.chiudi();
    passaggio?.chiudi();
    interruzione.abort();
    proc.off('message', fuoco);
    clearInterval(timer);
    void richiedi('chiudi', {}).catch(() => {});
  }
  return { collega(p) { porte = p; }, osserva, primaDiInviare, primaDiCatturare, attesa, evento, comanda, chiudi,
    consumo, passaggio, recupero, paymentReceipt: paymentReceipt && !!recupero, mostraPagamento, mostraInvio,
    // P08-b: l'interruttore della revisione degli invii (spento di serie) e la protezione sempre accesa salvo il gesto della persona
    revisioneInvii: sendReview === true,
    impostazioniInvio: () => Object.freeze({ sendReview: sendReview === true, alwaysConfirmSend: alwaysConfirmSend !== false }), segnale: () => interruzione.signal,
    restituisci() { if (passaggio) return; s.phase = 'active'; invalida(); void aggiorna(); },
    istantanea: () => attivo && vivo() ? istantanea() : null };
}
