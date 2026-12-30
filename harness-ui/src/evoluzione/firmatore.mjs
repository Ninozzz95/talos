// @ts-check
/*
 * EV firmatore (Q16, giudice 16/12 09:15; cure del giudice 16/12 16:12): il firmatore vero dietro la porta di `firme.mjs`
 * (`{ chiave, firma(byte), custodia }`, qui `firma` è ASINCRONA: si firma con `firmaDiByteAsincrona`).
 *  - TPM: chiave ES256 (ECDSA P-256) nel Microsoft Platform Crypto Provider via CNG, ExportPolicy None (non esce mai),
 *    creata e usata dall'aiutante `firmatore-windows.ps1`. L'aiutante è UN solo PowerShell che resta vivo (`-Azione servi`):
 *    una riga JSON per richiesta su stdin, una per risposta su stdout, con `id`. Parte alla prima chiamata, ha un tempo
 *    massimo per chiamata (scaduto ⇒ si ferma e la chiamata dopo ne avvia uno nuovo), si riavvia se muore, si chiude con
 *    `chiudi()` e all'uscita di node. Solo chiamate asincrone: il ciclo degli eventi non si ferma mai (prima 1,7-2,3 s fermo per firma).
 *  - Registro locale delle chiavi TPM (`<dati>/evoluzione/chiavi-tpm-di-questo-pc.json`): lo scrive SOLO `creaFirmatoreTpm`,
 *    quando il Platform Crypto Provider rende la chiave (creata o riaperta: sta comunque nel TPM). `descriviCustodia` di
 *    `firme.mjs` mostra «trovata nel TPM di questo PC» solo per queste chiavi (non è un attestato); ogni altra custodia è «dichiarata».
 *    Con una chiave già registrata, l assenza del TPM NON porta al ripiego (`AVVISO_TPM_REGISTRATO`): una sola identità per PC.
 *    Alla (ri)apertura il .ps1 controlla ExportPolicy, provider e «Impl Type»: fuori dal TPM ⇒ `chiave-tpm-rifiutata`.
 *  - Giudice 22/12: dalla porta (`creaPortaDelFirmatore`, l unica che la persona usa) la firma software nasce SOLO dalla scelta
 *    `software`, anche quando il TPM manca davvero (`AVVISO_SENZA_CHIP`), e vale per questo avvio: un `firmatore-software.json`
 *    rimasto da prima non basta e non si tocca. `controlla` apre la chiave e non la crea mai (`apri`: chiave che manca ⇒
 *    `chiave-assente`, tre risposte diverse per chiave assente, TPM assente e TPM in errore); `crea` la crea nel TPM.
 *  - Errori del TPM per codice (HRESULT da CNG/TBS/PCP): SOLO l'assenza vera (`HRESULT_TPM_ASSENTE`) apre la strada al software
 *    (dalla porta come scelta; `scegliFirmatore` chiamata da sola, senza `ripiegoDaSolo: false`, ci va subito con l avviso);
 *    ogni altro errore (occupato, bloccato, vietato, tempo scaduto, aiutante morto) ⇒ 2 nuovi tentativi con attesa, poi
 *    `stato: 'tpm-errore'` con avviso e codice, MAI una chiave software permanente creata in silenzio.
 *  - Giro 7: il segno «TPM visto» e il rifiuto di custodia non chiudono fuori l utente per sempre. Il rifiuto dice cosa succede
 *    e le `scelte` (`AVVISO_TPM_RIFIUTATO`); la via d uscita è `azzeraSegnoTpm({ cartellaDati, scelta, conferma: true })`:
 *    `'software'` ⇒ ripiego scelto dall utente (`AVVISO_SOFTWARE_SCELTO` a ogni avvio), `'riprova'` ⇒ si riprova il TPM.
 *  - Giro 8 (V25 del giudice): la scelta NON sta più in un file che un programma può scrivere. Il TPM si prova SEMPRE per
 *    primo; «software» vale solo dopo un rifiuto del TPM in QUESTO avvio (memoria del processo), mai con una chiave registrata
 *    né col registro illeggibile, e solo per questo avvio. `azzeraSegnoTpm` non scrive più nulla sul disco (A3).
 *  - Firma software: chiave P-256 con la privata protetta da DPAPI (utente corrente) in
 *    `<dati>/evoluzione/firmatore-software.json`; lo stato dice «firmatore-software» con un AVVISO in inglese e in italiano,
 *    e ogni firma porta `custodia: 'software'` (firmata anche lei): mai in silenzio.
 *  - Fuori da Windows: «senza-firma» con avviso (vale la catena delle impronte).
 * `esegui(azione, { nome, ingresso }) => Promise<risposta>` è iniettabile: le prove usano un aiutante finto, la prova dal vivo quello vero.
 */
import { spawn } from 'node:child_process';
import { createPrivateKey, createPublicKey, generateKeyPairSync, sign } from 'node:crypto';
import { closeSync, existsSync, fsyncSync, mkdirSync, openSync, readdirSync, readFileSync, renameSync, rmSync, writeSync } from 'node:fs';
import { dirname, join, resolve, win32 } from 'node:path';
import { setTimeout as attendi } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

import { CAUSA_CHIAVE_NON_TROVATA, CAUSE_DELLA_FIRMA } from './cause-della-firma.mjs';
import { softwareHaFirmato } from './chi-ha-firmato.mjs';
import { algoritmoDiSpki, chiaveDelDispositivo, descriviCustodia } from './firme.mjs';

export const NOME_DELLA_CHIAVE = 'TALOS-Evolution-dispositivo';
const NOME_VALIDO = /^TALOS-[A-Za-z0-9-]{1,80}$/u;
const AIUTANTE = join(dirname(fileURLToPath(import.meta.url)), 'firmatore-windows.ps1');
const FILE_SOFTWARE = 'firmatore-software.json';
const FILE_REGISTRO_TPM = 'chiavi-tpm-di-questo-pc.json';
const TENTATIVI_IN_PIU = 2;
const ATTESA_MS = 250;
const TEMPO_MASSIMO_MS = 60_000;
/** Una firma aspetta al massimo 10 s e, scaduta, non si ritenta: si attende dentro il lock del registro (verifica 2, B4). */
const TEMPO_FIRMA_MS = 10_000;

/**
 * Gli HRESULT che vogliono dire «questo PC non ha un TPM utilizzabile» (winerror.h, SDK 10.0.26100): solo questi aprono la
 * strada alla firma software (dalla porta sempre come scelta della persona). TBS_E_SERVICE_DISABLED è un TPM spento per scelta: per Evolution è assente, ma senza registro
 * NON porta al software, nemmeno col gesto: si può solo riprovare (`HRESULT_SERVIZIO_TPM_SPENTO`, `AVVISO_TPM_SERVIZIO_SPENTO`).
 * NON ci stanno i «non pronto» (`HRESULT_TPM_NON_PRONTO`): il TPM c'è, si ritentano come gli altri errori (verifica 2, M1).
 */
export const HRESULT_TPM_ASSENTE = Object.freeze([
  '0x80090035', // NTE_DEVICE_NOT_FOUND
  '0x8009001E', // NTE_PROV_DLL_NOT_FOUND
  '0x8028400F', // TBS_E_TPM_NOT_FOUND
  '0x80284010', // TBS_E_SERVICE_DISABLED
]);
/** Il TPM c'è ma non è pronto (tipico di Windows Hello in uno stato cattivo): 3 chiamate, poi `tpm-errore`, mai il ripiego. */
export const HRESULT_TPM_NON_PRONTO = Object.freeze([
  '0x80090030', // NTE_DEVICE_NOT_READY
  '0x80290401', // TPM_E_PCP_DEVICE_NOT_READY
]);
/** Il TPM spento nel BIOS/UEFI (TPM_E_DISABLED, TPM_E_DEACTIVATED) o il servizio TBS fermo: il riavvio di TALOS non basta. */
export const HRESULT_TPM_SPENTO = Object.freeze(['0x80280006', '0x80280007', '0x80284008']);
/** NTE_BAD_KEYSET: «questa chiave non c è», il solo codice che `CngKey.Exists` di .NET legge così (CngKey.Exists.cs). */
const HRESULT_CHIAVE_ASSENTE = '0x80090016';
/** NTE_EXISTS da un `crea`: la chiave c è già. NTE_BAD_KEYSET può voler dire anche «accesso negato»: insieme sono un dubbio. */
const HRESULT_CHIAVE_ESISTE = '0x8009000F';
/** Rifiuti di custodia del .ps1 alla (ri)apertura: la chiave non sta nel TPM o è esportabile. Non si ritentano. Giro 6, C1:
 * `impl-tipo-muto` («Impl Type» muto dal fornitore e dalla chiave) è un rifiuto ma non scrive il segno «TPM visto». */
