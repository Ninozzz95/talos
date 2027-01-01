/* GENERATED from harness-ui/src/segreti-viste.mjs by harness-ui/scripts/genera-copie-segnalazione.mjs. Do not edit: regenerate. sha256:8a51db390dcd34ed65a1d8be943eea3517441fa3bfa4d7fa3cf25387fdefe84e */
/*
 * Le viste di un testo con gli a capo SCRITTI e l unione dei tratti coperti per posizione, più i due segni che la copertura lascia
 *   (SEGRETO_OSCURATO e AVVISO_ESECUZIONE). Le regole sui segreti restano in forme-di-segreto.mjs, che è la porta pubblica.
 * In fondo c'è il lettore delle chiavi private in un comando: inizio e fine del blocco glieli passa forme-di-segreto.mjs.
 * Sta da solo per il tetto di righe di un sorgente (27/12/2026, solo spostamento). Non importa NIENTE: CLI, telefono e frontend ne
 *   ricevono una copia generata da harness-ui/scripts/genera-copie-segnalazione.mjs, e la copia deve restare pura.
 */
export const SEGRETO_OSCURATO = '[redacted]';
/* Solo per la vista. */
export const AVVISO_ESECUZIONE = ' [questo valore viene eseguito]';
/* Dove la copia di una lettura ha coperto il testo: la copia è il testo con dei tratti sostituiti da SEGRETO_OSCURATO e l avviso
   AVVISO_ESECUZIONE aggiunto. null se non si allinea (allora l unione copre tutto). */
export function copertiDellaLettura(testo, copia) {
  const tratti = copia.split(SEGRETO_OSCURATO).map((t) => {
    const pezzi = t.split(AVVISO_ESECUZIONE), avvisi = [];
    let lungo = 0;
    for (let k = 0; k < pezzi.length - 1; k++) avvisi.push(lungo += pezzi[k].length);
    return { letterale: pezzi.join(''), avvisi };
  });
  const coperti = [], avvisi = [];
  let pos = 0;
  for (let k = 0; k < tratti.length; k++) {
    const { letterale, avvisi: dentro } = tratti[k];
    const ultimo = k === tratti.length - 1;
    const at = k === 0 ? (testo.startsWith(letterale) ? 0 : -1)
      : ultimo ? (testo.endsWith(letterale) && testo.length - letterale.length >= pos ? testo.length - letterale.length : -1)
        : testo.indexOf(letterale, pos);
    if (at < 0) return null;
    if (k > 0) coperti.push([pos, at]);
    for (const a of dentro) avvisi.push(at + a);
    pos = at + letterale.length;
  }
  return pos === testo.length ? { coperti, avvisi } : null;
}
export function conITrattiCoperti(testo, coperto, avvisi) {
  let fuori = '';
  for (let i = 0; ;) {
    if (i < testo.length && coperto[i]) {
      const inizio = i;
      while (i < testo.length && coperto[i]) i++;
      fuori += SEGRETO_OSCURATO;
      if ([...avvisi].some((a) => a > inizio && a <= i)) fuori += AVVISO_ESECUZIONE;
      continue;
    }
    if (avvisi.has(i) && !fuori.endsWith(AVVISO_ESECUZIONE)) fuori += AVVISO_ESECUZIONE;
    if (i >= testo.length) return fuori;
    fuori += testo[i++];
  }
}
/*
 * 0.2.10, coda 149: la lettera di un a capo SCRITTO (`\n`, `\t`, `\r\n`, con una o più barre) è attaccata alla parola dopo, e il confine a
 *   sinistra delle forme e dei nomi fallisce. Hermes cerca su una copia ripulita e copre il tratto nell'originale
 *   (`hermes-agent-2026-12-02/agent/redact.py:1533` con `agent/redact_control_split.py`). Qui un punto solo: la
 *   lettura di sempre resta e viene prima; poi, solo se il testo coperto ha ancora un a capo scritto, si rilegge una vista del testo di partenza, lunga uguale,
 *   in cui è uno spazio o un a capo vero, e i tratti coperti in più si uniscono per posizione. Mai una vista del testo già coperto: dopo un
 *   `[redacted]` una seconda passata prende altre parole. Ci si torna solo se una lettura non si allinea. Il resto resta byte per byte.
 *   Su un comando le viste sono due (spazio e a capo vero, giudice 27/12): si copre ciò che si coprirebbe già con una delle due.
 */
