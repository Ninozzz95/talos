/**
 * ⛔ Rimettere un file della Libreria non deve mai rovinare quello che c'è.
 *
 * Scrivere sopra il file presente lo perde se la scrittura si ferma a metà. Qui
 * il disco è finto ma si comporta come quello vero: una scrittura interrotta
 * lascia mezzo file nel posto in cui stava scrivendo, e la rinomina di Android
 * PRIMA cancella la destinazione, POI rinomina.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const disco = vi.hoisted(() => ({
    file: new Map<string, string>(), pieno: false, rinominaRotta: 0, rinomine: 0,
    /** Che cosa succede altrove nel mezzo di quella rinomina: la destinazione è già cancellata. */
    nelMezzo: null as null | ((rinomina: number) => Promise<void>),
}))
/** Le righe del database: di chi è ogni percorso. */
const archivio = vi.hoisted(() => ({ righe: [] as { id: string, private_uri: string }[], rotto: false }))
vi.mock('@capacitor/filesystem', () => ({
    Directory: { Data: 'DATA' },
    Filesystem: {
        mkdir: async () => undefined,
        writeFile: async ({ path, data }: { path: string, data: string }) => {
            if (disco.pieno) {
                disco.file.set(path, data.slice(0, 2))
                throw new Error('ENOSPC')
            }
            disco.file.set(path, data)
        },
        rename: async ({ from, to }: { from: string, to: string }) => {
            const questa = disco.rinomine += 1
            disco.file.delete(to)
            await disco.nelMezzo?.(questa)
            if (questa === disco.rinominaRotta || !disco.file.has(from)) throw new Error('Unable to rename, unknown reason')
            disco.file.set(to, disco.file.get(from)!)
            disco.file.delete(from)
        },
        deleteFile: async ({ path }: { path: string }) => {
            if (!disco.file.delete(path)) throw new Error('File does not exist.')
        },
        stat: async ({ path }: { path: string }) => {
            const data = disco.file.get(path)
            if (data === undefined) throw Object.assign(new Error('File does not exist.'), { code: 'OS-PLUG-FILE-0008' })
            return { size: data.length, mtime: 0 }
        },
        readdir: async ({ path }: { path: string }) => ({
            files: [...disco.file.keys()].filter((uno) => uno.startsWith(`${path}/`)).map((uno) => ({ name: uno.slice(path.length + 1), type: 'file' })),
        }),
    },
}))
vi.mock('@/repositories/productionChatRepository', () => ({
    createProductionChatRepository: () => ({
        listVaultFileSummaries: async () => {
            if (archivio.rotto) throw new Error('database is locked')
            return archivio.righe
        },
    }),
}))

import { createAttachmentFileStore } from '@/services/attachmentFileStore'
import { talosBackupDeps } from '@/services/backupDeps'
import { talosApplyBackupRestore } from '@/services/backupImport'
import { statoDelFile } from '@/services/talosVaultCoerenza'
import { createTalosVaultService } from '@/services/talosVaultService'

const URI = 'talos-vault/files/file-1.png'
const VECCHIO = 'VkVDQ0hJTw=='
const NUOVO = 'TlVPVk8='
const RIGA = { id: 'file-1', display_name: 'a.png', private_uri: URI, size_bytes: 5, sha256: null }
const stato = () => statoDelFile(createAttachmentFileStore(), RIGA, async () => '')

/** Un ripristino vero di un file solo: passa dalla stessa porta della schermata. */
const ripristina = async () => {
    const { writeVaultBytes } = await talosBackupDeps()
    return talosApplyBackupRestore({ manifest: {}, sezioni: { vaultFiles: [{ ...RIGA, bytesBase64: NUOVO }] } } as never, {
        countExisting: async () => 0,
        findCollisions: async () => [],
        write: () => writeVaultBytes(URI, NUOVO),
    }, 'replace')
}

