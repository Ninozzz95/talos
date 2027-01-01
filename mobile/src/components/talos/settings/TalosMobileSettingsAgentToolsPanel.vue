<script setup lang="ts">
import { computed, ref } from 'vue'
import { Button } from '@/components/ui/button'
import TalosMobileConfirmDialog from '@/components/shell/TalosMobileConfirmDialog.vue'
import {
    Blocks, BookOpen, Check, ChevronRight, Clock, Cpu, Globe, Library, Pencil,
    PenTool, RotateCcw, Share2, ShieldCheck, SlidersHorizontal, Smartphone,
} from '@lucide/vue'
import { useTalosI18n } from '@/i18n'
import { useSettingsStore } from '@/stores/settings'
import TalosThemedSwitch from '@/components/talos/ui/TalosThemedSwitch.vue'
import TalosThemedSelect from '@/components/talos/ui/TalosThemedSelect.vue'
import type { TalosThemedSelectItem } from '@/components/talos/ui/TalosThemedSelect.vue'
import {
    TALOS_AGENT_TOOL_CONTROLS,
    TALOS_AGENT_TOOL_GROUP_ORDER,
} from '@/lib/tools/toolControlCatalog'
import type { TalosAgentToolControl } from '@/lib/tools/toolControlCatalog'
import type { TalosAgentToolId } from '@/lib/tools/toolControls'
import { talosPianoAttivo, talosRevocaPiani, talosTogliDaiPiani } from '@/lib/tools/planStore'
import { useTalosHeightDisclosure } from '@/composables/useTalosHeightDisclosure'

const vHeightDisclosure = useTalosHeightDisclosure()

const { t, tTesto } = useTalosI18n()
const settings = useSettingsStore()
/*
 * ⛔ L'INTERFACCIA, non `typeof CATALOGO[number]`.
 *
 * Il catalogo è `as const`, quindi il tipo dedotto è l'unione delle 60 voci
 * *letterali*: `richiede` esiste solo sui membri che ce l'hanno scritto, e
 * leggerlo sull'unione non compila. Passando dall'interfaccia il campo è
 * opzionale su tutti — che è il fatto vero, e vale anche per il prossimo campo
 * facoltativo che nascerà.
 */
type AgentToolControl = TalosAgentToolControl

/**
 * ⛔⛔ L'INTERRUTTORE CHE MENTIVA — owner 2026-08-12.
 *
 * «L'assistente non ha accesso alla ricerca web, cosa che dovrebbe essere
 * tranquillamente accessibile dalla chat. Questo è assolutamente
 * inaccettabile.» Qui `web_search` era **acceso**; i permessi erano `allow`; e
 * il tool non veniva offerto al modello, perché nessun motore di ricerca era
 * mai stato scelto (`offerti=59` senza `web_search`, `61` con — vedi
 * `toolControlCatalog`).
 *
 * ⇒ Da fuori, «acceso ma manca il pezzo a monte» e «acceso e bloccato dai
 * permessi» erano indistinguibili. L'owner ha dedotto il secondo, che era la
 * spiegazione sbagliata, e ci ha perso una serata.
 *
 * Adesso la riga lo dice, e porta dove si aggiusta: un pannello di permessi ha
 * un solo lavoro — dire la verità su cosa succede — e «questo non funziona
 * comunque» fa parte della verità tanto quanto «questo è spento».
 */
const emit = defineEmits<{ (e: 'vaiAlMotore'): void }>()
const motoreScelto = computed(() => settings.state.search.source !== null)