const RIFIUTI_DI_CUSTODIA = Object.freeze(['chiave-esportabile', 'chiave-non-nel-tpm', 'impl-tipo-muto']);

/** L'avviso del ripiego: inglese prima, poi italiano. */
export const AVVISO_FIRMATORE_SOFTWARE = Object.freeze({
  en: 'Software signer: this PC has no usable TPM, so Evolution signs with a key protected by Windows (DPAPI). It is weaker than a TPM key: a program running as your Windows user could use it.',
  it: 'Firmatore software: questo PC non ha un TPM utilizzabile, quindi Evolution firma con una chiave protetta da Windows (DPAPI). È più debole di una chiave nel TPM: un programma che gira col tuo utente di Windows potrebbe usarla.',
});
export const AVVISO_SENZA_FIRMA = Object.freeze({
  en: 'No signer: on this system Evolution cannot keep a protected key, so creations are not signed. The fingerprint chain still applies.',
  it: 'Nessun firmatore: su questo sistema Evolution non può custodire una chiave protetta, quindi le creazioni non sono firmate. Vale comunque la catena delle impronte.',
});
/** L'avviso del TPM che c'è ma non risponde: niente firma per ora, e niente chiave più debole al suo posto. */
export const AVVISO_TPM_ERRORE = Object.freeze({
  en: 'TPM error: this PC has a TPM but it did not answer (busy, locked, blocked or too slow), so Evolution is not signing right now and will not switch to a weaker key. The fingerprint chain still applies. Restart TALOS to try again.',
  it: 'Errore del TPM: questo PC ha un TPM ma non ha risposto (occupato, bloccato, vietato o troppo lento), quindi Evolution per ora non firma e non passa a una chiave più debole. Vale comunque la catena delle impronte. Riavvia TALOS per riprovare.',
});
/** Il TPM spento nel BIOS o il servizio TBS fermo: lo dice, perché riavviare TALOS non serve. */
export const AVVISO_TPM_SPENTO = Object.freeze({
  en: 'TPM turned off: this PC has a TPM but it is disabled in the BIOS/UEFI settings, or the Windows TPM service (TBS) is stopped. Evolution is not signing and will not switch to a weaker key; restarting TALOS will not help. Turn the TPM on in the BIOS/UEFI, then restart TALOS. The fingerprint chain still applies.',
  it: 'TPM spento: questo PC ha un TPM ma è disattivato nelle impostazioni del BIOS/UEFI, oppure il servizio TPM di Windows (TBS) è fermo. Evolution non firma e non passa a una chiave più debole; riavviare TALOS non basta. Accendi il TPM nel BIOS/UEFI, poi riavvia TALOS. Vale comunque la catena delle impronte.',
});
/** C'è già una chiave TPM registrata su questo PC ma ora il TPM non si trova: mai una seconda identità software. */
export const AVVISO_TPM_REGISTRATO = Object.freeze({
  en: 'TPM not found: Evolution already has a TPM key on this PC, but the TPM does not answer now. To keep a single identity it will not create a software key: creations are not signed until the TPM is back. The fingerprint chain still applies.',
  it: 'TPM non trovato: Evolution ha già una chiave nel TPM di questo PC, ma ora il TPM non risponde. Per tenere una sola identità non crea una chiave software: le creazioni non sono firmate finché il TPM non torna. Vale comunque la catena delle impronte.',
});
/** Giro 7, cura 1: la chiave rifiutata dal controllo di custodia. Dice la via d'uscita (`azzeraSegnoTpm`), mai un ripiego da solo. */
export const AVVISO_TPM_RIFIUTATO = Object.freeze({
  en: 'TPM key refused: this PC has a TPM, but Windows did not confirm that the Evolution key is kept inside it, so Evolution is not signing and will not switch to a weaker key by itself. From the TALOS window on this PC (not from another device) you can choose: try the TPM again, or use the software signer for this session only (a key protected by Windows, weaker than a TPM key). The fingerprint chain still applies.',
  it: 'Chiave TPM rifiutata: questo PC ha un TPM, ma Windows non ha confermato che la chiave di Evolution stia al suo interno, quindi Evolution non firma e non passa da solo a una chiave più debole. Dalla finestra di TALOS su questo PC (non da un altro dispositivo) puoi scegliere: riprovare il TPM, oppure usare il firmatore software solo per questa sessione (una chiave protetta da Windows, più debole di una chiave nel TPM). Vale comunque la catena delle impronte.',
});
/** Il firmatore software scelto dall utente dopo un rifiuto (giro 7, cura 1): lo dice, ogni volta. */
export const AVVISO_SOFTWARE_SCELTO = Object.freeze({
  en: 'Software signer, chosen by you for this session: the TPM of this PC did not give a usable key, so Evolution signs with a key protected by Windows (DPAPI). It is weaker than a TPM key: a program running as your Windows user could use it. Evolution still tries the TPM first every time and asks you again at the next start. You can go back to the TPM at any time from the TALOS window on this PC.',
  it: 'Firmatore software, scelto da te per questa sessione: il TPM di questo PC non ha dato una chiave utilizzabile, quindi Evolution firma con una chiave protetta da Windows (DPAPI). È più debole di una chiave nel TPM: un programma che gira col tuo utente di Windows potrebbe usarla. Evolution prova comunque prima il TPM ogni volta e te lo richiede al prossimo avvio. Puoi tornare al TPM quando vuoi dalla finestra di TALOS su questo PC.',
});
/** Giro 8: il rifiuto con una chiave TPM già registrata: una sola identità per PC, quindi solo «riprova». */
export const AVVISO_TPM_RIFIUTATO_REGISTRATO = Object.freeze({
  en: 'TPM key refused: Windows did not confirm that the Evolution key is kept inside the TPM of this PC. Evolution already has a TPM key on this PC, so to keep a single identity it will not use a software key: creations are not signed for now. From the TALOS window on this PC you can try the TPM again. The fingerprint chain still applies.',
  it: 'Chiave TPM rifiutata: Windows non ha confermato che la chiave di Evolution stia nel TPM di questo PC. Evolution ha già una chiave nel TPM di questo PC, quindi per tenere una sola identità non usa una chiave software: per ora le creazioni non sono firmate. Dalla finestra di TALOS su questo PC puoi riprovare il TPM. Vale comunque la catena delle impronte.',
});
/** Giro 8: il TPM che ha risposto in passato e ora non si trova. Niente «riavvia TALOS» (non serve): dice cosa fare e le scelte. */
export const AVVISO_TPM_VISTO = Object.freeze({
  en: 'TPM not found: a TPM answered on this PC before, but now Windows does not find it, so Evolution is not signing and will not switch to a weaker key by itself. If the TPM was turned off in the BIOS/UEFI, turn it back on. From the TALOS window on this PC (not from another device) you can choose: try the TPM again, or use the software signer for this session only (weaker than a TPM key). The fingerprint chain still applies.',
  it: 'TPM non trovato: su questo PC un TPM ha risposto in passato, ma ora Windows non lo trova, quindi Evolution non firma e non passa da solo a una chiave più debole. Se il TPM è stato spento nel BIOS/UEFI, riaccendilo. Dalla finestra di TALOS su questo PC (non da un altro dispositivo) puoi scegliere: riprovare il TPM, oppure usare il firmatore software solo per questa sessione (più debole di una chiave nel TPM). Vale comunque la catena delle impronte.',
});
/** Giro 7, basso: sotto il profilo di prova l aiutante non tocca il TPM; l avviso dice questa causa, non «errore del TPM». */
export const AVVISO_PROFILO_DI_PROVA = Object.freeze({
  en: 'Test mode: TALOS is running in test mode, so Evolution does not touch the TPM and does not create a weaker key. Creations are not signed; the fingerprint chain still applies.',
  it: 'Modalità di prova: TALOS gira in modalità di prova, quindi Evolution non tocca il TPM e non crea una chiave più debole. Le creazioni non sono firmate; vale comunque la catena delle impronte.',
});
/** Le scelte della via d uscita dopo un rifiuto (giro 7, cura 1). */
export const SCELTE_DOPO_IL_RIFIUTO = Object.freeze(['riprova', 'software']);
/** Giro 9 (B10): TBS_E_SERVICE_DISABLED. Il servizio spento da chi amministra il PC non dice se il TPM c è: senza registro
 * niente software, nemmeno col gesto della persona; si può solo riprovare (giudice 22/12). */
