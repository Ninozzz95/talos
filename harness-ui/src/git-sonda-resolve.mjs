/**
 * git-sonda-resolve.mjs - 20/12/2026, 0.2.9: l'invio https con `http.sslBackend=openssl` su Git per Windows.
 *
 * IL DIFETTO (http.c e compat/lazyload-curl.c di git-for-windows v2.55.0.windows.3): git carica libcurl alla PRIMA funzione di curl che
 * chiama, e sceglie la libreria col nome che `curl_global_sslset` gli ha dato. Quel nome arriva solo DOPO aver letto tutta la
 * configurazione. `http.curloptResolve` e l'unica chiave http che chiama curl mentre la configurazione si legge (`curl_slist_free_all`
 * col vuoto, `curl_slist_append` col valore): git carica la libreria di serie, che ha solo schannel, e poi muore con «Unsupported SSL
 * backend 'openssl'» prima di aprire una connessione. L'ordine delle chiavi non conta. Fissare la chiave vuota, come fa l'invio dal
 * giro 24, fermava quindi ogni invio a chi ha scelto openssl.
 *
 * LA CURA senza varco: il vuoto non si fissa SOLO se questo git, con questo backend (che l'invio fissa per indirizzo), dimostra che
 * con QUALSIASI curloptResolve si ferma da solo. In quel caso una riga scritta dal deposito tra il controllo e l'invio non sposta la
 * connessione: fa morire git prima di connettersi. Se la prova non e completa, la chiave resta fissata (si chiude, non si apre).
 *
 * LA SONDA: `git remote-https <u> <u>` con `capabilities` sullo stdin legge la configurazione, prepara curl e risponde: nessuna rete.
 * Niente testo di git (e tradotto): riuscita = ha detto `push`; morto = codice 128 senza risposta; il resto (tempo, avvio) non prova.
 */

import { fuoriDaOgniDeposito } from './scratch.mjs';

/** @param {Function} git quello di git-service.mjs @param {string} cartella neutra, fuori da ogni deposito
 *  @param {string} indirizzo @param {string|undefined} backend l'http.sslBackend effettivo, quello che l'invio fissa
 *  @returns {Promise<boolean>} vero solo se ogni curloptResolve per `indirizzo` ferma questo git prima della rete */
export async function ogniResolveFermaGit(git, cartella, indirizzo, backend) {
  if (typeof backend !== 'string' || backend === '' || indirizzo.includes('=')) return false;
  const h = `http.${indirizzo}`;
  /* niente che possa chiedere una parola segreta (certificato, proxy, proactiveAuth): la sonda guarda solo quale libreria si carica */
  const fisse = ['credential.helper=', 'core.askPass=', `${h}.sslCertPasswordProtected=false`, `${h}.proactiveAuth=none`, `${h}.proxy=`, `remote.${indirizzo}.proxy=`, `${h}.sslBackend=${backend}`];
  const sonda = async (...resolve) => {
    const chiavi = [...fisse, ...resolve.map((v) => `${h}.curloptResolve=${v}`)].flatMap((x) => ['-c', x]);
    const r = await git(cartella, [...chiavi, `remote-${/^https:/u.test(indirizzo) ? 'https' : 'http'}`, indirizzo, indirizzo],
      { tollera: true, timeoutMs: 10_000, ingresso: 'capabilities\n', ambiente: { ...fuoriDaOgniDeposito(cartella), GIT_TERMINAL_PROMPT: '0' } });
    const detto = String(r?.stdout ?? '');
    return /^push$/mu.test(detto) ? 'vivo' : r?.codice === 128 && detto.trim() === '' ? 'morto' : 'ignoto';
  };
  if (await sonda('') !== 'morto') return false;
  return await sonda() === 'vivo' && await sonda('sonda.invalid:443:127.0.0.1') === 'morto';
}
