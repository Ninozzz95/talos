import { test, expect } from '@playwright/test'
import { mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { schermi, stabile, opzioni, cosaManca } from './evoluzione-confronto.mjs'

const manca = cosaManca('TALOS_FOTO_PACCHI')
test.skip(manca !== '', manca)

// Proposta del punto 14. Nessuna interazione con l'app o i suoi dati.
if (process.env.TALOS_BOZZETTO_R3) for (const s of schermi) {
  test('COMPLETAMENTO-5 offline '+s.nome,async({page})=>{
    const dir=join(process.env.TALOS_FOTO_PACCHI,'bozzetto5')
    mkdirSync(dir,{recursive:true})
    const richieste=[],errori=[]
    page.on('pageerror',e=>errori.push(e.message))
    await page.route('**/*',r=>{richieste.push(r.request().url());return r.abort()})
    await page.setViewportSize({width:s.width,height:s.height})
    await page.setContent(readFileSync(process.env.TALOS_BOZZETTO_R3,'utf8'))
    await page.evaluate(({tel,tema})=>{
      window.__dispositivo(tel?'telefono':'pc')
      window.__tema(tema)
      window.__vai('rilasci')
    },s)
    const app=page.locator('#app')
    const foto=async nome=>{
      await stabile(page)
      await app.screenshot({...opzioni,path:join(dir,nome+'-'+s.nome+'.png')})
      expect.soft(await app.evaluate(n=>n.scrollWidth-n.clientWidth)).toBeLessThanOrEqual(1)
    }
    await foto('rilasci')
    await app.locator('[data-azione=riepilogo]').click()
    await expect(app.locator('#risposta')).toContainText(/web.*2m 10s.*api.*errore.*48s/u)
    await foto('rilasci-dopo')
    await page.evaluate(()=>window.__vai('home'))
    await foto('home')
    await app.locator('[data-azione=aggiorna]').click()
    await expect(app.locator('#esito')).toContainText('Elenco aggiornato')
    await app.locator('.recenti [data-chat=biblioteca]').click()
    await foto('chat')
    const campo=app.locator('#messaggio')
    await campo.fill('Posso passare alle 17?')
    await app.locator('[data-azione=invia]').click()
    await expect(app.locator('#aggiunti .bolla').last()).toContainText('Posso passare alle 17?')
    await expect(campo).toHaveValue('')
    expect(errori).toEqual([])
    expect(richieste).toEqual([])
  })
}
