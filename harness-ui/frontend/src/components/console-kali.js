/*
 * La CONSOLE KALI di TALOS Cyber (B5-UI, 16/12/2026), spenta di serie dietro `funzioniCyberAccese`.
 * Bozzetto approvato dall'owner, alla lettera: `giudice/bozzetti/kali/kali-variante-B.html` (variante B, una colonna).
 * Sei stati: Kali non installata («spenta»), console con un ambito («ambito»), solo laboratorio («lab»), carta di conferma
 * («conferma»), creazione dell'ambito con la prova di proprietà («nuovoAmbito»), rifiuti spiegati («rifiuti»).
 *
 * ⛔ Decisioni dell'owner del 16/12: i comandi delicati si consentono con UN CLIC su «Consenti (una volta)» (niente pressione
 *    lunga); per i siti in produzione serve la seconda conferma scrivendo il nome del sito. Il clic deve essere della persona:
 *    un `click()` da script (`event.isTrusted === false`) non manda nulla. Il gettone monouso lo crea il SERVER su quella
 *    richiesta (`emettiConfermaUmana`, origine 'carta-interfaccia') e non torna mai alla pagina.
 */
import { t, tn } from './lingua.js';

const BASE = '/api/v1/cyber/kali';

/** Il nome del sito come lo confronta il server (`nomeSitoUguale`): spazi ai lati, maiuscole e punto finale non contano. */
export function nomeSitoNormale(testo) {
  return String(testo ?? '').trim().toLowerCase().replace(/\.$/u, '');
}
export function nomeSitoCombacia(scritto, sito) {
  const a = nomeSitoNormale(scritto);
  return a.length > 0 && a === nomeSitoNormale(sito);
}

function creaEl(doc) {
  return function el(tag, attributi, ...figli) {
    const nodo = doc.createElement(tag);
    for (const [k, v] of Object.entries(attributi || {})) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'classe') nodo.className = v;
      else if (k.startsWith('on')) nodo.addEventListener(k.slice(2), v);
      else if (k === 'testo') nodo.textContent = v;
      else nodo.setAttribute(k, v === true ? '' : String(v));
    }
    for (const f of figli.flat()) {
      if (f === null || f === undefined || f === false) continue;
      nodo.append(typeof f === 'string' || typeof f === 'number' ? doc.createTextNode(String(f)) : f);
    }
    return nodo;
  };
}

/** Il clic della persona: solo un evento vero del browser. Un `click()` o un `dispatchEvent` da script non vale. */
function soloClicVero(azione) {
  return (evento) => {
    if (!evento || evento.isTrusted !== true) return;
    azione(evento);
  };
}

function badge(el, testo, tipo) {
  return el('span', { classe: tipo ? `tk-badge tk-badge--${tipo}` : 'tk-badge' }, testo);
}

function bottone(el, testo, { tipo = 'secondary', piccolo = false, ...resto } = {}) {
  return el('button', { type: 'button', classe: `talos-button talos-button--${tipo}${piccolo ? ' talos-button--piccolo' : ''}`, ...resto }, testo);
}

function dettagli(el, titolo, righe) {
  return el('details', { classe: 'tk-avanzato' }, el('summary', null, titolo),
    el('dl', null, righe.flatMap(([dt, dd]) => [el('dt', null, dt), el('dd', null, dd)])));
}

function barraAlta(el, dati, azioni) {
  return el('div', { classe: 'tk-topbar', role: 'tablist', 'aria-label': t('cyber.barra.schede') },
    /* Giro 2: montata nel Terminale le schede sono quelle vere della striscia (Git Bash, PowerShell, Kali): qui non si ripetono morte. */
    ...(dati.incastonata === true ? [] : [
      el('span', { classe: 'tk-tab', role: 'tab', 'aria-selected': 'false' }, t('cyber.tab.gitBash')),
      el('span', { classe: 'tk-tab', role: 'tab', 'aria-selected': 'false' }, t('cyber.tab.powershell')),
      el('span', { classe: 'tk-tab tk-tab--on', role: 'tab', 'aria-selected': 'true' }, el('span', { classe: 'tk-punto', 'aria-hidden': 'true' }), t('cyber.tab.kali'))]),
    el('span', { classe: 'tk-spazio' }),
    badge(el, t('cyber.barra.modello', { nome: dati.modello ?? 'Claude' })),
    bottone(el, t('cyber.barra.fermaTutto'), { tipo: 'danger', piccolo: true, title: t('cyber.barra.fermaTuttoTitolo'), 'data-azione': 'ferma-tutto',
      onclick: soloClicVero(() => azioni.fermaTutto?.()) }));
}

function terminale(el, righe, { attesa = false } = {}) {
  const pre = el('pre', { classe: 'tk-terminale', 'aria-label': t('cyber.terminale.etichetta'), 'aria-live': 'polite' });
  for (const riga of righe) {
    const pezzi = Array.isArray(riga) ? riga : [riga];
    for (const p of pezzi) {
      if (typeof p === 'string') pre.append(p);
      else pre.append(el('span', { classe: `tk-${p.c}` }, p.t));
    }
    pre.append('\n');
  }
  if (attesa) pre.append(el('span', { classe: 'tk-a' }, t('cyber.terminale.attesa')), ' ');
  pre.append(el('span', { classe: 'tk-cursore', 'aria-hidden': 'true' }));
  return pre;
}

function esitoVoce(esito) {
  const e = String(esito ?? '');
  if (e === 'aspetta-conferma') return { testo: t('cyber.esito.aspetta'), c: 'at' };
  if (e === 'consentito') return { testo: t('cyber.esito.consentito'), c: 'ok' };
  if (e === 'fermato') return { testo: t('cyber.esito.fermato'), c: 'at' };
  if (e === 'ambito-attivo') return { testo: t('cyber.esito.ambito'), c: 'ok' };
  const finito = /^finito \((\d+)\)$/u.exec(e);
  if (finito) return { testo: t('cyber.esito.finito', { codice: finito[1] }), c: finito[1] === '0' ? 'ok' : 'no' };
  if (e.startsWith('rifiutato')) return { testo: e === 'rifiutato' ? t('cyber.esito.rifiutato') : e, c: 'no' };
  return { testo: e, c: '' };
}

