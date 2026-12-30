import test from 'node:test'
import assert from 'node:assert/strict'
import { clic, documento, spento } from './aiuto-dom-blocchi.mjs'
import { impostaLingua, linguaCorrenteDiT } from '../../src/components/lingua.js'
import { creaVersioniUi, segnalaApertura } from '../../src/components/evoluzione-versioni.js'

const turno = () => new Promise(resolve => setImmediate(resolve))
const versione = n => ({ versione: n, impronta: String(n).repeat(64) })
function deploy(numero = 4, prima = numero === 4 ? 3 : 4) {
  const adesso = Date.now()
  return {
    id: 'crz_deploy01', nome: 'Deploy', icona: 'rocket', richiesta: { sessionId: 'origine' },
    statoVisibile: 'ACCESA', revisione: 'a'.repeat(64), ...versione(numero),
    sogliaBuona: 3, apertureRiuscite: 1, ritornoDisponibile: prima,
    versioni: [1, 2, 3, 4].map(n => ({
      ...versione(n), buona: n === 3, approvata: true, puoTornare: n !== numero,
      creataIl: new Date(2026, 11, 6 + n * 2).toISOString(),
      attivataIl: new Date(adesso - 600000).toISOString(),
      descrizione: n === 4 ? 'colonna «Durata»' : 'Deploy',
    })),
  }
}

function banco(t, opzioni = {}) {
  const d = documento()
  const precedente = linguaCorrenteDiT()
  impostaLingua('it')
  globalThis.document = d
  globalThis.matchMedia = () => ({ matches: !!opzioni.stretto, addEventListener() {}, removeEventListener() {} })
  t.after(() => { delete globalThis.document; delete globalThis.matchMedia; impostaLingua(precedente) })
  const crea = d.createElement
  d.createElement = tag => {
    const n = crea(tag)
    if (tag === 'dialog') {
      n.showModal = () => { n.open = true }
      n.close = () => { n.open = false }
    }
    return n
  }
  const vista = d.createElement('section')
  d.body.append(vista)
  const invii = [], aperte = [], bozze = []
  const corpo = d.createElement('article')
  const ui = creaVersioniUi({
    soloPc: () => !!opzioni.remoto, chiudiVista: opzioni.chiudiVista,
    apiGet: opzioni.apiGet, apiPost: async (url, dati) => {
      invii.push([url, dati])
      return opzioni.rispondi?.(url, dati)
    },
    apriPerRipresa: async id => { aperte.push(id); return true },
    sessione: () => aperte.at(-1), aggiornaBarra: async () => {},
    ripara: (c, testo) => bozze.push([c.id, testo]),
    riapri: (c, stato) => { if (c.statoVisibile === 'ACCESA') ui.monta({ vista, corpo, c, ...stato }) },
  })
  const monta = (c, recuperi = []) => ui.monta({ vista, corpo, c, recuperi, anteprima: opzioni.anteprima })
  monta(opzioni.c ?? deploy(), opzioni.recuperi)
  t.after(() => ui.smonta())
  return { ui, invii, aperte, bozze, d, vista, corpo, monta, q: s => vista.querySelector(s), tutti: s => vista.querySelectorAll(s) }
}

for (const accesso of ['.evo-toast button','.evo-striscia button','.evo-v[data-versione="3"] button']) {
  test('UNDO-01 · v4 → v3 → v4, ' + accesso, async t => {
    const { q, tutti, invii, corpo } = banco(t, {
      rispondi: (_, { versione: da, destinazione: { versione: a } }) => ({ da, a, creazione: deploy(a, da) }),
    })
    assert.equal(q('.evo-cornice article'), corpo)
    assert.equal(q('.evo-striscia .evo-segno use').getAttribute('href'), '#i-segno')
    assert.equal(q('.evo-versioni h3').textContent, 'Deploy · versioni')
    assert.equal(q('.evo-v.on .evo-pill').textContent, 'attiva · in prova 1 di 3')
    assert.equal(q('.evo-v[data-versione="3"] .evo-pill').textContent, 'buona')
    assert.match(q('.evo-v.on .evo-q').textContent, /colonna «Durata»/u)
    clic(q(accesso))
    clic(q('.evo-toast button'))
    await turno()
    assert.deepEqual(invii, [['/api/v1/creazioni/crz_deploy01/gestione/torna', {
      ...versione(4), revisione: 'a'.repeat(64), destinazione: versione(3),
    }]])
    assert.deepEqual(tutti('.evo-v b').map(b => b.textContent), ['v3','v4','v2','v1'])
    assert.equal(q('.evo-v.on .evo-pill').textContent, 'attiva · buona')
    assert.equal(q('.evo-toast span').textContent, 'Deploy è tornata alla versione 3. La 4 resta nelle versioni.')
    assert.equal(q('.evo-toast button').textContent, 'Annulla')
    assert.equal(q('.evo-striscia button').textContent, 'Rimetti la versione 4')
    assert.equal(q('.evo-v[data-versione="4"] button').textContent, 'Rimetti questa')
    clic(q(accesso.replace('"3"', '"4"')))
    await turno()
    assert.deepEqual(invii[1][1].destinazione, versione(4))
    assert.equal(q('.evo-v.on b').textContent, 'v4')
  })
}

