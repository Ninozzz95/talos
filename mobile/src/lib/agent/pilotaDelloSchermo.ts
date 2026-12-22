import { talosFraseDaDire } from '@/lib/agent/voceDelPilota'
import { talosCurrentLocale } from '@/i18n'
import { talosLeggiOrdinale, talosNesimoInLista } from '@/lib/agent/trovaElemento'
import { talosTracciaFuori } from '@/lib/device/traccia'
import { talosConsentibile, talosPassoDaConsentire, talosStessoPasso, type TalosImprontaDelPasso } from '@/lib/agent/passoConsentito'
import {
    talosLeggiAzione,
    talosOsservazione,
    talosRigaDiStoria,
    type TalosAzione,
    type TalosElementoSchermo,
    type TalosFinestraSchermo,
    type TalosMotivoScarto,
} from '@/lib/agent/passoDelloSchermo'

/**
 * ⭐⭐ IL CICLO: guarda, decide, tocca, racconta — e sa QUANDO SMETTERE.
 *
 * ## ⛔ I tetti non sono prudenza: sono la funzione
 *
 * Un agente che tocca lo schermo di un'altra persona senza un tetto non è un
 * agente, è un guasto che si ripete. Ce ne sono quattro, e ognuno esiste per un
 * modo diverso di non finire mai:
 *
 * | tetto              | il guasto che ferma                                   |
 * |--------------------|-------------------------------------------------------|
 * | passi              | il modello gira in tondo fra due schermate             |
 * | tempo              | ogni passo è lento, e venti passi lenti sono infiniti  |
 * | fallimenti di fila | tocca un elemento che non risponde, e insiste          |
 * | **la mano**        | la persona è tornata, e il telefono è suo              |
 *
 * ⛔ Il quarto non è un tetto: è un DIRITTO. Se una mano vera tocca lo schermo
 * si smette **subito**, senza finire il passo — misurato che un dito produce
 * byte sul pannello e i nostri tocchi iniettati zero (vedi `TalosDitoVero`).
 *
 * ## ⛔ E se il freno non è armato NON SI PARTE
 *
 * `frenoArmato = false` non vuol dire «nessuno ha toccato»: vuol dire «non lo
 * so». Partire senza saperlo significa che la persona può riprendere in mano il
 * telefono e trovarselo pilotato — quindi si rifiuta di cominciare, e si dice
 * perché.
 *
 * ⛔⛔ E questa regola, giusta, aveva SPENTO la funzione. Il freno era uno solo
 * e leggeva `/dev/input`, che vuole l'identità della shell: su un telefono senza
 * il ponte adb acceso rispondeva sempre `false`, e il pilota non partiva mai. La
 * prima corsa vera del 2026-08-10 era riuscita solo perché quel comando l'avevo
 * avviato **io** da un adb esterno — cioè la funzione «funzionava» su un
 * dispositivo su cui nessun'altra persona si troverà mai.
 *
 * Ora i freni sono due (vedi `TalosOcchio` e `ponteSchermo`), e il secondo vive
 * nel servizio di accessibilità che il pilota richiede comunque per **vedere**
 * lo schermo. ⇒ Se TALOS può vedere lo schermo, TALOS può sentire la tua mano,
 * e questo rifiuto torna a essere quello che deve essere: un invariante che non
 * scatta mai, non l'interruttore generale della funzione.
 *
 * ## Perché tutto passa da porte iniettate
 *
 * Il ciclo non conosce né il ponte, né il modello, né la voce: li riceve. Così
 * ogni tetto si prova SENZA un telefono, che è l'unico modo di provarli tutti —
 * far scadere davvero due minuti in una suite non lo fa nessuno, e un tetto che
 * nessuno prova è un commento.
 */
export interface TalosLimitiDelPilota {
    /** Quanti passi al massimo. */
    passi: number
    /** Quanto può durare l'intera corsa. */
    millisecondi: number
    /** Quante azioni fallite di fila prima di arrendersi. */
    fallimentiDiFila: number
}

/**
 * I valori predefiniti.
 *
 * ⛔ `fallimentiDiFila: 2` è una DECISIONE dell'owner (2026-08-10: «retry 2 poi
 * stop»), non un numero pescato: al terzo tentativo uguale non sta succedendo
 * niente di nuovo, e insistere su uno schermo altrui è il modo di fare danni.
 */
