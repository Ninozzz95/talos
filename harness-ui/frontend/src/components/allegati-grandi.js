/*
 * Riga 8 del registro dell owner (PC 0.2.7, scelta A del 05/12/2026): gli allegati grandi nella schermata.
 * - `caricaAPezzi`: pezzi da 8 MiB con ripresa (POST apre, PUT con Content-Range, HEAD dà l offset dopo uno stacco, DELETE annulla).
 * - `chipCaricamento`: il chip del compositore mentre il file sale, con la grammatica della Chat (la riga degli allegati): anello di
 *   avanzamento, percentuale e MB, «⋯» con Annulla e Riprova, lo stesso menu col tasto destro. Niente controlli nativi.
 * - `pannelloAllegati`: Impostazioni › Dati, «Allegati: usati X di Y», le chat più pesanti prima, le pulizie.
 * Concorrenti: Lobe a pezzi con la barra (`lobe-chat-2026-10-23/src/services/upload.ts:15-17,281-283`), Codex 5 tentativi
 * (`codex-2026-12-02/codex-rs/codex-api/src/files.rs:24`), Hermes un POST solo (`hermes_cli/web_routers/uploads.py:22-55`).
 */
import { TETTI_ALLEGATI_CONDIVISI, megabyte } from '../../../src/allegati-tetti.mjs';

const TENTATIVI = 5; // come Codex (`files.rs:24`): dopo, il chip resta in errore con Riprova
const attesa = (ms, segnale) => new Promise((risolvi) => {
  const t = setTimeout(risolvi, ms);
  segnale?.addEventListener?.('abort', () => { clearTimeout(t); risolvi(); }, { once: true });
});

async function corpoJson(risposta) { try { return await risposta.json(); } catch { return null; } }

/**
 * Carica `file` a pezzi. `stato` è l oggetto del chip (`{ caricamentoId?, inviati, totale, fase }`): si aggiorna mentre sale e serve a Riprova,
 * che richiama la funzione con lo stesso `stato` e riparte dall offset del server. Ritorna la ricevuta (`data` della risposta 201).
 */
