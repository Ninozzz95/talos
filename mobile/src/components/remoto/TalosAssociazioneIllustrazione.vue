<script setup lang="ts">
import { useId } from 'vue'

const schermo = useId()
</script>

<template>
    <div aria-hidden="true" class="dispositivi">
        <svg viewBox="0 0 340 164" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
            <defs>
                <linearGradient :id="schermo" x2=".8" y2="1">
                    <stop stop-color="currentColor" stop-opacity=".19" />
                    <stop offset="1" stop-color="currentColor" stop-opacity=".025" />
                </linearGradient>
            </defs>
            <g opacity=".28" stroke-width="1">
                <ellipse cx="169" cy="111" rx="162" ry="43" />
                <ellipse cx="169" cy="111" rx="143" ry="33" stroke-dasharray="1 6" />
                <path d="M32 44h10m-5-5v10m264 42h7m-3.5-3.5v7" />
            </g>
            <path fill="var(--talos-panel)" d="M57 115V38q0-9 9-9h136q9 0 9 9v77M44 115h180l-6 7q-2 2-7 2H57q-5 0-7-2Z" />
            <rect x="63" y="35" width="142" height="74" rx="4" :fill="'url(#' + schermo + ')'" stroke="none" />
            <path d="M118 115l3 3h26l3-3" opacity=".6" />
            <rect fill="var(--talos-panel)" x="238" y="46" width="48" height="87" rx="9" />
            <rect x="242" y="50" width="40" height="79" rx="6" :fill="'url(#' + schermo + ')'" stroke="none" />
            <path d="M257 53h10m-11 73h12" />
            <path d="M209 29Q244 3 261 39" stroke-dasharray="2 6" opacity=".55" />
            <circle class="segnale" cx="235" cy="19" r="3" fill="currentColor" />
        </svg>
        <span class="talos-short-logo-mark pc" />
        <span class="talos-short-logo-mark telefono" />
    </div>
</template>

<style scoped>
.dispositivi {
    position: relative;
    width: min(100%, 41vh, 26rem);
    margin-inline: auto;
    color: color-mix(in srgb, var(--talos-accent) 72%, var(--talos-text));
    background: radial-gradient(ellipse at center, var(--talos-accent-soft), transparent 70%);
}
.dispositivi svg { display: block; width: 100%; }
.pc, .telefono { position: absolute; width: auto; height: auto; }
.pc { inset: 23.2% 51% 35.4% 29%; }
.telefono { inset: 44% 17.6% 34% 71.8%; }
@media (prefers-reduced-motion: no-preference) {
    .segnale { animation: collega 2s ease-in-out 2; }
}
@keyframes collega {
    from { transform: translate(-23px, 9px); opacity: 0; }
    40% { opacity: 1; }
    55% { transform: translate(6px, 0); }
    to { transform: translate(26px, 19px); opacity: 0; }
}
</style>
