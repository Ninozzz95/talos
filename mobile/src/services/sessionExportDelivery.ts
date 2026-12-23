import { Capacitor } from '@capacitor/core'
import { talosBridgeCall } from '@/lib/talosBridge'
import { nomeSicuro } from '@/lib/chat/bloccoDiCodice'
import { newTalosMobileId } from '@/lib/mobileIds'

/**
 * F4-#16 — local-first delivery of an export artifact. Native: write the file
 * privately (Cache) and hand it to the system share sheet — the OS is the
 * router (Drive, mail, files, AirDrop-alikes). Web/dev: plain download.
 */
export interface TalosSessionExportArtifact {
    fileName: string
    content: string
    contentType: string
}

/**
 * The name of the staged copy. It comes from the session title, so it is
 * cleaned like a download name (`nomeSicuro`: no path or reserved characters,
 * no control or format characters, at most 100 characters with the extension
 * kept), and `#` and `%` go too: they mean something in the `file://` URI the
 * share sheet receives.
 */
export function stagedSessionExportName(fileName: string): string {
    return nomeSicuro(fileName.replace(/[#%]/g, '-')) || 'talos-sessione.md'
}

export async function deliverTalosSessionExport(
    artifact: TalosSessionExportArtifact,
): Promise<'shared' | 'downloaded'> {
    if (Capacitor.isNativePlatform()) {
        // R1-6: import + write fenced (before this only the Doctor PROBE was
        // fenced while the real export could hang forever). Share.share stays
        // unfenced on purpose: the system sheet legitimately waits on the user.
        const [{ Filesystem, Directory, Encoding }, { Share }] = await talosBridgeCall(
            'TALOS_EXPORT_MODULES',
            () => Promise.all([
                import('@capacitor/filesystem'),
                import('@capacitor/share'),
            ]),
        )
        // Phone 0.1.56: staged in its own Cache subfolder, the only part of
        // the cache the FileProvider exposes for this (res/xml/file_paths.xml,
        // `cache-path talos-sessione/`). The cache root is no longer grantable.
        // One subfolder PER EXPORT: two exports with the same name used to
        // share `talos-sessione/<name>`, so the second overwrote the first and
        // its `finally` removed the file the first target app was still reading.
        const folder = `talos-sessione/${newTalosMobileId()}`
        const path = `${folder}/${stagedSessionExportName(artifact.fileName)}`
        const written = await talosBridgeCall('TALOS_EXPORT_WRITE', () => Filesystem.writeFile({
            path,
            data: artifact.content,
            directory: Directory.Cache,
            encoding: Encoding.UTF8,
            recursive: true,
        }), 20_000)
        try {
            await Share.share({ title: artifact.fileName, url: written.uri })
        } finally {
            // SF-11: the chat DB is encrypted — do not leave a plaintext
            // transcript in Cache once the share target has its own copy.
            void Filesystem.rmdir({ path: folder, directory: Directory.Cache, recursive: true })
                .catch(() => undefined)
        }
        return 'shared'
    }

    const blob = new Blob([artifact.content], { type: artifact.contentType })
    const url = URL.createObjectURL(blob)
    try {
        const anchor = document.createElement('a')
        anchor.href = url
        anchor.download = artifact.fileName
        document.body.append(anchor)
        anchor.click()
        anchor.remove()
    } finally {
        // Give the click a tick before revoking so the download starts.
        window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    }
    return 'downloaded'
}
