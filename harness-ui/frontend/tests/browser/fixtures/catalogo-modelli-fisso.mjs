/*
 * Catalogo dei modelli FISSO per le prove del browser (giudice 18/12, cura 029 CI): dal 09/11 il catalogo pubblico di OpenRouter è spento
 * di serie senza chiave, e il server di prova non ne ha, quindi `/api/v1/models` dava la lista di riserva senza i modelli che le prove
 * usano (nomi grezzi, «Scegli un modello»). Qui la risposta viene da un file accanto, mai dalla rete; le prove che vogliono un catalogo
 * loro registrano la propria rotta DOPO questa, e in Playwright vince l'ultima registrata.
 */
import { readFileSync } from 'node:fs';

const CATALOGO = readFileSync(new URL('./catalogo-modelli-fisso.json', import.meta.url), 'utf8');

/** `altri`: modelli in più per la prova, nella forma del catalogo (`{ id, nome, … }`). */
export async function catalogoModelliFisso(page, altri = []) {
  const corpo = JSON.parse(CATALOGO);
  corpo.data.modelli.push(...altri);
  await page.route((url) => url.pathname === '/api/v1/models', (r) => (r.request().method() === 'GET'
    ? r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(corpo) })
    : r.fallback()));
}
