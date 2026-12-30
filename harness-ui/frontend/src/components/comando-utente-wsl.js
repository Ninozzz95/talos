/*
 * ⛔⛔ Riga 9 dell'owner (19/12/2026, «Tasto Crea utente») — la distro di WSL gira come root e non ha un utente normale.
 *   Il blocco propone un nome (quello di Windows, ripulito per Linux, modificabile), mostra il comando pronto con «Copia», e
 *   «Crea utente» chiede al server di aprire il terminale di Windows con quel comando (`POST /api/v1/wsl/create-user`,
 *   `src/crea-utente-wsl.mjs`). La password la scrive la persona nel terminale: TALOS non la vede MAI.
 *   Poi TALOS ricontrolla da solo (`POST /api/v1/wsl/recheck`): quando la persona torna sulla finestra, e ogni 5 secondi per al
 *   massimo 2 minuti. Lo stesso blocco sta nel velo dei permessi e nella carta di root.
 * Come gli altri: `wsl --install` di Microsoft chiede nome e password nel terminale; Claude Code e Codex non creano utenti.
 */
import { t } from './lingua.js';

/** La stessa regola del server (`NOME_UTENTE_LINUX`): minuscole, cifre, `_` e `-`, al massimo 32 caratteri. */
export const NOME_LINUX = /^[a-z_][a-z0-9_-]{0,31}$/u;
export const NOME_DI_RISERVA = 'user';
export const OGNI_MS = 5_000;
export const PER_MS = 120_000;

export function nomeLinuxValido(nome) {
  return typeof nome === 'string' && NOME_LINUX.test(nome) && nome !== 'root';
}

/** Il nome di Windows ripulito per Linux: senza accenti, minuscolo, spazi e punti come `-`, niente cifra in testa, 32 caratteri. */
export function nomeLinuxProposto(nomeWindows) {
  const pulito = String(nomeWindows ?? '')
    .normalize('NFKD').replace(/[̀-ͯ]/gu, '')
    .toLowerCase()
    .replace(/[\s.]+/gu, '-')
    .replace(/[^a-z0-9_-]/gu, '')
    .replace(/^[^a-z_]+/u, '')
    .slice(0, 32)
    .replace(/-+$/u, '');
  return nomeLinuxValido(pulito) ? pulito : NOME_DI_RISERVA;
}

/** Il comando che il terminale esegue (lo stesso script di `scriptCreaUtente` del server), da scrivere a mano se serve. */
export function comandoCreaUtente(distro, nome) {
  return `wsl -d ${distro} -u root --exec sh -c "adduser ${nome} && usermod -aG sudo ${nome}"`;
}

/**
 * Il comando automatico usa `adduser` e il gruppo `sudo` di Debian e Ubuntu (Kali ne deriva). Lo stato di WSL dà solo il nome della
 * distro, quindi la famiglia si legge da lì: per Fedora, Arch, openSUSE o Alpine il blocco mostra il comando da adattare, senza «Crea utente».
 */
export function distroFamigliaDebian(distro) {
  return /debian|ubuntu|kali/iu.test(String(distro ?? ''));
}

/**
 * Il ricontrollo automatico dopo «Crea utente»: al ritorno sulla finestra (`focus`) e ogni `ogniMs`, fino a `perMs` o finché
 * `ricontrolla()` risponde `true`. Orologio e finestra si passano, così la prova non aspetta 2 minuti.
 */
export function avviaRicontrolloAutomatico({ ricontrolla, finestra = globalThis, ogniMs = OGNI_MS, perMs = PER_MS, adesso = () => Date.now(), setIntervalFn = setInterval, clearIntervalFn = clearInterval }) {
  const inizio = adesso();
  let fermo = false, inCorso = false;
  const ferma = () => {
    if (fermo) return;
    fermo = true;
    clearIntervalFn(timer);
    finestra?.removeEventListener?.('focus', giro);
  };
  async function giro() {
    if (fermo || inCorso) return;
    if (adesso() - inizio > perMs) { ferma(); return; }
    inCorso = true;
    try { if (await ricontrolla() === true) ferma(); } catch { /* il prossimo giro riprova */ } finally { inCorso = false; }
  }
  const timer = setIntervalFn(giro, ogniMs);
  finestra?.addEventListener?.('focus', giro);
  return { ferma, giro, get fermo() { return fermo; } };
}

function bottone(testo, classe, dato) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = `talos-button talos-button--sm ${classe}`;
  b.dataset[dato] = 'si';
  b.textContent = testo;
  return b;
}

/**
 * Disegna il blocco in `contenitore` (lo svuota prima). `apiPost` è quello dell'app; `alRicontrollo(dati)` riceve lo stato
 * nuovo di `/api/v1/wsl` quando l'utente normale c'è. Restituisce `{ ferma }` per chi toglie il blocco.
 */
