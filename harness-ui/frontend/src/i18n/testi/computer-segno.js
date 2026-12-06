/*
 * Area `computer`, la parte che legge il segno del computer use (`components/computer-use/segno.js`): un file a sé perché il segno, una finestra per
 * schermo, importa solo ciò che disegna (FE-072, SEG-14: niente `lingua.js`, niente indice delle aree). `computer.js` lo stende dentro l'area, quindi
 * le chiavi pubbliche restano `computer.<chiave>` e il cancello della lingua le vede come tutte le altre.
 */
export default {
  en: {
    /* quarto giro del computer use, parte 2 (voce 9): la scritta sul bordo della finestra guardata */
    'mark.notice': 'TALOS is using the computer · Esc to stop', // M-1: the same words as the Italian one
  },
  it: {
    'mark.notice': 'TALOS sta usando il computer · Esc per fermare',
  },
};