export const HRESULT_SERVIZIO_TPM_SPENTO = '0x80284010';
export const AVVISO_TPM_SERVIZIO_SPENTO = Object.freeze({
  en: 'TPM service turned off: the Windows TPM service (TBS) is disabled on this PC, so Evolution cannot tell whether this PC has a TPM and will not switch to a weaker key by itself. To use the TPM, turn the TBS service back on (or the TPM in the BIOS/UEFI). If you do not find it in the Services app, check that the chip is turned on in the startup settings of the PC. Then try again from the TALOS window on this PC (not from another device). The fingerprint chain still applies.',
  it: 'Servizio TPM spento: il servizio TPM di Windows (TBS) è disattivato su questo PC, quindi Evolution non sa se questo PC ha un TPM e non passa da solo a una chiave più debole. Per usare il TPM riaccendi il servizio TBS (oppure il TPM nel BIOS/UEFI). Se nell’app Servizi non lo trovi, controlla che il chip sia acceso nelle impostazioni di avvio del PC. Poi riprova dalla finestra di TALOS su questo PC (non da un altro dispositivo). Vale comunque la catena delle impronte.',
});
/** Giudice 22/12: il TPM manca davvero e la persona non ha ancora scelto. */
export const AVVISO_SENZA_CHIP = Object.freeze({
  en: 'No TPM: this PC has no usable TPM, so Evolution is not signing and will not switch to a weaker key by itself. From the TALOS window on this PC (not from another device) you can choose: try the TPM again, or use the software signer for this session only (a key protected by Windows, weaker than a TPM key). The fingerprint chain still applies.',
  it: 'Nessun TPM: questo PC non ha un TPM utilizzabile, quindi Evolution non firma e non passa da solo a una chiave più debole. Dalla finestra di TALOS su questo PC (non da un altro dispositivo) puoi scegliere: riprovare il TPM, oppure usare il firmatore software solo per questa sessione (una chiave protetta da Windows, più debole di una chiave nel TPM). Vale comunque la catena delle impronte.',
});
/** Giudice 22/12: la persona ha scelto il software ma il TPM non dice con chiarezza se la chiave c è: ci si ferma. */
export const AVVISO_RISPOSTA_INCERTA = Object.freeze({
  en: 'Unclear answer from the TPM: Windows did not say clearly whether the Evolution key is there, so Evolution is not signing and did not switch to a software key. From the TALOS window on this PC you can try again. The fingerprint chain still applies.',
  it: 'Risposta incerta del TPM: Windows non ha detto con chiarezza se la chiave di Evolution c’è, quindi Evolution non firma e non è passata a una chiave software. Dalla finestra di TALOS su questo PC puoi riprovare. Vale comunque la catena delle impronte.',
});
/** Giudice 22/12: una chiave del TPM prende il posto della firma software. Si dice una volta: poi la chiave è nel registro. */
export const AVVISO_CHIAVE_COMPARSA = Object.freeze({
  en: 'Key found in the TPM: Evolution signs with the key in the TPM of this PC, not with software. The history shows no step signed with software.',
  it: 'Chiave trovata nel TPM: Evolution firma con la chiave nel TPM di questo PC, non con il software. Nella storia non risulta nessun passaggio firmato con il software.',
});
/** La stessa cosa quando il software ha già firmato qualcosa: solo allora si può dire «come prima». */
export const AVVISO_CHIAVE_COMPARSA_DOPO_SOFTWARE = Object.freeze({
  en: 'The signature has changed: Evolution now signs with the key in the TPM of this PC, not with software as before. The steps already signed with software keep that signature.',
  it: 'La firma è cambiata: Evolution ora firma con la chiave nel TPM di questo PC, non con il software come prima. I passaggi già firmati con il software tengono quella firma.',
});
/** Quando la storia non si legge, o ne manca un pezzo, e quel che resta non nomina il software: né sì né no. */
export const AVVISO_CHIAVE_COMPARSA_STORIA_INCERTA = Object.freeze({
  en: 'Key found in the TPM: Evolution signs with the key in the TPM of this PC, not with software. The history cannot be read in full, so TALOS does not know whether software had signed any step.',
  it: 'Chiave trovata nel TPM: Evolution firma con la chiave nel TPM di questo PC, non con il software. La storia non si legge per intero, quindi TALOS non sa se il software aveva firmato qualche passaggio.',
});
/** 22/12: la causa in parole semplici per la pagina, una per ogni avviso con cui ci si ferma. */
const CAUSA_DELL_AVVISO = new Map([
  [AVVISO_TPM_RIFIUTATO, CAUSE_DELLA_FIRMA.rifiutata], [AVVISO_TPM_RIFIUTATO_REGISTRATO, CAUSE_DELLA_FIRMA.rifiutataRegistrata],
  [AVVISO_TPM_VISTO, CAUSE_DELLA_FIRMA.visto], [AVVISO_TPM_REGISTRATO, CAUSE_DELLA_FIRMA.registrata],
  [AVVISO_SENZA_CHIP, CAUSE_DELLA_FIRMA.assente], [AVVISO_TPM_SPENTO, CAUSE_DELLA_FIRMA.spento],
  [AVVISO_TPM_SERVIZIO_SPENTO, CAUSE_DELLA_FIRMA.servizioSpento], [AVVISO_TPM_ERRORE, CAUSE_DELLA_FIRMA.muto],
  [AVVISO_RISPOSTA_INCERTA, CAUSE_DELLA_FIRMA.incerta], [AVVISO_PROFILO_DI_PROVA, CAUSE_DELLA_FIRMA.prova],
]);
/** La causa di un avviso, o `null` se non è un rifiuto. Un `AVVISO_…` nuovo sta nella mappa o fra le eccezioni della prova EVC5-2. */
export const causaDellAvviso = (avviso) => CAUSA_DELL_AVVISO.get(avviso) ?? null;
/** Giro 8: con una chiave registrata o il registro illeggibile si può solo riprovare il TPM. */
export const SCELTE_SOLO_RIPROVA = Object.freeze(['riprova']);

export class ErroreDelFirmatore extends Error {
  /** @param {string} codice @param {string} [dettaglio] @param {any} [risposta] */
  constructor(codice, dettaglio = '', risposta = null) {
    super(`${codice}${dettaglio ? `: ${dettaglio}` : ''}`);
    this.codice = codice;
    this.hresult = typeof risposta?.hresult === 'string' ? risposta.hresult : normalizzaHresult(risposta?.hresult);
    this.causa = typeof risposta?.codice === 'string' ? risposta.codice : null;
  }
}

// giro 7, basso: anche l HRESULT come numero (con segno, come HResult di .NET, o senza)
const normalizzaHresult = (h) => (Number.isInteger(h) && h >= -0x80000000 && h <= 0xffffffff ? `0x${(h >>> 0).toString(16).toUpperCase().padStart(8, '0')}`
  : typeof h === 'string' && /^0x[0-9a-f]{8}$/iu.test(h) ? `0x${h.slice(2).toUpperCase()}` : null);
