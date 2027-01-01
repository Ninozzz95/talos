/** Da un messaggio al suo turno: la domanda della persona e tutto ciò che la segue, fino alla domanda dopo. */
export function talosTurnoNelleViste(
    messages: readonly { id: string; role: string }[], messageId: string,
): { start: number, end: number } | null {
    const index = messages.findIndex(message => message.id === messageId)
    if (index < 0) return null
    let start = index
    for (let i = index; i >= 0; i--) if (messages[i]!.role === 'user') { start = i; break }
    let end = messages.length
    for (let i = start + 1; i < messages.length; i++) if (messages[i]!.role === 'user') { end = i; break }
    return { start, end }
}
