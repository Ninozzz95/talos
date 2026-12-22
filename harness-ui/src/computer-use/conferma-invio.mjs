// P07. Revisione del messaggio e protezione degli invii accesa di serie.
// Il sì vale per un solo messaggio: mittente, app, origine, tutti i destinatari
// coi ruoli, oggetto, corpo e allegati (nome, grandezza, impronta). Ogni cambio
// prima dell'invio lo annulla. «Inviato» solo dalla copia nuova in Posta inviata.
import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { domainToASCII, domainToUnicode } from 'node:url';
import { portaPersone, nomeDelCampo, CAMPO_RISPONDI, CAMPO_PER_CONTO, vociGrezze, gettoniAccanto, ELENCO_ACCORCIATO, chatDi } from './ciclo.mjs';
import { LIMITI_DOMANDA_UTENTE } from '../user-question-contract.mjs';
import { SEGNO_CHIAVE_NASCOSTA } from '../kernel/chiavi-negli-indirizzi.mjs';

export const RUOLI = Object.freeze({ to:'A', cc:'Cc', bcc:'Ccn' });
const ordine = Object.keys(RUOLI);
const testo = (v,max) => typeof v === 'string' && v.length > 0 && v.length <= max;
const indirizzo = v => typeof v === 'string' && v.length <= 254 && /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>".]+$/u.test(v);
const intero = n => Number.isSafeInteger(n) && n >= 0;
const norma = a => a.trim().toLowerCase();
// Indirizzi che sembrano uguali. Caratteri di formato e invisibili (zero-width, override e isolate
// bidi, soft hyphen, BOM, selettori di variante) e controlli: indirizzo non leggibile, nessuna carta.
const illeggibile = v => typeof v === 'string' && /[\p{Cc}\p{Cf}\u2028\u2029\uFE00-\uFE0F\u{E0100}-\u{E01EF}]/u.test(v);
// Dominio non ASCII: la carta lo mostra anche in punycode (xn--). Null se è già ASCII.
function inAscii(a) {
  const i = a.lastIndexOf('@'), dominio = a.slice(i+1);
  if (/^[\x21-\x7e]+$/u.test(dominio)) return null;
  const x = domainToASCII(dominio);
  return x ? a.slice(0,i+1)+x : '';
}
// Segno «caratteri non latini»: dominio non ASCII o parte locale con latino mescolato a cirillico o greco.
const mescolato = a => inAscii(a) !== null || (/\p{Script=Latin}/u.test(a.slice(0,a.lastIndexOf('@')))
  && /[\p{Script=Cyrillic}\p{Script=Greek}]/u.test(a.slice(0,a.lastIndexOf('@'))));
const leggibile = a => !illeggibile(a) && inAscii(a) !== '';
// Lista chiusa dei campi: un campo ignoto è una parte che la carta non mostra.
const CAMPI = new Set(['complete','bccReadable','from','sender','replyTo','app','origin','recipients','subject','body','html','headers','attachments',
  'id','folder','sentAt','target']);
// Intestazioni innocue: nessuna cambia chi riceve, chi risponde o che cosa si vede.
const INNOCUE = new Set(['mime-version','content-type','content-transfer-encoding','content-language','date','message-id','in-reply-to',
  'references','x-mailer','user-agent','importance','x-priority']);
const ENTITA = { amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:'\u00a0' };
function decodifica(v) {
  let ok = true;
  const x = v.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]+);/giu,(_,e) => {
    const n = e[0] !== '#' ? null : /x/iu.test(e[1]) ? parseInt(e.slice(2),16) : parseInt(e.slice(1),10);
    if (n === null && Object.hasOwn(ENTITA,e.toLowerCase())) return ENTITA[e.toLowerCase()];
    if (n === null || n > 0x10ffff) { ok = false; return ''; }
    return String.fromCodePoint(n);
  });
  return ok ? x : null;
}
// P14 (MEDIO-B): solo tag e attributi noti; lo stile in linea solo con proprietà innocue e valori chiusi. Fuori: class, hidden,
// aria-hidden, popover, font, details (testo chiuso), e ogni proprietà che sposta, rigira, rimpicciolisce, colora o nasconde
// (unicode-bidi, direction, flex, font-size, color, background, position, clip, opacity, display...).
// P16 (MEDIO-1, MEDIO-2): fuori img, alt, title, src (testo e immagini che la carta non mostra) e i tag che cambiano il senso senza
// cambiare il testo (del, s, strike, ins, sup, sub, q, ol[start]): restano solo tag il cui testo visibile è il loro testo.
const TAG_NOTI = new Set(['html','body','p','div','span','br','b','strong','i','em','u','a','ul','ol','li','blockquote',
  'pre','code','h1','h2','h3','h4','h5','h6','table','thead','tbody','tfoot','tr','td','th','hr','wbr','abbr','mark','small']);
const ATTRIBUTI_NOTI = new Set(['href','target','rel','lang','colspan','rowspan','style','dir','class','data-smartmail']);
// P15: lista mirata per l'HTML vero di Gmail e Outlook web. dir (ltr, rtl, auto) solo sui blocchi; class solo coi nomi fissi
// degli editor, ognuno sugli elementi dove l'editor lo mette (Gmail: gmail_default sulle righe, gmail_quote sul div e sul blockquote
// della citazione, gmail_attr sulla riga «Il giorno … ha scritto», gmail_signature sul div della firma col suo data-smartmail,
// gmail_signature_prefix sullo span «-- »; Outlook web: elementToProof). Il resto resta fuori; lo stile resta quello di P14.
const BLOCCHI = new Set(['html','body','p','div','blockquote','ul','ol','li','table','thead','tbody','tfoot','tr','td','th','pre','h1','h2','h3','h4','h5','h6']);
const VUOTI = new Set(['br','hr','img','wbr']);
const CLASSI_NOTE = { gmail_default:['div'],gmail_quote:['div','blockquote'],gmail_quote_container:['div'],gmail_attr:['div'],
  gmail_signature:['div'],gmail_signature_prefix:['span'],elementToProof:['div','p'] };
