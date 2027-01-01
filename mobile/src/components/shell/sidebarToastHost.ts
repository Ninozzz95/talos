import { shallowRef } from 'vue'

// Un solo destinatario per gli avvisi. Quando il dialog è modale, body è inerte.
// La colonna fissa del tablet non prende mai possesso della regione.
export const sidebarToastHost = shallowRef<HTMLElement | null>(null)
