<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { Blocks, BookOpen, ChevronDown, Cpu, Package, Smartphone } from '@lucide/vue'
import { useTalosI18n } from '@/i18n'
import { talosNpuTermsText } from '@/lib/models/npuTerms'
import { TALOS_NATIVE_COMPONENTS } from '@/lib/legal/nativeComponents'
import { talosLicenzeDellaLibreria } from '@/lib/legal/licenzeScelte'
import {
    TALOS_ANDROID_LICENZE_SENZA_TESTO,
    talosTestoAndroid,
    talosTestoCrateRust,
    talosTestoNativo,
    type TalosLicenzeNative,
} from '@/lib/legal/testiLicenze'

/**
 * ⛔ NOTE LEGALI — owner, 01/10/2026: «blocco della build e note complete».
 *
 * Quattro parti, una per fonte, e nessuna inventata:
 *  - il software Qualcomm (PKLA 3.8: l'avviso dei suoi diritti; e le condizioni
 *    approvate, leggibili in ogni momento, non solo al momento di accettarle);
 *  - i componenti nativi e i modelli (`lib/legal/nativeComponents.ts`, dalle
 *    provenienze del repo);
 *  - le librerie Android (AboutLibraries, `src/generated/androidLicenses.json`);
 *  - le librerie dell'interfaccia (license-checker, `src/generated/npmLicenses.json`).
 * N1 (25/10/2026): anche i nativi e le librerie Android hanno il TESTO completo della licenza, nello stesso blocco richiudibile
 * delle voci npm (`src/generated/nativeLicenses.json`, `lib/legal/testiLicenze.ts`).
 * Gli elenchi generati si caricano solo qui: sono centinaia di KB che il
 * pacchetto d'avvio non deve portarsi dietro.
 */
interface NpmVoce { package: string, license: string, repository: string | null, note: string | null, text: string | null }
interface AndroidVoce { uniqueId: string, name: string, artifactVersion?: string, licenses?: string[] }

const { t, tTesto, locale } = useTalosI18n()
const termini = computed(() => talosNpuTermsText(String(locale.value ?? 'it')))
const terminiAperti = ref(false)

const npm = ref<NpmVoce[] | null>(null)
const android = ref<Array<{ id: string, name: string, version: string, licenses: string, text: string | null, termsUrl: string | null }> | null>(null)
const nativi = ref<Record<string, string | null> | null>(null)
const testoAperto = ref<string | null>(null)
const apri = (chiave: string) => { testoAperto.value = testoAperto.value === chiave ? null : chiave }

onMounted(async () => {
    const [npmJson, androidJson, testiJson] = await Promise.all([
        import('@/generated/npmLicenses.json'),
        import('@/generated/androidLicenses.json'),
        import('@/generated/nativeLicenses.json'),
    ])
    npm.value = (npmJson.default as NpmVoce[])
    const testi = testiJson.default as unknown as TalosLicenzeNative
    // iroh: sotto la sua licenza, gli avvisi dei crate Rust compilati nella stessa libreria (cargo-about, `fonti.json`).
    const rust = talosTestoCrateRust(testi, (url) => t('legal.sourceCode', { url }))
    nativi.value = Object.fromEntries(TALOS_NATIVE_COMPONENTS.map((voce) => {
        const testo = talosTestoNativo(voce.name, testi)
        const conRust = voce.name === 'iroh (iroh-ffi)' && testo && rust
            ? `${testo}

${t('legal.rustNotice', { count: testi.rust.crates })}

${rust}`
            : testo
        return [voce.name, conRust]
    }))
    const dati = androidJson.default as unknown as { libraries: AndroidVoce[], licenses: Record<string, { name?: string, url?: string, content?: string }> }
    android.value = dati.libraries
        .map((voce) => ({
            id: voce.uniqueId,
            name: voce.name,
            version: voce.artifactVersion ?? '',
            // JNA e le altre librerie «A OR B»: la licenza che usiamo, con le offerte accanto (`lib/legal/licenzeScelte.ts`).
            licenses: talosLicenzeDellaLibreria(voce.uniqueId, voce.licenses ?? [], dati.licenses,
                (licence, offered) => t('legal.chosenLicense', { licence, offered }), (chiave) => t(chiave)),
            text: talosTestoAndroid(voce.uniqueId, voce.licenses ?? [], dati.licenses, testi),
            // Condizioni di Google senza testo da ridistribuire (`TALOS_ANDROID_LICENZE_SENZA_TESTO`): l'indirizzo dove si leggono.
            termsUrl: (voce.licenses ?? []).filter((k) => TALOS_ANDROID_LICENZE_SENZA_TESTO[k]).map((k) => dati.licenses[k]?.url).find(Boolean) ?? null,
        }))
        .sort((a, b) => a.id.localeCompare(b.id))
})
</script>

