import { totaleFinale } from './protezioni.mjs';

export const NOME_PORTAFOGLIO = /^(?:PayPal|Apple Pay|Google Pay)$/iu;
const ARTICOLO = /^([1-9]\d{0,3})\s*[×x]\s+([\p{L}\d][\p{L}\d .,'+()/-]{0,80})(?:\s*·\s*[\d.,]+ ?(?:€|EUR|USD|GBP|CHF))?$/iu;
const CONSEGNA = /^(?:spedizione|shipping|delivery|consegna) [\p{L}\d .,'+€$£/-]{1,80}$/iu;
const CARTA = /^(?:(?:visa|mastercard|amex|maestro|discover)\s+)?(?:[•*·]\s?){2,}(?:\d{2}|\d{4})$/iu;
const RICEVUTA = /^(?:pagamento completato · ricevuta|payment completed · receipt) #([a-z0-9-]{4,48})(?: · (.+))?$/iu;

export function origineFresca(valore) {
  if (typeof valore !== 'string' || !/^https?:\/\//iu.test(valore) || /[\s\\…]/u.test(valore)) return null;
  try {
    const u = new URL(valore);
    return u.username || u.password ? null : u.origin;
  } catch { return null; }
}

export function dettagliCassa(s) {
  const righe = (Array.isArray(s?.elementi) ? s.elementi : []).filter((e) => e && !e.riservato && !e.nascosto);
  const nomi = righe.map((e) => String(e.nome ?? '').trim());
  const articoli = nomi.filter((x) => ARTICOLO.test(x));
  const spedizioni = nomi.filter((x) => CONSEGNA.test(x));
  const spedizione = spedizioni.length === 1 ? spedizioni[0] : null;
  const dominio = Object.hasOwn(s, 'origineFresca') ? s.origineFresca : s.origine ?? s.dominio ?? null;
  const pagamentoAttivo = righe.some((e) => e.ruolo === 'pulsante' && e.stato?.attivo !== false
    && /^(?:paga|pay|acquista|buy|place order|conferma ordine)\b/iu.test(e.nome));
  const testi = righe.filter(e => e.ruolo === 'testo' && e.nellaPagina).map(e => String(e.nome ?? '').trim());
  const prove = testi.map(x => RICEVUTA.exec(x)).filter(Boolean);
  const ricevute = prove.map(m => m[1].toUpperCase());
  const oraRicevuta = prove.length === 1 ? prove[0][2] : null;
  // Un numero può comparire nella cassa o nella cronologia anche senza la dicitura «pagamento completato».
  const ordini = nomi.flatMap(x => Array.from(x.matchAll(/#([a-z0-9-]{4,48})(?![a-z0-9-])/giu), m => m[1].toUpperCase()));
  const taxIncluded = nomi.some(x => /^(?:totale con iva|total (?:including|incl\.?) vat)\b/iu.test(x));
  // Sottotitolo breve di prodotto, solo testo della pagina. Un nome
  // commerciale non sostituisce mai l'origine letta nella barra.
  const varianti = testi.filter(x => /^[\p{L}\d -]{1,32} · [\p{L}\d -]{1,30} · \d{1,4} (?:ore|hours)$/iu.test(x));
  const detail = varianti.length === 1 && articoli.length === 1 ? varianti[0] : null;
  return { dominio, articoli, spedizione, ricevute, ordini, oraRicevuta, pagamentoAttivo, taxIncluded, detail };
}

// Confine fra il parser P0 (unità maggiori) e la carta. Non arrotondare una
// terza cifra decimale e non interpretare un separatore ambiguo.
function minori(n) {
  const parti = /^(\d{1,14})(?:[.,](\d{1,2}))?$/u.exec(String(n));
  if (!parti) return null;
  const valore = Number(parti[1] + (parti[2] ?? '').padEnd(2,'0'));
  return Number.isSafeInteger(valore) ? valore : null;
}
const soldi = n => Number.isFinite(n) ? minori(n) : null;
const valute = { '€':'EUR', '$':'USD', '£':'GBP' };
const prezzo = /^(.*?)\s+(\d+(?:[.,]\d{1,2})?)\s*(€|\$|£|EUR|USD|GBP|CHF)$/iu;

export function istantaneaPagamento(d) {
  const currency = d.totale?.valuta;
  const total = soldi(d.totale?.importo);
  const cap = d.tetto ? soldi(d.tetto.importo) : null;
  const budget = d.tetto ? soldi(d.resta) : null;
  const remaining = budget !== null && total !== null && currency === d.tetto.valuta ? budget - total : null;
  const origin = origineFresca(d.dominio) === d.dominio && d.dominio?.startsWith('https://') ? d.dominio : null;
  const method = CARTA.test(d.metodo) || NOME_PORTAFOGLIO.test(d.metodo) ? d.metodo : null;
  function riga(s) {
    const m = prezzo.exec(s);
    if (!m || (valute[m[3]] ?? m[3].toUpperCase()) !== currency) return null;
    const amount = minori(m[2]);
    return amount === null ? null : { name:m[1], amount };
  }
  const shipping = CONSEGNA.test(d.spedizione) ? riga(d.spedizione) : null;
  const items = (d.articoli ?? []).map(s => {
    const a = ARTICOLO.exec(s), p = riga(s);
    return a && p ? { name:a[2].trim(),quantity:Number(a[1]),amount:p.amount } : null;
  }).filter(Boolean);
  const blocked = !!d.bloccato || !origin || !method || !shipping || !items.length || items.length !== d.articoli.length
    || !['EUR','GBP','USD','CHF'].includes(currency) || !total || items.reduce((n,a) => n+a.amount,shipping.amount) !== total
    || !!d.tetto && (cap === null || budget === null || budget > cap || currency !== d.tetto.valuta || remaining < 0);
  const p = { origin,items,shipping,method,currency,total,cap,capCurrency:d.tetto?.valuta,remaining,blocked,taxIncluded:d.taxIncluded === true };
  if (d.detail && items.length === 1) {
    items[0].detail = d.detail;
    const nome = d.detail.split(' · ')[0];
    if (origin && new URL(origin).hostname.split('.').includes(nome.toLowerCase())) p.merchant = nome;
  }
  return p;
}

export function preventivoStandard(s, obiettivo) {
  const origine = origineFresca(s?.origineFresca);
  if (!origine || !obiettivo?.prodotto || new URL(origine).host !== obiettivo.host) return null;
  const elementi = (s.elementi ?? []).filter(e => e?.nellaPagina && !e.riservato && !e.nascosto);
  const { articoli, spedizione } = dettagliCassa({ elementi });
  const a = articoli.length === 1 && ARTICOLO.exec(articoli[0]);
  if (!a || a[1] !== obiettivo.quantita || a[2].trim() !== obiettivo.prodotto
    || spedizione?.split(' ')[1]?.toLowerCase() !== 'standard') return null;
  const totale = totaleFinale({ elementi });
  return totale?.valuta === 'EUR' ? totale.importo : null;
}

// Riscontro del commerciante. La risposta di click non entra nel confronto.
export function provaRicevuta(prima, dopo, { inviata, letta, compatibilita = false } = {}) {
  // L'ora deve appartenere alla stessa riga del numero. L'istante di lettura
  // da solo renderebbe nuova anche una pagina storica mai visitata prima.
  if (!compatibilita) {
    if (!/[A-Z0-9]/u.test(dopo?.ricevute?.[0] ?? '') || prima?.taxIncluded !== dopo.taxIncluded) return false;
    const ora = Date.parse(dopo?.oraRicevuta);
    if (!Number.isSafeInteger(inviata) || inviata <= 0 || !Number.isSafeInteger(letta)
      || !Number.isFinite(ora) || new Date(ora).toISOString() !== dopo.oraRicevuta
      || ora <= inviata || ora > letta) return false;
  } else if (dopo.oraRicevuta) return false;
  return Boolean(prima?.dominio && prima.dominio === dopo.dominio && prima.totale && prima.metodo && prima.spedizione
    && !dopo.pagamentoAttivo && prima.articoli.length && !prima.ricevute.length && dopo.ricevute.length === 1
    && prima.metodo === dopo.metodo && prima.spedizione === dopo.spedizione
    && JSON.stringify(prima.articoli) === JSON.stringify(dopo.articoli)
    && prima.totale.importo === dopo.totale?.importo && prima.totale.valuta === dopo.totale?.valuta);
}

// CU-02. Si accettano solo richieste verificabili per intero. Mai il task o il resoconto del modello.
export function richiestaVerificabile(testo, percorsi = []) {
  testo = testo.trim().replace(/^(?:no|invece|actually|correzione)[,:]?\s+/iu, '');
  const parti = [];
  let inizio = 0;
  for (const m of testo.matchAll(/«[^»]*»|"[^"]*"|\s+(?:e(?: poi)?|and(?: then)?|poi|then)\s+/giu)) {
    if (!/^\s/u.test(m[0])) continue;
    parti.push(testo.slice(inizio, m.index));
    inizio = m.index + m[0].length;
  }
  parti.push(testo.slice(inizio));
  const notepad = /^(?:apri (?:il )?(?:blocco note|notepad)|open notepad)$/iu.test(parti[0]);
  if (notepad) parti.shift();
  const criteri = parti.map((p) => singolo(p, percorsi));
  if (!criteri.length || criteri.some((x) => !x)) return null;
  if (notepad && criteri.some((x) => !['testo', 'casella', 'file'].includes(x.tipo))) return null;
  if (criteri.length === 1) return notepad ? { ...criteri[0], app: 'notepad' } : criteri[0];
  if (criteri.some((x) => !['testo', 'casella'].includes(x.tipo))) return null;
  return { tipo: 'insieme', criteri, app: notepad || criteri.some((x) => x.app) ? 'notepad' : null };
}

function singolo(frase, percorsi) {
  const app = null;
  const carrello = /^(?:aggiungi|add) ([1-9]\d{0,3})\s*[×x]?\s+(.{1,80}?) (?:al carrello su|to (?:the )?cart on) ([a-z0-9.-]+)(?: (?:con spedizione|with shipping) (standard|express))?$/iu.exec(frase);
  if (carrello) return { tipo: 'carrello', quantita: carrello[1], prodotto: carrello[2], host: carrello[3].toLowerCase(), spedizione: carrello[4] };
  const msg = /^(?:invia|send) (?:«([^»]+)»|"([^"]+)") (?:a|to) ([\w.+-]+@[\w.-]+\.[a-z]{2,})$/iu.exec(frase);
  if (msg) return { tipo: 'invio', valore: msg[1] ?? msg[2], destinatario: msg[3] };
  const acquisto = /^(?:compra|buy) ([1-9]\d{0,3})\s*[×x]?\s+(.{1,80}?) (?:su|on) ([a-z0-9.-]+) (?:con spedizione|with shipping) (standard|express) (?:fino a|up to) (\d+(?:[.,]\d{1,2})?) ?(€|EUR|USD|GBP|CHF)$/iu.exec(frase);
  if (acquisto) return { tipo: 'pagamento', quantita: acquisto[1], prodotto: acquisto[2], host: acquisto[3].toLowerCase(),
    spedizione: acquisto[4].toLowerCase(), limite: Number(acquisto[5].replace(',', '.')), valuta: acquisto[6] === '€' ? 'EUR' : acquisto[6].toUpperCase() };
  const paga = /^(?:paga|pay) (?:su|on) ([a-z0-9.-]+)(?: (?:fino a|up to) ([\d.,]+) ?(€|EUR|USD|GBP|CHF))?$/iu.exec(frase);
  if (paga) return { tipo: 'pagamento', host: paga[1].toLowerCase(), limite: paga[2] ? Number(paga[2].replace(',', '.')) : null,
    valuta: paga[3] === '€' ? 'EUR' : paga[3]?.toUpperCase() };
  const spunta = /^(attiva|disattiva|abilita|disabilita|enable|disable|check|uncheck|turn on|turn off) (.{1,120})$/iu.exec(frase);
  if (spunta && !/\s(?:e|poi|and|then)\s/iu.test(spunta[2])) {
    return { tipo: 'casella', app, nome: spunta[2].toLowerCase(), attiva: /^(?:attiva|abilita|enable|check|turn on)$/iu.test(spunta[1]) };
  }
  const scrivi = /^(?:scrivi|type|write) (?:«([^»]+)»|"([^"]+)"|([\p{L}\p{N}]+))$/iu.exec(frase);
  if (scrivi) return { tipo: 'testo', app: 'notepad', valore: scrivi[1] ?? scrivi[2] ?? scrivi[3] };
  if (/^(?:premi|clicca|press|click) (?:conferma|confirm)$/iu.test(frase)) return { tipo: 'conferma', app };
  const [file] = percorsi;
  if (percorsi.length === 1 && frase.endsWith(file)
    && /^(?:salva (?:il file )?(?:come |in )?|save (?:the file )?as )$/iu.test(frase.slice(0, -file.length))) {
    return { tipo: 'file', app: 'notepad', destinazione: file };
  }
  return null;
}

// Una correzione sostituisce soltanto il criterio che nomina. Il sito,
// il tetto, l'applicazione e gli altri criteri restano quelli del compito.
export function correggiObiettivo(prima, testo) {
  const frase = testo.trim().replace(/[.!]$/u,'');
  const consegna = /^(?:solo )?(?:(?:consegna|spedizione) )?(standard|express|rapida)(?: delivery)?(?: only)?(?:,? (?:niente extra|no extras))?$/iu.exec(frase);
  if (consegna) {
    const spedizione = consegna[1].toLowerCase() === 'standard' ? 'standard' : 'express';
    if (prima && !['carrello','pagamento'].includes(prima.tipo)) return null;
    return { standard: prima?.spedizione?.toLowerCase() === 'express' && spedizione === 'standard',
      obiettivo: prima ? { ...prima, spedizione } : null };
  }
  const nuovo = richiestaVerificabile(frase);
  if (!nuovo || !['testo','casella'].includes(nuovo.tipo)) return null;
  if (!prima) return { obiettivo: null };
  const criteri = [...(prima.criteri ?? [prima])];
  if (criteri.some(c => !['testo','casella'].includes(c.tipo))) return null;
  const indici = criteri.flatMap((c,i) => c.tipo === nuovo.tipo && c.nome === nuovo.nome ? [i] : []);
  if (indici.length > 1) return null;
  if (!indici.length) criteri.push(nuovo);
  else criteri[indici[0]] = nuovo;
  const app = prima.app || nuovo.app;
  return { obiettivo: criteri.length === 1 ? { ...nuovo, app } : { tipo: 'insieme', criteri, app } };
}

// true = stato richiesto osservato, false = smentito, null = mancano le prove.
export function verificaStatoRichiesto(obiettivo, stato) {
  const { elementi, titolo, fileNuovo, origine, prima, invio, ricevuta } = stato;
  const visibili = elementi.filter((e) => e && !e.riservato && !e.offscreen && !e.is_offscreen);
  switch (obiettivo.tipo) {
    case 'insieme': {
      const prove = obiettivo.criteri.map((x) => verificaStatoRichiesto(x, stato));
      return prove.includes(null) ? null : prove.every(Boolean);
    }
    case 'carrello': {
      if (!origine || new URL(origine).host !== obiettivo.host || !visibili.some((e) => /^(?:carrello|cart)$/iu.test(e.label))) return null;
      const righe = visibili.map((e) => String(e.label ?? '').trim());
      const articoli = righe.map((x) => ARTICOLO.exec(x)).filter(Boolean);
      if (articoli.length !== 1) return null;
      if (obiettivo.spedizione) {
        const spedizioni = righe.filter((x) => CONSEGNA.test(x));
        if (spedizioni.length !== 1 || spedizioni[0].split(' ')[1].toLowerCase() !== obiettivo.spedizione.toLowerCase()) return null;
      }
      return articoli[0][1] === obiettivo.quantita && articoli[0][2].trim() === obiettivo.prodotto;
    }
    case 'invio': {
      if (!invio || !prima) return null;
      const corrisponde = (e) => /^(?:listitem|dataitem)$/iu.test(e.role)
        && ['Inviato a ', 'Sent to '].some((p) => e.label === p + obiettivo.destinatario + ' · ' + obiettivo.valore);
      return !prima.some(corrisponde) && visibili.filter(corrisponde).length === 1 ? true : null;
    }
    case 'pagamento':
      if (obiettivo.prodotto) {
        const riga = ricevuta?.articoli.length === 1 && ARTICOLO.exec(ricevuta.articoli[0]);
        if (!riga || riga[1] !== obiettivo.quantita || riga[2].trim() !== obiettivo.prodotto
          || ricevuta.spedizione.split(' ')[1].toLowerCase() !== obiettivo.spedizione) return null;
      }
      return origine && new URL(origine).host === obiettivo.host && ricevuta?.dominio === origine
        && (obiettivo.limite === null || (ricevuta.totale.valuta === obiettivo.valuta && ricevuta.totale.importo <= obiettivo.limite)) ? true : null;
    case 'casella': {
      const candidati = visibili.filter((e) => /^checkbox$/iu.test(e.role) && String(e.label).toLowerCase() === obiettivo.nome);
      if (candidati.length !== 1 || typeof candidati[0].selected !== 'boolean') return null;
      return candidati[0].selected === obiettivo.attiva;
    }
    case 'conferma':
      // Un dialogo sparito da solo non prova l'operazione.
      return visibili.some((e) => /^button$/iu.test(e.role) && /^(?:conferma|confirm)$/iu.test(e.label)) ? false : null;
    case 'testo': {
      const campi = visibili.filter((e) => /^document$/iu.test(e.role) && !e.in_web_content);
      if (campi.length !== 1 || typeof campi[0].value !== 'string') return null;
      return campi[0].value === obiettivo.valore;
    }
    case 'file':
      return fileNuovo && titolo?.startsWith(obiettivo.destinazione.split(/[\\/]/u).at(-1) + ' - ') ? true : null;
    default: return null;
  }
}

// CU-03. Chat e bolla condividono la domanda. Nessun testo libero dalla pagina, neppure dal nome della carta.
export function riepilogoCassa({ totale, dominio, metodo, tetto, resta, articoli = [], spedizione, bloccato }, it) {
  const [somma, sito, mezzo, limite, residuo, ignoto, nessuno] = it
    ? ['Totale', 'Sito', 'Metodo', 'Tetto', 'Residuo', 'non leggibile', 'nessuno']
    : ['Total', 'Site', 'Method', 'Cap', 'Remaining', 'unknown', 'none'];
  const cifra = (v) => {
    if (!Number.isFinite(v?.importo) || !/^[A-Z]{3}$/u.test(v.valuta)) return ignoto;
    const n = v.importo.toFixed(2);
    return (it ? n.replace('.', ',') : n) + ' ' + v.valuta;
  };
  const luogo = typeof dominio === 'string' && dominio.length <= 255 && /^(?:https?:\/\/)?[a-z0-9.:[\]-]+$/iu.test(dominio) ? dominio : ignoto;
  const scelta = CARTA.test(metodo) || NOME_PORTAFOGLIO.test(metodo) ? metodo : ignoto;
  const differenza = tetto && totale?.valuta === tetto.valuta && Number.isFinite(resta) ? Math.round((resta - totale.importo) * 100) / 100 : null;
  const margine = differenza === null ? '' : ' · ' + (differenza < 0 ? (it ? 'superato di ' : 'over by ') : (it ? 'restano ' : 'left '))
    + cifra({ importo: Math.abs(differenza), valuta: tetto.valuta });
  const nota = bloccato ? (it ? 'Acquisto bloccato. Rivedi il carrello.' : 'Purchase blocked. Review your cart.')
    : (it ? 'Il sì vale una volta sola per questi dati. Se cambiano, te lo richiederò.' : 'Your approval applies once to these details. If they change, I will ask again.');
  return ' ' + [sito + ' ' + luogo, ...articoli, spedizione || ignoto, somma + ' ' + cifra(totale), mezzo + ' ' + scelta,
    limite + ' ' + (tetto ? cifra(tetto) : nessuno), residuo + ' ' + (tetto ? cifra({ importo: resta, valuta: tetto.valuta }) : '—')].join(' · ') + margine + '. ' + nota;
}

export function domandaCassa(d, it) {
  const somma = d.totale;
  const importo = Number.isFinite(somma?.importo) ? ' ' + somma.importo.toFixed(2).replace('.', it ? ',' : '.')
    + (somma.valuta === 'EUR' ? ' €' : ' ' + somma.valuta) : '';
  const autorizza = (it ? 'Autorizza' : 'Authorize') + importo;
  const io = it ? 'Faccio io' : 'I will take over';
  const annulla = it ? 'Annulla' : 'Cancel';
  const testo = (it ? 'Confermi il pagamento? Un solo acquisto.' : 'Confirm payment? One purchase.') + riepilogoCassa(d, it);
  return { testo, autorizza, io, opzioni: d.bloccato ? [annulla, io] : [annulla, io, autorizza] };
}