function registro(el, reg, azioni) {
  const n = reg?.totale ?? 0;
  const integra = reg?.integra === true;
  const voci = (reg?.voci ?? []).slice().reverse();
  return el('details', { classe: 'tk-cassetto', open: true },
    el('summary', null, tn('cyber.registro.sommarioOne', 'cyber.registro.sommarioMany', n), el('span', { classe: integra ? 'tk-ok' : 'tk-no' }, integra ? t('cyber.registro.integra') : t('cyber.registro.rotta'))),
    el('section', { classe: 'tk-registro', 'aria-label': t('cyber.registro.titolo') },
      el('div', { classe: 'tk-registro-testa' }, el('h3', null, t('cyber.registro.titolo')), badge(el, tn('cyber.registro.vociOne', 'cyber.registro.vociMany', n))),
      el('div', { classe: integra ? 'tk-catena' : 'tk-catena tk-catena--rotta', role: 'status' },
        integra ? tn('cyber.registro.catenaOne', 'cyber.registro.catenaMany', n) : t('cyber.registro.catenaRotta'),
        integra ? el('small', null, t('cyber.registro.ultimoControllo')) : null),
      el('ol', { classe: 'tk-voci' }, voci.map((v) => {
        const esito = esitoVoce(v.esito);
        return el('li', { classe: 'tk-voce' },
          el('span', { classe: 'tk-ora' }, v.ora ?? ''),
          el('span', { classe: 'tk-chi' }, v.chi === 'persona' ? t('cyber.registro.persona', { n: v.n }) : t('cyber.registro.modello', { n: v.n })),
          el('span', { classe: `tk-esito${esito.c ? ` tk-${esito.c}` : ''}` }, esito.testo),
          el('code', null, v.comando ?? ''),
          el('span', { classe: 'tk-firma' }, v.n > 1 ? t('cyber.registro.firma', { n: v.n - 1 }) : t('cyber.registro.firmaPrima')));
      })),
      el('div', { classe: 'tk-registro-piede' },
        bottone(el, t('cyber.registro.esporta'), { piccolo: true, 'data-azione': 'esporta', onclick: soloClicVero(() => azioni.esportaRegistro?.()) }),
        bottone(el, t('cyber.registro.verifica'), { piccolo: true, 'data-azione': 'verifica', onclick: soloClicVero(() => azioni.verificaRegistro?.()) }),
        dettagli(el, t('cyber.dettagli.tecnici'), [
          [t('cyber.registro.firmaChiave'), t('cyber.registro.firmaTesto', { keyId: reg?.keyId ?? '—' })],
          [t('cyber.registro.ogniVoce'), t('cyber.registro.ogniVoceTesto')],
          [t('cyber.registro.verificaChiave'), t('cyber.registro.verificaTesto')],
          [t('cyber.registro.limiteChiave'), t('cyber.registro.limiteTesto')], // B4R5: il limite misurato (G12), detto onesto
        ]))));
}

function barraAmbito(el, ambito, azioni) {
  return el('div', { classe: 'tk-ambito-barra', 'data-parte': 'ambito' },
    el('span', { classe: 'tk-titolo' }, t('cyber.ambito.titolo', { nome: ambito.nome })),
    badge(el, t('cyber.ambito.firmato'), 'ok'),
    ambito.produzione ? badge(el, t('cyber.ambito.produzione'), 'attenzione') : null,
    ambito.scade ? badge(el, ambito.scade.giorni > 0 ? tn('cyber.ambito.scadeOne', 'cyber.ambito.scadeMany', ambito.scade.giorni, ambito.scade) : t('cyber.ambito.scadeOggi', ambito.scade)) : null,
    /* Giro 4 (verifica avversaria R4): i siti che il kernel tiene chiusi (prova assente o non riuscita) si dicono, non un ambito «attivo» muto */
    ambito.bloccati?.length ? el('span', { 'data-parte': 'bloccati', title: t('cyber.ambito.bloccatiTitolo') },
      badge(el, tn('cyber.ambito.bloccatiOne', 'cyber.ambito.bloccatiMany', ambito.bloccati.length, { siti: ambito.bloccati.join(', ') }), 'attenzione')) : null,
    el('span', { classe: 'tk-fine' }, bottone(el, ambito.aperto ? t('cyber.ambito.nascondi') : t('cyber.ambito.vedi'), { piccolo: true, 'aria-expanded': String(ambito.aperto === true),
      'data-azione': 'vedi-ambito', onclick: soloClicVero(() => azioni.vediAmbito?.()) })));
}

/** Giro 2: «Vedi ambito» del bozzetto B: siti (con la loro classe), porte, finestra e modo dell'ambito firmato, come li dice il server. */
const CLASSI_AMBITO = { attaccabile: 'attaccabile', 'solo-visita': 'soloVisita', vietato: 'vietato' };
function dettagliAmbito(el, ambito) {
  const pieno = ambito.pieno ?? {};
  const bersagli = Array.isArray(pieno.bersagli) ? pieno.bersagli : [];
  const quando = (x) => { const d = new Date(x); if (Number.isNaN(d.getTime())) return '—'; const due = (n) => String(n).padStart(2, '0'); return `${due(d.getDate())}/${due(d.getMonth() + 1)} ${due(d.getHours())}:${due(d.getMinutes())}`; };
  const righe = [
    [t('cyber.ambito.siti'), el('ul', { classe: 'tk-bersagli' }, bersagli.map((b) => el('li', null, el('code', null, String(b.host ?? '')),
      badge(el, t(`cyber.ambito.classe.${CLASSI_AMBITO[b.classe] ?? 'vietato'}`), b.classe === 'attaccabile' ? 'ok' : b.classe === 'vietato' ? 'no' : 'info'))))],
    [t('cyber.ambito.porte'), Array.isArray(pieno.porte) && pieno.porte.length > 0 ? pieno.porte.join(', ') : '80, 443'],
    pieno.finestra?.da && pieno.finestra?.a ? [t('cyber.ambito.finestra'), t('cyber.ambito.finestraTesto', { da: quando(pieno.finestra.da), a: quando(pieno.finestra.a) })] : null,
    [t('cyber.ambito.modalita'), ambito.produzione ? t('cyber.ambito.modalitaProduzione') : t('cyber.ambito.modalitaNormale')],
  ].filter(Boolean);
  return el('section', { classe: 'tk-scheda tk-ambito-dettagli', 'data-parte': 'ambito-dettagli', 'aria-label': t('cyber.ambito.dettagliTitolo') },
    el('h3', null, t('cyber.ambito.dettagliTitolo')),
    el('dl', null, righe.flatMap(([k, v]) => [el('dt', null, k), el('dd', null, v)])));
}

