import { Filesystem, Directory } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'
import { newTalosMobileId } from '@/lib/mobileIds'
import { nativoFileRemoti } from '@/services/nativeFileRemoti'

/**
 * Hand a Library file to whatever app on the phone can open it.
 *
 * Owner 2026-07-26: tapping an xlsx in the Library did nothing. It could not do
 * anything — the in-app viewer renders TEXT, and a spreadsheet is not text.
 * TALOS is not going to grow a Word renderer, and pretending otherwise would be
 * the worst of both worlds: a preview that is subtly wrong about a document the
 * user is about to send to someone.
 *
 * So the file is written to the app's cache and opened with ACTION_VIEW:
 * Excel, a PDF reader, Drive — whatever the user actually has. The copy lives in
 * the cache directory, which Android reclaims on its own, so a document does not
 * end up duplicated in storage forever.
 *
 * Phone 0.1.56: "open" no longer goes through the share sheet. The sheet put
 * Direct Share contacts one tap away from a private document (Android's own
 * guide: don't call createChooser() to open a file). The native `apriCon` asks
 * only for the apps that VIEW the type; sharing is offered, as an explicit
 * button, only when no app opens it.
 */
export interface TalosOpenableFile {
    displayName: string
    mediaType: string
    bytes: Uint8Array
}

function base64Of(bytes: Uint8Array): string {
    let binary = ''
    const chunk = 32_768
    for (let index = 0; index < bytes.length; index += chunk) {
        binary += String.fromCharCode(...bytes.subarray(index, index + chunk))
    }
    return btoa(binary)
}

/** Keeps a title from becoming a path. */
function safeName(name: string): string {
    return name.replace(/[/\\:*?"<>|]/g, ' ').replace(/\s+/g, ' ').trim() || 'document'
}

/**
 * Phone 0.1.56: the copies of the PREVIOUS openings go before a new one is
 * written. The target app reads its copy while the sheet is open and after,
 * so a copy cannot be removed when `Share.share` returns; the next opening is
 * the first moment nothing is reading it any more. Best effort: a failure here
 * never stops the opening.
 */
async function removePreviousCopies(): Promise<void> {
    try {
        const { files } = await Filesystem.readdir({ path: 'talos-open', directory: Directory.Cache })
        await Promise.all(files.map((entry) => {
            const path = `talos-open/${entry.name}`
            return (entry.type === 'directory'
                ? Filesystem.rmdir({ path, directory: Directory.Cache, recursive: true })
                : Filesystem.deleteFile({ path, directory: Directory.Cache })
            ).catch(() => undefined)
        }))
    } catch {
        // no folder yet, or unreadable: nothing to clean
    }
}

/**
 * `opened: false` means no app on the phone opens this type (or there is no
 * native opener): the caller offers `share` behind an explicit button, never
 * on its own.
 */
export type TalosOpenOutcome =
    | { opened: true }
    | { opened: false, share: () => Promise<void> }

function codeOf(error: unknown): unknown {
    return typeof error === 'object' && error !== null ? (error as { code?: unknown }).code : undefined
}

/**
 * Phone 0.1.56: a package has its own refusal code. `FILE_NOT_OPENABLE` means
 * «no app opens it» and earns the Share button; a package must never be
 * shared in place of opening it, so it can not travel under that code. The
 * same rule as the native `mimeDaAprire`, checked here too, so it holds even
 * outside the Android app and whatever the Library let in. A failed opening
 * (`FILE_OPEN_FAILED`) is an error too: only `FILE_NOT_OPENABLE` offers Share.
 */
export const TALOS_PACKAGE_REFUSED = 'FILE_PACKAGE_REFUSED'
const PACKAGE_NAME = /\.(apk|apks|apkm|xapk)$/i

export function isTalosPackageRefused(error: unknown): boolean {
    return codeOf(error) === TALOS_PACKAGE_REFUSED
}

/** An app package, by type or by name: never opened, never shared (the Library says so when one is tapped). */
export function isTalosPackageFile(file: Pick<TalosOpenableFile, 'displayName' | 'mediaType'>): boolean {
    return file.mediaType.trim().toLowerCase() === 'application/vnd.android.package-archive' || PACKAGE_NAME.test(safeName(file.displayName))
}

export async function openTalosVaultFileExternally(file: TalosOpenableFile): Promise<TalosOpenOutcome> {
    if (isTalosPackageFile(file)) {
        throw Object.assign(new Error('Packages are only saved, never opened.'), { code: TALOS_PACKAGE_REFUSED })
    }
    await removePreviousCopies()
    // Its own subfolder: two files with the same name never share a path, so
    // one opening can not overwrite the copy another app is reading.
    const path = `talos-open/${newTalosMobileId()}/${safeName(file.displayName)}`
    await Filesystem.writeFile({
        path,
        data: base64Of(file.bytes),
        directory: Directory.Cache,
        recursive: true,
    })

    const nativo = nativoFileRemoti()
    if (nativo) {
        try {
            await nativo.apriCon({ percorso: path, mime: file.mediaType })
            return { opened: true }
        } catch (error) {
            // Only "no app opens it" falls back to an offer to share; a refused
            // path or a package (`FILE_PACKAGE_REFUSED`) stays an error and is
            // never shared instead.
            if (codeOf(error) !== 'FILE_NOT_OPENABLE') throw error
        }
    }

    const { uri } = await Filesystem.getUri({ path, directory: Directory.Cache })
    return {
        opened: false,
        share: async () => {
            await Share.share({ title: file.displayName, files: [uri] })
        },
    }
}

/**
 * Owner 30/12/2026: shares a file of the computer already downloaded on this
 * device. Its bytes never cross the page (up to 100 MB): the native side makes
 * the copy with the real name, and a rename moves it to its own `talos-open/`
 * folder, the one other apps may read and the next opening empties. Closing
 * the share sheet is not an error. Packages and executables are refused first.
 */
export async function shareTalosRemoteFile(
    file: { percorsoLocale: string, nome: string, mime: string, eseguibile: boolean },
): Promise<'shared' | 'cancelled'> {
    if (file.eseguibile || isTalosPackageFile({ displayName: file.nome, mediaType: file.mime })) {
        throw Object.assign(new Error('Packages are only saved, never shared.'), { code: TALOS_PACKAGE_REFUSED })
    }
    const nativo = nativoFileRemoti()
    if (!nativo) throw new Error('This file can be shared only from the Android app.')
    await removePreviousCopies()
    const { percorso } = await nativo.perSalvare({ percorsoLocale: file.percorsoLocale, nome: file.nome })
    const from = `talos-export/${percorso.split('/').pop()}`
    const path = `talos-open/${newTalosMobileId()}/${safeName(file.nome)}`
    try {
        await Filesystem.mkdir({ path: path.slice(0, path.lastIndexOf('/')), directory: Directory.Cache, recursive: true })
        await Filesystem.rename({ from, to: path, directory: Directory.Cache, toDirectory: Directory.Cache })
    } catch (error) {
        await Filesystem.deleteFile({ path: from, directory: Directory.Cache }).catch(() => undefined)
        throw error
    }
    const { uri } = await Filesystem.getUri({ path, directory: Directory.Cache })
    try {
        await Share.share({ title: file.nome, files: [uri] })
        return 'shared'
    } catch (error) {
        // The plugin has no code for it: this is its fixed English message.
        if (error instanceof Error && error.message === 'Share canceled') return 'cancelled'
        throw error
    }
}
