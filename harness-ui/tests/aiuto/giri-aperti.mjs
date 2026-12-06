import test from 'node:test';

/*
 * Giudice, uscita 0.2.6 (06/12/2026, PR 118, corse ci.yml 47635520513 e 47640829433): sul runner Windows il job «desktop» e' stato
 * cancellato due volte a 40 minuti. Le prove del file erano tutte verdi, ma il processo del file non usciva piu': una volta
 * computer-use-rifiuto-primo-piano-giro2-026 (1589975 ms), una volta ...-giro3-revisore-026 (1697621 ms). Questi file lasciano
 * APERTO il giro finto (`avviaSessioneFn` che rende `new Promise(() => {})`) e spengono il registro dopo soli 300 ms: e' il guasto gia'
 * visto e curato in `bloccate-registro-b11.test.mjs:51-58` («senza, il processo della prova non usciva piu'... appesa per un'ora»).
 * In locale i quattro file escono in 1-8 secondi: dipende dai tempi del runner, per questo la cura non aspetta di vederlo.
 *
 * Cura, la stessa di b11: ogni giro finto resta aperto per tutta la prova (le prove controllano proprio un giro vivo), e alla fine si
 * chiude (RunFinished, poi il suo esito) prima di spegnere il registro con un'attesa vera (2 s). In piu', una chiusura certa: se dopo le
 * prove il processo resta vivo, dopo 30 s si scrive su stderr cosa lo tiene vivo e il file esce col suo esito (quello che
 * `--test-force-exit` di Node fa per tutta la suite, qui solo per i file che lo chiedono). Il timer e' `unref`: un file che esce da solo
 * non lo vede mai. pi agent corre tutte le sue prove con `--test-force-exit` e un tetto per prova (`apps/p3/package.json:52`).
 */
const ESITO_FINTO = { ok: true, esito: { detto: 'ok', comeFinita: 'concluso', messaggiFinali: [{ role: 'user', content: 'x' }, { role: 'assistant', content: 'ok' }] } };

export function giriAperti() {
  const aperti = [];
  return {
    /** Al posto di `new Promise(() => {})`: il giro resta vivo finche' la prova non lo chiude. */
    resta(input, threadId = 't1') { return new Promise((risolvi) => { aperti.push({ input, threadId, risolvi }); }); },
    /** Fine prova: ogni giro ancora aperto finisce, poi il registro si spegne con un'attesa vera. */
    async chiudiTutti(registro, { attesaMassimaMs = 2_000 } = {}) {
      for (const g of aperti.splice(0)) {
        try { g.input.onEvento({ type: 'RunFinished', threadId: g.threadId, runId: 'fine' }); } catch { /* gia' chiuso */ }
        g.risolvi(ESITO_FINTO);
      }
      await registro?.chiudi?.({ attesaMassimaMs })?.catch?.(() => {});
    },
  };
}

let armata = false;
/** La chiusura certa del file: da chiamare una volta, in cima al file di prova. */
export function uscitaCerta({ dopoMs = 30_000 } = {}) {
  if (armata) return;
  armata = true;
  test.after(() => {
    setTimeout(() => {
      const vive = process.getActiveResourcesInfo().filter((r) => r !== 'TTYWrap');
      process.stderr.write(`[uscita-certa] ${process.argv[1] ?? 'file di prova'}: vivo ${dopoMs} ms dopo le prove; lo tengono vivo: ${vive.join(', ') || 'niente di visibile'}. Esco col suo esito (${process.exitCode ?? 0}).\n`);
      process.exit();
    }, dopoMs).unref();
  });
}
