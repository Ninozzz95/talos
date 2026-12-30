import { t } from './lingua.js'
import { iconaCreazione } from './evoluzione-segno.js'

const API = '/api/v1/creazioni'
const icone = ['rocket', 'coin', 'book', 'server', 'train', 'calc', 'grid', 'clock']
const ancore = ['workspace', 'tools', 'sessions']
const tr = (chiave, parametri) => t('evoluzione.' + chiave, parametri)

function el(tag, classe, ...figli) {
  const n = document.createElement(tag)
  n.className = classe
  n.append(...figli)
  return n
}
const div = (classe, ...figli) => el('div', classe, ...figli)

export function apriSceltaIcona(origine, attuale, scegli) {
  const titolo = el('h2', '', t('evoluzione.appearance.chooseIcon'))
  titolo.tabIndex = -1
  titolo.setAttribute('autofocus', '')
  const chiudi = el('button', 'evo-tb evo-gh evo-ico', iconaCreazione('x'))
  chiudi.type = 'button'
  chiudi.setAttribute('aria-label', t('chat.common.close'))
  const griglia = div('evo-griglia-icone')
  const foglio = el('dialog', 'evo-foglio-carta evo-foglio-icone',
    div('evo-bp', titolo, chiudi), div('evo-corpo', griglia))
  foglio.setAttribute('aria-label', titolo.textContent)
  function esci() {
    foglio.close()
    foglio.remove()
    if (origine.isConnected) origine.focus({ preventScroll: true })
  }
  chiudi.addEventListener('click', esci)
  foglio.addEventListener('cancel', e => { e.preventDefault(); esci() })
  foglio.addEventListener('click', e => {
    if (e.target !== foglio) return
    const r = foglio.getBoundingClientRect()
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) esci()
  })
  for (const icona of icone) {
    const n = el('button', 'evo-tb' + (icona === attuale ? ' evo-pri' : ''), iconaCreazione(icona))
    n.type = 'button'
    n.dataset.ic = icona
    n.setAttribute('aria-label', tr('appearance.icon.' + icona))
    n.setAttribute('aria-pressed', String(icona === attuale))
    n.addEventListener('click', () => {
      if (!foglio.open) return
      esci()
      if (icona !== attuale) scegli(icona)
    })
    griglia.append(n)
  }
  origine.closest('.evo-lato').parentNode.append(foglio)
  foglio.showModal()
}

export async function salvaAspetto(apiPost, c, modifiche) {
  const { versione, impronta, revisione, revisioneAspetto } = c
  const { creazione } = await apiPost(API + '/' + encodeURIComponent(c.id) + '/gestione/aspetto',
    { versione, impronta, revisione, revisioneAspetto, modifiche })
  if (creazione?.id !== c.id || creazione.versione !== versione || creazione.impronta !== impronta ||
      !creazione.revisioneAspetto || Object.entries(modifiche).some(([k, v]) => creazione.aspetto?.[k] !== v))
    throw new Error('VERSIONE_CAMBIATA')
}

