/*
 * Lavoro 11 (29/11/2026, PC 0.2.6) — gli strumenti che il modello sceglie da solo, P0-P5 della ricerca
 *   `00b-ricerca-strumenti-da-soli` (testi in `proposte-testi.txt`, conti in `conteggio-token.txt`).
 *
 * ⛔ Un interruttore solo, `strumentiDaSoli`: lo accende il PC (`server.mjs`; `TALOS_STRUMENTI_DA_SOLI=0` lo spegne). Il nucleo e il
 *   registro lo tengono SPENTO per chi li importa (la CLI e TALOS-BANCO decidono da sé). Spento, la richiesta al modello è byte per byte
 *   quella di prima. Il modello locale del telefono (`locale-ospite:`) non lo riceve mai: lì non è misurato e ogni token pesa.
 * ⛔ Niente qui tocca un permesso: cambiano solo il preambolo e le descrizioni; i nomi che il modello riceve restano quelli.
 */

export const attivoPerIlModello = (strumentiDaSoli, modello) => strumentiDaSoli === true
    && !(typeof modello === 'string' && modello.startsWith('locale-ospite:'))

/* P0 — la prima riga di ogni conversazione non dice più «coding agent»: la vita di tutti i giorni non passava dagli strumenti giusti.
   Hermes `agent/prompt_builder.py:344-354` («You MUST use your tools to take action»); i prodotti partono dal risultato (F15, F17). */
export const PREAMBOLO_DI_PRIMA = [
    'You are a coding agent working in a real project.',
    'Use the tools to inspect, change and verify the code.',
    'The test suite is the judge: the task is done when it passes.',
].join('\n')
export const PREAMBOLO_NEUTRO = [
    'You are TALOS, an agent working for the person on their computer, in a real project.',
    'Use the tools to inspect, change and verify what you work on.',
    'When the project has tests, they are the judge: a code task is done when they pass.',
].join('\n')

export const conPreambolo = (istruzioni, attivo) => (attivo ? istruzioni.replace(PREAMBOLO_DI_PRIMA, PREAMBOLO_NEUTRO) : istruzioni)

/* P1 — come scegliere gli strumenti, dopo «How to work». PC e CLI (`attivoPerIlModello`); dalla 0.1.54 anche la Chat del telefono, senza ponte né foto del web (`mobile/src/lib/chat/istruzioniDelPc.ts`).
   Hermes `agent/prompt_builder.py:433-470` (`<mandatory_tool_use>`); il freno da When2Tool (arXiv 2605.09252, F33). */
export const SCEGLIERE_GLI_ATTREZZI = [
    'Choosing tools',
    '- The person rarely names a tool. First decide what the finished result is (an answer, a file, a page, a picture, a change in the project), then use the tools that produce it, including the ones behind tool_search.',
    '- A request about everyday life (a repair, a recipe, a trip, a letter) is not a coding task: answer it with search, pictures and documents, not with code or the shell.',
    '- Look before you answer: an image the person sent or named, a page they point to. Use web_search, then naviga, for anything current or that you are not sure of.',
    '- When pictures help (the steps of a repair, a place, a product), find real ones (naviga with images) or draw them with generate_image, and put the result in one document the person can keep.',
    "- Do not use a tool for what you already know well, and never to do more than was asked: writing, sending, deleting and spending still follow the person's permissions.",
].join('\n')
/* 0.1.54 (owner 10/12/2026, «Tutto nella 0.1.54»): il testo nomina tool_search solo dove il ponte c è. Il telefono lo spegne
   (`TalosR4Avvio.kt`, `TALOS_ATTREZZI_DIFFERITI=0`) e il Gemini diretto del PC non lo ha (`session-registry.mjs`, FORNITORE_SENZA_PONTE):
   lì il modello cercava un attrezzo che non esiste. Col ponte acceso (il PC di serie) il blocco resta byte per byte quello di prima.
   pi `coding-agent/src/core/system-prompt.ts:102-106`: la guida nomina solo gli attrezzi davvero scelti. */
export const FRASE_DEL_PONTE_NEL_LAVORO = ', including the ones behind tool_search.'
const SCEGLIERE_SENZA_PONTE = SCEGLIERE_GLI_ATTREZZI.replace(FRASE_DEL_PONTE_NEL_LAVORO, '.')
/* 0.1.54, stesso principio: la Chat del telefono non allega le foto di una pagina (`naviga` senza `images`), quindi lì la riga
   delle figure nomina solo generate_image. Il PC (`conImmaginiDelWeb` vero, il valore di serie) riceve i byte di prima. */
