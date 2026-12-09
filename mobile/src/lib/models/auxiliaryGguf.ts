/**
 * Riga 285 (Pad, 09/12/2026): un GGUF che da solo NON è un modello.
 *
 * Un repository GGUF porta accanto al modello file che servono solo insieme a lui: il proiettore delle immagini
 * (`mmproj-…`), l'adattatore LoRA (`…-LoRA.gguf`), la matrice d'importanza (`imatrix…`). Offrirli come «versioni»
 * ha fatto consigliare e scaricare un LoRA da 102 MB come «la versione per questo dispositivo» di un modello da 35
 * miliardi.
 *
 * Il nome è il segnale che si ha SUBITO, prima di leggere un byte; l'intestazione (`general.type` = `adapter`,
 * `mmproj`, `imatrix`) resta l'autorità e scarta dopo la lettura ciò che il nome non rivela. Come i concorrenti:
 * PocketPal separa i proiettori dal nome (`MMProjRegex`, `src/utils/multimodalPatterns.ts`; `getLLMFiles`,
 * `src/utils/multimodalHelpers.ts`), ChatterUI dall'architettura dell'intestazione (`mmprojArchs = ['clip','llava']`,
 * `lib/engine/Local/Model.ts:39`). Nessuno dei due riconosce i LoRA.
 */

const PROJECTOR = /(?:^|[-_.\s])(?:mmproj|projector)(?=[-_.\s]|$)/i
const ADAPTER = /(?:^|[-_.\s])(?:lora|qlora|adapter)(?=[-_.\s]|$)/i
/**
 * La matrice d'importanza si chiama `imatrix…gguf` o `….imatrix.gguf`; «Imatrix» IN MEZZO al nome è invece il modo in
 * cui molti pubblicatori dicono che il modello è stato quantizzato con una (`The-freezer/Dark-Frost-35B-RCO-Imatrix-GGUF`,
 * `cdiamond/Qwen3.8-27B-iMatrix-NVFP4-MTP-GGUF`, misurati sul Hub il 09/12): quelli sono modelli e restano.
 */
const IMATRIX_FIRST = /^imatrix(?=[-_.])/i
const IMATRIX_LAST = /[-_.]imatrix\.gguf$/i
/**
 * Una quantizzazione da modello (k-quant, i-quant, Q8_0…) nel nome di un file «LoRA» indica un modello FUSO, non un
 * adattatore: `efficiencyx/Jun-LoRA-12B-GGUF` ha `Jun-LoRA-12B.Q4_K_M.gguf` con 11,9 miliardi di parametri e contesto
 * 262144 (misurato sul Hub il 09/12). Gli adattatori escono senza quantizzazione nel nome o in F16/BF16/F32.
 */
const MODEL_QUANT = /[-_.](?:IQ|Q)\d+(?:_[A-Z0-9]+)*(?=[-_.])/i

export function talosIsAuxiliaryGgufName(path: string): boolean {
    const name = path.split('/').pop() ?? path
    if (!/\.gguf$/i.test(name)) return false
    if (PROJECTOR.test(name) || IMATRIX_FIRST.test(name)) return true
    return (ADAPTER.test(name) || IMATRIX_LAST.test(name)) && !MODEL_QUANT.test(name)
}