/** Vero solo per l'assenza vera del TPM, riconosciuta dal codice HRESULT: mai dal testo dell'errore. */
export const eAssenzaDelTpm = (r) => r?.ok !== true && HRESULT_TPM_ASSENTE.includes(normalizzaHresult(r?.hresult) ?? '');
const dettaglioDi = (r) => [r?.codice, r?.hresult, r?.dettaglio].filter((x) => typeof x === 'string' && x !== '').join(' ').slice(0, 300);

/**
 * Una chiamata all'aiutante con 2 nuovi tentativi in caso d'errore (attesa crescente); l'assenza vera e i rifiuti di custodia
 * non si ritentano; con `fermaSu` nemmeno quei codici (la firma dopo un tempo scaduto). Un'assenza dopo un altro errore nella
 * stessa apertura (non pronto, scaduto, occupato) non è un'assenza: il TPM ha appena risposto, si rende quell'errore (verifica 3, R1).
 */
async function conTentativi(fai, attesaMs, fermaSu = []) {
  let r;
  let prima;
  for (let i = 0; i <= TENTATIVI_IN_PIU; i += 1) {
    if (i) await attendi(attesaMs * i);
    try { r = await fai(); } catch (e) { r = { ok: false, codice: 'eccezione', dettaglio: String(e?.message ?? e) }; }
    if (i > 0 && eAssenzaDelTpm(r)) return { ...prima, dettaglio: `${dettaglioDi(prima)}; poi ${dettaglioDi(r)}` };
    if (r?.ok === true || eAssenzaDelTpm(r) || [...RIFIUTI_DI_CUSTODIA, ...fermaSu].includes(r?.codice)) return r;
    prima = r;
  }
  return r;
}

/** Il powershell.exe di Windows col percorso assoluto (mai cercato nella cartella corrente o nel PATH: verifica 2, B3; SystemRoot
 * relativo ⇒ C:\\Windows, come l'ensure!(is_absolute) di Codex: verifica 3, R3). */
export function percorsoDiPowershell(env = process.env) {
  // giro 5, F2: solo locale con lettera d'unità, niente UNC né `\\?\`, niente `..`
  const r = env.SystemRoot;
  // giro 6, C4: UNA cartella sotto l unità (niente C:\Users\Public, niente radice, niente punto o spazio in coda)
  const locale = typeof r === 'string' && /^[A-Za-z]:[\\/][^\\/:*?"<>|]*[^\\/:*?"<>|. ]$/u.test(r);
  return win32.join(locale ? r : 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
}

/**
 * L'ambiente dell'aiutante (giro 5, D0): `TALOS_FIRMATORE_CNG=consentito` lo mette SOLO questo, mai sotto `TALOS_TEST_PROFILE=1`
 * senza l'esplicito `TALOS_FIRMATORE_TPM_VERO=1`; quella ereditata si toglie sempre. Il .ps1 ripete il controllo.
 */
export function ambienteDellAiutante(env = process.env) {
  const resto = Object.fromEntries(Object.entries(env).filter(([k]) => k.toUpperCase() !== 'TALOS_FIRMATORE_CNG'));
  // giro 6, C2: anche NODE_TEST_CONTEXT (lo mette node --test) è profilo di prova, come isTestProfile di cli/src/provider/store.ts
  const prova = env.TALOS_TEST_PROFILE === '1' || (typeof env.NODE_TEST_CONTEXT === 'string' && env.NODE_TEST_CONTEXT !== '');
  return !prova || env.TALOS_FIRMATORE_TPM_VERO === '1' ? { ...resto, TALOS_FIRMATORE_CNG: 'consentito' } : resto;
}

// ------------------------------------------------------------------ l'aiutante che resta vivo
const vivi = new Set();
let uscitaArmata = false;
function armaUscita() {
  if (uscitaArmata) return;
  uscitaArmata = true;
  process.once('exit', () => { for (const p of vivi) { try { p.kill(); } catch { /* già fermo */ } } });
}
const flussi = (p) => [p, p.stdin, p.stdout, p.stderr];
/** Inattivo: il processo e i suoi tubi non tengono vivo node (all'uscita l'aiutante si chiude). */
const dormi = (p) => { for (const f of flussi(p)) f?.unref?.(); };
const sveglia = (p) => { for (const f of flussi(p)) f?.ref?.(); };

/**
 * L'aiutante di Windows come UN processo che resta vivo: `{ esegui(azione, { nome, ingresso }) => Promise<risposta>, chiudi() }`.
 * Le chiamate passano una alla volta (ognuna col suo tempo massimo). Risposte d'errore proprie: `tempo-scaduto`,
 * `aiutante-morto`, `aiutante-muto`. `comando` e `argomenti` sono iniettabili per le prove (un finto in node, stesso protocollo).
 */
export function creaAiutanteWindows({
  comando = percorsoDiPowershell(),
  argomenti = ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', AIUTANTE, '-Azione', 'servi'],
  tempoMassimoMs = TEMPO_MASSIMO_MS,
} = {}) {
  /** @type {import('node:child_process').ChildProcessWithoutNullStreams | null} */
  let figlio = null;
  /** @type {{ id: number, p: any, fine: (r: any) => void } | null} */
  let inCorso = null;
  let prossimo = 1;
  let coda = Promise.resolve();

  function ferma(p) {
    vivi.delete(p);
    if (figlio === p) figlio = null;
    try { p.kill(); } catch { /* già fermo */ }
  }
  function termina(p, codice, dettaglio) {
    vivi.delete(p);
    if (figlio === p) figlio = null;
    if (inCorso?.p === p) inCorso.fine({ ok: false, codice, dettaglio });
  }
  function avvia() {
    armaUscita();
    const p = spawn(comando, argomenti, { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true, env: ambienteDellAiutante() });
    figlio = p;
    vivi.add(p);
    let buffer = '';
    let errori = '';
    p.stdout.setEncoding('utf8');
    p.stdout.on('data', (d) => {
      buffer += d;
      for (let i = buffer.indexOf('\n'); i >= 0; i = buffer.indexOf('\n')) {
        const riga = buffer.slice(0, i).trim();
        buffer = buffer.slice(i + 1);
        let o;
        try { o = JSON.parse(riga); } catch { continue; }
        if (!inCorso || inCorso.p !== p || o === null || typeof o !== 'object' || o.id !== inCorso.id) continue;
        const { id: _id, ...risposta } = o;
        inCorso.fine(risposta);
      }
    });
    p.stderr.setEncoding('utf8');
    p.stderr.on('data', (d) => { errori = (errori + d).slice(-300); });
    p.stdin.on('error', () => { /* tubo chiuso: lo dice 'exit' */ });
    p.on('error', (e) => termina(p, 'aiutante-muto', String(e?.message ?? e)));
    p.on('exit', (c, s) => termina(p, 'aiutante-morto', `uscita ${c ?? s}${errori ? `: ${errori.trim()}` : ''}`));
    return p;
  }
  function chiama(azione, nome, ingresso, tempo) {
    return new Promise((risolvi) => {
      let p;
      try {
        p = figlio && figlio.exitCode === null && figlio.signalCode === null ? figlio : avvia();
      } catch (e) {
        risolvi({ ok: false, codice: 'aiutante-muto', dettaglio: String(e?.message ?? e) });
        return;
      }
      const id = prossimo;
      prossimo += 1;
      const timer = setTimeout(() => {
        if (inCorso?.id !== id) return;
        inCorso.fine({ ok: false, codice: 'tempo-scaduto', dettaglio: `${tempo} ms` });
        ferma(p);
      }, tempo);
      inCorso = {
        id, p,
        fine: (r) => {
          clearTimeout(timer);
          inCorso = null;
          dormi(p);
          risolvi(r);
        },
      };
      sveglia(p);
      p.stdin.write(`${JSON.stringify({ id, azione, nome, ingresso })}\n`);
    });
  }
  return Object.freeze({
    esegui(azione, { nome = '', ingresso = '', tempoMassimoMs: tempo = tempoMassimoMs } = {}) {
      const passo = coda.then(() => chiama(String(azione), String(nome), String(ingresso), tempo > 0 ? Math.min(tempo, tempoMassimoMs) : tempoMassimoMs));
      coda = passo.then(() => undefined, () => undefined);
      return passo;
    },
    chiudi() {
      if (figlio) ferma(figlio);
    },
  });
}

let condiviso = null;
/** L'aiutante di Windows vero e condiviso (uno per processo). Rende sempre una Promise di una risposta `{ ok, … }`. */
export function eseguiAiutanteWindows(azione, { nome = '', ingresso = '', tempoMassimoMs } = {}) {
  if (nome !== '' && !NOME_VALIDO.test(nome)) return Promise.resolve({ ok: false, codice: 'nome-non-valido' });
  condiviso ??= creaAiutanteWindows();
  return condiviso.esegui(azione, { nome, ingresso, tempoMassimoMs });
}
/** Ferma l'aiutante condiviso (la chiamata dopo ne avvia uno nuovo). */
export function chiudiAiutanteWindows() {
  condiviso?.chiudi();
}

// ------------------------------------------------------------------ chiavi
/** La chiave pubblica `dispositivo:…` da un BCRYPT_ECCPUBLIC_BLOB P-256 di CNG («ECS1», 32, X, Y), controllata sui byte. */
export function chiaveDaBlobPubblico(base64) {
  const b = Buffer.from(String(base64), 'base64');
  if (b.length !== 72 || b.toString('latin1', 0, 4) !== 'ECS1' || b.readUInt32LE(4) !== 32) throw new TypeError('blob pubblico P-256 non valido');
  const spki = Buffer.concat([Buffer.from('3059301306072a8648ce3d020106082a8648ce3d03010703420004', 'hex'), b.subarray(8, 72)]);
  if (algoritmoDiSpki(spki) !== 'ES256') throw new TypeError('blob pubblico P-256 non valido: punto fuori dalla curva');
  return chiaveDelDispositivo(createPublicKey({ key: spki, format: 'der', type: 'spki' }));
}

/** `conChiave`: il provvisorio porta la chiave privata, quindi se ne va in ogni caduta (riga 138). Quello del registro del TPM resta:
 * ha solo chiavi pubbliche, e senza registro è la traccia che vieta il ripiego (giro 5, F4). */
function scriviAtomico(file, testo, { conChiave = false, scrivi = writeSync, rinomina = renameSync } = {}) {
  mkdirSync(dirname(file), { recursive: true });
  const temporaneo = `${file}.${process.pid}.tmp`;
  try {
    // fsync prima del rename: senza, un crash lascia il file pieno di byte nulli (verifica 3, R2)
    const fd = openSync(temporaneo, 'w', 0o600);
    try { scrivi(fd, testo); fsyncSync(fd); } finally { closeSync(fd); }
    rinomina(temporaneo, file);
  } catch (errore) {
    if (conChiave) try { rmSync(temporaneo, { force: true }); } catch { /* conta l errore del salvataggio */ }
    throw errore;
  }
}

/**
 * Il registro delle chiavi TPM di QUESTO PC: `{ chiavi, illeggibile }`. Senza file `chiavi: []`; un file che c'è ma non si legge
 * (troncato, byte nulli, vuoto, `chiavi` non lista di `dispositivo:…`) è `illeggibile`: mai il ripiego (verifica 3, R2). Il BOM
 * si toglie: è una codifica, non un guasto.
 */
export function statoRegistroTpm(cartellaDati) {
  const cartella = join(cartellaDati, 'evoluzione');
  const file = join(cartella, FILE_REGISTRO_TPM);
  if (!existsSync(file)) {
    // giro 5, F4: un .tmp del registro senza il registro è una scrittura interrotta, e si scrive solo dopo che il TPM ha
    // risposto: niente ripiego. Non si recupera il contenuto: per decidere basta che ci sia, e il TPM che torna lo riscrive.
    let interrotto;
    try { interrotto = existsSync(cartella) && readdirSync(cartella).some((n) => n.startsWith(`${FILE_REGISTRO_TPM}.`) && n.endsWith('.tmp')); } catch { interrotto = null; }
    if (interrotto === null) return { chiavi: [], illeggibile: true, motivo: 'registro-tpm-illeggibile' }; // giro 6, C4
    return { chiavi: [], illeggibile: false, motivo: interrotto ? 'registro-tpm-interrotto' : null };
  }
  try {
    const letto = JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/u, ''));
    const chiavi = letto?.chiavi;
    // giro 5, F3-F4: il registro c'è solo se il TPM ha risposto, quindi anche vuoto vale «TPM visto, ripiego vietato»
    if (Array.isArray(chiavi) && chiavi.every((c) => typeof c === 'string' && c.startsWith('dispositivo:'))) {
      // giro 8 (V25): `sceltaUtente` scritto qui (anche dal giro 7) NON si legge: un programma può scrivere il file
      return { chiavi, illeggibile: false, motivo: chiavi.length ? 'chiave-tpm-registrata' : 'tpm-visto' };
    }
  } catch { /* sotto */ }
  return { chiavi: [], illeggibile: true, motivo: 'registro-tpm-illeggibile' };
}
/** Le chiavi `dispositivo:…` che QUESTO PC ha creato (o riaperto) nel TPM; `[]` se il registro manca o è storto. */
export const leggiChiaviTpmDiQuestoPC = (cartellaDati) => statoRegistroTpm(cartellaDati).chiavi;

