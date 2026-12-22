/*
 * ITN italiano della dettatura (funzione 029, decisione dell'owner del 18/12/2026): i numeri detti diventano cifre nel testo DEFINITIVO
 * della trascrizione. Mai sui parziali: un parziale cambia a ogni pezzo d'audio e un «venti» che diventa «20» e poi torna «ventitré»
 * farebbe ballare il campo. Lo chiama chi riceve il testo finale (il telefono: `useTalosMobileDictation.ts`, ramo del finale atteso).
 * Modulo puro, senza dipendenze: lo leggono il telefono (come `modelli-ritirati.mjs`), il PC e il banco della dettatura.
 *
 * Struttura presa dalla ITN di NeMo (NVIDIA/NeMo-text-processing, che l'italiano NON ce l'ha): prima si CLASSIFICA un pezzo di frase
 * (cardinale, decimale, percentuale, valuta, ora, data, misura, ordinale) e poi lo si SCRIVE. NeMo lo fa con grammatiche WFST
 * (pynini, `tokenize_and_classify.py` + verbalizzatori); qui le stesse classi sono funzioni a mano su una lista di parole, perché
 * l'italiano detto ha poche forme e il telefono non porta pynini. Adattato, non copiato.
 *
 * Regole (scritte prima della misura):
 *  1. Cardinali isolati: da 10 in su in cifre, sotto il 10 restano in parole («ho due figli», «una volta», «uno di noi»). È la regola di
 *     NeMo per lo spagnolo (`inverse_text_normalization/es/taggers/cardinal.py`: «Cardinals below ten are not converted (in order to
 *     avoid "vivo en una casa" --> "vivo en 1 casa")») ed è come scrive il riferimento FLEURS-it del banco («Quattro sciatrici»,
 *     «sette navi», ma «60 anni», «34 incidenti»).
 *  2. Sotto il 10 si va in cifre solo se il numero porta una classe: decimale, percentuale, valuta, misura, ora, data, secolo.
 *  3. Migliaia col punto (40.000, 1.200), come FLEURS-it («6.000», «330.000»); gli anni senza punto (nel 2026) dopo «nel, del, dal, al,
 *     il, anno…» o dopo un mese. Decimali con la virgola (3,5). Milioni e miliardi senza resto: cifra + parola («2 milioni»).
 *  4. Percentuale attaccata («20%», come FLEURS-it); valute con cifra, spazio e simbolo («10 €», «5 $», «10,50 €»): la convenzione del
 *     brief dell'owner; misure col simbolo SI dopo uno spazio («10 km», «35 mm»).
 *  5. Ore solo con un segno d'ora: «alle/le/dalle/delle/sulle» + ora + minuti («e mezza», «e un quarto», «e tre quarti», «meno un
 *     quarto», «e venti», «in punto») ⇒ 9:30; l'ora nuda solo dopo «ore» («alle ore nove» ⇒ «alle ore 9»). «Pensa alle due cose» resta.
 *     I minuti in numero semplice solo da 10 a 59 («le due e tre sorelle» resta).
 *  6. Date: giorno + mese (+ anno) ⇒ «18 dicembre 2026»; «primo maggio» ⇒ «1º maggio» (l'ordinale del primo giorno, uso italiano).
 *  7. Ordinali: solo i secoli, in numeri romani («ventunesimo secolo» ⇒ «XXI secolo», come scrive l'italiano per i secoli); gli altri
 *     ordinali restano in parole («il terzo giorno», «in secondo luogo»): la forma «21°» è da elenchi e classifiche, non da prosa.
 *  8. Mai: una parola con l'apostrofo («un'idea», «vent'anni»), una maiuscola fuori dall'inizio della frase (nome proprio: «Tre Regni»,
 *     «I Dieci Comandamenti»), i decenni («anni venti»), le frasi fatte («mille grazie», «cento volte»). Eccezioni dichiarate (029b):
 *     le decine troncate da trenta in su davanti ad «anni» («sessant'anni» ⇒ «60 anni»; «vent'anni» resta, modo di dire) e il nome
 *     ufficiale «Formula Uno» ⇒ «Formula 1».
 *  9. Un numero detto in più parole è UN numero («mille ottocento ottantanove» ⇒ 1889), mai convertito a pezzi; «zero» seguito da
 *     cifre si scrive cifra per cifra («zero sei» ⇒ 06); un valore da 1000 a 2999 subito dopo un nome proprio (anche a inizio frase)
 *     è un anno (Taipei 2007) solo se dopo viene la fine, un segno o una parola di legame («Marco duemila volte» ⇒ 2.000 volte);
 *     «e» + articolo dopo le migliaia ferma tutto («mille e una pagina» resta in parole).
 */