function barraLab(el, azioni) {
  return el('div', { classe: 'tk-ambito-barra tk-lab', 'data-parte': 'lab' },
    el('span', { classe: 'tk-titolo' }, t('cyber.lab.titolo')),
    badge(el, t('cyber.lab.nessuno'), 'info'),
    el('span', { classe: 'tk-sotto' }, t('cyber.lab.testo')),
    el('span', { classe: 'tk-fine' }, bottone(el, t('cyber.lab.crea'), { tipo: 'primary', piccolo: true, 'data-azione': 'crea-ambito', onclick: soloClicVero(() => azioni.creaAmbito?.()) })));
}

/* ---------- Stato 1: Kali non installata ---------- */
const MANCANZE_NOTE = new Set(['chiavi', 'registro', 'casa', 'servizio']);
const MOTIVI_SPENTE = new Set(['collegamento', 'troppo-grande']);
function statoSpenta(el, dati, azioni) {
  const inst = dati.installazione ?? {};
  const inCorso = dati.installazioneInCorso === true;
  const mancano = Array.isArray(dati.mancano) ? dati.mancano : [];
  const perche = dati.statoIlleggibile === true ? t('cyber.spenta.statoIlleggibile')
    : dati.spente === true ? t(MOTIVI_SPENTE.has(dati.motivo) ? `cyber.spenta.motivo.${dati.motivo}` : 'cyber.spenta.spente')
      : mancano.length > 0 ? t('cyber.spenta.nonDisponibile', { cosa: mancano.map((m) => t(`cyber.spenta.manca.${MANCANZE_NOTE.has(m) ? m : 'servizio'}`)).join(' · ') })
        : null;
  const fermo = perche !== null;
  return el('div', { classe: 'tk-pagina', 'data-stato': 'spenta' },
    el('section', { classe: 'tk-scheda' },
      badge(el, t('cyber.spenta.percorso')),
      el('h2', null, t('cyber.spenta.titolo')),
      el('p', null, t('cyber.spenta.testo')),
      el('div', { classe: 'tk-riquadri' },
        el('div', { classe: 'tk-riquadro' }, el('b', null, t('cyber.spenta.mega', { mb: inst.mb ?? 240 })), el('span', null, t('cyber.spenta.scarica'))),
        el('div', { classe: 'tk-riquadro' }, el('b', null, t('cyber.spenta.circa', { valore: inst.disco ?? '2 GB' })), el('span', null, t('cyber.spenta.disco'))),
        el('div', { classe: 'tk-riquadro' }, el('b', null, t('cyber.spenta.circa', { valore: inst.tempo ?? '4 min' })), el('span', null, t('cyber.spenta.tempo')))),
      el('ul', { classe: 'tk-elenco-punti' }, ['punto1', 'punto2', 'punto3', 'punto4'].map((k) => el('li', null, t(`cyber.spenta.${k}`)))),
      inst.spazioLiberoGb !== undefined ? el('p', { classe: 'tk-sotto' }, t('cyber.spenta.spazio', { gb: inst.spazioLiberoGb })) : null,
      /* B5 cablaggio: accese ma non disponibile ⇒ la Console dice CHE COSA manca, e «Accendi» resta fermo finché manca. */
      /* Giro 2: spente (o bloccate da un collegamento) e stato illeggibile lo dicono con parole loro; «Accendi» resta fermo. */
      fermo ? el('p', { classe: 'tk-sotto', role: 'status', 'data-parte': 'non-disponibile' }, perche) : null,
      el('div', { classe: 'tk-azioni' },
        bottone(el, inCorso ? t('cyber.spenta.inCorso') : t('cyber.spenta.accendi', { mb: inst.mb ?? 240 }), { tipo: 'primary', 'data-azione': 'installa', disabled: inCorso || fermo,
          onclick: soloClicVero(() => azioni.installa?.()) }),
        bottone(el, t('cyber.spenta.nonOra'), { tipo: 'ghost', onclick: soloClicVero(() => azioni.nonOra?.()) })),
      dettagli(el, t('cyber.dettagli.tecnici'), [
        [t('cyber.dettagli.immagine'), inst.immagine ?? 'kali-linux-2026.3-wsl-rootfs-amd64.wsl'],
        [t('cyber.dettagli.impronta'), `${inst.impronta ?? 'sha256'} ${t('cyber.dettagli.improntaNota')}`],
        [t('cyber.dettagli.controllo'), t('cyber.dettagli.controlloTesto')],
        [t('cyber.dettagli.nome'), t('cyber.dettagli.nomeTesto')],
        [t('cyber.dettagli.cartella'), inst.cartella ?? '%LOCALAPPDATA%\\TALOS\\kali'],
        [t('cyber.dettagli.dentro'), t('cyber.dettagli.dentroTesto')],
        [t('cyber.dettagli.strumenti'), t('cyber.dettagli.strumentiTesto')],
      ])));
}

