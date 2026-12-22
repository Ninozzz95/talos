/**
 * The words after a send click (judge, 029, sixth round, defects 2-4). One table for the host (what the model tells the person)
 * and for the Chrome panel (the screen after the click), so the two never say different things.
 * - closed: the button was pressed and the compose window closed; unknown: the click may have happened (window still open,
 *   channel error, Stop, the 10 s cap). Never «nothing was sent» and never «retry»: a timeout is not a retry signal.
 * - «Sent mail» only on a mail site; elsewhere the neutral «check that it arrived».
 * Like Hermes: «the action may have landed, so never replay it» (hermes-agent-2026-12-02/tools/computer_use/cua_backend_session.py:500).
 */

// The mail hosts come from guardia.mjs, the one list (judge 029, round 7, B3); icloud.com counts only on its mail pages.
import { SITI_DI_POSTA } from '../guardia.mjs';

export function eDiPosta(url) {
  let u;
  try { u = new URL(String(url)); } catch { return false; }
  const host = u.hostname.toLowerCase().replace(/\.$/u, '');
  if (host === 'icloud.com' || host === 'www.icloud.com') return u.pathname.startsWith('/mail');
  return SITI_DI_POSTA.some(s => host === s || host.endsWith('.' + s));
}

// English first, then Italian.
const TESTI = {
  closed:{
    titolo:{ en:'Sent: the window closed', it:'Inviato: la finestra si è chiusa' },
    posta:{ en:'I pressed Send and the window closed: it almost certainly went out. Check Sent mail before sending it again.',
      it:'Ho premuto Invia e la finestra si è chiusa: quasi certamente è partita. Controlla in Posta inviata prima di rimandarla.' },
    altro:{ en:'I pressed Send and the window closed: it almost certainly went out. Check that it arrived before sending it again.',
      it:'Ho premuto Invia e la finestra si è chiusa: quasi certamente è partito. Controlla che sia arrivato prima di rimandarlo.' },
  },
  unknown:{
    titolo:{ en:'Send not confirmed', it:'Invio non confermato' },
    posta:{ en:'I may have pressed Send, but I cannot confirm it: check Sent mail before sending it again.',
      it:'Potrei aver premuto Invia, ma non posso confermarlo: controlla in Posta inviata prima di rimandarla.' },
    altro:{ en:'I may have pressed Send, but I cannot confirm it: check that it arrived before sending it again.',
      it:'Potrei aver premuto Invia, ma non posso confermarlo: controlla che sia arrivato prima di rimandarlo.' },
  },
};

export function testoDopoInvio(stato, posta, it) {
  const t = TESTI[stato === 'closed' ? 'closed' : 'unknown'];
  const l = it ? 'it' : 'en';
  return { titolo:t.titolo[l], frase:(posta ? t.posta : t.altro)[l] };
}
