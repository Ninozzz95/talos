/*
 * Riga 8 (PC 0.2.7), giro 2 (revisore della parità, punto 8): il nome di un allegato nella vista `$TALOS_ALLEGATI`, in UN posto solo.
 * Lo usano la vista (`vista-allegati.mjs`, il file sul disco) e la schermata (la riga «file: $TALOS_ALLEGATI/<nome>» che il modello riceve col
 * messaggio): prima la riga usava il nome dell archivio e la vista quello ripulito, e per `v1..finale.docx`, `Report...pdf`, `nul .log` o un nome
 * da Mac in NFD la riga indicava un file che nella vista non c era. Funzione pura, senza Node: gira anche nel browser.
 *
 * Concorrenti: Hermes ripulisce il nome UNA volta e scrive il file con quel nome, così ciò che il modello legge e ciò che sta sul disco coincidono
 * (`hermes_cli/staged_uploads.py:40-46`, `_safe_filename`); Windows vieta i nomi riservati e il punto o lo spazio in fondo (Microsoft Learn,
 * «Naming Files, Paths, and Namespaces»).
 */
const RISERVATI = /^(?:con|prn|aux|nul|conin\$|conout\$|clock\$|com[0-9¹²³]|lpt[0-9¹²³])$/iu;
// eslint-disable-next-line no-control-regex
const CONTROLLO = /[\u0000-\u001f\u007f-\u009f]/gu;
/* giro 2 (revisore di sicurezza, punto 5): i segni che girano il testo (U+202E «testo al contrario», U+202A-U+202D, U+2066-U+2069, U+200E-U+200F,
   U+061C) e i separatori di riga e di paragrafo (U+2028, U+2029: spezzano le righe JSONL e la riga al modello), più U+FEFF */
const INVISIBILI = /[\u061c\u200e\u200f\u2028\u2029\u202a-\u202e\u2066-\u2069\ufeff]/gu;
const VIETATI = /[<>:"/\\|?*]/gu;
const codifica = new TextEncoder();
const byteUtf8 = (s) => codifica.encode(s).length;

/**
 * Condizione b del giudice: il nome originale diventa un nome di file innocuo. Niente `..`, separatori, `:` (flussi NTFS, la regola degli operandi
 * della 0.2.6), caratteri di controllo, punto o spazio in fondo, nomi riservati di Windows (anche con un estensione: `CON.txt`, `nul .log`).
 */
export function nomeNellaVista(originale) {
  let nome = String(originale ?? '').normalize('NFC').replace(CONTROLLO, '').replace(INVISIBILI, '').replace(VIETATI, '_').trim();
  nome = nome.replace(/[. ]+$/u, '');
  if (nome === '' || /^\.+$/u.test(nome)) nome = 'allegato';
  if (nome.includes('..')) nome = nome.replace(/\.{2,}/gu, '.');
  const base = nome.split('.')[0].trimEnd();
  if (RISERVATI.test(base)) nome = `_${nome}`;
  /* giro 2, punto 5: si toglie un CARATTERE intero alla volta (punto di codice), mai mezza coppia surrogata (`slice(0, -1)` la spezzava) */
  if (byteUtf8(nome) > 200) {
    const caratteri = Array.from(nome);
    while (byteUtf8(caratteri.join('')) > 200) caratteri.pop();
    nome = caratteri.join('');
  }
  return nome.replace(/[. ]+$/u, '') || 'allegato';
}