function registraChiaveTpm(cartellaDati, chiave) {
  const chiavi = leggiChiaviTpmDiQuestoPC(cartellaDati);
  if (chiavi.includes(chiave)) return;
  scriviAtomico(join(cartellaDati, 'evoluzione', FILE_REGISTRO_TPM), `${JSON.stringify({ versione: 1, tpmVisto: true, chiavi: [...chiavi, chiave] })}\n`);
}
/** Giro 5, F3: il TPM ha risposto con un rifiuto di custodia o «non pronto»: il segno persistente vieta il ripiego per sempre
 * (dopo una risposta buona lo scrive registraChiaveTpm, con la chiave: una scrittura sola). */
// giro 6, C4: anche lockout (TPM_20_E_LOCKOUT), TPM spento e TBS fermo; mai «Impl Type» muto (C1)
// giro 7, basso: «cng» senza HRESULT e l eccezione dell aiutante (il segno ora ha una via d uscita)
// giro 8, A12: NON E_ACCESSDENIED (0x80070005): lo rende anche un PC senza TPM (criteri, antivirus), che perderebbe il ripiego
const HRESULT_CHE_SEGNANO = Object.freeze([...HRESULT_TPM_NON_PRONTO, ...HRESULT_TPM_SPENTO, '0x80280921']);
const tpmHaRisposto = (r) => ['chiave-esportabile', 'chiave-non-nel-tpm', 'eccezione'].includes(r?.codice)
  || (r?.codice === 'cng' && normalizzaHresult(r?.hresult) === null) || HRESULT_CHE_SEGNANO.includes(normalizzaHresult(r?.hresult) ?? '');
function segnaTpmVisto(cartellaDati) {
  const file = join(cartellaDati, 'evoluzione', FILE_REGISTRO_TPM);
  if (!existsSync(file)) scriviAtomico(file, `${JSON.stringify({ versione: 1, tpmVisto: true, chiavi: [] })}\n`);
}

/**
 * Giro 7, cura 1: la via d uscita dal segno «TPM visto» (e da un rifiuto di custodia che si ripete a ogni avvio). Solo con
 * `conferma: true` (senza ⇒ `ErroreDelFirmatore('conferma-mancante')`, niente scritto); `scelta` è `'software'` (il ripiego,
 * scelto dall utente, con `AVVISO_SOFTWARE_SCELTO`) o `'riprova'` (si riprova il TPM; il ripiego da solo resta vietato).
 * Giro 8 (V25): non scrive NULLA sul disco (A3: il registro illeggibile resta com è). La scelta sta nella memoria di questo
 * processo, solo per questo avvio. `'software'` vuole un rifiuto del TPM in QUESTO avvio (`nessun-rifiuto`), nessuna chiave
 * registrata (`chiave-registrata`) e il registro leggibile (`registro-illeggibile`); `'riprova'` toglie la scelta.
 */
