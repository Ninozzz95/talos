import { rileggiFinestra } from './passaggio-controllo.mjs';
import { origineFresca } from './riscontro-compito.mjs';

// Il ciclo resta proprietario del lotto e del registro di consegna.
// Le transizioni della barra sono sincrone fino alla revoca della revisione.
const rifiuto = () => Object.assign(Error('Computer use requires a new review'), { status: 409 });

export const eUnaPausa = testo => /^(?:pausa|in pausa|pause)\b/iu.test(testo);

export function creaRecupero({ s, porte, vivo, cambia }) {
  Object.assign(s,{ liveSteering: true, verified: 0, clarify: false });
  let pausaEsplicita = false;
  let adesso, inizio, fermo = 0, da = null, attese = 0, lettura, chiuso = false;
  function orologio(ora, limite) {
    adesso = ora;
    inizio = ora();
    s.limitMs = limite;
  }
  function allinea() {
    if (!adesso) return;
    if (attese || s.phase !== 'working') da ??= adesso();
    else if (da !== null) { fermo += adesso() - da; da = null; }
  }
  function attesa(inizio) {
    attese += inizio ? 1 : -1;
    allinea();
  }
  function tempo() { return adesso ? Math.max(0,(da ?? adesso()) - inizio - fermo) : 0; }
  function transizione(phase) {
    lettura?.abort();
    s.phase = phase;
    s.quote = null;
    s.espansa = phase === 'recovery';
    s.capture = phase === 'working';
    for (const k of ['punto','bersaglio','target','tipo','t0','durata']) delete s[k];
    allinea();
    cambia();
  }
  function problema(issue,finestra,app) {
    if (chiuso || s.phase !== 'working' || !vivo()) return false;
    if (finestra) s.finestra = finestra;
    if (app) s.app = app;
    s.issue = issue;
    s.checked = false;
    if (issue === 'origin' || issue === 'window') s.origin = null;
    transizione('recovery');
    return false;
  }
  function disponibile() {
    if (chiuso || s.phase !== 'working' || !vivo()) return false;
    if (!attese && tempo() >= s.limitMs) return problema('limit');
    return true;
  }
  function correggi(text,commandId) {
    if (!['working','correcting','paused','recovery'].includes(s.phase) || !vivo() || chiuso) throw rifiuto();
    const esito = porte().correggi(text);
    s.clarify = !esito;
    s.standard = esito?.standard === true;
    s.checked = false;
    transizione(s.issue ? 'recovery' : s.clarify || pausaEsplicita ? 'paused' : 'correcting');
    s.receipt = { commandId, revision: s.revision, text };
    return s.receipt.revision;
  }
  function pausa() {
    pausaEsplicita = true;
    transizione('paused');
  }
  function daChat(testo,id) {
    if (chiuso || !vivo() || !['working','correcting','paused','recovery'].includes(s.phase)) return;
    if (!eUnaPausa(testo)) return correggi(testo,id);
    if (s.phase !== 'recovery') pausa();
  }
  function ripianifica() {
    if (s.phase === 'correcting') transizione('working');
  }
  function passaggio() {
    lettura?.abort();
    s.checked = false;
    if (s.phase === 'working' && s.issue) transizione('recovery');
    else if (s.phase === 'working' && (s.clarify || pausaEsplicita)) transizione('paused');
    else allinea();
  }
  async function comanda(action,text,id) {
    if (chiuso) throw rifiuto();
    if (action === 'correct') return correggi(text,id);
    if (action === 'pause' && ['working','correcting'].includes(s.phase)) {
      return pausa();
    }
    if (action === 'resume' && s.phase === 'paused' && !s.clarify) {
      pausaEsplicita = false;
      return transizione('working');
    }
    if (s.phase !== 'recovery') throw rifiuto();
    if (action === 'closeBlocked') {
      chiuso = true;
      return transizione('blocked');
    }
    if (!porte().disponibile()) throw rifiuto();
    if (action === 'recheck') {
      if (s.checked || s.issue === 'limit') throw rifiuto();
      const revisione = s.revision;
      lettura = new AbortController();
      const signal = AbortSignal.any([lettura.signal,AbortSignal.timeout(8000)]);
      const valida = () => !signal.aborted && !chiuso && vivo() && s.phase === 'recovery'
        && revisione === s.revision && porte().disponibile();
      let r;
      try { r = await porte().ricontrolla(signal,valida); } catch { /* lettura negata */ }
      if (!r || !valida()) throw rifiuto();
      s.origin = r.origin;
      s.checked = true;
      return transizione('recovery');
    }
    if (s.clarify) throw rifiuto();
    if (action === 'extendTime' && s.issue === 'limit') s.limitMs += 120_000;
    else if (action !== 'resume' || !s.checked || s.issue === 'limit') throw rifiuto();
    delete s.issue;
    delete s.checked;
    transizione('working');
  }
  return { orologio, attesa, tempo, problema, disponibile, daChat, ripianifica, passaggio, comanda,
    consegnata() { s.delivered = true; },
    bloccato: () => chiuso, chiudi() { chiuso = true; lettura?.abort(); } };
}

