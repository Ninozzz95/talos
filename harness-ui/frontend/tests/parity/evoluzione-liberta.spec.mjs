import {test, expect} from '@playwright/test'
import {schermi,preparaScena,confrontaScena,verificaManifesto,cosaManca} from './evoluzione-confronto.mjs'
import {confrontaNuovaScena} from './evoluzione-confronto-58.mjs'

const manca = cosaManca('TALOS_BOZZETTI', 'TALOS_FOTO_PACCHI')
test.skip(manca !== '', manca)

const stati=['attiva','prova','spenta','bloccata']
const scene=s=>['creazioni-lista',...s.tel?['dettaglio-voce','dettaglio-icona','cassetto-aperto','rilasci-prima','rilasci-dopo']:['torna-v4'],
  ...stati.flatMap(x=>['home-'+x,'chat-'+x])]
async function barra(page,s) {
  if(s.tel && !await page.locator('html.td-drawer-open').count()) {
    await page.locator('#apriCassettoBarra:visible,.evo-testa-home button:visible').click()
  }
}
for(const s of schermi) {
  test('FREEDOM-01 '+s.nome,async({page,browser})=>{
    const foto=(scena,stato)=>confrontaScena(page,browser,5,s,scena,stato)
    await preparaScena(page,5,s)
    if (!s.tel) {
      await expect.soft(page.locator('.talos-sidebar .evo-barra__apri')).toHaveCount(3)
      await expect.soft(page.locator('.evo-lato .evo-prova-modifica')).toBeEnabled()
    }
    await foto('creazioni','lista')
    if(s.tel) {
      await page.locator('.evo-apri').first().click()
      await expect(page.locator('.evo-lato h3')).toHaveText('Deploy')
      await foto('dettaglio','voce')
      await page.locator('[data-aspetto=icona]').click()
      await foto('dettaglio','icona')
      await page.keyboard.press('Escape')
      await page.locator('.evo-indietro').click()
      await page.locator('.evo-menu-barra').click()
      await foto('cassetto','aperto')
    } else {
      const campo=page.locator('.evo-lato input').first()
      const salvata=page.waitForResponse(r=>r.url().endsWith('/gestione/aspetto'))
      await campo.fill('Miei rilasci')
      await campo.press('Tab')
      expect((await salvata).status()).toBe(200)
      await page.reload()
      await expect(page.locator('.talos-sidebar .evo-barra__apri').filter({hasText:'Miei rilasci'})).toHaveCount(1)
    }
  })
  test('PLACEMENT-PAGE '+s.nome,async({page,browser})=>{
    if(!s.tel) {
      await preparaScena(page,7,s,true,570+schermi.indexOf(s))
      await confrontaScena(page,browser,5,s,'torna','v4')
      return
    }
    await preparaScena(page,5,s,false,504+Number(s.tema==='dark'),false)
    await expect(page.locator('.evo-gestione-nav')).toHaveCount(1)
    await barra(page,s)
    await page.locator('.talos-sidebar [data-creazione=crz_rilasci1] .evo-barra__apri').click()
    const pulsante=page.locator('.evo-versioni-vista .evo-pulsante')
    await expect(pulsante).toBeVisible()
    await confrontaScena(page,browser,5,s,'rilasci','prima')
    const invii=[]
    page.on('request',r=>{if(r.url().endsWith('/azioni'))invii.push(r.postDataJSON())})
    const esito=page.waitForResponse(r=>r.url().endsWith('/azioni'),{timeout:4000}).catch(()=>null)
    await pulsante.dblclick({timeout:2500}).catch(()=>{})
    expect.soft((await esito)?.status()).toBe(200)
    expect.soft(invii.map(x=>x.testo)).toEqual(['Riassumi i rilasci'])
    await expect.soft(pulsante).toBeDisabled()
    await expect.soft(page.locator('.evo-versioni-vista .evo-risposta p')).toHaveText(
      'Il rilascio di web è riuscito in 2m 10s. Quello di api si è fermato con un errore dopo 48s.',{timeout:4500})
    await confrontaScena(page,browser,5,s,'rilasci','dopo')
  })
  for(const [i,stato] of stati.entries())test('PLACEMENT-01 '+s.nome+' '+stato,async({page,browser})=>{
    await preparaScena(page,5,s,!s.tel,500+i,false)
    const foto=async posto=>{
      const nodo=page.locator('.evo-riquadro[data-posto='+posto+']')
      await expect.soft(nodo).toHaveAttribute('data-stato',stato,{timeout:1700})
      await expect.soft(nodo.locator('.evo-segno')).toHaveCount(1,{timeout:500})
      if (posto==='chat') {
        await expect.soft(page.locator('#conversation')).not.toHaveClass(/is-restoring/)
        if (!s.tel) {
          // Verifica anche il percorso con i dettagli aperti. Il bozzetto
          // mostra la conversazione estesa, ottenuta dal comando della barra.
          const dettagli=page.locator('[data-c=Inspector]')
          await expect(dettagli).toHaveCount(1)
          await expect(dettagli).toBeVisible()
          const area=await dettagli.boundingBox()
          const chat=await page.locator('#schermoChat').boundingBox()
          expect.soft(area.x).toBeGreaterThanOrEqual(chat.x+chat.width-1)
          await page.locator('.desktop-context-toggle').click()
          await expect.soft(dettagli).toBeHidden()
          await expect.soft(page.locator('.evo-dialogo .evo-riquadro')).toBeVisible()
        }
        await expect.soft(page.locator('#schermoChat > .evo-chat textarea')).toBeVisible({timeout:3000})
        await expect.soft(nodo).toBeInViewport({ratio:1})
      }
      if (s.tel && posto==='chat') {
        const area=await nodo.first().boundingBox({timeout:1500}).catch(()=>null)
        expect.soft(Math.abs((area?.width??0)-(s.width-28)),'margini del riquadro in chat').toBeLessThanOrEqual(1)
      }
      await confrontaNuovaScena(page,browser,5,s,posto,stato)
    }
    await expect(page.locator('.evo-gestione-nav')).toHaveCount(1,{timeout:12000})
    const naviga=async selettore=>{
      await barra(page,s)
      const comando=page.locator(selettore).first()
      await comando.click({timeout:3000}).catch(e=>console.log('navigazione',e.message.slice(0,200)))
    }
    if(!await page.locator('#schermoHome').isVisible())await naviga('[data-vaia=home]')
    const recenti=page.locator('#schermoHome .workspace-recent')
    await expect.soft(recenti).toHaveCount(4)
    await expect.soft(recenti.first()).toContainText('Avviso della biblioteca')
    await foto('home')
    const interazione = stato==='attiva' && s.tel && s.tema==='dark'
    if (interazione) {
      await page.locator('#schermoHome [data-home-action=refresh]').click()
      await expect.soft(page.locator('#schermoHome [role=status]')).toContainText('Elenco aggiornato · 4 conversazioni locali')
      await recenti.first().click()
    } else await naviga('.talos-session-item:has-text("Avviso della biblioteca"),.talos-sidebar button:has-text("Avviso della biblioteca")')
    await foto('chat')
    console.log('origine',await page.evaluate(()=>[document.documentElement.dataset.schermo,
      ...[...document.querySelectorAll('#conversation .talos-message--user')].map(n=>n.dataset.giro)]))
    if (interazione) {
      const campo=page.locator('.evo-scrivi textarea')
      await campo.fill('Posso passare alle 17?')
      await expect(page.locator('#composerInput')).toHaveValue('Posso passare alle 17?')
      const ricevuta=page.waitForResponse(r=>r.request().method()==='POST' &&
        r.url().includes('/api/v1/sessions/') && r.request().postData()?.includes('Posso passare alle 17?'),{timeout:8000}).catch(()=>null)
      await campo.press('Enter')
      expect.soft((await ricevuta)?.ok()).toBe(true)
      await expect(page.locator('#conversation .talos-message--user').last()).toContainText('Posso passare alle 17?')
    }
  })
}
test('FREEDOM-02 manifesto',()=>verificaManifesto(5,scene))