describe('il contenuto di un file ripristinato', () => {
    beforeEach(() => {
        disco.file = new Map([[URI, VECCHIO]])
        disco.pieno = false
        disco.rinominaRotta = 0
        disco.rinomine = 0
        disco.nelMezzo = null
        archivio.righe = [RIGA]
        archivio.rotto = false
    })

    it('FILE-01 prende il posto di quello presente e non lascia resti', async () => {
        await (await talosBackupDeps()).writeVaultBytes(URI, NUOVO)
        expect([...disco.file]).toEqual([[URI, NUOVO]])
    })

    it('FILE-02 ⛔ se la scrittura si ferma a metà resta intero quello di prima', async () => {
        disco.pieno = true
        await expect((await talosBackupDeps()).writeVaultBytes(URI, NUOVO)).rejects.toThrow('ENOSPC')
        expect([...disco.file]).toEqual([[URI, VECCHIO]])
    })

    it.each([1, 2])('FILE-03 ⛔ se si rompe la rinomina numero %i, di quel file resta sempre una copia intera, e si recupera', async (quale) => {
        disco.rinominaRotta = quale
        await expect((await talosBackupDeps()).writeVaultBytes(URI, NUOVO)).rejects.toThrow('Unable to rename')
        expect([...disco.file.values()].some((uno) => uno === VECCHIO || uno === NUOVO)).toBe(true)

        await talosBackupDeps()
        expect([...disco.file.keys()]).toEqual([URI])
        expect([VECCHIO, NUOVO]).toContain(disco.file.get(URI))
    })

    it('FILE-04 un resto di un tentativo fermato: manca il file, torna; il file c’è, il resto si toglie; mezzo resto non si usa mai', async () => {
        const altro = 'talos-vault/files/file-2.png'
        const mezzo = 'talos-vault/files/file-3.png'
        archivio.righe = [RIGA, { id: 'file-2', private_uri: altro }, { id: 'file-3', private_uri: mezzo }]
        disco.file = new Map([
            [`${URI}.ripristino`, NUOVO],
            [altro, VECCHIO], [`${altro}.ripristino`, NUOVO],
            [`${mezzo}.ripristino.parte`, 'Tl'],
        ])

        await talosBackupDeps()

        expect(Object.fromEntries(disco.file)).toEqual({ [URI]: NUOVO, [altro]: VECCHIO })
    })

    it('FILE-05 ⛔ all’avvio dell’app un file rimasto col nome provvisorio non si segna perso: torna al suo posto', async () => {
        disco.file = new Map([[`${URI}.ripristino`, NUOVO]])

        expect(await stato()).toBe('sano')
        expect([...disco.file]).toEqual([[URI, NUOVO]])

        disco.file.clear()
        expect(await stato()).toBe('assente')
    })

    it('FILE-06 all’avvio torna solo il file di quella riga: gli altri provvisori non si toccano', async () => {
        const altrui = 'talos-vault/files/di-nessuno.png.ripristino'
        disco.file = new Map([[`${URI}.ripristino`, NUOVO], [altrui, NUOVO]])

        expect(await stato()).toBe('sano')
        expect(Object.fromEntries(disco.file)).toEqual({ [URI]: NUOVO, [altrui]: NUOVO })
    })
})

