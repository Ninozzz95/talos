/*
 * Riga 311 (PC 0.2.10): il preload MINIMO della finestra del segno, solo per la X della pillola (owner 20/12, «X subito nella 0.2.10»).
 * ⛔ Una sola funzione, senza argomenti: `talosTela.togli()` chiede al guscio di togliere tutti i disegni (cancella_tutto). Niente ipcRenderer grezzo,
 *   niente dati dalla pagina. Il guscio accetta il messaggio solo da questa finestra e solo con una tela viva (`segno-finestra.mjs`, `togliDallaPagina`).
 * CommonJS perché la finestra resta in sandbox (Electron: i preload in sandbox non sono moduli ES).
 */
'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('talosTela', Object.freeze({ togli: () => { ipcRenderer.send('talos-tela:togli'); } }));
