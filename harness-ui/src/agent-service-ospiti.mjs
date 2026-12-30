/* Gli ospiti facoltativi che `avviaSessione` inoltra al kernel SENZA logica propria, tolti da `agent-service.mjs` per il cricchetto
   delle taglie (stesse chiavi, stesse condizioni, stesso ordine). Assenti ⇒ la chiave non c'è e il kernel si comporta come prima. */
export function ospitiFacoltativi({ guardaImmagineFn, vedeImmaginiFn, segretiConosciutiFn, apriPaginaLocaleFn, leggiPaginaBrowserFn, paginaBrowser,
  motoreInCaricamentoFn, prezzoDelModelloFn, onComputerUseFn, onCreazioniFn, origineDelGiro }) {
  return {
    ...(typeof guardaImmagineFn === 'function' ? { onGuardaImmagine: guardaImmagineFn, vedeImmaginiFn } : {}), // owner 27/10/2026, view_image
    ...(typeof segretiConosciutiFn === 'function' ? { segretiConosciutiFn } : {}), // blocco 6, giro 2: le chiavi per valore, foto del web
    ...(typeof apriPaginaLocaleFn === 'function' ? { apriPaginaLocaleFn, vedeImmaginiFn } : {}), // owner 27/10/2026, local_page
    ...(typeof leggiPaginaBrowserFn === 'function' ? { leggiPaginaBrowserFn } : {}), // decisione 201, browser_page
    ...(paginaBrowser !== undefined ? { paginaBrowser } : {}), // decisione 201: la nota della pagina, solo se il messaggio la porta
    ...(typeof motoreInCaricamentoFn === 'function' ? { motoreInCaricamentoFn } : {}), // 01/11/2026: «while the model was still loading»
    ...(typeof prezzoDelModelloFn === 'function' ? { prezzoDelModelloFn } : {}), // decisioni 57 e 144: i dollari sulla carta della ricerca
    /* computer use (04/11/2026): il nucleo lo offre solo se il modello vede le immagini, quindi `vedeImmaginiFn` va con l'ospite */
    ...(typeof onComputerUseFn === 'function' ? { onComputerUseFn, vedeImmaginiFn } : {}),
    /* EV-1 lotto F: l'ospite delle creazioni e l'origine del giro, solo dal registro del PC; assenti ⇒ niente passa */
    ...(typeof onCreazioniFn === 'function' ? { onCreazioniFn } : {}),
    ...(origineDelGiro?.tipo === 'creazione' ? { origineDelGiro } : {}),
  };
}
