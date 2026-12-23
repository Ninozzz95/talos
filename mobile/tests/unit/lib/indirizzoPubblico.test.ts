import { describe, expect, it } from 'vitest'
import { talosIndirizzoDiReteBloccato } from '@/lib/network/indirizzoPubblico'
import { indirizzoNonPubblico } from '@/lib/search/webTools'

/**
 * 0.1.56: il controllo unico degli indirizzi (audit riga 45). Mette in fila i due classificatori che c'erano, senza scriverne un
 * terzo: `talosClassifyProviderEndpoint` per forma, schema e credenziali, `indirizzoNonPubblico` per la rete locale.
 */
describe('0.1.56 talosIndirizzoDiReteBloccato', () => {
    it.each([
        ['', 'invalid'],
        ['non un indirizzo', 'invalid'],
        ['file:///etc/hosts', 'scheme'],
        ['content://ai.talos.files/x', 'scheme'],
        ['https://user@example.org/', 'credentials'],
        ['https://:pw@example.org/', 'credentials'],
        ['http://localhost/', 'hostname'],
        ['http://stampante.local/', 'hostname'],
        ['http://intranet/', 'hostname'],
        ['http://10.0.0.1/', 'address'],
        ['http://100.64.0.1/', 'address'],
        ['http://169.254.169.254/', 'address'],
        ['http://[fd00::1]/', 'address'],
        ['http://[::ffff:127.0.0.1]/', 'address'],
        ['http://0x7f000001/', 'address'],
        ['http://2130706433/', 'address'],
    ])('IND-56-01 %s → %s', (indirizzo, motivo) => {
        expect(talosIndirizzoDiReteBloccato(indirizzo)).toBe(`TALOS_WEB_URL_BLOCKED:${motivo}`)
    })

    it('IND-56-02 AL CONTRARIO: il web pubblico passa, in http e in https', () => {
        for (const indirizzo of ['https://example.org/a', 'http://example.org/a', 'https://8.8.8.8/', 'https://[2606:4700::1111]/']) {
            expect(talosIndirizzoDiReteBloccato(indirizzo)).toBeNull()
        }
    })

    it('IND-56-03 l origine permessa dalla persona: la rete di casa sì, ma solo quella origine e con la regola del chiaro', () => {
        const permessoDallaPersona = 'http://192.168.1.20:8080'
        expect(talosIndirizzoDiReteBloccato('http://192.168.1.20:8080/search?q=x', { permessoDallaPersona })).toBeNull()
        expect(talosIndirizzoDiReteBloccato('http://192.168.1.20:9090/', { permessoDallaPersona })).toBe('TALOS_WEB_URL_BLOCKED:address')
        expect(talosIndirizzoDiReteBloccato('https://192.168.1.20:8080/', { permessoDallaPersona })).toBe('TALOS_WEB_URL_BLOCKED:address')
        expect(talosIndirizzoDiReteBloccato('http://u:p@192.168.1.20:8080/', { permessoDallaPersona })).toBe('TALOS_WEB_URL_BLOCKED:credentials')
        expect(talosIndirizzoDiReteBloccato('http://searx.example.org/x', { permessoDallaPersona: 'http://searx.example.org' }))
            .toBe('TALOS_WEB_URL_BLOCKED:cleartext')
    })

    it('IND-56-04 il nome di prima resta importabile da webTools ed è la stessa funzione', async () => {
        const modulo = await import('@/lib/network/indirizzoPubblico')
        expect(indirizzoNonPubblico).toBe(modulo.indirizzoNonPubblico)
    })
})