export function creaEditorAspetto({ c, tel, bozza, pulsante, modifica, salva }) {
  const attivo = !!c.revisioneAspetto && ['ACCESA', 'SPENTA', 'DA_ATTIVARE'].includes(c.statoVisibile)
  const nome = el('input', 'evo-campo')
  nome.maxLength = 40
  nome.value = bozza.nome ?? c.nome
  nome.setAttribute('aria-label', t('evoluzione.detail.name'))
  nome.dataset.aspetto = 'nome'
  const avviso = div('evo-errore evo-errore-nome')
  avviso.setAttribute('role', 'alert')
  const dove = el('select', 'evo-campo evo-sopra')
  dove.dataset.calmNative = ''
  dove.dataset.aspetto = 'posto'
  dove.setAttribute('aria-label', t('evoluzione.detail.place'))
  const posti = ['group', 'workspace', 'homeOnly']
  if (tel) posti.push('chatTile', 'page')
  const postoSingolo = c.posti.length === 1 ? { chat: 'chatTile', home: 'homeOnly', pagina: 'page' }[c.posti[0].tipo] : null
  const posto = c.aspetto?.posto ?? postoSingolo ?? 'group'
  for (const k of posti) {
    const op = el('option', '', t('evoluzione.detail.place') + (tel ? ' · ' : ': ') + tr('place.' + k))
    op.value = k
    dove.append(op)
  }
  // Il selettore del PC espone solo tre scelte. Nessuna sostituisce implicitamente
  // una pagina o una voce in chat impostata sul telefono.
  dove.selectedIndex = posti.indexOf(posto)
  const fuoriElenco = []
  if (dove.selectedIndex < 0) {
    dove.setAttribute('aria-description', tr('place.' + posto))
    fuoriElenco.push(div('evo-piccolo evo-spiegazione', t('evoluzione.detail.place') + ' · ' + tr('place.' + posto)))
  }
  const icona = pulsante(t('evoluzione.detail.icon'), attivo ? () => {
    if (icona.isConnected && !icona.disabled) apriSceltaIcona(icona, c.icona, valore => void invia({ icona: valore }))
  } : null, 'evo-icona-aspetto', c.icona)
  icona.dataset.aspetto = 'icona'
  icona.setAttribute('aria-haspopup', 'dialog')
  nome.disabled = dove.disabled = !attivo
  async function invia(modifiche) {
    if (nome.disabled || !nome.isConnected) return
    const focale = document.activeElement
    nome.disabled = dove.disabled = icona.disabled = true
    try {
      await salva(modifiche, focale?.dataset?.aspetto)
    } finally {
      if (nome.isConnected) {
        nome.disabled = dove.disabled = icona.disabled = false
        dove.selectedIndex = posti.indexOf(posto)
        if (document.activeElement === document.body && focale?.isConnected) focale.focus({ preventScroll: true })
      }
    }
  }
  dove.addEventListener('change', () => {
    if (posti.includes(dove.value) && dove.value !== posto) void invia({ posto: dove.value })
  })
  function pulisci() {
    avviso.replaceChildren()
    nome.removeAttribute('aria-invalid')
  }
  function rinomina() {
    const valore = nome.value.trim()
    if (!valore || valore.length > 40 || !valore.isWellFormed() || /[<>\p{Cc}\p{Bidi_Control}]/u.test(valore)) {
      nome.setAttribute('aria-invalid', 'true')
      avviso.textContent = t('evoluzione.appearance.invalidName')
      return
    }
    pulisci()
    nome.value = valore
    if (valore !== c.nome) void invia({ nome: valore })
    else delete bozza.nome
  }
  nome.addEventListener('input', () => { bozza.nome = nome.value; pulisci() })
  nome.addEventListener('change', rinomina)
  nome.addEventListener('keydown', e => {
    if (e.isComposing || e.repeat) return
    if (e.key === 'Enter') { e.preventDefault(); rinomina() }
    if (e.key === 'Escape' && nome.value !== c.nome) {
      e.stopPropagation()
      e.preventDefault()
      nome.value = c.nome
      delete bozza.nome
      pulisci()
    }
  })
  const richiesta = el('input', 'evo-campo evo-richiesta-modifica')
  richiesta.dataset.aspetto = 'richiesta'
  richiesta.value = bozza.richiesta ?? ''
  richiesta.placeholder = t('evoluzione.detail.request')
  richiesta.setAttribute('aria-label', richiesta.placeholder)
  richiesta.maxLength = 4000
  richiesta.disabled = !modifica
  if (!modifica) richiesta.title = t('evoluzione.manage.unavailable')
  richiesta.addEventListener('input', () => { bozza.richiesta = richiesta.value })
  const inviaModifica = () => {
    if (!modifica || !richiesta.isConnected || nome.disabled && attivo) return
    if (richiesta.value.trim()) modifica(richiesta.value)
    else richiesta.focus()
  }
  const prova = pulsante(t('evoluzione.detail.try'), modifica ? inviaModifica : null, 'evo-prova-modifica')
  richiesta.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.isComposing && !e.repeat) { e.preventDefault(); inviaModifica() }
  })
  const versione = Math.max(...c.versioni.map(v => v.versione)) + 1
  return [
    div('evo-eyebrow', t('evoluzione.detail.appearance')),
    div('evo-coppia', nome, icona), avviso, dove, ...fuoriElenco,
    div('evo-coppia evo-sopra', richiesta, prova),
    div('evo-piccolo evo-spiegazione', tr(tel ? 'detail.nextPhone' : 'detail.nextVersion', { versione })),
  ]
}

