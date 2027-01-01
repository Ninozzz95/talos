// @vitest-environment jsdom

import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import TalosMobileBrowserActivity from '@/components/chat/TalosMobileBrowserActivity.vue'
import type { TalosMobileBrowserActivityView } from '@/components/chat/mobileChatTypes'
import { TALOS_IT_COMPUTER_BROWSER } from '@/i18n/locales/computerBrowser.it'

const activity: TalosMobileBrowserActivityView = {
    id: 'tool-1',
    operation: 'snapshot',
    status: 'succeeded',
    occurred_at: '2026-07-22T12:00:00.000Z',
    failure_code: null,
    evidence: {
        contract: 'talos.mobile.browser.evidence.v1',
        source: 'trusted_node',
        activity: {
            id: 'activity-1', operation: 'snapshot', status: 'succeeded', label: 'Page structure captured',
            run_id: 'run-1', browser_session_id: 'browser-1', artifact_ids: [],
            occurred_at: '2026-07-22T12:00:00.000Z',
        },
        artifacts: [],
        snapshot: {
            untrusted: true, format: 'aria', url: 'https://example.com/', title: 'Example',
            text_digest: 'digest', truncated: false,
            nodes: [{ role: 'button', name: 'Accept cookies', ref: 'e1', visible: true }],
        },
        retry: null,
    },
}

describe('TalosMobileBrowserActivity', () => {
    it('shows sanitized browser status while raw snapshot evidence stays collapsed and dev-only', async () => {
        const production = mount(TalosMobileBrowserActivity, {
            props: { activities: [activity], showUntrustedEvidence: false },
        })
        const toggle = production.get('[data-testid="browser-activity-toggle"]')
        expect(toggle.attributes('aria-expanded')).toBe('true')
        expect(production.get('ol').attributes('style') ?? '').not.toContain('display: none')
        expect(production.get('.browser-step > span').text()).toBe('Page structure capture')
        expect(production.get('.browser-state').text()).toBe('succeeded')
        expect(production.text()).not.toContain('Accept cookies')
        expect(production.find('[data-testid="talos-mobile-browser-raw-trigger"]').exists()).toBe(false)

        const development = mount(TalosMobileBrowserActivity, {
            props: { activities: [activity], showUntrustedEvidence: true },
        })
        const trigger = development.get('[data-testid="talos-mobile-browser-raw-trigger"]')
        expect(trigger.attributes('aria-expanded')).toBe('false')
        await trigger.trigger('click')
        expect(trigger.attributes('aria-expanded')).toBe('true')
        expect(development.text()).toContain('Accept cookies')
    })

    it('renders malformed persisted evidence as a controlled recovery state', () => {
        const wrapper = mount(TalosMobileBrowserActivity, {
            props: {
                activities: [{ ...activity, id: 'invalid', evidence: null, failure_code: 'TALOS_BROWSER_EVIDENCE_INVALID' }],
                showUntrustedEvidence: false,
            },
        })
        expect(wrapper.get('[role="alert"]').text()).toBe('TALOS could not verify this browser activity. Ask TALOS to try again.')
        expect(TALOS_IT_COMPUTER_BROWSER.browser.unverifiedActivity)
            .toBe('TALOS non ha potuto verificare questa attività del browser. Chiedi a TALOS di riprovare.')
    })

    // Why the alert does not say «try again from the current frame»: the activity it speaks of has no frame, and no command retries it.
    it('never offers a frame or a command for the activity it could not verify', async () => {
        const invalid = { ...activity, id: 'invalid', evidence: null, failure_code: 'TALOS_BROWSER_EVIDENCE_INVALID' }
        const shot = {
            ...activity, id: 'shot', operation: 'screenshot',
            evidence: {
                ...activity.evidence!,
                snapshot: null,
                artifacts: [{
                    id: 'f1', type: 'screenshot', media_type: 'image/png', preview_uri: 'data:image/png;base64,AAAA',
                    sha256: 'a'.repeat(64), width: 1280, height: 800, source_url: 'https://example.com/', created_at: activity.occurred_at,
                }],
            },
        } as TalosMobileBrowserActivityView
        const frames = '[data-testid^="browser-evidence-open-"]'
        const alone = mount(TalosMobileBrowserActivity, { props: { activities: [invalid], showUntrustedEvidence: false } })
        const mixed = mount(TalosMobileBrowserActivity, { props: { activities: [shot, invalid], showUntrustedEvidence: false } })
        // The frames load on their own: once the mixed list shows its one, the lone notice had the same time to show any.
        await vi.waitFor(() => expect(mixed.findAll(frames).map((frame) => frame.attributes('data-testid'))).toEqual(['browser-evidence-open-f1']))
        expect(mixed.get('[role="alert"]').find('button').exists()).toBe(false)
        expect(alone.find('[role="alert"]').exists()).toBe(true)
        expect(alone.find(frames).exists()).toBe(false)
        expect(alone.find('button').exists()).toBe(false)
    })
})
