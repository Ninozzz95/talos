import { shallowRef } from 'vue'

/** The provider the app is getting ready («Preparing the provider…»), or `null`. Alone here: the chat row reads it, the lazy adapter writes it. */
export const nucleoInPreparazione = shallowRef<string | null>(null)