function mancaIlRequisito(tool: AgentToolControl): boolean {
    return tool.richiede === 'motoreDiRicerca' && !motoreScelto.value
}
// Hand-ordered, so a group added to the catalogue and forgotten here is a set
// of tools nobody can switch off. `models` arrived 2026-07-31 with the
// on-device download tools.
// ⛔ L'ordine viene dal catalogo, dove un test lo confronta con i gruppi
// realmente usati. Qui era un elenco privato che nessuno poteva controllare, e
// un gruppo dimenticato non rompeva niente: faceva solo sparire i suoi tool
// dalla pagina — tool che il modello può usare e che nessuno può spegnere.
const groupIcons = {
    library: Library, personal: Pencil, web: Globe, create: PenTool, models: Cpu, device: Smartphone,
}
const groups = computed(() => TALOS_AGENT_TOOL_GROUP_ORDER.map((id) => ({
    id,
    tools: TALOS_AGENT_TOOL_CONTROLS.filter((tool) => tool.group === id),
})))
/**
 * ⛔ Ciò che VALE, non ciò che è rimasto scritto.
 *
 * ## Il difetto, riferito dall'owner il 2026-08-08
 *
 * Guardando questa schermata sul suo telefono leggeva «Consenti sempre» su
 * tutte e tre le voci. Nel file delle preferenze c'era davvero
 * `{read: allow, write: allow, outbound: allow}` — valori di un default
 * vecchio, mai scelti da nessuno.
 *
 * Ma la chat NON li usa: passa da `effectiveToolPermissions()`, che applica
 * la regola scritta in `talosEffectiveToolPermissions` — «un valore che
 * nessuno ha scelto è il default di OGGI, non quello del giorno in cui l'app è
 * stata installata». Quindi il modello chiedeva, correttamente, mentre la
 * schermata diceva che non avrebbe chiesto.
 *
 * ⇒ Non era un buco di sicurezza: era una **bugia a schermo**, nella direzione
 * innocua e per questo più difficile da scoprire. Chi legge «sempre» e vede
 * comparire una richiesta pensa che l'app sia rotta; chi legge «sempre» e non
 * la vede comparire si fida di un permesso che non ha.
 *
 * Un pannello dei permessi ha un solo lavoro: dire la verità su cosa succede.
 */
const permessiEffettivi = computed(() => settings.effectiveToolPermissions())

/**
 * ⛔ Le categorie sono RICHIUDIBILI, e la testata parla anche da chiusa.
 *
 * Owner 2026-08-08: «voglio che le categorie vengano raggruppate in un
 * collapse». La ragione è misurata: con 55 strumenti questo elenco arriva a
 * y≈13.000 sul Pad — tredici schermate. Una pagina che si scorre senza leggere
 * non è una pagina di controllo, è un muro con degli interruttori dentro.
 *
 * ## Perché tutte chiuse tranne una
 *
 * Aperte tutte, il collapse non serve a niente. Chiuse tutte, chi arriva qui la
 * prima volta vede sei titoli e nessuno strumento, e non capisce cosa può
 * spegnere. Aperta la PRIMA: si vede subito com'è fatta una riga, e le altre
 * cinque restano a un tocco.
 *
 * ## ⛔ E il conto sulla testata, che è la parte che conta
 *
 * «Questo telefono — 6 di 17 accesi» si legge **senza aprire**. Senza quel
 * numero, richiudere una categoria significherebbe nasconderne lo stato, e una
 * pagina di permessi che nasconde lo stato è peggio di una lunga: chi la chiude
 * non sa più cosa ha lasciato acceso.
 */
const aperte = ref<Set<string>>(new Set([TALOS_AGENT_TOOL_GROUP_ORDER[0] ?? '']))

function commuta(gruppo: string): void {
    const prossime = new Set(aperte.value)
    if (prossime.has(gruppo)) prossime.delete(gruppo)
    else prossime.add(gruppo)
    aperte.value = prossime
}

/** Quanti accesi su quanti, per categoria. Si legge a categoria chiusa. */
function accesiIn(tools: readonly AgentToolControl[]): number {
    return tools.filter((tool) => settings.state.agent_tools[tool.id]).length
}

const enabledCount = computed(() => TALOS_AGENT_TOOL_CONTROLS.filter(
    (tool) => settings.state.agent_tools[tool.id],
).length)
// Moved here from AI defaults on 2026-08-02, owner-approved: how far the
// model may go without asking is the frame around WHICH tools it may use,
// so it belongs above the list rather than at the foot of another screen.
const rules = [
    { action: 'read', label: 'agentTools.readThings', permission: 'agentTools.readPermission', icon: BookOpen },
    { action: 'write', label: 'agentTools.writeThings', permission: 'agentTools.writePermission', icon: Pencil },
    { action: 'outbound', label: 'agentTools.outboundThings', permission: 'agentTools.outboundPermission', icon: Share2 },
] as const
const toolChoices = computed<TalosThemedSelectItem[]>(() => [
    { value: 'allow', label: t('agentTools.alwaysAllow') },
    { value: 'ask', label: t('agentTools.askEveryTime') },
    { value: 'deny', label: t('agentTools.neverAllow') },
])

