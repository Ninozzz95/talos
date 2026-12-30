/*
 * Area `senzaCarta` (owner 20/12/2026, «Permessi in accesso completo»): la riga della chat che in Accesso pieno prende il posto della
 * carta sui ganci e sulla configurazione di git e sui file dell'uso del computer (`components/avviso-senza-carta.js`).
 * L'inglese è scritto per primo (regola 10), l'italiano è la traduzione.
 */
export default {
  en: {
    'row.git': 'Full access: git settings changed without asking',
    'row.computerUse': 'Full access: computer use settings changed without asking',
    'row.undone': 'Git settings put back as they were',
    'row.trust': 'Some extensions of this project need your approval',
    'details.trust': 'You trusted these before, here or in another project, then they or TALOS’s checks changed: {nomi}. They don’t run until you approve them in Extensions.',
    'details.git': 'These files can make git run programs later.',
    'details.computerUse': 'These files decide what TALOS can do with your screen. You can change them in Settings → Tools.',
    'details.files': 'Changed: {file}.',
    'details.filesBack': 'Put back: {file}.',
    'details.command': 'Command: {comando}',
    'details.noUndo': 'TALOS can’t undo this one.',
    'undo.button': 'Undo',
    'undo.gone': 'TALOS no longer has the earlier version, so this can’t be undone here.',
    'undo.changedLater': 'Not undone: the file changed again after this. Undo the later change first.',
    'undo.failed': 'Not undone. Try again.',
  },
  it: {
    'row.git': 'Accesso pieno: impostazioni di git cambiate senza chiedere',
    'row.computerUse': 'Accesso pieno: impostazioni dell’uso del computer cambiate senza chiedere',
    'row.undone': 'Impostazioni di git rimesse com’erano',
    'row.trust': 'Alcune estensioni di questo progetto vanno approvate',
    'details.trust': 'Le avevi approvate, qui o in un altro progetto, poi sono cambiate loro o i controlli di TALOS: {nomi}. Non partono finché non le approvi in Estensioni.',
    'details.git': 'Da questi file git può far partire programmi più tardi.',
    'details.computerUse': 'Questi file decidono che cosa TALOS può fare con il tuo schermo. Li cambi in Impostazioni → Strumenti.',
    'details.files': 'Cambiati: {file}.',
    'details.filesBack': 'Rimessi: {file}.',
    'details.command': 'Comando: {comando}',
    'details.noUndo': 'Questo cambio TALOS non può annullarlo.',
    'undo.button': 'Annulla',
    'undo.gone': 'TALOS non ha più la versione di prima: da qui non si può annullare.',
    'undo.changedLater': 'Non annullato: il file è cambiato ancora dopo. Annulla prima il cambio più recente.',
    'undo.failed': 'Non annullato. Riprova.',
  },
};