export function azzeraSegnoTpm({ cartellaDati, scelta, conferma } = /** @type {any} */ ({})) {
  if (conferma !== true) throw new ErroreDelFirmatore('conferma-mancante', 'azzeraSegnoTpm vuole conferma: true');
  if (!SCELTE_DOPO_IL_RIFIUTO.includes(scelta)) throw new ErroreDelFirmatore('scelta-non-valida', String(scelta));
  const cartella = chiaveDellaCartella(cartellaDati);
  if (cartella === null) throw new TypeError('cartellaDati mancante');
  if (scelta === 'riprova') { SOFTWARE_SCELTO.delete(cartella); return { scelta }; }
  const { chiavi, illeggibile } = statoRegistroTpm(cartellaDati);
  if (illeggibile) throw new ErroreDelFirmatore('registro-illeggibile', 'il registro delle chiavi TPM non si legge');
  if (chiavi.length > 0) throw new ErroreDelFirmatore('chiave-registrata', 'una sola identità per PC: si può solo riprovare il TPM');
  if (!RIFIUTATO_IN_QUESTO_AVVIO.has(cartella)) throw new ErroreDelFirmatore('nessun-rifiuto', 'il TPM non ha rifiutato in questo avvio');
  SOFTWARE_SCELTO.add(cartella);
  return { scelta };
}
// Giro 8 (V25): la memoria di QUESTO avvio, per cartella dei dati (percorso risolto). Mai sul disco.
const RIFIUTATO_IN_QUESTO_AVVIO = new Set();
const SOFTWARE_SCELTO = new Set();
const chiaveDellaCartella = (c) => (typeof c === 'string' && c !== '' ? resolve(c) : null);
// Giro 9 (firme.mjs:205-213): le chiavi che il TPM ha reso in QUESTO avvio, l ultima prova. Mai dal registro su file.
// 21/12/2026: per cartella dei dati, come le due memorie qui sopra: `cartella → Set di chiavi`.
const CHIAVI_TPM_PROVATE = new Map();
/**
 * Le chiavi `dispositivo:…` che il TPM ha reso in questo avvio per `cartellaDati` (vuoto dopo una prova del TPM fallita, o se la
 * cartella non è una stringa piena). Chiamata senza argomenti: quelle di tutte le cartelle di questo processo.
 */
export const chiaviTpmProvateInQuestoAvvio = (...quale) => Object.freeze(quale.length === 0
  ? [...new Set([...CHIAVI_TPM_PROVATE.values()].flatMap((chiavi) => [...chiavi]))]
  : [...(CHIAVI_TPM_PROVATE.get(chiaveDellaCartella(quale[0])) ?? [])]);
/** La custodia da mostrare alla persona: «trovata nel TPM di questo PC» solo dalla prova del TPM di questo avvio, nella sua cartella. */
export const descriviCustodiaDiQuestoPC = (firma, { esito, ...dove } = {}) => descriviCustodia(firma, { esito,
  chiaviTpmProvate: 'cartellaDati' in dove ? chiaviTpmProvateInQuestoAvvio(dove.cartellaDati) : chiaviTpmProvateInQuestoAvvio() });

/**
 * Il firmatore nel TPM (crea la chiave se manca). Rifiuta con `ErroreDelFirmatore`: `codice` `'tpm-assente'` (solo per gli
 * HRESULT di `HRESULT_TPM_ASSENTE`) o `'tpm-errore'` dopo 2 nuovi tentativi; `hresult` e `causa` dicono il perché.
 * Con `cartellaDati` scrive la chiave nel registro locale delle chiavi TPM e la segna provata per QUELLA cartella. Senza cartella,
 * lato prudente: la chiave firma ma non è «provata» per nessuno, e un guasto toglie le prove di tutte (non si sa di chi è).
 * Con `azione: 'apri'` non crea mai: una chiave che manca è `ErroreDelFirmatore('chiave-assente')`, ogni altro guasto resta un errore.
 */
export async function creaFirmatoreTpm({ nome = NOME_DELLA_CHIAVE, esegui = eseguiAiutanteWindows, cartellaDati = null, attesaMs = ATTESA_MS, azione = 'crea' } = {}) {
  if (typeof nome !== 'string' || !NOME_VALIDO.test(nome)) throw new TypeError('nome della chiave non valido: «TALOS-…»');
  const cartella = chiaveDellaCartella(cartellaDati);
  const segna = cartella !== null;
  const creata = await conTentativi(async () => {
    let r;
    try { r = await esegui(azione, { nome }); } catch (e) { r = { ok: false, codice: 'eccezione', dettaglio: String(e?.message ?? e) }; }
    if (azione === 'apri' && r?.codice === 'cng' && normalizzaHresult(r.hresult) === HRESULT_CHIAVE_ASSENTE) return { ok: false, codice: 'chiave-assente' };
    // giro 6, C4: un segno che non si scrive non cambia la risposta (sullo stesso disco non si scrive nemmeno il software)
    if (segna && tpmHaRisposto(r)) { try { segnaTpmVisto(cartellaDati); } catch { /* sopra */ } }
    return r;
  }, attesaMs, azione === 'apri' ? ['cng-non-consentito', 'chiave-assente'] : ['cng-non-consentito']);
  if (creata?.ok !== true) {
    const codice = eAssenzaDelTpm(creata) ? 'tpm-assente' : RIFIUTI_DI_CUSTODIA.includes(creata?.codice) ? 'chiave-tpm-rifiutata'
      : azione === 'apri' && creata?.codice === 'chiave-assente' ? 'chiave-assente' : 'tpm-errore';
    if (cartella === null) CHIAVI_TPM_PROVATE.clear(); else CHIAVI_TPM_PROVATE.delete(cartella);
    throw new ErroreDelFirmatore(codice, dettaglioDi(creata), creata);
  }
  const chiave = chiaveDaBlobPubblico(creata.pubblica);
  if (cartella !== null) CHIAVI_TPM_PROVATE.set(cartella, new Set(CHIAVI_TPM_PROVATE.get(cartella)).add(chiave));
  if (typeof cartellaDati === 'string' && cartellaDati !== '') registraChiaveTpm(cartellaDati, chiave);
  return Object.freeze({
    chiave,
    custodia: 'tpm',
    async firma(byte) {
      const ingresso = Buffer.from(byte).toString('base64');
      const r = await conTentativi(() => esegui('firma', { nome, ingresso, tempoMassimoMs: TEMPO_FIRMA_MS }), attesaMs, ['tempo-scaduto']);
      if (r?.ok !== true || typeof r.valore !== 'string') throw new ErroreDelFirmatore('tpm-errore', dettaglioDi(r), r);
      return Buffer.from(r.valore, 'base64');
    },
  });
}

/** Il ripiego: chiave P-256 software, la privata sul disco SOLO dentro DPAPI. Una sola chiave per cartella dei dati. */
export async function creaFirmatoreSoftware({ cartellaDati, esegui = eseguiAiutanteWindows, disco = {} }) {
  const file = join(cartellaDati, 'evoluzione', FILE_SOFTWARE);
  let privata;
  let chiave;
  if (existsSync(file)) {
    const scritto = JSON.parse(readFileSync(file, 'utf8'));
    const svelata = await esegui('svela', { ingresso: scritto.protetta });
    if (svelata?.ok !== true) throw new ErroreDelFirmatore('dpapi-muto', dettaglioDi(svelata), svelata);
    privata = createPrivateKey({ key: Buffer.from(svelata.valore, 'base64'), format: 'der', type: 'pkcs8' });
    chiave = chiaveDelDispositivo(createPublicKey(privata));
    if (chiave !== scritto.chiave) throw new ErroreDelFirmatore('chiave-software-diversa');
  } else {
    const coppia = generateKeyPairSync('ec', { namedCurve: 'P-256' });
    privata = coppia.privateKey;
    chiave = chiaveDelDispositivo(coppia.publicKey);
    const protetta = await esegui('proteggi', { ingresso: privata.export({ type: 'pkcs8', format: 'der' }).toString('base64') });
    if (protetta?.ok !== true) throw new ErroreDelFirmatore('dpapi-muto', dettaglioDi(protetta), protetta);
    scriviAtomico(file, `${JSON.stringify({ versione: 1, alg: 'ES256', custodia: 'software', protezione: 'dpapi-utente', chiave, protetta: protetta.valore })}\n`, { ...disco, conChiave: true });
  }
  return Object.freeze({ chiave, custodia: 'software', firma: (byte) => sign('sha256', Buffer.from(byte), { key: privata, dsaEncoding: 'ieee-p1363' }) });
}

