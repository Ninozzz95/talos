<script setup lang="ts">
import { computed, ref, useId } from 'vue'
import { createReusableTemplate, usePreferredDark } from '@vueuse/core'
import './settingsAppearance.css'
import { useTalosI18n } from '@/i18n'
import {
    Activity, ChartSpline, Check, ChevronDown, Gauge, Image, Layers, MessagesSquare,
    MessageSquareText, Palette, PanelsTopLeft, RotateCcw, Scan, SlidersHorizontal,
    Sparkles, SunMoon, TextCursor, Type, Wind,
} from '@lucide/vue'
import { RadioGroupItem, RadioGroupRoot, TabsContent } from 'reka-ui'
import TalosThemedSelect from '@/components/talos/ui/TalosThemedSelect.vue'
import TalosThemedSwitch from '@/components/talos/ui/TalosThemedSwitch.vue'
import TalosThemedTabs from '@/components/talos/ui/TalosThemedTabs.vue'
import {
    TALOS_THEME_PRESETS,
    effectiveTalosThemeMode,
    type TalosThemeId,
    type TalosThemeMode,
} from '@/lib/talosThemes'
import {
    TALOS_THEME_MODE_OPTIONS,
} from '@/lib/talosThemeOptions'
import {
    TALOS_CHAT_BUBBLE_SCALE_OPTIONS,
    TALOS_CHAT_TEXT_SCALE_REM,
    talosChatTextSize,
    TALOS_CHAT_MESSAGE_STYLE_OPTIONS,
    TALOS_MOBILE_WINDOW_PRESENTATION_OPTIONS,
} from '@/lib/talosChatLayout'
import {
    TALOS_MOTION_FPS_CAPS,
    TALOS_MOTION_DPR_CAPS,
    TALOS_INTERFACE_EASINGS,
    TALOS_INTERFACE_PROFILES,
    TALOS_MOTION_QUALITY_LEVELS,
    TALOS_MOTION_RENDERER_MODES,
    TALOS_MOTION_SCENE_IDS,
    type TalosMotionSceneId,
} from '@/motion-v6/contracts'
import { talosFontScaleFactor, type TalosFontScale } from '@/lib/talosFontScale'
import { TALOS_FONT_SCALE_OPTIONS } from '@/lib/talosFontScaleOptions'
import { useSettingsStore, type TalosMotionPreferencePatch } from '@/stores/settings'
import { useThemeStore } from '@/stores/theme'
import { talosRememberView, talosRememberedView } from '@/lib/navigation/rememberedView'

const theme = useThemeStore()
const settings = useSettingsStore()
const { t, locale } = useTalosI18n()
const controlId = useId()
const [DefinePreview, ScenePreview] = createReusableTemplate<{ secondary?: boolean }>({ inheritAttrs: false })
const prefersDark = usePreferredDark()
const motion = computed(() => settings.state.motion_v6)

const themeItems = computed(() => TALOS_THEME_PRESETS.map((preset) => ({
    value: preset.id,
    label: t(`appearance.themeLabels.${preset.id}`),
    preview: preset.preview,
})))
/**
 * Owner 2026-08-23: "posso mettere lo sfondo di terminal anche su calma" — the
 * scene id and the color palette were already independent in
 * `resolveTalosWorkspaceMotionV6` (`scene_override ?? themeId` picks the scene,
 * `identity.semantic_palette` always comes from the active theme regardless).
 * The names are shared with `themeItems` on purpose: fourteen scenes, fourteen
 * theme ids, same set — reusing `themeLabels` keeps one name per scene instead
 * of inventing a second vocabulary for the same fourteen things.
 */
