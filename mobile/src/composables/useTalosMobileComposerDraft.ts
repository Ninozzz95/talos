import { readonly, ref, type Ref } from 'vue'
import type { TalosTranslate } from '@/i18n/contracts'
import { normalizeComposerDraft, normalizeComposerDraftScope } from '@/repositories/chatRepository'

// Fase 4: raggiunge la bozza già montata senza nuovi eventi in ChatScreen.
const liveDrafts = new Set<{ scope: Ref<string>; flush(): Promise<boolean>; restore(text: string): void }>()
export async function flushTalosEditedDraft(scopeId: string): Promise<void> {
    for (const draft of liveDrafts) {
        if (draft.scope.value === scopeId && !await draft.flush()) throw new Error('TALOS_CHAT_DRAFT_SAVE_FAILED')
    }
}
export function restoreTalosEditedDraft(scopeId: string, text: string): void {
    for (const draft of liveDrafts) if (draft.scope.value === scopeId) draft.restore(text)
}

export interface TalosMobileComposerDraftPort {
    load(scopeId: string): Promise<string>
    save(scopeId: string, draft: string): Promise<void>
}

export interface TalosMobileComposerDraftOptions extends TalosMobileComposerDraftPort {
    translate: TalosTranslate
    /**
     * Where a saved draft waits when the person typed before it was read. With it, nothing is written over a draft that has
     * not been read: what was typed keeps the field, the saved one goes to `aside`. Never merged. Code has its own rule
     * (`useBozzaCodiceR4`) and does not pass it.
     */
    aside?: TalosMobileComposerDraftPort
    debounceMs?: number
    maxWaitMs?: number
}

export interface TalosMobileComposerDraftController {
    readonly prompt: Ref<string>
    readonly scope: Readonly<Ref<string>>
    readonly error: Readonly<Ref<string | null>>
    /** Saved drafts kept apart for this scope, the last one is offered first. */
    readonly aside: Readonly<Ref<readonly string[]>>
    /** Swaps the field with the last draft kept apart. */
    takeBack(): Promise<void>
    dropAside(): Promise<void>
    activateScope(scopeId: string): Promise<void>
    updatePrompt(value: string): void
    flush(): Promise<boolean>
    clear(): Promise<boolean>
    dispose(): Promise<void>
}

function actionableDraftError(error: unknown, translate: TalosTranslate): string {
    const detail = error instanceof Error && error.message
        ? error.message
        : translate('common.unknown')
    return translate('chat.draftSaveFailed', { detail })
}

/** The saved drafts that a text typed before they were read would have replaced. */
function keepDraftsApart(options: TalosMobileComposerDraftOptions, scope: Ref<string>) {
    const port = options.aside
    const aside = ref<string[]>([])
    /** Scopes whose saved draft has been read here: only those may be written without looking first. */
    const read = new Set<string>()
    /** Read, and about to be replaced: stored apart just before the write that replaces them. */
    const replaced = new Map<string, string[]>()

    async function loadAside(scopeId: string): Promise<string[]> {
        const stored = await port?.load(scopeId)
        if (!stored) return []
        try {
            const list: unknown = JSON.parse(stored)
            return Array.isArray(list) ? list.filter((item): item is string => typeof item === 'string') : [stored]
        } catch {
            return [stored]
        }
    }

    async function saveAside(scopeId: string, list: string[]): Promise<void> {
        await port?.save(scopeId, list.length ? JSON.stringify(list) : '')
        if (scope.value === scopeId) aside.value = list
    }

    function replace(scopeId: string, saved: string): void {
        if (saved) replaced.set(scopeId, [...(replaced.get(scopeId) ?? []), saved])
    }

    /** Throws when the saved draft cannot be read or kept: the caller must not write then. */
    async function keepWhatIsThere(scopeId: string, value: string): Promise<void> {
        if (!port) return
        if (!read.has(scopeId)) {
            const saved = await options.load(scopeId)
            read.add(scopeId)
            if (saved !== value) replace(scopeId, saved)
        }
        const leaving = replaced.get(scopeId)
        if (!leaving) return
        const list = await loadAside(scopeId)
        await saveAside(scopeId, [...list, ...leaving.filter((text) => !list.includes(text))])
        replaced.delete(scopeId)
    }

    return { aside, read, loadAside, saveAside, replace, keepWhatIsThere }
}