export const FRASE_DELLE_FOTO_DEL_WEB = 'find real ones (naviga with images) or draw them'
export const conScegliere = (lavoro, attivo, conPonte = true, conImmaginiDelWeb = true) => {
    if (!attivo) return lavoro
    const scegliere = conPonte ? SCEGLIERE_GLI_ATTREZZI : SCEGLIERE_SENZA_PONTE
    return `${lavoro}\n\n${conImmaginiDelWeb ? scegliere : scegliere.replace(FRASE_DELLE_FOTO_DEL_WEB, 'draw them')}`
}

/* P2 — le descrizioni dicono QUANDO, non solo cosa (Anthropic «describe your tool to a new hire», F25; Codex `imagegen/SKILL.md:2-3`
   «Use when… Do not…», F9). Si cambia solo la frase indicata, a spazi normalizzati; nome, schema e ordine restano. generate_image e
   view_image stanno dietro il ponte: la loro frase si paga su `tool_describe`, la prima di generate_image entra nel catalogo. */
export const DESCRIZIONI_COL_QUANDO = Object.freeze({
    web_search: ['Use it when the answer depends on current information the workspace cannot provide.',
        'Use it when the answer depends on current information the workspace cannot provide: prices, products, opening hours, safety steps, anything that may have changed.'],
    naviga: ['Use it to check documentation or a reference you cannot know from the workspace alone.',
        'Use it to check documentation or a reference you cannot know from the workspace alone. Set images to true when real photos would help the person, for example how a part looks.'],
    document_create: ['Create a real document file and save it into the workspace.',
        'Create a real document file and save it into the workspace. Use it without being asked when the answer is something to keep or print: a guide, a checklist, a plan.'],
    generate_image: ['Generate an image from a text prompt and save it into the workspace as a real file. Describe the subject, composition and style in the prompt — there is no separate style setting. This draws a brand new picture; it cannot edit an existing image.',
        'Draw a new picture for a guide, a scene or an idea, from a text prompt, and save it into the workspace as a real file. Use it without being asked when a picture would make the answer clearer and no real photo fits. Describe the subject, composition and style in the prompt — there is no separate style setting. It cannot edit an existing image.'],
    view_image: ['Use it when what matters is visual: a screenshot, a chart, a design, a photo.',
        'Use it when what matters is visual: a screenshot, a chart, a design, a photo. When the person sends or names a photo, look at it first, before deciding anything else.'],
})
const unaRiga = (testo) => String(testo).split(/\s+/u).join(' ')
/* La lista OpenAI del giro con le frasi nuove. Spento: la stessa lista (lo stesso oggetto). Una frase che non c'è più si lascia stare. */
export function conIlQuando(attrezzi, attivo) {
    if (!attivo || !Array.isArray(attrezzi)) return attrezzi
    return attrezzi.map((a) => {
        const coppia = DESCRIZIONI_COL_QUANDO[a?.function?.name]
        if (!coppia || typeof a.function.description !== 'string') return a
        const descrizione = unaRiga(a.function.description)
        return descrizione.includes(coppia[0]) ? { ...a, function: { ...a.function, description: descrizione.replace(coppia[0], () => coppia[1]) } } : a
    })
}

/* P3 — una frase in testa a `tool_search`: la persona non nomina gli strumenti dietro il ponte. Codex
   `core/src/tools/handlers/tool_search_spec.rs:93-94` («Some of the tools may not have been provided to you upfront… use this tool»).
   Una lista nuova per lista divisa (WeakMap): fra i giri resta lo stesso oggetto, come la divisione del ponte. */
export const FRASE_DEL_PONTE = 'The person never names them: when a request needs one of these abilities, use it.'
const conFrase = new WeakMap()
export function conLaFraseDelPonte(attrezzi, attivo, nomeRicerca = 'tool_search') {
    if (!attivo || !Array.isArray(attrezzi)) return attrezzi
    const fatta = conFrase.get(attrezzi)
    if (fatta) return fatta
    const nuova = attrezzi.map((a) => (a?.function?.name === nomeRicerca && typeof a.function.description === 'string'
        ? { ...a, function: { ...a.function, description: a.function.description.replace(/^(Search \d+ more tools that are loaded on demand\.)/u, (testa) => `${testa} ${FRASE_DEL_PONTE}`) } }
        : a))
    conFrase.set(attrezzi, nuova)
    return nuova
}

