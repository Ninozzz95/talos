import type { TalosMobileProviderId } from '@/components/chat/mobileChatTypes'

export interface TalosMobileManualModel {
    id: string
    provider: TalosMobileProviderId
    model: string
    display_name: string
    input_modalities: string[]
    output_modalities: string[]
    supported_parameters: string[]
}

export interface TalosMobileModelOverride {
    display_name?: string
    show_in_composer?: boolean
}

export interface TalosMobileProviderRuntimeOptions {
    timeout_seconds: number
}

export interface TalosMobileModelProbeRecord {
    profile_id: string
    provider: TalosMobileProviderId
    model: string
    ok: boolean
    checked_at: string
    latency_ms: number
    message: string
}

export interface TalosMobileModelLabPreferences {
    schema_version: 1
    manual_models: TalosMobileManualModel[]
    model_overrides: Record<string, TalosMobileModelOverride>
    provider_runtime: Partial<Record<TalosMobileProviderId, TalosMobileProviderRuntimeOptions>>
    probe_results: Record<string, TalosMobileModelProbeRecord>
}

export const TALOS_DEFAULT_MODEL_LAB_PREFERENCES: TalosMobileModelLabPreferences = Object.freeze({
    schema_version: 1,
    manual_models: Object.freeze([]) as unknown as TalosMobileManualModel[],
    model_overrides: Object.freeze({}),
    provider_runtime: Object.freeze({}),
    probe_results: Object.freeze({}),
})

