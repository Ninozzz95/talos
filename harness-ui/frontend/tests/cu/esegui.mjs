import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { matrice, percorso, RINVIATI } from './manifest.mjs';
import { catturaRiferimento, leggiFonti, verificaPin } from './riferimenti.mjs';
import { catturaProdotto, supporta } from './scena-prodotto.mjs';
import { eseguiCaso, foglio } from './01.spec.mjs';

export function opzioni(args) {
  const { values: o } = parseArgs({ args, options: {
    package: { type: 'string', default: '01' }, scene: { type: 'string' }, state: { type: 'string' },
    browser: { type: 'boolean' }, freeze: { type: 'boolean' }, product: { type: 'boolean' },
    english: { type: 'boolean' }, originali: { type: 'boolean' },
  } });
  if (o.package !== '01') throw new Error('Il banco accetta solo --package 01');
  if (!o.browser && (o.freeze || o.product || o.english)) throw new Error('Richiesto avvio esplicito con --browser');
  if (o.freeze && o.product) throw new Error('--freeze è riservato ai riferimenti');
  if (o.english && !o.product) throw new Error('--english richiede --product');
  if (o.scene !== undefined && !/^(0?[1-9]|1\d|2[0-2])$/.test(o.scene)) throw new Error('Scena fuori manifesto');
  return o;
}

export async function esegui(args) {
  const o = opzioni(args);
  const html = await leggiFonti({ originali: o.originali || o.freeze });
  await verificaPin();
  const requested = matrice().filter(c => (!o.scene || c.n === Number(o.scene)) &&
    (o.state === undefined || c.state === o.state));
  const cases = o.product ? requested.filter(supporta) : requested;
  if (!cases.length) throw new Error('Nessuna scena disponibile per la selezione');
  if (!o.browser) {
    return { mode: 'offline', sources: Object.keys(html), cases: cases.length,
      defaults: cases.filter(c => c.state === 'default').length, rinviati: RINVIATI };
  }

  const root = fileURLToPath(new URL('../../artifacts/cu-approved/', import.meta.url));
  await mkdir(root, { recursive: true });
  const { chromium } = await import('@playwright/test');
  const browser = await chromium.launch({ headless: true });
  const reports = [];
  try {
    await verificaPin(browser.version());
    for (const c of cases) {
      try {
        const capture = () => catturaRiferimento(browser, c, html[c.source], { fondale: o.product });
        const product = o.product ? base => catturaProdotto(browser, { ...c, english: o.english }, base) : undefined;
        const r = await eseguiCaso(c, { root, capture, product, freeze: o.freeze, english: o.english });
        reports.push(r);
        console.log(r.ok ? 'OK' : 'DIFF', r.path, r.errors.join(', '));
      } catch (e) {
        throw new Error(percorso(c) + ' · ' + e.message, { cause: e });
      }
    }
    await foglio(root, reports);
  } finally { await browser.close(); }
  const failed = reports.filter(r => !r.ok).length;
  return { mode: reports[0].mode, cases: reports.length, failed, unavailable: requested.length - cases.length, root };
}

// Le unit possono importare il modulo senza caricare Playwright.
if (import.meta.main) {
  try {
    const result = await esegui(process.argv.slice(2));
    console.log(JSON.stringify(result, null, 2));
    if (result.failed || result.unavailable) process.exitCode = 1;
  } catch (e) {
    console.error('Banco P01 · ' + e.message);
    process.exitCode = 1;
  }
}