/**
 * Sceglie il firmatore di questo PC: TPM; per l'assenza VERA del TPM il software DPAPI con avviso; per ogni altro errore
 * del TPM nessun firmatore con l'avviso «errore del TPM» (mai il ripiego in silenzio); fuori da Windows nessuno con avviso.
 * Rende `{ firmatore, stato: 'tpm' | 'firmatore-software' | 'tpm-errore' | 'chiave-assente' | 'senza-firma', avviso: { en, it } | null, motivo?, dettaglio? }`.
 * `azione: 'apri'` guarda e non crea (`chiave-assente`); con `ripiegoDaSolo: false` anche l assenza vera chiede la scelta della persona.
 */
export async function scegliFirmatore({ cartellaDati, nome = NOME_DELLA_CHIAVE, esegui = eseguiAiutanteWindows, piattaforma = process.platform, attesaMs = ATTESA_MS, azione = 'crea', ripiegoDaSolo = true }) {
  if (piattaforma !== 'win32') return { firmatore: null, stato: 'senza-firma', avviso: AVVISO_SENZA_FIRMA, motivo: 'piattaforma' };
  const cartella = chiaveDellaCartella(cartellaDati);
  // giro 8 (V25): il TPM si prova SEMPRE per primo, anche col software scelto; sano ⇒ la scelta di questo avvio cade
  const chipSano = () => { if (cartella !== null) { RIFIUTATO_IN_QUESTO_AVVIO.delete(cartella); SOFTWARE_SCELTO.delete(cartella); } };
  let e;
  try {
    const firmatore = await creaFirmatoreTpm({ nome, esegui, cartellaDati, attesaMs, azione });
    chipSano();
    return { firmatore, stato: 'tpm', avviso: null };
  } catch (errore) { e = errore; }
  if (e?.codice === 'chiave-assente') { chipSano(); return { firmatore: null, stato: 'chiave-assente', avviso: null, motivo: 'chiave-assente' }; }
  const dettaglio = String(e?.message ?? e).slice(0, 300);
  if (!(e instanceof ErroreDelFirmatore) || e.codice !== 'tpm-assente') {
    if (e?.codice === 'chiave-tpm-rifiutata') return dopoIlRifiuto({ cartellaDati, cartella, esegui, avviso: AVVISO_TPM_RIFIUTATO, motivo: e.codice, dettaglio, uscita: { causa: e.causa } });
    const avviso = e?.causa === 'cng-non-consentito' ? AVVISO_PROFILO_DI_PROVA
      : HRESULT_TPM_SPENTO.includes(normalizzaHresult(e?.hresult) ?? '') ? AVVISO_TPM_SPENTO : AVVISO_TPM_ERRORE;
    return { firmatore: null, stato: 'tpm-errore', avviso, motivo: e?.codice ?? 'tpm-errore', dettaglio };
  }
  // Un registro TPM (scritto solo dopo una chiave TPM) già presente su questo PC, anche illeggibile: il TPM c'era, quindi niente
  // seconda identità software (verifica 2, M1; verifica 3, R2). Giro 5: anche un registro vuoto (F3-F4) o un .tmp orfano (F4).
  const { motivo } = cartella === null ? { motivo: null } : statoRegistroTpm(cartellaDati);
  // Giudice 22/12: il servizio spento non dice niente del chip. Ci si ferma: solo «riprova», e una scelta del software già fatta cade.
  if ((motivo === null || motivo === 'tpm-visto') && normalizzaHresult(e.hresult) === HRESULT_SERVIZIO_TPM_SPENTO) {
    chipSano(); // toglie il rifiuto e la scelta di questo avvio: dopo, il gesto `software` è rifiutato
    return { firmatore: null, stato: 'tpm-errore', avviso: AVVISO_TPM_SERVIZIO_SPENTO, motivo: 'tpm-servizio-spento', dettaglio, scelte: SCELTE_SOLO_RIPROVA };
  }
  // giro 8: il solo segno «TPM visto» ha la via d uscita (AVVISO_TPM_VISTO, senza «riavvia TALOS»); illeggibile e interrotto no
  if (motivo === 'tpm-visto') return dopoIlRifiuto({ cartellaDati, cartella, esegui, avviso: AVVISO_TPM_VISTO, motivo, dettaglio, uscita: {} });
  // con una chiave registrata, o il registro illeggibile o interrotto, cambia solo la causa mostrata (`avvisoDelRifiuto`): il servizio spento
  const spento = normalizzaHresult(e.hresult) === HRESULT_SERVIZIO_TPM_SPENTO ? { avvisoDelRifiuto: AVVISO_TPM_SERVIZIO_SPENTO } : {};
  if (motivo) return { firmatore: null, stato: 'tpm-errore', avviso: AVVISO_TPM_REGISTRATO, motivo, dettaglio, ...spento, ...(ripiegoDaSolo ? {} : { scelte: SCELTE_SOLO_RIPROVA }) };
  if (!ripiegoDaSolo) return dopoIlRifiuto({ cartellaDati, cartella, esegui, avviso: AVVISO_SENZA_CHIP, motivo: 'tpm-assente', dettaglio, uscita: {} });
  return conIlSoftware(cartellaDati, esegui, AVVISO_FIRMATORE_SOFTWARE, 'tpm-assente');
}

async function conIlSoftware(cartellaDati, esegui, avviso, motivo) {
  try {
    return { firmatore: await creaFirmatoreSoftware({ cartellaDati, esegui }), stato: 'firmatore-software', avviso, motivo };
  } catch (e) {
    return { firmatore: null, stato: 'senza-firma', avviso: AVVISO_SENZA_FIRMA, motivo: e instanceof ErroreDelFirmatore ? e.codice : 'dpapi-errore' };
  }
}

/**
 * Giro 8 (V25): dopo un rifiuto del TPM (o il solo segno «TPM visto» col TPM che non si trova) in QUESTO avvio. Il rifiuto si
 * ricorda in memoria; il software solo se la persona l ha scelto in questo avvio, senza chiavi registrate e col registro
 * leggibile. Con una chiave registrata (o il registro illeggibile) solo `['riprova']`: una sola identità per PC.
 */
async function dopoIlRifiuto({ cartellaDati, cartella, esegui, avviso, motivo, dettaglio, uscita }) {
  const registro = cartella === null ? { chiavi: [], illeggibile: false } : statoRegistroTpm(cartellaDati);
  const conChiave = registro.illeggibile || registro.chiavi.length > 0;
  const puoScegliere = cartella !== null && !conChiave;
  if (cartella !== null) RIFIUTATO_IN_QUESTO_AVVIO.add(cartella);
  // Il rifiuto vero, anche quando a schermo va un altro avviso: la causa resta accanto alla scelta del software.
  const avvisoDelRifiuto = conChiave && avviso === AVVISO_TPM_RIFIUTATO ? AVVISO_TPM_RIFIUTATO_REGISTRATO : avviso;
  if (puoScegliere && SOFTWARE_SCELTO.has(cartella)) {
    return { ...await conIlSoftware(cartellaDati, esegui, AVVISO_SOFTWARE_SCELTO, 'ripiego-scelto'), avvisoDelRifiuto };
  }
  return { firmatore: null, stato: 'tpm-errore', avviso: conChiave ? AVVISO_TPM_RIFIUTATO_REGISTRATO : avviso, avvisoDelRifiuto, motivo, dettaglio,
    ...uscita, scelte: puoScegliere ? SCELTE_DOPO_IL_RIFIUTO : SCELTE_SOLO_RIPROVA };
}

