/**
 * EV1-WOW-01 (cura 4 della revisione di Astra): una richiesta in chat ⇒ una creazione, dall'inizio alla fine, a 390, 1024, 1280 e 1440.
 * Il modello è finto e a copione (`tests/aiuto/fornitore-finto-evoluzione-wow.mjs`); Evolution è accesa SOLO nel server di questa prova.
 * Si prova: l'anteprima cresce mentre il modello scrive ed evidenzia solo il cambiato; nell'anteprima il pulsante non manda niente;
 * la carta dice dove va, cosa legge e cosa fa; «Attiva» si accende dopo 1 s; attivata ⇒ voce nella barra, resta dopo il ricarico;
 * il pulsante dichiarato manda la sua azione UNA volta; il ripristino chiede il consenso e «Disattiva» la spegne.
 */
import { test, expect } from '@playwright/test'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'

const FOTO = process.env.TALOS_WOW_FOTO ?? ''
const CARTELLA = path.join(process.env.TALOS_WOW_RADICE, 'workspace')
const REGISTRO = process.env.TALOS_WOW_REGISTRO
const righeDelRegistro = () => (existsSync(REGISTRO) ? readFileSync(REGISTRO, 'utf8').split('\n').filter(Boolean).length : 0)
const RICHIESTA = 'Fammi una pagina Rilasci con la colonna durata dopo stato, e mettila nella barra.'

async function foto(cosa, nome) { if (FOTO) await cosa.screenshot({ path: path.join(FOTO, `${nome}.png`), animations: 'disabled' }) }

async function inPrimoPiano(nodo) {
  await expect.poll(() => nodo.evaluate((n) => {
    const r = n.getBoundingClientRect()
    return n.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))
  }), { message: 'Il testo deve restare leggibile anche sotto la domanda fissa' }).toBe(true)
}

async function pronta(page) {
  await page.waitForFunction(() => !document.querySelector('#talosAvvio') && Boolean(window.__talosHarnessUiRuntime), null, { timeout: 60_000 })
}

const spenta = process.env.TALOS_WOW_SPENTA === '1'
if (spenta) test('WOW-OFF-01 avvio desktop senza Evolution', async ({ page }) => {
  const richieste = []
  page.on('request', (r) => { if (new URL(r.url()).pathname.startsWith('/api/v1/creazioni')) richieste.push(r.url()) })
  for (let i = 0; i < 2; i++) {
    const pronto = page.waitForResponse((r) => new URL(r.url()).pathname === '/api/v1/sessions' && r.ok())
    if (i) await page.reload()
    else await page.goto('/')
    await pronta(page)
    expect((await (await pronto).json()).data).not.toHaveProperty('evoluzione')
    await expect(page.locator('.evo-barra, .evo-carta, .evo-vista, .evo-avviso, .evo-cornice, .evo-gestione-nav, #schermoCreazione, .evo-sprite')).toHaveCount(0)
    expect(richieste).toEqual([])
  }
})