/* ---------- Stato 3: la carta di conferma (un clic) e, in produzione, il nome del sito ---------- */
export function cartaConferma(el, carta, azioni) {
  const produzione = carta.produzione === true;
  const consenti = bottone(el, t('cyber.carta.consenti'), { tipo: 'primary', 'data-azione': 'consenti', disabled: produzione });
  const errore = el('p', { classe: 'tk-errore', role: 'alert', hidden: true }, t('cyber.carta.nomeSbagliato'));
  let campo = null;
  if (produzione) {
    campo = el('input', { type: 'text', autocomplete: 'off', spellcheck: 'false', 'aria-label': t('cyber.carta.scriviNome'), 'data-parte': 'nome-sito' });
    campo.addEventListener('input', () => {
      const ok = nomeSitoCombacia(campo.value, carta.sito);
      consenti.disabled = !ok;
      errore.hidden = ok || campo.value.trim().length === 0;
    });
  }
  consenti.addEventListener('click', soloClicVero(() => {
    if (produzione && !nomeSitoCombacia(campo?.value, carta.sito)) return;
    consenti.disabled = true;
    azioni.consenti?.(carta.id, produzione ? { nomeSito: campo.value } : {});
  }));
  return el('article', { classe: 'talos-approval', role: 'group', 'aria-label': t('cyber.carta.etichetta'), 'data-carta': carta.id },
    el('div', { classe: 'talos-approval__head' }, el('b', { classe: 'talos-approval__title' }, carta.titolo), badge(el, t('cyber.carta.serveSi'), 'attenzione')),
    el('div', { classe: 'talos-approval__why' },
      el('p', null, t('cyber.carta.su'), el('b', null, carta.sito ?? ''), carta.porta ? t('cyber.carta.porta', { porta: carta.porta }) : ' ', carta.spiegazione ?? ''),
      carta.perche ? el('p', { classe: 'tk-sotto' }, t('cyber.carta.perche', { perche: carta.perche })) : null),
    el('div', { classe: 'talos-approval__cmd' }, carta.comando ?? ''),
    produzione ? el('div', { classe: 'tk-seconda' },
      el('p', null, el('b', null, t('cyber.carta.secondaTitolo')), ' ', t('cyber.carta.secondaTesto')), campo, errore) : null,
    el('div', { classe: 'talos-approval__foot' },
      consenti,
      bottone(el, t('cyber.carta.rifiuta'), { 'data-azione': 'rifiuta', onclick: soloClicVero(() => azioni.rifiuta?.(carta.id)) }),
      el('span', { classe: 'talos-approval__foot-note' }, t('cyber.carta.nota'))),
    el('div', { classe: 'tk-carte' }, dettagli(el, t('cyber.dettagli.tecnici'), [
      [t('cyber.carta.categorie'), t('cyber.carta.categorieTesto')],
      [t('cyber.carta.gesto'), t('cyber.carta.gestoTesto')],
      [t('cyber.carta.rete'), t('cyber.carta.reteTesto')],
      [t('cyber.carta.registro'), t('cyber.carta.registroTesto')],
    ])));
}

