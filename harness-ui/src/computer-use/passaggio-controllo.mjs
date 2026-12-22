import { improntaDegliElementi } from './esito-oggettivo.mjs';

const rifiuto = () => Object.assign(Error('Handback requires a fresh authorized window'), { status: 409 });

// Una sola lettura di contenuto. Non chiamare guarda() qui: potrebbe aprire,
// portare davanti, adottare un dialogo, fare una foto o riprovare la lettura.
export async function rileggiFinestra({ prima, chiama, finestreUtili, nomeApp, delCompito, valida, signal, estrai }) {
  if (!prima || !valida()) return null;
  const lista = await chiama('list_windows', { on_screen_only: true }, signal);
  if (!lista?.ok || !valida()) return null;
  const w = finestreUtili(lista)[0];
  if (!w || w.pid !== prima.pid || w.window_id !== prima.window_id || nomeApp(w.app_name) !== prima.app
    || !delCompito(w) || w.is_on_screen !== true || w.minimized !== false) return null;
  const r = await chiama('get_window_state', { pid: prima.pid, window_id: prima.window_id,
    include_screenshot: false, tree_format: 'both', max_elements: prima.max }, signal);
  const d = r?.dati;
  if (!valida() || r?.ok !== true || !Array.isArray(d?.elements) || !d.elements.some(e => typeof e?.role === 'string' && e.role)
    || typeof d.window_title !== 'string'
    || nomeApp(d.app_name) !== prima.app || (d.pid != null && d.pid !== prima.pid)
    || (d.window_id != null && d.window_id !== prima.window_id)) return null;
  if (estrai) return estrai(d.elements);
  return { titleChanged: d.window_title !== prima.titolo,
    contentChanged: improntaDegliElementi(d.elements) !== prima.impronta };
}

// Il ciclo si parcheggia solo dopo aver abbandonato il lotto. Il comando
// return può ottenere la carta, ma solo resumeHandoff libera questa attesa.
export function creaPassaggio({ stato: s, cambia, vivo }) {
  let attesa, verifica;
  const privato = () => s.phase === 'private' || s.phase === 'review';
  function prendiControllo(reason, error = null) {
    if ((s.phase === 'private' && !error) || !vivo()) return;
    verifica?.abort();
    verifica = null;
    Object.assign(s, { phase: 'private', reason, capture: false, microphone: false, alto: false,
      passi: false, espansa: false, review: null, reading: false, error,
      canReturn: error !== 'blocked' && !!attesa && attesa.disponibile() });
    for (const k of ['punto','bersaglio','target','tipo','t0','durata']) delete s[k];
    cambia();
  }
  function chiudi() {
    verifica?.abort();
    verifica = null;
    attesa?.fine(false);
  }
  function attendiRipresa({ signal, disponibile, leggi, conferma }) {
    if (s.phase !== 'private' || signal.aborted || !vivo() || attesa) return false;
    return new Promise(resolve => {
      function fine(ok) {
        signal.removeEventListener('abort',chiudi);
        attesa = null;
        resolve(ok);
      }
      attesa = { disponibile, leggi, conferma, fine };
      signal.addEventListener('abort',chiudi,{ once: true });
      s.canReturn = disponibile();
      if (!s.canReturn) s.error = 'blocked';
      cambia();
    });
  }
  const pronta = () => attesa && vivo() && attesa.disponibile();
  function esigiDisponibile() {
    if (pronta()) return;
    if (attesa && vivo()) prendiControllo(s.reason,'blocked');
    throw rifiuto();
  }
  async function restituisciControllo() {
    if (s.phase !== 'private' || !s.canReturn) throw rifiuto();
    esigiDisponibile();
    const turno = verifica = new AbortController();
    const signal = AbortSignal.any([turno.signal, AbortSignal.timeout(8000)]);
    const valida = () => !signal.aborted && verifica === turno && pronta();
    Object.assign(s,{ phase: 'review', reading: true, error: null, canReturn: false });
    cambia();
    let review;
    try { review = await attesa.leggi(signal,valida); } catch { /* lettura negata */ }
    if (!review || !valida()) {
      if (verifica === turno && vivo()) {
        prendiControllo(s.reason,pronta() ? 'window' : 'blocked');
      }
      throw rifiuto();
    }
    Object.assign(s,{ review, espansa: true, reading: false });
    cambia();
  }
  async function confermaRipresa() {
    const turno = verifica;
    if (s.phase !== 'review' || !s.review || !turno) throw rifiuto();
    esigiDisponibile();
    let base;
    try { base = await attesa.conferma(turno.signal); } catch { /* sensore perso */ }
    if (!Number.isFinite(base) || verifica !== turno || !pronta()) {
      if (verifica === turno) prendiControllo(s.reason,pronta() ? null : 'blocked');
      throw rifiuto();
    }
    verifica = null;
    Object.assign(s,{ phase: 'working', reason: null, espansa: false, review: null, capture: true });
    cambia();
    attesa.fine({ base });
  }
  return { prendiControllo, restituisciControllo, confermaRipresa, attendiRipresa, privato, chiudi };
}
