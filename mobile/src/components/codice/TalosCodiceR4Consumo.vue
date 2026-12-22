<script setup lang="ts">
/**
 * ⛔ 029 «TALOS misura il proprio consumo» sul telefono (owner 16/12/2026), SOLO lo schermo: i bozzetti approvati del PC (unione B + A,
 * `giudice/bozzetti/consumo-sessione`) adattati al Codice r4 con la grammatica che c'è già.
 *  · `forma="riga"`: la riga sopra la casella (bozzetto B): «{token} token · memoria riusata {%} · Tutto bene / {n} consigli…».
 *    Un tocco apre il pannello ▤ sulla scheda «Consumo» (lo stesso foglio sul telefono e la stessa colonna sul tablet).
 *  · `forma="scheda"`: la scheda «Consumo» del pannello (bozzetto A): Consigli, Nel tempo, Quando la memoria si è persa, Richieste
 *    più care, Sotto-agenti, Numeri esatti (chiusi). «Applica» è disegnato ma spento: arriva nella prossima fase.
 * Regola del pannello: ogni riga viene dal rapporto della rotta `/consumo`; dove il dato non c'è, «—» o la frase che dice perché.
 */
import { computed } from 'vue'
import { Gauge } from '@lucide/vue'
import { useTalosI18n } from '@/i18n'
import { fmtTokenR4, rigaConsumoR4, testoConsumoR4, titoloCareR4, vistaConsumoR4, type StatoConsumoR4 } from '@/lib/harness/r4/consumoR4'
import './codiceR4.css'

const props = defineProps<{ stato: StatoConsumoR4; forma: 'riga' | 'scheda' }>()
/** Un solo evento per le due forme: la riga chiede «apri», la scheda in errore «riprova». */
const emit = defineEmits<{ tocca: [cosa: 'apri' | 'riprova'] }>()
const { locale } = useTalosI18n()
const t = (chiave: string, valori?: Record<string, unknown>) => testoConsumoR4(chiave, locale.value, valori)

/** Il «·» mai in testa a una riga (cura del PC 227fa8356): lo spazio prima non si spezza, il punto resta col pezzo di prima. */
const PUNTO = '\u00a0· '
const riga = computed(() => rigaConsumoR4(props.stato, locale.value))
const vista = computed(() => (props.stato.stato === 'pronto' || props.stato.stato === 'vuoto' ? vistaConsumoR4(props.stato.rapporto, locale.value) : null))
/** Il grafico: le barre alte in proporzione alla più alta (memoria riusata, testo nuovo, testo scritto, come la legenda del PC). */
const massimo = computed(() => Math.max(1, ...(vista.value?.barre ?? []).map((b) => b.b[0] + b.b[1] + b.b[2])))
const altezza = (k: number) => `${Math.max(0, Math.min(100, (k / massimo.value) * 100))}%`
</script>