/* P4 — la skill «means-plan»: una riga nel menù di `carica_skill` a ogni giro, i 7 passi solo quando il modello la carica. Hermes
   `agent/prompt_builder.py:1349-1358` («scan the skills… Err on the side of loading»); Codex `ext/skills/src/catalog_prompt.rs:8-20`;
   una query per capacità (arXiv 2610.41905, F32). Una skill del progetto con lo stesso nome vince: la persona decide. */
export const SKILL_DEI_MEZZI = Object.freeze({
    name: 'means-plan',
    description: 'For a request whose result needs several abilities (look, search, pictures, a document), plan which tools make it before starting.',
    corpo: [
        'Means plan',
        '1. Say in one line the finished result the person will receive (a guide, a file, an answer, a change).',
        '2. List the abilities it needs: look (view_image, browser_page), find out (web_search, naviga), make pictures (naviga with images, generate_image), keep (document_create, artifact_create), change files (file_edit, scrivi), run (shell, prova).',
        '3. For each ability pick one tool; the ones not listed at the top level are behind tool_search: call tool_describe for their parameters and tool_call to run them.',
        '4. Put the steps in steps_update when there are three or more.',
        '5. Put in one reply every call that does not depend on another; reads run together.',
        "6. Before a step that writes, sends, deletes or spends, check it is part of what was asked. Permissions are not yours to skip: a card that appears is the person's decision.",
        '7. Deliver one finished result, and say in one line what you used and what you could not do.',
    ].join('\n'),
})
const delProgetto = (skills, nome) => (skills ?? []).some((s) => s?.name === nome)
export const skillsConIMezzi = (skills, attivo) => (!attivo || delProgetto(skills, SKILL_DEI_MEZZI.name)
    ? skills
    : [...(skills ?? []), { name: SKILL_DEI_MEZZI.name, description: SKILL_DEI_MEZZI.description }])
/* P5 — il campo `images` di document_create: percorsi del progetto, in ordine, e «[image N]» nel corpo dove va ciascuna. Le legge
   l'ospite (`immagini-del-documento.mjs`), solo dentro la cartella e solo se sono immagini vere. Spento, il campo non si offre e un
   `images` mandato lo stesso non arriva all'ospite: come prima, quando la chiave non serviva a niente. */
export const CAMPO_IMMAGINI = Object.freeze({ type: 'array', items: { type: 'string' },
    description: 'workspace paths of pictures to place in the document, in order; in body, write [image 1], [image 2] where each one goes.' })
export function conIlCampoImmagini(attrezzi, attivo) {
    if (!attivo || !Array.isArray(attrezzi)) return attrezzi
    return attrezzi.map((a) => (a?.function?.name === 'document_create' && a.function.parameters?.properties
        ? { ...a, function: { ...a.function, parameters: { ...a.function.parameters, properties: { ...a.function.parameters.properties, images: CAMPO_IMMAGINI } } } }
        : a))
}
export function argomentiDelDocumento(argomenti, attivo) {
    if (attivo || !argomenti || typeof argomenti !== 'object' || !('images' in argomenti)) return argomenti
    const { images: _nonServe, ...resto } = argomenti
    return resto
}

/* Il corpo, se la skill chiesta è quella del nucleo (acceso e nessuna del progetto con quel nome); altrimenti null.
   Senza ponte (0.1.54, come `conScegliere`) il passo 3 non manda a tool_describe e tool_call, che lì non esistono. */
const PASSO_3_COL_PONTE = '3. For each ability pick one tool; the ones not listed at the top level are behind tool_search: call tool_describe for their parameters and tool_call to run them.'
const CORPO_SENZA_PONTE = SKILL_DEI_MEZZI.corpo.replace(PASSO_3_COL_PONTE, '3. For each ability pick one tool.')
export const corpoDellaSkillDelNucleo = (nome, skillsDelProgetto, attivo, conPonte = true) => (attivo && nome === SKILL_DEI_MEZZI.name
    && !delProgetto(skillsDelProgetto, nome) ? (conPonte ? SKILL_DEI_MEZZI.corpo : CORPO_SENZA_PONTE) : null)
