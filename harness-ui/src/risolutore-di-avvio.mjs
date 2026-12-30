/*
 * 20/12/2026, fast startup: the server has ~560 modules, and for each one Node asks the disk whether it is there and where it really is
 * (`stat`, then `lstat`), ~0.2 ms a file on Windows: 120-200 ms of every start (CPU profile). Here, only while the server starts, one
 * reading of a FOLDER answers for all its files: a name that is in the list as a plain file, in a folder whose real path is the one written,
 * has exactly the address Node would give it. Nothing is guessed and nothing is kept from one start to the next: no list that could go stale.
 * Only `./`, `../` and `file:///` names with plain letters, asked with `import` from a file, with no attributes, ending in `.mjs` — or in `.js`
 * (zod alone: 439 questions) once Node has said "module" for another `.js` of that same folder, since one `package.json` decides for all of it.
 * Anything else (a package, a link, another case, a file that is not there) goes to Node untouched, and the error is Node's own. Same road in
 * the installed application: its files are plain files.
 */
import { readdirSync, realpathSync } from 'node:fs';
import * as moduliDiNode from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const NOSTRO = /^(?:\.\.?\/[\w./-]+|file:\/\/\/[^?#\\]+\/[\w.-]+)\.m?js$/u;
const NESSUNO = new Set();

/** Pure but for the two disk doors: a `resolve` hook of `module.registerHooks`. */
export function creaRisolutore({ elenca = (dir) => readdirSync(dir, { withFileTypes: true }), vera = realpathSync.native } = {}) {
  const cartelle = new Map(); const diModuli = new Set(); // the folders whose `.js` are modules, by word of Node
  const fileDi = (url) => { // the plain files of a folder; none when the folder is not there or is reached by a link
    let nomi = cartelle.get(url);
    if (nomi) return nomi;
    nomi = NESSUNO;
    try {
      const dir = fileURLToPath(url);
      if (pathToFileURL(dir).href === url && pathToFileURL(`${vera(dir)}/`).href === url) nomi = new Set(elenca(dir).filter((voce) => voce.isFile()).map((voce) => voce.name));
    } catch { /* Node says why */ }
    cartelle.set(url, nomi);
    return nomi;
  };
  return (nome, contesto, aNode) => {
    const chi = contesto?.parentURL;
    if (typeof chi === 'string' && chi.startsWith('file:///') && NOSTRO.test(nome) && contesto.conditions?.includes('import')
      && !Object.keys(contesto.importAttributes ?? {}).length) {
      const url = new URL(nome, chi).href; const taglio = url.lastIndexOf('/') + 1;
      const cartella = url.slice(0, taglio); const js = url.endsWith('.js');
      if (fileDi(cartella).has(url.slice(taglio))) {
        if (!js || diModuli.has(cartella)) return { url, format: 'module', shortCircuit: true };
        const risposta = aNode(nome, contesto);
        if (risposta?.url === url && risposta.format === 'module') diModuli.add(cartella);
        return risposta;
      }
    }
    return aNode(nome, contesto);
  };
}

/** Starts answering; the function given back goes back to plain Node. Where Node has no such door, nothing changes. */
export function rispondiPerNode({ registerHooks } = moduliDiNode) {
  if (typeof registerHooks !== 'function') return () => {};
  const ganci = registerHooks({ resolve: creaRisolutore() });
  return () => ganci.deregister();
}