/* Giro 1e, punto 2: un colore, vero o scritto. Dopo ogni «;» serve una cifra: `\x1b[0;calc.exe` resta com'è, lì una shell può eseguire calc.exe. */
const COLORE = String.raw`(?:\x1b|(?<!\\)\\+(?:u001[bB]|x1[bB]|033))\[\??\d*(?:[;:]\d+)*[A-Za-z]`;
/* Giro 1e, punto 3: a capo e tabulazione scritti in cifre. */
const A_CAPO_IN_CIFRE = String.raw`(?<!\\)\\+(?:u000[aAdD9]|x0[aAdD9])`;
const A_CAPO_CON_LETTERA = String.raw`(?<!\\)\\+[nrt]`;
export const HA_UN_A_CAPO_SCRITTO = new RegExp([A_CAPO_CON_LETTERA, COLORE, A_CAPO_IN_CIFRE].join('|'), 'u');
const A_CAPO_SCRITTO = new RegExp([A_CAPO_CON_LETTERA, A_CAPO_IN_CIFRE].join('|'), 'gu');
const COLORI = new RegExp(COLORE, 'gu');
const senzaColori = (testo) => testo.replace(COLORI, (s) => ' '.repeat(s.length));
export const conACapoVeri = (testo) => senzaColori(testo).replace(A_CAPO_SCRITTO, (s) => `${' '.repeat(s.length - 1)}\n`);
export const conSpazi = (testo) => senzaColori(testo).replace(A_CAPO_SCRITTO, (s) => ' '.repeat(s.length));
const comeSta = (testo) => ({ letto: testo, tolti: [] });
export function rileggiGliACapoScritti(testo, coperta, viste, rileggi, carta = false, leggi = comeSta) {
  if (!HA_UN_A_CAPO_SCRITTO.test(coperta)) return coperta;
  const unione = unisciLeViste(testo, coperta, viste, rileggi, carta, leggi);
  if (unione !== null || carta) return unione ?? coperta;
  return unisciLeViste(coperta.split(AVVISO_ESECUZIONE).join(''), coperta, viste, rileggi, carta) ?? SEGRETO_OSCURATO;
}
/* partenza: di ogni carattere letto, dov era. arrivo: per ogni posto di partenza, quanti caratteri letti gli stanno prima. */
function posizioniDeiLetti(lungo, tolti) {
  const partenza = new Uint32Array(lungo - tolti.length + 1), arrivo = new Uint32Array(lungo + 1);
  let letti = 0;
  for (let i = 0, k = 0; i <= lungo; i++) {
    arrivo[i] = letti;
    if (tolti[k] === i) k++;
    else partenza[letti++] = i;
  }
  return { partenza, arrivo };
}
/* Il testo con i tratti coperti da ALMENO una lettura; null se una non si allinea. Ogni lettura è [copia, letto?, tolti?]: la copia si allinea
   al testo letto e i tratti tornano alle posizioni di partenza. Un «^» tolto dentro un tratto, o attaccato a un tratto, si copre con lui. */
export function unisciLeLetture(testo, letture) {
  const coperto = new Uint8Array(testo.length), avvisi = new Set();
  for (const [copia, letto = testo, tolti = []] of letture) {
    const letta = copertiDellaLettura(letto, copia);
    if (!letta) return null;
    const { partenza } = posizioniDeiLetti(testo.length, tolti), via = new Set(tolti);
    for (const [da, a] of letta.coperti) {
      if (a <= da) continue;
      let inizio = partenza[da], fine = partenza[a - 1] + 1;
      while (via.has(inizio - 1)) inizio--;
      while (via.has(fine)) fine++;
      coperto.fill(1, inizio, fine);
    }
    for (const a of letta.avvisi) avvisi.add(a > 0 ? partenza[a - 1] + 1 : 0);
  }
  return conITrattiCoperti(testo, coperto, avvisi);
}
/* La copia di oggi più i tratti che copre anche l altra: solo coperture in più, e se una non si allinea resta quella di oggi. */
export function piuCoperto(testo, oggi, altra) {
  if (altra === testo || altra === oggi) return oggi;
  /* una passata su un testo già coperto può lasciare la «]» del nostro segno: senza quella si allinea */
  const copia = [oggi, oggi.split(`${SEGRETO_OSCURATO}]`).join(SEGRETO_OSCURATO)].find((c) => copertiDellaLettura(testo, c));
  const insieme = copia === undefined ? null : unisciLeLetture(testo, [[copia], [altra]]);
  return insieme === null || insieme === unisciLeLetture(testo, [[copia]]) ? oggi : insieme;
}
/* L unione di due letture dello stesso testo in cui la seconda non perde mai niente: se non si allineano vale lei. */
export function maiMenoDi(testo, oggi, prima) {
  const allineata = (copia) => [copia, copia.split(`${SEGRETO_OSCURATO}]`).join(SEGRETO_OSCURATO)].find((c) => copertiDellaLettura(testo, c));
  const nuova = allineata(oggi), vecchia = allineata(prima);
  if (nuova === undefined || vecchia === undefined) return prima;
  const insieme = unisciLeLetture(testo, [[nuova], [vecchia]]);
  return insieme === unisciLeLetture(testo, [[nuova]]) ? oggi : insieme;
}
/* Un percorso con dentro una chiave si copre INTERO: coprire solo la chiave lo spezza, e il pezzo rimasto non sembra più un percorso.
   `coperta` identica se i percorsi, letti dopo, coprono già tutto; altrimenti `segno` dove c'era solo un percorso (27/12/2026). */