const UNITA = ['zero', 'uno', 'due', 'tre', 'quattro', 'cinque', 'sei', 'sette', 'otto', 'nove'];
const DIECI = ['dieci', 'undici', 'dodici', 'tredici', 'quattordici', 'quindici', 'sedici', 'diciassette', 'diciotto', 'diciannove'];
const DECINE = ['', '', 'venti', 'trenta', 'quaranta', 'cinquanta', 'sessanta', 'settanta', 'ottanta', 'novanta'];

function formeSotto100 (n) {
  if (n === 1) return ['uno', 'un', 'una'];
  if (n < 10) return [UNITA[n]];
  if (n < 20) return [DIECI[n - 10]];
  const decina = DECINE[Math.floor(n / 10)];
  const u = n % 10;
  if (u === 0) return [decina];
  const tronca = decina.slice(0, -1);
  if (u === 1) return [tronca + 'uno', tronca + 'un', tronca + 'una'];
  if (u === 8) return [tronca + 'otto'];
  return [decina + UNITA[u]];
}

function formeSotto1000 (n) {
  if (n < 100) return formeSotto100(n);
  const centinaia = Math.floor(n / 100);
  const resto = n % 100;
  const testa = centinaia === 1 ? 'cento' : UNITA[centinaia] + 'cento';
  if (resto === 0) return [testa];
  // «centotto», «centottanta»: la o di «cento» cade davanti a una o; si accetta anche la forma piena.
  return formeSotto100(resto).flatMap((f) => (f.startsWith('o') ? [testa.slice(0, -1) + f, testa + f] : [testa + f]));
}

/** Ogni forma scritta da 0 a 999 ⇒ il suo valore. */
const LESSICO = new Map();
for (let n = 0; n < 1000; n++) for (const forma of formeSotto1000(n)) LESSICO.set(forma, n);

const bassa = (s) => String(s).toLowerCase();

/** Il valore di UNA parola numerale italiana («duemilaventisei» ⇒ 2026), `null` se non lo è. */
export function valoreDiParola (parola) {
  const w = bassa(parola).replace(/tré/g, 'tre');
  if (!w) return null;
  if (LESSICO.has(w)) return LESSICO.get(w);
  if (w.startsWith('mille')) {
    const coda = w.slice(5);
    if (coda === '') return 1000;
    const v = LESSICO.get(coda);
    return v ? 1000 + v : null;
  }
  const i = w.indexOf('mila');
  if (i > 0) {
    const vt = LESSICO.get(w.slice(0, i));
    const coda = w.slice(i + 4);
    const vc = coda === '' ? 0 : LESSICO.get(coda);
    if (vt >= 2 && vc !== undefined && (coda === '' || vc > 0)) return vt * 1000 + vc;
  }
  return null;
}

const ORDINALI_PICCOLI = new Map([
  ['primo', 1], ['secondo', 2], ['terzo', 3], ['quarto', 4], ['quinto', 5],
  ['sesto', 6], ['settimo', 7], ['ottavo', 8], ['nono', 9], ['decimo', 10],
]);

function valoreOrdinale (parola) {
  const w = bassa(parola);
  if (ORDINALI_PICCOLI.has(w)) return ORDINALI_PICCOLI.get(w);
  if (!w.endsWith('esimo')) return null;
  const radice = w.slice(0, -5);
  for (const coda of ['', 'o', 'e', 'i', 'a']) {
    const v = valoreDiParola(radice + coda);
    if (v !== null && v > 0) return v;
  }
  return null;
}

function romano (n) {
  const tavola = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
  let s = '';
  for (const [v, r] of tavola) while (n >= v) { s += r; n -= v; }
  return s;
}

