/*
 * Area `computer`, la parte che legge il segno del computer use (`components/computer-use/segno.js`): un file a sé perché il segno, una finestra per
 * schermo, importa solo ciò che disegna (FE-072, SEG-14: niente `lingua.js`, niente indice delle aree). `computer.js` lo stende dentro l'area, quindi
 * le chiavi pubbliche restano `computer.<chiave>` e il cancello della lingua le vede come tutte le altre.
 */
export default {
  en: {
    'checkout.waiting': 'Waiting for your decision',
    'checkout.checking': 'Checking',
    'hud.active': 'TALOS is using the computer',
    'hud.paused': 'TALOS paused',
    'recover.notice': 'TALOS paused · your help is needed',
    'handoff.notice': "You're in control · TALOS isn't watching",
    'handoff.returned': 'Control returned · paused',
    /* quarto giro del computer use, parte 2 (voce 9): la scritta sul bordo della finestra guardata */
    'mark.notice': 'TALOS is using the computer · Esc to stop', // M-1: the same words as the Italian one
    /* the pill of the canvas on the screen (`tela.js`, row 311): words of the approved mockup */
    'canvas.pointing': 'TALOS is pointing',
    'canvas.escToClear': 'to clear',
    'canvas.clearAll': 'Clear all drawings',
  },
  it: {
    'checkout.waiting': 'In attesa della tua scelta',
    'checkout.checking': 'Verifica in corso',
    'hud.active': 'TALOS sta usando il computer',
    'hud.paused': 'TALOS in pausa',
    'recover.notice': 'TALOS in pausa · serve il tuo intervento',
    'handoff.notice': 'Controlli tu · TALOS non guarda',
    'handoff.returned': 'Controllo restituito · in pausa',
    'mark.notice': 'TALOS sta usando il computer · Esc per fermare',
    'canvas.pointing': 'TALOS sta indicando',
    'canvas.escToClear': 'per togliere',
    'canvas.clearAll': 'Togli tutti i disegni',
  },
};
