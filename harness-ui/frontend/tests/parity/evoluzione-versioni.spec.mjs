import { test, expect } from '@playwright/test'
import { schermi, preparaScena, attendiCatalogo, confrontaScena, verificaManifesto, soloProdotto, cosaManca } from './evoluzione-confronto.mjs'

const manca = cosaManca('TALOS_BOZZETTI', 'TALOS_FOTO_PACCHI')
test.skip(manca !== '', manca)

const scene = s => ['torna-v4','torna-v3','torna-rimessa',...s.tel?['versioni-aperte','torna-recupero']:[]]
const durata = '.evo-versioni-vista th[data-colonna=Durata]'
const stato = '.evo-versioni-vista .evo-striscia .evo-piccolo'

for (const s of schermi) {
  test('UNDO-01 e RECOVERY-01 '+s.nome, async ({page,browser})=>{
    const foto = (passo,scena='torna')=>confrontaScena(page,browser,7,s,scena,passo)
    const torna = async (via,v) => {
      const risposta = page.waitForResponse(r=>r.url().endsWith('/gestione/torna'),{timeout:10000})
      await page.locator(via).click()
      const r = await risposta
      expect(r.status()).toBe(200)
      expect((await r.json()).data.creazione.versioni).toHaveLength(4)
      await expect(page.locator(stato)).toContainText('versione '+v)
      await expect(page.locator(durata)).toHaveCount(v===4?1:0)
    }
    const storico = v => '.evo-v[data-versione="'+v+'"] button'
    const apri = s.tel ? '.evo-versioni-vista .evo-main > .evo-bp .evo-sm' : '.evo-striscia .evo-ico'
    const chiudi = s.tel ? 'dialog .evo-ico' : '.evo-versioni .evo-ico'
    const approvazioni = []
    page.on('request',r=>{if (r.url().endsWith('/approve')) approvazioni.push(r.url())})
    try {
      // La geometria a 390 può anche appartenere a un PC autenticato.
      // L'autorizzazione del telefono è verificata separatamente.
      await preparaScena(page,7,s,true)
      await expect(page.locator(durata)).toHaveCount(1)
      if (!s.tel) await expect(page.locator('.evo-v.on .evo-pill')).toContainText('1 di 3')
      await foto('v4')
      if (s.tel) {
        await page.locator(apri).click()
        await expect(page.locator('dialog[open] .evo-v')).toHaveCount(4)
        await foto('aperte','versioni')
      }
      await page.locator(chiudi).click()
      await expect(page.locator('.evo-v')).toHaveCount(0)
      await soloProdotto(page,7,s,'chiuso')
      if (!s.tel) await page.locator(apri).click()
      await torna('.evo-toast button',3)
      await foto('v3')
      await torna('.evo-toast button',4)
      await foto('rimessa')
      await page.locator('.evo-recupero-azioni button').first().click()
      if (s.tel) {
        await foto('recupero')
        await page.keyboard.press('Escape')
      } else {
        await expect(page.locator('.evo-recupero-info')).toBeVisible()
        await soloProdotto(page,7,s,'recupero')
      }
      await torna('.evo-striscia .evo-sm',3)
      await torna('.evo-striscia .evo-sm',4)
      for (const v of [3,4,1,4]) {
        if (s.tel) await page.locator(apri).click()
        await torna(storico(v),v)
      }
      expect(approvazioni).toEqual([])
      await page.reload()
      await attendiCatalogo(page)
      if (s.tel && !await page.locator('html.td-drawer-open').count()) await page.locator('#apriCassettoBarra:visible,.evo-testa-home button:visible').click()
      await page.locator('.talos-sidebar .evo-tutte').click()
      await page.locator('.evo-riga[data-id=crz_deploy01] .evo-apri').click()
      await expect(page.locator('.evo-lato .evo-v')).toHaveCount(4)
      await expect(page.locator('.evo-lato .evo-v.on b')).toHaveText('v4')
      await soloProdotto(page,7,s,'gestione')
    } finally {
      if (!page.isClosed()) await soloProdotto(page,7,s,'fine-percorso')
    }
  })
  if (s.tel) test('PHONE-07 nessuna credenziale del PC '+s.nome,async ({page})=>{
    await preparaScena(page,7,s,false)
    await page.locator('.evo-versioni-vista .evo-main > .evo-bp .evo-sm').click()
    await expect(page.locator('dialog .evo-stato-pc')).toBeVisible()
    await expect(page.locator('dialog .evo-v button:not([aria-disabled=true])')).toHaveCount(0)
    await soloProdotto(page,7,s,'telefono-senza-consenso')
  })
}
test('UNDO-01 manifesto e soglie',()=>verificaManifesto(7,scene))
