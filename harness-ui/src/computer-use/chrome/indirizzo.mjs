// I contenuti della pagina sono dati. Nessun comando CDP, selettore o script arriva dal modello.
import { SITI_DELICATI, sitoDelicato } from '../guardia.mjs';
import { SOTTODOMINI_DELICATI } from '../protezioni.mjs';

const vietati = [...SITI_DELICATI, ...Object.entries(SOTTODOMINI_DELICATI)
  .flatMap(([domain, labels]) => labels.map(label => label+'.'+domain))];
const riservato = /bank|banc[ao]|paypal|stripe|wallet|pagament|payment|checkout|passwor|passkey|sign[-_ ]?in|log[-_ ]?in|accedi|accounts?\.|oauth|(?:^|[/?#&._-])(?:auth|otp|mfa|2fa|pin|token|key|secret|code|access_token|session|api_key)(?:$|[=/?#&._-])/iu;
export function indirizzoConsentito(url) {
  try {
    if (typeof url !== 'string' || url.length > 4096) return false;
    const u = new URL(url);
    return u.href === url && !u.username && !u.password && !riservato.test(decodeURIComponent(url))
      && !sitoDelicato(u.hostname.replace(/\.$/u,''),vietati)
      && (u.protocol === 'https:' || (u.protocol === 'http:' && ['localhost','127.0.0.1','[::1]'].includes(u.hostname)));
  } catch { return false; }
}

// giudice, 029, quinto giro (BASSO 3): il tipo di un <input> come lo legge il browser, una regola sola per l'estensione (scheda.mjs)
// e per l'host (compito.mjs). HTML, attributo enumerato: le parole chiave si confrontano senza maiuscole ASCII e SENZA trim; un valore
// mancante o non valido (`type="hidden "`) è lo stato Text, cioè un campo di testo visibile. È il valore della proprietà `type`.
const TIPI_INPUT = new Set(['hidden','text','search','tel','url','email','password','date','month','week','time','datetime-local',
  'number','range','color','checkbox','radio','file','submit','image','reset','button']);
export function tipoDelBrowser(valore) {
  const t = String(valore ?? '').replace(/[A-Z]+/gu, c => c.toLowerCase());
  return TIPI_INPUT.has(t) ? t : 'text';
}