export const TALOS_LIMITI_PREDEFINITI: Readonly<TalosLimitiDelPilota> = Object.freeze({
    passi: 20,
    millisecondi: 120_000,
    fallimentiDiFila: 2,
})

export type TalosFineCorsa =
    /**
     * ⛔ `esito` porta ciò che il modello ha DICHIARATO: `fine` significava due
     * cose opposte — raggiunto e impossibile — e chi leggeva diceva «Fatto» a
     * tutte e due. Vedi `TalosAzione.esito`.
     */
    | { motivo: 'fine', testo?: string, esito?: 'riuscito' | 'fallito' }
    | { motivo: 'mano-sullo-schermo', passo: number }
    | { motivo: 'freno-non-armato' }
    | { motivo: 'occhio-chiuso' }
    | { motivo: 'troppi-passi' }
    | { motivo: 'tempo-scaduto' }
    | { motivo: 'troppi-fallimenti', ultimo?: string }
    /**
     * ⛔ `dettaglio` porta i primi caratteri di CIÒ CHE IL MODELLO HA DETTO.
     *
     * Senza, la traccia dice «non ho capito» e tace su cosa non ha capito — e
     * «nessunJson» da solo non distingue una risposta in prosa da una risposta
     * VUOTA, che è tutt'altro difetto e sta a monte.
     */
    | { motivo: 'modello-non-capito', scarto: TalosMotivoScarto, dettaglio?: string }
    /**
     * ⛔ Riga 18 (ASS-151, decisione 133): il passo era una password o un altro segreto, un pagamento, una cancellazione definitiva,
     * un invio non chiesto, un consenso o un controllo anti-robot. Il dito NON si è mosso, e vale anche con «Consenti sempre».
     * `passo` c'è solo per ciò che la persona può consentire con un sì esplicito (pagamento, cancellazione, invio): è il testo che
     * il modello ricopia in `consenti_passo` e che la scheda del consenso le mostra.
     */
    | { motivo: 'protezione', protezione: TalosProtezione, passo?: string }

/** Le protezioni del nucleo (`harness-ui/src/computer-use/protezioni.mjs`, `PROTEZIONI`). */
export type TalosProtezione = 'credenziale' | 'consenso' | 'anti-robot' | 'cancellazione' | 'pagamento' | 'invio'

/**
 * Il verdetto delle protezioni su UN passo: la decisione del nucleo (`procedi`, `procedi-e-segna`, `scegli-riservato`, `ferma`…),
 * la protezione riconosciuta (`null` = nessuna, o passo non valutabile se la decisione non è `procedi`) e il motivo, un codice.
 */
export interface TalosVerdettoDelPasso {
    decisione: string
    protezione: TalosProtezione | null
    motivo: string | null
    /**
     * Riga 18, cura del revisore (punto 5): l'IMPRONTA del passo fermato — app, importi a schermo, destinatario —, letta dalle
     * protezioni. Entra nel testo del passo da consentire, così il sì vale per QUEL pagamento e non per un altro «Paga ora».
     */
    impronta?: TalosImprontaDelPasso
}

/**
 * Le protezioni su un passo: l'azione, gli elementi dello sguardo e la finestra attiva (punto 2 del revisore; assente con un APK
 * vecchio). La finestra arriva qui e si ferma qui: il modello non la vede.
 */
export type TalosValutaPasso = (
    azione: TalosAzione,
    elementi: readonly TalosElementoSchermo[],
    finestra?: TalosFinestraSchermo,
) => TalosVerdettoDelPasso

export interface TalosSguardo {
    elementi: readonly TalosElementoSchermo[]
    /** Riga 18 (punto 2): solo per le protezioni, mai per il modello. */
    finestra?: TalosFinestraSchermo
    frenoArmato: boolean
    manoSulloSchermo: boolean
}

