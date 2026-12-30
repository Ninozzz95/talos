// Another TALOS process that holds the store's write lock for a while, then lets go.
// Usage: node tieni-lock-quota.mjs <evoluzione folder> <milliseconds>. Prints "held" once the lock is taken.
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

const [cartella, ms] = process.argv.slice(2)
mkdirSync(join(cartella, 'oggetti'), { recursive: true })
const lock = new DatabaseSync(join(cartella, 'quota.sqlite'), { timeout: 5000 })
lock.exec('BEGIN IMMEDIATE')
process.stdout.write('held\n')
setTimeout(() => { lock.close(); process.exit(0) }, Number(ms))
