/*
 * ACCESSO PIENO SENZA CARTA — l'avviso nella chat (owner 20/12/2026, DECISIONE-OWNER-2026-12-20-PERMESSI-ACCESSO-COMPLETO).
 * Controllo remoto, QR, cartelle dei dispositivi e ricerca approfondita in Accesso pieno non chiedono più: al posto della carta c'è
 * questo riquadro sotto la riga dell'attrezzo, anche quando si rilegge la chat, col gesto contrario.
 * ⛔ Il pulsante compare solo se il gesto ha ancora senso ADESSO (lo chiede al server): la cartella già tolta, la ricerca già finita o
 *   il controllo già spento restano una frase. Mai un pulsante che non annulla davvero.
 */
import { t } from './lingua.js';

const SEGNO = / Full access: done without asking the person\.\s*$/u;
const CITATO = '("(?:[^"\\\\]|\\\\.)*")';
const CONSENTITA = new RegExp(`^Allowed ${CITATO} \\(id ([^)]{1,16})\\) to work in ${CITATO} \\((.*)\\): `, 'su');
/* L'id dice quale cartella anche quando il percorso, scritto nella frase, ha perso i caratteri invisibili */
const ID_CARTELLA = / Folder id: ([\w-]{1,64})\. Full access: done/u;
const leggi = (x) => { try { return String(JSON.parse(x)); } catch { return ''; } };

/** Che cosa è stato fatto senza chiedere, letto dall'esito dell'attrezzo; null quando la carta c'è stata o non è affar nostro. */
export function leggiAvvisoSenzaCarta(nome, testo, unasked = null) {
  if (nome === 'research_start') return unasked?.research?.id ? { tipo: 'ricerca', ...unasked.research } : null;
  const s = String(testo ?? '');
  if (!SEGNO.test(s)) return null;
  if (nome === 'remote_control') return /^Remote control is on\b/u.test(s) ? { tipo: 'acceso' } : /^Remote control is off\b/u.test(s) ? { tipo: 'spento' } : null;
  if (nome === 'remote_phone_pair') return { tipo: 'qr', acceso: /^Remote control is now on\./u.test(s) };
  if (nome === 'remote_phone_folder_allow') { const m = CONSENTITA.exec(s); return m && { tipo: 'cartella', dispositivo: leggi(m[1]), id: m[2], cartella: leggi(m[3]), percorso: m[4], ...(ID_CARTELLA.test(s) ? { cartellaId: ID_CARTELLA.exec(s)[1] } : {}) }; }
  return null;
}

async function cercaCartella(api, avviso) {
  const stato = await api.stato();
  const trovati = (stato?.telefoni ?? []).filter((d) => !d.revocatoAlle && String(d.id).startsWith(avviso.id));
  if (trovati.length !== 1) return null;
  const voce = (await api.cartelle(trovati[0].id)).find((c) => (avviso.cartellaId ? c.cartellaId === avviso.cartellaId : c.percorso === avviso.percorso)) ?? null;
  return { dispositivoId: trovati[0].id, voce };
}

/** Il gesto contrario di ogni avviso: `puo` chiede se ha ancora senso (e rende ciò che serve), `fai` lo fa davvero. */
const GESTI = {
  acceso: { chiave: 'off', puo: async (api) => (await api.stato())?.acceso === true, fai: (api) => api.imposta({ acceso: false }) },
  spento: { chiave: 'on', puo: async (api) => { const s = await api.stato(); return s?.disponibile === true && !s.acceso && s.sceltaFatta === true; }, fai: (api) => api.imposta({ acceso: true }) },
  cartella: {
    chiave: 'takeBack',
    puo: async (api, a) => { const x = await cercaCartella(api, a); return x?.voce && !x.voce.bloccata ? x : null; },
    fai: (api, a, x) => api.togliCartella(x.dispositivoId, x.voce.cartellaId),
  },
  ricerca: { chiave: 'stop', puo: async (api, a) => (await api.ricerca(a.id))?.stato === 'running', fai: (api, a) => api.fermaRicerca(a.id) },
};

function frasi(a) {
  const name = a.dispositivo || t('remoto.confirm.unnamed');
  const folder = a.cartella || a.percorso || '';
  switch (a.tipo) {
    case 'acceso': return [t('remoto.chat.unasked.onTitle'), t('remoto.chat.unasked.onBody')];
    case 'spento': return [t('remoto.chat.unasked.offTitle'), t('remoto.chat.unasked.offBody')];
    case 'qr': return [t(a.acceso ? 'remoto.chat.unasked.pairOnTitle' : 'remoto.chat.unasked.pairTitle'), t('remoto.chat.unasked.pairBody')];
    case 'cartella': return [t('remoto.chat.unasked.allowTitle', { folder, name }), a.percorso, t('remoto.chat.unasked.allowBody')];
    default: return [t('remoto.chat.unasked.researchTitle'), a.question, /^server\.approval\.research\.\w+$/u.test(a.costKey ?? '') ? t(a.costKey, a.costParams ?? {}) : '', a.priced ? '' : t('remoto.chat.unasked.noPrice')];
  }
}

export function creaAvvisoSenzaCarta(doc, avviso, api) {
  const nodo = (tag, classe, testo) => { const n = doc.createElement(tag); if (classe) n.className = classe; if (testo !== undefined) n.textContent = testo; return n; };
  const blocco = nodo('div', 'talos-approval__automazione talos-telefoni-chat');
  blocco.dataset.senzaCartaPieno = avviso.tipo;
  const [titolo, ...righe] = frasi(avviso);
  blocco.append(nodo('b', '', titolo), ...righe.filter(Boolean).map((x) => nodo('p', '', x)));
  const gesto = GESTI[avviso.tipo === 'qr' ? (avviso.acceso ? 'acceso' : '') : avviso.tipo];
  if (!gesto) return { blocco, pronto: Promise.resolve() };
  const esito = nodo('p', '', '');
  esito.setAttribute('role', 'status');
  const bottone = nodo('button', 'talos-button talos-button--secondary talos-button--sm', t(`remoto.chat.unasked.${gesto.chiave}`));
  bottone.type = 'button';
  bottone.hidden = true;
  blocco.append(esito, bottone);
  const controlla = async () => { const dati = await gesto.puo(api, avviso).catch(() => null); bottone.hidden = !dati; return dati; };
  bottone.addEventListener('click', async () => {
    if (bottone.disabled) return;
    bottone.disabled = true;
    try {
      const dati = await gesto.puo(api, avviso);
      if (dati) await gesto.fai(api, avviso, dati);
      esito.textContent = t(`remoto.chat.unasked.${dati ? `${gesto.chiave}Done` : 'nothingToUndo'}`);
      bottone.hidden = true;
    } catch (e) {
      esito.textContent = e?.messaggio || e?.message || t('remoto.chat.unasked.failed');
    } finally { bottone.disabled = false; }
  });
  return { blocco, pronto: controlla() };
}
