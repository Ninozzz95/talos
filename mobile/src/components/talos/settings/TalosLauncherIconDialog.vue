<script setup lang="ts">
import { computed, ref } from 'vue'
import { Clock, RotateCw, X } from '@lucide/vue'
import { useTalosModalSurface } from '@/composables/useTalosModalSurface'
import './settingsAppearance.css'
import { useTalosI18n } from '@/i18n'
import { Button } from '@/components/ui/button'
import { useLauncherIconController } from '@/services/launcherIcon'
import { talosThemePreset } from '@/lib/talosThemes'
import finalFrame from '@/assets/talosBootFinalFrame.json'

/**
 * Owner 2026-07-24 — consent prompt for the per-theme launcher icon. Switching
 * the enabled `<activity-alias>` only redraws on the launcher after the app
 * restarts, so the user chooses "restart now" (apply + exit) or "later" (apply
 * on next close). The card previews the exact target icon (mark in the preset
 * accent over its background) so the choice is concrete.
 */
const controller = useLauncherIconController()
const { t } = useTalosI18n()
const pending = computed(() => controller.state.pending)
const preset = computed(() => (pending.value ? talosThemePreset(pending.value.target) : null))
const dialog = ref<HTMLElement | null>(null)
const keepButton = ref<HTMLButtonElement | null>(null)
const { trapTab } = useTalosModalSurface(dialog, { active: computed(() => Boolean(pending.value && preset.value)) })
const adaptiveTransform = [
    `translate(${finalFrame.adaptive.pivotX} ${finalFrame.adaptive.pivotY})`,
    `scale(${finalFrame.adaptive.scale})`,
    `translate(${-finalFrame.adaptive.pivotX} ${-finalFrame.adaptive.pivotY})`,
].join(' ')
const markTransform = `translate(${finalFrame.mark.translateX} ${finalFrame.mark.translateY})`
</script>

<template>
    <Teleport to="body">
        <div
            v-if="pending && preset"
            ref="dialog"
            tabindex="-1"
            data-testid="talos-launcher-icon-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="talos-launcher-icon-title"
            aria-describedby="talos-launcher-icon-detail"
            class="launcher-overlay"
            @keydown="trapTab"
            @keydown.shift.tab.self.prevent="keepButton?.focus()"
            @click.self="controller.dismiss()"
            @keydown.escape.stop="controller.dismiss()"
        >
            <div class="launcher-panel">
                <div class="flex flex-col items-center text-center">
                    <!-- Live preview of the target launcher icon. -->
                    <span
                        class="flex size-20 items-center justify-center rounded-[22px] shadow-inner"
                        :style="{ backgroundColor: preset.preview.background, color: preset.preview.accent }"
                        aria-hidden="true"
                    >
                        <svg
                            data-testid="talos-launcher-icon-final-frame"
                            :viewBox="finalFrame.viewBox"
                            class="size-20"
                            aria-hidden="true"
                        >
                            <g :transform="adaptiveTransform">
                                <g
                                    :transform="markTransform"
                                    stroke-linecap="round"
                                    stroke-linejoin="round"
                                >
                                    <path
                                        class="talos-launcher-hex"
                                        :d="finalFrame.mark.hex.path"
                                        fill="none"
                                        :stroke="preset.preview.accent"
                                        :stroke-width="finalFrame.mark.hex.strokeWidth"
                                        :stroke-opacity="finalFrame.mark.hex.strokeOpacity"
                                    />
                                    <path
                                        v-for="edge in finalFrame.mark.edges"
                                        :key="edge.path"
                                        class="talos-launcher-edge"
                                        :d="edge.path"
                                        fill="none"
                                        :stroke="preset.preview.accent"
                                        :stroke-width="finalFrame.mark.edgeStrokeWidth"
                                    />
                                    <circle
                                        v-for="node in finalFrame.mark.nodes"
                                        :key="`${node.cx}:${node.cy}:${node.r}`"
                                        class="talos-launcher-node"
                                        :cx="node.cx"
                                        :cy="node.cy"
                                        :r="node.r"
                                        :fill="preset.preview.accent"
                                        :stroke="preset.preview.accent"
                                        :stroke-width="finalFrame.mark.nodeStrokeWidth"
                                    />
                                    <g
                                        v-for="branch in finalFrame.mark.branches"
                                        :key="branch.rotation"
                                        :transform="`translate(250 225) rotate(${branch.rotation})`"
                                    >
                                        <path
                                            class="talos-launcher-edge"
                                            :d="branch.edgePath"
                                            fill="none"
                                            :stroke="preset.preview.accent"
                                            :stroke-width="finalFrame.mark.edgeStrokeWidth"
                                        />
                                        <circle
                                            class="talos-launcher-node"
                                            :cx="branch.node.cx"
                                            :cy="branch.node.cy"
                                            :r="branch.node.r"
                                            :fill="preset.preview.accent"
                                            :stroke="preset.preview.accent"
                                            :stroke-width="finalFrame.mark.nodeStrokeWidth"
                                        />
                                    </g>
                                </g>
                            </g>
                        </svg>
                    </span>

                    <h2 id="talos-launcher-icon-title" class="mt-4 text-lg font-semibold">{{ t('launcher.updateTitle') }}</h2>
                    <p id="talos-launcher-icon-detail">
                        {{ t('launcher.restartDetail', { theme: t(`appearance.themeLabels.${preset.id}`) }) }}
                    </p>
                </div>

                <div class="launcher-actions">
                    <Button
                        type="button"
                        data-testid="talos-launcher-icon-restart"
                        class="talos-pressable launcher-primary"
                        @click="controller.confirmNow()"
                    >
                        <RotateCw aria-hidden="true" />
                        <span>{{ t('launcher.restartNow') }}</span>
                    </Button>
                    <Button
                        type="button"
                        variant="outline"
                        data-testid="talos-launcher-icon-later"
                        class="talos-pressable"
                        @click="controller.later()"
                    >
                        <Clock aria-hidden="true" />
                        <span>{{ t('launcher.later') }}</span>
                    </Button>
                    <button
                        type="button"
                        ref="keepButton"
                        data-testid="talos-launcher-icon-dismiss"
                        class="talos-pressable"
                        @click="controller.dismiss()"
                    >
                        <X aria-hidden="true" />
                        <span>{{ t('launcher.keepCurrent') }}</span>
                    </button>
                </div>
            </div>
        </div>
    </Teleport>
</template>