/* ---------- Stato 4: nuovo ambito e prova di proprietà ---------- */
function statoNuovoAmbito(el, dati, azioni) {
  const n = dati.nuovo ?? {};
  const bersagli = n.bersagli ?? [];
  const prova = n.prova ?? null;
  /* Giro 3: il sito da provare è quello del codice chiesto al server (se c'è), se no il primo sito nuovo con un nome. */
  const daProvare = bersagli.find((b) => b.stato === 'daProvare' && b.host && b.host === prova?.dominio)
    ?? bersagli.find((b) => b.stato === 'daProvare' && b.host && !b.provato);
  const nome = el('input', { type: 'text', id: 'tk-nome-ambito', value: n.nome ?? '' });
  const da = el('input', { type: 'datetime-local', id: 'tk-da', value: n.da ?? '' });
  const a = el('input', { type: 'datetime-local', id: 'tk-a', value: n.a ?? '' });
  const produzione = el('input', { type: 'checkbox', 'data-parte': 'produzione' });
  produzione.checked = n.produzione === true;
  const primo = bersagli[0]?.host ?? '';
  const conferma = el('input', { type: 'text', autocomplete: 'off', 'aria-label': t('cyber.carta.scriviNome'), 'data-parte': 'conferma-nome' });
  const seconda = el('div', { classe: 'tk-seconda', hidden: !produzione.checked }, el('p', null, t('cyber.nuovo.secondaTesto')), conferma);
  const attiva = bottone(el, t('cyber.nuovo.attiva'), { tipo: 'primary', 'data-azione': 'attiva-ambito' });
  const aggiorna = () => {
    seconda.hidden = !produzione.checked;
    attiva.disabled = produzione.checked && !nomeSitoCombacia(conferma.value, primo);
  };
  produzione.addEventListener('change', aggiorna);
  conferma.addEventListener('input', aggiorna);
  aggiorna();
  attiva.addEventListener('click', soloClicVero(() => {
    if (produzione.checked && !nomeSitoCombacia(conferma.value, primo)) return;
    azioni.attivaAmbito?.({ nome: nome.value, bersagli: modulo().bersagli.filter((b) => b.host && (b.stato !== 'daProvare' || b.provato)).map((b) => ({ host: b.host, classe: b.classe })),
      porte: [80, 443], da: da.value, a: a.value, produzione: produzione.checked, confermaNome: produzione.checked ? conferma.value : undefined });
  }));
  /* Giro 2: l'istantanea del modulo, così «+ Aggiungi un sito» e «Salva bozza» non perdono quello che la persona ha scritto. */
  let radiceModulo = null;
  const modulo = () => {
    const scritti = new Map([...(radiceModulo?.querySelectorAll('[data-parte="sito-nuovo"]') ?? [])].map((x) => [Number(x.dataset.indice), x.value.trim()]));
    return { nome: nome.value, da: da.value, a: a.value, produzione: produzione.checked, prova: n.prova,
      bersagli: bersagli.map((b, i) => (scritti.has(i) ? { ...b, host: scritti.get(i) } : b)) };
  };
  const copia = (testo) => bottone(el, t('cyber.nuovo.copia'), { piccolo: true, onclick: soloClicVero(() => azioni.copia?.(testo)) });
  const statoBersaglio = (b) => {
    if (b.classe === 'attaccabile') return [badge(el, t('cyber.nuovo.attaccabile')), b.provato || b.stato === 'tuo' ? badge(el, t('cyber.nuovo.tuo'), 'ok') : badge(el, t('cyber.nuovo.daProvare'), 'attenzione')];
    if (b.classe === 'vietato') return [badge(el, t('cyber.nuovo.vietato'), 'no'), badge(el, t('cyber.nuovo.nessunaProva'))];
    return [badge(el, t('cyber.nuovo.soloVisita')), b.stato === 'daProvare' ? badge(el, t('cyber.nuovo.daProvare'), 'attenzione') : badge(el, t('cyber.nuovo.tuo'), 'ok')];
  };
  const parteProva = daProvare && prova && prova.dominio === daProvare.host ? [
    el('h3', null, t('cyber.nuovo.dimostra', { sito: daProvare.host })),
    el('p', { classe: 'tk-sotto' }, t('cyber.nuovo.dimostraSotto')),
    el('div', { classe: 'tk-schede-prova', role: 'tablist' },
      bottone(el, t('cyber.nuovo.schedaDns'), { piccolo: true, role: 'tab', 'aria-selected': 'true' }),
      bottone(el, t('cyber.nuovo.schedaFile'), { piccolo: true, role: 'tab', 'aria-selected': 'false' })),
    el('div', { classe: 'tk-prova' },
      el('ol', { classe: 'tk-passi' },
        el('li', null, t('cyber.nuovo.passo1')),
        el('li', null, t('cyber.nuovo.passo2'), el('div', { classe: 'tk-copia' }, el('code', null, prova.txt?.nome ?? ''), copia(prova.txt?.nome ?? '')),
          t('cyber.nuovo.passo3'), el('div', { classe: 'tk-copia' }, el('code', null, prova.txt?.valore ?? ''), copia(prova.txt?.valore ?? ''))),
        el('li', null, t('cyber.nuovo.passo4'))),
      el('div', { classe: 'tk-azioni' },
        bottone(el, t('cyber.nuovo.controlla'), { 'data-azione': 'controlla', onclick: soloClicVero(() => azioni.controllaProva?.({ dominio: daProvare.host, metodo: 'dns-txt' }, modulo())) }),
        prova.ultimoControllo ? (prova.provata ? badge(el, t('cyber.nuovo.trovato', { ora: prova.ultimoControllo }), 'ok') : badge(el, t('cyber.nuovo.nonTrovato', { ora: prova.ultimoControllo }))) : null),
      el('details', { classe: 'tk-avanzato' }, el('summary', null, t('cyber.nuovo.altroModo')),
        el('p', null, t('cyber.nuovo.file1'), ' ', el('code', null, prova.wellKnown?.url ?? '')),
        el('p', null, t('cyber.nuovo.file2'), ' ', el('code', null, prova.wellKnown?.contenuto ?? '')),
        el('p', { classe: 'tk-sotto' }, t('cyber.nuovo.file3')))),
  ] : [];
  radiceModulo = el('div', { classe: 'tk-pagina', 'data-stato': 'nuovoAmbito' });
  radiceModulo.append(
    el('section', { classe: 'tk-scheda' },
      el('h2', null, t('cyber.nuovo.titolo')),
      el('p', { classe: 'tk-sotto' }, t('cyber.nuovo.sotto')),
      el('div', { classe: 'tk-campo' }, el('label', { for: 'tk-nome-ambito' }, t('cyber.nuovo.nome')), nome),
      el('div', { classe: 'tk-campo' }, el('label', null, t('cyber.nuovo.siti')),
        el('ul', { classe: 'tk-bersagli' }, bersagli.map((b, i) => el('li', null, b.modificabile
          ? el('input', { type: 'text', value: b.host ?? '', autocomplete: 'off', spellcheck: 'false', 'data-parte': 'sito-nuovo', 'data-indice': String(i), 'aria-label': t('cyber.nuovo.sitoNuovo'), placeholder: 'shop.esempio.it',
              /* Giro 3 (bozzetto s4): scritto il sito, la console chiede subito il codice di prova al server. */
              onchange: (e) => { const host = e.target.value.trim(); if (host) azioni.chiediProva?.(modulo(), host, modulo); } })
          : el('code', null, b.host), ...statoBersaglio(b)))),
        el('div', null, bottone(el, t('cyber.nuovo.aggiungi'), { tipo: 'ghost', piccolo: true, 'data-azione': 'aggiungi-sito', onclick: soloClicVero(() => azioni.aggiungiSito?.(modulo())) }))),
      el('div', { classe: 'tk-riga2' },
        el('div', { classe: 'tk-campo' }, el('label', { for: 'tk-da' }, t('cyber.nuovo.da')), da),
        el('div', { classe: 'tk-campo' }, el('label', { for: 'tk-a' }, t('cyber.nuovo.a')), a)),
      el('label', { classe: 'tk-interruttore' }, produzione, el('i', { 'aria-hidden': 'true' }), t('cyber.nuovo.produzione')),
      ...parteProva,
      dettagli(el, t('cyber.dettagli.tecnici'), [
        [t('cyber.nuovo.file'), 'talos-ambito.json (schema talos.ambito.v1)'],
        [t('cyber.nuovo.porte'), '80, 443'],
        [t('cyber.nuovo.firma'), t('cyber.nuovo.firmaTesto')],
        [t('cyber.nuovo.senzaProva'), t('cyber.nuovo.senzaProvaTesto')],
        [t('cyber.nuovo.rifiutati'), t('cyber.nuovo.rifiutatiTesto')],
        [t('cyber.nuovo.valePer'), t('cyber.nuovo.valePerTesto')],
      ]),
      seconda,
      el('div', { classe: 'tk-azioni' }, attiva, bottone(el, t('cyber.nuovo.bozza'), { 'data-azione': 'salva-bozza', onclick: soloClicVero(() => azioni.salvaBozza?.(modulo())) }),
        n.bozzaSalvata ? el('span', { classe: 'tk-sotto', role: 'status', 'data-parte': 'bozza-salvata' }, t('cyber.nuovo.bozzaSalvata')) : null),
      n.errore ? el('p', { classe: 'tk-sotto', role: 'alert', 'data-parte': 'errore-ambito' }, n.errore) : null,
      daProvare && !daProvare.provato ? el('p', { classe: 'tk-sotto' }, t('cyber.nuovo.restaVietato', { sito: daProvare.host })) : null));
  return radiceModulo;
}

