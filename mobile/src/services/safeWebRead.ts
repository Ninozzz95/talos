import { Capacitor, registerPlugin } from '@capacitor/core'
import { talosIndirizzoDiReteBloccato } from '@/lib/network/indirizzoPubblico'

export interface TalosSafeWebReadResponse {
    status: number
    url: string
    body: string
}

/**
 * The bytes of a favicon or a preview image for a Library source card.
 *
 * Captured ONCE at save time and rendered offline forever, so this is the only
 * moment those bytes are fetched — which is what lets the sources chip show
 * real favicons without a request to every site each time a chat is opened.
 */
export interface TalosSafeWebImageResponse {
    status: number
    url: string
    contentType: string
    base64: string
}

interface TalosSafeWebBridge {
    read(input: { url: string }): Promise<unknown>
    readBytes(input: { url: string }): Promise<unknown>
}

let bridge: TalosSafeWebBridge | null = null

function plugin(): TalosSafeWebBridge {
    return (bridge ??= registerPlugin<TalosSafeWebBridge>('TalosSafeWeb'))
}

function response(value: unknown): TalosSafeWebReadResponse {
    if (!value || typeof value !== 'object') {
        throw new Error('TALOS_SAFE_WEB_RESPONSE_INVALID')
    }
    const row = value as Record<string, unknown>
    if (
        typeof row.status !== 'number'
        || !Number.isInteger(row.status)
        || typeof row.url !== 'string'
        || row.url === ''
        || typeof row.body !== 'string'
    ) {
        throw new Error('TALOS_SAFE_WEB_RESPONSE_INVALID')
    }
    return {
        status: row.status,
        url: row.url,
        body: row.body,
    }
}

/**
 * ⛔ 0.1.56 (audit riga 45): ogni lettura del web scelta dal modello o da una pagina passa da QUI (naviga, ricerca profonda e la sua
 * ricontrolla, foto della pagina, schede della Libreria), quindi il controllo unico degli indirizzi sta qui: prima di chiamare il
 * nativo e sull'indirizzo finale che il nativo rende dopo i rinvii. Il nativo (`TalosSafeWebClient.walk`) resta il livello che vede
 * ogni rinvio e ogni risposta del nome; questo ripete in JavaScript la stessa regola, così un ponte che sbagliasse non basta.
 */
function fermaSeBloccato(indirizzo: string): void {
    const motivo = talosIndirizzoDiReteBloccato(indirizzo)
    if (motivo) throw new Error(motivo)
}

/**
 * Android is the only current native product target with the DNS-pinned
 * reader. A browser fallback could re-resolve after validation, so it fails
 * closed instead of pretending to offer the same boundary.
 */
export async function readTalosSafeWebPage(url: string): Promise<TalosSafeWebReadResponse> {
    if (Capacitor.getPlatform() !== 'android') {
        throw new Error('TALOS_SAFE_WEB_READ_UNAVAILABLE')
    }
    fermaSeBloccato(url)
    const letta = response(await plugin().read({ url }))
    fermaSeBloccato(letta.url)
    return letta
}

/**
 * Fetch an image through the same boundary as a page.
 *
 * The native side already refuses non-image content, and so does this: bytes
 * are about to be written to the device and a document arriving where an image
 * is expected should be refused twice rather than once.
 *
 * Closed off Android for the same reason as the page reader — a browser could
 * re-resolve the host after validation, so there is no honest fallback.
 */
export async function readTalosSafeWebImage(url: string): Promise<TalosSafeWebImageResponse> {
    if (Capacitor.getPlatform() !== 'android') {
        throw new Error('TALOS_SAFE_WEB_READ_UNAVAILABLE')
    }
    fermaSeBloccato(url)
    const value = await plugin().readBytes({ url })
    if (!value || typeof value !== 'object') {
        throw new Error('TALOS_SAFE_WEB_RESPONSE_INVALID')
    }
    const row = value as Record<string, unknown>
    if (
        typeof row.status !== 'number'
        || !Number.isInteger(row.status)
        || typeof row.url !== 'string'
        || row.url === ''
        || typeof row.contentType !== 'string'
        || typeof row.base64 !== 'string'
    ) {
        throw new Error('TALOS_SAFE_WEB_RESPONSE_INVALID')
    }
    fermaSeBloccato(row.url)
    if (!row.contentType.toLowerCase().startsWith('image/')) {
        throw new Error('TALOS_SAFE_WEB_NOT_AN_IMAGE')
    }
    return {
        status: row.status,
        url: row.url,
        contentType: row.contentType,
        base64: row.base64,
    }
}

