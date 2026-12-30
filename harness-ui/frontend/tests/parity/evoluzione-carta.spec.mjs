import { test, expect } from '@playwright/test'
import { schermi, preparaScena, confrontaScena, verificaSoggetto, verificaManifesto, soloProdotto, cosaManca } from './evoluzione-confronto.mjs'

const manca = cosaManca('TALOS_BOZZETTI', 'TALOS_FOTO_PACCHI')
test.skip(manca !== '', manca)

const scene = s => s.tel
  ? ['anteprima-inizio','carta-fondo','carta-controlli','anteprima-ritorno','anteprima-spiegazione','anteprima-rinviata','dettaglio-corta']
  : ['anteprima-attesa','anteprima-pronta','anteprima-sfocata','anteprima-fondo','anteprima-spiegazione','anteprima-rinviata','anteprima-attivata']
const carta = '.evo-revisione .real-approval-card'
const server = 'crz_server01'
const deploy = 'crz_deploy01'

async function apri(page,s,id = server) {
  await page.locator('.evo-riga[data-id='+id+'] .evo-apri').click()
  const lato = page.locator('.evo-lato[data-id='+id+']')
  await lato.locator(s.tel ? '.evo-vedi-prova' : '.evo-riprendi').click()
  const c = page.locator(carta)
  await expect(c).toBeVisible({timeout:15000})
  await expect(c).toHaveAttribute('data-id',id)
  await expect(c.locator('.evo-dichiarazioni > div')).toHaveCount(id===server ? 11 : 2)
  await expect(c.locator('.evo-carta__attiva')).toHaveCount(s.tel ? 0 : 1)
  return c.getAttribute('data-request-id')
}
async function prontezza(page) {
  const b = page.locator(carta+' .evo-carta__attiva')
  // Posizionamento tramite scorrimento normale. Nessun accesso al timer.
  const rete = page.locator(carta+' [data-riga=rete]')
  await rete.scrollIntoViewIfNeeded()
  await expect(b).toBeEnabled({timeout:4000})
  return b
}
for (const s of schermi) {
  test('CARD-B-01 percorso '+s.nome, async ({page,browser}) => {
    const foto = (stato,scena='anteprima')=>confrontaScena(page,browser,6,s,scena,stato)
    const comandi = []
    page.on('request',r=>{ if (r.method()==='POST' && /\/(azioni|approve|resume)$/.test(r.url())) comandi.push(r.url()) })
    try {
      await preparaScena(page,6,s)
      const id = await apri(page,s)
      const b = page.locator(carta+' .evo-carta__attiva')
      const salto = page.locator('.evo-salto')
      if (s.tel) {
        expect(id).toBeNull()
        await foto('inizio')
        await salto.click()
        await foto('fondo','carta')
        await page.locator('[data-riga=controlli] button').click()
        await expect(page.locator('dialog[open]')).toBeVisible()
        await foto('controlli','carta')
        await page.keyboard.press('Escape')
        await salto.click()
        await foto('ritorno')
      } else {
        expect(id).toBeTruthy()
        await expect(b).toBeDisabled()
        await foto('attesa')
        const lato = await page.locator(carta).boundingBox()
        expect.soft(lato.x).toBeCloseTo(960,0)
        expect.soft(lato.width).toBeCloseTo(320,0)
        await prontezza(page)
        await foto('pronta')
        await page.evaluate(()=>window.dispatchEvent(new Event('blur')))
        await expect(b).toBeDisabled()
        await foto('sfocata')
        await page.evaluate(()=>window.dispatchEvent(new Event('focus')))
        const corpo = page.locator('.evo-carta__corpo')
        await corpo.evaluate(n=>{n.scrollTop=n.scrollHeight})
        await foto('fondo')
        await corpo.evaluate(n=>{n.scrollTop=0})
        await prontezza(page)
      }
      const riavvia = page.locator('.evo-revisione .evo-tabella button')
      await expect(riavvia).toHaveCount(3)
      for (const b of await riavvia.all()) await expect(b).toBeDisabled()
      await expect(page.locator('.evo-striscia')).not.toContainText('dati veri')
      // L'azione è bloccata. La tastiera può ancora far leggere il motivo.
      await riavvia.first().press('Enter')
      await expect(page.locator('.evo-avviso-prova')).toContainText('jellyfin')
      await page.locator('.evo-avviso-prova').click()
      await foto('spiegazione')
      expect(comandi).toEqual([])
      await page.locator(carta+' .evo-carta__no').click()
      await expect(page.locator('.evo-riga[data-id='+server+']')).toBeVisible()
      if (s.tel) await expect(page.locator('.evo-chip[data-filtro=daAttivare]')).toHaveAttribute('aria-pressed','true')
      else {
        await expect(page.locator('.evo-riga.sel')).toHaveAttribute('data-id',server)
        await expect(page.locator('.evo-lato h3')).toHaveText('Deploy')
      }
      await foto('rinviata')
      if (!s.tel) {
        await page.locator('.evo-riga.sel .evo-apri').click()
        await expect(page.locator('.evo-lato h3')).toHaveText('Server di casa')
        const nuova = await apri(page,s)
        expect(nuova).not.toBe(id)
        await (await prontezza(page)).click()
        await expect(page.locator('.evo-versioni-vista .evo-toast')).toBeVisible({timeout:10000})
        await foto('attivata')
        await page.locator('.evo-toast button').click()
        await expect(page.locator('.evo-lato[data-id='+server+'] .evo-riprendi')).toBeVisible()
        await soloProdotto(page,6,s,'prima-annullata')
        expect(comandi.filter(x=>x.endsWith('/approve'))).toHaveLength(1)
      }
    } finally {
      if (!page.isClosed()) await soloProdotto(page,6,s,'fine-percorso')
    }
  })

  test('CARD-EDIT-01 permessi invariati '+s.nome, async ({page,browser}) => {
    await preparaScena(page,9,s)
    try {
      await apri(page,s,deploy)
      await expect(page.locator(carta)).toHaveAttribute('data-tipo','corta')
      if (s.tel) await confrontaScena(page,browser,6,s,'dettaglio','corta')
      else {
        await expect(page.locator('.evo-carta__attiva')).toBeDisabled()
        await prontezza(page)
        await soloProdotto(page,6,s,'corta-pronta')
      }
      await page.locator(carta+' .evo-carta__no').click()
    } finally {
      if (!page.isClosed()) await soloProdotto(page,6,s,'fine-corta')
    }
  })
}

test('CARD-B-01 controlli negativi del comparatore',()=>{
  const modello = {tema:'light',centro:[{testo:'Server'}],permessi:[{coperto:false}],segno:[{}]}
  expect(verificaSoggetto(modello,modello)).toEqual([])
  for (const stato of [{centro:[]},{centro:[{testo:'Deploy'}]},{segno:[]},{permessi:[{coperto:true}]},
    {permessi:[{coperto:false},{coperto:false}]},{tema:'dark'}]) {
    expect(verificaSoggetto({...modello,...stato},modello).length).toBeGreaterThan(0)
  }
})
test('CARD-B-01 manifesto e soglie',()=>verificaManifesto(6,scene))
