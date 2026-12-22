/* GENERATED from harness-ui/src/sfondo-per-lo-schermo.mjs by harness-ui/scripts/genera-copie-segnalazione.mjs. Do not edit: regenerate. sha256:d0f58fb221918f459c080f1b73c88614fab17cbda6df9d8bfe41bbf69cfb0159 */
/*
 * ⛔ Cura 0.2.9 (giudice, 19/12/2026 notte) — IL COMANDO IN SOTTOFONDO FINITO, COME LO VEDE LO SCHERMO.
 *   Un comando in sottofondo che finisce mentre l'agente lavora entra nella coda della sessione con i suoi fatti (`fattiUscitaSfondo`,
 *   session-registry.mjs) e la nota per il modello (`testoUscitaSfondo`, il comando fra apici inversi). La coda va al PC, al telefono e
 *   alla CLI (`talos.coda`, le risposte di accoda/rimuovi), e il comando fermato dalla persona anche nel giornale (`talos.processo-sfondo`):
 *   tutti in chiaro, e `curl -H "Authorization: Bearer sk-…" … &` mostrava il token nella striscia.
 * ⇒ Qui solo la COPIA per lo schermo: il comando con la maschera della riga dell'attrezzo del PC (`oscuraPerStruttura` sul campo del
 *   comando: il lettore di parole della carta, poi la forma larga), e la nota della voce con quel comando al posto del vero. Il modello
 *   legge sempre la voce vera (`codaMessaggi`, il record `coda` del giornale): questo modulo non la tocca.
 * Concorrenti: Hermes copre il comando di ogni notifica di un processo in sottofondo (`tools/process_registry.py:2653-2654`,
 *   `result["command"] = redact_sensitive_text(command, code_file=True)`), anche per il modello; noi solo per lo schermo.
 */
import { oscuraPerStruttura } from './forme-di-segreto.mjs';

/** Il comando di un sottofondo finito, come lo può mostrare lo schermo. Un valore che non è un testo torna com'è. */
export function comandoSfondoPerLoSchermo(comando) {
  if (typeof comando !== 'string' || !comando) return comando;
  /* R3 (19/12): il pannello Processi la chiama a ogni disegno, per ogni comando; un ricordo corto evita di rileggere lo stesso testo */
  let coperto = GIA_COPERTI.get(comando);
  if (coperto === undefined) {
    coperto = oscuraPerStruttura({ command: comando }).command;
    if (GIA_COPERTI.size >= 256) GIA_COPERTI.clear();
    GIA_COPERTI.set(comando, coperto);
  }
  return coperto;
}
const GIA_COPERTI = new Map();

/**
 * R4 (rilettura avversaria del giudice, 19/12): il RunStarted del risveglio dopo un sottofondo (`taskAnnunciato`, session-registry.mjs)
 * portava in chiaro `consegna` e `risultatiSfondo[].comando`, ed è un evento durevole (giornale, SSE, export). Qui la copia coperta;
 * il modello legge `messaggiIniziali`, che restano veri. Un annuncio che non è di un sottofondo torna com'è.
 */
export function annuncioSfondoPerLoSchermo(task) {
  if (task?.origine !== 'sfondo' || !Array.isArray(task.risultatiSfondo)) return task;
  const coppie = [];
  const risultatiSfondo = task.risultatiSfondo.map((r) => {
    const coperto = comandoSfondoPerLoSchermo(r?.comando);
    if (typeof r?.comando !== 'string' || coperto === r.comando) return r;
    coppie.push([r.comando, coperto]);
    return { ...r, comando: coperto };
  });
  if (coppie.length === 0) return task;
  let consegna = task.consegna;
  if (typeof consegna === 'string') for (const [vero, coperto] of coppie) consegna = consegna.split(vero).join(coperto);
  return { ...task, consegna, risultatiSfondo };
}

/** Una voce di coda (forma di `voceDiCoda`) per lo schermo: se è un sottofondo col comando, fatti e nota col comando coperto. */
export function voceDiCodaPerLoSchermo(voce) {
  const vero = voce?.sfondo?.comando;
  if (typeof vero !== 'string' || !vero) return voce;
  const coperto = comandoSfondoPerLoSchermo(vero);
  if (coperto === vero) return voce;
  return { ...voce, testo: String(voce.testo ?? '').split(vero).join(coperto), sfondo: { ...voce.sfondo, comando: coperto } };
}

/*
 * Cura 0.2.9 (19/12) — LA NOTA CONSEGNATA A GIRO IN CORSO. `codaMessaggiFn` (session-registry.mjs) consegna la voce di un sottofondo
 *   finito col `QueuedMessageDelivered`, durevole (giornale, SSE di PC, telefono e CLI, esportazione): ora porta la nota coperta. Il
 *   modello la legge vera dal vivo (il valore reso al kernel); dopo un RunError o una ricarica la rilegge da `voce.testiVeriDellaCoda`,
 *   che sul giornale vive in una riga `consegna-coda-vera` (`tipo`, non `type`: mai un evento, quindi mai SSE, rigiocata né
 *   esportazione), sorella della riga `coda` che già tiene il testo vero della voce in attesa.
 */
export const TIPO_CONSEGNA_VERA = 'consegna-coda-vera';

/** Il testo della consegna per lo schermo; se differisce dal vero, ricorda il vero (in RAM e con `scrivi` sul giornale). */
export function consegnaSfondoPerLoSchermo(voce, voceConsegnata, scrivi) {
  const vero = voceConsegnata?.testo;
  const schermo = voceDiCodaPerLoSchermo(voceConsegnata)?.testo;
  if (schermo === vero || typeof voceConsegnata?.id !== 'string') return schermo;
  (voce.testiVeriDellaCoda ??= new Map()).set(voceConsegnata.id, vero);
  /* una riga che non atterra lascia il modello di una ricarica con la nota coperta: lo schermo resta coperto comunque */
  try { scrivi?.(voce, { tipo: TIPO_CONSEGNA_VERA, codaId: voceConsegnata.id, testo: vero }); } catch { /* sopra */ }
  return schermo;
}

/** Il testo di un `QueuedMessageDelivered` come lo legge il modello: il vero ricordato, altrimenti quello dell'evento. */
export function testoVeroDellaConsegna(evento, veri) {
  const vero = typeof evento?.codaId === 'string' ? veri?.get(evento.codaId) : undefined;
  return typeof vero === 'string' ? vero : evento?.testo;
}

/** Le righe `consegna-coda-vera` di un giornale riletto, per codice della voce. */
export function testiVeriDalGiornale(record) {
  const veri = new Map();
  for (const r of record ?? []) if (r?.tipo === TIPO_CONSEGNA_VERA && typeof r.codaId === 'string' && typeof r.testo === 'string') veri.set(r.codaId, r.testo);
  return veri;
}
