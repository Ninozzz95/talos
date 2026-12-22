import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { identita, percorso, PIN } from './manifest.mjs';
import { sha256 } from './riferimenti.mjs';
import { confronta, verificaCoppia } from './confronto.mjs';

const json = value => JSON.stringify(value, null, 2) + '\n';

async function leggi(dir, c) {
  let png, raw, meta;
  try {
    [png, raw, meta] = await Promise.all(['reference.png', 'raw.png', 'reference.json'].map(f => readFile(join(dir, f))));
  } catch (e) {
    if (e.code === 'ENOENT') throw new Error('Riferimento assente, serve --freeze per ' + percorso(c), { cause: e });
    throw e;
  }
  const { geometry, removed, snapshot, hashes, pins } = JSON.parse(meta);
  if (!isDeepStrictEqual(pins, PIN) || geometry.version !== 1 || !isDeepStrictEqual(geometry.fixture, identita(c))) {
    throw new Error('Riferimento incompatibile con il manifesto');
  }
  if (sha256(png) !== hashes.png || sha256(raw) !== hashes.raw ||
      sha256(json({ geometry, removed, snapshot })) !== hashes.metadata) {
    throw new Error('SHA-256 del riferimento alterato');
  }
  return { png, raw, geometry, removed, snapshot };
}

// L'unico percorso di scrittura delle tre prove congelate. Metadati per
// ultimi, così una scrittura interrotta non lascia una coppia accettabile.
async function congela(dir, ref) {
  const { png, raw, geometry, removed, snapshot } = ref;
  const hashes = { png: sha256(png), raw: sha256(raw), metadata: sha256(json({ geometry, removed, snapshot })) };
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, 'reference.png'), png);
  await writeFile(join(dir, 'raw.png'), raw);
  await writeFile(join(dir, 'reference.json'), json({ pins: PIN, hashes, geometry, removed, snapshot }));
}

// capture produce ogni volta un contesto nuovo. I tre modi rimangono
// espliciti nei rapporti, anche quando il confronto dà zero differenze.
export async function eseguiCaso(c, { root, capture, freeze = false, product, english = false }) {
  if (freeze && (product || english)) throw new Error('Non si congela il prodotto');
  if (english && !product) throw new Error('Serve il prodotto per la prova inglese');
  const path = percorso(c);
  const dir = join(root, path);
  const mode = freeze ? 'freeze' : product ? (english ? 'product-en' : 'product-it') : 'replay';
  const ref = freeze ? await capture() : await leggi(dir, c);
  if (!isDeepStrictEqual(ref.geometry.fixture, identita(c))) throw new Error('Identità della cattura errata');
  const second = await capture();
  // Anche il fondale usato per il prodotto deve provenire dalla stessa scena.
  if (freeze || product) verificaCoppia(ref, second);
  if (freeze) await congela(dir, ref);
  const actual = product ? await product(second) : second;
  const { diff, ...comparison } = confronta(ref, actual, { english });
  if (mode === 'replay' && (!isDeepStrictEqual(ref.snapshot, second.snapshot) || !isDeepStrictEqual(ref.removed, second.removed))) {
    comparison.errors.push('stato o regia diversi');
    comparison.ok = false;
  }
  if (mode === 'replay' && !ref.raw.equals(second.raw)) {
    comparison.errors.push('raw diverso');
    comparison.ok = false;
  }
  const report = { mode, path, ...comparison, reference: sha256(ref.png), actual: sha256(actual.png) };
  const out = english ? join(dir, 'en') : dir;
  await mkdir(out, { recursive: true });
  await writeFile(join(out, 'actual.png'), actual.png);
  await writeFile(join(out, 'diff.png'), diff);
  if (actual.whole) await writeFile(join(out, 'whole.png'), actual.whole);
  await writeFile(join(out, 'geometry.json'), json({ reference: ref.geometry, actual: actual.geometry }));
  await writeFile(join(out, 'report.json'), json(report));
  return report;
}

export async function foglio(root, reports) {
  const items = reports.map(({ path, mode, ok }) => {
    const out = mode === 'product-en' ? path + '/en' : path;
    return `<section><a href="${out}/report.json">${ok ? 'OK' : 'DIFF'} ${path}</a> <a href="${path}/raw.png">Raw</a>
<div><img loading="lazy" alt="Riferimento" src="${path}/reference.png"><img loading="lazy" alt="Confronto" src="${out}/actual.png"></div></section>`;
  });
  const title = { freeze: 'Due acquisizioni del bozzetto', replay: 'Riferimento e nuova acquisizione',
    'product-it': 'Riferimento e prodotto', 'product-en': 'Geometria del prodotto in inglese' }[reports[0]?.mode];
  const html = `<!doctype html><html lang="it"><meta charset="utf-8"><title>P01 · ${title}</title>
<style>body{font:16px system-ui;margin:2em}section{margin:2em 0}div{display:flex;gap:1%}img{width:49%;object-fit:contain;object-position:top}img:hover{cursor:zoom-in}img:active{position:fixed;inset:0;width:100%;height:100%;background:#222}</style>
<h1>${title}</h1><p>${reports.length} confronti · ${reports.filter(r => !r.ok).length} con differenze. Tieni premuta una foto per ingrandirla.</p>${items.join('\n')}</html>`;
  await writeFile(join(root, 'index.html'), html);
}