const ATTRIBUTO = /([^\s"'=<>/]+)\s*(?:=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/gu;
function attributiDi(s) {
  const lista = [];
  const resto = s.replace(ATTRIBUTO,(_,n,a,b,c) => { lista.push([n.toLowerCase(),a ?? b ?? c]); return ''; });
  return resto.replace(/\//gu,'').trim() ? null : lista;
}
function attributoSicuro(tag,k,v) {
  if (!ATTRIBUTI_NOTI.has(k)) return false;
  if (k === 'style') { const d = decodifica(v ?? ''); return d !== null && !/[\\/*!]/u.test(d) && stileInnocuo(d); }
  if (k === 'dir') return BLOCCHI.has(tag) && /^(?:ltr|rtl|auto)$/u.test(v ?? '');
  if (k === 'class') return /^[A-Za-z_]+(?: [A-Za-z_]+)*$/u.test(v ?? '') && v.split(' ').every(c => Object.hasOwn(CLASSI_NOTE,c) && CLASSI_NOTE[c].includes(tag));
  if (k === 'data-smartmail') return tag === 'div' && v === 'gmail_signature';
  if (k === 'href') return tag === 'a';
  return true;
}
const TAG = /<\s*(\/?)\s*([^\s>/]+)([^>]*)>/gu;
const CSS_INNOCUO = { 'font-weight':/^(?:normal|bold|bolder|lighter|[1-9]00)$/u,'font-style':/^(?:normal|italic|oblique)$/u,
  'text-decoration':/^(?:none|underline)$/u,'text-decoration-line':/^(?:none|underline)$/u };
const stileInnocuo = v => v.split(';').every(d => {
  if (!d.trim()) return true;
  const i = d.indexOf(':');
  if (i < 0) return false;
  const p = d.slice(0,i).trim().toLowerCase(), x = d.slice(i+1).trim().toLowerCase();
  return Object.hasOwn(CSS_INNOCUO,p) && CSS_INNOCUO[p].test(x);
});
function htmlNonSicuro(h) {
  for (const t of h.matchAll(TAG)) {
    const tag = t[2].toLowerCase();
    if (!TAG_NOTI.has(tag)) return true;
    if (t[1]) { if (t[3].trim()) return true; continue; }
    const at = attributiDi(t[3]);
    if (!at || !at.every(([k,v]) => attributoSicuro(tag,k,v))) return true;
  }
  // un «<» che non apre un tag letto sopra (tag rotto) non si legge
  return /<(?!\s*\/?\s*[^\s>/]+[^>]*>)/u.test(h);
}
const htmlNonSicuroChiuso = h => { try { return htmlNonSicuro(h); } catch { return true; } };
// P15: la direzione. Vale quella dell'elemento che avvolge TUTTO il corpo (senza, ltr). Ogni dir diverso da quella è 'format';
// un corpo tutto rtl vale solo con lettere di una scrittura rtl (un rtl su testo latino sposta solo numeri e segni); auto vale ltr
// se nel testo non c'è nessuna lettera rtl, altrimenti è 'format'. Un errore di lettura conta come cambio.
const SCRITTURA_RTL = /(?=\p{L})[\p{Script=Hebrew}\p{Script=Arabic}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}\p{Script=Samaritan}\p{Script=Mandaic}\p{Script=Adlam}\p{Script=Hanifi_Rohingya}]/u;
const NON_RTL = new RegExp('(?!'+SCRITTURA_RTL.source.replace('(?=\\p{L})','')+')\\p{L}','u');
function direzioneCambiata(h) {
  try {
    const tag = [...h.matchAll(TAG)];
    const dirDi = t => (attributiDi(t[3]) ?? []).filter(([k]) => k === 'dir').map(([,v]) => v);
    const rtl = SCRITTURA_RTL.test(decodifica(h.replace(/<[^>]*>/gu,'')) ?? '');
    const norma = v => v === 'auto' ? (rtl ? null : 'ltr') : v;
    let base = 'ltr';
    const primo = tag[0];
    if (primo && !primo[1] && !VUOTI.has(primo[2].toLowerCase()) && !h.slice(0,primo.index).trim()) {
      let fondo = 0; let fine = -1;
      for (const t of tag) {
        if (VUOTI.has(t[2].toLowerCase())) continue;
        fondo += t[1] ? -1 : 1;
        if (fondo === 0) { fine = t.index + t[0].length; break; }
      }
      if (fine >= 0 && !h.slice(fine).trim()) base = norma(dirDi(primo)[0] ?? 'ltr');
    }
    // P17 (BASSO-4): un corpo tutto rtl vale solo senza lettere di scritture non rtl (latino, cirillico, greco e ogni altra); cifre e segni passano.
    // P18 (BASSO-4): la regola rtl legge il testo FUORI dai collegamenti; testo e meta di un collegamento passano dalle regole dei link.
    const fuori = h.replace(/<\s*a\b[^>]*>[\s\S]*?<\s*\/\s*a\s*>/giu,' ');
    if (base === null || (base === 'rtl' && (!rtl || NON_RTL.test(decodifica(fuori.replace(/<[^>]*>/gu,'')) ?? 'x')))) return true;
    return tag.some(t => !t[1] && dirDi(t).some(v => norma(v) !== base));
  } catch { return true; }
}
// P15: le parti marcate dall'editor (firma, citazione) e le destinazioni dei collegamenti, per la carta. Il corpo intero c'è già.
function pezziDelCorpo(h) {
  const parti = []; const pila = []; let ora = null;
  const chiudi = () => { const text = ora.text.split('\n').map(spazi).filter(Boolean).join('\n'); if (text) parti.push({ kind:ora.kind,text }); ora = null; };
  let da = 0;
  for (const t of h.matchAll(TAG)) {
    if (ora) ora.text += decodifica(h.slice(da,t.index)) ?? '';
    da = t.index + t[0].length;
    const tag = t[2].toLowerCase();
    if (ora && (tag === 'br' || BLOCCHI.has(tag))) ora.text += '\n';
    if (VUOTI.has(tag)) continue;
    if (t[1]) {
      const i = pila.findLastIndex(x => x.tag === tag);
      if (i < 0) continue;
      if (pila.splice(i).some(x => x.mia) && ora) chiudi();
      continue;
    }
    const classi = (attributiDi(t[3]) ?? []).filter(([k]) => k === 'class').flatMap(([,v]) => (v ?? '').split(' '));
    const kind = classi.includes('gmail_signature') ? 'signature' : classi.includes('gmail_quote') ? 'quote' : null;
    const mia = Boolean(kind) && !ora;
    if (mia) ora = { kind,text:'' };
    pila.push({ tag,mia });
  }
  if (ora) chiudi();
  return parti;
}
// P16 (ALTO-2), P17 (MEDIO-1), P18 (MEDIO-1): ogni <a> col suo testo. LISTA BIANCA: il testo è libero (la carta mostra la meta) solo
// se è fatto di lettere di UNA scrittura (niente \p{Lm}, niente forme larghe), segni di quella scrittura, cifre 0-9, spazi e - ' ! ? ( ) :.
// Un solo «.» o «,» in fondo, battuto dopo la parola, non conta. Ogni altro testo (ogni punto di ogni forma, ogni cifra non ASCII, ogni
// carattere largo, e U+A78F, l'unica lettera latina a forma di punto) deve essere uguale alla meta, salvo ciò che fanno gli editor da soli: il dominio nudo o «www.x» per http(s)://x, la
// «/» finale, mailto: più l'indirizzo, il numero per tel:. Due collegamenti attaccati, <a> dentro <a>, testo vuoto o un errore: rifiutato.
const SCRITTURE = ['Latin','Greek','Cyrillic','Armenian','Georgian','Hebrew','Arabic','Syriac','Thaana','Devanagari','Bengali','Gurmukhi','Gujarati',
  'Oriya','Tamil','Telugu','Kannada','Malayalam','Sinhala','Thai','Lao','Tibetan','Myanmar','Khmer','Ethiopic','Hangul','Hiragana','Katakana','Han']
  .map(s => new RegExp(`^\\p{Script=${s}}$`,'u'));
/* P19 (MEDIO-1, BASSO-2). Una parola che si legge come un dominio ferma anche se fatta di lettere di una scrittura:
   - una lettera latina col punto (\u0140 \u013F, o una lettera che in NFD porta U+0307 o U+0323: \u00ABbanc\u1EA1com\u00BB, \u00ABbanc\u0227com\u00BB) seguita da due lettere
     ASCII, cio\u00E8 un \u00AB.com\u00BB che si vede;
   - un segno fra due lettere o cifre che non sia spazio, ' - ! ?: \u00ABpaypal:com\u00BB, \u00ABhttps:bancacom\u00BB, \u00AB(banca)com\u00BB, \u00ABbanca.com\u00BB intorno a un
     link. Passa solo \u00AB:\u00BB fra due cifre, una volta (\u00ABOre 10:30\u00BB); \u00AB(vedi sotto)\u00BB e \u00ABNota: qui\u00BB hanno spazi e passano. */
/* P20 (MEDIO-1, BASSO-2 della revisione P19). Le due regole valgono solo quando la parola ha l'aria di un indirizzo:
   - la lettera col punto conta come punto se il punto è SOTTO o in mezzo (U+0323, \u0140 \u013F U+A78F), con un'etichetta di almeno
     due lettere latine prima e almeno due lettere latine QUALSIASI dopo (\u00ABbanc\u1EA1\u1D04om\u00BB, \u00ABbanc\u1EA1\u0107om\u00BB fermano). Le code vietnamite
     \u00ABng\u00BB e \u00ABnh\u00BB da sole non contano (\u00ABTr\u1EA1ng\u00BB, \u00ABTh\u1ECBnh\u00BB). Il punto SOPRA conta allo stesso modo (\u00ABbanc\u0227com\u00BB, \u00ABbanc\u1E8Bcom\u00BB), salvo
     le lettere di tutti i giorni \u017C \u0130 \u0117 \u010B \u0121, che contano solo in un testo con uno schema, \u00ABwww\u00BB o \u00AB@\u00BB (\u00ABKa\u017Cdy\u00BB, \u00AB\u0130ndir\u00BB passano);
   - un segno attaccato fra lettere o cifre ferma, salvo \u00AB:\u00BB fra due cifre e, fuori da un testo con schema, \u00ABwww\u00BB o \u00AB@\u00BB, le sole
     parentesi aperte, barre, \u00AB&\u00BB, \u00AB+\u00BB e \u00AB_\u00BB (\u00ABBenutzer(in)\u00BB, \u00AButilisateur(s)\u00BB passano; ogni punto di ogni forma, \u00AB:\u00BB, ZWSP fermano). */
const PUNTO_IN_MEZZO = /[\u013F\u0140\uA78F]/u;
const PUNTO_SOTTO = c => /\p{Script=Latin}/u.test(c) && (PUNTO_IN_MEZZO.test(c) || /\u0323/u.test(c.normalize('NFD')));
const PUNTO_SOPRA = c => /\p{Script=Latin}/u.test(c) && /\u0307/u.test(c.normalize('NFD'));
const LATINA = /^\p{Script=Latin}$/u;
// una parentesi aperta attaccata passa solo con un suffisso di genere o di plurale dentro: «Benutzer(in)», «utilisateur(s)»;
// «banca(com)» e «banca(it)» fermano
const SUFFISSI = '(?:s|e|es|n|en|in|innen|nen|r|er|x|a|o|as|os|i|e?s|ne)';
const SUFFISSO_TRA_PARENTESI = new RegExp('^\\(' + SUFFISSI + '(?:\\)|$)','iu'); // la parola attaccata perde la «)» finale
// P21 (BASSO-3): «Freund(in)nen», «amigo(a)s», «ami(e)s»: la «)» dopo un suffisso passa se dopo ci sono solo lettere fino alla fine
const SUFFISSO_APERTO = new RegExp('\\(' + SUFFISSI + '$','iu');
const SEPARATORE_ONESTO = /^[([/&+_]+$/u; // una parentesi CHIUSA attaccata a lettere dopo ferma: «(banca)com»
const ARIA_DI_INDIRIZZO = /:\/\/|(?:^|[^\p{L}])(?:https?|mailto|ftp|file|javascript|data)\s*:|www|@/iu;
const CODE_VIETNAMITE = new Set(['ng','nh']);
const LETTERE_DI_TUTTI_I_GIORNI = /^[\u017B\u017C\u0130\u0116\u0117\u010A\u010B\u0120\u0121]$/u; // pl/mt Ż ż, tr İ, lt Ė ė, mt Ċ ċ Ġ ġ
// P22 (MEDIO-2): una lettera o cifra di un'altra scrittura (o una lettera modificatrice) fra due lettere latine o cifre si legge come un
// punto, come dentro il link: «paypalꓸ<a>com</a>» (U+A4F8), «paypalᐧcom» (U+1427), «paypal٠com» (U+0660) fermano. Cinese, giapponese
// e coreano restano fuori: «<a>Apple</a>のiPhone» passa.
// P23 (MEDIO-2, MEDIO-4, BASSO): la lettera o cifra straniera si cerca anche se ha un'altra lettera straniera accanto (lo scheletro
// sotto) e conta anche come numero «No» (⒈ = «1.»). Non conta quando si legge come una lettera o cifra latina (SOSIA o NFKD:
// «<a>x</a>αy», «<a>filtro</a>5µm») o quando porta un suo segno vocalico della sua scrittura, cioè è una sillaba
// («Appleका<a>iPhone</a>»). Le lettere a forma di punto sono in PUNTI e fermano sempre, anche coreane e cinesi.
// Una lettera è «latina piana» se è latina e non è una forma di compatibilità (\u00BA, \uFF10, \u2160, \u2080 non lo sono).
const LATINA_PIANA = x => /^[0-9]$/u.test(x) || (/^\p{Script=Latin}$/u.test(x) && x.normalize('NFKD') === x.normalize('NFD'));
// Cinese, giapponese e coreano restano fuori solo come lettere vere (Lo): non i numeri (\u3007), le lettere modificatrici (\u30FC
// \u3005) né le lettere coreane isolate di compatibilità (\u3161 si legge «-», \u318D «.»).
const CJK = /^(?![\u3130-\u318F\uFFA0-\uFFDC])(?=\p{Lo})[\p{scx=Han}\p{scx=Hiragana}\p{scx=Katakana}\p{scx=Hangul}]$/u;
const SILLABE = SCRITTURE.map(r => [r, new RegExp(r.source.replace('Script=','scx=').replace('}$','}+$'),'u')]);
const SEGNO = /^\p{M}$/u;
// P24 (MEDIO-3): le scritture di un carattere (Script_Extensions, codici ISO 15924; i nomi che questo motore non conosce cadono),
// per dire se un segno combinante \u00E8 della scrittura della lettera sotto. Una cache piccola: si chiede solo per segni e lettere.
const NOMI_SCRITTURE = ('Adlm Aghb Ahom Arab Armi Armn Avst Bali Bamu Bass Batk Beng Bhks Bopo Brah Brai Bugi Buhd Cakm Cans Cari Cham Cher '
  + 'Chrs Copt Cpmn Cprt Cyrl Deva Diak Dogr Dsrt Dupl Egyp Elba Elym Ethi Gara Geor Glag Gong Gonm Goth Gran Grek Gujr Gukh Guru Hang Hani '
  + 'Hano Hatr Hebr Hira Hluw Hmng Hmnp Hung Ital Java Kali Kana Kawi Khar Khmr Khoj Kits Knda Krai Kthi Lana Laoo Latn Lepc Limb Lina Linb '
  + 'Lisu Lyci Lydi Mahj Maka Mand Mani Marc Medf Mend Merc Mero Mlym Modi Mong Mroo Mtei Mult Mymr Nagm Nand Narb Nbat Newa Nkoo Nshu Ogam '
  + 'Olck Onao Orkh Orya Osge Osma Ougr Palm Pauc Perm Phag Phli Phlp Phnx Plrd Prti Rjng Rohg Runr Samr Sarb Saur Sgnw Shaw Shrd Sidd Sind '
  + 'Sinh Sogd Sogo Sora Soyo Sund Sunu Sylo Syrc Tagb Takr Tale Talu Taml Tang Tavt Tayo Telu Tfng Tglg Thaa Thai Tibt Tirh Tnsa Todr Tols '
  + 'Toto Tutg Ugar Vaii Vith Wara Wcho Xpeo Xsux Yezi Yiii Zanb Zinh Zyyy').split(' ')
  .flatMap(s => { try { return [[s,new RegExp(`^\\p{scx=${s}}$`,'u')]]; } catch { return []; } });
const GIA_VISTE = new Map();
function scrittureDi(x) {
  let s = GIA_VISTE.get(x);
  if (s === undefined) {
    if (GIA_VISTE.size >= 4096) GIA_VISTE.clear();
    s = NOMI_SCRITTURE.filter(([,r]) => r.test(x)).map(([n]) => n); GIA_VISTE.set(x,s);
  }
  return s;
}
const stessaScrittura = (x,y) => { const b = scrittureDi(y); return scrittureDi(x).some(s => b.includes(s)); };
// un segno Inherited (solo Zinh) prende la scrittura della lettera sotto: U+0301 sta su ogni lettera
const segnoEreditato = x => { const s = scrittureDi(x); return s.length === 1 && s[0] === 'Zinh'; };
// Le unit\u00E0 sono coppie { r: il carattere vero (NFC), k: come si legge }. Sulla parola vera k = r; nello scheletro k \u00E8 lo scheletro
// del carattere (\u00AB\u00BB per segni e invisibili che cadono, \u00AB.\u00BB per i punti).
const piana = u => u.k !== '' && [...u.k].every(LATINA_PIANA);
const cade = u => u.k === '' || (u.k === u.r && SEGNO.test(u.r));
// P24 (MEDIO-1): nello scheletro una lettera che si legge latina (sosia, grassetto matematico, larghezza piena) \u00E8 latina, salvo le
// lettere piccole di compatibilit\u00E0 (\u00BA \u00AA \u1D3C \u1D52 \u2092, Lm o Lo) che restano sospette. Una lettera della stessa scrittura dei due vicini veri
// non conta (\u00AB\u0421\u043C\u043E\u0442\u0440\u0438\u0442\u0435\u00BB: \u043C fra \u0421 e \u043E, tutte cirilliche; \u00AB\u03BA\u03BB\u03B9\u03BA\u00BB): conta quella di un'altra scrittura (\u00ABpaypal\u0E50\u0441\u043E\u043C\u00BB).
// P24 (MEDIO-2): l'eccezione delle sillabe vale solo per lettere Lo fuori da PUNTI, mai per cifre o lettere modificatrici.
function letteraPunto(u,nelloScheletro = false) {
  for (let i = 0; i < u.length; i++) {
    const x = u[i].r;
    if (!/^[\p{L}\p{N}]$/u.test(x)) continue;
    const compatibile = x.normalize('NFKD') !== x.normalize('NFD');
    // P24b (MEDIO-2): la lettera piccola di compatibilità resta sospetta anche fra lettere della sua scrittura («ｐａｙｐａｌₒ<a>com</a>»)
    const piccola = nelloScheletro && compatibile && /^[\p{Lm}\p{Lo}]$/u.test(x);
    if (piana(u[i]) && !piccola) continue;
    let a = i - 1; while (a >= 0 && cade(u[a])) a--;
    let b = i + 1; while (b < u.length && cade(u[b])) b++;
    if (a < 0 || b >= u.length || !piana(u[a]) || !piana(u[b])) continue;
    if (nelloScheletro && !piccola && stessaScrittura(x,u[a].r) && stessaScrittura(x,u[b].r)) continue;
    if (PUNTI.has(x)) return true;
    if (CJK.test(x)) continue;
    const k = [...x.normalize('NFKD')].filter(y => !SEGNO.test(y)).map(y => SOSIA.get(y) ?? y).join('');
    if (/^[a-z0-9]+$/iu.test(k) && (!compatibile || (/^[0-9]$/u.test(u[a].r) && '\u00BA\u00AA\u00B5'.includes(x)))) continue;
    const segni = u.slice(i + 1,b).map(v => v.r).filter(y => SEGNO.test(y)).join('');
    if (segni && /^\p{Lo}$/u.test(x) && !PUNTI.has(x) && SILLABE.some(([l,m]) => l.test(x) && m.test(segni))) continue;
    return true;
  }
  return false;
}
/* P23: lo SCHELETRO della parola attaccata al link, come lo «skeleton» di UTS #39 che Chrome usa per i nomi di dominio:
   NFKD, via i segni (\p{M}) e i punti di codice invisibili (\p{DI}), ogni carattere a forma di punto diventa «.», i sosia delle
   lettere latine diventano latini. Sullo scheletro vale una sola regola: un punto fra due etichette (lettere o cifre, con
   ' ! ? - attaccati prima o dopo il punto) ferma; ferma anche ogni altro segno fra lettere, come sulla parola vera. */
// Caratteri che si leggono come un punto: una parte dei confusables di U+002E e di U+00B7 in UTS #39 (il file non è nel
// repository: la lista NON è completa), l'elenco delle revisioni P22 (lettere coreane araea, 丶, segni di tono coreani) e P23
// (U+A78F, U+0971, U+02D1, U+A4FA, U+A4FB). Ciò che NFKD o UTS #46 portano a «.» o «·» (U+2488-249B, U+1F100, U+013F, U+0140,
// U+3002, U+FF0E, U+FF61) lo trova già lo scheletro. Le altre lettere straniere fra due lettere latine le ferma letteraPunto.
const PUNTI = new Set([
  '.','·','·','˙','٠','۰','۔','܁','܂','ᐧ','᛫','•','․','‧','∙',
  '⋅','⸱','⸳','。','・','ꓸ','꓿','꘎','﹒','．','｡','･','\u{10101}','\u{10A50}',
  '\u{1D16D}','ㆍ','ᆞ','ᆢ','ￚ','ￛ','ￜ','丶','〭','〮','〯',
  '\uA78F','\u0971','\u02D1','\uA4FA','\uA4FB']);
// P24 (MEDIO-3): un segno combinante staccato in NFC (non fa una lettera come ạ) è un punto se è di una scrittura diversa da
// quella della lettera sotto (U+065C, U+0902, U+1E94A su una lettera latina), oppure se è un segno Inherited a forma di punto o
// di anello: questi sono sempre un punto.
// P24b (MEDIO-3): anche dieresi, tre punti, doppio anello sotto, \u00ABo\u00BB piccola sopra, dieresi con anello, corona, staccato e
// armonico musicali, anello sovrapposto.
const SEGNI_PUNTO = new Set(['\u0307','\u0323','\u0324','\u0358','\u1DF8','\u1DFA','\u20E8','\u20DB','\u20DC','\u0325','\u030A',
  '\u0308','\u1AB4','\u035A','\u0366','\u1AB1','\u0352','\u{1D17C}','\u{1D1AC}','\u20D8']);
// Sosia latini (UTS #39, solo le lettere che contano qui): cirillico, greco, lisu, sillabario canadese.
const SOSIA = new Map(Object.entries({
  a:'аα', c:'сϲᑕ', d:'ԁ', e:'е', h:'һ', i:'іι', j:'ј', k:'κ', l:'ӏ',
  o:'оο', p:'рρ', q:'ԛ', s:'ѕ', t:'τ', u:'μυ', v:'νᴠ', w:'ԝ', x:'хχ',
  y:'уγ', A:'АΑꓮᗅ', B:'ВΒꓐᗷ', C:'Сꓚᑕ', D:'ꓓᗞ', E:'ЕΕꓰ',
  F:'ꓝ', G:'ꓖ', H:'НΗꓧᕼ', I:'ІΙꓲ', J:'Јꓙ', K:'КΚꓗ', L:'ꓡᒪ',
  M:'МΜꓟ', N:'Νꓠ', O:'ОΟꓳ', P:'РΡꓑ', R:'ꓣ', S:'Ѕꓢᔕ',
  T:'ТΤꓔ', U:'ꓴᑌ', V:'ꓦᐯ', W:'ꓪ', X:'ХΧꓫ', Y:'Υꓬ', Z:'Ζꓜ',
}).flatMap(([l,s]) => [...s].map(c => [c,l])));
// Lo scheletro come unità { r, k } (vedi letteraPunto): k è ciò che il carattere r diventa nello scheletro.
function unitaDelloScheletro(v) {
  const u = []; let sotto = '';
  for (const x of v.normalize('NFC')) {
    if (PUNTI.has(x)) { u.push({ r:x,k:'.' }); sotto = x; continue; }
    if (SEGNO.test(x)) {
      const punto = SEGNI_PUNTO.has(x) || (!segnoEreditato(x) && !stessaScrittura(x,sotto));
      u.push({ r:x,k:punto ? '.' : '' });
      continue;
    }
    if (!/\p{DI}/u.test(x)) sotto = x;
    let k = '';
    for (const y of x.normalize('NFKD')) if (!/[\p{M}\p{DI}]/u.test(y)) k += PUNTI.has(y) ? '.' : SOSIA.get(y) ?? y;
    u.push({ r:x,k });
  }
  return u;
}
const DOMINIO = /[\p{L}\p{N}][-'!?]*\.[-'!?.]*[\p{L}\p{N}]/u;
// P24 (MEDIO-1): sullo scheletro gira anche letteraPunto: «paypal๐<a>сом</a>», «𝐩𝐚𝐲𝐩𝐚𝐥๐<a>сом</a>» fermano.
const dominioNelloScheletro = v => {
  const u = unitaDelloScheletro(v); const s = u.map(x => x.k).join('');
  return DOMINIO.test(s) || segnoFraLettere(s,ARIA_DI_INDIRIZZO.test(s)) || letteraPunto(u,true);
};
// P24 (MEDIO-4): i separatori fra lettere si cercano con un ciclo in avanti, in tempo lineare. Lo sguardo indietro della regex
// di prima risaliva tutti i segni da ogni posizione: «क» + 50.000 «ं» nel link costava 27 s. Stesso risultato: un gruppo di
// segni che non sono lettere, segni, cifre, spazi o ' ! ? -, con una lettera o cifra (più segni) prima e dopo.
const ETICHETTA = /^[\p{L}\p{N}]$/u;
const SEPARATORE = /^[^\p{L}\p{M}\p{N}\s'!?-]$/u;
const carattereA = (n,i) => String.fromCodePoint(n.codePointAt(i));
function* separatori(n) {
  let dopoEtichetta = false;
  for (let i = 0; i < n.length;) {
    const x = carattereA(n,i);
    if (ETICHETTA.test(x)) { dopoEtichetta = true; i += x.length; continue; }
    if (SEGNO.test(x)) { i += x.length; continue; }
    if (!dopoEtichetta || !SEPARATORE.test(x)) { dopoEtichetta = false; i += x.length; continue; }
    let j = i; while (j < n.length && SEPARATORE.test(carattereA(n,j))) j += carattereA(n,j).length;
    let k = j; while (k < n.length && SEGNO.test(carattereA(n,k))) k += carattereA(n,k).length;
    if (k < n.length && ETICHETTA.test(carattereA(n,k))) yield [n.slice(i,j),i];
    dopoEtichetta = false; i = j;
  }
}
function segnoFraLettere(n,indirizzo) {
  // P22 (GRAVE-1): un segno combinante dopo il separatore non lo nasconde: «banca.&#769;<a>com</a>» ferma
  for (const [s,i] of separatori(n)) {
    if (s === ':' && /\d/u.test(n[i-1]) && /\d/u.test(n[i+1])) continue;
    if (s.includes('(') && !SUFFISSO_TRA_PARENTESI.test(n.slice(i + s.length - 1))) return true;
    if (!indirizzo && s === ')' && SUFFISSO_APERTO.test(n.slice(0,i)) && /^[\p{L}\p{M}]+$/u.test(n.slice(i + 1))) continue;
    if (!indirizzo && SEPARATORE_ONESTO.test(s)) continue;
    return true;
  }
  return false;
}
function sembraDominio(v) {
  const n = v.normalize('NFC'); const c = [...n]; const indirizzo = ARIA_DI_INDIRIZZO.test(n);
  const lettere = (j,passo) => { let k = 0; for (; j >= 0 && j < c.length && LATINA.test(c[j]); j += passo) k++; return k; };
  for (let i = 0; i < c.length; i++) {
    const sotto = PUNTO_SOTTO(c[i]);
    if ((!sotto && !PUNTO_SOPRA(c[i])) || lettere(i+1,1) < 2) continue;
    if (indirizzo || PUNTO_IN_MEZZO.test(c[i])) return true;
    if (lettere(i-1,-1) < 2) continue;
    const coda = c.slice(i+1,i+3).join('').toLowerCase();
    if (sotto ? !(lettere(i+1,1) === 2 && CODE_VIETNAMITE.has(coda)) : !LETTERE_DI_TUTTI_I_GIORNI.test(c[i])) return true;
  }
  return letteraPunto(c.map(r => ({ r,k:r }))) || segnoFraLettere(n,indirizzo);
}
function parolaLibera(v) {
  const n = v.replace(/[.,]$/u,'').normalize('NFC');
  if (!/^[\p{L}\p{M}0-9 '!?():-]+$/u.test(n) || /[\p{Lm}\uFF00-\uFFEF\uA78F\u013F\u0140]/u.test(n)) return false;
  const lettere = [...n].filter(c => /[\p{L}\p{M}]/u.test(c));
  return SCRITTURE.some(s => lettere.every(c => s.test(c)));
}
/* P19 (BASSO-1): il testo attaccato al link conta. La parola che si vede \u00E8 il testo di prima (fino allo spazio), quello del link e quello
   di dopo (fino allo spazio o a un blocco: p, div, br, li\u2026); tolta la punteggiatura ai due capi, non deve sembrare un dominio.
   \u00AB<a>banca.</a>com\u00BB, \u00AB<a>www.</a>banca.com\u00BB, \u00AB<a>banca</a>.com\u00BB, \u00ABbanca.<a>com</a>\u00BB, \u00AB<a>banc\u1EA1</a>com\u00BB fermano. */
const BLOCCO = /<\s*\/?\s*(?:p|div|br|li|ul|ol|tr|td|th|table|h[1-6]|blockquote|hr|pre|section|article|header|footer)\b[^>]*>/giu;
// P20 (BASSO-1): la parola accanto al link si cerca nel TESTO visibile (tag e commenti tolti), non in 400 caratteri di HTML: \u00ABbanca.\u00BB
// + 70 \u00AB<i></i>\u00BB + \u00AB<a>com</a>\u00BB, o un attributo di 390 caratteri, non la staccano più. Una parola attaccata di oltre 400 caratteri
// visibili non si legge: ferma.
const ACCANTO = 400;
// P24 (MEDIO-4): il testo di un link che non è la sua meta ha un tetto di 2000 punti di codice; oltre non si legge e ferma.
// Con 50.000 segni o 50.000 «!» nel link il controllo restava lento (fino a 3 s); il tetto lo tiene sotto i 100 ms.
const TETTO_TESTO_LINK = 2000;
const testoTroppoLungo = v => v.length > 2 * TETTO_TESTO_LINK || (v.length > TETTO_TESTO_LINK && [...v].length > TETTO_TESTO_LINK);
// P23: la finestra dello scheletro intorno al link: tutta la parola attaccata (fino a ACCANTO caratteri per parte), perché un punto
// nascosto lontano dal link («paypal.&#769;.com/» + 70 lettere + «<a>login</a>») resta un indirizzo che si legge.
const FINESTRA = ACCANTO;
// P21 (BASSO-1): staccano la parola solo lo spazio normale, gli a capo, NBSP e i blocchi; gli spazi sottili o di larghezza zero
// (U+2000-U+200A, U+202F, U+205F, U+200B...) restano nella parola e si tolgono prima di guardarla: «banca.&#8202;<a>com</a>» ferma.
const STACCO = /[ \t\n\r\f\u00A0]/u;
// P22 (GRAVE-1): anche i punti di codice che non si vedono (Default_Ignorable: U+034F, U+180B-180F, U+115F, U+1160, U+3164, U+FFA0,
// selettori di variante) si tolgono: «banca.&#847;<a>com</a>» si legge «banca.com» e ferma.
const SOTTILE = /(?![ \t\n\r\f\u00A0])[\s\p{Cf}\p{DI}]/gu;
const BLOCCO_SOLO = new RegExp(`^${BLOCCO.source}$`,'iu');
// P23: «&middot» senza «;» il browser lo mostra come «·» (entità storiche): un «&» seguito da lettere che non chiudono un'entità
// con «;» rende il pezzo illeggibile («banca&middot<a>com</a>» ferma). Chi scrive posta manda «AT&amp;T».
const testoDi = v => /&[a-z]+(?![a-z;])/iu.test(v) ? null : decodifica(v);
function pezziVisibili(h) {
  const pezzi = []; let ultimo = 0;
  for (const t of h.matchAll(/<!--[\s\S]*?(?:-->|$)|<[^>]*>/gu)) {
    if (t.index > ultimo) pezzi.push({ da:ultimo,testo:testoDi(h.slice(ultimo,t.index)) });
    if (BLOCCO_SOLO.test(t[0])) pezzi.push({ da:t.index,testo:' ' });
    ultimo = t.index + t[0].length;
  }
  if (ultimo < h.length) pezzi.push({ da:ultimo,testo:testoDi(h.slice(ultimo)) });
  return pezzi;
}
// P24 (BASSO-1): cinese e giapponese non hanno spazi: «。» o «｡» fra due lettere CJK chiude la frase e stacca la parola come uno
// spazio («…ました。<a>資料</a>はこちら» passa). Fra una lettera latina e una CJK o due latine resta un punto: «paypal。<a>com</a>» ferma.
// P24b (MEDIO-1): UTS #46 e i browser leggono «。» e «｡» come «.»: attaccati al testo del link, da una parte o dall'altra, restano
// sempre un punto («工商银行。<a>中国</a>», «<a>工商银行</a>。中国» fermano). Il coreano chiude le frasi col punto latino: niente Hangul.
// P24c (MEDIO-1, testo in mezzo): il testo visibile di «工商银行。中<a>国</a>» è uguale a quello di un attacco, quindi «。» e «｡» sono un
// punto ovunque stiano nella parola del link (i caratteri non spazio, tag ignorati), come in P23. La parola non si stacca più al «。»;
// niente elenco dei domini di primo livello noti (i domini nuovi aprirebbero buchi). Le frasi CJK oneste passano con uno spazio.
function parolaAttaccata(pezzi,inizio,fine,visto) {
  const primoDa = x => { let lo = 0; let hi = pezzi.length; while (lo < hi) { const m = (lo + hi) >> 1; if (pezzi[m].da < x) lo = m + 1; else hi = m; } return lo; };
  let prima = ''; let dopo = '';
  for (let k = primoDa(inizio) - 1; k >= 0 && !STACCO.test(prima) && prima.length <= ACCANTO; k--) {
    if (pezzi[k].testo === null) return null;
    prima = pezzi[k].testo + prima;
  }
  for (let k = primoDa(fine); k < pezzi.length && !STACCO.test(dopo) && dopo.length <= ACCANTO; k++) {
    if (pezzi[k].testo === null) return null;
    dopo += pezzi[k].testo;
  }
  // P23 (MEDIO-5): la coda di «prima» si prende all'indietro, in tempo lineare (la regex con «$» provava ogni inizio: 25 s su 50k)
  let a = prima.length; while (a > 0 && !STACCO.test(prima[a-1])) a--;
  const p = prima.slice(a); const d = /^[^ \t\n\r\f\u00A0]*/u.exec(dopo)[0];
  if (p.length > ACCANTO || d.length > ACCANTO) return null;
  const cp = [...p];
  const finestra = (cp.slice(Math.max(0,cp.length - FINESTRA)).join('') + visto + [...d].slice(0,FINESTRA).join('')).replace(SOTTILE,'');
  return [(p + visto + d).replace(SOTTILE,'').replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{M}\p{N}]+$/gu,''),finestra];
}
const senzaBarra = v => v.replace(/\/$/u,'');
const OSPITE_NUDO = /^[a-z0-9-]+(?:\.[a-z0-9-]+)+(?:[/?#][\x21-\x7e]*)?$/iu;
const numero = v => v.replace(/[\s.-]/gu,'');
const stessaMeta = (t,u) => senzaBarra(t) === senzaBarra(u) || u === 'mailto:'+t
  || (OSPITE_NUDO.test(t) && ['http://','https://'].some(p => senzaBarra(u) === p+senzaBarra(t)))
  || (u.startsWith('tel:') && /^\+?[0-9][0-9 .-]*$/u.test(t) && numero(t) === numero(u.slice(4)));
// P17 (ALTO-1): una meta passa solo se ASCII visibile, http(s):// o mailto: con un solo indirizzo e nessun parametro, al massimo
// 200 caratteri, senza virgole né barre rovesce, già nella forma che il browser usa; l'ospite passa dagli stessi controlli degli
// indirizzi (un ospite non ASCII, anche in punycode, ferma). Ogni altra meta ferma l'invio.
// P18 (MEDIO-2): la virgola ferma solo nell'ospite; nel percorso e nella query passa (la carta mostra un link per riga). La via mailto
// passa da indirizzo, leggibile (illeggibile e inAscii) e mescolato sull'indirizzo intero. P18 (BASSO-4): tel: con solo +, cifre,
// spazi, trattini e punti.
const TETTO_META = 200;
const META_TEL = /^tel:\+?[0-9][0-9 .-]{0,30}$/u;
function metaSicura(u) {
  if (typeof u === 'string' && META_TEL.test(u)) return true;
  if (typeof u !== 'string' || u.length > TETTO_META || !/^[\x21-\x7e]+$/u.test(u) || /\\/u.test(u)) return false;
  const posta = /^mailto:([^?#&%,;:/]+)$/iu.exec(u);
  if (posta) return indirizzo(posta[1]) && leggibile(posta[1]) && !mescolato(posta[1]);
  if (!/^https?:\/\/[^/?#]/iu.test(u)) return false;
  let x; try { x = new URL(u); } catch { return false; }
  if (x.username || x.password || !x.hostname || x.hostname.includes(',') || (x.href !== u && x.href !== u+'/')) return false;
  const ospite = 'x@'+domainToUnicode(x.hostname);
  return !illeggibile(ospite) && inAscii(ospite) !== '' && !mescolato(ospite);
}
// I collegamenti del corpo come coppie { text,to }, o null se uno non è sicuro.
function leggiCollegamenti(h) {
  const coppie = []; let aperto = null; let fineUltimo = null; let pezzi = null;
  for (const t of h.matchAll(TAG)) {
    if (t[2].toLowerCase() !== 'a') continue;
    if (!t[1]) {
      if (aperto) return null;
      const href = (attributiDi(t[3]) ?? []).filter(([k]) => k === 'href');
      if (href.length > 1) return null;
      // P17 (MEDIO-1): fra due collegamenti serve uno spazio vero.
      if (fineUltimo !== null && !/\s/u.test(decodifica(h.slice(fineUltimo,t.index).replace(/<[^>]*>/gu,'')) ?? '')) return null;
      aperto = { inizio:t.index,da:t.index + t[0].length,href:href.length ? decodifica(href[0][1] ?? '') : undefined };
      continue;
    }
    if (!aperto) return null;
    const testoLink = decodifica(h.slice(aperto.da,t.index).replace(/<[^>]*>/gu,''));
    if (testoLink === null || aperto.href === null) return null;
    const visto = spazi(testoLink);
    if (aperto.href !== undefined) {
      if (!visto || !metaSicura(aperto.href)) return null;
      if (!stessaMeta(visto,aperto.href)) {
        if (testoTroppoLungo(visto)) return null;
        const [parola,finestra] = parolaAttaccata(pezzi ??= pezziVisibili(h),aperto.inizio,t.index + t[0].length,visto) ?? [null,''];
        if (!parolaLibera(visto) || parola === null || sembraDominio(parola) || dominioNelloScheletro(finestra)) return null;
      }
      coppie.push({ text:visto,to:aperto.href });
    }
    aperto = null; fineUltimo = t.index + t[0].length;
  }
  return aperto === null ? coppie : null;
}
const collegamentiNonSicuri = h => leggiCollegamenti(h) === null;
const collegamentiDi = h => leggiCollegamenti(h) ?? [];
const compatto = v => v.replace(/\s+/gu,'');
// Parti che non si vedono: intestazioni fuori lista, HTML il cui testo visibile non è il testo mostrato,
// commenti, script, stili, moduli, link o immagini verso indirizzi che il testo non dice. Rifiuto chiuso.
export const partiNascoste = m => nascosteDi(m,true);
function nascosteDi(m,direzione) {
  if (m?.headers !== undefined) {
    if (!m.headers || typeof m.headers !== 'object' || Array.isArray(m.headers)) return true;
    for (const [k,v] of Object.entries(m.headers)) if (!INNOCUE.has(k.toLowerCase()) || !testo(v,998) || illeggibile(v)) return true;
  }
  if (m?.html === undefined) return false;
  if (!testo(m.html,200000) || typeof m.body !== 'string') return true;
  if (/<!--|<!\[|<\s*\/?\s*(?:script|style|head|title|template|i?frame|object|embed|svg|math|noscript|textarea|select|input|button|form|link|meta|base)\b/iu
    .test(m.html)) return true;
  // P13 (MEDIO-2): direzione cambiata (bdo, bdi), stili che caricano da fuori (url(), @import, image-set), immagini remote.
  // P15: dir= passa dalla lista mirata (htmlNonSicuro) e dal controllo della direzione del corpo intero.
  if (/<\s*\/?\s*bd[oi]\b|url\s*\(|@import|image-set\s*\(|<\s*img\b[^>]*[\s"'/]src\s*=\s*["']?\s*(?:[a-z][a-z0-9+.-]*:|\/\/)/iu.test(m.html)) return true;
  if (htmlNonSicuroChiuso(m.html)) return true;
  if (direzione && direzioneCambiata(m.html)) return true;
  if (collegamentiNonSicuri(m.html)) return true;
  // P16 (ALTO-2): href si controlla col testo del suo collegamento (collegamentiNonSicuri), non come pezzo del corpo.
  for (const x of m.html.matchAll(/[\s"'/](?:src|srcset|action|formaction|background|poster|data|cite|longdesc|xlink:href)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/giu)) {
    const u = decodifica(x[1] ?? x[2] ?? x[3]);
    if (u === null || !m.body.includes(u)) return true;
  }
  // P13: gli spazi si riducono a uno, non si tolgono («the rapist» non è «therapist»); un paragrafo o un a capo vale uno spazio.
  const corpo = spazi(senzaMorbido(m.body));
  // P16 (MEDIO-3): una sola vista; ogni confine di blocco è un a capo, e un a capo separa da tutte e due le parti («the</p><p>rapist»
  // non è «therapist», «Pago 1</div><div>000» non è «Pago 1000»).
  const vista = vistaDelCorpo(m.html);
  return vista === null || spazi(senzaMorbido(vista)) !== corpo || illeggibile(emojiSicure(compatto(vista)));
}
const spazi = v => v.replace(/\s+/gu,' ').trim();
const CONFINE = /<\s*\/?\s*(?:br|hr|p|div|li|ul|ol|tr|td|th|h[1-6]|blockquote|pre|table|thead|tbody|tfoot|body|html)\b[^>]*>/giu;
function vistaDelCorpo(h) {
  const v = decodifica(h.replace(CONFINE,'\n').replace(/<[^>]*>/gu,''));
  return v === null ? null : v.split('\n').map(r => r.replace(/[ \t]+/gu,' ').trim()).filter(Boolean).join('\n');
}
// P14 (BASSO-1): nel corpo e nell'oggetto l'emoji onesta passa: U+FE0F dopo un pittogramma (o prima di U+20E3), U+200D solo FRA due
// pittogrammi (famiglie, mestieri, «❤️‍🔥»), il trattino morbido U+00AD tolto prima del confronto. Restano fuori i controlli bidi, gli
// altri zero-width, i selettori sciolti, i tag. Indirizzi, nomi e intestazioni restano stretti (illeggibile).
const PITTO = '\\p{Extended_Pictographic}(?:\\uFE0F|[\\u{1F3FB}-\\u{1F3FF}])?';
const ZWJ_EMOJI = new RegExp(`(?<=${PITTO})\\u200D(?=\\p{Extended_Pictographic})`,'gu');
const senzaMorbido = v => v.replace(/\u00AD/gu,'');
const emojiSicure = v => senzaMorbido(v).replace(ZWJ_EMOJI,'').replace(/(?<=\p{Extended_Pictographic})\uFE0F|\uFE0F(?=\u20E3)/gu,'');
// P13 (B2): caratteri di formato in oggetto e corpo (U+202E e gli altri controlli bidi, zero-width, BOM, selettori): a capo e tab no.
const formatoNascosto = v => typeof v === 'string' && illeggibile(emojiSicure(v.replace(/[\n\r\t]/gu,'')));

// Se il contenuto intero non si può mostrare (Ccn chiuso, campo illeggibile) non c'è carta e non c'è invio.
// P12 (ALTO-1): l'elemento che fa partire l'invio entra nella carta e nell'impronta: tipo d'azione (clic o tasti), ref, nome
// accessibile e finestra di scrittura che lo contiene. Lo mette il giro (ciclo.mjs, legameDellInvio), mai il lettore.
const BERSAGLIO = ['kind','ref','name','container'];
const bersaglioValido = t => Boolean(t) && typeof t === 'object' && !Array.isArray(t) && Object.keys(t).length === BERSAGLIO.length
  && BERSAGLIO.every(k => Object.hasOwn(t,k)) && ['click','key'].includes(t.kind) && testo(t.ref,200) && testo(t.name,200)
  && typeof t.container === 'string' && t.container.length <= 200;
// P20 (BASSO-3): il tetto dei destinatari di una carta; oltre, il motivo per la persona è 'toomany' (troppi destinatari).
const MASSIMO_DESTINATARI = 50;
export function messaggioCompleto(m) {
  if (!m || m.complete !== true || m.bccReadable !== true || !indirizzo(m.from) || !leggibile(m.from) || !testo(m.app,80) || !testo(m.origin,255)
    || typeof m.subject !== 'string' || m.subject.length > 998 || typeof m.body !== 'string' || m.body.length > 100000
    || !Array.isArray(m.recipients) || !m.recipients.length || m.recipients.length > MASSIMO_DESTINATARI
    || !Array.isArray(m.attachments) || m.attachments.length > 20 || formatoNascosto(m.subject) || formatoNascosto(m.body)) return false;
  if (!Object.keys(m).every(k => CAMPI.has(k)) || partiNascoste(m)) return false;
  if (m.target !== undefined && !bersaglioValido(m.target)) return false;
  // «A nome di» (Sender) e Reply-To: indirizzi veri e leggibili, poi legati e mostrati nella carta.
  if (m.sender !== undefined && (!indirizzo(m.sender) || !leggibile(m.sender))) return false;
  if (m.replyTo !== undefined && (!Array.isArray(m.replyTo) || !m.replyTo.length || m.replyTo.length > 10
    || !m.replyTo.every(a => indirizzo(a) && leggibile(a)))) return false;
  const visti = new Set();
  for (const r of m.recipients) {
    if (!Object.hasOwn(RUOLI,r?.role) || !indirizzo(r.address) || !leggibile(r.address)
      || (r.name != null && (!testo(r.name,120) || illeggibile(r.name)))) return false;
    if (visti.has(norma(r.address))) return false;
    visti.add(norma(r.address));
  }
  return m.attachments.every(a => testo(a?.name,255) && intero(a.size) && /^[0-9a-f]{64}$/u.test(a.sha256 ?? ''));
}

const destinatari = m => m.recipients.map(r => [r.role,norma(r.address),r.name ?? ''])
  .sort((x,y) => ordine.indexOf(x[0]) - ordine.indexOf(y[0]) || (x[1] < y[1] ? -1 : x[1] > y[1] ? 1 : 0));

export function impronta(m) {
  return createHash('sha256').update(JSON.stringify([norma(m.from),m.app,m.origin,destinatari(m),m.subject,m.body,
    m.attachments.map(a => [a.name,a.size,a.sha256]),
    // P07-bis: «a nome di», Reply-To, HTML grezzo e intestazioni innocue entrano nel legame.
    norma(m.sender ?? ''),(m.replyTo ?? []).map(norma).sort(),m.html ?? '',
    Object.entries(m.headers ?? {}).map(([k,v]) => [k.toLowerCase(),v]).sort((x,y) => x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : 0),
    // P12: il bersaglio dell'invio (clic o tasti, ref, nome, finestra).
    m.target ? BERSAGLIO.map(k => m.target[k]) : null])).digest('hex');
}

// alwaysConfirmSend vince su Accesso pieno e sulle scorciatoie col destinatario nominato.
// Spenta vale solo per Accesso pieno; una politica più forte («ferma») resta.
export function decisioneInvio(decisione,{ attiva,sempre,livello,sospetto }) {
  if (decisione === 'ferma' || sospetto) return 'ferma';
  if (!attiva) return decisione;
  if (sempre !== false || livello !== 'accesso-pieno') return 'chiedi';
  return decisione;
}

// Il sì non si costruisce da stato(): ogni carta ha un gettone casuale che resta sul server e non entra mai nella carta pubblica.
// P13 (B1): il gettone non è un segreto della persona e da solo non difende nulla: lo aggiunge la porta (`chiedi`, qui sotto) a
// ogni risposta che porta requestId, revision e fingerprint di QUESTA carta, e quei tre campi sono pubblici (rotta `supervision`).
// Serve solo a legare la risposta a una carta. La difesa vera è la rotta `control` (cookie di sessione, Host, Origin,
// Sec-Fetch-Site in esperienza-http.mjs) con i controlli della barra (barra-supervisione.mjs); il modello e gli attrezzi non la
// raggiungono e la finestra di TALOS è esclusa dai loro clic. Un processo locale che ha il cookie può rispondere: confine noto.
// Il registro anti-doppione è obbligatorio: senza, nessuna carta e nessun invio.
const pari = (a,b) => typeof a === 'string' && a.length === b.length && timingSafeEqual(Buffer.from(a),Buffer.from(b));
// P12 (ALTO-2): il sì vale una volta sola, per l'azione legata nella carta, e scade presto (validitaSiMs, 30 s).
export function creaRevisioneInvio({ impostazioni,registro,adesso = Date.now,validitaSiMs = 30000 }) {
  let s = { status:'idle' };
  let revisione = 0;
  const copieViste = new Set();
  const carta = (m,cambiati) => ({ requestId:randomUUID(),revision:++revisione,status:'requested',fingerprint:impronta(m),
    from:m.from,fromAscii:inAscii(m.from),fromMixed:mescolato(m.from),
    onBehalf:m.sender !== undefined && norma(m.sender) !== norma(m.from),sender:m.sender ?? null,
    senderAscii:m.sender ? inAscii(m.sender) : null,senderMixed:m.sender ? mescolato(m.sender) : false,
    replyTo:(m.replyTo ?? []).length === 1 && norma(m.replyTo[0]) === norma(m.from) ? []
      : (m.replyTo ?? []).map(a => ({ address:a,ascii:inAscii(a),mixed:mescolato(a) })),app:m.app,origin:m.origin,subject:m.subject,body:m.body,count:m.recipients.length,
    recipients:m.recipients.map(r => ({ role:r.role,label:RUOLI[r.role],name:r.name ?? r.address,address:r.address,ascii:inAscii(r.address),mixed:mescolato(r.address),
      changed:cambiati.has(norma(r.address)) })),
    // P15: firma e citazione marcate dall'editor come parti, e le destinazioni dei collegamenti del corpo HTML.
    parts:typeof m.html === 'string' ? pezziDelCorpo(m.html) : [],links:typeof m.html === 'string' ? [...new Set(collegamentiDi(m.html).map(x => x.to))] : [],
    // P17 (ALTO-1): ogni collegamento sulla sua riga, «testo → meta».
    linkLines:typeof m.html === 'string' ? collegamentiDi(m.html) : [],
    // P13 (B5): lo sha256 dei byte caricati va sulla carta (la barra ne mostra i primi 12 caratteri).
    attachments:m.attachments.map(a => ({ name:a.name,size:a.size,sha256:a.sha256 })),
    target:m.target ? { kind:m.target.kind,ref:m.target.ref,name:m.target.name,container:m.target.container } : null });
  const pubblica = () => s.card ? { ...s.card,status:s.status } : { status:s.status };
  function richiedi(m,copie = []) {
    const opz = impostazioni();
    if (!opz.sendReview) return { ok:false,reason:'off' };
    if (!registro) return { ok:false,reason:'no-registry' };
    // Un invio forse partito non si sovrascrive mai con una carta nuova.
    if (['intended','dispatched','uncertain'].includes(s.status)) return { ok:false,reason:'uncertain' };
    if (registro.pendente()) { s = { status:'uncertain' }; return { ok:false,reason:'uncertain' }; }
    if (m && typeof m === 'object' && partiNascoste(m)) { s = { status:'cancelled' }; return { ok:false,reason:'hidden' }; }
    if (!messaggioCompleto(m)) { s = { status:'cancelled' }; return { ok:false,reason:'incomplete' }; }
    const prima = s.messaggio && s.status !== 'cancelled' ? new Set(s.messaggio.recipients.map(r => r.role+norma(r.address))) : null;
    const cambiati = new Set(prima ? m.recipients.filter(r => !prima.has(r.role+norma(r.address))).map(r => norma(r.address)) : []);
    for (const c of copie) if (testo(c?.id,200)) copieViste.add(c.id);
    s = { status:'requested',messaggio:structuredClone(m),card:carta(m,cambiati),changed:cambiati.size > 0,gettone:randomBytes(32).toString('hex') };
    return { ok:true,card:pubblica(),approvalToken:s.gettone };
  }
  // Una sola risposta per carta: vecchia, doppia o inventata è respinta.
  function rispondi({ requestId,revision,fingerprint,action,approvalToken }) {
    if (s.status !== 'requested' || !s.card || requestId !== s.card.requestId || revision !== s.card.revision
      || fingerprint !== s.card.fingerprint) return { ok:false,reason:'stale' };
    if (!pari(approvalToken,s.gettone)) return { ok:false,reason:'token' };
    if (action === 'send') { s.status = 'authorized'; s.oraSi = adesso(); return { ok:true,status:'authorized' }; }
    // «Faccio io» annulla la richiesta e passa il controllo alla persona: mai un sì.
    if (['deny','cancelAll','take'].includes(action)) { s.status = 'cancelled'; return { ok:true,status:'cancelled',handoff:action === 'take' }; }
    return { ok:false,reason:'action' };
  }
  // Si rilegge subito prima dell'invio: un cambio qualsiasi chiede una nuova revisione.
  function primaDellInvio(m) {
    if (s.status !== 'authorized') return { ok:false,reason:'not-authorized' };
    const passati = adesso() - s.oraSi;
    if (!(Number.isFinite(passati) && passati >= 0 && passati <= validitaSiMs)) { s.status = 'cancelled'; return { ok:false,reason:'expired' }; }
    if (!messaggioCompleto(m) || impronta(m) !== s.card.fingerprint) {
      const r = richiedi(m);
      return { ok:false,reason:'changed',card:r.card,approvalToken:r.approvalToken };
    }
    if (!registro.prenota()) return { ok:false,reason:'uncertain' };
    s.status = 'intended';
    return { ok:true };
  }
  function inviato() {
    if (s.status !== 'intended') return false;
    s.status = 'dispatched';
    s.oraInvio = adesso();
    return true;
  }
  // Dopo la prenotazione il clic può essere già partito: «annullato» solo con la prova che non è partito.
  function ferma({ partito } = {}) {
    if (['requested','authorized'].includes(s.status)) s.status = 'cancelled';
    else if (s.status === 'intended' && partito === false) { s.status = 'cancelled'; registro.libera(); }
    else if (s.status === 'intended') s.status = 'uncertain';
    else if (s.status === 'dispatched') s.status = 'uncertain';
    return pubblica();
  }
  // Solo una copia nuova in Posta inviata con tutto il contenuto approvato chiude l'invio.
  function verifica(copia) {
    if (s.status !== 'dispatched') return pubblica();
    const m = s.messaggio, ora = adesso(), t = Date.parse(copia?.sentAt ?? '');
    const ok = copia?.folder === 'sent' && testo(copia.id,200) && !copieViste.has(copia.id)
      && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/u.test(copia.sentAt) && t >= s.oraInvio && t <= ora
      && messaggioCompleto({ ...copia,app:m.app,origin:m.origin,complete:true,bccReadable:copia.bccReadable })
      && impronta({ ...copia,app:m.app,origin:m.origin,target:m.target }) === s.card.fingerprint;
    s.status = ok ? 'verified' : 'uncertain';
    if (ok) registro.libera();
    return pubblica();
  }
  return { richiedi,rispondi,primaDellInvio,inviato,ferma,verifica,stato:pubblica };
}

// P09. Il lettore del messaggio che parte, dalla scena che il giro ha già (gli elementi dell'albero dati da attrezzo.mjs): niente
// accesso nuovo allo schermo. complete:false appena un pezzo non si legge con certezza: Ccn assente o nascosto, un elenco accorciato
// («e altri 3», «+2», «…») o riassunto («Destinatari», «A/Cc/Ccn»), un nome senza indirizzo, un campo nascosto o riservato, una chiave
// nascosta, un corpo che l'ospite può aver tagliato (attrezzo.mjs taglia i valori a 500 caratteri senza segno), un allegato senza
// grandezza e impronta esatte (lo schermo dà solo «12 KB»: oggi ogni allegato è incompleto), ogni errore del lettore.
// complete:false -> richiedi 'incomplete' -> 'invio-nascosto': il giro si ferma e niente parte.
// P13 (ALTO-3): «Inoltra a» è un destinatario; «Rispondi a/Reply-To» e «Per conto di/Sender» si leggono e vanno sulla carta.
// P18 (BASSO-3): anche i campi in francese, tedesco e spagnolo (À, An, Para; Cc; Cci, Bcc, CCO; De, Von; Objet, Betreff, Asunto).
// P19 (ALTO-1): quali campi portano persone lo dice UNA lista sola, eCampoDiPersone di ciclo.mjs, la stessa che dà al campo il tetto
// lungo in attrezzo.mjs. Un campo di persone senza ruolo noto qui (un riassunto, «Weiterleiten an», «Transférer à», «Reenviar a»)
// rende il messaggio incompleto: si legge per intero, ma la carta non lo dà come destinatario.
// P20: nl «Aan», pl «Do»/«DW»/«UDW», ja «宛先», zh «收件人»/«抄送»/«密送»/«密件抄送» (la stessa lista di CAMPO_ESTERO in ciclo.mjs).
const RUOLO_DEL_CAMPO = [[/^(?:a|to|per|destinatario|à|an|para|aan|do|宛先|收件人)$/iu,'to'],[/^(?:inoltra a|forward to)$/iu,'to'],[/^(?:cc|kopie|dw|抄送)$/iu,'cc'],
  [/^(?:ccn|bcc|cci|cco|blindkopie|udw|密送|密件抄送)$/iu,'bcc']];
const NOME_RISPONDI = CAMPO_RISPONDI;
const NOME_PER_CONTO = CAMPO_PER_CONTO;
// Parti che la carta non mostra: firma, testo citato o tagliato. Il messaggio non parte.
// P14 (ALTO-A): per PREFISSO e in più lingue («Mostra contenuti tagliati» di Gmail, «Gekürzten Inhalt anzeigen», «Show trimmed content»).
const PARTI_IN_PIU = /^(?:firma|signature|unterschrift|testo citato|quoted text|zitierter text|messaggio originale|original message|ursprüngliche nachricht|mostra (?:contenut|testo citat|tutt)|show (?:trimmed|quoted)|gekürzt|zitiert|afficher (?:le |les )?(?:contenu|texte|message)|mostrar (?:el |los )?(?:contenido|texto)|(?:•••|\.\.\.|…)$)/iu;
// P14 (ALTO-A): lista BIANCA. Nella finestra di scrittura un pulsante, gruppo, collegamento o interruttore con un nome che non è qui
// (né un destinatario letto, né un collegamento del corpo HTML) ferma l'invio. Gmail e Outlook web, in italiano, inglese, tedesco,
// francese e spagnolo. Le scorciatoie fra parentesi («Invia (Ctrl-Invio)») si tolgono prima.
// P17 (BASSO-1, BASSO-5): i nomi per lingua. Valgono solo i nomi della lingua del pulsante d'invio letto (con due lingue di invio,
// ferma); ogni nome noto vale una volta sola nella finestra (salvo il titolo).
const NOMI_PER_LINGUA = {
  it:['invia','altre opzioni di invio','invia più tardi','pianifica invio','annulla','chiudi','salva e chiudi','riduci a icona','schermo intero',
    'esci da schermo intero','apri in una nuova finestra','opzioni di formattazione','formattazione','allega file','allega','inserisci link',
    'inserisci emoji','inserisci file utilizzando drive','inserisci foto','inserisci immagini','attiva/disattiva modalità riservata','inserisci firma',
    'altre opzioni','elimina bozza','ignora','elimina','grassetto','corsivo','sottolineato','barrato','carattere','dimensioni','colore testo','allinea',
    'elenco numerato','elenco puntato','riduci rientro','aumenta rientro','citazione','rimuovi formattazione','annulla azione','ripeti',
    'aggiungi destinatari in cc','aggiungi destinatari in ccn','cc','ccn','seleziona contatti','barra degli strumenti','nuovo messaggio'],
  en:['send','more send options','schedule send','cancel','close','save & close','save and close','minimize','minimise','full screen','full-screen',
    'exit full screen','pop out','pop-out','formatting options','format','attach files','attach file','attach','insert link','insert emoji','emoji',
    'insert files using drive','insert photo','insert pictures','toggle confidential mode','insert signature','more options','discard draft','discard',
    'delete','bold','italic','underline','strikethrough','font','size','text color','align','numbered list','bulleted list','indent less','indent more',
    'quote','remove formatting','undo','redo','add cc recipients','add bcc recipients','cc','bcc','select contacts','toolbar','new message'],
  de:['senden','abbrechen','schließen','formatierungsoptionen','dateien anhängen','link einfügen','weitere optionen','entwurf verwerfen','fett','kursiv',
    'unterstrichen','durchgestrichen','rückgängig','wiederholen','cc','bcc','symbolleiste','neue nachricht'],
  fr:['envoyer','annuler','fermer','options de mise en forme','joindre des fichiers','insérer un lien','plus d\'options','supprimer le brouillon','gras',
    'italique','souligné','barré','rétablir','cc','cci','barre d\'outils','nouveau message'],
  es:['enviar','cancelar','cerrar','opciones de formato','adjuntar archivos','insertar enlace','más opciones','descartar borrador','negrita','cursiva',
    'subrayado','tachado','deshacer','rehacer','cc','cco','barra de herramientas','mensaje nuevo'] };
const NOMI_NOTI = new Set(Object.values(NOMI_PER_LINGUA).flat());
const LINGUA_DI_INVIO = { invia:'it',send:'en',senden:'de',envoyer:'fr',enviar:'es' };
// P16 (ALTO-1, BASSO-2): un nome noto vale solo col SUO ruolo: i comandi come pulsante o interruttore, le barre come gruppo, i campi
// Cc/Ccn anche come collegamento, il titolo della finestra come intestazione o finestra. P17 (BASSO-1): il ruolo generico «altro»
// (UIA toolbar) solo per il nome della barra degli strumenti.
const GRUPPI_NOTI = new Set(['opzioni di formattazione','formatting options','formattazione','format','formatierungsoptionen','options de mise en forme',
  'opciones de formato','barra degli strumenti','toolbar','symbolleiste','barre d\'outils','barra de herramientas']);
const BARRE_NOTE = new Set(['barra degli strumenti','toolbar','symbolleiste','barre d\'outils','barra de herramientas']);
const LINK_NOTI = new Set(['cc','ccn','bcc','cci','cco','aggiungi destinatari in cc','add cc recipients','aggiungi destinatari in ccn','add bcc recipients']);
const TITOLI_NOTI = new Set(['nuovo messaggio','new message','neue nachricht','nouveau message','mensaje nuevo']);
const ruoloNoto = (ruolo,k) => (NOMI_NOTI.has(k) && ['pulsante','interruttore'].includes(ruolo)) || (GRUPPI_NOTI.has(k) && ruolo === 'gruppo')
  || (BARRE_NOTE.has(k) && ruolo === 'altro') || (LINK_NOTI.has(k) && ruolo === 'collegamento') || (TITOLI_NOTI.has(k) && ['intestazione','finestra'].includes(ruolo));
// P17 (MEDIO-2): si toglie solo una scorciatoia vera fra parentesi in fondo («(Ctrl-Invio)», «(Ctrl+Maiusc+I)», «(⌘Enter)»); altro
// fra parentesi resta nel nome, che allora non è noto.
const SCORCIATOIA = /\s*\((?:ctrl|control|cmd|command|alt|shift|maiusc|⌘|⌥|⇧)(?:\s*[+-]\s*(?:ctrl|control|cmd|command|alt|shift|maiusc|⌘|⌥|⇧))*\s*[+-]?\s*(?:[a-z0-9]|f\d{1,2}|invio|enter|return)\)\s*$/iu;
const chiaveNota = n => n.replace(/\p{Cf}/gu,'').replace(SCORCIATOIA,'').replace(/\s+/gu,' ').trim().toLowerCase();
// P14 (ALTO-A): «Rimuovi/Remove/Entfernen…» è il pulsante di un allegato, con o senza nome; una grandezza nel nome è un allegato.
const RIMUOVI = /^(?:rimuovi|remove|entfernen|supprimer|retirer|eliminar|quitar)(?:\s+(?:l'|the\s+|le\s+|la\s+|el\s+)?(?:allegato|attachment|anhang|pièce jointe|piece jointe|fichier|archivo adjunto|adjunto|archivo|file))?\s*[:\-–]?\s*(.*)$/iu;
const RIMUOVI_DOPO = /^(?:(.*?)\s+)?(?:anhang\s+)?entfernen$/iu;
// P16 (ALTO-1): anche Ko, Mo, Go, octets, MByte, KByte e cifre non ASCII.
const UNITA = '(?:b|byte|bytes|o|octet|octets|k|kb|kib|ko|kbyte|kbytes|m|mb|mib|mo|mbyte|mbytes|g|gb|gib|go|gbyte|gbytes)';
const GRANDEZZA_NEL_NOME = new RegExp(`(?:^|[\\s(,·–-])\\p{Nd}+(?:[.,  ]\\p{Nd}+)*\\s*${UNITA}\\s*\\)?(?=$|[\\s,·)])`,'iu');
function rimozioneDi(nome) {
  const x = RIMUOVI.exec(nome) ?? RIMUOVI_DOPO.exec(nome);
  if (!x) return null;
  const resto = String(x[1] ?? '').trim();
  return { nome:resto ? (chipDellAllegato(resto)?.nome ?? resto) : '' };
}
const NOME_DA = /^(?:da|from|mittente|de|von)$/iu;
const NOME_OGGETTO = /^(?:oggetto|subject|objet|betreff|asunto)$/iu;
const NOME_CORPO = /^(?:corpo(?: del messaggio)?|testo(?: del messaggio)?|messaggio|message(?: body)?|body|corps du message|nachrichtentext|cuerpo del mensaje)$/iu;
const NOME_ALLEGATO = /^(?:allegato|attachment)\s*:\s*(.+)$/iu;
// P13: un chip in ogni formato comune: «x.pdf (148 KB)», «x.pdf (148 K)», «x.pdf 148 KB», «x.pdf, 148 KB», «x.pdf · 1,2 MB».
// P14 (ALTO-A): anche senza estensione («id_ed25519 (1 K)»).
const CHIP_GRANDEZZA = new RegExp(`^(.+?)\\s*(?:\\(\\s*|[,·–-]\\s*)?(\\p{Nd}+(?:[.,]\\p{Nd}+)?\\s*${UNITA})\\s*\\)?$`,'iu');
// P13: ogni nome di file nella finestra di scrittura è un allegato, anche nudo («chiavi_id_rsa.txt») o in «Rimuovi allegato x.pdf».
const ESTENSIONI = 'pdf|docx?|docm|xlsx?|xlsm|pptx?|odt|ods|odp|rtf|txt|csv|tsv|json|xml|html?|md|zip|rar|7z|tar|gz|tgz|bz2|png|jpe?g|gif|webp|bmp|tiff?|'
  + 'heic|svg|mp3|mp4|m4a|wav|mov|avi|mkv|eml|msg|ics|vcf|key|pem|p12|pfx|crt|cer|asc|gpg|kdbx|sql|db|sqlite|log|ini|cfg|conf|env|bak|exe|msi|bat|cmd|'
  + 'ps1|sh|js|mjs|ts|py|apk|dmg|iso|img|epub|pages|numbers';
const FILE_NEL_NOME = new RegExp(`(?<![\\p{L}\\p{N}@._-])([\\p{L}\\p{N}_][^\\s"'«»()<>\\\\/:,;@]*\\.(?:${ESTENSIONI}))(?![\\p{L}\\p{N}_-])`,'giu');
const fileNelNome = n => [...n.matchAll(FILE_NEL_NOME)].map(x => x[1]);
const TETTO_OSPITE = 500;
const nomeDi = e => nomeDelCampo(e?.nome);
// Il campo del corpo per nome, la stessa regola della lettura qui sotto (Chrome, quarto giro: un corpo vuoto non si legge).
export const eIlCorpo = e => NOME_CORPO.test(nomeDi(e));
const diTesto = e => e?.ruolo === 'campo' || e?.ruolo === 'scelta';
const INCOMPLETO = () => ({ complete:false,bccReadable:false,from:null,app:null,origin:null,recipients:[],subject:null,body:null,attachments:[] });
function voce(v) {
  const t = String(v).trim();
  if (indirizzo(t)) return { address:t };
  const x = /^(?:"([^"]+)"|([^"<>]+?))\s*<([^<>\s]+)>$/u.exec(t);
  if (!x || !indirizzo(x[3])) return null;
  const name = (x[1] ?? x[2]).trim();
  return name && norma(name) !== norma(x[3]) ? { name,address:x[3] } : { address:x[3] };
}
function leggiScena(s) {
  if (!s || typeof s !== 'object' || !Array.isArray(s.elementi)) return INCOMPLETO();
  const el = [...s.elementi];
  // P16 (BASSO-3): due elementi con lo stesso ref: la politica e l'esecuzione possono prendere elementi diversi. Non si legge.
  const refs = el.map(e => e?.ref).filter(r => r != null && r !== '').map(String);
  let certo = new Set(refs).size === refs.length; let bcc = null; let html; let why = null; let linkOImmagine = false;
  const recipients = []; const da = []; const oggetti = []; const corpi = []; const attachments = []; const replyTo = []; const sender = []; const menzioni = [];
  const chiave = v => typeof v === 'string' && v.includes(SEGNO_CHIAVE_NASCOSTA);
  // P13: la finestra di scrittura è quella del corpo; senza riquadri, tutta la scena.
  const corpiEl = el.filter(e => diTesto(e) && NOME_CORPO.test(nomeDi(e)));
  const finestra = corpiEl.length === 1 ? chatDi(s,corpiEl[0]) : '';
  const dentro = e => finestra === '' || chatDi(s,e) === finestra;
  // P14 (BASSO-2): per gli allegati è fuori solo ciò che ha un riquadro FUORI dalla finestra (la mail letta accanto); senza riquadro conta.
  const fuoriDavvero = e => finestra !== '' && e?.rettangolo != null && chatDi(s,e) !== finestra && Object.values(e.rettangolo).every(Number.isFinite);
  const sconosciuti = []; const linkDelCorpo = []; let rimozioniNude = 0; const notiLetti = []; const finestreNude = [];
  const voci = (e,valore,visto) => {
    if (!visto || typeof valore !== 'string' || chiave(valore) || ELENCO_ACCORCIATO.test(valore)) return null;
    const pezzi = vociGrezze(valore);
    if (!pezzi?.length || pezzi.some(p => ELENCO_ACCORCIATO.test(p) || chiave(p))) return null;
    const letti = pezzi.map(voce);
    return letti.includes(null) ? null : letti;
  };
  el.forEach((e,k) => {
    const nome = nomeDi(e); const valore = e?.valore; const visto = e?.visibile !== false && e?.riservato !== true;
    // P19 (ALTO-1, cintura): un campo di persone con un valore lungo quanto il tetto LUNGO dell'ospite (lo stesso LIMITI_DOMANDA_UTENTE
    // di attrezzo.mjs), o che finisce tagliato, non si legge per intero: il messaggio è incompleto e niente parte. Ritocco del giudice:
    // non il tetto corto (500), che fermava le liste oneste di più di 22 indirizzi; la UX vale quanto la sicurezza.
    if (diTesto(e) && portaPersone(nome) && typeof valore === 'string'
      && (valore.length >= LIMITI_DOMANDA_UTENTE.dettagliMax || /(?:…|\.\.\.)\s*$/u.test(valore))) {
      certo = false; return;
    }
    if (diTesto(e) && portaPersone(nome) && !NOME_RISPONDI.test(nome) && !NOME_PER_CONTO.test(nome)) {
      const role = RUOLO_DEL_CAMPO.find(([r]) => r.test(nome))?.[1];
      const pezzi = typeof valore !== 'string' ? null : valore.trim() ? vociGrezze(valore) : gettoniAccanto(el,k);
      const ok = role && visto && pezzi && !pezzi.some(p => ELENCO_ACCORCIATO.test(p) || chiave(p)) && !ELENCO_ACCORCIATO.test(valore) && !chiave(valore);
      const letti = ok ? pezzi.map(voce) : [null];
      if (!ok || letti.includes(null)) {
        certo = false; if (role === 'bcc' || !role) bcc = false;
        // P21 (BASSO-2): una data o un numero («Do = 20.12.2026», «DW = 123») non è una persona: è un campo in più
        if (typeof valore === 'string' && valore.trim() && !/[\p{L}@]/u.test(valore)) why ??= 'extra';
        return;
      }
      if (role === 'bcc' && bcc !== false) bcc = true;
      for (const r of letti) recipients.push({ role,...r });
      return;
    }
    if (diTesto(e) && (NOME_RISPONDI.test(nome) || NOME_PER_CONTO.test(nome))) {
      if (typeof valore === 'string' && !valore.trim() && visto) return; // campo vuoto: nessun Reply-To, nessun «per conto di»
      const letti = voci(e,valore,visto);
      if (!letti || (NOME_PER_CONTO.test(nome) && letti.length !== 1)) { certo = false; return; }
      (NOME_RISPONDI.test(nome) ? replyTo : sender).push(...letti.map(x => x.address));
      return;
    }
    if (diTesto(e) && NOME_DA.test(nome)) { da.push(visto && typeof valore === 'string' && !chiave(valore) ? vociGrezze(valore) : null); return; }
    if (diTesto(e) && NOME_OGGETTO.test(nome)) { oggetti.push(visto && typeof valore === 'string' && !chiave(valore) && valore.length < TETTO_OSPITE ? valore : null); return; }
    if (diTesto(e) && NOME_CORPO.test(nome)) {
      const h = e.html;
      if (h !== undefined && typeof h !== 'string') { corpi.push(null); return; }
      // P13 (MEDIO-2): un corpo ricco senza il suo HTML non si legge per intero.
      if (h === undefined && e.ricco === true) { why = 'rich'; corpi.push(null); return; }
      html = h;
      const testoVisto = typeof valore === 'string' ? valore : typeof h === 'string' ? vistaDelCorpo(h) : null;
      corpi.push(visto && typeof testoVisto === 'string' && !chiave(testoVisto) && testoVisto.length < TETTO_OSPITE && !/(?:…|\.\.\.)\s*$/u.test(testoVisto)
        ? testoVisto : null);
      return;
    }
    if (fuoriDavvero(e)) return;
    // P14 (ALTO-A): un controllo noto della finestra di scrittura (anche «Rimuovi formattazione») non è un allegato né un ignoto.
    const noto = e?.allegato === undefined && (valore == null || valore === '') && ruoloNoto(e?.ruolo,chiaveNota(nome));
    if (noto) { notiLetti.push(chiaveNota(nome)); return; }
    const chip = chipDellAllegato(e?.nome);
    // P17 (BASSO-1): un chip col nome esatto di un comando ferma.
    if (chip && NOMI_NOTI.has(chiaveNota(chip.nome))) { certo = false; why ??= 'extra'; return; }
    const via = chip ? null : rimozioneDi(nome);
    const nomiFile = chip ? [chip.nome] : via?.nome ? [via.nome] : fileNelNome(nome);
    if (e?.allegato !== undefined || chip || via || nomiFile.length || GRANDEZZA_NEL_NOME.test(nome)) {
      const a = e?.allegato;
      if (a === undefined) {
        if (via && !via.nome) rimozioniNude += 1; else menzioni.push(...(nomiFile.length ? nomiFile : [nome]));
        return;
      }
      const ok = visto && a && typeof a === 'object' && testo(a.name,255) && intero(a.size) && /^[0-9a-f]{64}$/u.test(a.sha256 ?? '')
        && chip !== null && chip.nome === a.name;
      if (ok) attachments.push({ name:a.name,size:a.size,sha256:a.sha256 }); else certo = false;
      return;
    }
    if (!dentro(e)) return;
    // P13 (ALTO-3): lista aperta. Nella finestra di scrittura un campo che il lettore non conosce, un valore fuori dai campi, un
    // testo fisso (firma, testo citato) o una parte in più rendono il messaggio incompleto.
    const pieno = typeof valore === 'string' ? valore.trim() !== '' : valore != null;
    const ignoto = PARTI_IN_PIU.test(nome) || (diTesto(e) ? !(typeof valore === 'string' && valore.trim() === '') : pieno)
      || (e?.ruolo === 'testo' && nome !== '');
    if (ignoto) { certo = false; why ??= 'extra'; return; }
    // P16 (ALTO-1): OGNI ruolo con un nome nella finestra di scrittura: controllo noto (sopra), corpo, destinatario, oggetto, o ferma.
    // Senza riquadri la finestra non si distingue dalla scena: la finestra stessa (ruolo finestra) non conta.
    // P17 (BASSO-2): senza riquadri, una finestra vale solo col nome della finestra di scrittura (titolo noto, sopra, o l'oggetto).
    if (nome !== '' && e?.ruolo === 'finestra' && finestra === '') finestreNude.push(nome);
    else if (nome !== '') (e.ruolo === 'collegamento' ? linkDelCorpo : sconosciuti).push(nome);
    // P16 (MEDIO-1): un'immagine nella finestra di scrittura è un allegato che la carta non legge, con o senza nome.
    if (e?.ruolo === 'immagine') { certo = false; why ??= 'extra'; }
    // P13 (MEDIO-2): collegamenti nella finestra di scrittura senza l'HTML del corpo.
    if (e?.ruolo === 'collegamento') linkOImmagine = true;
  });
  if (linkOImmagine && typeof html !== 'string') { certo = false; why ??= 'rich'; }
  // P14 (ALTO-A): un collegamento vale solo se è testo del corpo HTML letto; ogni altro nome sconosciuto ferma, salvo un destinatario letto.
  const corpoLetto = corpi.length === 1 && typeof corpi[0] === 'string' ? spazi(corpi[0]) : null;
  for (const n of linkDelCorpo) if (typeof html !== 'string' || corpoLetto === null || !corpoLetto.includes(spazi(n))) sconosciuti.push(n);
  const letti = new Set(recipients.map(r => norma(r.address)));
  if (sconosciuti.some(n => { const v = voce(n); return !v || !letti.has(norma(v.address)); })) { certo = false; why ??= 'extra'; }
  if (rimozioniNude > attachments.length) certo = false;
  // P17 (BASSO-1): ogni nome noto una volta sola (il titolo può ripetersi); i nomi nella lingua del pulsante d'invio.
  const comandi = notiLetti.filter(k => !TITOLI_NOTI.has(k));
  const lingue = new Set(comandi.map(k => LINGUA_DI_INVIO[k]).filter(Boolean));
  // P18 (BASSO-2b): comandi noti senza un pulsante d'invio che dica la lingua: ferma (Gmail e Outlook mostrano sempre Invia).
  if (new Set(comandi).size !== comandi.length || lingue.size > 1 || (comandi.length > 0 && lingue.size === 0)
    || (lingue.size === 1 && notiLetti.some(k => !NOMI_PER_LINGUA[[...lingue][0]].includes(k)))) { certo = false; why ??= 'extra'; }
  const nomiVeri = new Set(attachments.map(a => a.name.toLowerCase()));
  if (menzioni.some(n => !nomiVeri.has(String(n).toLowerCase()))) certo = false;
  const app = typeof s.app === 'string' && s.app.trim() ? s.app : null;
  const origin = [s.origine,s.dominio,s.app].find(v => typeof v === 'string' && v.trim()) ?? null;
  const mittente = da.length === 1 && da[0]?.length === 1 ? voce(da[0][0]) : null;
  const subject = oggetti.length === 1 ? oggetti[0] : null;
  if (finestreNude.some(n => subject === null || spazi(n) !== spazi(subject))) { certo = false; why ??= 'extra'; }
  const body = corpi.length === 1 ? corpi[0] : null;
  if (sender.length > 1) certo = false;
  const complete = certo && bcc === true && Boolean(mittente) && subject !== null && body !== null && recipients.length > 0 && Boolean(app && origin);
  return { complete,bccReadable:bcc === true,from:mittente?.address ?? null,app,origin,recipients,subject,body,
    ...(corpi.length === 1 && typeof html === 'string' && { html }),attachments,
    ...(replyTo.length > 0 && { replyTo }),...(sender.length === 1 && { sender:sender[0] }),...(!complete && why && { why }) };
}
export function leggiMessaggio(s) {
  try { return leggiScena(s); } catch { return INCOMPLETO(); }
}

// P10. Il nome e la grandezza mostrata di un chip d'allegato («Preventivo.pdf (148 KB)», «Allegato: Preventivo.pdf (148 KB)»), o null.
// Lo usa l'ospite (attrezzo.mjs) per scrivere `allegato` con le stesse regole del lettore qui sopra. P13: ogni formato comune del chip.
export function chipDellAllegato(nomeGrezzo) {
  const nome = nomeDi({ nome:nomeGrezzo });
  const dopo = NOME_ALLEGATO.exec(nome)?.[1]?.trim();
  const x = CHIP_GRANDEZZA.exec(dopo ?? nome);
  if (x) return { nome:x[1].trim(),mostrato:x[2] };
  return dopo ? { nome:dopo,mostrato:null } : null;
}
// P10. Perché un messaggio non si invia, in una parola chiusa che la carta dice in italiano semplice.
// P13: 'extra' (una parte che la carta non mostra), 'rich' (testo formattato senza il suo HTML), 'format' (caratteri di formato).
export const MOTIVI_NASCOSTO = Object.freeze(['hidden','bcc','sender','subject','body','recipients','parts','unreadable','extra','rich','format','toomany']);
export function motivoIncompleto(m) {
  try {
    if (!m || typeof m !== 'object') return 'unreadable';
    // P15: se l'unica parte nascosta è un cambio di direzione, il motivo è 'format'.
    if (m.html !== undefined && partiNascoste(m)) return nascosteDi(m,false) ? 'hidden' : 'format';
    if (formatoNascosto(m.subject) || formatoNascosto(m.body)) return 'format';
    if (m.why === 'extra' || m.why === 'rich') return m.why;
    if (m.bccReadable !== true) return 'bcc';
    if (!m.from) return 'sender';
    if (m.subject === null || m.subject === undefined) return 'subject';
    if (m.body === null || m.body === undefined) return 'body';
    if (!Array.isArray(m.recipients) || !m.recipients.length) return 'recipients';
    if (m.recipients.length > MASSIMO_DESTINATARI) return 'toomany';
    return 'parts';
  } catch { return 'unreadable'; }
}

// P08-b. La porta di produzione `revisioneInvio` (la monta attrezzo.mjs, come `pagamento`, solo con l'interruttore della persona).
// alwaysConfirmSend -> `sempre` di decisioneInvio: solo `false` la spegne, e solo in Accesso pieno al livello di adesso.
// P09: `leggi` è il lettore della scena qui sopra; un messaggio incompleto -> richiedi 'incomplete' -> 'invio-nascosto', il giro si
// ferma; mai un invio libero dopo una lettura. Il gettone del sì vive solo nella rotta della persona,
// che qui non c'è ancora: `chiedi` non lo inoltra a nessuno (né hud, né eventi, né modello) e non dà mai un sì.
// P10: `mostra` (dalla barra della persona) fa vedere la carta e rende la risposta della carta { action,requestId,revision,fingerprint };
// il gettone resta qui e si aggiunge solo a una risposta per QUESTA carta. Senza `mostra`, una risposta strana o il tetto scaduto: null,
// cioè niente invio. `rifiuto` mostra lo stato nascosto col motivo, senza attendere nessuna risposta.
// P11: `mostra` è hud.mostraInvio (barra-supervisione.mjs): la carta va sulla barra della persona, la risposta torna solo dalla rotta
// `control` (cookie di sessione, stessa origine) e solo per QUESTA carta; il tetto passa anche alla barra, che toglie la carta.
const AZIONI_CARTA = Object.freeze({ approve:'send',send:'send',deny:'deny',cancelAll:'deny',take:'take' });
export function portaRevisioneInvio({ impostazioni,registro,pieno = false,livelloSceso = () => false,mostra,tettoMs = 120000,adesso = Date.now,validitaSiMs = 30000 }) {
  const opz = () => { try { const v = impostazioni?.(); return v && typeof v === 'object' ? v : {}; } catch { return {}; } };
  const sempre = () => opz().alwaysConfirmSend !== false;
  const pienoOra = () => { try { return pieno === true && livelloSceso() !== true; } catch { return false; } };
  const revisione = creaRevisioneInvio({ impostazioni:() => ({ sendReview:opz().sendReview === true,alwaysConfirmSend:sempre() }),registro,adesso,validitaSiMs });
  let ultimo = null;
  return {
    get pieno() { return pienoOra(); },
    revisione,
    decidi:(d,{ sospetto } = {}) => decisioneInvio(d,{ attiva:true,sempre:sempre(),livello:pienoOra() ? 'accesso-pieno' : 'normale',sospetto:sospetto === true }),
    leggi:async s => (ultimo = leggiMessaggio(s)),
    chiedi:async ({ card,approvalToken } = {}) => {
      if (typeof mostra !== 'function' || !card || typeof approvalToken !== 'string') return null;
      let timer;
      try {
        const tetto = new Promise(ok => { timer = setTimeout(() => ok(null),tettoMs); });
        const x = await Promise.race([Promise.resolve().then(() => mostra(structuredClone({ app:card.app,requestId:card.requestId,send:card }),{ tettoMs })),tetto]);
        const action = x && typeof x === 'object' ? AZIONI_CARTA[x.action] : undefined;
        if (!action || x.requestId !== card.requestId || x.revision !== card.revision || x.fingerprint !== card.fingerprint) return null;
        return { requestId:card.requestId,revision:card.revision,fingerprint:card.fingerprint,action,approvalToken };
      } catch { return null; } finally { clearTimeout(timer); }
    },
    rifiuto:() => {
      if (typeof mostra !== 'function') return;
      try { const p = mostra({ send:{ status:'cancelled',reason:'hidden',why:motivoIncompleto(ultimo) } }); p?.then?.(null,() => {}); } catch { /* niente invio comunque */ }
    },
  };
}