test('UNDO-01 · prima attivazione, nessuna destinazione inventata', async t => {
  const c = deploy(1, null)
  c.versioni = c.versioni.slice(0, 1)
  const b = banco(t, { c, rispondi: () => ({ creazione: { ...c, statoVisibile: 'DA_ATTIVARE' }, da: 1, a: null }) })
  assert.match(b.q('.evo-toast span').textContent, /Deploy/u)
  clic(b.q('.evo-toast button'))
  await turno()
  assert.deepEqual(b.invii, [['/api/v1/creazioni/crz_deploy01/gestione/annulla-attivazione', {
    ...versione(1), revisione: c.revisione,
  }]])
})

for (const stretto of [false, true]) test('UNDO-R2 · il tempo della versione rimessa parte dal primo sì, stretto=' + stretto, t => {
  const c = deploy()
  const v4 = c.versioni[3]
  v4.primaAttivataIl = v4.attivataIl
  v4.attivataIl = new Date().toISOString()
  const b = banco(t, { c, stretto })
  assert.match(b.q('.evo-striscia .evo-piccolo').textContent, /versione 4 · da 10 minuti$/u)
  v4.primaAttivataIl = new Date(Date.now() - 23 * 60000).toISOString()
  b.monta(c)
  assert.match(b.q('.evo-striscia .evo-piccolo').textContent, /da 23 minuti$/u)
  delete v4.primaAttivataIl
  b.monta(c)
  assert.match(b.q('.evo-striscia .evo-piccolo').textContent, /da adesso$/u)
  const v3 = deploy(3)
  v3.versioni[2].primaAttivataIl = v3.versioni[2].attivataIl
  v3.versioni[2].attivataIl = new Date().toISOString()
  b.monta(v3)
  if (stretto) clic(b.q('.evo-bp .evo-sm'))
  assert.equal(b.q('.evo-v.on .evo-q').textContent, 'di nuovo, da adesso')
})

test('NAS-R3 · il primo sì non rende reali dati senza permessi di lettura', t => {
  const c = deploy(1, null)
  c.versioni = c.versioni.slice(0, 1)
  const anteprima = { id: c.id, ...versione(1), datiReali:true, capacita:{legge:[]} }
  const b = banco(t, { c, anteprima })
  assert.equal(b.q('.evo-prova .evo-piccolo').textContent, '· versione 1 · anteprima')
})

for (const stretto of [false, true]) test('UNDO-R2 · primo sì, cornice e ritorno senza controlli di cronologia, stretto=' + stretto, t => {
  const c = deploy(1, null)
  c.versioni = c.versioni.slice(0, 1)
  const anteprima = { id: c.id, ...versione(1), datiReali: true }
  let chiusure = 0
  const b = banco(t, { c, stretto, anteprima, chiudiVista: () => { chiusure++ } })
  assert.ok(!b.q('.evo-striscia button'))
  assert.ok(!b.q('.evo-versioni'))
  assert.equal(b.q('.evo-toast span').textContent, '«Deploy» è attiva.')
  assert.equal(b.q('.evo-toast button').textContent, "Torna com'era")
  assert.equal(b.q('.evo-cornice article'), b.corpo)
  assert.ok(!b.q('.evo-main .evo-chiudi-pagina'))
  if (stretto) {
    assert.equal(b.q('.evo-bp .evo-pill').textContent, 'Accesa')
    assert.equal(b.q('.evo-striscia .evo-piccolo').textContent, 'versione 1')
    assert.ok(!b.q('.evo-prova'))
    clic(b.q('.evo-indietro'))
  } else {
    assert.equal(b.q('.evo-bp .evo-pill').textContent, 'anteprima')
    assert.equal(b.q('.evo-bp p').textContent, 'i pulsanti non fanno niente finché non la attivi')
    assert.equal(b.q('.evo-prova .evo-piccolo').textContent, '· versione 1 · anteprima coi tuoi dati veri')
    assert.ok(b.q('.evo-prova .evo-avviso-prova[role="status"]'))
    anteprima.datiReali = false
    b.monta(c)
    assert.equal(b.q('.evo-prova .evo-piccolo').textContent, '· versione 1 · anteprima')
    clic(b.q('.evo-chiudi-pagina'))
  }
  assert.equal(chiusure, 1)
  anteprima.impronta = '0'.repeat(64)
  b.monta(c)
  assert.ok(!b.q('.evo-prova'))
  assert.ok(b.q('.evo-striscia .evo-ico'))
})