export async function caricaAPezzi({ file, stato, api, fetchFn = fetch, onProgresso = () => {}, segnale = null, attendi = attesa }) {
  /* un file vuoto non ha pezzi: il chiamante lo manda col POST in un colpo di sempre */
  if (file.size === 0) throw Object.assign(new Error('empty file'), { stato: 400 });
  stato.totale = file.size;
  stato.fase = 'in-corso';
  if (!stato.caricamentoId) {
    const r = await fetchFn(api('/api/v1/chat-files'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ nome: file.name, bytes: file.size }), signal: segnale });
    const j = await corpoJson(r);
    if (!r.ok || !j?.ok) throw Object.assign(new Error(j?.error?.message || 'upload refused'), { stato: r.status, motivo: j?.error?.reason ?? null });
    stato.caricamentoId = j.data.caricamentoId;
    stato.inviati = 0;
  }
  const url = api(`/api/v1/chat-files/${stato.caricamentoId}`);
  const pezzo = TETTI_ALLEGATI_CONDIVISI.bytePerPezzo;
  let falliti = 0;
  /* giro 2 (R8): dopo uno stacco o un 409 senza offset, si aspetta e si chiede l offset vero al server (HEAD); un 404 lì è un caricamento finito o tolto */
  const chiediOffset = async () => {
    const testa = await fetchFn(url, { method: 'HEAD', signal: segnale });
    if (testa.status === 404) { stato.caricamentoId = null; stato.inviati = 0; stato.fase = 'errore'; throw Object.assign(new Error('upload expired'), { stato: 404 }); }
    const offset = Number(testa.headers.get('Upload-Offset') ?? Number.NaN);
    if (testa.ok && Number.isSafeInteger(offset) && offset >= 0 && offset <= file.size) stato.inviati = offset;
  };
  const riprova = async (motivo) => {
    falliti += 1;
    if (falliti > TENTATIVI) { stato.fase = 'errore'; throw motivo; }
    await attendi(Math.min(8000, 500 * 2 ** (falliti - 1)), segnale);
    if (segnale?.aborted) throw Object.assign(new Error('aborted'), { annullato: true });
    try { await chiediOffset(); } catch (e) { if (e?.stato === 404) throw e; }
    onProgresso(stato);
  };
  for (;;) {
    if (segnale?.aborted) throw Object.assign(new Error('aborted'), { annullato: true });
    /* R7: il server ha già tutto (la risposta all ultimo pezzo si era persa): si rimanda l ultimo pezzo, che ridà la stessa ricevuta */
    const inizio = stato.inviati >= file.size ? Math.max(0, file.size - (file.size % pezzo || pezzo)) : stato.inviati;
    const fine = Math.min(file.size, inizio + pezzo) - 1;
    let risposta;
    try {
      risposta = await fetchFn(url, { method: 'PUT', headers: { 'Content-Type': 'application/octet-stream', 'Content-Range': `bytes ${inizio}-${fine}/${file.size}` }, body: file.slice(inizio, fine + 1), signal: segnale });
    } catch (rotto) {
      if (segnale?.aborted) throw Object.assign(new Error('aborted'), { annullato: true });
      /* dopo uno stacco l offset lo dice il server: i byte arrivati restano */
      await riprova(Object.assign(rotto instanceof Error ? rotto : new Error(String(rotto)), { rete: true }));
      continue;
    }
    const j = await corpoJson(risposta);
    if (risposta.status === 409) {
      /* R8: `Number(null)` era 0 e il giro ripartiva da capo, senza attesa né tetto. Senza un offset valido: attesa, HEAD, tetto dei tentativi */
      const intestazione = risposta.headers.get('Upload-Offset');
      const offset = intestazione === null ? Number.NaN : Number(intestazione);
      if (Number.isSafeInteger(offset) && offset >= 0 && offset <= file.size && offset !== inizio) { stato.inviati = offset; onProgresso(stato); continue; }
      await riprova(Object.assign(new Error(j?.error?.message || 'upload busy'), { stato: 409, motivo: j?.error?.reason ?? null }));
      continue;
    }
    if (risposta.status === 404) { stato.caricamentoId = null; stato.inviati = 0; } // R6: il caricamento non c è più: Riprova ne apre uno nuovo
    if (!risposta.ok || !j?.ok) { stato.fase = 'errore'; throw Object.assign(new Error(j?.error?.message || 'upload failed'), { stato: risposta.status, motivo: j?.error?.reason ?? null }); }
    falliti = 0;
    if (risposta.status === 201) { stato.inviati = file.size; stato.fase = 'fatto'; onProgresso(stato); return j.data; }
    stato.inviati = Number(j.data?.offset) || fine + 1;
    onProgresso(stato);
  }
}

/** Annulla dal chip: il caricamento si ferma e la cartella se ne va subito dal server. */
export async function annullaCaricamento({ stato, api, fetchFn = fetch }) {
  if (!stato?.caricamentoId) return;
  try { await fetchFn(api(`/api/v1/chat-files/${stato.caricamentoId}`), { method: 'DELETE' }); } catch { /* la pulizia delle 24 ore lo toglie comunque */ }
  stato.caricamentoId = null;
}

const SVG = 'http://www.w3.org/2000/svg';
const RAGGIO = 9;
const CIRCONFERENZA = 2 * Math.PI * RAGGIO;

/** Percentuale intera e testo dei MB («12,3 di 256 MB»), dati alla lingua dal chiamante. */
export function misureDelChip(stato) {
  const totale = Math.max(0, Number(stato?.totale) || 0);
  const inviati = Math.min(totale, Math.max(0, Number(stato?.inviati) || 0));
  return { percento: totale > 0 ? Math.floor((inviati / totale) * 100) : 0, mbInviati: megabyte(inviati), mbTotali: megabyte(totale) };
}

/**
 * Il chip di un file che sale. `tr(chiave, valori)` traduce; `onAnnulla`, `onRiprova` dal menu «⋯» o dal tasto destro.
 * Ritorna l elemento `li` con `aggiorna(stato)` per i passi successivi.
 */
