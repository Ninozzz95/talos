import { expect, it } from 'vitest'

// The intro itself is tested in tests/unit/avvio/introSubito.test.ts.
it('mounts before scheduling the offline route cache, including on initial routing failure', async () => {
    const { default: source } = await import('../../../src/main.ts?raw')
    const mount = source.indexOf(".mount('#app')")
    const schedule = source.indexOf('router.isReady().then(scheduleWarm, scheduleWarm)')
    expect(mount).toBeGreaterThan(0)
    expect(schedule).toBeGreaterThan(mount)
    expect(source).toContain('requestIdleCallback(warm, { timeout: 3_000 })')
})