function setToolPermission(action: 'read' | 'write' | 'outbound', value: string): void {
    void settings.setToolPermissions({ [action]: value as 'allow' | 'ask' | 'deny' })
}

const scopeChoices = computed<TalosThemedSelectItem[]>(() => [
    { value: 'turn', label: t('agentTools.scopeTurn') },
    { value: 'conversation', label: t('agentTools.scopeConversation') },
])
const scopeSaving = ref(false)
async function setPlanScope(value: string): Promise<void> {
    if (scopeSaving.value || (value !== 'turn' && value !== 'conversation')) return
    scopeSaving.value = true
    saveError.value = null
    try {
        await settings.setShell({ plan_scope: value })
    } catch {
        saveError.value = { text: t('agentTools.scopeSaveFailed'), scope: true }
    } finally {
        scopeSaving.value = false
    }
}

const revokingAll = ref(false)
const confirmRevokeAll = ref(false)
// Saved grants can also belong to user-created tools outside the built-in catalog.
const savedTools = computed(() => Object.keys(settings.state.tool_authorizations.grants))
// ⛔ Il pulsante resta usabile anche senza niente da mostrare: un piano approvato nella barra da qui non si vede, e si chiude lo stesso.
const onlyPlan = computed(() => !savedTools.value.length)
const revokeBody = computed(() => onlyPlan.value
    ? t('agentTools.closePlansBody')
    : t('agentTools.revokeAllAndPlansBody', { count: savedTools.value.length }))
async function revokeAllAuthorizations(): Promise<void> {
    if (revokingAll.value || savingTool.value !== null || revokingTool.value !== null) return
    const tools = [...savedTools.value]
    revokingAll.value = true
    const guasti = new Set<string>()
    try {
        // Prima di scrivere le Impostazioni: vale anche se una scrittura fallisce, e un rifiuto non ferma le altre.
        await talosRevocaPiani().then(() => { pianiDaRitentare.value = new Set() }, () => guasti.add(t('agentTools.plansFailed')))
        for (const tool of tools) {
            if (!await revokeAuthorization(tool)) guasti.add(t('agentTools.revokeAllFailed'))
        }
        saveError.value = guasti.size ? { text: [...guasti].join(' ') } : null
        confirmRevokeAll.value = false
    } finally {
        revokingAll.value = false
    }
}

const savingTool = ref<TalosAgentToolId | null>(null)
const revokingTool = ref<string | null>(null)
const locked = computed(() => savingTool.value !== null || revokingTool.value !== null || revokingAll.value)
// Keep the error next to its control, with a fallback if the group was closed while saving.
const saveError = ref<{ text: string; tool?: AgentToolControl; scope?: boolean } | null>(null)
const visibleErrorTool = computed(() => {
    const tool = saveError.value?.tool
    return tool && aperte.value.has(tool.group) ? tool.id : null
})

function title(tool: AgentToolControl): string {
    return t(`agentTools.tools.${tool.id}.title`)
}

function description(tool: AgentToolControl): string {
    return t(`agentTools.tools.${tool.id}.description`)
}

async function setEnabled(tool: AgentToolControl, enabled: boolean): Promise<void> {
    // The shared switch is controlled: it shows the stored value and never
    // moves on its own, so there is nothing to put back when a save fails.
    // What used to be three assignments to `input.checked` is now the absence
    // of one — the control cannot show something that was never persisted.
    if (savingTool.value !== null || revokingTool.value !== null || revokingAll.value) return

    savingTool.value = tool.id
    saveError.value = null
    try {
        await settings.setAgentToolEnabled(tool.id, enabled)
    } catch {
        saveError.value = { text: tTesto('agentTools.saveFailed', { tool: title(tool) }), tool }
    } finally {
        savingTool.value = null
    }
}

function hasSavedAuthorization(tool: AgentToolControl): boolean {
    return settings.state.tool_authorizations.grants[tool.id] !== undefined
}