// L'elenco usato per scegliere un'app può escludere app non utilizzabili.
// Anche una di queste, se passa davanti, impedisce di inviare l'input.
export function inPrimoPiano(lista, prima, ignora) {
  if (!lista?.ok || !Array.isArray(lista.dati?.windows) || !prima) return false;
  const visibili = lista.dati.windows.filter(w => w && w.is_on_screen !== false && w.minimized !== true && !ignora(w));
  const w = visibili.find(w => w.pid === prima.pid && w.window_id === prima.window_id);
  return !!w && w.is_on_screen === true && w.minimized === false && Number.isFinite(w.z_index)
    && visibili.every(x => x === w || (Number.isFinite(x.z_index) && x.z_index < w.z_index));
}

// Il ricontrollo ha le stesse restrizioni della restituzione privata.
// Ripetere l'elenco dopo la lettura evita di dare il via se nel frattempo
// un'altra finestra ha preso il primo piano.
export function creaControlloFinestra({ recupero, corrente, chiama, interrompibile, ignora, finestreUtili,
  nomeApp, delCompito, browser, indirizzo, inModifica, conUnaChiave, fermato }) {
  const inCima = async (s, prima) => inPrimoPiano(await chiama('list_windows',{ on_screen_only: true },s),prima,ignora);
  async function ricontrolla(signal,valida) {
    const prima = corrente();
    const leggi = (n,a) => interrompibile(() => chiama(n,a,signal),signal);
    const r = await rileggiFinestra({ prima, finestreUtili, nomeApp, delCompito, valida, signal,
      async chiama(n,a) {
        const r = await leggi(n,a);
        return n === 'list_windows' && !inPrimoPiano(r,prima,ignora) ? null : r;
      },
      estrai(elementi) {
        if (!browser.has(prima.app)) return { origin: null };
        const barra = indirizzo(elementi);
        const origin = barra && !inModifica(barra,prima.window_id) && !barra.offscreen && !barra.is_offscreen
          && origineFresca(barra.value);
        return origin && !conUnaChiave(origin) ? { origin } : null;
      } });
    return r && valida() && await interrompibile(() => inCima(signal,prima),signal) ? r : null;
  }
  async function ancoraDavanti(s) {
    const prima = corrente();
    if (!recupero.disponibile() || !prima) return false;
    if (!await inCima(s,prima)) return recupero.problema('window');
    if (browser.has(prima.app)) {
      const r = await ricontrolla(s,() => !s?.aborted && recupero.disponibile() && !fermato());
      if (!r || r.origin !== prima.origin) return recupero.problema('origin');
    }
    return recupero.disponibile();
  }
  return { ricontrolla, ancoraDavanti };
}
