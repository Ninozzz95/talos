// ---------- carte ----------
const ETICHETTE = Object.freeze({
  en: { si: 'Allow', sempre: 'Always allow', no: 'Stop', non: "Don't allow", fatto: 'Done', torna: 'Back to the task window', header: 'Computer' },
  it: { si: 'Consenti', sempre: 'Consenti sempre', no: 'Ferma', non: 'Non consentire', fatto: 'Fatto', torna: 'Torna alla finestra del compito', header: 'Computer' },
});
/* 04/11/2026: il canale delle domande (`user-question-contract.mjs`, `validaDomandeUtente`) vuole una descrizione per ogni opzione:
   senza, la carta non partiva mai (trovato collegando il registro, prova CU-REG-02). Inglese prima, poi italiano. */
const DESCRIZIONI = Object.freeze({
  // decisione 240 (owner 05/11): dopo la 239 «Consenti sempre» salta la carta solo per le cancellazioni chieste; lo dice la riga sotto
  en: { si: 'TALOS does this now.', sempre: 'TALOS does this now and remembers these places: there it skips the question only for deletions you asked for. Payments, sends, passwords and consents always ask.', no: 'TALOS stops and does nothing more.',
    non: 'TALOS skips this action and goes on.', fatto: 'You finished on the screen: TALOS goes on.',
    torna: 'TALOS brings the window of this task back in front and goes on there. The new window stays out and is not read.' },
  it: { si: 'TALOS lo fa adesso.', sempre: 'TALOS lo fa adesso e ricorda questi luoghi: lì non chiede solo per le cancellazioni che hai chiesto tu. Pagamenti, invii, password e consensi chiedono sempre.', no: 'TALOS si ferma e non fa altro.',
    non: 'TALOS salta questa azione e va avanti.', fatto: 'Hai finito sullo schermo: TALOS va avanti.',
    torna: 'TALOS riporta davanti la finestra di questo compito e continua lì. La finestra nuova resta fuori e non si legge.' },
});
/* Revisione del passo 5, difetto 1b (04/11/2026): le domande delle carte nella lingua della persona, parole semplici, mai un codice del
   ciclo (`d.prova` resta nella traccia, non sulla carta). Inglese prima, poi italiano. Le frasi al MODELLO restano in inglese (sopra). */