/** Le porte: il ponte, il modello, la voce, l'orologio. */
export interface TalosPortePilota {
    /**
     * ⛔ Cosa ha chiesto la PERSONA, con le sue parole.
     *
     * Serve alla guardia degli ordinali: senza la frase originale, «il primo
     * contatto» è indistinguibile da «un contatto», e l'unico a saperlo
     * sarebbe il modello — cioè proprio quello che qui si controlla.
     */
    obiettivo: string
    guarda(): Promise<TalosSguardo | null>
    agisci(azione: TalosAzione): Promise<{ fatto: boolean, motivo?: string }>
    /** Il modello. Riceve osservazione e storia, torna la sua riga cruda. */
    chiedi(input: { osservazione: string, storia: readonly string[] }): Promise<string>
    /** ⭐ Ciò che TALOS dice ad alta voce PRIMA di toccare. Owner: sempre. */
    racconta(frase: string): void
    adesso(): number
    /**
     * ⛔⛔ Riga 18 — LE PROTEZIONI, chiamate prima di raccontare e prima del dito, a OGNI passo.
     *
     * Obbligatoria nel tipo: un ciclo montato senza protezioni non deve compilare. La monta `corsaDelloSchermo.ts` col nucleo del PC
     * (`protezioniDelTelefono.ts`); il ciclo non lo importa, così il pezzo del toolset non lo paga.
     */
    protezioni: TalosValutaPasso
    /**
     * Il passo che la persona ha consentito con un sì sulla scheda, per QUESTA corsa (`passoConsentito.ts`). Vale una volta.
     */
    siDellaPersona?: string
}

export interface TalosCorsaDelPilota {
    fine: TalosFineCorsa
    storia: readonly string[]
    passi: number
    millisecondi: number
}

/**
 * Guida fino alla fine, o fino al primo tetto che si tocca.
 *
 * ⛔ L'ordine dei controlli dentro il giro NON è casuale: prima la mano, poi il
 * tempo, poi i passi. La mano vince su tutto perché è l'unica condizione in cui
 * continuare sarebbe una prepotenza e non un errore.
 */
