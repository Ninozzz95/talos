import { test, expect } from '@playwright/test'
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { PNG } from 'pngjs'
import pixelmatch from 'pixelmatch'
import { cosaManca } from './evoluzione-confronto.mjs'

const manca = cosaManca('TALOS_BOZZETTI', 'TALOS_FOTO_PACCO4')
test.skip(manca !== '', manca)
const bozzetti = process.env.TALOS_BOZZETTI
const foto = process.env.TALOS_FOTO_PACCO4
const oggi = new Date('2026-12-14T12:15:00Z')
const salva = (nome, dati) => writeFileSync(join(foto, nome), dati)
const schermo = '#schermoCreazione'
const dimensioni = [[1280,720],[1280,800],[390,844],[1024,800],[1440,900]]
const temi = ['light','dark']
const schermi = (width, height, tema) => [width + 'x' + height, tema].join('-')
test.beforeEach(async ({ context }) => {
  mkdirSync(foto, { recursive: true })
  await context.route('**/*', route => {
    const req = route.request()
    if (req.headers()['service-worker'] || !/^http:\/\/127\.0\.0\.1:516[6789]\//u.test(req.url())) return route.abort()
    return route.continue()
  })
})
test.afterEach(async ({ page }, info) => {
  if (info.status !== 'passed' && !page.isClosed()) {
    const nome = 'diagnosi-' + info.title.replace(/[^a-zA-Z0-9-]+/g, '-').slice(0, 60)
    await page.screenshot({ path: join(foto, nome + '.png'), timeout: 5000 })
  }
})

async function apri(page, width, height, tema, lingua = 'it', url = '/') {
  await page.setViewportSize({ width, height })
  await page.emulateMedia({ colorScheme: tema, reducedMotion: 'reduce' })
  await page.clock.setFixedTime(oggi)
  await page.addInitScript(({ tema, lingua }) => {
    if (window !== window.top) return
    localStorage.setItem('talos.harness.desktop.barra.gruppi.v1', JSON.stringify({ lavoro: false, strumenti: true }))
    localStorage.setItem('talos.harness.desktop.settings.copy.v1', String(Number.MAX_SAFE_INTEGER))
    localStorage.setItem('talos.harness.desktop.settings.v1', JSON.stringify({ version: 1, appearance: {
      colorMode: tema, uiLanguage: lingua, themePreset: 'calm', themePresetVersione: 2 } }))
  }, { tema, lingua })
  await page.goto(url, { waitUntil: 'domcontentloaded' })
  await entra(page, width)
}
async function entra(page, width) {
  await page.waitForFunction(() => !document.querySelector('#talosAvvio') && Boolean(window.__talosHarnessUiRuntime), null, { timeout: 30000 })
  const nav = page.locator('#gruppoStrumenti .evo-gestione-nav')
  await expect(nav).toHaveCount(1, { timeout: 15000 })
  if (await page.locator(schermo).isVisible()) return
  if (width <= 860 && !(await page.locator('html.td-drawer-open').count())) await page.locator('#apriCassettoBarra:visible,.evo-testa-home button:visible').click()
  if (!(await nav.isVisible())) await page.locator('#testataGruppoStrumenti').click()
  await nav.click({ timeout: 15000 })
  await expect(page.locator(schermo)).toBeVisible()
}
async function stabile(page) {
  await page.mouse.move(0, 0)
  await page.evaluate(async () => {
    await document.fonts.ready
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  })
}
async function struttura(page, riferimento, telefono) {
  return page.evaluate(({ riferimento, telefono }) => {
    const classe = n => '.' + (riferimento ? '' : 'evo-') + n
    const base = document.querySelector(riferimento ? '#app' : '#schermoCreazione')
    const r = n => {
      if (!n) return null
      const { x, y, width, height } = n.getBoundingClientRect()
      const s = getComputedStyle(n)
      return { x, y, width, height, font: s.font, color: s.color, background: s.backgroundColor, radius: s.borderRadius }
    }
    const tutti = n => [...base.querySelectorAll(classe(n))]
    const sb = document.querySelector(riferimento ? '.sb' : '.talos-sidebar')
    const visibili = (radice, selettore) => [...radice?.querySelectorAll(selettore) ?? []].filter(n => n.getClientRects().length)
    const misura = n => ({ ...r(n), testo: n.tagName === 'SELECT' ? n.selectedOptions[0].textContent :
      n.innerText.trim().replace(/\s+/gu, ' '), icona: visibili(n, 'svg use')[0]?.getAttribute('href')?.replace(/^#(evo|i)-/, ''),
      corrente: n.getAttribute('aria-current'), spunta: n.getAttribute('aria-checked') })
    const voci = visibili(sb, riferimento ? '.ni' :
      '.evo-nuova-sessione,.td-sidebar-nav .talos-nav-item:not(.td-striscia__voce),.evo-barra__apri,.talos-sidebar__foot [data-vaia="impostazioni"]')
    const sessioni = visibili(sb, riferimento ? '.ses' : '.td-session-row .talos-session-item')
    const pannello = ['lato-testa','imp-riga','archivio','campo','eyebrow','v','dl','switch','lato-piede','stato-vuoto']
    return {
      barra: r(sb), voci: voci.map(misura), sessioni: sessioni.slice(0, 4).map(misura),
      testate: visibili(sb, riferimento ? '.nh' : '.td-nav-head,.evo-barra__testa,.talos-sidebar__block-head').map(misura),
      elementi: Object.fromEntries(pannello.map(k => [k,visibili(base,classe(k)).map(misura)])),
      permessi: visibili(base,classe('dl') + ' dd').map(n => n.innerText),
      testa: r(base.querySelector(classe('bp'))), filtri: tutti('chip').map(n => [n.textContent, n.getAttribute('aria-pressed'), r(n)]),
      righe: tutti('riga').map(n => ({ ...r(n), nome: n.querySelector(classe('nm')).innerText,
        icona: n.querySelector(classe('ic') + ' use').getAttribute('href').replace(/^#(evo|i)-/, ''),
        stato: n.querySelector(classe('pill')).textContent, versione: n.querySelector(classe('vv')).textContent,
        uso: n.querySelector(classe('uu')).textContent, posto: n.querySelector(classe('dv')).textContent,
        segno: !!n.querySelector(classe('segno') + ' use'), selezionata: n.classList.contains('sel') })),
      lato: r(base.querySelector(classe('lato'))), telefono,
    }
  }, { riferimento, telefono })
}
async function confronto(page, browser, nome, tema, scena = 'creazioni') {
  const { width, height } = page.viewportSize()
  const tel = width === 390
  const tipo = tel ? 'telefono' : 'schermo'
  const html = readFileSync(join(bozzetti, 'bozzetto-evolution-' + tipo + '-2026-12-14.html'))
  const sha = createHash('sha256').update(html).digest('hex')
  expect(browser.version()).toBe('151.0.7922.34')
  expect(sha).toBe(tel ? '73b67313b9770e7c3265ff72b775096909f1c2f872e6f1b27a5db76e23a9ce39' : '67056b945d96495e512df1285b6616c8e2022033c3e5fb07a3cf625dfa08f25a')
  const opzioni = { caret: 'hide', animations: 'disabled', scale: 'css' }
  await stabile(page)
  const prodotto = await page.screenshot(opzioni)
  salva(nome + '-prodotto.png', prodotto)
  const attuale = await struttura(page, false, tel)
  const ref = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1, colorScheme: tema,
    locale: 'it-IT', timezoneId: 'Europe/Rome', reducedMotion: 'reduce', serviceWorkers: 'block' })
  let riferimento, originale
  try {
    await ref.route('**/*', route => route.abort())
    await ref.clock.setFixedTime(oggi)
    await ref.setContent(html.toString('utf8'))
    await ref.evaluate(({ tema, scena, tel }) => {
      document.documentElement.dataset.talosMode = tema
      window.__vai(scena, 'A', 'B')
      // FE-058, correzione approvata dall'owner il 15/12, dopo la verifica SHA.
      for (const n of document.querySelectorAll('.ni .lb')) {
        if (n.textContent === 'Officina attrezzi') n.textContent = 'Officina strumenti'
      }
      if (!tel) {
        document.querySelector('.testa').style.display = 'none'
        document.querySelector('[data-azione="rigioca"]')?.closest('.piccolo')?.style.setProperty('display', 'none')
      }
    }, { tema, scena, tel })
    await stabile(ref)
    originale = await struttura(ref, true, tel)
    riferimento = await ref.screenshot(opzioni)
  } finally { await ref.close() }
  salva(nome + '-bozzetto.png', riferimento)
  const a = PNG.sync.read(prodotto), b = PNG.sync.read(riferimento)
  const diff = new PNG({ width, height }), coppia = new PNG({ width: width * 2, height })
  for (const [i, png] of [a, b].entries()) {
    expect([png.width, png.height]).toEqual([width, height])
    PNG.bitblt(png, coppia, 0, 0, width, height, i * width, 0)
  }
  const op = { threshold: 0.05, includeAA: true }
  const pixel = pixelmatch(a.data, b.data, diff.data, width, height, op)
  const percento = 100 * pixel / (width * height)
  const regioni = (tel ? [[0,390]] : [[0,232],[232,728],[960,320]]).map(([x, w]) => {
    const ritaglio = png => {
      const area = new PNG({ width: w, height })
      PNG.bitblt(png, area, x, 0, w, height, 0, 0)
      return area.data
    }
    return 100 * pixelmatch(ritaglio(a), ritaglio(b), null, w, height, op) / (w * height)
  })
  salva(nome + '-diff.png', PNG.sync.write(diff))
  salva(nome + '-coppia.png', PNG.sync.write(coppia))
  salva(nome + '.json', JSON.stringify({ nome, sha, browser: browser.version(), pixel, percento, regioni, attuale, originale }, null, 2))
  console.log('SCREEN-A-01', nome, pixel, percento.toFixed(5) + '%', regioni.map(n => n.toFixed(5)))
  const controlla = (a, b, chiave) => {
    expect.soft(a.length, nome + ' ' + chiave).toBe(b.length)
    for (const [i, att] of a.entries()) {
      const rif = b[i]
      if (!rif) continue
      const etichetta = nome + ' ' + chiave + ' ' + i
      for (const k of ['testo','icona','corrente','spunta']) expect.soft(att[k], etichetta + ' ' + k).toEqual(rif[k])
      for (const k of ['x','y','width','height']) expect.soft(Math.abs(att[k] - rif[k]), etichetta + ' ' + k).toBeLessThanOrEqual(1)
    }
  }
  if (!tel || scena === 'cassetto') {
    controlla(attuale.voci, originale.voci, 'navigazione')
    controlla(attuale.sessioni, originale.sessioni, 'sessioni')
    expect.soft(attuale.barra.width).toBe(232)
    await expect(page.locator('#realSessionsBlock .real-session-item')).toHaveCount(69)
    await expect(page.locator('#sessionList .talos-sidebar__block-head .talos-nav-item__count')).toHaveText('69')
  }
  expect.soft(attuale.permessi).toEqual(originale.permessi)
  for (const k of ['v','dl','archivio','switch','stato-vuoto']) controlla(attuale.elementi[k], originale.elementi[k], k)
  if (scena === 'creazioni') {
    const identita = ({ icona, stato, versione, uso, posto, segno, selezionata }) => ({ icona, stato, versione, uso, posto, segno, selezionata })
    expect.soft(attuale.righe.map(identita)).toEqual(originale.righe.map(identita))
    expect.soft(attuale.filtri.map(f => f.slice(0,2))).toEqual(originale.filtri.map(f => f.slice(0,2)))
    expect.soft(attuale.righe.map(r => r.nome)).toEqual(originale.righe.map(r => r.nome))
    for (const [i, r] of originale.righe.entries()) {
      for (const k of ['x','y','width','height']) expect.soft(Math.abs(attuale.righe[i][k] - r[k]), nome + ' ' + k + i).toBeLessThanOrEqual(1)
    }
  }
}

for (const [width, height] of dimensioni) for (const tema of temi) {
  const nome = schermi(width, height, tema)
  test('SCREEN-A-01 ' + nome, async ({ page, browser }) => {
    const errori = []
    page.on('pageerror', e => errori.push(e.message))
    await apri(page, width, height, tema, 'it', 'http://127.0.0.1:5166/')
    await expect(page.locator('.evo-riga')).toHaveCount(6, { timeout: 15000 })
    await expect(page.locator('.talos-sidebar .evo-barra__apri')).toHaveCount(3)
    if (width !== 390) await expect(page.locator('.evo-lato h3')).toHaveText('Deploy')
    if ([1280,390].includes(width)) await confronto(page, browser, nome, tema)
    else {
      // Dopo il clic su Creazioni la barra si compatta sotto il puntatore.
      const spese = page.locator('.talos-sidebar .evo-barra__voce[data-creazione="crz_spese001"]')
      const disattiva = spese.locator('.evo-barra__annulla')
      await spese.hover()
      await expect(disattiva).toHaveText('Disattiva')
      await expect(disattiva).toHaveCSS('opacity', '1')
      await stabile(page)
      await expect(disattiva).toHaveCSS('opacity', '0')
      salva(nome + '-prodotto.png', await page.screenshot())
    }
    await expect(page.locator('#gruppoStrumenti [data-vaia=doctor] + .evo-gestione-nav')).toHaveAttribute('aria-current','page')
    await expect(page.locator('.talos-sidebar [aria-current=page]')).toHaveCount(1)
    await expect(page.locator('.evo-riga .evo-segno')).toHaveCount(6)
    await expect(page.locator('html')).toHaveAttribute('data-talos-resolved-color-mode', tema)
    await expect(page.locator('html')).toHaveAttribute('data-talos-theme', 'calm')
    if (width === 390) {
      await page.locator('.evo-apri').first().click()
      await expect(page.locator('.evo-lato h3')).toHaveText('Deploy')
      await confronto(page, browser, nome + '-dettaglio', tema, 'dettaglio')
      await page.locator('.evo-indietro').click()
      await page.locator('.evo-chip').last().click()
      await expect(page.locator('.evo-apri')).toHaveCount(1)
      await page.locator('.evo-apri').click()
      await expect(page.locator('.evo-ripristina')).toBeVisible()
      await confronto(page, browser, nome + '-archivio', tema, 'archivio')
      await page.locator('.evo-indietro').click()
      await page.locator('.evo-chip').first().click()
      await expect(page.locator('.evo-apri')).toHaveCount(6)
      await page.locator('.evo-apri').first().click()
      await page.locator('.evo-indietro').click()
      await page.locator('.evo-menu-barra').click()
      await expect(page.locator('.evo-gestione-nav')).toBeVisible()
      await confronto(page, browser, nome + '-cassetto', tema, 'cassetto')
    } else {
      expect.soft((await page.locator('.talos-sidebar').boundingBox()).width).toBe(232)
      expect.soft(await page.locator('.evo-switch i').evaluate(n => getComputedStyle(n).transitionDuration)).toBe('0s')
    }
    expect(errori).toEqual([])
  })
  if (width === 390) test('SCREEN-A-01 vuota ' + tema, async ({ page, browser }) => {
    await apri(page, width, height, tema, 'it', 'http://127.0.0.1:5169/')
    await expect(page.locator('.evo-stato-vuoto')).toContainText('Ancora nessuna creazione')
    await confronto(page, browser, nome + '-vuota', tema, 'vuota')
  })
}

test('SCREEN-A-01 tastiera, ricerca, sei identità, ricarica, menu ed inglese', async ({ page }) => {
  await apri(page, 1280, 800, 'dark', 'en')
  await expect(page.locator('.evo-bp h2')).toHaveText('Creations')
  const apriRiga = page.locator('.evo-apri')
  for (const [i, titolo] of ['Deploy','Spese del mese','Orari treni','Server di casa','Lettura veloce','Diario palestra'].entries()) {
    await apriRiga.nth(i).press(i % 2 ? 'Space' : 'Enter')
    await expect(page.locator('.evo-lato h3')).toHaveText(titolo)
    if (i === 3) await expect(page.locator('.evo-riprendi')).toBeVisible()
  }
  await expect(page.locator('.evo-switch')).toHaveCount(0)
  await page.reload()
  await entra(page, 1280)
  await expect(page.locator('.evo-lato h3')).toHaveText('Diario palestra')
  await page.locator('.evo-lato .evo-altro').press('Escape')
  await expect(apriRiga.last()).toBeFocused()
  await apriRiga.first().click({ button: 'right' })
  await expect(page.locator('.evo-menu')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.locator('.evo-menu')).toHaveCount(0)
  await page.locator('.evo-cerca').fill('zzzz')
  await expect(page.locator('.evo-stato-vuoto')).toContainText('No creations found')
  await page.locator('.evo-stato-vuoto button').click()
  await expect(apriRiga).toHaveCount(6)
})

test('SCREEN-A-01 HTTP spegni, riaccendi, archivia, ripristina e ricarica', async ({ page }) => {
  await apri(page, 1280, 800, 'light')
  for (const op of ['spegni','riaccendi','archivia','ripristina']) {
    const risposta = page.waitForResponse(r => r.url().endsWith('/gestione/' + op), { timeout: 10000 })
    const [r] = await Promise.all([risposta, page.locator(['spegni','riaccendi'].includes(op) ? '.evo-switch' : '.evo-' + op).click()])
    expect(r.status()).toBe(200)
    const stato = (await r.json()).data.creazione.stato
    await expect(page.locator('.evo-lato')).toHaveAttribute('data-stato', stato)
    salva(op + '.png', await page.screenshot())
  }
  await expect(page.locator('.evo-switch')).toHaveCount(0)
  await expect(page.locator('.evo-riprendi')).toBeVisible()
  await page.reload()
  await entra(page,1280)
  await expect(page.locator('.evo-lato')).toHaveAttribute('data-stato', 'SPENTA')
  await expect(page.locator('.evo-v')).toHaveCount(3)
})

test('SCREEN-A-01 richiesta PC e Non ora dal pannello, nuova carta nella sessione di origine', async ({ page }) => {
  await apri(page, 1280, 800, 'light')
  const server = page.locator('[data-id="crz_server01"].evo-riga .evo-apri')
  const riprendi = async () => {
    await server.click()
    await expect(page.locator('.evo-lato h3')).toHaveText('Server di casa')
    const risposta = page.waitForResponse(r => r.url().endsWith('/gestione/riprendi'), { timeout: 15000 })
    await page.locator('.evo-riprendi').click()
    expect((await risposta).status()).toBe(202)
    const carta = page.locator('.evo-carta.real-approval-card').filter({ has: page.locator('.evo-carta__no') }).last()
    await expect(carta).toBeVisible({ timeout: 15000 })
    await expect(carta).toContainText('Server di casa')
    return carta.getAttribute('data-request-id')
  }
  const prima = await riprendi()
  const differita = page.waitForResponse(r => r.url().endsWith('/gestione/non-ora'), { timeout: 15000 })
  await page.locator('.evo-carta__no').last().click()
  expect((await differita).status()).toBe(200)
  await page.reload()
  await entra(page, 1280)
  expect(await riprendi()).not.toBe(prima)
})

test('SCREEN-A-01 soglie senza maschere', () => {
  const files = readdirSync(foto).filter(f => f.endsWith('.json'))
  const attesi = temi.flatMap(tema => ['1280x720-' + tema,'1280x800-' + tema,
    ...['','-dettaglio','-archivio','-cassetto','-vuota'].map(s => '390x844-' + tema + s)])
  expect(files.sort()).toEqual(attesi.map(n => n + '.json').sort())
  for (const file of files) {
    const r = JSON.parse(readFileSync(join(foto, file)))
    expect.soft(r.percento, file).toBeLessThanOrEqual(0.10)
    expect.soft(Math.max(...r.regioni), file).toBeLessThanOrEqual(0.20)
  }
})