const casi = spenta ? [] : [390, 1280, 1024, 1440].flatMap((w) => ['light', 'dark'].map((tema) => [w, tema]))
for (const [larghezza, tema] of casi) {
  const modifica = larghezza === 390 || larghezza === 1280
  test(`EV1-WOW-01${modifica ? ' + WOW-02' : ''} a ${larghezza} px (${tema}): dalla richiesta in chat alla creazione attiva, e indietro`, async ({ page, request, baseURL }) => {
    await page.setViewportSize({ width: larghezza, height: larghezza < 600 ? 844 : larghezza === 1440 ? 900 : 800 })
    await page.emulateMedia({ colorScheme: tema, reducedMotion: tema === 'dark' ? 'reduce' : 'no-preference' })
    const it = tema === 'light'
    const lingua = it ? 'it' : 'en'
    await page.addInitScript(({ tema, lingua }) => {
      localStorage.setItem('talos.harness.desktop.settings.v1', JSON.stringify({ version: 1, appearance: { colorMode: tema, uiLanguage: lingua } }))
    }, { tema, lingua })
    const scatto = (nome, soggetto = page) => foto(soggetto, `${larghezza}-${tema}-${nome}`)
    const attivazione = it ? 'Attiva' : 'Activate'
    const spegni = it ? 'Disattiva' : 'Turn off'
    const torna = it ? 'Torna alla versione precedente' : 'Restore previous version'
    const messaggio = it ? '«Rilasci» è attiva.' : '“Rilasci” is active.'
    const avviso = page.locator('#regioneToast .talos-toast.evo-avviso:not([data-uscita])')
    // Since b57e59143 activation opens the creation page with its own notice (evoluzione-versioni.js, corniceDelleVersioni).
    const avvisoPagina = page.locator('.evo-versioni-vista .evo-toast[role="status"]')
    const annulla = it ? "Torna com'era" : 'Undo change'
    const controllaAvvisoPagina = async (testo, bottone = annulla) => {
      await expect(avvisoPagina).toContainText(testo, { timeout: 15_000 })
      await avvisoPagina.scrollIntoViewIfNeeded()
      await expect(avvisoPagina).toBeInViewport({ ratio: 0.99 })
      await expect(avvisoPagina.getByRole('button', { name: bottone, exact: true })).toBeVisible()
      await inPrimoPiano(avvisoPagina.locator('span').first())
    }
    const controllaAvviso = async (testo) => {
      await expect(avviso).toContainText(testo, { timeout: 15_000 })
      await expect(avviso).toBeInViewport({ ratio: 0.99 })
      await expect.poll(() => avviso.evaluate((n) => {
        const a = n.getBoundingClientRect()
        const b = document.querySelector('#composerForm').getBoundingClientRect()
        return a.bottom <= b.top || a.left >= b.right || a.right <= b.left || a.top >= b.bottom
      }), { message: 'WOW-R3-TOAST' }).toBe(true)
      await expect(avviso.getByRole('button', { name: spegni, exact: true })).toBeVisible()
    }
    const azioni = []
    page.on('request', (r) => { if (r.method() === 'POST' && /\/api\/v1\/creazioni\/[^/]+\/azioni$/u.test(r.url())) azioni.push(r.url()) })

    const nuova = await request.post('/api/v1/sessions/custom', { headers: { origin: baseURL }, data: { cartellaLibera: CARTELLA, consegna: 'Ciao', modello: 'openai/gpt-5-mini' } })
    expect(nuova.status(), await nuova.text()).toBeLessThan(300)
    const sessionId = (await nuova.json()).data.sessionId
    await page.goto('/')
    await pronta(page)
    await expect(page.locator('html')).toHaveAttribute('lang', lingua)
    await expect(page.locator('html')).toHaveAttribute('data-talos-color-mode', tema)
    const barra = async () => {
      if (larghezza !== 390 || await page.locator('html.td-drawer-open').count()) return
      // On a phone the creations page covers the floating menu and carries its own (evoluzione-gestione.js, evo-menu-barra).
      const menuPagina = page.locator('.view-pane.evo-gestione.active').getByRole('button', { name: it ? 'Apri il menu' : 'Open menu', exact: true })
      if (await menuPagina.first().isVisible()) await menuPagina.first().click()
      else await page.locator('#apriCassettoBarra').click()
    }
    const chat = async () => {
      await barra()
      await page.locator(`.talos-session-item[data-real-session-id="${sessionId}"]`).click({ timeout: 15_000 })
      await expect(page.locator('#composerInput')).toBeVisible()
    }
    const scrivi = async (testo) => {
      await page.locator('#composerInput').fill(testo)
      await page.locator('#composerInput').press('Enter')
    }
    const voce = page.locator('.evo-barra__voce').filter({ hasText: 'Rilasci' })
    const vista = page.locator('.evo-versioni-vista')
    const apri = async () => {
      if (await vista.isVisible()) return // activation already opened the creation page
      await barra()
      await voce.locator('.evo-barra__apri').click()
      await expect(vista).toBeInViewport()
    }
    // The creation page has a keyboard close button, visible only on focus (evoluzione-versioni.css, evo-chiudi-pagina);
    // the phone's simple page has none, and there the user goes back through the chat list.
    const chiudiVista = async () => {
      const chiudi = vista.locator('.evo-chiudi-pagina')
      if (await chiudi.count()) {
        await chiudi.focus()
        await expect(chiudi).toBeInViewport()
        await chiudi.press('Enter')
      } else await chat()
      await expect(vista).toBeHidden()
    }
    const originale = ['Nome', 'Stato']
    const confermaOriginale = async () => {
      // Since the creations manager is wired in (b57e59143) the request opens the review page, not a card in the chat.
      const revisione = page.locator('.evo-revisione').last()
      const carta = revisione.locator('section.evo-carta')
      await expect(revisione.locator('.evo-dentro th')).toHaveText(originale, { timeout: 30_000 })
      const tasti = carta.locator('.evo-carta__tasti')
      await tasti.scrollIntoViewIfNeeded()
      await expect(tasti).toBeInViewport({ ratio: 0.95 })
      const conferma = tasti.getByRole('button', { name: attivazione, exact: true })
      await expect(conferma).toBeEnabled({ timeout: 10_000 })
      await inPrimoPiano(conferma)
      await conferma.click({ timeout: 10_000 })
      await controllaAvvisoPagina(messaggio)
      await expect(avvisoPagina.getByRole('button', { name: torna })).toHaveCount(0)
      await apri()
      await controllaTabella('1-tabella-aperta')
      await chat()
    }
    const controllaTabella = async (nome) => {
      await expect(vista.locator('th')).toHaveText(originale)
      await expect(vista.locator('td')).toHaveText(['web', 'ok', 'api', 'errore'])
      await scatto(nome)
    }
    await chat()
    await expect(page.locator('.talos-conversation').getByText('Eccomi.')).toBeVisible({ timeout: 30_000 })
    await scatto('0-prima')

    let id
    if (modifica) {
      await scrivi('Crea la tabella Rilasci con Nome e Stato nella barra.')
      await confermaOriginale()
      id = await voce.getAttribute('data-creazione')
      await scrivi('Aggiungi alla stessa tabella la colonna Durata dopo Stato.')
    } else await scrivi(RICHIESTA)

    // L'anteprima nasce e cresce: prima il titolo, poi la tabella con «Durata» dopo «Stato»; il cambiato è evidenziato
    const cornice = page.locator('.evo-cornice').nth(modifica ? 1 : 0)
    await expect(cornice.locator('.evo-striscia')).toHaveText(it ? 'Anteprima' : 'Preview', { timeout: 30_000 })
    const allInizio = await cornice.locator('[data-componente]').count()
    await expect(cornice.locator('.evo-nota')).toContainText(it ? 'non fanno niente finché non la attivi' : 'only work after activation')
    await expect(cornice.locator('th[data-colonna="durata"]')).toBeVisible({ timeout: 30_000 })
    const colonne = await cornice.locator('th').allTextContents()
    expect(colonne.indexOf('Durata')).toBe(colonne.indexOf('Stato') + 1)
    await expect(cornice.locator('.evo-nuovo').first()).toBeVisible()
    await expect(cornice.locator('.evo-pulsante')).toHaveText('Chiedi un riepilogo', { timeout: 30_000 })
    expect(await cornice.locator('[data-componente]').count()).toBeGreaterThan(allInizio) // è cresciuta mentre il modello scriveva
    await expect(cornice).toHaveClass(/evo-finita/u, { timeout: 30_000 })
    const evidenziati = await cornice.locator('.evo-nuovo').evaluateAll((n) => n.map((x) => x.dataset.componente))
    expect(evidenziati).not.toContain('root') // il titolo non è cambiato all'ultimo passo: resta spento
    await scatto('2-anteprima', cornice)
    await expect(cornice.locator('.evo-pulsante')).toHaveAttribute('aria-disabled', 'true')
    await cornice.locator('.evo-pulsante').press('Enter')
    expect(azioni).toHaveLength(0) // nell'anteprima i pulsanti non fanno niente

    // The review page (b57e59143): where it goes, what it reads, what it does, the checked version beside it; «Activate» lights up after 1 s in view
    const revisione = page.locator('.evo-revisione').last()
    // A change with the same permissions gets the short card (evoluzione-carta.js, «card.short»); on a phone it is a sheet without the h3.
    const carta = revisione.locator('section.evo-carta, section.evo-carta-corta')
    await expect(carta).toBeVisible({ timeout: 30_000 })
    if (larghezza === 390 && modifica) await expect(revisione.locator('.evo-striscia .evo-piccolo').first()).toHaveText(it ? 'versione 2' : 'version 2')
    else await expect(carta.locator('.evo-carta__testa h3')).toContainText(it ? 'Rilasci, versione ' + (modifica ? 2 : 1) : 'Rilasci, version ' + (modifica ? 2 : 1))
    if (modifica) {
      await expect(carta.locator('.evo-eyebrow').first()).toHaveText(it ? 'Carta corta · permessi invariati' : 'Short review · unchanged permissions')
      await expect(carta.locator('[data-riga="legge"] p')).toHaveText(it ? 'Invariate' : 'Unchanged')
      await expect(carta.locator('[data-riga="rete"] p')).toHaveText(it ? 'Invariata' : 'Unchanged')
    } else {
    await expect(carta.locator('[data-riga="aggiunge"] p')).toHaveText(it ? '1 voce in «Le tue creazioni»' : '1 item in “Your creations”')
    await expect(carta.locator('[data-riga="legge"] p')).toHaveText(it ? 'Niente dei tuoi dati.' : 'None of your data.')
    await expect(carta.locator('[data-riga="fa"] p')).toContainText(it ? 'scrive in questa chat' : 'in this chat')
    await expect(carta.locator('[data-riga="fa"] p')).toContainText('Riassumi i rilasci')
    }
    await expect(revisione.locator('.evo-dentro th[data-colonna="durata"]')).toBeVisible()
    if (modifica) {
      await expect(revisione.locator('.evo-dentro th.evo-nuovo')).toHaveText(['Durata'])
      await expect(revisione.locator('.evo-dentro td.evo-nuovo')).toHaveText(['2m 10s', '48s'])
      await revisione.locator('.evo-dentro th.evo-nuovo').scrollIntoViewIfNeeded()
      await expect(revisione.locator('.evo-dentro th.evo-nuovo')).toBeInViewport()
      await inPrimoPiano(revisione.locator('.evo-dentro th.evo-nuovo'))
      await scatto('2-colonna')
    }
    // The checked copy on the review page sends nothing.
    await revisione.locator('.evo-dentro .evo-pulsante').press('Enter')
    expect(azioni).toHaveLength(0)
    const tasti = carta.locator('.evo-carta__tasti')
    await tasti.scrollIntoViewIfNeeded()
    await expect(tasti).toBeInViewport({ ratio: 0.95 })
    await expect(tasti.getByRole('button', { name: it ? 'Non ora' : 'Not now' })).toBeVisible()
    const attiva = tasti.getByRole('button', { name: attivazione, exact: true })
    await expect(attiva).toBeEnabled({ timeout: 10_000 })
    await inPrimoPiano(attiva)
    await scatto('2-consenso')
    if (tema === 'dark' && !modifica) await attiva.press('Enter')
    else await attiva.click()

    await controllaAvvisoPagina(modifica ? (it ? 'Rilasci è passata alla versione 2' : 'Rilasci switched to version 2') : messaggio)
    await expect(page.locator('.evo-barra__testa')).toHaveText(it ? 'Le tue creazioniTutte' : 'Your creationsAll')
    await expect(page.locator('.evo-carta__tasti')).toHaveCount(0)
    if (modifica) await expect(voce).toHaveAttribute('data-creazione', id)
    await expect(voce).toHaveCount(1)
    if (larghezza >= 1280) await expect(voce).toBeInViewport() // la voce si vede nella barra, non sotto il piede
    await scatto('3-attivata')
    if (!modifica) {
      // Leaving the first-activation page through a chat keeps the creation in the sidebar (it used to stay hidden until a reload).
      await chat()
      await expect(vista).toBeHidden()
      await expect(voce).toHaveCount(1)
      // A live language switch redraws the sidebar while the page stays hidden; the entry survives the redraw, then back.
      // The settings select is hidden here, so the change goes through dispatchEvent like a12-dialogo-agenti.spec.mjs:162.
      for (const l of [it ? 'en' : 'it', lingua]) {
        await page.evaluate((v) => {
          const sel = document.querySelector('#setting-uiLanguageSelect')
          sel.value = v
          sel.dispatchEvent(new Event('change', { bubbles: true }))
        }, l)
        await expect(page.locator('html')).toHaveAttribute('lang', l)
        await expect(page.locator('.evo-barra__testa')).toHaveText(l === 'it' ? 'Le tue creazioniTutte' : 'Your creationsAll')
        await expect(vista).toBeHidden()
        await expect(voce).toHaveCount(1)
      }
      await apri()
    }
    if (modifica) {
      // From the page notice the change is undone at once (version 1 was already approved: no new card), and «Undo» puts version 2 back.
      await avvisoPagina.getByRole('button', { name: annulla, exact: true }).click({ timeout: 8000 })
      await controllaAvvisoPagina(it ? 'Rilasci è tornata alla versione 1. La 2 resta nelle versioni.' : 'Rilasci is back on version 1.', it ? 'Annulla' : 'Undo')
      await expect(vista.locator('.evo-dentro th')).toHaveText(originale)
      await expect(page.locator('.evo-carta__tasti')).toHaveCount(0)
      await expect.poll(async () => (await (await request.get('/api/v1/creazioni/' + id)).json()).data.creazione.attiva).toBe(1)
      await avvisoPagina.getByRole('button', { name: it ? 'Annulla' : 'Undo', exact: true }).click({ timeout: 8000 })
      await expect(vista.locator('.evo-dentro th[data-colonna="durata"]')).toBeVisible({ timeout: 15_000 })
      await expect.poll(async () => (await (await request.get('/api/v1/creazioni/' + id)).json()).data.creazione.attiva).toBe(2)
      await expect(voce).toHaveAttribute('data-creazione', id)
    }

    // Resta dopo il ricarico
    await page.reload()
    await pronta(page)
    await expect(page.locator('html')).toHaveAttribute('data-talos-color-mode', tema)
    await expect(page.locator('html')).toHaveAttribute('lang', lingua)
    const url = page.url()
    await expect(page.locator('.evo-carta__tasti')).toHaveCount(0)
    await expect(page.locator('.evo-barra__voce').filter({ hasText: 'Rilasci' })).toHaveCount(1, { timeout: 30_000 })

    // Aperta: il pulsante dichiarato manda la sua azione una volta (anche col doppio clic) e il modello la riceve una volta
    const primaDelClic = righeDelRegistro()
    if (modifica) await chat()
    await apri()
    await expect(vista.locator('th[data-colonna="durata"]')).toBeVisible()
    await scatto('4-dopo-ricarica')
    await vista.locator('.evo-pulsante').dblclick()
    await expect(vista.locator('.evo-pulsante')).toHaveText(/✓$/u, { timeout: 15_000 })
    await expect.poll(righeDelRegistro, { timeout: 30_000 }).toBe(primaDelClic + 1)
    expect(azioni).toHaveLength(1)
    expect(righeDelRegistro()).toBe(primaDelClic + 1)

    await chiudiVista()
    if (modifica) {
      await expect(page.locator('#conversation')).toContainText('Riepilogo: due rilasci', { timeout: 20_000 })
      await barra()
      await voce.locator('.evo-barra__menu').click({ timeout: 8000 })
      await expect(page.getByRole('menuitem', { name: spegni, exact: true })).toBeVisible()
      const voceRipristina = page.getByRole('menuitem', { name: torna })
      await inPrimoPiano(voceRipristina)
      const [richiesta] = await Promise.all([
        // With the manager the menu restore goes straight back through gestione/torna (evoluzione.js:625-640, evoluzione-versioni.js tornaAVersione).
        page.waitForResponse((r) => new URL(r.url()).pathname === `/api/v1/creazioni/${id}/gestione/torna`, { timeout: 15_000 }),
        voceRipristina.click({ timeout: 8000 }),
      ])
      expect(richiesta.status()).toBe(200)
      await controllaAvvisoPagina(it ? 'Rilasci è tornata alla versione 1. La 2 resta nelle versioni.' : 'Rilasci is back on version 1.', it ? 'Annulla' : 'Undo')
      await scatto('6-avviso-ripristino')
      await apri()
      await controllaTabella('6-ripristinata')
      await chiudiVista()
      await expect(voce).toHaveAttribute('data-creazione', id)
      const stato = await (await request.get('/api/v1/creazioni/' + id, { headers: { origin: baseURL } })).json()
      expect(stato.data.creazione.attiva).toBe(1)
      expect(stato.data.creazione.versioni).toHaveLength(2)
    }
    // Disattiva senza cambiare pagina.
    await barra()
    // With two versions the row carries the "⋯" menu (restore + turn off), otherwise a direct Turn off button (evoluzione.js:326).
    if (modifica) {
      await voce.locator('.evo-barra__menu').click({ timeout: 8000 })
      await page.getByRole('menuitem', { name: spegni, exact: true }).click({ timeout: 8000 })
    } else await voce.getByRole('button', { name: spegni, exact: true }).click()
    await expect(page.locator('.evo-barra__voce')).toHaveCount(0, { timeout: 15_000 })
    await expect(vista).toHaveCount(0)
    expect(azioni).toHaveLength(1)
    expect(righeDelRegistro()).toBe(primaDelClic + 1)
    expect(page.url()).toBe(url)
    const elenco = await (await request.get('/api/v1/creazioni', { headers: { origin: baseURL } })).json()
    expect(elenco.data.creazioni.filter((c) => c.stato === 'ACCESA')).toHaveLength(0)
    await expect(avviso).toContainText(it ? '«Rilasci» è disattivata.' : '“Rilasci” is off.')
    await inPrimoPiano(avviso.locator('p'))
    await scatto('7-disattivata')
  })
}
