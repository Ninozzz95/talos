/*
 * ⛔⛔ TALOS Cyber, fase B4 (owner 15/12/2026, PIANO-CYBER-B-KALI.md «B4», DECISIONE-OWNER-2026-12-15-TALOS-CYBER.md) — da dove parte
 *   la Console Kali e dove gira `kali_run`. Solo argv: niente qui lancia wsl.exe.
 *   · Si entra in TALOS-Kali con `wsl.exe -d TALOS-Kali -u root --exec /opt/talos/entra <destinazione> <utente>`: root serve SOLO a
 *     `ip netns exec` (entrare nel recinto di rete); lo script fisso `entra` scende subito all'utente con `runuser`. L'utente finale è
 *     `talos`; root solo per la persona con la carta (`utenteConsoleKali` di casa-kali), mai per il modello.
 *   · Destinazione: `ambito` (netns talos-ambito, rete solo dal proxy) SOLO con un ambito uscito da `verificaAmbitoFirmato` in questo
 *     processo (`eAmbitoVerificato`); qualsiasi altra cosa, anche un oggetto che gli somiglia, ⇒ `laboratorio` (netns talos-poligono).
 *   · Ogni argv passa dal cancello di B1 (`argomentiWslAmmessi`): se non lo passa, si lancia invece di aprire.
 */
import { eAmbitoVerificato } from './ambito-firmato.mjs';
import { argomentiWslAmmessi, NOME_DISTRO_KALI, UTENTE_KALI, utenteConsoleKali } from './casa-kali.mjs';
import { NS_AMBITO } from './recinto-kali.mjs';

export const NS_LABORATORIO = 'talos-poligono';
export const PROGRAMMA_ENTRA = '/opt/talos/entra';
export const ENFORCEMENT_KALI = 'talos-kali';
export const DESTINAZIONI_KALI = Object.freeze({ ambito: NS_AMBITO, laboratorio: NS_LABORATORIO });

/** Lo script che TALOS mette in /opt/talos/entra (root:root 0755): due parole chiuse, nient'altro. */
export const SCRIPT_ENTRA = [
  '#!/bin/sh',
  'set -eu',
  'case "${1:-}" in',
  `  ambito) ns=${NS_AMBITO} ;;`,
  `  laboratorio) ns=${NS_LABORATORIO} ;;`,
  '  *) echo "entra: unknown destination" >&2; exit 64 ;;',
  'esac',
  'case "${2:-}" in',
  `  ${UTENTE_KALI}|root) utente=$2 ;;`,
  '  *) echo "entra: unknown user" >&2; exit 64 ;;',
  'esac',
  '[ -e "/run/netns/$ns" ] || { echo "entra: the $ns fence is not up" >&2; exit 65; }',
  'shift 2',
  'if [ "$#" -eq 0 ]; then exec ip netns exec "$ns" runuser -l "$utente"; fi',
  'exec ip netns exec "$ns" runuser -u "$utente" -- "$@"',
  '',
].join('\n');

/**
 * `ambito` solo con un ambito verificato davvero E dentro la sua finestra oraria (cura B4R2: un ambito scaduto o non ancora
 *   iniziato non apre più la strada del proxy); altrimenti il solo laboratorio. L'ora è quella del kernel, mai del chiamante.
 */
export function destinazioneKali(ambito) {
  if (!eAmbitoVerificato(ambito)) return 'laboratorio';
  const da = Date.parse(ambito.finestra?.da), a = Date.parse(ambito.finestra?.a), adesso = Date.now();
  return Number.isFinite(da) && Number.isFinite(a) && da <= adesso && adesso < a ? 'ambito' : 'laboratorio';
}

/** L'argv di wsl.exe per un ingresso in TALOS-Kali, controllato dal cancello di B1. */
export function argomentiIngressoKali({ destinazione, utente = UTENTE_KALI, comando = [] }) {
  if (!Object.hasOwn(DESTINAZIONI_KALI, destinazione)) throw new Error(`destinazione Kali sconosciuta: ${destinazione}`);
  if (utente !== UTENTE_KALI && utente !== 'root') throw new Error(`utente Kali non ammesso: ${utente}`);
  const argomenti = ['-d', NOME_DISTRO_KALI, '-u', 'root', '--exec', PROGRAMMA_ENTRA, destinazione, utente, ...comando];
  if (!argomentiWslAmmessi(argomenti)) throw new Error('TALOS-Kali: arguments refused by the WSL gate');
  return argomenti;
}

/**
 * La scelta «talos-kali» per pty-terminal: stessa forma di `sceltaShell` ({comando, argomenti, enforcement}) più la destinazione.
 * @param {{ambito?: object|null, chiamante?: string, cartaRoot?: boolean}} [opzioni]
 */
export function sceltaShellKali({ ambito = null, chiamante = 'persona', cartaRoot = false } = {}) {
  const destinazione = destinazioneKali(ambito);
  const utente = utenteConsoleKali({ chiamante, cartaRoot });
  return { comando: 'wsl.exe', argomenti: argomentiIngressoKali({ destinazione, utente }), enforcement: ENFORCEMENT_KALI, destinazione, utente };
}
