import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { isDeepStrictEqual } from 'node:util';
import { FONTI, PIN, SCENE, SCELTE, SIMULAZIONI, percorso } from './manifest.mjs';
import { misura, stabilizza } from './confronto.mjs';
import { preparaSelezione } from './selezione.mjs';

export const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

export function verificaFonte(k, bytes) {
  if (!Object.hasOwn(FONTI, k) || sha256(bytes) !== FONTI[k].sha256) {
    throw new Error('SHA-256 diverso dalla fonte approvata ' + k);
  }
  return bytes.toString('utf8');
}

export async function leggiFonti({ originali = false } = {}) {
  const sources = {};
  for (const [k, f] of Object.entries(FONTI)) {
    const bytes = await readFile(new URL('./approvati/' + f.file, import.meta.url));
    sources[k] = verificaFonte(k, bytes);
    if (originali && sha256(await readFile(f.path)) !== f.originale) {
      throw new Error('SHA-256 diverso per l\'originale ' + k);
    }
  }
  if (originali && sha256(await readFile(SCELTE.path)) !== SCELTE.sha256) {
    throw new Error('SHA-256 diverso per la decisione owner');
  }
  return Object.freeze(sources);
}

// Leggere i metadati non importa il driver, non installa né avvia un browser.
export async function verificaPin(browserVersion = PIN.chromium) {
  const json = async file => JSON.parse(await readFile(new URL('../../' + file, import.meta.url), 'utf8'));
  const { packages } = await json('package-lock.json');
  for (const pkg of ['@playwright/test', 'playwright', 'playwright-core', 'pixelmatch', 'pngjs']) {
    const path = 'node_modules/' + pkg;
    const attesa = pkg.includes('playwright') ? PIN.playwright : PIN[pkg];
    if (packages[path]?.version !== attesa || (await json(path + '/package.json')).version !== attesa) {
      throw new Error(`Pin ${pkg} diverso da ${attesa}`);
    }
  }
  const { browsers } = await json('node_modules/playwright-core/browsers.json');
  for (const name of ['chromium', 'chromium-headless-shell']) {
    const b = browsers.find(x => x.name === name);
    if (b?.revision !== PIN.revision || b.browserVersion !== PIN.chromium || browserVersion !== PIN.chromium) {
      throw new Error(`Richiesto Chromium ${PIN.chromium} r${PIN.revision}`);
    }
  }
}

export async function inContesto(browser, c, fn) {
  const context = await browser.newContext({
    viewport: { width: c.width, height: c.height }, deviceScaleFactor: 1,
    locale: c.english ? 'en-US' : 'it-IT', timezoneId: 'Europe/Rome',
    colorScheme: c.theme, reducedMotion: 'reduce', serviceWorkers: 'block', acceptDownloads: false,
  });
  try {
    await context.route('**/*', route => route.abort());
    await context.routeWebSocket(/.*/, ws => ws.close());
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', err => errors.push(err));
    // Due fotogrammi reali per la misura, senza far trascorrere neppure
    // un millisecondo nell'orologio della scena (es. 699 → 700 ms).
    await page.evaluate(() => { window.__cuFrame = requestAnimationFrame.bind(window); });
    await page.clock.install({ time: new Date('2026-12-14T13:14:00+01:00') });
    await page.clock.pauseAt(new Date('2026-12-14T13:15:00+01:00'));
    const result = await fn(page);
    if (errors.length) throw new AggregateError(errors, 'Errore nella scena ' + c.n + ' · ' + errors[0].message);
    return result;
  } finally { await context.close(); }
}

function indirizzo(c, n, landmark = SCENE[n - 1].landmark) {
  return { ...c, index: c.source === 'A' ? n - 1 : n, landmark };
}

