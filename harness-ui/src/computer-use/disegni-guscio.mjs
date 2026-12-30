/*
 * I disegni sullo schermo durante l'uso del computer, la parte del server: dice al guscio quando servono (`desktop/disegni-computer-use.mjs` li fa e li
 * toglie). Owner 28/12/2026, «Interruttore, acceso»: accesi di serie, li spegne la persona (`impostazione.mjs`, campo `disegni`).
 *
 * Servono solo mentre un compito è in corso: a riposo il guscio non tiene finestre né scorciatoia. L'uso del computer spento non fa partire nessun
 * compito (`interruttore.mjs`), quindi qui non si richiede: spegnerlo a compito in corso lascia la barra con «Ferma» fino alla fine di quel compito.
 *
 * L'aiutante sceglie il suo cursore quando PARTE (`argomentiAiutante`, `TALOS_SEGNO_ACCESO`): perciò il primo `apri` di un compito aspetta che il segno
 * si veda, al più `attesaMs` in tutto; scaduta, si va avanti con il cursore dell'aiutante, come su una macchina dove il segno non c'è.
 * Messaggi: server ⇒ guscio `{ tipo: 'cu-disegni', attivi, subito? }`; guscio ⇒ server `{ tipo: 'cu-disegni-pronti', segno }`, e il già noto
 * `{ tipo: 'segno', acceso }` che `desktop/child-bootstrap.mjs` scrive nell'ambiente prima di ogni altro ascoltatore. La barra che si toglie da sotto un
 * clic del modello (`cu-barra`) sta in `barra-fuori-strada.mjs`.
 */
import { creaBarraFuoriStrada } from './barra-fuori-strada.mjs';

/**
 * @param {{ impostazione: { disegni: () => boolean, quandoCambia: (fn: () => void) => any }, sessioneAttiva?: any, processo?: any, ambiente?: any, attesaMs?: number, attesaBarraMs?: number }} o
 * @returns {null | { avvolgi: (cliente: any) => any }} `null` senza un guscio che ascolta (il server da solo, il browser).
 */
export function creaDisegniGuscio({ impostazione, sessioneAttiva = null, processo = process, ambiente = process.env, attesaMs = 3000, attesaBarraMs }) {
  if (typeof processo?.send !== 'function') return null;
  let prese = 0; // compiti in corso, più quelli che stanno aprendo l'aiutante
  let detto = false; let risposta = null;
  const svegli = new Set();

  const manda = (messaggio) => { try { processo.send(messaggio, () => {}); } catch { /* il guscio è andato */ } };
  const barra = creaBarraFuoriStrada({ manda, accesi: () => detto, attesaMs: attesaBarraMs });
  const voluti = () => (prese > 0 || sessioneAttiva?.istantanea?.().attivo === true) && impostazione.disegni() === true;
  const siVede = () => ambiente.TALOS_SEGNO_ACCESO === '1';
  function rivedi() {
    const ora = voluti();
    if (ora === detto) return;
    detto = ora;
    if (ora) risposta = null;
    manda({ tipo: 'cu-disegni', attivi: ora });
  }

  processo.on('message', (m) => {
    barra.messaggio(m);
    if (m?.tipo === 'cu-disegni-pronti') risposta = { segno: m.segno === true };
    else if (m?.tipo !== 'segno') return;
    for (const sveglia of [...svegli]) sveglia();
  });
  sessioneAttiva?.ascolta?.(rivedi);
  impostazione.quandoCambia(() => {
    if (impostazione.disegni() === true) { rivedi(); return; }
    detto = false;
    manda({ tipo: 'cu-disegni', attivi: false, subito: true }); // anche durante la breve attesa di fine compito del guscio
    barra.spenti();
  });

  const attendi = (vero, fine) => new Promise((resolve) => {
    const chiudi = (esito) => { clearTimeout(timer); svegli.delete(sveglia); resolve(esito); };
    const sveglia = () => { if (vero() || !detto) chiudi(vero()); };
    const timer = setTimeout(() => chiudi(false), Math.max(0, fine - Date.now()));
    svegli.add(sveglia);
    sveglia();
  });

  /** ⇒ il segno si vede, o non può vedersi, o il tempo è finito: l'aiutante può partire. */
  async function prepara(cliente) {
    const fine = Date.now() + attesaMs;
    if (!await attendi(() => risposta !== null, fine) || !risposta?.segno || siVede()) return;
    // un aiutante a riposo col SUO cursore terrebbe nascosto il segno (mai due): si chiude, e riparte senza
    const stato = cliente.stato?.();
    if (stato?.vivo && stato.compiti === 0) cliente.chiudi();
    await attendi(siVede, fine);
  }

  function presa() {
    let resa = false;
    prese += 1; rivedi();
    return () => { if (resa) return; resa = true; prese -= 1; rivedi(); };
  }

  return {
    /** Lo stesso cliente dell'aiutante, che tiene accesi i disegni da quando un compito lo apre a quando il compito lo rilascia. */
    avvolgi(cliente) {
      return {
        ...cliente,
        /** `zona`: dove arriva il mouse vero (`zonaDellInput`); assente, la chiamata passa com'è. */
        chiama: (nome, args, segnale, controlla, zona = null) => barra.conLaBarraFuori(zona, segnale, () => cliente.chiama(nome, args, segnale, controlla)),
        /** La finestra della barra, che non sta mai fra il modello e il suo bersaglio; `null` se non c'è o non si scansa. */
        barra: () => barra.finestra(),
        async apri(...argomenti) {
          if (cliente.stato?.().compiti > 0) return cliente.apri(...argomenti); // a compito in corso non si aspetta niente
          const rendi = presa();
          try {
            if (detto) await prepara(cliente);
            return await cliente.apri(...argomenti);
          } finally { setImmediate(rendi); } // chi apre chiama `compito()` subito dopo: i disegni non si spengono in mezzo
        },
        compito(...argomenti) {
          const rilascia = cliente.compito(...argomenti); const rendi = presa();
          return () => { try { return rilascia(); } finally { rendi(); } };
        },
      };
    },
  };
}