// Le voci effettivamente montate sono gli unici bersagli validi. L'ordine
// persistente arriva dal catalogo e non viene dedotto dal filtro di ricerca.
export function spostaVoce({ catalogo, barra, lavoro, invia }) {
  const { ordine, revisioneOrdine } = catalogo ?? {}
  if (!barra || !revisioneOrdine || !Array.isArray(ordine?.group) || !Array.isArray(ordine.workspace)) return
  const ciclo = new AbortController()
  const ascolta = (n, tipo, fn, capture = false) => n.addEventListener(tipo, fn, { capture, signal: ciclo.signal })
  const testa = barra.querySelector('.evo-barra__testa')
  const tasti = new Map()
  const gruppi = new Map()
  let gesto, segnale
  function esegui(voce, gruppo, primaDi) {
    if (voce === 'group') {
      if (!ancore.includes(primaDi) || ordine.primaDi === primaDi) return
    } else {
      const lista = ordine[gruppo]
      const i = lista.indexOf(voce)
      if (voce === primaDi || i >= 0 && (lista[i + 1] ?? null) === primaDi) return
    }
    void invia({ revisioneOrdine, voce, gruppo, primaDi })
  }
  function tastiera(e, voce, gruppo) {
    if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.repeat || e.isComposing) return
    const delta = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0
    const altro = e.key === 'ArrowRight' ? 'workspace' : e.key === 'ArrowLeft' ? 'group' : null
    if (!delta && (!altro || voce === 'group')) return
    e.preventDefault()
    e.stopPropagation()
    if (voce === 'group') {
      const primaDi = ancore[ancore.indexOf(ordine.primaDi) + delta]
      if (primaDi) esegui(voce, gruppo, primaDi)
    } else if (altro) {
      if (altro !== gruppo && lavoro) esegui(voce, altro, null)
    } else {
      const lista = ordine[gruppo].filter(id => tasti.has(id))
      const i = lista.indexOf(voce)
      if (lista[i + delta]) esegui(voce, gruppo, lista[delta < 0 ? i - 1 : i + 2] ?? null)
    }
  }
  function destinazione(e) {
    const n = document.elementFromPoint(e.clientX, e.clientY)
    if (!n) return
    const spazio = n.closest('#testataGruppoLavoro') || lavoro?.contains(n)
    if (gesto.voce === 'group') {
      const primaDi = spazio ? 'workspace' : n.closest('#testataGruppoStrumenti,#gruppoStrumenti') ? 'tools' :
        n.closest('.talos-sidebar__sessions') ? 'sessions' : null
      if (primaDi) return { gruppo: 'sidebar', primaDi, nodo: n.closest('button') ?? n }
      return
    }
    const riga = n.closest('.evo-barra__voce')
    if (riga) {
      const id = riga.dataset.creazione
      const gruppo = gruppi.get(id)
      if (!gruppo || id === gesto.voce || !riga.contains(tasti.get(id))) return
      const { top, height } = riga.getBoundingClientRect()
      const dopo = e.clientY > top + height / 2
      const lista = ordine[gruppo]
      return { gruppo, primaDi: dopo ? lista[lista.indexOf(id) + 1] ?? null : id, nodo: riga, dopo }
    }
    if (spazio || barra.contains(n)) return { gruppo: spazio ? 'workspace' : 'group', primaDi: null, nodo: n }
  }
  function pulisci() {
    segnale?.classList.remove('evo-ordine-prima', 'evo-ordine-dopo')
    segnale = null
  }
  function termina() {
    pulisci()
    if (!gesto) return
    const { tasto, pointerId } = gesto
    gesto = null
    if (tasto.hasPointerCapture?.(pointerId)) tasto.releasePointerCapture(pointerId)
  }
  function collega(n, voce, gruppo) {
    if (!n) return
    tasti.set(voce, n)
    gruppi.set(voce, gruppo)
    const intero = voce === 'group'
    const aiuto = [t('evoluzione.appearance.moveUp') + ' (Alt+↑)', t('evoluzione.appearance.moveDown') + ' (Alt+↓)']
    if (intero) {
      n.tabIndex = 0
      n.setAttribute('role', 'group')
      n.setAttribute('aria-label', t('evoluzione.section'))
    } else {
      const spazi = gruppo === 'group'
      aiuto.push(t('evoluzione.appearance.moveTo', { nome: tr(spazi ? 'place.workspace' : 'place.group') }) + (spazi ? ' (Alt+→)' : ' (Alt+←)'))
    }
    n.setAttribute('aria-keyshortcuts', 'Alt+ArrowUp Alt+ArrowDown' + (intero ? '' : ' Alt+ArrowLeft Alt+ArrowRight'))
    n.setAttribute('aria-description', aiuto.join(' · '))
    n.title = aiuto.join(' · ')
    n.classList.add('evo-ordinabile')
    ascolta(n, 'keydown', e => {
      if (e.target === n) tastiera(e, voce, gruppo)
    })
    let sopprimiClic = false
    ascolta(n, 'click', e => {
      if (!sopprimiClic || !e.detail) return
      sopprimiClic = false
      e.preventDefault()
      e.stopImmediatePropagation()
    }, true)
    ascolta(n, 'pointerdown', e => {
      if (e.button !== 0 || e.isPrimary === false || gesto || intero && e.target.closest('button')) return
      sopprimiClic = false
      gesto = { voce, tasto: n, pointerId: e.pointerId, x: e.clientX, y: e.clientY,
        sposta: () => { sopprimiClic = true } }
      n.setPointerCapture?.(e.pointerId)
    })
  }
  if (ordine.group.length) collega(testa, 'group', 'sidebar')
  for (const [gruppo, contenitore] of [['group', barra], ['workspace', lavoro]]) {
    for (const riga of contenitore?.querySelectorAll('.evo-barra__voce') ?? []) {
      const id = riga.dataset.creazione
      if (ordine[gruppo].includes(id)) collega(riga.querySelector('.evo-barra__apri'), id, gruppo)
    }
  }
  ascolta(document, 'pointermove', e => {
    if (!gesto || e.pointerId !== gesto.pointerId) return
    if (!gesto.attivo && Math.hypot(e.clientX - gesto.x, e.clientY - gesto.y) < 5) return
    gesto.attivo = true
    gesto.sposta()
    pulisci()
    const d = destinazione(e)
    segnale = d?.nodo
    segnale?.classList.add(d.dopo ? 'evo-ordine-dopo' : 'evo-ordine-prima')
  })
  ascolta(document, 'pointerup', e => {
    if (!gesto || e.pointerId !== gesto.pointerId) return
    const { voce, attivo } = gesto
    const d = attivo && destinazione(e)
    termina()
    if (d) esegui(voce, d.gruppo, d.primaDi)
  })
  ascolta(document, 'pointercancel', e => { if (gesto?.pointerId === e.pointerId) termina() })
  ascolta(document, 'keydown', e => {
    if (gesto && e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); termina() }
  }, true)
  return { fuoco: voce => tasti.get(voce)?.focus({ preventScroll: true }), smonta: () => { termina(); ciclo.abort() } }
}