/**
 * Giro 8, cura 2: la porta del firmatore per la finestra di TALOS su questo PC (rotta `GET|POST /api/v1/creazioni/gestione/firmatore`).
 * `avvia()` sceglie il firmatore; `stato()` dice l ultimo esito SENZA toccare il TPM; `scegli(scelta)` è il gesto della persona
 * (la rotta lo accetta solo dalla finestra del PC, con `conferma: true`), e prova sempre prima il TPM. Giudice 22/12, un gesto alla volta:
 *  - `controlla` apre la chiave e non la crea; `crea` la crea nel TPM (o riapre quella che c è). Nessuno dei due finisce nel software;
 *  - `riprova` vale solo dopo un rifiuto di questo avvio e ripete l ultimo di quei due gesti: dopo un controllo non crea niente;
 *  - `software` vuole un rifiuto di questo avvio (`azzeraSegnoTpm`), guarda nel TPM e non crea mai. Se la chiave c è si usa quella; se
 *    manca, firma software solo quando l ultimo rifiuto era di un `crea` e il TPM lo dice subito e chiaro, altrimenti `chiave-assente`
 *    (dopo un `controlla`) o `risposta-incerta`. Una risposta incerta non vale mai «manca», e la scelta cade.
 * Una chiave del TPM che prende il posto della firma software non passa in silenzio, nemmeno all avvio dopo: `chiave-comparsa`,
 * con `softwareUsato` letto nella storia: true, false, o null quando la storia non basta a dirlo.
 * `chiaveRegistrata` dice alla pagina quale tasto mostrare: un sì o un no letto dal registro, mai la chiave.
 */
export function creaPortaDelFirmatore({ cartellaDati, esegui = eseguiAiutanteWindows, piattaforma = process.platform, attesaMs = ATTESA_MS }) {
  const cartella = chiaveDellaCartella(cartellaDati);
  if (cartella === null) throw new TypeError('cartellaDati mancante');
  let ultimo = null;
  let azione = 'crea';
  let fila = Promise.resolve();
  let creaRifiutata = false; // l ultima prova di `avvia` era un `crea`, e il TPM l ha rifiutato
  let esisteva = false; // un `crea` ha detto NTE_EXISTS e nessuno ha ancora aperto quella chiave
  let guardate = 0; // quante volte questa prova ha chiesto `apri`
  const ascolta = async (cosa, opzioni) => {
    if (cosa === 'apri') guardate += 1;
    const r = await esegui(cosa, opzioni);
    if (cosa === 'crea' && normalizzaHresult(r?.hresult) === HRESULT_CHIAVE_ESISTE) esisteva = true;
    return r;
  };
  const chiaveRegistrata = () => {
    if (ultimo?.stato === 'chiave-assente') return false;
    const { chiavi, illeggibile, motivo } = statoRegistroTpm(cartellaDati);
    return chiavi.length > 0 || illeggibile || motivo === 'registro-tpm-interrotto';
  };
  let accanto = null; // la causa accanto alla scelta del software: l ultima risposta del TPM, un rifiuto o «la chiave non c è»
  const causa = () => ultimo?.stato === 'firmatore-software' ? accanto
    : ultimo?.stato === 'tpm-errore' ? causaDellAvviso(ultimo.avvisoDelRifiuto ?? ultimo.avviso) : null;
  const stato = () => ({ stato: ultimo?.stato ?? 'non-scelto', avviso: ultimo?.avviso ?? null, causa: causa(), motivo: ultimo?.motivo ?? null,
    scelte: [...(ultimo?.scelte ?? [])], custodia: ultimo?.firmatore?.custodia ?? null, chiaveRegistrata: chiaveRegistrata(),
    ...(ultimo?.softwareUsato === undefined ? {} : { softwareUsato: ultimo.softwareUsato }) });
  const prova = async (cosa, colSoftware) => {
    const note = leggiChiaviTpmDiQuestoPC(cartellaDati);
    const prima = colSoftware || ultimo?.stato === 'firmatore-software' || existsSync(join(cartellaDati, 'evoluzione', FILE_SOFTWARE));
    guardate = 0;
    const esito = await scegliFirmatore({ cartellaDati, esegui: ascolta, piattaforma, attesaMs, azione: cosa, ripiegoDaSolo: false });
    if (esito.avvisoDelRifiuto) accanto = causaDellAvviso(esito.avvisoDelRifiuto);
    if (esito.stato !== 'tpm') return esito;
    esisteva = false;
    if (note.includes(esito.firmatore.chiave)) return esito;
    const softwareUsato = softwareHaFirmato(cartellaDati); // true, false o null («non so»)
    if (!prima && softwareUsato === false) return esito;
    const avviso = softwareUsato === null ? AVVISO_CHIAVE_COMPARSA_STORIA_INCERTA : softwareUsato ? AVVISO_CHIAVE_COMPARSA_DOPO_SOFTWARE : AVVISO_CHIAVE_COMPARSA;
    return { ...esito, avviso, motivo: 'chiave-comparsa', softwareUsato };
  };
  const avvia = async () => {
    ultimo = await prova(azione, false);
    // Vale solo l ultima prova: un rifiuto vecchio, seguito da una prova senza risposta, non apre più il software (22/12).
    creaRifiutata = azione === 'crea' && (ultimo.scelte?.includes('software') === true || ultimo.motivo === 'ripiego-scelto');
    return ultimo;
  };
  /** Il gesto `software`: guarda (`apri`), non crea. Il software solo per un no chiaro; un dubbio si dice e la scelta cade. */
  const colSoftware = async () => {
    ultimo = await prova('apri', true);
    if (ultimo.stato === 'chiave-assente' && (creaRifiutata || esisteva)) { // «esisteva» e ora «manca»: risposta incerta, sotto
      RIFIUTATO_IN_QUESTO_AVVIO.add(cartella); // scegliFirmatore l ha tolto: il TPM risponde. Ma la chiave l aveva rifiutata
      if (guardate === 1 && !esisteva) {
        SOFTWARE_SCELTO.add(cartella);
        accanto = CAUSA_CHIAVE_NON_TROVATA;
        ultimo = await conIlSoftware(cartellaDati, esegui, AVVISO_SOFTWARE_SCELTO, 'ripiego-scelto');
      } else ultimo = { firmatore: null, stato: 'tpm-errore', avviso: AVVISO_RISPOSTA_INCERTA, motivo: 'risposta-incerta', scelte: SCELTE_SOLO_RIPROVA };
    }
    if (ultimo.stato === 'tpm-errore') SOFTWARE_SCELTO.delete(cartella);
  };
  const gesto = async (scelta) => {
    if (scelta === 'controlla' || scelta === 'crea') {
      SOFTWARE_SCELTO.delete(cartella);
      azione = scelta === 'crea' ? 'crea' : 'apri';
    } else {
      if (scelta === 'riprova' && ultimo?.stato !== 'tpm-errore' && !RIFIUTATO_IN_QUESTO_AVVIO.has(cartella)) throw new ErroreDelFirmatore('nessun-rifiuto', 'niente da riprovare in questo avvio');
      azzeraSegnoTpm({ cartellaDati, scelta, conferma: true });
    }
    await (scelta === 'software' ? colSoftware() : avvia());
    return stato();
  };
  return Object.freeze({
    avvia,
    stato,
    firmatore: () => ultimo?.firmatore ?? null,
    // Un gesto alla volta: due scelte insieme non fanno due chiavi software.
    scegli(scelta) {
      const esito = fila.then(() => gesto(scelta));
      fila = esito.then(() => {}, () => {});
      return esito;
    },
  });
}
