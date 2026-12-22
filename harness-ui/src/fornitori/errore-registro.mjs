/**
 * L'errore del registro dei fornitori, spostato da provider-registry.mjs il 19/12/2026 (cricchetto delle dimensioni:
 * il registro resta sotto la sua base). provider-registry.mjs lo riesporta: chi lo importava da lì non cambia.
 */
export class ProviderRegistryError extends Error {
  constructor(message, code = 'PROVIDER_REGISTRY_INVALID') {
    super(message);
    this.name = 'ProviderRegistryError';
    this.code = code;
  }
}