export function verificaScena(c, letto, finale = false) {
  if (letto.mode !== 'CSS1Compat' || letto.scene !== c.index || letto.selected !== String(c.index) ||
      !isDeepStrictEqual(letto.current, ['go' + c.index]) || !letto.landmark) {
    throw new Error(`Scena ${c.n}/${c.state} non riconosciuta, attesi indice ${c.index} e ${c.landmark}`);
  }
  if (!isDeepStrictEqual(letto.variants, c.source === 'A' ? ['A', 'A'] : ['A', 'A', 'A'])) {
    throw new Error('Variante diversa dalla A');
  }
  if (letto.theme !== c.theme || letto.dark !== (c.theme === 'dark')) throw new Error('Tema non applicato');
  if (finale) {
    const ev = letto.evidence ?? {};
    if ((c.n === 11 && c.state === 'reconnect' && (!ev.synced || ev.offline !== false)) ||
        (c.n === 12 && c.state === 'second' && (ev.turn !== 1 || !ev.buyMark)) ||
        (c.n === 12 && c.state === 'wrong' && (ev.turn !== 0 || !ev.alert?.includes('«Rapida» costa 5,00 €')))) {
      throw new Error(`Stato ${c.n}/${c.state} non raggiunto`);
    }
    const over = ['over-cap', 'chat-over-cap'].includes(c.state);
    const pagamento = (c.n === 5 && ['default', 'chat'].includes(c.state)) ||
      ([11, 12].includes(c.n) && c.state === 'receipt') || over;
    if (pagamento || letto.receipt) {
      const expected = { amount: over ? '51,90 €' : '42,90 €', cap: '50,00 €', disabled: over };
      if (!isDeepStrictEqual(letto.receipt, expected)) throw new Error('Scontrino o tetto non conforme');
    }
    if (letto.error) throw new Error(`Stato ${c.n}/${c.state} non raggiunto · ${letto.error}`);
  }
}

async function controlla(page, c, finale = false) {
  const letto = await page.evaluate(({ source, landmark, n, state: nome }) => {
    const q = s => document.querySelector('#stage ' + s);
    const amount = q('.pay .pairs .total dd');
    const receipt = amount && {
      amount: amount.innerText, cap: q('.pay .pairs > :last-child dd')?.innerText.split(' · ')[0],
      disabled: q('[data-a="approve"]')?.disabled,
    };
    let error = '';
    if (n === 21 && /^\d+$/.test(nome) && q('.budgetBar')?.getAttribute('aria-valuenow') !== nome) error = 'percentuale';
    if (nome === 'sent' && state.phase !== 'sent') error = 'invio';
    if (nome === 'sent-copy' && !state.outcome?.description.includes('Posta inviata')) error = 'copia inviata';
    if (nome === 'approved' && state.phase !== 'approved') error = 'autorizzazione';
    if (nome === 'before-dispatch' && state.phase !== 'approved') error = 'tempo di invio';
    if (nome === 'paused' && !state.paused) error = 'pausa';
    if (nome === 'stop-after' && !state.stoppedAfter) error = 'Stop tardivo';
    if (nome === 'stop-before' && state.stoppedAfter !== false) error = 'Stop anticipato';
    if (nome === 'pause-pending' && !state.waiting) error = 'attesa PC';
    if (n === 13 && nome === 'provisional' && !q('.transcript')) error = 'testo sopra il campo';
    if (n === 12 && nome === 'cleared' && q('.mark')) error = 'segni non cancellati';
    return {
      scene, dark, selected: document.querySelector('#selector').value,
      current: [...document.querySelectorAll('#rail [aria-current="step"]')].map(e => e.dataset.a),
      variants: source === 'A' ? [...variants] : [variants[12], variants[13], variants[21]],
      mode: document.compatMode, theme: document.documentElement.dataset.talosMode,
      landmark: !!q(landmark), receipt, error,
      evidence: { synced: state.synced, offline: state.offline, turn: state.turn,
        buyMark: !!q('.buy .mark'), alert: document.querySelector('#alert').textContent },
    };
  }, c);
  verificaScena(c, letto, finale);
}

export async function seleziona(page, c) {
  await page.evaluate(({ index: n, variants: scelte, dark: scuro, theme }) => {
    Object.assign(variants, scelte);
    dark = scuro;
    if (theme !== undefined) document.documentElement.dataset.talosMode = theme;
    go(n);
  }, preparaSelezione(c));
  await controlla(page, indirizzo(c, c.start));
}

