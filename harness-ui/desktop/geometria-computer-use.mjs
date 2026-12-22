import { schermoFisico } from './segno-finestra.mjs';

const area = (r, s) => Math.max(0, Math.min(r.x + r.w, s.fx + s.fw) - Math.max(r.x, s.fx))
  * Math.max(0, Math.min(r.y + r.h, s.fy + s.fh) - Math.max(r.y, s.fy));

// Il compito è in pixel globali. Non moltiplicare le origini DIP per la
// scala locale, il monitor precedente può avere una densità diversa.
export function calcolaGeometria(screen, task, { alto, passi, receipt, espansa, altezza = 240, phase, reason } = {}) {
  let display = screen.getPrimaryDisplay();
  if (task != null) {
    if (![task.x,task.y,task.w,task.h].every(Number.isFinite) || task.w <= 0 || task.h <= 0) throw Error('Invalid target');
    let best = 0;
    for (const d of screen.getAllDisplays()) {
      const n = area(task, schermoFisico(d, screen));
      if (n > best) { best = n; display = d; }
    }
  }
  const { x, y, width: w, height: h } = display.workArea;
  if (![x,y,w,h,altezza].every(Number.isFinite) || w < 40 || h < 90 || altezza <= 0) throw Error('Invalid work area');
  const stretta = w <= 600, larga = w >= 970;
  const maxHeight = h - (stretta || (espansa && larga) ? 58 : espansa ? 86 : 62);
  const height = Math.min(maxHeight, Math.ceil(altezza));
  const automatica = phase === 'private' && ['mouse','tastiera'].includes(reason);
  const width = automatica ? Math.min(540, w - 22) : stretta ? w - 18 : Math.min(w - 32, espansa ? 566 : 540);
  const left = stretta ? 9 : (passi || receipt) && !alto && !espansa && larga ? Math.max(20, w / 2 - 530) : (w - width) / 2;
  const bottom = stretta ? 10 : Math.max(14, Math.min(36, h * 0.03));
  const top = espansa && !stretta ? (h - height) / 2 + (larga ? 15 : 0)
    : alto && !espansa ? (stretta ? 46 : 53) : h - height - bottom;
  return { displayId: display.id, stretta, larga, bassa: h <= 560, compatta: w >= 821 && h <= 850, maxHeight,
    bounds: { x: x + Math.round(left), y: y + Math.round(Math.max(0, Math.min(h - height, top))), width, height } };
}

// Solo il figlio proprietario, dopo l'ingresso con cookie. Il renderer non
// fornisce mai l'esito della protezione, il fuoco o le coordinate fisiche.
export function creaGuscioHud({ bolla, segno, abilitato }) {
  let base, generazione, proprietario, preparazione, ultimoStato;
  function chiudi() {
    proprietario = null;
    ultimoStato = null;
    preparazione = null;
    bolla.modalitaHud(false);
    segno.modalitaHud(false);
  }
  function aggiorna(url, gen) {
    if (proprietario && gen !== generazione) chiudi();
    base = url;
    generazione = gen;
  }
  async function ricevi(proc, msg) {
    if (!proc.connected || msg?.tipo !== 'cu-hud' || msg.version !== 1 || typeof msg.id !== 'string' || msg.id.length !== 36) return;
    let risposta = { ok: false };
    try {
      if (!base || !abilitato(proc)) return;
      if (msg.azione === 'prepara') {
        if (proprietario && proprietario !== proc) chiudi();
        proprietario = proc;
        bolla.modalitaHud(true, ({ sessionId,runId,toolCallId }) => {
          if (proc !== proprietario || !proc.connected || !abilitato(proc)) return;
          try { proc.send({ tipo: 'cu-hud-fuoco', version: 1, sessionId, runId, toolCallId }, () => {}); }
          catch { chiudi(); }
        });
        preparazione ??= bolla.aggiorna(base, generazione);
        await preparazione;
        if (proprietario !== proc || !abilitato(proc)) return;
        risposta.ok = await bolla.preparaHud();
        if (!risposta.ok) chiudi();
        else {
          // Prima di apri() dell'aiutante, così può scegliere --no-overlay
          // al primo battito. Se manca il segno rimane il suo cursore.
          segno.modalitaHud(true);
          void segno.aggiorna(base, generazione).catch(() => segno.modalitaHud(false));
        }
      } else if (proc === proprietario) {
        if (msg.azione === 'stato') {
          const s = msg.dati;
          if (s?.version !== 1 || !['active','working','paused','taken','private','review','correcting','recovery','blocked','payment'].includes(s.phase)) return;
          if (s.phase === 'payment' && (!s.liveSteering || !s.espansa || !s.payment?.status)) return;
          if (ultimoStato?.liveSteering && s.sessionId === ultimoStato.sessionId && s.runId === ultimoStato.runId
            && s.toolCallId === ultimoStato.toolCallId && s.revision < ultimoStato.revision) {
            risposta = bolla.misuraHud();
            return;
          }
          const fermo = !['active','working'].includes(s.phase);
          const segnale = { finestra:s.finestra,phase:s.phase,reading:s.reading,
            ...(s.phase === 'payment' && { paymentStatus:s.payment.status }) };
          if (fermo && ultimoStato?.phase !== s.phase) segno.postaHud(segnale);
          ultimoStato = s;
          const g = await bolla.statoHud(s);
          if (!g || proc !== proprietario || !abilitato(proc)) return;
          if (ultimoStato === s) segno.postaHud({ ...g, ...segnale,
            ...(!fermo && { punto: s.punto, bersaglio: s.bersaglio, t0: s.t0, durata: s.durata }) });
          risposta = bolla.misuraHud();
        } else if (msg.azione === 'misura') risposta = bolla.misuraHud();
        else if (msg.azione === 'chiudi') { chiudi(); risposta.ok = true; }
      }
    } catch { if (proprietario === proc) chiudi(); }
    finally {
      try { proc.send({ ...risposta, tipo: 'cu-hud-esito', version: 1, id: msg.id, at: Date.now() }, () => {}); }
      catch { /* processo uscito */ }
    }
  }
  return { aggiorna, ricevi, chiudi, uscito(proc) { if (proc === proprietario) chiudi(); } };
}