const sceneOverrideItems = computed(() => TALOS_MOTION_SCENE_IDS.map((id) => ({
    value: id,
    label: t(`appearance.themeLabels.${id}`),
})))
const modeItems = computed(() => TALOS_THEME_MODE_OPTIONS.map((mode) => ({
    value: mode.value,
    label: t(`appearance.themeModes.${mode.value}`),
})))
const rendererItems = computed(() => TALOS_MOTION_RENDERER_MODES.map((mode) => ({
    value: mode,
    label: t(`appearance.rendererModes.${mode}`),
})))
const qualityItems = computed(() => TALOS_MOTION_QUALITY_LEVELS.map((quality) => ({
    value: quality,
    label: t(`appearance.qualityLevels.${quality}`),
})))
const fpsItems = computed(() => TALOS_MOTION_FPS_CAPS.map((value) => ({
    value: String(value), label: `${value} fps`,
})))
const dprItems = computed(() => TALOS_MOTION_DPR_CAPS.map((value) => ({
    value: String(value),
    label: t(`appearance.resolutionLevels.${String(value).replace('.', '_')}`) + ' · ' + value.toLocaleString(locale.value) + '×',
})))
function setPerformanceLimit(key: 'fps_cap' | 'dpr_cap', value: string): void {
    const limit = Number(value)
    const allowed: readonly number[] = key === 'fps_cap' ? TALOS_MOTION_FPS_CAPS : TALOS_MOTION_DPR_CAPS
    if (!allowed.includes(limit)) return
    void settings.setMotionPreferences({ [key]: limit } as TalosMotionPreferencePatch)
}

const interfaceProfileItems = computed(() => TALOS_INTERFACE_PROFILES.map((profile) => ({
    value: profile,
    label: t(`appearance.interfaceProfiles.${profile}`),
})))
const easingItems = computed(() => TALOS_INTERFACE_EASINGS.map((easing) => ({
    value: easing,
    label: t(`appearance.easings.${easing}`),
})))
const messageStyleItems = computed(() => TALOS_CHAT_MESSAGE_STYLE_OPTIONS.map((option) => ({
    value: option.value,
    label: t(`appearance.messageStyles.${option.value}`),
})))
const fontScaleItems = computed(() => TALOS_FONT_SCALE_OPTIONS.map((option) => ({
    value: option.value,
    label: t(`appearance.fontScales.${option.value}`) + ' · ' + Math.round(100 * talosFontScaleFactor(option.value)) + '%',
})))
const bubbleScaleItems = computed(() => TALOS_CHAT_BUBBLE_SCALE_OPTIONS.map((option) => ({
    value: option.value,
    label: t(`appearance.bubbleScales.${option.value}`) + ' · ' + 16 * TALOS_CHAT_TEXT_SCALE_REM[option.value] + ' px',
})))
const windowPresentationItems = computed(() => TALOS_MOBILE_WINDOW_PRESENTATION_OPTIONS.map((option) => ({
    value: option.value,
    label: t(`appearance.windowModes.${option.value}`),
})))


const activePreset = computed(() => TALOS_THEME_PRESETS.find((preset) => preset.id === theme.state.theme) ?? TALOS_THEME_PRESETS[0])
const activePresetLabel = computed(() => t(`appearance.themeLabels.${activePreset.value.id}`))
const activeScene = computed(() => motion.value.scene_override ?? activePreset.value.id)
const sceneLabel = computed(() => t(`appearance.themeLabels.${activeScene.value}`))
const sceneMode = computed(() => motion.value.background_enabled ? motion.value.mode : 'off')
const sceneCaption = computed(() => {
    if (sceneMode.value === 'off') return t('appearance.sceneOff')
    if (motion.value.scene_override) {
        return t('appearance.sceneSummary', { theme: activePresetLabel.value, scene: sceneLabel.value })
    }
    return t('appearance.sceneOverrideBody')
})
const colorLabel = computed(() => {
    const { theme: id, mode } = theme.state
    const resolved = effectiveTalosThemeMode(id, mode, prefersDark.value)
    const label = t(`appearance.themeModes.${resolved}`)
    return mode === 'system' ? t('appearance.themeModes.system') + ' · ' + label : label
})

// The selected scene shapes the sample. Its colors always come from the active
// palette, even when the background was borrowed from a different theme.
const relief = computed(() => {
    const index = TALOS_MOTION_SCENE_IDS.indexOf(activeScene.value)
    const x = 11 + (index % 7) * 13
    const paths = Array.from({ length: 16 }, (_, line) => {
        const shift = line * 3
        const base = (index % 2 ? 34 : 0) + shift
        const y = 8 + Math.round(11 * Math.sin(index * 0.8 + line * 0.24)) + shift
        return `M-25 ${base} Q${x} ${y - 24} 80 ${22 + shift} T205 ${y} T390 ${base}`
    })
    return { cx: 212 + (index % 5) * 11, paths }
})

function changeTheme(value: unknown): void {
    if (typeof value !== 'string' || !TALOS_THEME_PRESETS.some((preset) => preset.id === value)) return
    void theme.setTheme(value as TalosThemeId)
}

