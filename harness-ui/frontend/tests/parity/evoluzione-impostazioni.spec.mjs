import { test, expect } from '@playwright/test'
import { schermi, preparaScena, verificaManifesto, cosaManca } from './evoluzione-confronto.mjs'
import { confrontaNuovaScena } from './evoluzione-confronto-58.mjs'

const manca = cosaManca('TALOS_BOZZETTI', 'TALOS_FOTO_PACCHI')
test.skip(manca !== '', manca)

const avvisi=['avviso','pieno','limite']
const scene=s=>['predefinite','proposte','spente','quota',...avvisi,
  ...s.tel?['quota2','quota5','quota10','cassetto']:['ripristinate','preferenze']].map(x=>'impostazioni-'+x)
const sezione='.evo-impostazioni'
const sw=k=>sezione+' [data-sw='+k+']'
const confronto=(page,browser,s,stato)=>confrontaNuovaScena(page,browser,8,s,'impostazioni',stato)

async function apri(page,s,banco) {
  await preparaScena(page,8,s,!s.tel,banco,false)
  await expect(page.locator('#setting-tab-creazioni')).toHaveCount(1,{timeout:15000})
  if (s.tel && !await page.locator('html.td-drawer-open').count()) await page.locator('#apriCassettoBarra:visible,.evo-testa-home button:visible').click()
  const tasto=page.locator('.talos-sidebar__foot [data-vaia=impostazioni]')
  if (await tasto.isVisible()) await tasto.click()
  else await page.keyboard.press('Control+,')
  const tab=page.locator('#setting-tab-creazioni')
  const mobile=page.locator('#settingsSectionSelect')
  await page.locator('#schermoImpostazioni').waitFor({state:'visible',timeout:3500}).catch(()=>page.keyboard.press('Control+,'))
  if (await mobile.isVisible()) await mobile.selectOption('creazioni')
  else if (await tab.isVisible()) await tab.click()
  else {
    await page.locator('#settingsSectionSelect--calm').click()
    await page.locator('[data-calm-popup] [role=option]').filter({hasText:'Creazioni'}).click()
  }
  await expect(page.locator(sw('ev'))).toBeVisible()
  await expect(page.locator(sezione+' [data-frequenza]')).toBeVisible()
  await expect(page.locator(sezione+' [data-frequenza]')).toHaveValue('300')
  if (!s.tel) {
    const gruppo=page.locator('#testataGruppoStrumenti')
    if (await gruppo.getAttribute('aria-expanded')==='true') await gruppo.click()
    await expect(page.locator('#gruppoStrumenti')).toBeHidden()
  }
}

async function scrivi(page,gesto) {
  const post=page.waitForResponse(r=>r.request().method()==='POST' &&
    /\/gestione\/(preferenze|impostazioni|limite)$/u.test(r.url()),{timeout:8000})
  const [risposta]=await Promise.all([post,gesto()])
  expect.soft(risposta.status(),risposta.url()).toBe(200)
  await expect(page.locator('[data-evo-pannello]')).not.toHaveAttribute('aria-busy','true',{timeout:12000})
  await expect.soft(page.locator('.evo-impostazioni .errore')).toHaveCount(0)
}

for(const s of schermi) {
  test('SETTINGS-01 e SETTINGS-02 '+s.nome,async({page,browser})=>{
    const scatta=stato=>confronto(page,browser,s,stato)
    const cambia=k=>scrivi(page,()=>page.locator(sw(k)).click())
    const quota=page.locator(sezione+' [data-azione=limite]')
    const chiudi=()=>page.locator('dialog[open] [data-azione=chiudi]').click()
    await apri(page,s)
    await scatta('predefinite')
    await expect.soft(page.locator(s.tel?'[data-sezione] option':'[data-evo-tab]')).toHaveCount(12)
    await quota.click()
    await scatta('quota')
    if(s.tel) {
      await expect(page.locator('dialog[open] [data-azione=passa-pc]')).toBeDisabled()
      await expect(page.locator('dialog[open] .evo-motivo-pc')).toHaveText('Il limite si cambia sul PC collegato.')
      for(const gb of [2,5,10]) {
        await page.locator('dialog[open] [data-gb="'+gb+'"]').click()
        await expect.soft(page.locator('dialog[open] [data-gb="'+gb+'"][aria-pressed=true]')).toBeFocused()
        await scatta('quota'+gb)
      }
    }
    await chiudi()
    await cambia('prop')
    await scatta('proposte')
    if(!s.tel)await cambia('prop')
    await cambia('ev')
    await scatta('spente')
    await expect.soft(page.locator(sw('prop'))).toBeDisabled()
    await expect.soft(page.locator('.evo-barra__apri,.evo-riquadro')).toHaveCount(0)
    if(s.tel) {
      await page.locator(sezione+' .bp button').first().click()
      const gruppo=page.locator('#testataGruppoStrumenti')
      if (await gruppo.getAttribute('aria-expanded')!=='true') await gruppo.click()
      await scatta('cassetto')
    } else {
      await cambia('ev')
      await expect.soft(page.locator(sw('ev'))).toHaveAttribute('aria-checked','true')
      await expect.soft(page.locator('.talos-sidebar .evo-barra__spente')).toHaveCount(0)
      await expect.soft(page.locator('.talos-sidebar .evo-barra__apri')).toHaveCount(3)
      await scatta('ripristinate')
      await scrivi(page,()=>page.locator(sezione+' [data-frequenza]').selectOption('900'))
      await cambia('home')
      await scatta('preferenze')
      await expect.soft(page.locator('#schermoHome .evo-riquadro')).toHaveCount(0)
      for(const gb of [2,10,5]) {
        await quota.click()
        await scrivi(page,()=>page.locator('dialog[open] [data-gb="'+gb+'"]').click())
        await expect.soft(page.locator(sezione+' [role=meter]')).toHaveAttribute('aria-valuetext',new RegExp(gb+' GB$'))
      }
      await page.reload()
      await expect(page.locator('[data-frequenza]')).toHaveValue('900',{timeout:15000})
      await expect(page.locator(sw('home'))).toHaveAttribute('aria-checked','false')
      if (!await page.locator('#schermoImpostazioni').isVisible()) {
        await page.locator('.talos-sidebar__foot [data-vaia=impostazioni]').click()
      }
      if (!await page.locator(sw('ev')).isVisible()) await page.locator('#setting-tab-creazioni').click()
      await expect(page.locator('[data-frequenza]')).toBeVisible()
      await page.locator('[data-evo-tab=appearance]').click()
      await expect(page.locator('#setting-panel-appearance')).toBeVisible()
      await page.locator('#settingsSearch').fill('Creazioni')
      await page.locator('.settings-search-field button:visible').filter({hasText:'Creazioni'}).click()
      await expect(page.locator(sw('ev'))).toBeVisible()
    }
  })
  for(const [i,stato] of avvisi.entries())test('DISK-01 '+s.nome+' '+stato,async({page,browser})=>{
    await apri(page,s,800+i)
    await confronto(page,browser,s,stato)
    await expect(page.locator(sezione+' .avviso')).toHaveAttribute('role',i===0?'status':'alert')
  })
}
test('SETTINGS-01 manifesto',()=>verificaManifesto(8,scene))
