import { computed, type Ref } from 'vue'

// La chiusura dalla barra e quella dalla chat richiamano entrambe
// dismissToolAuthorization. Le richieste ordinarie restano in attesa.
// Il controller chiede il rifiuto di tutte e sole le richieste con altra_chat.
export function usePendingCrossChatCount(
    pending: Readonly<Ref<readonly { readonly altra_chat?: unknown }[]>>,
) {
    return computed(() => pending.value.filter(request => request.altra_chat).length)
}
