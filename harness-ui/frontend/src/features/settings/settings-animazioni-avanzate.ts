/* Il gruppo «Animazioni» delle Impostazioni: tutto tranne il profilo del movimento va sotto «Avanzate». Tolto da `settings-view.ts`
   per il cricchetto delle taglie (comportamento identico); `node` è il costruttore della vista, passato per non duplicarlo. */
type Costruttore = <K extends keyof HTMLElementTagNameMap>(tag: K, className?: string) => HTMLElementTagNameMap[K];

export function raccogliAnimazioniAvanzate(animation: HTMLElement | null, node: Costruttore) {
  if (animation && !animation.querySelector('[data-settings-advanced]')) {
    const details = node('details', 'settings-advanced'); details.dataset.settingsAdvanced = '';
    const summary = node('summary'); summary.append(node('span'), node('small')); details.append(summary);
    for (const child of [...animation.children]) if ((child.hasAttribute('data-setting-row') && child.getAttribute('data-setting-row') !== 'motionProfileSelect') || child.id === 'resetMotionButton') details.append(child);
    animation.append(details);
  }
}