/** Strumenti col permesso già revocato e il segno sui piani non scritto: il pulsante resta, per riprovare. */
const pianiDaRitentare = ref(new Set<string>())

async function revokeAuthorization(tool: AgentToolControl | string): Promise<boolean> {
    if (revokingTool.value !== null || savingTool.value !== null) return false
    const id = typeof tool === 'string' ? tool : tool.id
    revokingTool.value = id
    saveError.value = null
    // Tutte e due sempre: un disco che rifiuta il segno sui piani non deve lasciare in piedi il permesso salvato, e viceversa.
    const salvata = settings.state.tool_authorizations.grants[id] !== undefined
    try {
        const [piani, permesso] = await Promise.allSettled([
            revokingAll.value ? undefined : talosTogliDaiPiani(id),
            salvata ? settings.revokeToolAuthorization(id) : undefined,
        ])
        if (piani.status === 'rejected') pianiDaRitentare.value.add(id)
        else if (!revokingAll.value) pianiDaRitentare.value.delete(id)
        // «Revoca tutto» dice da sé com'è andata, una volta sola per tutti.
        if (typeof tool !== 'string') {
            const guasti = [
                permesso.status === 'rejected' && tTesto('agentTools.revokeFailed', { tool: title(tool) }),
                piani.status === 'rejected' && t('agentTools.plansFailed'),
            ].filter(Boolean)
            if (guasti.length) saveError.value = { text: guasti.join(' '), tool }
        }
        return piani.status === 'fulfilled' && permesso.status === 'fulfilled'
    } finally {
        revokingTool.value = null
    }
}
</script>