export async function applica(page, step) {
  if (step.ms) return page.clock.runFor(step.ms);
  await page.evaluate(s => {
    const stage = document.querySelector('#stage');
    if (s.event === 'Escape') {
      stage.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      return;
    }
    const a = s.action ?? s;
    const selector = s.selector ?? '[data-a="' + a + '"]';
    const target = /^go\d+$/.test(a) ? document.querySelector('#rail ' + selector) : stage.querySelector(selector);
    if (!target || target.disabled || target.closest('[inert]')) throw new Error('Azione non disponibile ' + selector);
    if (!s.event || s.event === 'click') return target.click();
    target.value = s.value;
    if (target.value !== s.value) throw new Error('Valore non disponibile ' + selector);
    target.dispatchEvent(new Event(s.event, { bubbles: true }));
  }, step);
}

// Durante la regia alcune viste vengono sostituite integralmente, es. passaggio
// privato → ricontrollo. Non riutilizzare il landmark iniziale in questi stati.
function landmarkDopo(n, step, precedente) {
  const a = step.action ?? step;
  if (step.to) return SCENE[n - 1].landmark;
  if (n <= 8 && a === 'stop') return '[role="status"]';
  if ([5, 6].includes(n) && a === 'approve') return '.hud .body h3';
  if (n === 7 && a === 'return') return '[data-a="resumeHandoff"]';
  if (n === 12 && ['marks', 'teach1', 'hit2', 'delegate'].includes(a)) return '.hud .hudFoot';
  if (n === 12 && a === 'receipt') return '.pay .total';
  if (n === 13 && ['pause', 'submit', 'interrupt'].includes(a)) return '.speaking .compose';
  if (n === 14 && a === 'add') return '.handoff';
  if (n === 16 && a === 'return') return '[data-a="work"]';
  if (n === 16 && a === 'work') return '.target';
  if (n === 16 && (a === 'mouse' || step.event === 'Escape')) return '.handoff';
  if (n === 17 && a === 'suspend') return '[data-a="see"]';
  if (n === 17 && a === 'see') return '.windowData';
  if (n === 18 && ['bin', 'delete', 'cancel'].includes(a)) return '.handoff';
  if (n === 19 && a === 'tryMail') return '.sendList, #stage .note.tint';
  if (n === 19 && ['deny', 'send'].includes(a)) return '.handoff';
  return precedente;
}

// Due copie identiche non bastano se una regola di pulizia ha nascosto
// lo stesso controllo in entrambe. Verifica di nuovo dopo la rimozione.
export function verificaCritici(c, geometry, n = c.n) {
  const { controls, regions, halo } = geometry;
  const is = (...states) => states.includes(c.state);
  const azione = id => {
    const found = controls.find(el => el.id === id);
    if (!found) throw new Error('Comando mancante · ' + id);
    return found;
  };
  const area = name => {
    if (!regions.some(r => r.name === name)) throw new Error('Regione mancante · ' + name);
  };
  const hud = (n >= 3 && n <= 8 && !is('stop-pending')) ||
    ([12, 13, 14, 16, 17, 18, 21].includes(n) && !is('add', 'stop-review', 'bin', 'deleted', 'cancellation')) ||
    (n === 19 && is('full-access', 'changed-cc'));
  if (hud) {
    azione('stop');
    if (!is('chat', 'chat-over-cap')) area('notice');
  }
  if (n === 11 && !is('outcome', 'remote-stop')) azione('remoteStop');
  if (n === 2) {
    area('cap');
    azione('cancel');
    if (!is('blocked')) azione('launch');
  }
  if ((n === 5 && !is('approved', 'before-dispatch', 'sent', 'correction-after')) ||
      ([11, 12].includes(n) && is('receipt', 'over-cap'))) {
    area('total');
    area('cap');
    azione('cancel');
    if (azione('approve').disabled !== is('over-cap', 'chat-over-cap')) throw new Error('Autorizzazione oltre tetto');
  }
  if ((n === 6 && !is('approved', 'sent')) || (n === 19 && hud)) {
    azione(n === 6 ? 'approve' : 'send');
    if (controls.filter(el => el.id === 'deny').length !== 4) throw new Error('Rifiuto parziale o di gruppo assente');
  }
  if ((n === 3 && !is('stop-pending', 'paused', 'microphone')) ||
      (n === 4 && is('default', 'acknowledged')) || (n === 13 && is('default', 'mic-off')) ||
      (n === 16 && is('work'))) {
    area('target');
    area('cursor');
    if (!halo) throw new Error('Alone assente');
  }
  if (n === 12 && is('default', 'second', 'reinstated', 'refusal', 'wrong')) {
    area('target');
    area('tip');
  }
  if (n === 21) { area('budget'); area('cap'); }
}