export function conIPercorsiInteri(testo, coperta, percorsi, segno) {
  if (coperta === testo) return coperta;
  const passa = (t) => percorsi.reduce((s, forma) => s.replace(forma, SEGRETO_OSCURATO), t);
  const oggi = passa(coperta), insieme = piuCoperto(testo, oggi, passa(testo));
  if (insieme === oggi) return coperta;
  const segreti = copertiDellaLettura(testo, coperta)?.coperti, tutti = copertiDellaLettura(testo, insieme)?.coperti;
  if (!segreti || !tutti) return insieme;
  let fuori = '', pos = 0, k = 0;
  for (const [da, a] of tutti) {
    while (k < segreti.length && segreti[k][1] <= da) k++;
    fuori += testo.slice(pos, da) + (k < segreti.length && segreti[k][0] < a ? SEGRETO_OSCURATO : segno);
    pos = a;
  }
  return fuori + testo.slice(pos);
}
/* I tratti di coperta più quelli delle viste di testo; coperta identica se le viste non aggiungono niente, null se una lettura non si allinea. */
function unisciLeViste(testo, coperta, viste, rileggi, carta, leggi = comeSta) {
  const base = leggi(testo), prima = copertiDellaLettura(base.letto, coperta);
  if (!prima) return null;
  const coperto = new Uint8Array(base.letto.length), avvisi = new Set(prima.avvisi);
  for (const [da, a] of prima.coperti) coperto.fill(1, da, a);
  let inPiu = false;
  for (const fai of viste) {
    const vista = fai(testo), copia = rileggi(vista), { letto, tolti } = leggi(vista);
    if (copia === letto || copia === fai(coperta)) continue;
    const letta = copertiDellaLettura(letto, copia);
    if (!letta) { if (carta) continue; return null; }
    const { partenza } = posizioniDeiLetti(vista.length, tolti), { arrivo } = posizioniDeiLetti(testo.length, base.tolti);
    for (const [da, a] of letta.coperti) {
      const fine = a > da ? arrivo[partenza[a - 1] + 1] : 0;
      for (let i = arrivo[partenza[da]]; i < fine; i++) if (!coperto[i]) { coperto[i] = 1; inPiu = true; }
    }
    for (const a of letta.avvisi) avvisi.add(arrivo[partenza[a]]);
  }
  return inPiu ? conITrattiCoperti(base.letto, coperto, avvisi) : coperta;
}

/* Carta di un comando (174, 177, 179). I riconoscitori identificano l'INIZIO di un segreto.
   Solo fineLetterale decide dove fermarsi. Si riparte da lì, anche se la parola continua:
   nella parte eseguibile ci può essere un altro segreto. La ricevuta e la prosa restano larghe. */
export const SINTASSI = /[$\x60{}();&|<>\r\n\u2028\u2029]/u;

/* Un BEGIN non dà licenza di coprire il testo fino a END. Ogni riga deve avere
   la forma di una riga di chiave. Una riga diversa interrompe la lettura. */
const RIGA_PEM = /[A-Za-z][A-Za-z-]{0,31}: [^\r\n\\$\x60{}();&|<>\u2028\u2029]*|[A-Za-z0-9+/]+={0,2}/uy;
export const SEPARATORE_PEM_DI_PRIMA = /(?:\r\n|[\n\r\u2028\u2029]|(?:\\r)?\\n)+/uy;
const SEPARATORE_PEM = /(?:\r\n|[\n\r\u2028\u2029]|(?:\\+r)?\\+n)+/uy;
export function oscuraPemNelComando(testo, INIZIO_PEM, FINE_PEM, separatore = SEPARATORE_PEM) {
  let fuori = '', da = 0, m;
  while ((m = INIZIO_PEM.exec(testo)) !== null) {
    fuori += testo.slice(da, m.index) + SEGRETO_OSCURATO;
    da = INIZIO_PEM.lastIndex;
    while (da < testo.length) {
      separatore.lastIndex = da;
      const sep = separatore.exec(testo)?.[0] ?? '';
      const pos = da + sep.length;
      FINE_PEM.lastIndex = RIGA_PEM.lastIndex = pos;
      if (FINE_PEM.test(testo)) {
        fuori += sep + (sep ? SEGRETO_OSCURATO : '');
        da = FINE_PEM.lastIndex;
        break;
      }
      const riga = RIGA_PEM.exec(testo)?.[0];
      if (!riga || (riga.length < 16 && riga.length % 4 && !/[:=]/u.test(riga))) break;
      // Una parola breve in una riga di shell può essere il programma stesso (curl, calc).
      if (sep && /^[a-z]{1,15}$/u.test(riga)) break;
      const fine = RIGA_PEM.lastIndex;
      separatore.lastIndex = fine;
      if (fine < testo.length && !/["']/u.test(testo[fine]) && !SINTASSI.test(testo[fine]) && !separatore.test(testo)) break;
      if (sep) fuori += sep + SEGRETO_OSCURATO;
      da = fine;
    }
    INIZIO_PEM.lastIndex = da;
  }
  return da ? fuori + testo.slice(da) : testo;
}
