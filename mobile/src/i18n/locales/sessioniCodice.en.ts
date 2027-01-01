/** Words of the actions on a Code session (rename, delete) and of its states in the list. Italian: `sessioniCodice.it.ts`. */
export const TALOS_EN_SESSIONI_CODICE = {
    actionsFor: 'Actions for {title}',
    renameTitle: 'Rename session',
    renameDescription: 'Choose a new name for this Code session.',
    sessionName: 'Session name',
    renameFailed: "Couldn't rename the session: {detail}",
    deleteTitle: 'Delete session',
    deleteDescription: '"{title}" will be removed from this device. This cannot be undone.',
    // D-MOCK-14 (24/10/2026): a PC row is deleted on that PC, named with its short code
    deleteDescriptionPc: '"{title}" will be removed from the computer {name}. This cannot be undone.',
    deleteFailed: "Couldn't delete the session: {detail}",
    // owner 29/10 evening: «In progress» everywhere in English, like the tab and the PC Board (the Desktop aligns the PC)
    statusRunning: 'In progress',
    statusRunningAria: 'Session still running',
    statusInterrupted: 'Interrupted',
    statusWaitingApproval: 'Waiting for approval',
    statusWaitingForYou: 'Waiting for you',
    // owner 23/10 evening (extended to Code by Desktop): the last turn failed and can be resumed, not a verdict
    statusError: 'To resume',
} as const
