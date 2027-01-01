import { execSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

import path from 'node:path'

import { defineConfig, type Plugin } from 'vite'

import vue from '@vitejs/plugin-vue'

import tailwindcss from '@tailwindcss/vite'



// Deep-debug build stamp (owner: "dobbiamo debuggare esattamente quello che

// succede, non andare alla cieca") — a git SHA + build time baked at compile

// time so the Doctor tells us EXACTLY which APK is running. Never fails the

// build if git is unavailable.

function talosBuildId(): string {

    let sha = 'nogit'

    try { sha = execSync('git rev-parse --short HEAD', { encoding: 'utf8' }).trim() } catch { /* keep */ }

    return `${sha} @ ${new Date().toISOString()}`

}



// L'intro parte prima dell'app (`src/avvio/intro.ts`): un file suo, chiesto appena la pagina si apre, e il primo disegno scritto
// dentro la pagina. Vite metterebbe tutti i moduli della pagina in un file solo, e l'intro aspetterebbe di nuovo l'app intera.
const INTRO = 'src/avvio/intro.ts'
const POSTER = '/src/assets/intro/poster.webp'
const FONT = 'orbitron-latin-600-normal'
function introPrima(): Plugin[] {
    let costruisce = false
    return [
        {
            name: 'talos-intro-disegno',
            transformIndexHtml: {
                order: 'pre',
                handler: (html) => html.replace(POSTER, () => `data:image/webp;base64,${readFileSync(path.join(__dirname, POSTER)).toString('base64')}`),
            },
        },
        {
            name: 'talos-intro-prima',
            configResolved(config) { costruisce = config.command === 'build' },
            buildStart() {
                if (costruisce) this.emitFile({ type: 'chunk', id: path.resolve(__dirname, INTRO), name: 'intro' })
            },
            transformIndexHtml: {
                order: 'post',
                handler(html, { bundle }) {
                    const file = Object.values(bundle ?? {})
                    const suo = file.find((x) => x.type === 'chunk' && x.facadeModuleId?.replaceAll('\\', '/').endsWith(INTRO))
                    const font = file.find((x) => x.fileName.includes(FONT) && x.fileName.endsWith('.woff2'))
                    if (bundle && !suo) throw new Error('TALOS_INTRO_MISSING: the intro has no file of its own')
                    // `blocking="render"`: il primo fotogramma ha già il tema dell'app, senza un lampo di quello del dispositivo
                    const righe = [
                        font && `<link rel="preload" as="font" type="font/woff2" crossorigin href="/${font.fileName}">`,
                        `<script type="module" async blocking="render" crossorigin src="/${suo?.fileName ?? INTRO}"></script>`,
                    ].filter(Boolean).join('\n        ')
                    return html.replace('</title>', () => `</title>\n        ${righe}`)
                },
            },
        },
    ]
}

// https://vite.dev/config/

export default defineConfig({

    define: {

        __TALOS_BUILD_ID__: JSON.stringify(talosBuildId()),

        // Vue's three production flags, which were never set — so the build was
        // shipping support for things this app does not do.
        //
        // Checked before switching them off rather than assumed: of 115 `.vue`
        // components, 106 use `<script setup>`, ZERO declare `export default {}`,
        // and no `defineComponent` call carries `data`/`methods`/`computed`/
        // `watch`. The Options API is not used anywhere, so compiling support
        // for it into the entry chunk is weight for a feature nobody calls.
        //
        // Without these defined, the flags stay `true` in the bundled runtime
        // and the dead branches survive tree-shaking, because a bundler cannot
        // drop a branch on a value it has not been told.
        __VUE_OPTIONS_API__: false,

        __VUE_PROD_DEVTOOLS__: false,

        __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: false,

    },

    plugins: [

        vue(),

        tailwindcss(),
        introPrima(),

        // Product review 2026-07-25: @fontsource ships .woff next to .woff2 and

        // both end up in the APK. The Android System WebView is Chromium, which

        // has supported WOFF2 since Chrome 36 — the .woff fallbacks can never be

        // selected, so they were ~213KB of dead weight in the bundle and on disk.

        {

            name: 'talos-drop-legacy-woff',

            enforce: 'post' as const,

            generateBundle(_options: unknown, bundle: Record<string, unknown>) {

                // Product review 2026-07-26 (defect #3, P2): deleting the files

                // was only half the job — the CSS was emitted BEFORE this hook

                // and still carried 17 `url(...woff) format("woff")` fallbacks

                // pointing at files no longer in the package. Harmless while

                // woff2 wins, but it is a lie inside a shipped artifact and a

                // 404 for any engine that reaches for the fallback.

                for (const [fileName, asset] of Object.entries(bundle)) {

                    if (!fileName.endsWith('.css')) continue

                    const chunk = asset as { source?: unknown }

                    if (typeof chunk.source !== 'string') continue

                    chunk.source = chunk.source.replace(
                        /,?\s*url\((?:[^)]*\.woff|data:font\/woff;[^)]*)\)\s*format\(["']woff["']\)/g,
                        '',
                    )

                }

                for (const fileName of Object.keys(bundle)) {

                    if (fileName.endsWith('.woff')) delete bundle[fileName]

                }

            },

        },

    ],

    worker: {

        format: 'es',

    },

    build: {

        manifest: true,

        // I marchi del computer (fuori dalla radice, dove Vite rifiuta `?no-inline`) restano file: mai dentro il JavaScript dell'elenco Chat.
        assetsInlineLimit: (file) => (file.replaceAll('\\', '/').includes('/loghi-fornitori/') ? false : undefined),

    },

    resolve: {

        alias: [
            { find: /^zod$/, replacement: path.resolve(__dirname, './src/lib/zodCsp.ts') },
            { find: '@', replacement: path.resolve(__dirname, './src') },
        ],

    },

})