test('UNDO-R2 · foglio di recupero esterno alla scheda, Escape conserva la pagina', t => {
  let chiusure = 0
  const treni = { ...deploy(3), nome: 'Orari treni', recupero: { da: 4, a: 3, motivo: 'errori-del-disegnatore' } }
  const b = banco(t, { stretto: true, recuperi: [treni], chiudiVista: () => { chiusure++ } })
  const apri = b.q('.evo-recupero button')
  clic(apri)
  const foglio = b.q('dialog')
  assert.ok(foglio?.open)
  assert.ok(!b.q('.evo-main dialog'))
  assert.equal(foglio.getAttribute('aria-modal'), 'true')
  assert.equal(apri.getAttribute('aria-expanded'), 'true')
  foglio.dispatchEvent(Object.assign(new Event('keydown', { bubbles: true }), { key: 'Escape' }))
  assert.ok(!b.q('dialog'))
  assert.equal(apri.getAttribute('aria-expanded'), 'false')
  assert.equal(b.d.activeElement, apri)
  assert.equal(chiusure, 0)
  clic(b.q('.evo-chiudi-pagina'))
  assert.equal(chiusure, 1)
})

test('UNDO-POLICY-01 · solo destinazioni verificate, nessun invio da controlli smontati', async t => {
  const c = deploy()
  c.versioni[0].puoTornare = false
  c.versioni[1].statoVersione = 'IN_QUARANTENA'
  const b = banco(t, { c })
  assert.equal(b.q('.evo-v[data-versione="1"] button'), null)
  assert.equal(b.q('.evo-v[data-versione="2"] button'), null)
  const vecchio = b.q('.evo-toast button')
  b.monta(deploy(1))
  clic(vecchio)
  await turno()
  assert.equal(b.invii.length, 0)
  assert.equal(b.q('.evo-v.on b').textContent, 'v1')
})

for (const remoto of [true, false]) test('UNDO-POLICY-01 · foglio, Escape e PC stretto, remoto=' + remoto, async t => {
  const b = banco(t, { stretto: true, remoto })
  const apri = b.q('.evo-bp .evo-sm')
  assert.equal(apri.textContent, 'Versioni')
  assert.ok(!b.q('dialog'))
  clic(apri)
  const foglio = b.q('dialog')
  assert.equal(foglio.open, true)
  assert.equal(b.tutti('dialog .evo-v').length, 4)
  const azione = b.q('dialog .evo-v[data-versione="1"] button')
  assert.equal(spento(azione), remoto)
  if (remoto) {
    clic(azione)
    clic(b.q('.evo-toast button'))
    clic(b.q('.evo-striscia button'))
  }
  foglio.dispatchEvent(Object.assign(new Event('keydown', { bubbles: true }), { key: 'Escape' }))
  assert.ok(!b.q('dialog'))
  assert.ok(b.d.activeElement === apri)
  assert.deepEqual(b.invii, [])
  impostaLingua('en')
  b.ui.ritraduci()
  assert.equal(b.q('.evo-bp .evo-sm').textContent, 'Versions')
})

test('RECOVERY-SHEET-01 · dettagli e ritorno del fuoco sul telefono', t => {
  const treni = { ...deploy(3), nome:'Orari treni', recupero:{ da:4,a:3,motivo:'errori-del-disegnatore' } }
  const b = banco(t,{ stretto:true, recuperi:[treni] })
  const apri = b.q('.evo-recupero button')
  clic(apri)
  assert.ok(b.q('dialog')?.open)
  assert.match(b.q('dialog').textContent,/Orari treni · versione 4/u)
  clic(b.q('dialog button'))
  assert.equal(b.q('dialog'),null)
  assert.equal(b.d.activeElement,apri)
})

