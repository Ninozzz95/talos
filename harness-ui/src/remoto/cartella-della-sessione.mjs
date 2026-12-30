/*
 * The real folder of a PC session, or null (the route decides). Moved out of `creaOperazioni` (`operazioni.mjs`) unchanged, so the size
 * ratchet holds: every reader of the bridge asks the registry the same way and a failure reads as «no folder».
 */
export async function cartellaDellaSessioneDi(sessionRegistry, sessionId) {
  try {
    const w = await sessionRegistry?.cartellaPerChatFile?.(sessionId);
    return typeof w?.cartella === 'string' && w.cartella ? w.cartella : null;
  } catch { return null; }
}