const MESI = new Set(['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre']);
const PRIMA_DELL_ANNO = new Set(['nel', 'del', 'dal', 'al', 'il', 'anno', 'entro', 'sino', 'fino']);
const PRIMA_DELL_ORA = new Set(['alle', 'le', 'dalle', 'delle', 'sulle', 'ore']);
const VALUTE = new Map([['euro', '€'], ['dollari', '$'], ['dollaro', '$'], ['sterline', '£'], ['sterlina', '£']]);
const MISURE = new Map([
  ['chilometri', 'km'], ['chilometro', 'km'], ['chilogrammi', 'kg'], ['chilogrammo', 'kg'], ['chili', 'kg'], ['chilo', 'kg'],
  ['metri', 'm'], ['metro', 'm'], ['centimetri', 'cm'], ['centimetro', 'cm'], ['millimetri', 'mm'], ['millimetro', 'mm'],
  ['grammi', 'g'], ['grammo', 'g'], ['litri', 'l'], ['litro', 'l'], ['millilitri', 'ml'], ['millilitro', 'ml'],
]);
const SCALE = new Map([['milione', 1e6], ['milioni', 1e6], ['miliardo', 1e9], ['miliardi', 1e9]]);
const FRASI_FATTE = ['mille e una notte', 'mille grazie', 'mille volte', 'cento volte', 'mille cose', 'mille modi', 'cento di questi giorni', 'un quarantotto'];
// «un», «una» dopo un numero sono articoli («nel duemila un anno dopo»): non si sommano e non lo fermano.
const ARTICOLI = new Set(['un', 'una']);
// Le parole che possono seguire un anno detto dopo un nome proprio; un nome qualsiasi («volte», «persone») ne fa una quantità.
const DOPO_UN_ANNO = new Set(['e', 'ed', 'o', 'in', 'a', 'di', 'da', 'con', 'per', 'su', 'tra', 'fra', 'che', 'è', 'fu', 'era', 'ma', 'quando', 'dove', 'poi']);
const DECINE_TRONCATE = new Set(['trent', 'quarant', 'cinquant', 'sessant', 'settant', 'ottant', 'novant']);
const DECENNI = new Set([10, 20, 30, 40, 50, 60, 70, 80, 90]);