<template>
    <div class="legal" data-testid="talos-legal-panel">
        <section data-testid="talos-legal-qualcomm">
            <h3><Cpu aria-hidden="true" />{{ t('legal.qualcommTitle') }}</h3>
            <p>{{ t('legal.qualcommBody') }}</p>
            <p class="notice"><BookOpen aria-hidden="true" />{{ t('b20Dati.readOnly') }}</p>
            <button
                type="button"
                class="talos-pressable"
                data-testid="talos-legal-qualcomm-terms-toggle"
                :aria-expanded="terminiAperti"
                @click="terminiAperti = !terminiAperti"
            >
                {{ terminiAperti ? t('legal.hideTerms') : t('legal.readTerms') }}
                <ChevronDown aria-hidden="true" />
            </button>
            <div v-if="terminiAperti" data-testid="talos-legal-qualcomm-terms">
                <h4>{{ termini.title }}</h4>
                <p>{{ termini.intro }}</p>
                <ol>
                    <li v-for="voce in termini.items" :key="voce.title">
                        <strong>{{ voce.title }}</strong> {{ voce.body }}
                    </li>
                </ol>
            </div>
        </section>

        <section data-testid="talos-legal-native">
            <h3><Blocks aria-hidden="true" />{{ t('legal.nativeTitle') }}</h3>
            <p>{{ t('legal.count', { count: TALOS_NATIVE_COMPONENTS.length }) }}</p>
            <ul>
                <li v-for="voce in TALOS_NATIVE_COMPONENTS" :key="voce.name">
                    <div><strong>{{ voce.nameKey ? t(voce.nameKey) : voce.name }}</strong> {{ voce.version }}</div>
                    <p class="meta">{{ voce.licenseKey ? t(voce.licenseKey) : voce.license }} · {{ voce.source }}</p>
                    <p v-if="voce.noteKey">{{ t(voce.noteKey) }}</p>
                    <template v-if="nativi">
                        <button
                            type="button"
                            class="talos-pressable"
                            :data-testid="`talos-legal-native-toggle-${voce.name}`"
                            :aria-expanded="testoAperto === `native:${voce.name}`"
                            :aria-label="`${testoAperto === `native:${voce.name}` ? t('legal.hideText') : t('legal.showText')} · ${voce.nameKey ? t(voce.nameKey) : voce.name}`"
                            @click="apri(`native:${voce.name}`)"
                        >
                            {{ testoAperto === `native:${voce.name}` ? t('legal.hideText') : t('legal.showText') }}
                            <ChevronDown aria-hidden="true" />
                        </button>
                        <pre
                            v-if="testoAperto === `native:${voce.name}`"
                            :data-testid="`talos-legal-native-text-${voce.name}`"
                            tabindex="0"
                            role="region"
                            :aria-label="tTesto('b20Dati.license', { name: voce.nameKey ? t(voce.nameKey) : voce.name })"
                        >{{ nativi[voce.name] ?? t('legal.noText') }}</pre>
                    </template>
                </li>
            </ul>
        </section>

        <p v-if="!android || !npm" role="status">{{ t('legal.loading') }}</p>

        <section v-if="android" data-testid="talos-legal-android">
            <h3><Smartphone aria-hidden="true" />{{ t('legal.androidTitle') }}</h3>
            <p>{{ t('legal.count', { count: android.length }) }}</p>
            <p data-testid="talos-legal-mlkit">{{ t('legal.mlkitNote') }}</p>
            <ul>
                <li v-for="voce in android" :key="voce.id">
                    <div><strong>{{ voce.id }}</strong> {{ voce.version }}</div>
                    <p class="meta">{{ voce.licenses }}</p>
                    <button
                        type="button"
                        class="talos-pressable"
                        :data-testid="`talos-legal-android-toggle-${voce.id}`"
                        :aria-expanded="testoAperto === `android:${voce.id}`"
                        :aria-label="`${testoAperto === `android:${voce.id}` ? t('legal.hideText') : t('legal.showText')} · ${voce.id}`"
                        @click="apri(`android:${voce.id}`)"
                    >
                        {{ testoAperto === `android:${voce.id}` ? t('legal.hideText') : t('legal.showText') }}
                        <ChevronDown aria-hidden="true" />
                    </button>
                    <pre
                        v-if="testoAperto === `android:${voce.id}`"
                        :data-testid="`talos-legal-android-text-${voce.id}`"
                        tabindex="0"
                        role="region"
                        :aria-label="tTesto('b20Dati.license', { name: voce.id })"
                    >{{ voce.text ?? (voce.termsUrl ? `${t('legal.termsAt')} ${voce.termsUrl}` : t('legal.noText')) }}</pre>
                </li>
            </ul>
        </section>

        <section v-if="npm" data-testid="talos-legal-npm">
            <h3><Package aria-hidden="true" />{{ t('legal.npmTitle') }}</h3>
            <p>{{ t('legal.count', { count: npm.length }) }}</p>
            <ul>
                <li v-for="voce in npm" :key="voce.package">
                    <div><strong>{{ voce.package }}</strong></div>
                    <p class="meta">{{ voce.license }}<template v-if="voce.repository"> · {{ voce.repository }}</template></p>
                    <p v-if="voce.note">{{ voce.note }}</p>
                    <button
                        type="button"
                        class="talos-pressable"
                        :aria-expanded="testoAperto === voce.package"
                        :aria-label="`${testoAperto === voce.package ? t('legal.hideText') : t('legal.showText')} · ${voce.package}`"
                        @click="apri(voce.package)"
                    >
                        {{ testoAperto === voce.package ? t('legal.hideText') : t('legal.showText') }}
                        <ChevronDown aria-hidden="true" />
                    </button>
                    <pre
                        v-if="testoAperto === voce.package"
                        tabindex="0"
                        role="region"
                        :aria-label="tTesto('b20Dati.license', { name: voce.package })"
                    >{{ voce.text ?? t('legal.noText') }}</pre>
                </li>
            </ul>
        </section>
    </div>