// A record, so the compiler refuses a provider of the chat missing here: without its row, saving a probe of its models fails.
const PROVIDERS: Record<TalosMobileProviderId, true> = {
    anthropic: true,
    chatgpt: true,
    deepseek: true,
    gemini: true,
    local: true,
    ollama: true,
    openai: true,
    openrouter: true,
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function hasExactKeys(
    value: Record<string, unknown>,
    required: readonly string[],
    optional: readonly string[] = [],
): boolean {
    const keys = Object.keys(value)
    const allowed = new Set([...required, ...optional])
    return required.every((key) => Object.hasOwn(value, key))
        && keys.every((key) => allowed.has(key))
}

function boundedString(value: unknown, maximum: number): value is string {
    return typeof value === 'string' && value.length > 0 && value.length <= maximum
}

/** A row whose provider may belong to a newer TALOS: same checks, only the name is open. */
type AnyProvider<Row> = Omit<Row, 'provider'> & { provider: string }

/**
 * Well-formed rows of a provider this version does not know. The app never sees them (its types stay closed): the
 * settings store holds them aside and writes them back, so an older version does not erase what a newer one saved.
 */
export interface TalosModelLabUnknownProviderRows {
    manual_models: AnyProvider<TalosMobileManualModel>[]
    provider_runtime: Record<string, TalosMobileProviderRuntimeOptions>
    probe_results: Record<string, AnyProvider<TalosMobileModelProbeRecord>>
}

const MAX_MANUAL_MODELS = 100
const MAX_PROFILE_ROWS = 500
const MAX_RUNTIME_ROWS = 64

function isKnownProvider(value: string): value is TalosMobileProviderId {
    return typeof value === 'string' && Object.hasOwn(PROVIDERS, value)
}

function hasKnownProvider<Row extends { provider: string }>(row: Row): row is Row & { provider: TalosMobileProviderId } {
    return isKnownProvider(row.provider)
}

function providerName(value: unknown): value is string {
    return typeof value === 'string' && /^[a-z][a-z0-9._-]{0,63}$/u.test(value)
}

function stringList(value: unknown, maximumItems: number, maximumLength: number): value is string[] {
    return Array.isArray(value)
        && value.length <= maximumItems
        && value.every((item) => boundedString(item, maximumLength))
        && new Set(value).size === value.length
}

function parseManualModel(value: unknown): AnyProvider<TalosMobileManualModel> | null {
    if (!isRecord(value) || !hasExactKeys(value, [
        'id',
        'provider',
        'model',
        'display_name',
        'input_modalities',
        'output_modalities',
        'supported_parameters',
    ])) return null
    if (
        !boundedString(value.id, 128)
        || !providerName(value.provider)
        || !boundedString(value.model, 512)
        || !boundedString(value.display_name, 255)
        || !stringList(value.input_modalities, 16, 64)
        || !stringList(value.output_modalities, 16, 64)
        || !stringList(value.supported_parameters, 64, 96)
    ) return null
    return {
        id: value.id,
        provider: value.provider,
        model: value.model,
        display_name: value.display_name,
        input_modalities: [...value.input_modalities],
        output_modalities: [...value.output_modalities],
        supported_parameters: [...value.supported_parameters],
    }
}

function parseOverride(profileId: string, candidate: unknown): TalosMobileModelOverride | null {
    if (!boundedString(profileId, 512) || !isRecord(candidate)) return null
    if (!hasExactKeys(candidate, [], ['display_name', 'show_in_composer'])) return null
    if (Object.keys(candidate).length === 0) return null
    if (candidate.display_name !== undefined && !boundedString(candidate.display_name, 255)) return null
    if (candidate.show_in_composer !== undefined && typeof candidate.show_in_composer !== 'boolean') return null
    return {
        ...(candidate.display_name !== undefined ? { display_name: candidate.display_name } : {}),
        ...(candidate.show_in_composer !== undefined ? { show_in_composer: candidate.show_in_composer } : {}),
    }
}

function parseProviderRuntime(provider: string, candidate: unknown): TalosMobileProviderRuntimeOptions | null {
    if (!providerName(provider) || !isRecord(candidate) || !hasExactKeys(candidate, ['timeout_seconds'])) return null
    if (
        typeof candidate.timeout_seconds !== 'number'
        || !Number.isInteger(candidate.timeout_seconds)
        || candidate.timeout_seconds < 5
        || candidate.timeout_seconds > 300
    ) return null
    return { timeout_seconds: candidate.timeout_seconds }
}

function parseProbeResult(profileId: string, candidate: unknown): AnyProvider<TalosMobileModelProbeRecord> | null {
    if (!boundedString(profileId, 512) || !isRecord(candidate) || !hasExactKeys(candidate, [
        'profile_id',
        'provider',
        'model',
        'ok',
        'checked_at',
        'latency_ms',
        'message',
    ])) return null
    if (
        candidate.profile_id !== profileId
        || !providerName(candidate.provider)
        || !boundedString(candidate.model, 512)
        || typeof candidate.ok !== 'boolean'
        || !boundedString(candidate.checked_at, 64)
        || !Number.isFinite(Date.parse(candidate.checked_at))
        || typeof candidate.latency_ms !== 'number'
        || !Number.isInteger(candidate.latency_ms)
        || candidate.latency_ms < 0
        || candidate.latency_ms > 300_000
        || !boundedString(candidate.message, 500)
    ) return null
    return {
        profile_id: profileId,
        provider: candidate.provider,
        model: candidate.model,
        ok: candidate.ok,
        checked_at: candidate.checked_at,
        latency_ms: candidate.latency_ms,
        message: candidate.message,
    }
}

/** The rows of a table that pass their own check; a bad one, or one past the cap, is left out by itself. */
function readTable<Row>(
    table: Record<string, unknown>,
    maximum: number,
    parse: (key: string, candidate: unknown) => Row | null,
): [string, Row][] {
    return Object.entries(table).slice(0, maximum).flatMap(([key, candidate]) => {
        const row = parse(key, candidate)
        return row === null ? [] : [[key, row] as [string, Row]]
    })
}

function firstById<Row extends { id: string }>(rows: readonly Row[]): Row[] {
    const seen = new Set<string>()
    return rows.filter((row) => !seen.has(row.id) && seen.add(row.id))
}

interface ModelLabReading {
    preferences: TalosMobileModelLabPreferences
    unknown: TalosModelLabUnknownProviderRows
    /** Every row that was there is in `preferences`. */
    complete: boolean
}

/** Null when the archive as a whole is not this schema; otherwise row by row. */
function readModelLab(value: unknown): ModelLabReading | null {
    if (!isRecord(value) || !hasExactKeys(value, [
        'schema_version',
        'manual_models',
        'model_overrides',
        'provider_runtime',
        'probe_results',
    ]) || value.schema_version !== 1 || !Array.isArray(value.manual_models)
        || !isRecord(value.model_overrides) || !isRecord(value.provider_runtime) || !isRecord(value.probe_results)
    ) return null

    const manual = value.manual_models.slice(0, MAX_MANUAL_MODELS).map(parseManualModel).filter((row) => row !== null)
    const overrides = readTable(value.model_overrides, MAX_PROFILE_ROWS, parseOverride)
    const runtime = readTable(value.provider_runtime, MAX_RUNTIME_ROWS, parseProviderRuntime)
    const probes = readTable(value.probe_results, MAX_PROFILE_ROWS, parseProbeResult)

    const preferences: TalosMobileModelLabPreferences = {
        schema_version: 1,
        manual_models: firstById(manual.filter(hasKnownProvider)),
        model_overrides: Object.fromEntries(overrides),
        provider_runtime: Object.fromEntries(runtime.filter(([provider]) => isKnownProvider(provider))),
        probe_results: Object.fromEntries(probes.flatMap(([key, row]) => (hasKnownProvider(row) ? [[key, row]] : []))),
    }
    return {
        preferences,
        unknown: {
            manual_models: firstById(manual.filter((row) => !hasKnownProvider(row))),
            provider_runtime: Object.fromEntries(runtime.filter(([provider]) => !isKnownProvider(provider))),
            probe_results: Object.fromEntries(probes.filter(([, row]) => !hasKnownProvider(row))),
        },
        complete: preferences.manual_models.length === value.manual_models.length
            && (['model_overrides', 'provider_runtime', 'probe_results'] as const).every((table) =>
                Object.keys(preferences[table]).length === Object.keys(value[table] as object).length),
    }
}

/** What is stored, row by row: a row that is wrong or of an unknown provider never takes the good ones with it. */
export function parseTalosMobileModelLabPreferences(value: unknown): TalosMobileModelLabPreferences {
    return readModelLab(value)?.preferences ?? TALOS_DEFAULT_MODEL_LAB_PREFERENCES
}

/** What the user is changing now, all or nothing: null, so the refusal is said instead of dropping the row in silence. */
export function parseTalosMobileModelLabEdit(value: unknown): TalosMobileModelLabPreferences | null {
    const reading = readModelLab(value)
    return reading?.complete ? reading.preferences : null
}

/** From the raw settings document, the rows to hold aside until the next save. */
export function talosModelLabUnknownRows(raw: string | null): TalosModelLabUnknownProviderRows | null {
    try {
        return readModelLab((JSON.parse(raw ?? 'null') as Record<string, unknown> | null)?.model_lab)?.unknown ?? null
    } catch {
        return null
    }
}

/** What goes to disk: the user's rows first, then the ones held aside, inside the same caps. */
export function talosModelLabForDisk(
    preferences: TalosMobileModelLabPreferences,
    unknown: TalosModelLabUnknownProviderRows | null,
): unknown {
    if (!unknown) return preferences
    const table = (known: object, aside: object, maximum: number) => Object.fromEntries([
        ...Object.entries(known),
        ...Object.entries(aside).filter(([key]) => !Object.hasOwn(known, key)),
    ].slice(0, maximum))
    return {
        ...preferences,
        manual_models: firstById([...preferences.manual_models, ...unknown.manual_models]).slice(0, MAX_MANUAL_MODELS),
        provider_runtime: table(preferences.provider_runtime, unknown.provider_runtime, MAX_RUNTIME_ROWS),
        probe_results: table(preferences.probe_results, unknown.probe_results, MAX_PROFILE_ROWS),
    }
}
