/* The short line under a session in the list («today · 4 turns»). It lives outside the Evolution piece because the compact
   sidebar (`features/navigation/workspace-chrome.ts`) uses it on every session row, Evolution on or off; the piece gets the
   very same functions through its bridge (`legacy/evoluzione-ponte.js`), never a copy. */
import { t, tn, linguaCorrenteDiT } from './lingua.js'
import { giriDellaSessione } from './consumo-sessione.js'

export function dataBreve(d) {
  return d.toLocaleDateString(linguaCorrenteDiT(), { day: 'numeric', month: 'short' })
}

export function sintesiSessione(sessione, oggi = new Date()) {
  const data = new Date(sessione.avviataAlle ?? NaN)
  let quando = ''
  if (Number.isFinite(data.getTime())) {
    const giorno = d => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())
    const giorni = (giorno(oggi) - giorno(data)) / 86400000
    if (giorni === 0) quando = t('evoluzione.session.today')
    else if (giorni === 1) quando = t('evoluzione.used.yesterdayShort')
    else if (giorni >= 2 && giorni <= 7) quando = data.toLocaleDateString(linguaCorrenteDiT(), { weekday: 'short' })
    else quando = dataBreve(data)
  }
  const { giri } = giriDellaSessione(sessione)
  const quanti = giri > 0 ? tn('evoluzione.session.turnsOne', 'evoluzione.session.turnsMany', giri) : ''
  return [quando, quanti].filter(Boolean).join(' · ')
}