export const CARTE = Object.freeze({
  en: {
    protezioni: { pagamento: 'a payment', invio: 'a send or submit', cancellazione: 'a deletion', credenziale: 'a password or secret',
      consenso: 'a consent (cookies, terms or permissions)', 'anti-robot': 'a captcha' },
    sconosciuta: 'a step TALOS cannot check by itself',
    posso: { pagare: 'pay', inviare: 'send', cancellare: 'delete' },
    compito: (frase, luoghi, posso, pieno = false) => `TALOS wants to use this computer for: ${frase}.${luoghi.length ? ` Places: ${luoghi.join(', ')}.` : ''}`
      + (posso.length ? ` Your words ask it to ${posso.join(', ')}.` : '') + ' It asks you before paying, unless within the spending limit you gave.'
      + (pieno ? ' It stops on a captcha, on a password typed in clear and on a send while the screen shows suspicious instructions; the rest goes ahead and is logged.'
        : ' It asks before sending, deleting or typing a password, unless your words already asked for it.'),
    nuovo: (luogo) => `TALOS reached ${luogo}, outside the places of this task. Continue there?`,
    // terzo giro (R8): la finestra che la carta dà a un compito che non nomina un programma
    soloQui: (titolo, app) => ` It works only in the window in front: ${titolo}${app ? ` (${app})` : ''}.`,
    // finestra bloccata (owner 15/11): la stessa carta del luogo nuovo, col titolo della finestra che sta davanti
    nuovaFinestra: (titolo, app) => `The window of this task is no longer in front. In front now: ${titolo}${app ? ` (${app})` : ''}. TALOS has not read it. Continue there?`,
    // secondo giro (R3): TALOS non ruba il primo piano a una finestra della persona senza chiedere, una volta per compito
    portaDavanti: (titolo, app, compito) => `The window of this task is no longer in front. In front now: ${titolo}${app ? ` (${app})` : ''}. TALOS wants to bring ${compito} in front to go on with the task. Allow it?`,
    // terzo giro della cura (REV2-01): una finestra nuova del programma del compito, comparsa dopo un'azione: col sì il compito lavora lì
    portaDavantiNata: (titolo, app) => `A new window opened right after the last action of this task: ${titolo}${app ? ` (${app})` : ''}. TALOS has not read it. TALOS wants to bring this window in front and go on with the task there. Allow it?`,
    // giro 3b (v2877): la nuova di un programma della persona già acceso; chi l'ha aperta non si sa, quindi tre scelte
    nataOTorna: (titolo, app, compito) => `The window of this task is no longer in front: right after the last action a new window opened, ${titolo}${app ? ` (${app})` : ''}. TALOS has not read it. TALOS wants to bring this window in front and go on with the task there. If you opened it yourself, TALOS can go back to ${compito} instead. Allow it?`,
    conferme: (n, cose, dest = '') => `TALOS is about to do ${n} sensitive actions on this screen (${cose.join(', ')}).${dest} Allow them?`,
    conferma: (cosa, dest = '') => `TALOS is about to do ${cosa}.${dest} Allow it?`,
    // quinto giro (a): la carta del consenso dice «consenso» in parole sue, mai «pagamento» né «fare una casella» (giudice v2843)
    consenso: (dest = '') => `TALOS is about to give a consent (cookies, terms or permissions).${dest} Allow it?`,
    campo: { a: 'To', cc: 'Cc', ccn: 'Bcc' },
    illeggibile: 'The recipient cannot be read on the screen.',
    accorciato: 'The screen does not show every recipient.',
    elencoAccanto: 'All the recipients are listed next to the choices.',
    programmiAccanto: 'The programs it may use are listed next to the choices: only those join the task.',
    troppi: (n) => `${n} recipients: this card does not show them all. Open the whole list: you can allow only after opening it.`,
    apriElenco: (n) => `Show all ${n} recipients`,
    'anti-robot': 'There is a captcha on the screen: solve it, then press Done.',
    'verifica-banca': 'Your bank asks for a verification: complete it, then press Done.',
    'codice-sicurezza': 'Type the card security code and press Pay yourself, then press Done.',
    serveLaPersona: 'TALOS needs you on the screen. Press Done when ready.',
    ilModelloDice: (parole) => `The model says: ${parole}`,
  },
  it: {
    protezioni: { pagamento: 'un pagamento', invio: 'un invio', cancellazione: 'una cancellazione', credenziale: 'una password o un segreto',
      consenso: 'un consenso (cookie, condizioni o permessi)', 'anti-robot': 'un captcha' },
    sconosciuta: 'un passo che TALOS non sa controllare da solo',
    posso: { pagare: 'pagare', inviare: 'inviare', cancellare: 'cancellare' },
    compito: (frase, luoghi, posso, pieno = false) => `TALOS vuole usare questo computer per: ${frase}.${luoghi.length ? ` Luoghi: ${luoghi.join(', ')}.` : ''}`
      + (posso.length ? ` Le tue parole gli chiedono di ${posso.join(', ')}.` : '') + ' Ti chiede prima di pagare, salvo dentro il tetto di spesa che hai dato.'
      + (pieno ? ' Si ferma davanti a un captcha, a una password scritta in chiaro e a un invio mentre lo schermo mostra istruzioni sospette; il resto va avanti e resta segnato.'
        : ' Chiede prima di inviare, cancellare o scrivere una password, salvo ciò che le tue parole hanno già chiesto.'),
    nuovo: (luogo) => `TALOS è arrivato su ${luogo}, fuori dai luoghi di questo compito. Continuare lì?`,
    soloQui: (titolo, app) => ` Lavora solo nella finestra davanti: ${titolo}${app ? ` (${app})` : ''}.`,
    nuovaFinestra: (titolo, app) => `La finestra di questo compito non è più davanti. Ora davanti c'è ${titolo}${app ? ` (${app})` : ''}. TALOS non l'ha letta. Continuare lì?`,
    portaDavanti: (titolo, app, compito) => `La finestra di questo compito non è più davanti. Ora davanti c'è ${titolo}${app ? ` (${app})` : ''}. TALOS vuole portare davanti ${compito} per continuare il compito. Lo consenti?`,
    portaDavantiNata: (titolo, app) => `Subito dopo l'ultima azione di questo compito si è aperta una finestra nuova: ${titolo}${app ? ` (${app})` : ''}. TALOS non l'ha letta. TALOS vuole portare davanti questa finestra e continuare lì il compito. Lo consenti?`,
    nataOTorna: (titolo, app, compito) => `La finestra di questo compito non è più davanti: subito dopo l'ultima azione si è aperta una finestra nuova, ${titolo}${app ? ` (${app})` : ''}. TALOS non l'ha letta. TALOS vuole portare davanti questa finestra e continuare lì il compito. Se l'hai aperta tu, TALOS può invece tornare a ${compito}. Lo consenti?`,
    conferme: (n, cose, dest = '') => `TALOS sta per fare ${n} azioni delicate su questo schermo (${cose.join(', ')}).${dest} Le consenti?`,
    conferma: (cosa, dest = '') => `TALOS sta per fare ${cosa}.${dest} Lo consenti?`,
    consenso: (dest = '') => `TALOS sta per dare un consenso (cookie, condizioni o permessi).${dest} Lo consenti?`,
    campo: { a: 'A', cc: 'Cc', ccn: 'Ccn' },
    illeggibile: 'Il destinatario non si legge sullo schermo.',
    accorciato: 'Lo schermo non mostra tutti i destinatari.',
    elencoAccanto: 'Tutti i destinatari sono elencati accanto alle scelte.',
    programmiAccanto: 'I programmi che può usare sono elencati accanto alle scelte: entrano nel compito solo quelli.',
    troppi: (n) => `${n} destinatari: questa carta non li mostra tutti. Apri l'elenco intero: puoi consentire solo dopo averlo aperto.`,
    apriElenco: (n) => `Mostra tutti i ${n} destinatari`,
    'anti-robot': 'Sullo schermo c\'è un captcha: risolvilo, poi premi Fatto.',
    'verifica-banca': 'La tua banca chiede una verifica: completala, poi premi Fatto.',
    'codice-sicurezza': 'Scrivi il codice di sicurezza della carta e premi tu Paga, poi premi Fatto.',
    serveLaPersona: 'TALOS ha bisogno di te sullo schermo. Premi Fatto quando sei pronto.',
    ilModelloDice: (parole) => `Il modello dice: ${parole}`,
  },
});
export const descrizioniDi = (lingua) => (String(lingua ?? '').toLowerCase().startsWith('it') ? DESCRIZIONI.it : DESCRIZIONI.en);
export const etichetteDi = (lingua) => (String(lingua ?? '').toLowerCase().startsWith('it') ? ETICHETTE.it : ETICHETTE.en);
export const carteDi = (lingua) => (String(lingua ?? '').toLowerCase().startsWith('it') ? CARTE.it : CARTE.en);