export function createTalosMobileComposerDraftController(
    options: TalosMobileComposerDraftOptions,
): TalosMobileComposerDraftController {
    const prompt = ref('')
    const scope = ref('new')
    const error = ref<string | null>(null)
    const volatileDrafts = new Map<string, string>()
    const debounceMs = Math.max(0, options.debounceMs ?? 250)
    const maxWaitMs = Math.max(debounceMs, options.maxWaitMs ?? 2_000)
    let initialized = false
    let persistedValue = ''
    let scopeRevision = 0
    let editRevision = 0
    let debounceTimer: ReturnType<typeof setTimeout> | null = null
    let maxWaitTimer: ReturnType<typeof setTimeout> | null = null
    let writeQueue: Promise<void> = Promise.resolve()
    const asidePort = options.aside
    const { aside, read, loadAside, saveAside, replace, keepWhatIsThere } = keepDraftsApart(options, scope)
    let reading: Promise<void> | null = null
    let touched = false

    function clearTimers(): void {
        if (debounceTimer !== null) clearTimeout(debounceTimer)
        if (maxWaitTimer !== null) clearTimeout(maxWaitTimer)
        debounceTimer = null
        maxWaitTimer = null
    }

    async function write(scopeId: string, value: string): Promise<boolean> {
        let succeeded = false
        writeQueue = writeQueue.catch(() => undefined).then(async () => {
            try {
                await keepWhatIsThere(scopeId, value)
                await options.save(scopeId, value)
                volatileDrafts.delete(scopeId)
                if (scope.value === scopeId && prompt.value === value) persistedValue = value
                error.value = null
                succeeded = true
            } catch (cause) {
                volatileDrafts.set(scopeId, value)
                error.value = actionableDraftError(cause, options.translate)
            }
        })
        await writeQueue
        return succeeded
    }

    async function flush(): Promise<boolean> {
        clearTimers()
        while (reading) await reading
        if (!initialized || prompt.value === persistedValue) return true
        return write(scope.value, normalizeComposerDraft(prompt.value))
    }

    function schedule(): void {
        if (!initialized) return
        if (debounceTimer !== null) clearTimeout(debounceTimer)
        debounceTimer = setTimeout(() => { void flush() }, debounceMs)
        if (maxWaitTimer === null) maxWaitTimer = setTimeout(() => { void flush() }, maxWaitMs)
    }

    /** The scope is left, or the screen closes, while its draft is still being read: `write` reads it first, then keeps both. */
    async function leaveUnread(): Promise<void> {
        clearTimers()
        if (!touched || prompt.value === '') return
        volatileDrafts.set(scope.value, prompt.value)
        await write(scope.value, prompt.value)
    }

    async function activateScope(scopeId: string): Promise<void> {
        const nextScope = normalizeComposerDraftScope(scopeId)
        if (initialized && nextScope === scope.value) return
        const leftUnread = reading !== null
        if (leftUnread) void leaveUnread()
        else if (initialized) await flush()
        const revision = ++scopeRevision
        const editsAtStart = editRevision
        const wasInitialized = initialized || leftUnread
        const promptAtStart = prompt.value
        touched = !wasInitialized && promptAtStart !== ''
        scope.value = nextScope
        aside.value = []
        const job = readScope(nextScope, revision, () => asidePort
            ? touched && prompt.value !== ''
            : editRevision !== editsAtStart || (!wasInitialized && promptAtStart !== ''))
        if (asidePort) {
            reading = job
            void job.then(() => { if (reading === job) reading = null })
        }
        await job
    }

    async function readScope(nextScope: string, revision: number, typed: () => boolean): Promise<void> {
        const volatile = volatileDrafts.get(nextScope)
        try {
            const loaded = volatile ?? normalizeComposerDraft(await options.load(nextScope))
            const kept = asidePort ? await loadAside(nextScope).catch(() => []) : []
            if (revision !== scopeRevision) return
            if (volatile === undefined) read.add(nextScope)
            aside.value = kept
            if (!typed()) {
                prompt.value = loaded
            } else if (asidePort && loaded !== '' && loaded !== prompt.value) {
                replace(nextScope, loaded)
                aside.value = [...kept, loaded]
            }
            persistedValue = loaded
            initialized = true
            error.value = null
            if (prompt.value !== persistedValue) schedule()
        } catch (cause) {
            if (revision !== scopeRevision) return
            initialized = true
            error.value = actionableDraftError(cause, options.translate)
        }
    }

    async function takeBack(): Promise<void> {
        if (!await flush()) return
        const scopeId = scope.value
        const list = aside.value
        const text = list[list.length - 1]
        if (text === undefined) return
        const current = prompt.value
        const swapped = [...list.slice(0, -1), ...(current ? [current] : [])]
        touched = true
        prompt.value = text
        // Both are on disk before either is replaced.
        if (!await changeAside(scopeId, [...list, ...(current ? [current] : [])])) {
            if (scope.value === scopeId && prompt.value === text) prompt.value = current
            return
        }
        if (await write(scopeId, text)) await changeAside(scopeId, swapped)
    }

    async function dropAside(): Promise<void> {
        if (await flush()) await changeAside(scope.value, aside.value.slice(0, -1))
    }

    async function changeAside(scopeId: string, list: string[]): Promise<boolean> {
        let done = false
        writeQueue = writeQueue.catch(() => undefined).then(async () => {
            try {
                await saveAside(scopeId, list)
                done = true
            } catch (cause) {
                error.value = actionableDraftError(cause, options.translate)
            }
        })
        await writeQueue
        return done
    }

    function updatePrompt(value: string): void {
        editRevision += 1
        touched = true
        prompt.value = normalizeComposerDraft(value)
        schedule()
    }

    async function clear(): Promise<boolean> {
        prompt.value = ''
        return flush()
    }

    async function dispose(): Promise<void> {
        liveDrafts.delete(liveDraft)
        scopeRevision += 1
        if (reading) await leaveUnread()
        else await flush()
        clearTimers()
    }

    const liveDraft = {
        scope,
        flush,
        restore(text: string) {
            clearTimers()
            editRevision += 1
            prompt.value = text
            persistedValue = text
            volatileDrafts.delete(scope.value)
        },
    }
    liveDrafts.add(liveDraft)

    return {
        prompt,
        scope: readonly(scope),
        error: readonly(error),
        aside: readonly(aside),
        takeBack,
        dropAside,
        activateScope,
        updatePrompt,
        flush,
        clear,
        dispose,
    }
}