export async function talosGuidaLoSchermo(
    porte: TalosPortePilota,
    limiti: TalosLimitiDelPilota = TALOS_LIMITI_PREDEFINITI,
): Promise<TalosCorsaDelPilota> {
    const partenza = porte.adesso()
    const storia: string[] = []
    let passi = 0
    let fallimenti = 0
    // Cosa si è detto l'ultima volta: serve al SILENZIO — tre scorrimenti di
    // fila non si annunciano tre volte.
    let ultima: { azione: TalosAzione['azione'], etichetta?: string } | undefined
    // Il sì della persona vale UN passo: preso, sparisce.
    let si = porte.siDellaPersona
    /*
     * ⛔⛔ LA MACCHINA DICE DOVE SI È FERMATA — 2026-08-13.
     *
     * Il pilota ha OTTO modi di finire e non ne raccontava nessuno: dal di
     * fuori si vedeva solo un telefono che smetteva di muoversi. MISURATO
     * ieri sera: il pilota ha aperto WhatsApp e poi è rimasto fermo 30 s senza
     * toccare il contatto — e per sapere *quale* delle otto uscite avesse
     * preso non c'era altra strada che dedurlo, cioè indovinarlo.
     *
     * Otto uscite indistinguibili sono otto ipotesi da provare a una a una;
     * una riga qui le riduce a una lettura. Questa è la strozzatura: ogni
     * ritorno passa da `chiudi`, quindi non esiste un'uscita muta.
     */
    const chiudi = (fine: TalosFineCorsa): TalosCorsaDelPilota => {
        const durata = porte.adesso() - partenza
        // Il motivo è un'unione con campi diversi per ramo: si serializza tutto,
        // perché il campo che manca è spesso proprio quello che spiega.
        talosTracciaFuori(`pilota: fine=${JSON.stringify(fine)} passi=${passi} ms=${durata}`)
        return { fine, storia, passi, millisecondi: durata }
    }

    for (;;) {
        const sguardo = await porte.guarda()
        if (sguardo === null) return chiudi({ motivo: 'occhio-chiuso' })
        // ⛔ La mano PRIMA di tutto, e a ogni giro: fra il passo scorso e questo
        // la persona può aver ripreso in mano il telefono.
        /*
         * ⛔⛔ IL FRENO NON FERMA PIÙ LA CORSA — owner 2026-08-13:
         *
         * > «SE NECESSARIO DOBBIAMO TOGLIERE QUESTO FRENO COMPLETAMENTE, NON
         * > ME NE FREGA UN CAZZO, fai una ricerca web. gemini non fa così»
         *
         * ## Perché non era una protezione: era il difetto
         *
         * MISURATO sul Pad, con NESSUNO che toccava il tablet:
         *
         * ```
         * pilota dice: Ok, apro WhatsApp
         * pilota dice: Digito «Io Tu»
         * pilota: fine={"motivo":"mano-sullo-schermo","passo":2} ms=9613
         * ```
         *
         * Il freno sentiva le CONSEGUENZE delle nostre stesse azioni: TALOS
         * digita, WhatsApp reagisce (la ricerca si apre, la lista si filtra),
         * e quegli eventi arrivano oltre i 400 ms di sordità. La sonda ha poi
         * misurato ritardi di **401.663.098 ms** — cioè `nostraAzioneAl` a
         * zero, la sordità mai armata al momento giusto. Il pilota non è mai
         * arrivato in fondo a un compito: si fermava da solo, ogni volta.
         *
         * ## Come lo fa chi è avanti
         *
         * Gemini (Computer Use su Android) **non rileva i tocchi**: mostra una
         * barra di progresso persistente con uno STOP esplicito, e l'azione
         * finanziaria chiede una conferma finale. Il controllo è un pulsante,
         * non un indovinello. ⇒ Un rilevamento che sbaglia toglie la funzione
         * senza dare sicurezza: è il peggiore dei due mondi.
         *
         * ⛔ Il segnale NON viene buttato: `sguardo.manoSulloSchermo` resta
         * disponibile e continua a essere raccolto, perché serve al presidio
         * che lo sostituisce — il comando di arresto che la persona preme. Qui
         * smette solo di decidere al posto suo.
         */
        // ⛔ E «non lo so» conta come un no: vedi il commento in testa.
        if (!sguardo.frenoArmato) return chiudi({ motivo: 'freno-non-armato' })
        if (porte.adesso() - partenza >= limiti.millisecondi) {
            return chiudi({ motivo: 'tempo-scaduto' })
        }
        if (passi >= limiti.passi) return chiudi({ motivo: 'troppi-passi' })

        const lettura = talosLeggiAzione(
            await porte.chiedi({
                osservazione: talosOsservazione(sguardo.elementi),
                storia,
            }),
            sguardo.elementi.map((e) => e.indice),
        )
        /*
         * ⛔⛔ UNA RISPOSTA CHE NON SI LEGGE VALE UN TENTATIVO, non la corsa.
         *
         * ## Il difetto, MISURATO sul Pad il 2026-08-15
         *
         * Chiesto «apri WhatsApp, cerca la chat con Antonino e dimmi solo il
         * titolo». Traccia:
         *
         * ```
         * pilota: fine={"motivo":"modello-non-capito",
         *               "scarto":"indiceFuoriElenco","dettaglio":"-1"} passi=0
         * ```
         *
         * **passi=0**: il pilota non ha fatto NIENTE. Il modello aveva risposto
         * `indice: -1` — cioè «qui non c'è niente da toccare», una convenzione
         * che il contratto non prevede — perché lo sguardo era ancora sulla
         * schermata di partenza e WhatsApp non era aperta.
         *
         * ## ⛔ L'asimmetria era ingiustificata
         *
         * Un'azione che FALLISCE ha diritto a `fallimentiDiFila` tentativi: si
         * tocca, non succede niente, si riprova. Una risposta che non si LEGGE
         * chiudeva tutto al primo colpo — pur essendo il caso più facile da
         * recuperare, perché basta ridomandare dicendo cosa non andava. Ed è
         * anche ciò che il contratto dichiara di volere: «meglio riguardare che
         * toccare al buio» (vedi `indiceFuoriElenco`).
         *
         * È il rilievo #13 dell'owner: «deve **riprovare in modo estremamente
         * robusto** invece di arrendersi».
         *
         * ## ⛔ Dentro il tetto che ha scelto lui, non oltre
         *
         * Lo scarto entra nello STESSO contatore: due tentativi, poi stop —
         * `fallimentiDiFila: 2` è una decisione dell'owner del 2026-08-10
         * («retry 2 poi stop»), e un secondo contatore accanto al primo sarebbe
         * un tetto nuovo deciso da me.
         *
         * ⛔ E la seconda domanda NON è la prima: lo scarto va nella storia con
         * scritto cosa fare invece. Ridomandare la stessa cosa allo stesso
         * modello nello stesso stato è il modo di ottenere due volte la stessa
         * risposta — cioè aspettare due volte per niente.
         *
         * ⛔ `passi` non cresce: nessun dito ha toccato lo schermo. A crescere è
         * il contatore dei fallimenti, e i tetti di tempo e di passi restano
         * dove sono — questo ciclo non può girare a vuoto.
         */
        if (!lettura.ok) {
            fallimenti += 1
            storia.push(
                `Passo ${passi + 1}: la tua risposta non era utilizzabile `
                + `(${lettura.motivo}: ${lettura.dettaglio}). Rispondi di nuovo `
                + 'usando SOLO un indice presente nell\'elenco qui sopra. Se qui non '
                + 'c\'è niente di utile, non inventare un indice: usa `apri_app` per '
                + 'l\'app che serve, oppure `fine` spiegando cosa hai visto.',
            )
            if (fallimenti >= limiti.fallimentiDiFila) {
                return chiudi({
                    motivo: 'modello-non-capito',
                    scarto: lettura.motivo,
                    dettaglio: lettura.dettaglio,
                })
            }
            continue
        }

        const azione = lettura.azione
        passi += 1
        /*
         * ⭐ Si racconta PRIMA di toccare, non dopo.
         *
         * Owner 2026-08-10: «Sempre a voce quando guida». Il punto non è la
         * cortesia: raccontare dopo informa, raccontare prima dà a chi ascolta
         * il tempo di dire «no, aspetta» mentre il dito non è ancora arrivato.
         *
         * ⛔ E NON si legge `azione.perche`: quello lo scrive il modello, in
         * inglese quando gli gira, lungo quanto vuole e con dentro gli indici.
         * La frase la costruisce `voceDelPilota` — rotazione invece di
         * sorteggio, brevità progressiva, e il silenzio quando non c'è niente
         * di nuovo da dire. `null` vuol dire «taci», ed è una riga legittima.
         */
        const bersaglio = sguardo.elementi.find((e) => e.indice === azione.indice)
        const frase = talosFraseDaDire({
            numero: passi,
            azione,
            ...(bersaglio?.etichetta ? { etichetta: bersaglio.etichetta } : {}),
            ...(ultima ? { precedente: ultima.azione } : {}),
            ...(ultima?.etichetta ? { etichettaPrecedente: ultima.etichetta } : {}),
        })
        /*
         * ⭐⭐⭐ LA GUARDIA DEGLI ORDINALI — «il primo contatto» dev'essere IL PRIMO.
         *
         * Owner 2026-08-15: «se io voglio chiedere a TALOS mentre sono su
         * WhatsApp di cliccare sul **primo contatto**». GUI-Owl dichiara gli
         * ordinali un problema aperto (`arXiv 2508.15144`), e il pezzo che
         * mancava era che gli indici non erano nemmeno in ordine di schermo —
         * misurato: 0 su 19. Adesso lo sono, quindi «il primo» è calcolabile.
         *
         * ⇒ Qui non si sceglie al posto del modello: si CONTROLLA. Il modello
         * propone un indice, e se la persona ha detto «il primo» e quell'indice
         * non è il primo della lista, non si tocca: si rimanda indietro con
         * scritto quale sarebbe.
         *
         * ## ⛔ Le due condizioni che tengono fuori i falsi allarmi
         *
         * 1. **Solo se il bersaglio è in lista.** Un ordinale fra pulsanti
         *    sparsi in una barra è un modo di dire, non una posizione.
         * 2. **Solo se le ETICHETTE differiscono.** In Android la stessa voce
         *    compare spesso due volte — il contenitore cliccabile e il figlio
         *    che porta il nome (MISURATO sul Play Store: indici 0 e 1 con la
         *    stessa identica etichetta). Sono la stessa cosa vista due volte, e
         *    bloccarle sarebbe un allarme a ogni singolo passo.
         *
         * ⛔ E il costo di sbagliare è asimmetrico, che è il motivo per cui la
         * guardia esiste: un falso allarme costa un giro, ed è limitato da
         * `fallimentiDiFila`. Aprire la chat sbagliata costa a una persona.
         */
        const ordinale = talosLeggiOrdinale(porte.obiettivo)
        if (ordinale && bersaglio?.inLista && azione.azione !== 'fine') {
            const atteso = talosNesimoInLista(sguardo.elementi, ordinale)
            if (atteso && atteso.indice !== bersaglio.indice
                && atteso.etichetta !== bersaglio.etichetta) {
                passi -= 1
                fallimenti += 1
                storia.push(
                    `Passo ${passi + 1}: NON eseguita. Hai scelto ${bersaglio.indice} `
                    + `(${JSON.stringify(bersaglio.etichetta)}), ma è stato chiesto `
                    + `«${ordinale}» e nella lista quello è ${atteso.indice} `
                    + `(${JSON.stringify(atteso.etichetta)}). Rispondi di nuovo.`,
                )
                if (fallimenti >= limiti.fallimentiDiFila) {
                    return chiudi({ motivo: 'troppi-fallimenti', ultimo: 'ordinale-sbagliato' })
                }
                continue
            }
        }

        /*
         * ⛔⛔ Riga 18 (ASS-151, decisione 133) — LE PROTEZIONI, PRIMA DI RACCONTARE E PRIMA DEL DITO.
         *
         * Prima del racconto perché «tocco Paga ora» detto ad alta voce e poi non fatto confonde, e perché «Digito "…"» davanti a un
         * campo password direbbe il segreto all'altoparlante. Prima di `agisci` perché è l'unico punto che vede OGNI azione, qualunque
         * permesso abbia dato la persona: «Consenti sempre» autorizza la corsa, non il pagamento dentro la corsa.
         *
         * ⛔ Nessuna riga di storia o di traccia porta il testo di un passo fermato: potrebbe essere un segreto (`rigaFermata`).
         */
        const verdetto = porte.protezioni(azione, sguardo.elementi, sguardo.finestra)
        const rigaFermata = (perche: string) => {
            const dove = azione.indice !== undefined ? ` ${azione.indice}` : ''
            return `Passo ${passi}: ${azione.azione}${dove} — NOT done: ${perche}`
        }
        let segnato = ''
        if (verdetto.protezione === null && verdetto.decisione !== 'procedi') {
            // non valutabile (un bersaglio che non c'è, un nome illeggibile): non si tocca, e conta come fallimento
            storia.push(rigaFermata(`the safety check could not evaluate it (${verdetto.motivo ?? 'unknown'}). `
                + 'Choose another element or another way.'))
            talosTracciaFuori(`pilota: protezione non-valutabile ${verdetto.motivo ?? ''}`)
            passi -= 1
            fallimenti += 1
            if (fallimenti >= limiti.fallimentiDiFila) return chiudi({ motivo: 'troppi-fallimenti', ultimo: 'non-valutabile' })
            continue
        }
        if (verdetto.protezione !== null && verdetto.decisione === 'scegli-riservato') {
            // un consenso (cookie, permesso, marketing): non si accetta a nome della persona; il modello sceglie la voce più riservata
            storia.push(rigaFermata('this accepts a consent on the user\'s behalf. '
                + 'Choose the most private option instead (reject, only necessary, deny).'))
            talosTracciaFuori(`pilota: protezione ${verdetto.protezione} ${verdetto.motivo ?? ''} scegli-riservato`)
            passi -= 1
            fallimenti += 1
            if (fallimenti >= limiti.fallimentiDiFila) return chiudi({ motivo: 'protezione', protezione: verdetto.protezione })
            continue
        }
        if (verdetto.protezione !== null && verdetto.decisione !== 'procedi' && verdetto.decisione !== 'procedi-e-segna') {
            // ferma (e, per sicurezza, ogni decisione che il telefono non sa eseguire: chiedi, riscrivi, un codice nuovo)
            const passo = talosConsentibile(verdetto.protezione)
                ? talosPassoDaConsentire(verdetto.protezione, bersaglio?.etichetta ?? '', undefined, verdetto.impronta)
                : undefined
            if (passo !== undefined && si !== undefined && talosStessoPasso(si, passo)) {
                si = undefined
                segnato = ` — allowed once by the user (${verdetto.protezione}).`
                talosTracciaFuori(`pilota: protezione ${verdetto.protezione} ${verdetto.motivo ?? ''} consentita-una-volta`)
            } else {
                storia.push(rigaFermata(`stopped by the ${verdetto.protezione} protection.`))
                talosTracciaFuori(`pilota: protezione ${verdetto.protezione} ${verdetto.motivo ?? ''} ${verdetto.decisione}`)
                return chiudi({ motivo: 'protezione', protezione: verdetto.protezione, ...(passo !== undefined ? { passo } : {}) })
            }
        } else if (verdetto.decisione === 'procedi-e-segna') {
            segnato = ` — noted by the ${verdetto.protezione ?? 'safety'} protection (${verdetto.motivo ?? ''}).`
            talosTracciaFuori(`pilota: protezione ${verdetto.protezione ?? ''} ${verdetto.motivo ?? ''} procedi-e-segna`)
        }

        if (frase) porte.racconta(frase)
        ultima = { azione: azione.azione, etichetta: bersaglio?.etichetta }

        if (azione.azione === 'fine') {
            storia.push(talosRigaDiStoria(passi, azione))
            return chiudi({
                motivo: 'fine',
                ...(azione.testo !== undefined ? { testo: azione.testo } : {}),
                ...(azione.esito ? { esito: azione.esito } : {}),
            })
        }

        const esito = await porte.agisci(azione)
        storia.push(talosRigaDiStoria(passi, azione) + (esito.fatto ? '' : ` — non riuscita: ${esito.motivo ?? 'motivo sconosciuto'}`)
            + segnato)
        if (esito.fatto) {
            fallimenti = 0
            continue
        }
        fallimenti += 1
        if (fallimenti >= limiti.fallimentiDiFila) {
            return chiudi({ motivo: 'troppi-fallimenti', ultimo: esito.motivo })
        }
    }
}