function changeMode(value: string): void {
    void theme.setMode(value as TalosThemeMode)
}

/**
 * `TalosThemedSelect`'s built-in "none" slot emits `''`, not `null` — the same
 * idiom `composerPlus`'s disabled state and others already use. `''` here means
 * "no override": the runtime falls back to the active theme's own scene.
 */
function setSceneOverride(value: string): void {
    void settings.setMotionPreferences({ scene_override: value === '' ? null : value as TalosMotionSceneId })
}

function setChatLayout(key: 'bubble_scale' | 'composer_mode' | 'mobile_window_presentation' | 'message_style', value: string): void {
    void settings.setChatLayout({ [key]: value })
}



function setMotionSelect(key: 'mode' | 'quality', value: string): void {
    void settings.setMotionPreferences({ [key]: value } as TalosMotionPreferencePatch)
}

function setInterfaceSelect(key: 'profile' | 'easing', value: string): void {
    void settings.setMotionPreferences({ interface: { [key]: value } } as TalosMotionPreferencePatch)
}

function setMotionBoolean(key: 'background_enabled' | 'interface_enabled' | 'pause_when_hidden' | 'respect_data_saver', checked: boolean): void {
    const patch: TalosMotionPreferencePatch = { [key]: checked }
    // T6.5: enabling the background while the renderer mode is 'off' would be
    // a silent no-op — promote to 'simple' so the switch does what it says.
    if (key === 'background_enabled' && checked && settings.state.motion_v6.mode === 'off') {
        patch.mode = 'simple'
    }
    void settings.setMotionPreferences(patch)
}

function setMotionNumber(
    key: 'speed' | 'intensity' | 'glow_intensity' | 'density' | 'depth' | 'trails' | 'contrast' | 'parallax',
    event: Event,
): void {
    void settings.setMotionPreferences({ [key]: Number((event.target as HTMLInputElement).value) })
}

function setInterfaceNumber(key: 'duration_scale' | 'intensity' | 'stagger', event: Event): void {
    void settings.setMotionPreferences({ interface: { [key]: Number((event.target as HTMLInputElement).value) } })
}

function setInterfaceCategory(key: keyof typeof settings.state.motion_v6.interface.categories, checked: boolean): void {
    void settings.setMotionPreferences({ interface: { categories: { [key]: checked } } })
}

const streamingAnimations = computed(() => [
    { value: 'typewriter', label: t('appearance.animations.typewriter') },
    { value: 'fade', label: t('appearance.animations.fade') },
])
const motionControls = computed(() => [
    { key: 'speed', label: t('appearance.backgroundSpeed'), min: 25, max: 200 },
    { key: 'intensity', label: t('appearance.backgroundIntensity'), min: 0, max: 100 },
    { key: 'glow_intensity', label: t('appearance.glowIntensity'), min: 0, max: 100 },
    { key: 'density', label: t('appearance.sceneDensity'), min: 25, max: 150 },
    { key: 'depth', label: t('appearance.sceneDepth'), min: 0, max: 100 },
    { key: 'trails', label: t('appearance.trailPersistence'), min: 0, max: 100 },
    { key: 'contrast', label: t('appearance.sceneContrast'), min: 0, max: 100 },
    { key: 'parallax', label: t('appearance.parallax'), min: 0, max: 100 },
] as const)
const interfaceControls = computed(() => [
    { key: 'duration_scale', label: t('appearance.interfaceDuration'), min: 50, max: 150 },
    { key: 'intensity', label: t('appearance.interfaceIntensity'), min: 0, max: 100 },
    { key: 'stagger', label: t('appearance.interfaceStagger'), min: 0, max: 120 },
] as const)
const interfaceCategories = ['windows', 'surfaces', 'navigation', 'composer', 'messages', 'feedback'] as const

/**
 * The section list, its order, its default, the swipe that steps through it and
 * the ARIA it needs are no longer written here: they come from the register, via
 * the shared strip. What is left is the one thing that is genuinely this
 * screen's — where the answer is kept.
 *
 * Reopening on the section you left is new. Before this, Appearance always came
 * back on Design, so someone tuning Motion paid for the trip every time.
 */
const activeSection = ref<string>(talosRememberedView('appearance') ?? 'design')

function chooseSection(section: string): void {
    activeSection.value = section
    talosRememberView('appearance', section)
}
</script>