</template>

<style scoped>
.legal {
    display: flex;
    flex-direction: column;
    gap: 16px;
    container-type: inline-size;
    font-size: var(--text-sm);
    line-height: 1.45;
    color: var(--talos-text);
    overflow-wrap: anywhere;
}
section { background: var(--talos-panel); border: 1px solid var(--talos-border); border-radius: 18px; padding: 16px; }
h3, .notice, button { display: flex; align-items: center; gap: 10px; }
h3 { font-size: var(--text-lg); font-weight: 600; line-height: 1.22; letter-spacing: -.025em; }
svg { width: 18px; height: 18px; color: var(--talos-accent); flex: none; }
h3 svg { width: 40px; height: 40px; padding: 10px; border-radius: 14px; background: var(--talos-accent-soft); }
h4, strong { font-weight: 600; color: var(--talos-text); }
p, ul li > div { color: var(--talos-muted); }
p { margin-top: 9px; font-size: var(--text-xs); }
.notice { padding: 12px; align-items: flex-start; background: var(--talos-accent-soft); color: var(--talos-text); border-radius: 13px; }
button {
    min-height: 48px; max-width: 100%; gap: 6px; border-radius: 10px; color: var(--talos-accent);
    font-size: var(--text-sm); font-weight: 600; text-align: left;
}
button[aria-expanded="true"] svg { transform: rotate(180deg); }
ol { padding-left: 1.65em; list-style: decimal; }
ol li { margin-top: 9px; color: var(--talos-muted); }
ol li::marker { font-weight: 600; color: var(--talos-accent); }
ul { margin-top: 12px; }
ul li { padding: 13px 0 6px; border-top: 1px solid var(--talos-border); }
ul li:last-child { padding-bottom: 0; }
.meta, pre { margin-top: 5px; font: var(--text-xs)/1.5 var(--talos-font-mono); }
pre {
    max-height: min(34dvh, 292px); overflow: auto; overflow-wrap: anywhere; white-space: pre-wrap;
    background: var(--talos-background); padding: 12px; border-radius: 12px; color: var(--talos-text);
}
:focus-visible { outline: 2px solid var(--talos-ring); outline-offset: 2px; }
@container (min-width: 620px) {
    section { padding: 20px; }
    ul li { display: grid; grid-template-columns: minmax(0, 1fr) minmax(140px, 30%); column-gap: 18px; align-items: center; padding: 16px 0; }
    ul li > :is(div, p) { grid-column: 1; }
    ul button { grid-column: 2; grid-row: 1 / 3; justify-self: end; }
    pre { grid-column: 1 / -1; margin-top: 12px; }
}
@container (max-width: 330px) { section { padding: 13px; } }
</style>
