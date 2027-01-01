import { inject, onScopeDispose, provide, shallowRef, watch, type InjectionKey } from 'vue'
import { talosIsEphemeralSessionId } from '@/lib/chat/ephemeralSession'

export type TemporaryExitTarget =
    | { kind: 'new' | 'normal' }
    | { kind: 'open'; id: string; title: string }

/** `stayed`: the person did not leave, or could not be asked. Exactly one of the two callbacks runs. */
type RequestExit = (target: TemporaryExitTarget, run: () => void, stayed?: () => void) => void
type DraftReader = () => boolean
export const TALOS_TEMPORARY_EXIT: InjectionKey<RequestExit> = Symbol('talos-temporary-exit')
const registerDraft: InjectionKey<(read: DraftReader) => () => void> = Symbol('talos-temporary-draft')

export interface TemporaryExit {
    readonly target: TemporaryExitTarget
    readonly messages: boolean
    readonly draft: boolean
}

/** Read the mounted composer's current state, including edits still inside its debounce window. */
export function useTalosTemporaryDraft(read: DraftReader): void {
    const register = inject(registerDraft, null)
    if (register) onScopeDispose(register(read))
}

export function useTalosTemporaryExit(optional: true): RequestExit | null
export function useTalosTemporaryExit(): RequestExit
export function useTalosTemporaryExit(optional = false): RequestExit | null {
    const request = inject(TALOS_TEMPORARY_EXIT, null)
    return request || optional ? request : (_target, run) => run()
}

let shell: { readonly requestExit: RequestExit, readonly blocked: () => boolean } | null = null

/** The same question the buttons ask, for code that is not a component. False: the person stays, or cannot be asked now. */
export const talosAskTemporaryExit = (target: TemporaryExitTarget): Promise<boolean> => new Promise((answer) => {
    if (shell) shell.requestExit(target, () => answer(true), () => answer(false))
    else answer(false)
})

/** The PIN screen covers the app: whatever opens behind it is not on show yet. */
export const talosShellLocked = (): boolean => shell?.blocked() ?? false

/** One decision for this shell. It owns neither a draft nor a session change. */
export function provideTalosTemporaryExit(source: {
    activeId: () => string | null
    hasMessages: () => boolean
    blocked: () => boolean
    route: () => string
}) {
    const pending = shallowRef<TemporaryExit | null>(null)
    let draftReader: DraftReader | undefined
    let proceed: (() => void) | undefined
    let remain: (() => void) | undefined
    provide(registerDraft, read => {
        draftReader = read
        return () => {
            if (draftReader !== read) return
            // The composer leaves the screen, the text does not: what it held still counts for that chat.
            const id = source.activeId()
            const draft = read()
            draftReader = () => draft && source.activeId() === id
        }
    })

    function stay(): void {
        const stayed = remain
        pending.value = null
        proceed = undefined
        remain = undefined
        stayed?.()
    }

    // Drop stale actions on a route change, a new active chat, or a relock, even in the same tick.
    watch([source.activeId, source.route, source.blocked], stay, { flush: 'sync' })
    onScopeDispose(stay)

    const requestExit: RequestExit = (target, run, stayed) => {
        if (pending.value || source.blocked()) {
            stayed?.()
            return
        }
        const id = source.activeId()
        if (!id || !talosIsEphemeralSessionId(id) || (target.kind === 'open' && target.id === id)) {
            run()
            return
        }
        const messages = source.hasMessages()
        const draft = draftReader?.() ?? false
        if (!messages && !draft) {
            run()
            return
        }
        proceed = run
        remain = stayed
        pending.value = { target, messages, draft }
    }
    function leave(): void {
        const run = proceed
        if (!source.blocked()) remain = undefined
        stay()
        if (!source.blocked()) run?.()
    }
    provide(TALOS_TEMPORARY_EXIT, requestExit)
    const mine = shell = { requestExit, blocked: source.blocked }
    onScopeDispose(() => { if (shell === mine) shell = null })
    return { pending, stay, leave, requestExit }
}