<template>
    <TalosThemedTabs
        surface="appearance"
        class="appearance-pane"
        :model-value="activeSection"
        :aria-label="t('appearance.sectionsLabel')"
        list-class="sticky top-0 appearance-tabs"
        @update:model-value="chooseSection"
    >
        <template #tab-leading="{ view }">
            <component :is="view.id === 'design' ? Palette : Activity" aria-hidden="true" />
        </template>

        <DefinePreview v-slot="{ secondary }">
            <div
                :data-testid="secondary ? 'talos-appearance-split-preview' : 'talos-appearance-preview'"
                :data-scene="activeScene"
                :data-motion="sceneMode"
                :aria-hidden="secondary ? 'true' : undefined"
                class="appearance-sample"
                :style="{
                    '--sample-speed': 1200 / motion.speed + 's',
                    '--sample-contrast': motion.contrast / 130,
                    '--sample-glow': motion.glow_intensity / 100,
                }"
            >
                <svg
                    v-if="sceneMode !== 'off'"
                    data-scene-art
                    viewBox="0 0 300 92"
                    fill="none"
                    preserveAspectRatio="xMidYMid slice"
                    aria-hidden="true"
                >
                    <circle fill="currentColor" :cx="relief.cx" cy="27" r="13" />
                    <g stroke="currentColor" stroke-width=".95">
                        <path v-for="line in relief.paths" :key="line" :d="line" />
                    </g>
                </svg>
                <div class="appearance-caption">
                    <span>
                        <i class="talos-short-logo-mark" aria-hidden="true" />
                        {{ activeSection === 'design' ? colorLabel : t('appearance.sceneOverride') + ' · ' + sceneLabel }}
                    </span>
                    <strong v-if="activeSection === 'design'">{{ activePresetLabel }}</strong>
                    <strong v-else>{{ sceneMode === 'off' ? t('appearance.backgroundOff') : t(`appearance.rendererModes.${sceneMode}`) }}</strong>
                </div>
            </div>
        </DefinePreview>

        <TabsContent value="design" data-appearance-section="design" class="talos-motion-tab-panel appearance-content">
            <ScenePreview />
            <section>
                <div class="appearance-heading">
                    <h3>{{ t('appearance.themePreset') }}</h3>
                    <span class="appearance-dots" aria-hidden="true">
                        <i :style="{ background: activePreset.preview.background }" />
                        <i :style="{ background: activePreset.preview.accent }" />
                        <i :style="{ background: activePreset.preview.secondary }" />
                    </span>
                </div>
                <RadioGroupRoot
                    data-testid="talos-theme-grid"
                    class="theme-grid"
                    :model-value="theme.state.theme"
                    :aria-label="t('appearance.themePreset')"
                    @update:model-value="changeTheme"
                >
                    <RadioGroupItem
                        v-for="preset in themeItems"
                        :key="preset.value"
                        :value="preset.value"
                        :data-theme-choice="preset.value"
                        class="theme-choice talos-pressable"
                    >
                        <span class="swatches" aria-hidden="true">
                            <i :style="{ background: preset.preview.background }" />
                            <i :style="{ background: preset.preview.accent }" />
                            <i :style="{ background: preset.preview.secondary }" />
                        </span>
                        <span>{{ preset.label }}</span>
                        <Check v-if="theme.state.theme === preset.value" aria-hidden="true" />
                    </RadioGroupItem>
                </RadioGroupRoot>
            </section>

            <section class="appearance-card">
                <div class="appearance-fields">
                    <label class="appearance-field">
                        <SunMoon aria-hidden="true" />
                        <span>{{ t('appearance.colorMode') }}</span>
                        <TalosThemedSelect
                            :model-value="theme.state.mode"
                            :items="modeItems"
                            :aria-label="t('appearance.themeColorMode')"
                            @update:model-value="changeMode"
                        />
                    </label>
                    <label class="appearance-field">
                        <Image aria-hidden="true" />
                        <span>{{ t('appearance.sceneOverride') }}</span>
                        <TalosThemedSelect
                            data-testid="talos-scene-override-select"
                            :model-value="motion.scene_override ?? ''"
                            :items="sceneOverrideItems"
                            :none-label="t('appearance.sceneOverrideFollowTheme')"
                            :aria-label="t('appearance.sceneOverrideAria')"
                            @update:model-value="setSceneOverride"
                        />
                    </label>
                </div>
                <p data-testid="talos-appearance-scene-caption" role="status">{{ sceneCaption }}</p>
                <ScenePreview v-if="motion.scene_override && sceneMode !== 'off'" :secondary="true" />
            </section>

            <section class="appearance-card">
                <h3>{{ t('appearance.textSizes') }}</h3>
                <div data-testid="talos-appearance-chat-preview" class="appearance-chat" :data-style="settings.state.chat_layout.message_style">
                    <span><i class="talos-short-logo-mark" aria-hidden="true" />{{ t('appearance.chatPreview') }}</span>
                    <p :style="{ fontSize: talosChatTextSize(settings.state.chat_layout.bubble_scale) }">
                        {{ t('appearance.chatSample') }}
                    </p>
                </div>
                <div class="appearance-fields">
                    <label class="appearance-field">
                        <Type aria-hidden="true" />
                        <span>{{ t('appearance.fontSize') }}</span>
                        <TalosThemedSelect
                            data-testid="talos-font-scale-select"
                            :model-value="settings.state.shell.ui_font_scale"
                            :items="fontScaleItems"
                            :aria-label="t('appearance.fontSize')"
                            @update:model-value="settings.setShell({ ui_font_scale: $event as TalosFontScale })"
                        />
                    </label>
                    <label class="appearance-field">
                        <MessagesSquare aria-hidden="true" />
                        <span>{{ t('appearance.chatMessageSize') }}</span>
                        <TalosThemedSelect
                            data-testid="talos-chat-font-scale-select"
                            :model-value="settings.state.chat_layout.bubble_scale"
                            :items="bubbleScaleItems"
                            :aria-label="t('appearance.chatMessageSize')"
                            @update:model-value="setChatLayout('bubble_scale', $event)"
                        />
                    </label>
                </div>
                <p>{{ t('appearance.textSizesHelp') }}</p>
            </section>

            <details data-testid="talos-appearance-advanced" class="appearance-card">
                <summary>
                    <SlidersHorizontal aria-hidden="true" />
                    <span>{{ t('appearance.advanced') }}</span>
                    <ChevronDown aria-hidden="true" />
                </summary>
                <div class="appearance-fields">
                    <label class="appearance-field">
                        <MessageSquareText aria-hidden="true" />
                        <span>{{ t('appearance.chatMessageStyle') }}</span>
                        <TalosThemedSelect
                            :model-value="settings.state.chat_layout.message_style"
                            :items="messageStyleItems"
                            :aria-label="t('appearance.chatMessageStyle')"
                            @update:model-value="setChatLayout('message_style', $event)"
                        />
                    </label>
                    <label class="appearance-field">
                        <TextCursor aria-hidden="true" />
                        <span>{{ t('appearance.answerAnimation') }}</span>
                        <TalosThemedSelect
                            data-testid="talos-streaming-animation-select"
                            :model-value="settings.state.shell.streaming_animation"
                            :items="streamingAnimations"
                            :aria-label="t('appearance.answerAnimation')"
                            @update:model-value="settings.setShell({ streaming_animation: $event as 'typewriter' | 'fade' })"
                        />
                    </label>
                    <label class="appearance-field">
                        <PanelsTopLeft aria-hidden="true" />
                        <span>{{ t('appearance.mobileToolWindows') }}</span>
                        <TalosThemedSelect
                            :model-value="settings.state.chat_layout.mobile_window_presentation"
                            :items="windowPresentationItems"
                            :aria-label="t('appearance.mobileToolWindowsAria')"
                            @update:model-value="setChatLayout('mobile_window_presentation', $event)"
                        />
                    </label>
                </div>
                <label class="appearance-toggle">
                    <span>
                        <strong>{{ t('appearance.immersiveHeader') }}</strong>
                        <small :id="controlId + '-immersive'">{{ t('appearance.immersiveHeaderBody') }}</small>
                    </span>
                    <TalosThemedSwitch
                        :aria-label="t('appearance.immersiveHeader')"
                        :aria-describedby="controlId + '-immersive'"
                        :model-value="settings.state.shell.immersive_header"
                        @update:model-value="settings.setShell({ immersive_header: $event })"
                    />
                </label>
                <label class="appearance-toggle">
                    <span>
                        <strong>{{ t('appearance.launcherFollowsTheme') }}</strong>
                        <small :id="controlId + '-launcher'">{{ t('appearance.launcherFollowsThemeBody') }}</small>
                    </span>
                    <TalosThemedSwitch
                        :aria-label="t('appearance.launcherFollowsTheme')"
                        :aria-describedby="controlId + '-launcher'"
                        :model-value="settings.state.shell.launcher_icon_follows_theme"
                        @update:model-value="settings.setShell({ launcher_icon_follows_theme: $event })"
                    />
                </label>
            </details>
        </TabsContent>

        <TabsContent value="motion" data-appearance-section="motion" class="talos-motion-tab-panel appearance-content">
            <section class="appearance-lead">
                <div class="appearance-heading">
                    <h3>{{ t('appearance.motionEngine') }}</h3>
                    <button
                        type="button"
                        data-testid="talos-motion-reset"
                        :aria-label="t('appearance.resetMotion')"
                        :aria-describedby="controlId + '-reset'"
                        @click="settings.resetMotionPreferences()"
                    >
                        <RotateCcw aria-hidden="true" />
                    </button>
                </div>
                <p :id="controlId + '-reset'">{{ t('appearance.resetHelp') }}</p>
            </section>
            <ScenePreview />

            <section class="appearance-card">
                <div class="appearance-fields">
                    <label class="appearance-field">
                        <Wind aria-hidden="true" />
                        <span>{{ t('appearance.rendererMode') }}</span>
                        <TalosThemedSelect
                            :model-value="motion.mode"
                            :items="rendererItems"
                            :aria-label="t('appearance.rendererModeAria')"
                            @update:model-value="setMotionSelect('mode', $event)"
                        />
                    </label>
                    <label class="appearance-field">
                        <Sparkles aria-hidden="true" />
                        <span>{{ t('appearance.quality') }}</span>
                        <TalosThemedSelect
                            :model-value="motion.quality"
                            :items="qualityItems"
                            :aria-label="t('appearance.qualityAria')"
                            @update:model-value="setMotionSelect('quality', $event)"
                        />
                    </label>
                </div>
                <label class="appearance-toggle">
                    <span>
                        <strong>{{ t('appearance.backgroundMotion') }}</strong>
                        <small :id="controlId + '-background'">
                            {{ motion.mode === 'off' ? t('appearance.enableSimple') : t('appearance.backgroundMotionBody') }}
                        </small>
                    </span>
                    <TalosThemedSwitch
                        :aria-label="t('appearance.backgroundMotion')"
                        :aria-describedby="controlId + '-background'"
                        :model-value="sceneMode !== 'off'"
                        @update:model-value="setMotionBoolean('background_enabled', $event)"
                        @click.stop
                    />
                </label>
                <label class="appearance-toggle">
                    <span>
                        <strong>{{ t('appearance.interfaceMotion') }}</strong>
                        <small :id="controlId + '-interface'">{{ t('appearance.interfaceMotionBody') }}</small>
                    </span>
                    <TalosThemedSwitch
                        :aria-label="t('appearance.interfaceMotion')"
                        :aria-describedby="controlId + '-interface'"
                        :model-value="motion.interface_enabled"
                        @update:model-value="setMotionBoolean('interface_enabled', $event)"
                        @click.stop
                    />
                </label>
            </section>

            <section data-testid="talos-motion-performance" class="appearance-card">
                <h3>{{ t('appearance.backgroundLimits') }}</h3>
                <div class="appearance-fields">
                    <label class="appearance-field">
                        <Gauge aria-hidden="true" />
                        <span>{{ t('appearance.frameLimit') }}</span>
                        <TalosThemedSelect
                            data-testid="talos-motion-fps-limit"
                            :model-value="String(motion.fps_cap)"
                            :items="fpsItems"
                            :aria-label="t('appearance.frameLimit')"
                            @update:model-value="setPerformanceLimit('fps_cap', $event)"
                        />
                    </label>
                    <label class="appearance-field">
                        <Scan aria-hidden="true" />
                        <span>{{ t('appearance.resolutionLimit') }}</span>
                        <TalosThemedSelect
                            data-testid="talos-motion-dpr-limit"
                            :model-value="String(motion.dpr_cap)"
                            :items="dprItems"
                            :aria-label="t('appearance.resolutionLimit')"
                            @update:model-value="setPerformanceLimit('dpr_cap', $event)"
                        />
                    </label>
                </div>
                <p>{{ t('appearance.performanceLimitsBody') }}</p>
            </section>

            <section class="appearance-card">
                <h3>{{ t('appearance.backgroundControls') }}</h3>
                <div class="appearance-ranges">
                    <div v-for="control in motionControls" :key="control.key" class="appearance-range">
                        <label :for="controlId + '-bg-' + control.key">{{ control.label }}</label>
                        <output :for="controlId + '-bg-' + control.key">{{ motion[control.key] }}</output>
                        <input
                            :id="controlId + '-bg-' + control.key"
                            type="range"
                            :min="control.min"
                            :max="control.max"
                            :value="motion[control.key]"
                            :aria-label="control.label"
                            @input="setMotionNumber(control.key, $event)"
                        >
                    </div>
                </div>
            </section>

            <section class="appearance-card">
                <h3>{{ t('appearance.interfaceTiming') }}</h3>
                <div class="appearance-fields">
                    <label class="appearance-field">
                        <Layers aria-hidden="true" />
                        <span>{{ t('appearance.interfaceProfile') }}</span>
                        <TalosThemedSelect
                            :model-value="motion.interface.profile"
                            :items="interfaceProfileItems"
                            :aria-label="t('appearance.interfaceProfileAria')"
                            @update:model-value="setInterfaceSelect('profile', $event)"
                        />
                    </label>
                    <label class="appearance-field">
                        <ChartSpline aria-hidden="true" />
                        <span>{{ t('appearance.interfaceEasing') }}</span>
                        <TalosThemedSelect
                            :model-value="motion.interface.easing"
                            :items="easingItems"
                            :aria-label="t('appearance.interfaceEasingAria')"
                            @update:model-value="setInterfaceSelect('easing', $event)"
                        />
                    </label>
                </div>
                <div class="appearance-ranges">
                    <div v-for="control in interfaceControls" :key="control.key" class="appearance-range">
                        <label :for="controlId + '-ui-' + control.key">{{ control.label }}</label>
                        <output :for="controlId + '-ui-' + control.key">{{ motion.interface[control.key] }}</output>
                        <input
                            :id="controlId + '-ui-' + control.key"
                            type="range"
                            :min="control.min"
                            :max="control.max"
                            :value="motion.interface[control.key]"
                            :aria-label="control.label"
                            @input="setInterfaceNumber(control.key, $event)"
                        >
                    </div>
                </div>
            </section>

            <fieldset class="appearance-card">
                <legend>{{ t('appearance.interfaceCategories') }}</legend>
                <div class="appearance-categories">
                    <label v-for="key in interfaceCategories" :key="key" class="appearance-toggle">
                        <strong>{{ t(`appearance.categories.${key}`) }}</strong>
                        <TalosThemedSwitch
                            :aria-label="t('appearance.categoryMotion', { category: t(`appearance.categories.${key}`) })"
                            :model-value="motion.interface.categories[key]"
                            @update:model-value="setInterfaceCategory(key, $event)"
                            @click.stop
                        />
                    </label>
                </div>
            </fieldset>

            <section class="appearance-card">
                <h3>{{ t('appearance.powerAndData') }}</h3>
                <label class="appearance-toggle">
                    <span>
                        <strong>{{ t('appearance.pauseWhenHidden') }}</strong>
                        <small :id="controlId + '-pause'">{{ t('appearance.pauseWhenHiddenBody') }}</small>
                    </span>
                    <TalosThemedSwitch
                        :aria-label="t('appearance.pauseWhenHiddenAria')"
                        :aria-describedby="controlId + '-pause'"
                        :model-value="motion.pause_when_hidden"
                        @update:model-value="setMotionBoolean('pause_when_hidden', $event)"
                        @click.stop
                    />
                </label>
                <label class="appearance-toggle">
                    <span>
                        <strong>{{ t('appearance.respectDataSaver') }}</strong>
                        <small :id="controlId + '-saver'">{{ t('appearance.respectDataSaverBody') }}</small>
                    </span>
                    <TalosThemedSwitch
                        :aria-label="t('appearance.respectDataSaver')"
                        :aria-describedby="controlId + '-saver'"
                        :model-value="motion.respect_data_saver"
                        @update:model-value="setMotionBoolean('respect_data_saver', $event)"
                        @click.stop
                    />
                </label>
            </section>
        </TabsContent>
    </TalosThemedTabs>
</template>