test('RECOVERY-01 · copia della guasta, anteprima in chat di origine e richiesta modificabile', async t => {
  const treni = { ...deploy(3), id: 'crz_treni001', nome: 'Orari treni', icona: 'train',
    recupero: { da: 4, a: 3, puoRiprovare: true } }
  treni.versioni[3].statoVersione = 'IN_QUARANTENA'
  const candidata = { ...treni, revisione: 'b'.repeat(64), inAttesa: 5, puoRiprendere: true,
    versioni: [...treni.versioni, { ...versione(5), statoVersione: 'IN_ATTESA' }] }
  const b = banco(t, { recuperi: [treni], apiGet: async () => ({ creazione: candidata }),
    rispondi: url => url.endsWith('/riprova') ? { id: treni.id, versioneProssima: 5, origine: 4 } : { id: treni.id, versione: 5 } })
  const [dettagli, riprova, ripara] = b.tutti('.evo-recupero button')
  clic(dettagli)
  assert.match(b.q('.evo-recupero').textContent, /cronologia/u)
  clic(ripara)
  await turno()
  assert.deepEqual(b.bozze, [[treni.id, 'Sistema la versione 4 di Orari treni.']])
  clic(riprova)
  await turno()
  assert.deepEqual(b.invii, [
    ['/api/v1/creazioni/crz_treni001/gestione/riprova', { ...versione(3), revisione: treni.revisione, guasta: versione(4) }],
    ['/api/v1/creazioni/crz_treni001/gestione/riprendi', { ...versione(5), revisione: candidata.revisione }],
  ])
  assert.equal(b.aperte.at(-1), 'origine')
})

test('UNDO-POLICY-01 · la nuova carta aspetta la chat giusta e conserva la versione attiva', async t => {
  const c = deploy()
  c.versioni[0].richiedeCarta = true
  c.versioni[0].puoTornare = false
  let chat
  const b = banco(t, { c, rispondi: () => { chat = b.aperte.at(-1); return { id: c.id, versione: 1, richiedeCarta: true } } })
  clic(b.q('.evo-v[data-versione="1"] button'))
  await turno()
  assert.equal(chat, 'origine')
  assert.deepEqual(b.invii, [['/api/v1/creazioni/crz_deploy01/gestione/torna', {
    ...versione(4), revisione: c.revisione, destinazione: versione(1),
  }]])
  assert.equal(b.q('.evo-v.on b').textContent, 'v4')
})

test('UNDO-POLICY-01 · una risposta tardiva non sostituisce la selezione successiva', async t => {
  const attesa = Promise.withResolvers()
  const b = banco(t, { rispondi: () => attesa.promise })
  clic(b.q('.evo-toast button'))
  b.monta({ ...deploy(), id: 'crz_spese001', nome: 'Spese' })
  attesa.resolve({ da: 4, a: 3, creazione: deploy(3) })
  await turno()
  assert.equal(b.q('.evo-bp h2').textContent, 'Spese')
})

test('RECOVERY-01 · nessuna buona, errore di integrità, nessuna riprova', async t => {
  const c = { ...deploy(), statoVisibile: 'GUASTA', recupero: { da: 4, a: null, motivo: 'ALTERATA', puoRiprovare: false } }
  c.versioni[3].statoVersione = 'IN_QUARANTENA'
  const b = banco(t, { recuperi: [c] })
  assert.match(b.q('.evo-recupero').textContent, /spenta/u)
  assert.doesNotMatch(b.q('.evo-recupero').textContent, /3 volte|Riprova/u)
})

test('GOOD-01 · una sola segnalazione per chiamata, distingue apertura e guasto', async () => {
  const invii = []
  const invia = async (url, corpo) => { invii.push([url, corpo]); return { recupero: null } }
  const c = deploy()
  for (const esito of ['completa','errore']) {
    assert.deepEqual(await segnalaApertura(invia, c, esito), { recupero: null })
  }
  assert.notEqual(invii[0][1].aperturaId, invii[1][1].aperturaId)
  for (const [i, [url, corpo]] of invii.entries()) {
    assert.equal(url, '/api/v1/creazioni/crz_deploy01/gestione/uso')
    assert.ok(corpo.aperturaId)
    assert.deepEqual(corpo, { ...versione(4), aperturaId: corpo.aperturaId, esito: i ? 'errore' : 'completa' })
  }
})

test('PLACEMENT-SEND-01 il messaggio esatto della pagina singola è leggibile prima del gesto', t => {
  const c = { ...deploy(1,null), nome:'Rilasci', capacita:{legge:[],rete:[],fa:[{id:'manda',capacita:'chat.send'}]} }
  c.versioni = c.versioni.slice(0,1)
  const {ui,vista,corpo,q} = banco(t,{stretto:true,c})
  ui.monta({vista,corpo,c,notifica:false,messaggio:'Riassumi i rilasci'})
  assert.equal(q('.evo-dl')?.textContent.includes('Invia «Riassumi i rilasci» in chat quando lo chiedi'),true)
  assert.equal(q('.evo-bp button use').getAttribute('href'),'#evo-menu')
  assert.equal(q('.evo-bp button').textContent,'')
  assert.equal(q('.evo-bp .evo-pill').textContent,'Accesa')
  ui.monta({vista,corpo,c:{...c,capacita:{...c.capacita,rete:['https://example.org']}},messaggio:'Riassumi i rilasci'})
  assert.equal(q('.evo-dl'),null)
})
