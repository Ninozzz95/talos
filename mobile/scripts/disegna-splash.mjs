/**
 * Disegna la schermata d'avvio di Android dal PRIMO fotogramma dell'intro, com'è scritto in index.html: così i due coincidono.
 * Si rilancia se cambiano poster, misure o carattere: `node scripts/disegna-splash.mjs`.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'

const mobile = join(dirname(fileURLToPath(import.meta.url)), '..')
const leggi = (file) => readFileSync(join(mobile, file))
const LATO = 288 // dp: la misura dell'immagine nella schermata di Android 12+, senza sfondo proprio
const pagina = leggi('index.html').toString('utf8')
    .replace(/<script[\s\S]*?<\/script>/gu, '')
    .replace('/src/assets/intro/poster.webp', `data:image/webp;base64,${leggi('src/assets/intro/poster.webp').toString('base64')}`)
    .replace('</head>', `<style>@font-face{font-family:Orbitron;font-weight:600;src:url(data:font/woff2;base64,${leggi('node_modules/@fontsource/orbitron/files/orbitron-latin-600-normal.woff2').toString('base64')})}
        html,body,#talos-avvio{background:none!important}</style></head>`)

const browser = await chromium.launch()
try {
    for (const [tema, nome] of [['light', 'splash_talos_chiaro'], ['dark', 'splash_talos_scuro']]) {
        const contesto = await browser.newContext({ viewport: { width: 400, height: 400 }, deviceScaleFactor: 4, colorScheme: tema })
        const p = await contesto.newPage()
        await p.setContent(pagina)
        await p.evaluate(async () => { await document.fonts.load('600 26px Orbitron'); await document.fonts.ready; await document.querySelector('img').decode() })
        const png = await p.screenshot({ omitBackground: true, clip: { x: (400 - LATO) / 2, y: (400 - LATO) / 2, width: LATO, height: LATO } })
        const webp = await p.evaluate(async (dati) => {
            const img = new Image(); img.src = `data:image/png;base64,${dati}`; await img.decode()
            const tela = document.createElement('canvas'); tela.width = img.width; tela.height = img.height
            tela.getContext('2d').drawImage(img, 0, 0)
            return tela.toDataURL('image/webp', 0.95).split(',')[1]
        }, png.toString('base64'))
        const dove = join(mobile, 'android/app/src/main/res/drawable-nodpi')
        mkdirSync(dove, { recursive: true })
        writeFileSync(join(dove, `${nome}.webp`), Buffer.from(webp, 'base64'))
        console.log(nome, Math.round(webp.length * 0.75 / 1024), 'KB')
        await contesto.close()
    }
} finally {
    await browser.close()
}