export function montaBloccoCreaUtente(contenitore, { distro, nomeWindows = null, apiPost, alRicontrollo = () => {}, finestra = globalThis.window, appunti = globalThis.navigator?.clipboard }) {
  contenitore.replaceChildren();
  const debian = distroFamigliaDebian(distro);
  const blocco = document.createElement('div');
  blocco.className = 'talos-wsl-crea';
  blocco.dataset.wslCrea = distro;
  const intro = document.createElement('p');
  intro.className = 'talos-list-row__sub';
  intro.textContent = t(debian ? 'utenteWsl.intro' : 'utenteWsl.introAltra');
  const campo = document.createElement('input');
  campo.type = 'text';
  campo.className = 'talos-input talos-input--sm talos-mono';
  campo.value = nomeLinuxProposto(nomeWindows);
  campo.maxLength = 32;
  campo.spellcheck = false;
  campo.autocomplete = 'off';
  campo.dataset.wslCreaNome = 'si';
  campo.setAttribute('aria-label', t('utenteWsl.nameLabel'));
  const comando = document.createElement('code');
  comando.className = 'talos-mono';
  comando.dataset.wslCreaComando = 'si';
  const copia = bottone(t('utenteWsl.copy'), 'talos-button--ghost', 'wslCreaCopia');
  const apri = bottone(t('utenteWsl.create'), 'talos-button--primary', 'wslCreaApri');
  const ricontrollaBtn = bottone(t('utenteWsl.recheck'), 'talos-button--ghost', 'wslCreaRicontrolla');
  const stato = document.createElement('p');
  stato.className = 'talos-list-row__sub';
  stato.setAttribute('role', 'status');
  stato.dataset.wslCreaStato = 'si';
  const azioni = document.createElement('div');
  azioni.className = 'talos-wsl-crea__azioni';
  azioni.append(campo, copia, ...(debian ? [apri] : []), ricontrollaBtn);
  blocco.append(intro, azioni, comando, stato);
  contenitore.append(blocco);

  let automatico = null;
  const aggiorna = () => {
    const valido = nomeLinuxValido(campo.value);
    comando.textContent = comandoCreaUtente(distro, valido ? campo.value : nomeLinuxProposto(campo.value));
    copia.disabled = apri.disabled = !valido;
    campo.setAttribute('aria-invalid', valido ? 'false' : 'true');
    if (!valido) stato.textContent = t('utenteWsl.invalidName');
    else if (stato.textContent === t('utenteWsl.invalidName')) stato.textContent = '';
  };
  campo.addEventListener('input', aggiorna);
  aggiorna();

  copia.addEventListener('click', async () => {
    try { await appunti.writeText(comando.textContent); stato.textContent = t('utenteWsl.copied'); }
    catch { stato.textContent = t('utenteWsl.copyFailed'); }
  });

  async function ricontrolla() {
    const dati = await apiPost('/api/v1/wsl/recheck', { distro });
    const utente = dati?.wsl?.utenteNormale;
    if (typeof utente === 'string' && utente) {
      stato.textContent = t('utenteWsl.found', { user: utente, distro });
      alRicontrollo(dati);
      return true;
    }
    stato.textContent = t('utenteWsl.notYet', { distro });
    return false;
  }
  ricontrollaBtn.addEventListener('click', async () => {
    stato.textContent = t('utenteWsl.checking');
    try { if (await ricontrolla()) automatico?.ferma(); } catch { stato.textContent = t('utenteWsl.checkFailed'); }
  });
  apri.addEventListener('click', async () => {
    if (!debian || !nomeLinuxValido(campo.value)) return;
    apri.disabled = true;
    try {
      await apiPost('/api/v1/wsl/create-user', { distro, nome: campo.value });
      stato.textContent = t('utenteWsl.opened');
      automatico?.ferma();
      automatico = avviaRicontrolloAutomatico({ ricontrolla, finestra });
    } catch { stato.textContent = t('utenteWsl.openFailed'); }
    finally { apri.disabled = !nomeLinuxValido(campo.value); }
  });
  return { ferma: () => automatico?.ferma(), blocco };
}

/**
 * Nel velo dei permessi: il blocco sta in un contenitore suo, FUORI dall'etichetta dell'interruttore. `crea` è `testiUtenteWsl(…).crea`:
 * `null` toglie il blocco (l'utente normale c'è già, o WSL non è root).
 */
export function montaCreaUtenteNelVelo(veloWsl, crea, opzioni) {
  let contenitore = veloWsl.querySelector('[data-wsl-crea-velo]');
  contenitore?.montato?.ferma();
  if (!crea) { contenitore?.remove(); return; }
  if (!contenitore) {
    contenitore = document.createElement('div');
    contenitore.dataset.wslCreaVelo = 'si';
    veloWsl.append(contenitore);
  }
  contenitore.montato = montaBloccoCreaUtente(contenitore, { ...crea, ...opzioni });
}

/** Nella carta di root (distro senza utente normale): il nome di Windows arriva da `GET /api/v1/wsl`, il blocco va prima dei pulsanti. */
export async function montaCreaUtenteNellaCarta(prima, distro, { apiGet, apiPost }) {
  if (!prima || typeof distro !== 'string' || !distro) return null;
  const contenitore = document.createElement('div');
  contenitore.dataset.wslCreaCarta = 'si';
  prima.before(contenitore);
  let nomeWindows = null;
  try { nomeWindows = (await apiGet('/api/v1/wsl'))?.utenteWindows ?? null; } catch { /* resta il nome di riserva */ }
  return montaBloccoCreaUtente(contenitore, { distro, nomeWindows, apiPost });
}