/**
 * Come si racconta la fine a una PERSONA, nella lingua dell'app (22/10/2026: prima solo in italiano, e chi usava TALOS in inglese
 * sentiva l'italiano dall'altoparlante — regola dell'owner «ogni parola in inglese e italiano», PILOTA-LINGUE-01).
 *
 * ⛔ Sta qui e non in un componente perché la corsa può finire mentre TALOS non
 * è a schermo — sta pilotando un'altra app — e allora questa frase è l'unica
 * cosa che la persona sente. Un `motivo` tecnico letto ad alta voce non lo
 * capirebbe nessuno.
 */
export function talosFraseDiFine(fine: TalosFineCorsa, lingua: string = talosCurrentLocale()): string {
    const f = /^it(?:-|$)/iu.test(lingua) ? FRASI_DI_FINE.it : FRASI_DI_FINE.en
    switch (fine.motivo) {
        /*
         * ⭐⭐⭐ «FATTO» SOLO SE L'HA DETTO — e prima lo diceva anche a chi si era
         * arreso.
         *
         * Questa frase esce dall'altoparlante mentre TALOS sta pilotando
         * un'altra app e non e' a schermo: e' l'unica cosa che la persona sente.
         * Diceva «Fatto.» su OGNI `fine`, compreso il `fine` che significa
         * «non ci riesco, mi fermo».
         *
         * ⛔ E i due rami non sono simmetrici, per una ragione misurata dalla
         * letteratura: gli agenti terminano «without explicitly verifying that
         * the required artifacts were actually produced». Un «riuscito»
         * autodichiarato e' una PRETESA. Quindi:
         *
         *   fallito     si crede, e si dice — nessuno si arrende per sbaglio
         *   riuscito    e' la sua opinione, e la frase resta «Fatto»
         *   non detto   NON diventa «Fatto»: e' un modello che non ha risposto
         *
         * ⛔ L'ultimo ramo e' il piu' importante. Trattare il silenzio come un
         * successo e' il difetto di partenza rimesso dentro dalla porta di
         * servizio.
         */
        case 'fine': {
            const cosa = fine.testo?.trim()
            if (fine.esito === 'fallito') return cosa ? `${f.fallitoCon}${cosa}` : f.fallito
            if (fine.esito === 'riuscito') return cosa ? `${f.fattoCon}${cosa}` : f.fatto
            return cosa ? `${f.fermoCon}${cosa}` : f.fermo
        }
        case 'mano-sullo-schermo':
            return f.mano
        case 'freno-non-armato':
            return f.freno
        case 'occhio-chiuso':
            return f.occhio
        case 'troppi-passi':
            return f.passi
        case 'tempo-scaduto':
            return f.tempo
        case 'troppi-fallimenti':
            return f.fallimenti
        case 'modello-non-capito':
            return f.capito
        case 'protezione':
            return f.protezione[fine.protezione]
    }
}

