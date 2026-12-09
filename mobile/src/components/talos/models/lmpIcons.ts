/**
 * Le icone del bozzetto «Modelli locali e Hugging Face» (0.1.52), copiate tratto per tratto: 24×24, tratto 2, angoli
 * tondi, `aria-hidden`. Restano qui perché la pagina le chiede per nome, come il bozzetto (`I.back`, `I.dl`, …).
 */
import { defineComponent, h, type PropType } from 'vue'

const STROKE: Record<string, string> = {
    back: '<path d="M19 12H5M12 19l-7-7 7-7"/>',
    dl: '<path d="M12 3v12M7 10l5 5 5-5M5 21h14"/>',
    chat: '<path d="M4 5h16v11H9l-5 4z"/>',
    check: '<path d="M5 12l5 5 9-10"/>',
    pause: '<path d="M9 5v14M15 5v14"/>',
    play: '<path d="M7 5l12 7-12 7z"/>',
    x: '<path d="M6 6l12 12M18 6L6 18"/>',
    chev: '<path d="M9 6l6 6-6 6"/>',
    doc: '<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 13h7M9 17h5"/>',
    tune: '<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>',
    edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>',
    copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V4H4v12h4"/>',
    trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
    ext: '<path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6"/>',
    link: '<path d="M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
}

const MORE = '<circle cx="12" cy="5" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="12" cy="19" r="1.8"/>'

export type TalosLmpIconName = keyof typeof STROKE | 'more'

export const TalosLmpIcon = defineComponent({
    name: 'TalosLmpIcon',
    props: { name: { type: String as PropType<TalosLmpIconName>, required: true } },
    setup(props) {
        return () => props.name === 'more'
            ? h('svg', { viewBox: '0 0 24 24', fill: 'currentColor', 'aria-hidden': 'true', innerHTML: MORE })
            : h('svg', {
                viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
                'stroke-width': props.name === 'check' ? '2.6' : '2',
                'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true',
                innerHTML: STROKE[props.name] ?? '',
            })
    },
})
