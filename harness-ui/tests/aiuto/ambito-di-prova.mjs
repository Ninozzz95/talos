/*
 * TALOS Cyber B3 (16/12/2026): un ambito firmato e verificato per le prove del proxy. Chiave Ed25519 generata qui (mai quella
 *   dell'owner), gettoni veri, DNS TXT e HTTPS FINTI in memoria: nessuna rete. ROOT = la cartella harness-ui da provare.
 */
import { generateKeyPairSync, randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

export async function caricaAmbitoFirmato(ROOT) {
  return import(pathToFileURL(join(ROOT, 'src/kernel/ambito-firmato.mjs')).href);
}

export function chiaviDiProva() {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519', {
    privateKeyEncoding: { format: 'pem', type: 'pkcs8' }, publicKeyEncoding: { format: 'pem', type: 'spki' },
  });
  return { privata: privateKey, pubblica: publicKey, keyId: `talos-harness-receipt-${randomUUID()}` };
}

/** `{ host, ip, porte, ora }` ⇒ l'ambito verificato, con una prova valida per ogni host (TXT) e ogni IP (well-known). Il laboratorio
 *  lo decide il kernel (10.231.78.0/24): chi chiama non lo allarga, nemmeno nelle prove. */
export async function ambitoVerificato(ROOT, { host = [], ip = [], porte = [80, 443], ora = () => Date.now() } = {}) {
  const AF = await caricaAmbitoFirmato(ROOT);
  const K = chiaviDiProva();
  const t = ora();
  const txt = new Map(), web = new Map();
  const prove = [];
  for (const h of host) {
    const g = AF.emettiGettone({ dominio: h, ora: t });
    txt.set(g.txt.nome, [[g.txt.valore]]);
    prove.push({ dominio: g.dominio, metodo: 'dns-txt', gettone: g.gettone, scadenza: g.scadenza });
  }
  for (const i of ip) {
    const g = AF.emettiGettone({ dominio: 'segnaposto.test', ora: t });
    const url = `https://${i}/.well-known/talos-${g.gettone}.txt`;
    web.set(url, AF.valoreAtteso(i, g.gettone));
    prove.push({ dominio: i, metodo: 'https-well-known', gettone: g.gettone, scadenza: g.scadenza });
  }
  const file = AF.firmaAmbito({
    schema: AF.SCHEMA_AMBITO, id: randomUUID(), produzione: false, porte,
    finestra: { da: new Date(t - 1000).toISOString(), a: new Date(t + 29 * 24 * 3600 * 1000).toISOString() },
    bersagli: [...host.map((h) => ({ host: h, classe: 'attaccabile' })), ...ip.map((i) => ({ ip: i, classe: 'attaccabile' }))],
    prove,
  }, K.privata, K.keyId);
  return AF.verificaAmbitoFirmato({
    testo: JSON.stringify(file), chiavePubblica: K.pubblica, ora,
    risolviTxt: async (n) => { if (!txt.has(n)) throw Object.assign(new Error('ENOTFOUND'), { code: 'ENOTFOUND' }); return txt.get(n); },
    scarica: async (url) => (web.has(url) ? { status: 200, url, text: async () => web.get(url) } : { status: 404, url, text: async () => '' }),
  });
}