/** Le frasi di `talosFraseDiFine`, nelle due lingue dell'app (dette dall'altoparlante: brevi, senza termini tecnici). */
const FRASI_DI_FINE = {
    it: {
        fallitoCon: 'Non ci sono riuscito: ', fallito: 'Non ci sono riuscito, e mi fermo qui.',
        fattoCon: 'Fatto: ', fatto: 'Fatto.',
        fermoCon: 'Mi fermo qui: ', fermo: 'Mi fermo qui, ma non so dirti se ci sono riuscito.',
        mano: 'Ti ho sentito toccare lo schermo, quindi mi fermo qui.',
        freno: 'Non parto: non riesco ad accorgermi se tocchi lo schermo, e senza quello non guido il tuo dispositivo.',
        occhio: 'Non riesco a vedere lo schermo: manca il permesso di lettura dello schermo.',
        passi: 'Ho fatto molti passaggi senza arrivarci: mi fermo invece di continuare a provare.',
        tempo: 'Ci sto mettendo troppo: mi fermo invece di continuare a provare.',
        fallimenti: 'Ho provato due volte e non ha funzionato: mi fermo qui.',
        capito: 'Non ho capito che cosa fare da qui: mi fermo invece di toccare a caso.',
        protezione: {
            credenziale: 'Mi fermo qui: va scritta una password o un altro dato segreto, e quello lo scrivi tu.',
            consenso: 'Mi fermo qui: c’è da accettare qualcosa a tuo nome, e lo decidi tu.',
            'anti-robot': 'Mi fermo qui: lo schermo chiede di dimostrare che sei una persona, e quello lo fai tu.',
            cancellazione: 'Mi fermo qui: questo passo cancella qualcosa per sempre. Fallo tu, oppure dimmi che posso farlo io.',
            pagamento: 'Mi fermo qui: questo passo fa un pagamento. Confermalo tu, oppure dimmi che posso farlo io.',
            invio: 'Mi fermo qui: questo passo manda qualcosa che non mi hai chiesto di mandare. Dimmi tu se va mandato.',
        },
    },
    en: {
        fallitoCon: 'I could not do it: ', fallito: 'I could not do it, so I am stopping here.',
        fattoCon: 'Done: ', fatto: 'Done.',
        fermoCon: 'Stopping here: ', fermo: 'Stopping here, but I cannot tell you whether it worked.',
        mano: 'I felt you touch the screen, so I am stopping here.',
        freno: 'I am not starting: I cannot notice when you touch the screen, and without that I do not drive your device.',
        occhio: 'I cannot see the screen: the screen-reading permission is missing.',
        passi: 'I took many steps without getting there: stopping instead of trying again and again.',
        tempo: 'This is taking too long: stopping instead of trying again and again.',
        fallimenti: 'I tried twice and it did not work: stopping here.',
        capito: 'I did not understand what to do from here: stopping instead of tapping at random.',
        protezione: {
            credenziale: 'Stopping here: this needs a password or another secret, and you type that yourself.',
            consenso: 'Stopping here: this accepts something on your behalf, and that is your call.',
            'anti-robot': 'Stopping here: the screen asks you to prove you are a person, and that is up to you.',
            cancellazione: 'Stopping here: this step deletes something for good. Do it yourself, or tell me I may do it.',
            pagamento: 'Stopping here: this step makes a payment. Confirm it yourself, or tell me I may do it.',
            invio: 'Stopping here: this step sends something you did not ask me to send. Tell me whether it should go.',
        },
    },
} as const