<template>
    <section
        data-testid="talos-settings-agent-tools"
        class="agent-tools"
        :aria-busy="locked || scopeSaving"
    >
        <div class="intro">
            <ShieldCheck aria-hidden="true" />
            <p>{{ t('agentTools.intro') }} {{ t('agentTools.policyNote') }}</p>
        </div>

        <section class="panel" data-testid="talos-tool-permissions">
            <h3>
                <span class="icon"><SlidersHorizontal aria-hidden="true" /></span>
                {{ t('agentTools.autonomousTitle') }}
            </h3>
            <p>{{ t('agentTools.autonomousBody') }}</p>
            <div>
                <div v-for="rule in rules" :key="rule.action" class="field">
                    <div class="field-label">
                        <component :is="rule.icon" aria-hidden="true" />
                        {{ t(rule.label) }}
                    </div>
                    <TalosThemedSelect
                        :data-testid="`talos-tool-permission-${rule.action}`"
                        :model-value="permessiEffettivi[rule.action]"
                        :items="toolChoices"
                        :aria-label="t(rule.permission)"
                        @update:model-value="setToolPermission(rule.action, $event)"
                    />
                </div>
            </div>
            <p>{{ t('agentTools.outboundBody') }}</p>
        </section>

        <section class="panel" :aria-busy="scopeSaving">
            <div class="field">
                <h3 class="field-label">
                    <Clock aria-hidden="true" />
                    {{ t('agentTools.approvalDuration') }}
                </h3>
                <TalosThemedSelect
                    data-testid="talos-plan-scope"
                    :model-value="settings.state.shell?.plan_scope ?? 'turn'"
                    :items="scopeChoices"
                    :aria-label="t('agentTools.approvalDuration')"
                    :disabled="scopeSaving"
                    @update:model-value="setPlanScope"
                />
            </div>
            <p>{{ t('agentTools.scopeBody') }}</p>
            <p v-if="scopeSaving" role="status">{{ t('agentTools.saving') }}</p>
            <p v-if="saveError?.scope" data-testid="agent-tools-save-error" role="alert">{{ saveError.text }}</p>
        </section>

        <section data-testid="agent-tools-toolbar" class="panel grants">
            <div class="count" aria-live="polite">
                <h3>
                    <span class="icon"><Blocks aria-hidden="true" /></span>
                    {{ t('agentTools.toolHeading') }}
                </h3>
                <span class="badge">{{ t('agentTools.enabledCount', { enabled: enabledCount, total: TALOS_AGENT_TOOL_CONTROLS.length }) }}</span>
            </div>
            <p v-if="savedTools.length" id="agent-tools-grants">
                {{ savedTools.length === 1 ? t('agentTools.oneGrant') : t('agentTools.manyGrants', { count: savedTools.length }) }}
                {{ t('agentTools.grantHint') }}
            </p>
            <Button
                type="button"
                variant="outline"
                class="revoke-all"
                data-testid="agent-tools-revoke-all"
                :disabled="locked"
                :aria-describedby="savedTools.length ? 'agent-tools-grants' : talosPianoAttivo ? 'agent-tools-active-plan' : 'agent-tools-no-authorizations'"
                @click="confirmRevokeAll = true"
            >
                <RotateCcw aria-hidden="true" />
                <span>{{ t('agentTools.revokeAll') }}</span>
            </Button>
            <p v-if="talosPianoAttivo" id="agent-tools-active-plan">{{ t('agentTools.activePlan') }}</p>
            <p v-if="!savedTools.length && !talosPianoAttivo" id="agent-tools-no-authorizations" data-testid="agent-tools-no-authorizations">
                {{ t('agentTools.noSavedAuthorizations') }}
            </p>
            <p v-if="saveError && !saveError.scope && !visibleErrorTool" data-testid="agent-tools-save-error" role="alert">
                {{ saveError.text }}
            </p>
            <TalosMobileConfirmDialog
                v-if="confirmRevokeAll"
                :title="onlyPlan ? t('agentTools.closePlans') : t('agentTools.revokeAll')"
                :description="revokeBody"
                @close="revokingAll || (confirmRevokeAll = false)"
            >
                <p v-if="revokingAll" role="status">{{ t('agentTools.revoking') }}</p>
                <template #footer>
                    <div data-testid="agent-tools-revoke-dialog" class="flex flex-wrap justify-end gap-2">
                        <Button type="button" variant="outline" data-testid="agent-tools-revoke-cancel" :disabled="revokingAll" @click="confirmRevokeAll = false">{{ t('common.cancel') }}</Button>
                        <Button type="button" data-testid="agent-tools-revoke-confirm" :disabled="revokingAll" @click="revokeAllAuthorizations">{{ onlyPlan ? t('agentTools.closePlans') : t('agentTools.revokeAllConfirm') }}</Button>
                    </div>
                </template>
            </TalosMobileConfirmDialog>
        </section>

        <section v-for="group in groups" :key="group.id" class="panel tool-group">
            <button
                type="button"
                class="talos-pressable group-header"
                :data-agent-tool-group="group.id"
                :aria-expanded="aperte.has(group.id)"
                :aria-controls="`agent-tools-group-${group.id}`"
                @click="commuta(group.id)"
            >
                <span class="icon"><component :is="groupIcons[group.id]" aria-hidden="true" /></span>
                <span class="min-w-0 flex-1">
                    <strong>{{ t(`agentTools.groups.${group.id}`) }}</strong>
                    <small>{{ t('agentTools.groupCount', { enabled: accesiIn(group.tools), total: group.tools.length }) }}</small>
                </span>
                <ChevronRight class="chevron" :class="{ 'rotate-90': aperte.has(group.id) }" aria-hidden="true" />
            </button>
            <div
                :id="`agent-tools-group-${group.id}`"
                v-height-disclosure="aperte.has(group.id)"
                :aria-hidden="!aperte.has(group.id) || undefined"
                :data-agent-tool-group-body="group.id"
            >
                <article v-for="tool in group.tools" :key="tool.id" :data-agent-tool="tool.id" class="tool">
                    <button
                        type="button"
                        :data-agent-tool-label="tool.id"
                        tabindex="-1"
                        aria-hidden="true"
                        class="absolute inset-0 cursor-pointer"
                        :disabled="locked"
                        @click="setEnabled(tool, !settings.state.agent_tools[tool.id])"
                    ></button>
                    <div class="details">
                        <h4>{{ title(tool) }}</h4>
                        <p :id="`agent-tool-info-${tool.id}`">{{ description(tool) }}</p>
                        <div class="tags">
                            <span v-for="action in tool.actions" :key="action" :data-agent-tool-action="action">
                                {{ t(`agentTools.actions.${action}`) }}
                            </span>
                        </div>
                    </div>
                    <div class="switch">
                        <TalosThemedSwitch
                            :id="`talos-agent-tool-${tool.id}`"
                            :data-agent-tool-switch="tool.id"
                            :aria-label="tTesto('agentTools.enableAria', { tool: title(tool) })"
                            :aria-describedby="`agent-tool-info-${tool.id}` + (mancaIlRequisito(tool) ? ` agent-tool-source-${tool.id}` : '')"
                            :model-value="settings.state.agent_tools[tool.id] === true"
                            :disabled="locked"
                            @update:model-value="setEnabled(tool, $event)"
                        />
                    </div>
                    <div v-if="hasSavedAuthorization(tool) || pianiDaRitentare.has(tool.id)" class="grant">
                        <span v-if="hasSavedAuthorization(tool)" class="badge"><Check aria-hidden="true" />{{ t('agentTools.alwaysAllowed') }}</span>
                        <button
                            type="button"
                            :data-agent-tool-revoke="tool.id"
                            class="talos-pressable link"
                            :aria-label="tTesto('agentTools.askAgainFor', { tool: title(tool) })"
                            :disabled="locked"
                            @click="revokeAuthorization(tool)"
                        >{{ t('agentTools.askAgain') }}</button>
                    </div>
                    <div
                        v-if="mancaIlRequisito(tool)"
                        :id="`agent-tool-source-${tool.id}`"
                        :data-agent-tool-missing="tool.id"
                        class="missing"
                    >
                        <Globe aria-hidden="true" />
                        <span>{{ settings.state.agent_tools[tool.id] ? t('agentTools.needsSearchEngine') : t('agentTools.missingWhileOff') }}</span>
                        <button
                            type="button"
                            data-agent-tool-fix="search-source"
                            class="talos-pressable link"
                            :aria-label="tTesto('agentTools.chooseFor', { tool: title(tool) })"
                            @click="emit('vaiAlMotore')"
                        >{{ t('agentTools.chooseSearchEngine') }}<ChevronRight aria-hidden="true" /></button>
                    </div>
                    <p v-if="savingTool === tool.id || (!revokingAll && revokingTool === tool.id)" role="status">
                        {{ t(savingTool ? 'agentTools.saving' : 'agentTools.revoking') }}
                    </p>
                    <p v-if="saveError && visibleErrorTool === tool.id" data-testid="agent-tools-save-error" role="alert">
                        {{ saveError.text }}
                    </p>
                </article>
            </div>
        </section>
    </section>
