/*
 * Pieces of the Home drawn by `createWorkspaceChrome` (moved out of `workspace-chrome.ts` unchanged, so the size ratchet holds):
 * the right column («Your agent» and the shortcuts) and the compact row of Evolution's two-panel Home.
 * The kit is the one of the Home (`node`, `icon`, `button`), so every element keeps its classes, texts and listeners scope.
 */
import { nomeModello } from '../../components/session-item.js';
import type { WorkspaceChromeOptions } from './workspace-chrome.ts';

export interface KitDellaHome {
  node<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K];
  icon(name: string): SVGSVGElement;
  button(text: string, action: () => void, className?: string, symbol?: string): HTMLButtonElement;
}

const isObject = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value);

/** The right column of the Home; returns the model it drew, so the Home redraws only when the chosen model changes. */
export function colonnaDellAgente(kit: KitDellaHome, options: WorkspaceChromeOptions, setup: Record<string, unknown> | null, providerMancante: boolean) {
  const { node, button } = kit;
  const aside = node('aside', 'workspace-home__aside');
  const readiness = node('section', 'workspace-card');
  readiness.append(node('p', 'workspace-eyebrow', 'home.beforeYourNextRequest'), node('h2', '', 'home.yourAgent'));
  const model = options.currentModel();
  const provider = setup && isObject(setup.provider) ? setup.provider : null;
  const ready = provider?.pronto === true;
  const modelLabel = node('p', 'workspace-model', 'home.noModelSelected');
  // UX 37 (04/11): il nome della barra (`nomeModello`), come la riga di «Riprendi il lavoro», mai il valore grezzo del selettore
  if (model) modelLabel.textContent = nomeModello(model) || model; readiness.append(modelLabel);
  readiness.append(node('p', 'workspace-muted', model && ready
    ? 'home.modelSelectedPermissionsWillBe'
    : 'home.youCanExploreYourWorkspace'));
  readiness.append(button(model ? 'home.changeModel' : 'home.chooseAModel', options.openModel, 'talos-button talos-button--secondary', 'i-cpu'));
  // Una porta sola verso lo stesso posto nella stessa schermata: con la banda accesa, la porta è la sua.
  if (!providerMancante) readiness.append(button('home.providersAndAccess', options.openProviders, 'talos-button talos-button--ghost', 'i-key'));
  const shortcuts = node('section', 'workspace-card workspace-links');
  shortcuts.append(node('h2', '', 'home.organizeYourWork'));
  for (const [label, view, symbol] of [['home.projects', 'progetti', 'i-folder'], ['home.tasks', 'attivita', 'i-list-todo'], ['home.notes', 'note', 'i-sticky-note'], ['home.automations', 'automations', 'i-calendar-clock']] as const) {
    shortcuts.append(button(label, () => options.navigate(view), 'talos-button talos-button--ghost', symbol));
  }
  aside.append(readiness, shortcuts);
  return { aside, model: model || '' };
}

/** Evolution's compact row: the session summary under its name and the chevron, nothing else. */
export function rigaCompatta(kit: KitDellaHome, b: HTMLButtonElement, sessionLabel: Element, details: HTMLElement, sintesi: string) {
  details.textContent = sintesi;
  sessionLabel.append(details);
  b.append(kit.icon('i-chevron-right'));
}
