import { describe, expect, it, vi } from 'vitest'
import { codiceRecente } from '@/components/shell/righeRiprendi'

const ponte = vi.hoisted(() => ({ acceso: vi.fn(), disponibile: vi.fn(), elenco: vi.fn(), ultima: vi.fn() }))
vi.mock('@/lib/harness/terminalePonte', () => ({ talosR4Acceso: ponte.acceso, talosR4Disponibile: ponte.disponibile }))
vi.mock('@/lib/harness/r4/ultimaSessioneAperta', () => ({ leggiSessioneAperta: ponte.ultima }))
vi.mock('@/lib/harness/r4/clienteR4', () => ({ talosClienteR4: () => ({}) }))
vi.mock('@/lib/harness/r4/elencoSessioniR4', () => ({ leggiSessioniR4: ponte.elenco }))

describe('B05 · Codice alla prima apertura', () => {
    it('never starts an idle engine or contacts the remembered PC to populate the summary', async () => {
        ponte.disponibile.mockResolvedValue(true)
        ponte.acceso.mockResolvedValue(false)
        ponte.ultima.mockResolvedValue({ id: 'uguale', dove: 'pc-1' })
        expect(await codiceRecente()).toMatchObject([{ kind: 'computer', pending: false }])
        expect(ponte.elenco).not.toHaveBeenCalled()
    })
    it('shows a live local request once, with its own destination, distinct from the PC', async () => {
        ponte.disponibile.mockResolvedValue(true)
        ponte.acceso.mockResolvedValue(true)
        ponte.ultima.mockResolvedValue({ id: 'uguale', dove: 'pc-1' })
        ponte.elenco.mockResolvedValue([{ id: 'uguale', title: 'Telefono', stato: { inAttesaApprovazione: true } }])
        const rows = await codiceRecente()
        expect(rows.filter(x => x.pending)).toMatchObject([{ kind: 'codice-r4', id: 'uguale' }])
        expect(rows.map(r => r.kind)).toContain('computer')
    })
})
