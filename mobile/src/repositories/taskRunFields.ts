/** Solo la raccolta degli esiti di Android può concludere una singola esecuzione. */
export interface TaskRunPatch {
    schedule_json?: string | null
    last_run_at?: string
    completaEsecuzione?: true
}

/** Colonne esplicite condivise dai due depositi. Il segnale non viene salvato. */
export function taskRunFields(patch: TaskRunPatch) {
    const fields: { schedule_json?: string | null, last_run_at?: string, status?: 'done' } = {}
    if (patch.schedule_json !== undefined) fields.schedule_json = patch.schedule_json
    if (patch.last_run_at !== undefined) {
        fields.last_run_at = patch.last_run_at
        if (patch.completaEsecuzione === true) fields.status = 'done'
    }
    return fields
}
