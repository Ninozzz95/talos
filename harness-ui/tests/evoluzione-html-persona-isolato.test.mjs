// The free HTML of a personal component («libero», catalogo-persona.mjs) is never
// rendered: the compiler emits only its name and parameters, the Creations frontend
// draws every node with textContent, and no Creations file has a raw-HTML sink.
// If one day the HTML has to be shown, it goes through the artifact iframe sandbox,
// never into the page: these tests turn red the moment it leaks.
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { creaCatalogoPersona } from '../src/evoluzione/catalogo-persona.mjs';
import { compila } from '../src/evoluzione/compilatore.mjs';
import { leggi } from '../src/evoluzione/lettore.mjs';

const radice = join(dirname(fileURLToPath(import.meta.url)), '..');
const MALIGNO = '<img src=x onerror="alert(1)"><script>fetch("/api/v1/providers")</script><iframe srcdoc="<b>x</b>"></iframe>';

const persona = () => /** @type {any} */ (creaCatalogoPersona({ componenti: [
  { id: 'crz_libe0001', nome: 'Vetrina', forma: 'libero', versione: 1, parametri: ['titolo'], html: MALIGNO },
] })).catalogo;

test('EV-HP-01: a libero component compiles to name and parameters only, never its HTML', () => {
  const catalogo = persona();
  assert.equal(catalogo.cerca('Vetrina').html, MALIGNO, 'the catalogue keeps the HTML (precondition)');
  const esito = /** @type {any} */ (compila(leggi('root = Pagina("x", [Vetrina("ciao")])'), { catalogoPersona: catalogo }));
  assert.equal(esito.ok, true, JSON.stringify(esito).slice(0, 300));
  const testo = JSON.stringify(esito);
  for (const pezzo of ['onerror', '<script', '<img', 'srcdoc', 'alert(1)', '<iframe']) {
    assert.equal(testo.includes(pezzo), false, `${pezzo} leaked into the compiled Creation`);
  }
  const trovati = [];
  JSON.parse(testo, (k, v) => { if (v && typeof v === 'object' && v.component === 'Vetrina') trovati.push(v); return v; });
  assert.ok(trovati.length >= 1, 'the libero component is in the output');
  for (const v of trovati) {
    assert.deepEqual(Object.keys(v).sort(), ['@catalogId', 'component', 'id', 'parametri'], JSON.stringify(v));
    assert.deepEqual(v.parametri, { titolo: 'ciao' });
  }
});

test('EV-HP-02: the Creations frontend has no raw-HTML sink and never reads .html', () => {
  const cartella = join(radice, 'frontend', 'src', 'components');
  const file = readdirSync(cartella).filter((n) => /^evoluzione.*\.js$/.test(n));
  assert.ok(file.length >= 5, `found ${file.length} Creations files`);
  const pozzi = /\binnerHTML\b|\bouterHTML\b|insertAdjacentHTML|\bsrcdoc\b|DOMParser|createContextualFragment|document\.write|\.html\b/;
  for (const nome of file) {
    const righe = readFileSync(join(cartella, nome), 'utf8').split('\n');
    for (const [i, riga] of righe.entries()) {
      if (/^\s*(\*|\/\/|\/\*)/.test(riga)) continue; // comments name mockup files (*.html)
      assert.equal(pozzi.test(riga), false, `${nome}:${i + 1} ${riga.trim().slice(0, 120)}`);
    }
  }
  // every node of a Creation is built with createElement + textContent
  const principale = readFileSync(join(cartella, 'evoluzione.js'), 'utf8');
  assert.ok(/function el\(tag, classe, testo\) \{\n\s+const n = document\.createElement\(tag\)[\s\S]{0,240}n\.textContent = testo/.test(principale), "el() must build nodes with createElement + textContent");
});

test('EV-HP-03: the personal catalogue reaches only the compiler, the validator and the provenance check', () => {
  const sorgenti = [];
  const giro = (d) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      if (e.name === 'node_modules' || e.name === 'dist') continue;
      const p = join(d, e.name);
      if (e.isDirectory()) giro(p);
      else if (/\.(mjs|js|ts)$/.test(e.name)) sorgenti.push(p);
    }
  };
  giro(join(radice, 'src'));
  giro(join(radice, 'frontend', 'src'));
  const chi = sorgenti.filter((p) => /catalogoPersona|catalogo-persona/.test(readFileSync(p, 'utf8')))
    .map((p) => p.slice(radice.length + 1).replaceAll('\\', '/')).sort();
  assert.deepEqual(chi, ['src/evoluzione/compilatore.mjs', 'src/evoluzione/provenienza.mjs', 'src/evoluzione/validatore.mjs']);
});