<template>
    <button
        v-if="forma === 'riga'"
        type="button"
        data-testid="talos-codice-r4-consumo-riga"
        class="talos-codice-r4-consumo-riga"
        :data-tono="riga.tono"
        :aria-label="riga.aria"
        @click="emit('tocca', 'apri')"
    >
        <Gauge class="size-4 shrink-0" aria-hidden="true" />
        <span class="talos-codice-r4-consumo-numeri"><b>{{ riga.token }}</b> {{ t('riga.token') }}{{ PUNTO }}{{ t('riga.riusata') }} <b>{{ riga.riusata }}</b></span>
        <span class="talos-codice-r4-consumo-frase"><span class="talos-codice-r4-consumo-pallino" aria-hidden="true" />{{ riga.frase }}</span>
    </button>

    <div v-else data-testid="talos-codice-r4-consumo" class="flex flex-col gap-4 py-3" :data-stato="stato.stato">
        <p v-if="stato.stato === 'nuova'" data-testid="talos-codice-r4-consumo-nuova" class="talos-codice-r4-nota" role="status">{{ t('board.sessioneNuovaVuota') }}</p>
        <p v-else-if="stato.stato === 'caricamento'" class="talos-codice-r4-nota" role="status">{{ t('pannello.caricamento') }}</p>
        <p v-else-if="stato.stato === 'pcVecchio'" data-testid="talos-codice-r4-consumo-pc-vecchio" class="talos-codice-r4-nota" role="status">{{ t('telefono.pcVecchio') }}</p>
        <template v-else-if="stato.stato === 'errore'">
            <p data-testid="talos-codice-r4-consumo-errore" class="talos-codice-r4-nota" role="status">{{ t('pannello.errore') }}</p>
            <div class="talos-codice-r4-sezione">
                <button type="button" class="talos-codice-r4-processo-bottone" @click="emit('tocca', 'riprova')">{{ t('telefono.riprova') }}</button>
            </div>
        </template>
        <template v-else-if="vista">
            <section class="talos-codice-r4-sezione" data-sezione="riassunto">
                <h3><span>{{ t('titolo') }}</span><span class="talos-codice-r4-sezione-destra">{{ vista.costo ? `${vista.richieste}${PUNTO}${t('dopo.costo', { costo: vista.costo })}` : vista.richieste }}</span></h3>
                <dl>
                    <div class="talos-codice-r4-kv"><dt>{{ t('riga.token') }}</dt><dd>{{ fmtTokenR4(vista.totale, locale) }}</dd></div>
                    <div class="talos-codice-r4-kv"><dt>{{ t('riga.riusata') }}</dt><dd>{{ vista.tasso == null ? t('riga.nessunDato') : `${vista.tasso}%` }}</dd></div>
                </dl>
                <p class="talos-codice-r4-consumo-frase" :data-tono="stato.stato === 'vuoto' ? 'spento' : vista.tono"><span class="talos-codice-r4-consumo-pallino" aria-hidden="true" />{{ riga.frase }}</p>
            </section>

            <template v-if="stato.stato === 'pronto'">
                <section class="talos-codice-r4-sezione" data-sezione="consigli">
                    <h3><span>{{ t('sez.consigli') }}</span><span class="talos-codice-r4-sezione-destra">{{ vista.consigli.length || '' }}</span></h3>
                    <p v-if="vista.consigli.length === 0" class="talos-codice-r4-nota">{{ t('consigli.nessuno') }}</p>
                    <div v-for="(c, i) in vista.consigli" :key="i" class="talos-codice-r4-consumo-consiglio">
                        <p class="talos-codice-r4-consumo-cosa">{{ c.cosa }}</p>
                        <p class="talos-codice-r4-consumo-perche">{{ c.perche }}</p>
                        <p v-if="c.gain" class="talos-codice-r4-consumo-guadagno">{{ c.gain }}</p>
                        <!-- «Applica» arriva nella prossima fase: disegnato ma spento, non un bottone che non porta da nessuna parte. -->
                        <span class="talos-codice-r4-processo-bottone talos-codice-r4-consumo-spento" aria-disabled="true" :title="t('consigli.applicaTitolo')" :aria-label="t('consigli.applicaAria')">
                            {{ t('consigli.applica') }} <small>{{ t('consigli.presto') }}</small>
                        </span>
                    </div>
                </section>

                <section class="talos-codice-r4-sezione" data-sezione="tempo">
                    <h3><span>{{ t('sez.tempo') }}</span></h3>
                    <p v-if="vista.barre.length === 0" class="talos-codice-r4-nota">{{ t('grafico.vuoto') }}</p>
                    <template v-else>
                        <div class="talos-codice-r4-consumo-grafico" role="img" :aria-label="t('grafico.aria')">
                            <div v-for="b in vista.barre" :key="b.inizio" class="talos-codice-r4-consumo-barra">
                                <span data-parte="scritta" :style="{ height: altezza(b.b[2]) }" />
                                <span data-parte="nuova" :style="{ height: altezza(b.b[1]) }" />
                                <span data-parte="riusata" :style="{ height: altezza(b.b[0]) }" />
                            </div>
                        </div>
                        <p class="talos-codice-r4-consumo-legenda">
                            <span data-parte="riusata">{{ t('legenda.riusata') }}</span>
                            <span data-parte="nuova">{{ t('legenda.nuova') }}</span>
                            <span data-parte="scritta">{{ t('legenda.scritta') }}</span>
                        </p>
                    </template>
                </section>

                <section class="talos-codice-r4-sezione" data-sezione="perdite">
                    <h3><span>{{ t('sez.perdite') }}</span><span class="talos-codice-r4-sezione-destra">{{ vista.perdite.length }}</span></h3>
                    <p v-if="vista.perdite.length === 0" class="talos-codice-r4-nota">{{ t('perdite.nessuna') }}</p>
                    <dl v-else>
                        <div v-for="(p, i) in vista.perdite" :key="i" class="talos-codice-r4-consumo-perdita" :data-causa="p.codice">
                            <dt><span class="talos-codice-r4-consumo-ora">{{ p.ora }}</span> {{ p.causa }}</dt>
                            <dd>{{ p.costo }}</dd>
                            <p class="talos-codice-r4-consumo-perche">{{ p.dett }}</p>
                        </div>
                    </dl>
                </section>

                <section class="talos-codice-r4-sezione" data-sezione="care">
                    <h3><span>{{ titoloCareR4(vista, locale) }}</span></h3>
                    <p v-if="vista.care.length === 0" class="talos-codice-r4-nota">{{ t('care.nessuna') }}</p>
                    <dl v-else>
                        <div v-for="(c, i) in vista.care" :key="i" class="talos-codice-r4-kv" data-classe="a-capo">
                            <dt><span class="talos-codice-r4-consumo-ora">{{ c.ora }}</span> {{ c.t }}</dt>
                            <dd>{{ fmtTokenR4(c.n, locale) }}{{ PUNTO }}{{ c.r }}%</dd>
                        </div>
                    </dl>
                </section>

                <section class="talos-codice-r4-sezione" data-sezione="agenti">
                    <h3><span>{{ t('sez.agenti') }}</span><span class="talos-codice-r4-sezione-destra">{{ vista.agenti.length }}</span></h3>
                    <p v-if="vista.agenti.length === 0" class="talos-codice-r4-nota">{{ t('agenti.nessuno') }}</p>
                    <dl v-else>
                        <div v-for="(g, i) in vista.agenti" :key="i" class="talos-codice-r4-kv">
                            <dt>{{ g.t }}</dt>
                            <dd>{{ fmtTokenR4(g.n, locale) }}{{ PUNTO }}{{ g.r }}%</dd>
                        </div>
                    </dl>
                </section>

                <details class="talos-codice-r4-sezione talos-codice-r4-consumo-esatti" data-sezione="esatti">
                    <summary>{{ t('esatti.titolo') }}</summary>
                    <dl>
                        <div v-for="e in vista.esatti" :key="e[0]" class="talos-codice-r4-kv"><dt>{{ t(e[0]) }}</dt><dd>{{ fmtTokenR4(e[2], locale) }}</dd></div>
                        <div class="talos-codice-r4-kv" data-classe="a-capo"><dt>{{ t('esatti.modelli') }}</dt><dd>{{ vista.modelli }}</dd></div>
                    </dl>
                </details>
            </template>
            <p v-else data-testid="talos-codice-r4-consumo-vuoto" class="talos-codice-r4-nota" role="status">{{ t('telefono.vuoto') }}</p>
        </template>
    </div>
</template>