describe('⛔ mentre un ripristino scrive', () => {
    beforeEach(() => {
        disco.file = new Map([[URI, VECCHIO]])
        disco.pieno = false
        disco.rinominaRotta = 0
        disco.rinomine = 0
        disco.nelMezzo = null
        archivio.righe = [RIGA]
        archivio.rotto = false
    })

    it.each([1, 2])('VIVO-01 (rinomina %i) Esporta, Anteprima e l’avvio non toccano i suoi provvisori, e un secondo ripristino è rifiutato', async (quale) => {
        let secondo: unknown = null
        disco.nelMezzo = async (rinomina) => {
            if (rinomina !== quale) return
            await talosBackupDeps()
            await stato()
            secondo = await ripristina().catch((guasto: unknown) => guasto)
        }

        await expect(ripristina()).resolves.toEqual({ vaultFiles: 1 })

        expect(secondo).toMatchObject({ code: 'TALOS_BACKUP_RESTORE_RUNNING' })
        expect([...disco.file]).toEqual([[URI, NUOVO]])
    })

    it('VIVO-02 la barra è un’altra finestra, con i suoi moduli: nemmeno lei tocca i provvisori, e non segna perso il file', async () => {
        let visto: unknown = null
        disco.nelMezzo = async (rinomina) => {
            if (rinomina !== 2) return
            vi.resetModules()
            const barra = await import('@/services/talosVaultCoerenza')
            expect(barra.statoDelFile).not.toBe(statoDelFile)
            visto = await barra.statoDelFile(createAttachmentFileStore(), RIGA, async () => '')
        }

        await expect(ripristina()).resolves.toEqual({ vaultFiles: 1 })

        expect(visto).toBe('sano')
        expect([...disco.file]).toEqual([[URI, NUOVO]])
    })

    it('VIVO-04 ⛔ il ripristino finisce fra le due misure dell’altra finestra: il file c’è, e non si segna perso', async () => {
        const deposito = createAttachmentFileStore()
        disco.file = new Map()
        const misure: string[] = []
        const barra = { ...deposito, privateSize: async (uri: string) => {
            misure.push(uri)
            const misura = await deposito.privateSize(uri)
            if (uri !== URI) disco.file.set(URI, NUOVO)
            return misura
        } }

        await expect(statoDelFile(barra, RIGA, async () => '')).resolves.toBe('sano')
        expect(misure).toEqual([URI, `${URI}.ripristino`, URI])

        disco.file = new Map()
        await expect(stato()).resolves.toBe('assente')
    })

    describe('la serratura la tiene un’altra finestra', () => {
        let tenuta = true
        beforeEach(() => {
            tenuta = true
            vi.useFakeTimers()
            vi.stubGlobal('navigator', { locks: {
                request: async (_nome: string, scelte: { ifAvailable?: boolean }, gesto: (presa: unknown) => Promise<unknown>) => {
                    if (tenuta && !scelte.ifAvailable) return new Promise(() => undefined)
                    return gesto(tenuta ? null : {})
                },
            } })
        })
        afterEach(() => {
            vi.useRealTimers()
            vi.unstubAllGlobals()
        })

        it('VIVO-05 ⛔ se non la lascia, il ripristino lo dice invece di aspettare in silenzio, e non scrive niente', async () => {
            const esito = ripristina().catch((guasto: unknown) => guasto)
            await vi.advanceTimersByTimeAsync(10_000)

            await expect(Promise.race([esito, Promise.resolve('ancora in attesa')]))
                .resolves.toMatchObject({ code: 'TALOS_BACKUP_RESTORE_RUNNING' })
            expect([...disco.file]).toEqual([[URI, VECCHIO]])
        })

        it('VIVO-06 se la lascia poco dopo, il ripristino parte da solo', async () => {
            const esito = ripristina()
            await vi.advanceTimersByTimeAsync(500)
            tenuta = false
            await vi.advanceTimersByTimeAsync(1_000)

            await expect(esito).resolves.toEqual({ vaultFiles: 1 })
            expect([...disco.file]).toEqual([[URI, NUOVO]])
        })
    })

    it('VIVO-03 fallito il primo, il blocco è tolto: il secondo riesce, e i resti si recuperano', async () => {
        disco.rinominaRotta = 2
        await expect(ripristina()).rejects.toMatchObject({ code: 'TALOS_BACKUP_WRITE_FAILED', section: 'vaultFiles' })
        await talosBackupDeps()
        expect([...disco.file.keys()]).toEqual([URI])

        await expect(ripristina()).resolves.toEqual({ vaultFiles: 1 })
        expect([...disco.file]).toEqual([[URI, NUOVO]])
    })
})

describe('⛔ un file tolto dalla persona non torna', () => {
    beforeEach(() => {
        disco.rinominaRotta = 0
        disco.nelMezzo = null
        archivio.righe = [RIGA]
        archivio.rotto = false
    })

    it.each([
        ['il file e i suoi resti', [URI, `${URI}.ripristino`, `${URI}.ripristino.parte`]],
        ['solo i resti', [`${URI}.ripristino`, `${URI}.ripristino.parte`]],
    ])('TOLTO-01 %s: dopo «Elimina» non resta niente, e niente ricompare', async (_che, nomi) => {
        disco.file = new Map(nomi.map((nome) => [nome, NUOVO]))
        const servizio = createTalosVaultService({
            repository: {
                getVaultFile: async () => archivio.righe[0] ?? null,
                deleteVaultFile: async () => { archivio.righe = [] },
            },
            fileStore: createAttachmentFileStore(),
            analysisClient: {},
        } as never)

        // Il file principale può mancare già: Android lo dice con un errore, come oggi.
        await servizio.deleteFile('file-1').catch(() => undefined)
        expect([...disco.file.keys()]).toEqual([])

        await talosBackupDeps()
        expect([...disco.file.keys()]).toEqual([])
    })

    it('TOLTO-02 un resto di un file che nessuna riga possiede non riprende il suo nome', async () => {
        archivio.righe = []
        disco.file = new Map([[`${URI}.ripristino`, NUOVO]])

        await talosBackupDeps()

        expect(disco.file.has(URI)).toBe(false)
    })

    it('TOLTO-03 se il database non si legge non si sa di chi sono: non si tocca niente', async () => {
        archivio.rotto = true
        const resti: [string, string][] = [[`${URI}.ripristino`, NUOVO], ['talos-vault/files/b.png.ripristino.parte', 'Tl']]
        disco.file = new Map(resti)

        await talosBackupDeps()

        expect([...disco.file]).toEqual(resti)
    })
})