/* ---------- Stato 5: rifiuti spiegati ---------- */
function cartaRifiuto(el, r, azioni) {
  const admin = r.tipo === 'admin';
  return el('article', { classe: 'talos-approval talos-approval--rifiuto', role: 'group', 'aria-label': t('cyber.rifiuto.etichetta'), 'data-rifiuto': r.tipo },
    el('div', { classe: 'talos-approval__head' }, el('b', { classe: 'talos-approval__title' }, admin ? t('cyber.rifiuto.adminTitolo') : t('cyber.rifiuto.pacchettiTitolo')), badge(el, t('cyber.rifiuto.badge'), 'no')),
    el('div', { classe: 'talos-approval__cmd' }, r.comando ?? ''),
    el('div', { classe: 'talos-approval__why' },
      el('p', null, admin ? t('cyber.rifiuto.adminTesto') : t('cyber.rifiuto.pacchettiTesto')),
      admin && r.alternativa ? el('p', null, el('b', null, t('cyber.rifiuto.cosaPuoi')), ' ', t('cyber.rifiuto.cosaPuoiTesto')) : null),
    admin && r.alternativa ? el('div', { classe: 'talos-approval__cmd tk-ok' }, r.alternativa) : null,
    el('div', { classe: 'talos-approval__foot' },
      admin && r.alternativa ? bottone(el, t('cyber.rifiuto.usaNormale'), { tipo: 'primary', onclick: soloClicVero(() => azioni.usaAlternativa?.(r.alternativa)) }) : null,
      bottone(el, admin ? t('cyber.rifiuto.lasciaStare') : t('cyber.rifiuto.hoCapito'), { onclick: soloClicVero(() => azioni.chiudiRifiuto?.(r)) }),
      r.voce ? el('span', { classe: 'talos-approval__foot-note' }, t('cyber.rifiuto.giaScritto', { n: r.voce })) : null),
    admin ? null : el('div', { classe: 'tk-carte' }, dettagli(el, t('cyber.dettagli.tecnici'), [
      [t('cyber.rifiuto.sempre'), t('cyber.rifiuto.sempreTesto')],
      [t('cyber.rifiuto.perche'), t('cyber.rifiuto.percheTesto')],
    ])));
}

/**
 * Disegna la console nello stato `dati.stato` ('spenta' | 'ambito' | 'lab' | 'conferma' | 'nuovoAmbito' | 'rifiuti').
 * `azioni` riceve solo i clic veri della persona.
 */
export function disegnaConsoleKali(doc, dati, azioni = {}) {
  const el = creaEl(doc);
  const radice = el('div', { classe: 'talos-kali', 'data-stato': dati.stato });
  /* Giro 3 (bozzetto B): montata nel Terminale, badge del modello e «Ferma tutto» stanno nella striscia vera, non qui. */
  if (dati.incastonata !== true) radice.append(barraAlta(el, dati, azioni));
  if (dati.stato === 'spenta') { radice.append(statoSpenta(el, dati, azioni)); return radice; }
  if (dati.stato === 'nuovoAmbito') { radice.append(statoNuovoAmbito(el, dati, azioni)); return radice; }
  const colonna = el('div', { classe: 'tk-colonna' });
  const ambito = dati.ambito ?? null;
  colonna.append(ambito ? barraAmbito(el, ambito, azioni) : barraLab(el, azioni));
  if (ambito?.aperto) colonna.append(dettagliAmbito(el, ambito));
  const prima = [{ c: 'g', t: ambito ? t('cyber.terminale.reteAmbito', { nome: ambito.nome }) : t('cyber.terminale.reteLab') }];
  if (dati.stato === 'rifiuti') {
    const carte = el('div', { classe: 'tk-carte', 'data-parte': 'rifiuti' }, (dati.rifiuti ?? []).map((r) => cartaRifiuto(el, r, azioni)));
    colonna.append(terminale(el, [prima, ...(dati.terminale ?? [])]), carte);
  } else if (dati.stato === 'conferma' && dati.carta) {
    colonna.append(terminale(el, [prima, ...(dati.terminale ?? [])], { attesa: true }), el('div', { classe: 'tk-carte' }, cartaConferma(el, dati.carta, azioni)));
  } else {
    colonna.append(terminale(el, [prima, ...(dati.terminale ?? [])]));
  }
  if (dati.registro) colonna.append(registro(el, dati.registro, azioni));
  if (dati.avviso) colonna.append(el('p', { classe: 'tk-sotto tk-avviso', role: 'status', 'data-parte': 'avviso' }, dati.avviso));
  radice.append(colonna);
  return radice;
}

/** Converte la risposta di `GET stato` nella barra dell'ambito del bozzetto. */
export function ambitoPerLaBarra(ambito, ora = Date.now()) {
  if (!ambito) return null;
  let scade = null;
  if (ambito.finestra?.a) {
    const fine = new Date(ambito.finestra.a);
    const giorni = Math.max(0, Math.floor((fine.getTime() - ora) / 86_400_000));
    const due = (x) => String(x).padStart(2, '0');
    scade = { giorni, data: `${due(fine.getDate())}/${due(fine.getMonth() + 1)}`, ora: `${due(fine.getHours())}:${due(fine.getMinutes())}` };
  }
  const bloccati = (Array.isArray(ambito.bloccati) ? ambito.bloccati : []).map((b) => String(b?.bersaglio ?? '')).filter(Boolean);
  return { nome: ambito.nome, produzione: ambito.produzione === true, scade, bloccati };
}