export function chipCaricamento({ nome, stato, tr, onAnnulla, onRiprova, apriMenu, locale = 'en-US' }) {
  const li = document.createElement('li');
  li.className = 'talos-allegati__voce talos-allegati__voce--carica';
  li.dataset.caricamento = '';
  const anello = document.createElementNS(SVG, 'svg');
  anello.setAttribute('viewBox', '0 0 24 24');
  anello.setAttribute('class', 'talos-anello');
  anello.setAttribute('aria-hidden', 'true');
  const fondo = document.createElementNS(SVG, 'circle');
  const arco = document.createElementNS(SVG, 'circle');
  for (const c of [fondo, arco]) { c.setAttribute('cx', '12'); c.setAttribute('cy', '12'); c.setAttribute('r', String(RAGGIO)); }
  fondo.setAttribute('class', 'talos-anello__fondo');
  arco.setAttribute('class', 'talos-anello__arco');
  arco.setAttribute('stroke-dasharray', String(CIRCONFERENZA));
  anello.append(fondo, arco);
  const testoNome = document.createElement('span');
  testoNome.className = 'talos-allegati__nome';
  testoNome.textContent = nome;
  testoNome.title = nome;
  const misura = document.createElement('span');
  misura.className = 'talos-allegati__costo';
  const altro = document.createElement('button');
  altro.type = 'button';
  altro.className = 'talos-allegati__altro';
  altro.textContent = '⋯';
  altro.setAttribute('aria-haspopup', 'menu');
  altro.setAttribute('aria-label', tr('app.attachments.upload.more', { nome }));
  /* giro 2 (parita): dopo un 413 o un 507 (`stato.definitivo`) Riprova non serve, il file non entrera finche non cambia qualcosa */
  const voci = () => (stato.fase === 'errore' && !stato.definitivo
    ? [{ id: 'riprova', etichetta: tr('app.attachments.upload.retry'), azione: onRiprova }, { id: 'annulla', etichetta: tr('app.attachments.upload.cancel'), azione: onAnnulla }]
    : [{ id: 'annulla', etichetta: tr('app.attachments.upload.cancel'), azione: onAnnulla }]);
  altro.addEventListener('click', (e) => { e.stopPropagation(); apriMenu(altro, voci()); });
  li.addEventListener('contextmenu', (e) => { e.preventDefault(); apriMenu({ x: e.clientX, y: e.clientY }, voci()); });
  li.append(anello, testoNome, misura, altro);
  const numero = (n) => n.toLocaleString(locale, { maximumFractionDigits: 1 });
  li.aggiorna = (s) => {
    const { percento, mbInviati, mbTotali } = misureDelChip(s);
    arco.setAttribute('stroke-dashoffset', String(CIRCONFERENZA * (1 - percento / 100)));
    li.classList.toggle('talos-allegati__voce--errore', s.fase === 'errore');
    li.setAttribute('aria-label', tr('app.attachments.upload.progressLabel', { nome, percento }));
    misura.textContent = s.fase === 'errore'
      ? tr('app.attachments.upload.stopped', { percento })
      : tr('app.attachments.upload.progress', { percento, inviati: numero(mbInviati), totale: numero(mbTotali) });
  };
  li.aggiorna(stato);
  return li;
}

/** Oltre 1 GB i gigabyte con un decimale (come Esplora risorse: 1 GB = 1024³ byte, gli stessi dei tetti), sotto la grandezza dell app. */
export function grandezzaDelloSpazio(byte, grandezza, locale) {
  const n = Number(byte) || 0;
  if (n < 1024 ** 3) return grandezza(n);
  return `${new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(Math.round((n / 1024 ** 3) * 10) / 10)} GB`;
}