export async function catturaRiferimento(browser, c, html, { fondale = false } = {}) {
  percorso(c);
  const source = verificaFonte(c.source, Buffer.from(html));
  return inContesto(browser, c, async page => {
    await page.setContent(source, { waitUntil: 'load' });
    await seleziona(page, c);
    let n = c.start;
    let landmark = SCENE[n - 1].landmark;
    for (const step of c.actions) {
      await applica(page, step);
      n = step.to ?? n;
      landmark = landmarkDopo(n, step, landmark);
      await controlla(page, indirizzo(c, n, landmark));
    }
    await controlla(page, indirizzo(c, n, landmark), true);
    // Solo dati fittizi di A/B. Normalizza i Set e i campi opzionali come
    // nell'archivio JSON prima del confronto fra contesti o col replay.
    const snapshot = await page.evaluate(source => JSON.parse(JSON.stringify({
      clock: Date.now(), scene, state,
      config: source === 'A' ? { ...config, revoked: [...config.revoked] } : null,
    })), c.source);
    const elapsed = c.actions.reduce((sum, step) => sum + (step.ms ?? 0), 0);
    if (snapshot.clock !== Date.parse('2026-12-14T13:15:00+01:00') + elapsed) throw new Error('Deriva del tempo virtuale');
    await stabilizza(page);
    const options = { scale: 'css', animations: 'disabled', caret: 'hide' };
    const raw = await page.screenshot(options);
    const removed = await page.evaluate(selectors => {
      const stage = document.querySelector('#stage');
      const removed = [];
      for (const id of ['tools', 'guide']) document.getElementById(id).remove();
      for (const selector of selectors) {
        for (const el of stage.querySelectorAll(selector)) {
          if (el.dataset.a === 'startCost' && state.frozen) continue;
          removed.push(selector);
          el.remove();
        }
      }
      return removed;
    }, SIMULAZIONI);
    await stabilizza(page);
    const geometry = await misura(page, c);
    verificaCritici(c, geometry, n);
    const png = await page.screenshot(options);
    const result = { png, raw, geometry, removed, snapshot };
    if (fondale) {
      // Prodotto in un altro documento. Al massimo passa un raster inerte
      // del negozio, mai HTML, stile, controlli o JS della barra di esempio.
      result.frame = await page.evaluate(passaggio => {
        document.querySelector('#alert').replaceChildren();
        document.querySelector('#announce').replaceChildren();
        const pane = document.querySelector('#stage .pane .scroll');
        if (pane) {
          const { left, top, width, height } = pane.getBoundingClientRect();
          pane.replaceChildren();
          return { left, top, width, height };
        }
        const screen = document.querySelector('#stage .screen');
        const art = screen.querySelector('.browser');
        screen.replaceChildren(art);
        screen.classList.remove('halo');
        art.querySelectorAll('.pointer,.mark,.tip').forEach(el => el.remove());
        art.querySelectorAll('.target').forEach(el => el.classList.remove('target'));
        const privacy = passaggio && art.querySelector('.privacy');
        if (privacy) {
          const { top } = privacy.getBoundingClientRect();
          privacy.replaceChildren();
          return { top };
        }
        return null;
      }, c.n === 7 || c.n === 16);
      await stabilizza(page);
      result.backdrop = await page.screenshot(options);
    }
    return result;
  });
}
