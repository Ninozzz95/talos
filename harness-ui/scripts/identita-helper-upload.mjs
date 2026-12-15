// @ts-check
/* Identità attesa del helper upload (talos-chat-upload.exe): la versione si legge da native/chat-file-upload/main.go, che è
 * l unica fonte; il Go resta fisso perché la toolchain go1.27.1 è fissata anche nei workflow e nelle prove (chat-files.test.mjs:36).
 * 15/12/2026: un numero scritto a mano nello script di build (0.1.0) è rimasto indietro quando b561e49f4 ha portato main.go a 0.2.0,
 * e `npm run dist` si fermava. Come Hermes legge la versione dal file sorgente (hermes_cli/_startup_fast.py:166-180). */
export const GO_DEL_HELPER = 'go1.27.1';

/** @param {unknown} testoMainGo testo di native/chat-file-upload/main.go @returns {string} */
export function versioneHelperDaSorgente(testoMainGo) {
  const trovata = /fmt\.Printf\("talos-chat-upload (\d+\.\d+\.\d+) %s\\n", runtime\.Version\(\)\)/u.exec(String(testoMainGo ?? ''));
  if (!trovata) throw new Error('Versione del helper upload non trovata in main.go.');
  return trovata[1];
}

/** @param {unknown} testoMainGo @returns {string} */
export function identitaAttesaHelperUpload(testoMainGo) {
  return `talos-chat-upload ${versioneHelperDaSorgente(testoMainGo)} ${GO_DEL_HELPER}`;
}

/** @param {unknown} uscitaVersione riga di `--version` del helper @param {unknown} testoMainGo @returns {void} */
export function controllaIdentitaHelperUpload(uscitaVersione, testoMainGo) {
  if (String(uscitaVersione ?? '').trim() !== identitaAttesaHelperUpload(testoMainGo)) {
    throw new Error('Identita del helper upload non conforme.');
  }
}