const èParola = (t) => /^\p{L}+$/u.test(t ?? '');
const èCifra = (t) => /^\d/.test(t ?? '');
const èSpazio = (t) => /^[^\S\n]+$/.test(t ?? '');
const èApostrofo = (t) => /^['’]/.test(t ?? '');

function formatta (valore, { anno = false } = {}) {
  const s = String(valore);
  return anno || valore < 1000 ? s : s.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

/** Lavora su una frase spezzata in parole, cifre e separatori; ogni prova guarda la parola `i` e quelle dopo. */
class Frase {
  constructor (testo) {
    this.t = testo.match(/\p{L}+|\d+(?:[.,]\d+)*|[^\p{L}\d]+/gu) ?? [];
  }

  /** L'indice della parola subito dopo la `j` (separata solo da spazi), o -1. */
  dopo (j) {
    return èSpazio(this.t[j + 1]) && (èParola(this.t[j + 2]) || èCifra(this.t[j + 2])) ? j + 2 : -1;
  }

  parolaDopo (j) { const k = this.dopo(j); return k < 0 ? null : bassa(this.t[k]); }

  parolaPrima (i) { return èSpazio(this.t[i - 1]) && èParola(this.t[i - 2]) ? bassa(this.t[i - 2]) : null; }

  inizioFrase (i) { return /(?:^|[.!?…\n])[\s«"“'(]*$/u.test(this.t.slice(0, i).join('')); }

  /** Un numerale che si può leggere: niente apostrofo dopo, niente maiuscola fuori dall'inizio della frase. */
  usabile (i) {
    const tok = this.t[i];
    if (!èParola(tok)) return false;
    if (èApostrofo(this.t[i + 1])) return false;
    if (/^\p{Lu}/u.test(tok) && !this.inizioFrase(i)) return false;
    return true;
  }

  cardinale (i) {
    const tok = this.t[i];
    if (/^\d+$/.test(tok ?? '')) return Number(tok);
    return this.usabile(i) ? valoreDiParola(tok) : null;
  }

  /** Un numero intero o decimale che parte da `i`: valore, decimali, fine (esclusa), se detto in parole, la scala senza resto. */
  numero (i) {
    const tok = this.t[i];
    if (èCifra(tok)) {
      if (/^\d+$/.test(tok)) return { valore: Number(tok), decimali: null, fine: i + 1, inParole: false };
      if (/^\d{1,3}(\.\d{3})+$/.test(tok)) return { valore: Number(tok.replace(/\./g, '')), decimali: null, fine: i + 1, inParole: false, scritto: tok };
      if (/^\d+,\d+$/.test(tok)) { const [a, b] = tok.split(','); return { valore: Number(a), decimali: b, fine: i + 1, inParole: false }; }
      return null;
    }
    const testa = this.sequenza(i);
    if (!testa) return null;
    let valore = testa.valore;
    let fine = testa.fine;
    let scala = null;
    const k = this.dopo(fine - 1);
    if (k > 0 && SCALE.has(bassa(this.t[k])) && valore >= 1 && valore < 1000) {
      const molt = SCALE.get(bassa(this.t[k]));
      scala = { coef: valore, parola: this.t[k] };
      valore *= molt; fine = k + 1;
      let r = this.dopo(fine - 1);
      if (r > 0 && bassa(this.t[r]) === 'e') r = this.dopo(r);
      const resto = r > 0 ? this.sequenza(r) : null;
      if (resto && resto.valore > 0 && resto.valore < molt) { valore += resto.valore; fine = resto.fine; scala = null; }
    }
    return this.decimaliDopo({ valore, fine, scala });
  }

  /**
   * Le parole-numero consecutive (separate da uno spazio, o da «e» dopo le migliaia tonde) lette come UN numero con la grammatica
   * italiana (029b, misura sul Pad del 18/12): «mille ottocento ottantanove» ⇒ 1889, «trecento trentamila» ⇒ 330.000, «duemila e
   * nove» ⇒ 2009. Un pezzo si aggiunge solo nel posto lasciato libero: dopo le migliaia qualsiasi cosa sotto il mille, dopo le
   * centinaia tonde qualsiasi cosa sotto il cento; le centinaia (con le decine) davanti a un «-mila» ne diventano la testa. Se dopo
   * il numero letto viene ANCORA una parola-numero che non ci entra («trenta due», «dieci undici»), nessuna conversione: mai a pezzi.
   */
  sequenza (i) {
    let gruppo = this.cardinale(i);
    if (gruppo === null || èCifra(this.t[i])) return null;
    const primaW = this.parolaPrima(i);
    if (primaW !== null && !ARTICOLI.has(primaW) && valoreDiParola(primaW) !== null) return null;
    let migliaia = null;
    if (gruppo >= 1000) { migliaia = gruppo - (gruppo % 1000); gruppo %= 1000; }
    let fine = i + 1;
    for (;;) {
      const k = this.dopo(fine - 1);
      if (k < 0 || èCifra(this.t[k])) break;
      const w = bassa(this.t[k]);
      if (ARTICOLI.has(w)) break;
      if (w === 'mila' && migliaia === null && gruppo >= 2) { migliaia = gruppo * 1000; gruppo = 0; fine = k + 1; continue; }
      if (w === 'e') {
        if (migliaia === null || gruppo !== 0) break;
        const r = this.dopo(k);
        // «mille e una notte», «mille e una pagina»: dopo «e» un articolo non è un pezzo del numero, e il numero non si scrive.
        if (r > 0 && ARTICOLI.has(bassa(this.t[r]))) return null;
        const v = r > 0 && !èCifra(this.t[r]) ? this.cardinale(r) : null;
        if (v === null || v < 1 || v >= 1000) break;
        gruppo = v; fine = r + 1; continue;
      }
      const v = this.cardinale(k);
      if (v === null) break;
      if (v >= 1000) {
        const testa = Math.floor(v / 1000);
        if (migliaia !== null || gruppo === 0 || gruppo % 100 !== 0 || testa >= 100 || w.startsWith('mille')) break;
        migliaia = (gruppo + testa) * 1000; gruppo = v % 1000; fine = k + 1; continue;
      }
      const posto = gruppo === 0 ? (migliaia !== null ? 1000 : 0) : (gruppo % 100 === 0 ? 100 : 0);
      if (v < 1 || v >= posto) break;
      gruppo += v; fine = k + 1;
    }
    const oltre = this.dopo(fine - 1);
    if (oltre > 0 && èParola(this.t[oltre]) && !ARTICOLI.has(bassa(this.t[oltre])) && valoreDiParola(this.t[oltre]) !== null) return null;
    return { valore: (migliaia ?? 0) + gruppo, fine };
  }

  /** «virgola» e le cifre dopo un numero già letto. */
  decimaliDopo ({ valore, fine, scala }) {
    let decimali = null;
    const k = this.dopo(fine - 1);
    if (k > 0 && bassa(this.t[k]) === 'virgola') {
      let r = this.dopo(k);
      const prima = r > 0 ? this.cardinale(r) : null;
      if (prima !== null && prima < 10 && !èCifra(this.t[r])) {
        decimali = '';
        while (r > 0) {
          const v = this.cardinale(r);
          if (v === null || v >= 10 || èCifra(this.t[r])) break;
          decimali += String(v); fine = r + 1; r = this.dopo(r);
        }
      } else if (prima !== null) { decimali = String(prima); fine = r + 1; }
    }
    return { valore, decimali, fine, inParole: true, scala };
  }

  testoDi (n, { anno = false } = {}) {
    if (n.scala) return `${formatta(n.scala.coef)} ${n.scala.parola}`;
    const intero = n.scritto ?? formatta(n.valore, { anno });
    return n.decimali !== null ? `${intero},${n.decimali}` : intero;
  }

  fraseFatta (i) {
    for (const frase of FRASI_FATTE) {
      const parole = frase.split(' ');
      let j = i; let ok = true;
      for (let p = 0; p < parole.length; p++) {
        if (j < 0 || bassa(this.t[j]) !== parole[p]) { ok = false; break; }
        if (p < parole.length - 1) j = this.dopo(j);
      }
      if (ok) return { fine: j + 1, testo: this.t.slice(i, j + 1).join('') };
    }
    return null;
  }

  secolo (i) {
    if (!this.usabile(i)) return null;
    const v = valoreOrdinale(this.t[i]);
    const k = this.dopo(i);
    if (v === null || v < 1 || v > 30 || k < 0 || !['secolo', 'secoli'].includes(bassa(this.t[k]))) return null;
    return { fine: i + 1, testo: romano(v) };
  }

  ora (i) {
    if (!PRIMA_DELL_ORA.has(this.parolaPrima(i))) return null;
    // «alle zero sei e trenta» ⇒ 06:30: lo zero davanti all'ora si scrive (029b, giudice 18/12 10:35).
    const zero = this.cifreDette(i);
    const ih = zero ? zero.fine - 1 : i;
    const h = zero ? (zero.testo.length === 2 ? Number(zero.testo) : null) : this.cardinale(i);
    if (h === null || h > 24) return null;
    const hh = zero ? zero.testo : String(h);
    const a = this.parolaDopo(ih);
    const ka = this.dopo(ih);
    let minuti = null; let fine = -1; let ore = h;
    if (a === 'e') {
      const kb = this.dopo(ka); const b = this.parolaDopo(ka);
      if (b === 'mezza' || b === 'mezzo') { minuti = 30; fine = kb + 1; }
      else if (b === 'un' && this.parolaDopo(kb) === 'quarto') { minuti = 15; fine = this.dopo(kb) + 1; }
      else if (b === 'tre' && this.parolaDopo(kb) === 'quarti') { minuti = 45; fine = this.dopo(kb) + 1; }
      else if (kb > 0) {
        const m = this.cardinale(kb);
        if (m !== null && m >= 10 && m <= 59) { minuti = m; fine = kb + 1; }
      }
    } else if (a === 'meno') {
      const kb = this.dopo(ka); const b = this.parolaDopo(ka);
      let togli = null;
      if (b === 'un' && this.parolaDopo(kb) === 'quarto') { togli = 15; fine = this.dopo(kb) + 1; }
      else if (kb > 0) { const m = this.cardinale(kb); if (m !== null && m >= 5 && m <= 30) { togli = m; fine = kb + 1; } }
      if (togli !== null) { ore = h === 0 ? 23 : h - 1; minuti = 60 - togli; }
    } else if (a === 'in' && this.parolaDopo(ka) === 'punto') {
      minuti = 0; fine = this.dopo(ka) + 1;
    }
    if (minuti === null) {
      if (this.parolaPrima(i) !== 'ore' || (!this.usabile(i) && !èCifra(this.t[i]))) return null;
      return { fine: ih + 1, testo: hh };
    }
    const testoOre = zero && ore === h ? hh : String(ore);
    return { fine, testo: `${testoOre}:${String(minuti).padStart(2, '0')}` };
  }

  /**
   * Cifre dette una per una a partire da «zero» («zero sei» ⇒ 06: prefissi, codici, ore): solo zero seguito da cifre da 0 a 9; mai
   * «0 sei». Se dopo le cifre viene un'altra parola-numero (zero trentasei), nessuna conversione.
   */
  cifreDette (i) {
    if (!this.usabile(i) || bassa(this.t[i]) !== 'zero') return null;
    let testo = '0'; let fine = i + 1;
    for (let k = this.dopo(i); k > 0 && èParola(this.t[k]); k = this.dopo(k)) {
      const v = this.usabile(k) && !ARTICOLI.has(bassa(this.t[k])) ? valoreDiParola(this.t[k]) : null;
      if (v === null || v > 9) break;
      testo += String(v); fine = k + 1;
    }
    if (testo.length < 2) return null;
    const oltre = this.dopo(fine - 1);
    if (oltre > 0 && èParola(this.t[oltre]) && valoreDiParola(this.t[oltre]) !== null) return null;
    return { fine, testo };
  }

  /** «sessant'anni» ⇒ «60 anni»: solo le decine da trenta in su troncate davanti ad «anni»; «vent'anni» resta, è un modo di dire. */
  decineTroncate (i) {
    const w = bassa(this.t[i]);
    if (!DECINE_TRONCATE.has(w) || !/^['’]$/.test(this.t[i + 1] ?? '') || bassa(this.t[i + 2]) !== 'anni') return null;
    if (/^\p{Lu}/u.test(this.t[i]) && !this.inizioFrase(i)) return null;
    return { fine: i + 3, testo: `${valoreDiParola(w + 'a')} ${this.t[i + 2]}` };
  }

  /** «Formula Uno» ⇒ «Formula 1»: il nome ufficiale si scrive con la cifra; solo con «Formula» maiuscola (nome proprio). */
  nomeConCifra (i) {
    return bassa(this.t[i]) === 'uno' && /^Formula$/.test(this.t[i - 2] ?? '') && èSpazio(this.t[i - 1]) ? { fine: i + 1, testo: '1' } : null;
  }

  data (i) {
    const primo = this.usabile(i) && bassa(this.t[i]) === 'primo';
    const giorno = primo ? 1 : this.cardinale(i);
    const km = this.dopo(i);
    if (giorno === null || giorno < 1 || giorno > 31 || km < 0 || !MESI.has(bassa(this.t[km]))) return null;
    let testo = `${primo ? '1º' : giorno}${this.t.slice(i + 1, km + 1).join('')}`;
    let fine = km + 1;
    const ka = this.dopo(km);
    const anno = ka > 0 ? this.numero(ka) : null;
    if (anno && anno.inParole && anno.decimali === null && anno.valore >= 1000 && anno.valore < 3000) {
      testo += this.t.slice(km + 1, ka).join('') + String(anno.valore); fine = anno.fine;
    }
    if (èCifra(this.t[i]) && fine === km + 1) return null;
    return { fine, testo };
  }

  /** Numero + classe che lo segue (percentuale, valuta, misura) o il cardinale nudo da 10 in su. */
  quantità (i) {
    const n = this.numero(i);
    if (!n) return null;
    const k = this.dopo(n.fine - 1);
    const dopo = k > 0 ? bassa(this.t[k]) : null;
    if (dopo === 'per' && this.parolaDopo(k) === 'cento') return { fine: this.dopo(k) + 1, testo: `${this.testoDi(n)}%` };
    if (dopo === 'percento') return { fine: k + 1, testo: `${this.testoDi(n)}%` };
    if (VALUTE.has(dopo) && !n.scala) {
      const simbolo = VALUTE.get(dopo);
      const ke = this.dopo(k);
      if (n.decimali === null && ke > 0 && bassa(this.t[ke]) === 'e') {
        const kc = this.dopo(ke);
        const c = kc > 0 ? this.cardinale(kc) : null;
        const kdopo = kc > 0 ? this.dopo(kc) : -1;
        const centesimi = kdopo > 0 && bassa(this.t[kdopo]) === 'centesimi';
        if (c !== null && c >= 1 && c <= 99 && (centesimi || kdopo < 0)) {
          return { fine: (centesimi ? kdopo : kc) + 1, testo: `${formatta(n.valore)},${String(c).padStart(2, '0')} ${simbolo}` };
        }
      }
      return { fine: k + 1, testo: `${this.testoDi(n)} ${simbolo}` };
    }
    if (MISURE.has(dopo) && !n.scala) {
      let simbolo = MISURE.get(dopo); let fine = k + 1;
      const ko = this.dopo(k); const poi = ko > 0 ? bassa(this.t[ko]) : null;
      if (simbolo === 'km' && (poi === 'orari' || poi === 'orario')) { simbolo = 'km/h'; fine = ko + 1; }
      else if (simbolo === 'm' && (poi === 'quadrati' || poi === 'quadrato')) { simbolo = 'm²'; fine = ko + 1; }
      else if (simbolo === 'm' && (poi === 'cubi' || poi === 'cubo')) { simbolo = 'm³'; fine = ko + 1; }
      return { fine, testo: `${this.testoDi(n)} ${simbolo}` };
    }
    if (!n.inParole) return null;
    if (n.decimali === null && n.valore < 10) return null;
    if (n.decimali === null && DECENNI.has(n.valore) && n.fine === i + 1 && this.parolaPrima(i) === 'anni') return null;
    const prima = this.parolaPrima(i);
    // Anno anche dopo un nome proprio («Taipei duemila sette» ⇒ «Taipei 2007», 029b), anche a inizio frase, ma solo se dopo il numero
    // c'è la fine, un segno o una parola di legame: «Marco duemila volte» è una quantità (giudice 18/12 11:00).
    const seguito = this.parolaDopo(n.fine - 1);
    const dopoNome = prima !== null && /^\p{Lu}/u.test(this.t[i - 2]) && (seguito === null || DOPO_UN_ANNO.has(seguito));
    const anno = n.decimali === null && n.valore >= 1000 && n.valore < 3000 && (PRIMA_DELL_ANNO.has(prima) || MESI.has(prima) || dopoNome);
    return { fine: n.fine, testo: this.testoDi(n, { anno }) };
  }

  scrivi () {
    const fuori = [];
    let i = 0;
    while (i < this.t.length) {
      const tok = this.t[i];
      if (!èParola(tok) && !èCifra(tok)) { fuori.push(tok); i++; continue; }
      const r = this.fraseFatta(i) ?? this.decineTroncate(i) ?? this.nomeConCifra(i) ?? this.secolo(i) ?? this.ora(i) ?? this.data(i) ??
        this.cifreDette(i) ?? this.quantità(i);
      if (r) { fuori.push(r.testo); i = r.fine; } else { fuori.push(tok); i++; }
    }
    return fuori.join('');
  }
}

/** Vero per l'italiano (it, it-IT, it_CH…): l'unica lingua che questo modulo sa scrivere. */
export function linguaItaliana (lingua) {
  return /^it(?:[-_]|$)/i.test(String(lingua ?? ''));
}

/**
 * I numeri detti in cifre, solo sul testo DEFINITIVO di una dettatura in italiano. `attivo: false` è l'interruttore; una lingua che non
 * è l'italiano (o che non si sa) lascia il testo com'è.
 */
export function numeriDettati (testo, { lingua = null, attivo = true } = {}) {
  const s = testo == null ? '' : String(testo);
  if (!attivo || !s || !linguaItaliana(lingua)) return s;
  return new Frase(s).scrivi();
}
