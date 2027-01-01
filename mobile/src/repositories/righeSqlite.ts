import type { TalosSqlRow } from '@/persistence/sqliteTypes'

/** Letture strette di una riga del database: un valore del tipo sbagliato è un errore, mai un valore inventato. */
export function invalidRow(): never {
    throw new Error('TALOS_CHAT_ROW_INVALID')
}

export function requiredString(row: TalosSqlRow, key: string): string {
    const value = row[key]
    if (typeof value !== 'string') invalidRow()
    return value
}

export function nullableString(row: TalosSqlRow, key: string): string | null {
    const value = row[key]
    if (value === null) return null
    if (typeof value !== 'string') invalidRow()
    return value
}

export function boundedInteger(row: TalosSqlRow, key: string): number {
    const value = row[key]
    if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) invalidRow()
    return value
}
