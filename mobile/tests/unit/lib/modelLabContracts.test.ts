import { describe, expect, it } from 'vitest'
import {
    TALOS_DEFAULT_MODEL_LAB_PREFERENCES,
    parseTalosMobileModelLabEdit,
    parseTalosMobileModelLabPreferences,
    talosModelLabForDisk,
    talosModelLabUnknownRows,
} from '@/lib/modelLabContracts'
import { TALOS_MOBILE_PROVIDERS } from '@/lib/mobileProviders'

const valid = {
    schema_version: 1,
    manual_models: [{
        id: 'manual-1',
        provider: 'openai',
        model: 'local/reasoner',
        display_name: 'Local Reasoner',
        input_modalities: ['text'],
        output_modalities: ['text'],
        supported_parameters: ['reasoning_effort', 'tools'],
    }],
    model_overrides: {
        'openai:gpt-live': { display_name: 'Primary GPT', show_in_composer: false },
    },
    provider_runtime: {
        openai: { timeout_seconds: 45 },
        ollama: { timeout_seconds: 120 },
    },
    probe_results: {
        'openai:gpt-live': {
            profile_id: 'openai:gpt-live',
            provider: 'openai',
            model: 'gpt-live',
            ok: true,
            checked_at: '2026-07-22T12:30:00.000Z',
            latency_ms: 412,
            message: 'Completion probe passed.',
        },
    },
}

describe('modelLabContracts', () => {
    it('accepts the exact versioned model-lab preference contract', () => {
        expect(parseTalosMobileModelLabPreferences(valid)).toEqual(valid)
    })

    it.each([
        null,
        [],
        { ...valid, schema_version: 2 },
        { ...valid, rogue: true },
        { ...valid, api_key: 'must-never-persist' },
        { ...valid, manual_models: {} },
        { ...valid, model_overrides: null },
        { ...valid, provider_runtime: [] },
        { ...valid, probe_results: 'broken' },
    ])('fails an archive of another shape closed as a whole', (candidate) => {
        expect(parseTalosMobileModelLabPreferences(candidate))
            .toBe(TALOS_DEFAULT_MODEL_LAB_PREFERENCES)
        expect(parseTalosMobileModelLabEdit(candidate)).toBeNull()
        expect(talosModelLabUnknownRows(JSON.stringify({ model_lab: candidate }))).toBeNull()
    })

    const manual = valid.manual_models[0]
    const probe = valid.probe_results['openai:gpt-live']
    const future = {
        manual_models: [{ ...manual, id: 'manual-future', provider: 'newco', model: 'm1' }],
        provider_runtime: { newco: { timeout_seconds: 60 } },
        probe_results: { 'newco:m1': { ...probe, profile_id: 'newco:m1', provider: 'newco', model: 'm1' } },
    }
    const withFuture = {
        ...valid,
        manual_models: [...future.manual_models, ...valid.manual_models],
        provider_runtime: { ...future.provider_runtime, ...valid.provider_runtime },
        probe_results: { ...future.probe_results, ...valid.probe_results },
    }

    it.each([
        ['a manual model with a secret', { manual_models: [{ ...manual, id: 'bad', secret: 'leak' }, manual] }],
        ['a manual model over its length', { manual_models: [{ ...manual, id: 'bad', display_name: 'x'.repeat(256) }, manual] }],
        ['a manual model that is not a record', { manual_models: [null, manual] }],
        ['a provider name that is not a name', { manual_models: [{ ...manual, id: 'bad', provider: 'New Co!' }, manual] }],
        ['a duplicated id: the first stays', { manual_models: [manual, { ...manual, model: 'second' }] }],
        ['a timeout under the limit', { provider_runtime: { ...valid.provider_runtime, gemini: { timeout_seconds: 4 } } }],
        ['a timeout over the limit', { provider_runtime: { ...valid.provider_runtime, gemini: { timeout_seconds: 301 } } }],
        ['a probe without a date', { probe_results: { x: { ...probe, profile_id: 'x', checked_at: 'not-a-date' }, ...valid.probe_results } }],
        ['a probe over its length', { probe_results: { x: { ...probe, profile_id: 'x', message: 'x'.repeat(501) }, ...valid.probe_results } }],
        ['a probe under another key', { probe_results: { x: probe, ...valid.probe_results } }],
        ['an override of the wrong type', { model_overrides: { x: { show_in_composer: 'yes' }, ...valid.model_overrides } }],
    ])('leaves out only %s and keeps every other row', (_name, change) => {
        const candidate = { ...valid, ...change }
        expect(parseTalosMobileModelLabPreferences(candidate)).toEqual(valid)
        // Not a row of a newer version: it is not held aside either, so nothing secret-shaped survives the next save.
        expect(talosModelLabUnknownRows(JSON.stringify({ model_lab: candidate })))
            .toEqual({ manual_models: [], provider_runtime: {}, probe_results: {} })
        // The same row, when it is the user's own change, is refused out loud.
        expect(parseTalosMobileModelLabEdit(candidate)).toBeNull()
    })

    // Every provider of the chat is one the preferences can name: a probe of the ChatGPT plan or of a phone model was refused.
    it.each(TALOS_MOBILE_PROVIDERS.map((provider) => provider.id))('accepts the probe of a model of %s', (provider) => {
        const id = `${provider}:m`
        const edit = {
            ...valid,
            probe_results: { [id]: { ...valid.probe_results['openai:gpt-live'], profile_id: id, provider, model: 'm' } },
        }
        expect(parseTalosMobileModelLabEdit(edit)).toEqual(edit)
    })

    it('does not use the rows of an unknown provider and gives them back for the disk', () => {
        const preferences = parseTalosMobileModelLabPreferences(withFuture)
        expect(preferences).toEqual(valid)
        const aside = talosModelLabUnknownRows(JSON.stringify({ model_lab: withFuture }))
        expect(aside).toEqual(future)
        expect(talosModelLabForDisk(preferences, aside)).toEqual({
            ...withFuture,
            manual_models: [...valid.manual_models, ...future.manual_models],
        })
        expect(talosModelLabForDisk(preferences, null)).toBe(preferences)
        expect(parseTalosMobileModelLabEdit(withFuture)).toBeNull()
        expect(parseTalosMobileModelLabEdit(valid)).toEqual(valid)
    })

    it('never goes past the caps, read or written, and the known rows come first', () => {
        const full = Array.from({ length: 101 }, (_, index) => ({ ...manual, id: `manual-${index}` }))
        const read = parseTalosMobileModelLabPreferences({ ...valid, manual_models: full })
        expect(read.manual_models).toEqual(full.slice(0, 100))
        expect(parseTalosMobileModelLabEdit({ ...valid, manual_models: full })).toBeNull()
        expect(talosModelLabForDisk(read, { ...future })).toMatchObject({ manual_models: full.slice(0, 100) })

        const probes = Object.fromEntries(Array.from({ length: 501 }, (_, index) =>
            [`openai:${index}`, { ...probe, profile_id: `openai:${index}` }]))
        expect(Object.keys(parseTalosMobileModelLabPreferences({ ...valid, probe_results: probes }).probe_results)).toHaveLength(500)
    })

    it.each([null, '{bad', 'null', '{}', '[]'])('holds nothing aside from an unreadable document (%s)', (raw) => {
        expect(talosModelLabUnknownRows(raw)).toBeNull()
    })
})
