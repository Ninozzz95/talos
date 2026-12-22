/*
 * Un documento locale inerte per origine, nella sessione della finestra principale.
 * Nessun HTTP verso il processo che potrebbe aver preso la vecchia porta, nessun accesso
 * ai file interni di Chromium. Electron passa baseURLForDataURL al navigatore, che
 * ne ricava l'origine (chromium/content/browser/renderer_host/navigation_request.cc,
 * IsLoadDataWithBaseURL). Verifichiamola su entrambi i lati prima di toccare lo storage.
 */
const documento = 'data:text/html,' + encodeURIComponent(
  `<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'none'">`);

export async function migraPreferenzeOrigine(da, a, { WebContentsView, sessione }) {
  const vista = new WebContentsView({
    webPreferences: { session: sessione, sandbox: true, contextIsolation: true, nodeIntegration: false },
  });
  const contenuto = vista.webContents;
  async function esegui(porta, codice) {
    const origine = 'http://127.0.0.1:' + porta;
    await contenuto.loadURL(documento, { baseURLForDataURL: origine + '/' });
    return contenuto.executeJavaScript(`(() => {
      if (self.origin !== ${JSON.stringify(origine)}) throw new Error('Origine inattesa');
      ${codice}
    })()`);
  }

  try {
    const voci = await esegui(da, `
      const voci = [];
      for (let i = 0; i < localStorage.length; i++) {
        const chiave = localStorage.key(i);
        if (/^talos[.-]/u.test(chiave)) voci.push([chiave, localStorage.getItem(chiave)]);
      }
      return voci;
    `);
    // Coppie di stringhe serializzate come dati. Non portare cookie, sessionStorage o chiavi di altri.
    const verificata = await esegui(a, `
      const voci = ${JSON.stringify(voci)};
      // Tornando a una porta già usata non far riapparire preferenze rimosse, per esempio i siti fidati.
      const attuali = new Map(voci);
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const k = localStorage.key(i);
        if (/^talos[.-]/u.test(k) && !attuali.has(k)) localStorage.removeItem(k);
      }
      for (const [k, v] of voci) localStorage.setItem(k, v);
      return voci.every(([k, v]) => localStorage.getItem(k) === v);
    `);
    if (verificata !== true) throw new Error('Copia incompleta');
    sessione.flushStorageData();
  } catch {
    // Nessun dato del documento o dei valori nel registro. L'origine precedente resta la fonte al prossimo avvio.
    throw new Error('Non riesco a copiare le preferenze Desktop. Ho conservato la porta precedente.');
  } finally {
    contenuto.close();
  }
}