</template>

<style scoped>
.agent-tools {
    --line: color-mix(in srgb, var(--talos-text) 14%, transparent);
    --accent: color-mix(in srgb, var(--talos-accent) 46%, var(--talos-text));
    --tint: color-mix(in srgb, var(--talos-accent) 14%, transparent);
    --secondary-text: color-mix(in srgb, var(--talos-text) 27%, var(--talos-muted));
    --wash: color-mix(in srgb, var(--talos-text) 6%, transparent);
    container-type: inline-size;
    display: flex;
    flex-direction: column;
    gap: 14px;
    min-width: 0;
    font-size: var(--text-md);
    line-height: 1.43;
    color: var(--talos-text);
    overflow-wrap: anywhere;
}
.panel {
    display: flex;
    flex-direction: column;
    min-width: 0;
    gap: 10px;
    border: 1px solid var(--line);
    border-radius: 18px;
    padding: 15px;
    background: color-mix(in srgb, var(--talos-background) 95%, var(--talos-text));
}
h3, h4, strong { line-height: 1.28; font-weight: 600; letter-spacing: -.018em; }
h3 { font-size: var(--text-lg); }
p, small {
    font-size: var(--text-xsm);
    line-height: 1.48;
    color: var(--secondary-text);
}
svg { flex: none; width: 20px; height: 20px; color: var(--accent); }
.intro, h3, .group-header, .field-label, .count, .grant {
    display: flex;
    align-items: center;
    gap: 10px;
}
.intro { align-items: flex-start; padding: 2px 3px; }
.icon {
    display: grid;
    place-items: center;
    flex: none;
    width: 36px;
    height: 36px;
    border-radius: 12px;
    background: var(--tint);
}
.field {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 8px;
    padding-block: 12px;
}
.field:first-child { padding-top: 0; }
.field:last-child, .field:only-of-type { padding-bottom: 0; }
.field + .field { border-top: 1px solid var(--line); }
.field-label {
    font-size: var(--text-md);
    font-weight: 600;
    line-height: 1.27;
}
.field-label svg { width: 18px; height: 18px; }
.field :deep([role="combobox"]) {
    padding: 9px 13px;
    min-height: var(--talos-touch-target, 48px);
    border: 1px solid var(--line);
    background: var(--talos-background);
    border-radius: 12px;
    color: var(--accent);
    font-size: var(--text-md);
    line-height: 1.25;
    font-weight: 600;
}
.field :deep(.line-clamp-2) { display: block; overflow: visible; -webkit-line-clamp: unset; }
.count, .grant {
    justify-content: space-between;
    flex-wrap: wrap;
    row-gap: 4px;
}
.badge, .tags span {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    border-radius: 8px;
    padding: 4px 8px;
    font-size: var(--text-xsm);
    font-weight: 600;
    line-height: 1.32;
}
.badge { color: var(--accent); background: var(--tint); font-variant-numeric: tabular-nums; }
.badge svg { width: 16px; height: 16px; }
.revoke-all {
    height: auto;
    min-height: var(--talos-touch-target, 48px);
    gap: 8px;
    white-space: normal;
    border: 1px solid var(--line);
    border-radius: 14px;
    background: var(--wash);
    font-size: var(--text-sm);
    font-weight: 600;
    line-height: 1.25;
    padding: 10px;
}
.revoke-all svg { color: inherit; }
.tool-group { padding: 0; gap: 0; }
.group-header {
    text-align: start;
    width: 100%;
    padding: 14px 15px;
    border-radius: 17px;
}
.group-header strong { font-size: var(--text-base); }
.group-header small { display: block; margin-top: 3px; }
.chevron { color: var(--secondary-text); }
@media (prefers-reduced-motion: no-preference) {
    .chevron { transition: rotate var(--talos-motion-duration-control, 160ms) ease; }
}
.tool {
    position: relative;
    display: grid;
    align-items: start;
    grid-template-columns: minmax(0, 1fr) 48px;
    gap: 9px 10px;
    padding: 15px;
    border-top: 1px solid var(--line);
}
.details { display: grid; gap: 5px; pointer-events: none; }
.tags { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 3px; }
.tags span { background: var(--wash); color: var(--secondary-text); font-weight: 500; }
.switch {
    position: relative;
    display: grid;
    place-items: center;
    min-height: var(--talos-touch-target, 48px);
}
.grant, .missing, [role="status"], [role="alert"] { grid-column: 1/-1; }
.link {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 4px;
    min-height: var(--talos-touch-target, 48px);
    position: relative;
    font-weight: 600;
    font-size: var(--text-sm);
    padding: 6px;
    color: var(--accent);
    border-radius: 10px;
}
.link:disabled { opacity: .5; }
.missing, [role="status"], [role="alert"] {
    padding: 11px 12px;
    border-radius: 12px;
    font-size: var(--text-sm);
    background: var(--tint);
    color: var(--talos-text);
}
.missing {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    column-gap: 10px;
}
.missing .link { grid-column: 2; justify-self: start; margin-inline-start: -6px; }
[role="alert"] {
    background: color-mix(in srgb, var(--talos-danger) 10%, transparent);
    color: color-mix(in srgb, var(--talos-danger) 46%, var(--talos-text));
}
button:focus-visible { outline: 2px solid var(--talos-ring); outline-offset: -2px; }
@container (min-width: 510px) {
    .field { grid-template-columns: minmax(0, 1fr) minmax(210px, 46%); gap: 16px; align-items: center; }
    .field :deep([role="combobox"]) { font-size: var(--text-sm); }
    .tool { grid-template-columns: minmax(0, 1fr) 56px; }
    .revoke-all { align-self: flex-start; }
}
@container (min-width: 680px) {
    .panel:not(.tool-group), .group-header, .tool { padding: 18px 20px; }
    .grants { display: grid; grid-template-columns: minmax(0, 1fr) minmax(224px, 42%); align-items: center; gap: 8px 18px; }
    .grants .revoke-all { grid-area: 1 / 2 / 3 / 3; align-self: center; }
    .grant { justify-content: flex-start; column-gap: 22px; }
}
</style>
