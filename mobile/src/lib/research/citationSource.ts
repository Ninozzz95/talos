/**
 * The one place that turns a saved citation number, which starts at 1, into its source.
 * Zero, a missing number or one past the list gives null: the caller says the source is
 * missing. `index` is the array position, for routes, rows and opposing candidates.
 */
export function citationSource<T>(
    sources: readonly T[],
    sourceIndex: unknown,
): { source: T; index: number } | null {
    if (typeof sourceIndex !== 'number' || !Number.isInteger(sourceIndex)
        || sourceIndex < 1 || sourceIndex > sources.length) return null

    const index = sourceIndex - 1
    const source = sources[index]
    return source == null ? null : { source, index }
}