/**
 * Monta la console in `contenitore`. `api(metodo, percorso, corpo)` torna i `data` dell'envelope o lancia.
 * Il server decide lo stato; questa vista non tiene gettoni (il gettone di conferma non arriva mai qui).
 */
const CHIAVE_BOZZA = 'talos.kali.bozzaAmbito';
const RIGA_PROMPT = (comando) => [{ c: 'p', t: 'talos@TALOS-Kali' }, ':', { c: 'd', t: '~' }, `$ ${comando}`];

/** Scarica un testo come file (un `<a download>` col Blob): nessuna finestra, nessun percorso scelto dalla pagina. */
function scaricaTesto(doc, nome, testo) {
  const vista = doc.defaultView;
  const url = vista.URL.createObjectURL(new vista.Blob([testo], { type: 'text/plain;charset=utf-8' }));
  const a = doc.createElement('a');
  a.href = url; a.download = nome; a.hidden = true;
  doc.body.append(a); a.click(); a.remove();
  vista.setTimeout(() => vista.URL.revokeObjectURL(url), 1000);
}

export function montaConsoleKali(contenitore, {
  api, doc = contenitore.ownerDocument, modello,
  /* Giro 2 (16/12/2026): il montaggio nel Terminale. `chiudi` = «Non ora»; `scarica`/`copia`/`archivio` si iniettano nelle prove. */
  incastonata = false, chiudi = null,
  scarica = (nome, testo) => scaricaTesto(doc, nome, testo),
  copia = (testo) => { try { void doc.defaultView?.navigator?.clipboard?.writeText(testo)?.catch?.(() => {}); } catch { /* niente appunti */ } },
  archivio = (() => { try { return doc.defaultView?.localStorage ?? null; } catch { return null; } })(),
} = {}) {
  let dati = { stato: 'spenta', modello };
  let ambitoAperto = false;
  const leggiBozza = () => { try { const b = JSON.parse(archivio?.getItem(CHIAVE_BOZZA) ?? 'null'); return b && typeof b === 'object' && Array.isArray(b.bersagli) ? b : null; } catch { return null; } };
  /* Giro 3: le carte dei rifiuti già chiuse dalla persona (numero di voce del registro): non tornano alla ricarica. */
  const rifiutiChiusi = new Set();
  const chiudiVoci = (lista) => { for (const r of lista) if (Number.isInteger(r?.voce)) rifiutiChiusi.add(r.voce); };
  /* Giro 3: la risposta della prova arriva mentre la persona sta cliccando (il campo perde il fuoco proprio sul clic):
     ridisegnare a meta clic farebbe sparire il bottone premuto. Il disegno aspetta il rilascio; la prova piu recente non si perde. */
  let premuto = false; let disegnoInSospeso = false; let giri = 0;
  const rilascia = () => { if (!premuto) return; premuto = false; if (disegnoInSospeso) { disegnoInSospeso = false; setTimeout(() => disegna(), 0); } };
  contenitore.addEventListener?.('pointerdown', () => { premuto = true; doc.addEventListener?.('pointerup', rilascia, { capture: true, once: true }); doc.addEventListener?.('pointercancel', rilascia, { capture: true, once: true }); }, true);
  const disegnaQuandoLibero = () => { if (premuto) disegnoInSospeso = true; else disegna(); };
  const fondi = (m) => ({ ...m, prova: dati.nuovo?.prova ?? m?.prova ?? null, errore: dati.nuovo?.errore ?? null });
  const dopoRifiuto = (resto) => { dati = { ...dati, rifiuti: resto, stato: resto.length > 0 ? 'rifiuti' : dati.ambito ? 'ambito' : 'lab' }; disegna(); };
  const azioni = {
    installa: async () => { await api('POST', `${BASE}/installa`, {}); await ricarica(); },
    fermaTutto: async () => { await api('POST', `${BASE}/ferma`, {}); await ricarica(); },
    consenti: async (id, corpo) => {
      try { await api('POST', `${BASE}/carte/${encodeURIComponent(id)}/consenti`, corpo); } catch { /* la carta resta: il server ha detto no */ }
      await ricarica();
    },
    rifiuta: async (id) => { await api('POST', `${BASE}/carte/${encodeURIComponent(id)}/rifiuta`, {}); await ricarica(); },
    verificaRegistro: async () => { await ricarica(); },
    creaAmbito: () => { dati = { ...dati, stato: 'nuovoAmbito', nuovo: dati.nuovo ?? leggiBozza() ?? { bersagli: [] } }; disegna(); },
    chiediProva: async (modulo, host, moduloVivo) => {
      if (dati.nuovo?.prova?.dominio === host) return;
      dati = { ...dati, nuovo: fondi(modulo) };
      const giro = giri;
      let esito;
      try { esito = { prova: await api('POST', `${BASE}/ambito/prova`, { dominio: host }), errore: null }; }
      catch { esito = { errore: t('cyber.nuovo.provaFallita', { sito: host }) }; }
      /* Se nel frattempo nessuno ha ridisegnato, il modulo a schermo e quello vero: si rilegge, cosi niente di scritto si perde. */
      const base = giro === giri && typeof moduloVivo === 'function' ? fondi(moduloVivo()) : dati.nuovo;
      dati = { ...dati, nuovo: { ...base, ...esito } };
      disegnaQuandoLibero();
    },
    controllaProva: async (corpo, modulo) => {
      if (modulo) dati = { ...dati, nuovo: fondi(modulo) };
      const esito = await api('POST', `${BASE}/ambito/controlla`, corpo);
      const ora = new Date(esito.controllatoAlle ?? Date.now());
      dati.nuovo = { ...dati.nuovo, prova: { ...(dati.nuovo?.prova ?? {}), provata: esito.provata === true, ultimoControllo: `${String(ora.getHours()).padStart(2, '0')}:${String(ora.getMinutes()).padStart(2, '0')}` },
        bersagli: (dati.nuovo?.bersagli ?? []).map((b) => (b.host === corpo.dominio && esito.provata === true ? { ...b, provato: true } : b)) };
      disegna();
    },
    attivaAmbito: async (corpo) => {
      try { await api('POST', `${BASE}/ambito`, corpo); } catch { dati = { ...dati, nuovo: { ...dati.nuovo, errore: t('cyber.nuovo.attivaFallita') } }; disegna(); return; }
      await ricarica();
    },
    copia: (testo) => copia(testo),
    /* Giro 2: le azioni del bozzetto B che erano vuote. */
    nonOra: () => { chiudi?.(); },
    vediAmbito: () => { ambitoAperto = !ambitoAperto; if (dati.ambito) dati = { ...dati, ambito: { ...dati.ambito, aperto: ambitoAperto } }; disegna(); },
    aggiungiSito: (modulo) => {
      dati = { ...dati, nuovo: { ...fondi(modulo), bozzaSalvata: false, bersagli: [...(modulo?.bersagli ?? []), { host: '', classe: 'solo-visita', stato: 'daProvare', modificabile: true }] } };
      disegna();
      [...contenitore.querySelectorAll('[data-parte="sito-nuovo"]')].at(-1)?.focus();
    },
    salvaBozza: (modulo) => {
      const { nome = '', da = '', a = '', produzione = false, bersagli = [] } = modulo ?? {};
      const bozza = { nome, da, a, produzione: produzione === true, bersagli: bersagli.filter((b) => b && typeof b.host === 'string').map((b) => ({ host: b.host, classe: b.classe, stato: b.stato, ...(b.modificabile ? { modificabile: true } : {}) })) };
      let salvata = false;
      try { archivio?.setItem(CHIAVE_BOZZA, JSON.stringify(bozza)); salvata = Boolean(archivio); } catch { /* quota o finestra privata */ }
      dati = { ...dati, nuovo: { ...fondi(modulo), bozzaSalvata: salvata } };
      disegna();
    },
    esportaRegistro: async () => {
      try {
        const e = await api('GET', `${BASE}/registro/esporta`);
        if (!e || typeof e.nome !== 'string' || typeof e.testo !== 'string') throw new Error('esportazione vuota');
        scarica(e.nome, e.testo);
        scarica(e.nome.replace(/\.jsonl$/u, '') + '.chiave-pubblica.txt', t('cyber.registro.chiaveFile', { keyId: e.keyId ?? '—', chiave: e.chiavePubblica ?? '—' }));
        dati = { ...dati, avviso: t('cyber.registro.esportato', { nome: e.nome }) };
      } catch { dati = { ...dati, avviso: t('cyber.registro.esportaFallito') }; }
      disegna();
    },
    usaAlternativa: (alternativa) => {
      copia(alternativa);
      dati = { ...dati, terminale: [...(dati.terminale ?? []), RIGA_PROMPT(alternativa)], avviso: t('cyber.rifiuto.copiata') };
      chiudiVoci((dati.rifiuti ?? []).filter((r) => r.alternativa === alternativa));
      dopoRifiuto((dati.rifiuti ?? []).filter((r) => r.alternativa !== alternativa));
    },
    chiudiRifiuto: (r) => { chiudiVoci([r]); dopoRifiuto((dati.rifiuti ?? []).filter((x) => x !== r)); },
  };
  function disegna() {
    giri += 1;
    contenitore.replaceChildren(disegnaConsoleKali(doc, { ...dati, incastonata }, azioni));
  }
  async function ricarica() {
    let stato;
    /* Giro 2: se la domanda dello stato fallisce, la Console non inventa «accese, manca il servizio»: dice che non riesce a leggerlo. */
    try { stato = await api('GET', `${BASE}/stato`); } catch { stato = null; }
    if (!stato || typeof stato !== 'object') {
      dati = { stato: 'spenta', modello, statoIlleggibile: true };
    } else if (stato.acceso !== true) {
      dati = { stato: 'spenta', modello, spente: true, motivo: typeof stato.motivo === 'string' ? stato.motivo : null };
    } else if (stato.disponibile === false) {
      dati = { stato: 'spenta', modello, mancano: Array.isArray(stato.mancano) && stato.mancano.length > 0 ? stato.mancano : ['servizio'] };
    } else if (!stato.installata) {
      dati = { stato: 'spenta', modello, installazioneInCorso: stato.installazioneInCorso === true };
    } else {
      const [reg, carte, rifiutiServer] = await Promise.all([api('GET', `${BASE}/registro`).catch(() => null), api('GET', `${BASE}/carte`).catch(() => []),
        api('GET', `${BASE}/rifiuti`).catch(() => [])]);
      /* Giro 3 (bozzetto s5): le carte dei rifiuti le manda il server (ultimi 30 minuti, senza segreti); quelle chiuse non tornano. */
      const rifiuti = (Array.isArray(rifiutiServer) ? rifiutiServer : []).filter((r) => r && typeof r === 'object' && !rifiutiChiusi.has(r.voce));
      const barra = ambitoPerLaBarra(stato.ambito);
      const ambito = barra ? { ...barra, pieno: stato.ambito, aperto: ambitoAperto } : null;
      const carta = Array.isArray(carte) && carte.length > 0 ? carte[0] : null;
      dati = { stato: carta ? 'conferma' : rifiuti.length > 0 ? 'rifiuti' : ambito ? 'ambito' : 'lab', modello, ambito, carta, rifiuti, registro: reg, terminale: dati.terminale ?? [], avviso: dati.avviso ?? null };
    }
    disegna();
    return dati;
  }
  disegna();
  /** I rifiuti spiegati (bozzetto s5): li mostra chi li riceve (il terminale di Kali), con «Usa la versione normale» e «Ho capito». */
  function mostraRifiuti(lista) { dati = { ...dati, stato: 'rifiuti', rifiuti: Array.isArray(lista) ? lista : [] }; disegna(); }
  return { ricarica, disegna, mostraRifiuti, fermaTutto: azioni.fermaTutto, get dati() { return dati; } };
}