/** Impostazioni › Dati: lo spazio degli allegati. `apiGet`/`apiPost` del client; `grandezza(byte)` in parole; `conferma(testo)` → bool. */
export async function disegnaPannelloAllegati(contenitore, { apiGet, apiPost, tr, trn, grandezza, conferma, locale }) {
  if (!contenitore) return;
  const gb = (byte) => grandezzaDelloSpazio(byte, grandezza, locale);
  let uso;
  try { uso = await apiGet('/api/v1/attachments/usage'); } catch { contenitore.replaceChildren(riga('p', 'muted-copy', tr('app.settings.attachments.unavailable'))); return; }
  /* giro 2 (parita): «(1 file)», mai «(1 files)». Giro 3 (cancello LINGUA-7-04): due voci `…One`/`…Many`; con `trn` (il `tn()` della pagina)
     sceglie la regola del plurale della lingua, senza (una prova con un `tr` finto) uno solo è `…One` */
  /* 12/12: le due voci si scrivono intere (mai la base `…used` da completare), così il cancello LINGUA-1-LETTERALI le ritrova nel dizionario */
  const conFile = ([uno, molti], n, valori) => (typeof trn === 'function'
    ? trn(uno, molti, n, { ...valori, file: n })
    : tr(Number(n) === 1 ? uno : molti, { ...valori, file: n }));
  const ridisegna = () => disegnaPannelloAllegati(contenitore, { apiGet, apiPost, tr, trn, grandezza, conferma, locale }); // con la lingua, anche dopo una pulizia
  const testa = riga('p', 'talos-allegati-spazio__uso', conFile(['app.settings.attachments.usedOne', 'app.settings.attachments.usedMany'], uso.file, { usati: gb(uso.byte), tetto: gb(uso.tetto) }));
  const barra = document.createElement('div');
  barra.className = 'talos-allegati-spazio__barra';
  barra.setAttribute('role', 'meter');
  barra.setAttribute('aria-valuemin', '0');
  barra.setAttribute('aria-valuemax', String(uso.tetto));
  barra.setAttribute('aria-valuenow', String(uso.byte));
  barra.setAttribute('aria-label', testa.textContent);
  const pieno = document.createElement('span');
  pieno.style.width = `${Math.min(100, uso.tetto > 0 ? (uso.byte / uso.tetto) * 100 : 0).toFixed(1)}%`;
  barra.append(pieno);
  const disco = riga('p', 'talos-allegati-spazio__disco', uso.liberiSulDisco == null ? tr('app.settings.attachments.diskUnknown')
    : tr('app.settings.attachments.disk', { liberi: gb(uso.liberiSulDisco), minimi: gb(uso.liberiMinimi) }));
  const elenco = document.createElement('ul');
  elenco.className = 'talos-allegati-spazio__elenco';
  for (const c of uso.perChat ?? []) {
    const li = document.createElement('li');
    li.append(riga('span', 'talos-allegati-spazio__chat', c.titolo || tr('app.settings.attachments.untitled')),
      riga('span', 'muted-copy', conFile(['app.settings.attachments.chatSizeOne', 'app.settings.attachments.chatSizeMany'], c.file, { grandezza: gb(c.byte) })));
    const togli = document.createElement('button');
    togli.type = 'button';
    togli.className = 'talos-button talos-button--danger talos-button--sm';
    togli.textContent = tr('app.settings.attachments.deleteChat');
    togli.addEventListener('click', async () => {
      if (!(await conferma(tr('app.settings.attachments.deleteChatConfirm', { titolo: c.titolo || tr('app.settings.attachments.untitled') })))) return;
      await apiPost('/api/v1/attachments/cleanup', { cosa: 'chat', sessionId: c.sessionId }).catch(() => {});
      await ridisegna();
    });
    li.append(togli);
    elenco.append(li);
  }
  /* giro 2 (parita): i file caricati e non ancora mandati in una chat contano nell uso (come per l attrezzo `allegati_spazio`): si dicono */
  const nonMandati = Number(uso.senzaChat?.file) || 0;
  if (nonMandati > 0) elenco.append(riga('li', 'muted-copy', conFile(['app.settings.attachments.notSentOne', 'app.settings.attachments.notSentMany'], nonMandati, { grandezza: gb(uso.senzaChat.byte) })));
  if (!(uso.perChat ?? []).length && nonMandati === 0) elenco.append(riga('li', 'muted-copy', tr('app.settings.attachments.none')));
  const pulisci = document.createElement('button');
  pulisci.type = 'button';
  pulisci.className = 'talos-button talos-button--secondary';
  pulisci.textContent = tr('app.settings.attachments.cleanDeleted');
  pulisci.addEventListener('click', async () => {
    await apiPost('/api/v1/attachments/cleanup', { cosa: 'chat-cancellate' }).catch(() => {});
    await ridisegna();
  });
  const azioni = document.createElement('div');
  azioni.className = 'provider-actions';
  azioni.append(pulisci);
  contenitore.replaceChildren(testa, barra, disco, elenco, azioni);
}

function riga(tag, classe, testo) { const el = document.createElement(tag); if (classe) el.className = classe; el.textContent = testo; return el; }
