/*
 * TALOS Cyber B5-UI (16/12/2026) — il SERVIZIO della Console Kali dietro le rotte `/api/v1/cyber/kali/*`.
 *
 * Bozzetto approvato: `giudice/bozzetti/kali/kali-variante-B.html` (variante B, una colonna). Decisioni dell'owner del 16/12:
 *   - i comandi delicati si consentono con UN CLIC su «Consenti» (niente pressione lunga);
 *   - per i siti in produzione la seconda conferma è SCRIVERE IL NOME DEL SITO.
 *
 * ⛔ Il gettone della seconda conferma (`emettiConfermaUmana`, origine 'carta-interfaccia') nasce SOLO dentro `consenti()` e
 *   `attivaAmbito()`, chiamate dalle rotte POST con la guardia del gesto (Origin di loopback + Sec-Fetch-Site same-origin), e va
 *   SOLO alla funzione interna `alConsenso` di chi ha chiesto la carta (il kernel). Nessun valore di ritorno, nessuna lista e
 *   nessun errore lo contiene: un modello non lo può leggere, nemmeno chiamando le rotte.
 * ⛔ Le carte le crea solo il kernel (`chiediConferma`): nessuna rotta HTTP crea una carta.
 * ⛔ Tutto spento finché `funzioniCyberAccese()` non è vero (B4): ogni metodo lancia KALI_CYBER_SPENTA, tranne `stato()`.
 */
import { randomBytes } from 'node:crypto';
import { readFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { isIP } from 'node:net';
import { join } from 'node:path';
import { oscuraFormeDiSegreto } from '../forme-di-segreto.mjs';
import { PROGRAMMI_KALI_RUN } from './attrezzo-kali-run.mjs';
import { oscuraComandoKali } from './registro-kali.mjs';
import {
  emettiConfermaUmana, emettiGettone, firmaAmbito, improntaDelFileAmbito, verificaAmbitoFirmato, nomeDaProvare, SCHEMA_AMBITO, CLASSI,
} from './ambito-firmato.mjs';

export const DURATA_CARTA_KALI_MS = 5 * 60 * 1000;
export const CARTE_KALI_MASSIME = 16;
const ID_CARTA = /^[A-Za-z0-9_-]{22}$/u;
const HEX64 = /^[0-9a-f]{64}$/u;
const ORIGINE_INTERFACCIA = 'carta-interfaccia';

/* Giro 3 (16/12/2026): le carte dei rifiuti del bozzetto (stato s5) nascono dal registro firmato, non dalla pagina. Due tipi soli, come
   nel bozzetto: «chiede i permessi di amministratore» (con la versione normale, se c'è) e «programma che spedisce pacchetti fatti a mano».
   ⛔ Dentro una carta: voce, tipo, comando, alternativa, bersaglio. Mai firme, hash o gettoni; il comando passa da oscuraFormeDiSegreto. */
export const FINESTRA_RIFIUTI_MS = 30 * 60 * 1000;
export const CARTE_RIFIUTO_MASSIME = 8;
const PRIVILEGIO = new Set(['sudo', 'su', 'doas', 'pkexec', 'runuser', 'chroot', 'unshare', 'nsenter']);
/* Giro 4 (mutante M8 della verifica): le opzioni di sudo, doas, su e runuser che prendono un VALORE (`sudo -u root masscan`): il
   programma vero e quello dopo il valore, non il valore. Da `man sudo` (-u -g -h -p -C -D -R -r -t -T -U), `man doas` (-u -C),
   `man su`/`man runuser` (-u -g -G -s -w). */
const OPZIONI_CON_VALORE = new Set(['-u', '-g', '-G', '-h', '-p', '-C', '-D', '-R', '-r', '-t', '-T', '-U', '-s', '-w', '--user', '--group',
  '--host', '--prompt', '--close-from', '--chdir', '--chroot', '--role', '--type', '--command-timeout', '--other-user', '--shell', '--whitelist-environment']);
const PACCHETTI_A_MANO = new Set(['masscan', 'zmap', 'hping3', 'nping', 'scapy', 'unicornscan', 'arp-scan']);
const NMAP_GREZZE = new Set(['-sS', '-sU', '-sA', '-sF', '-sN', '-sX', '-O', '-A']);
const nomeProgramma = (p) => String(p).replace(/^.*[/\\]/u, '').replace(/\.exe$/iu, '').toLowerCase();
const pulito = (testo, tetto) => oscuraFormeDiSegreto(String(testo)).slice(0, tetto);
function argvDelComando(testo) {
  try { const a = JSON.parse(testo); if (Array.isArray(a) && a.every((x) => typeof x === 'string')) return a; } catch { /* testo semplice */ }
  return String(testo ?? '').trim().split(/\s+/u).filter(Boolean);
}
/** Una voce «rifiutato» del registro ⇒ la carta del bozzetto, o null se non è uno dei due tipi. */
export function cartaDelRifiuto(voce) {
  /* giro 5 (K1): l'argv si oscura pezzo per pezzo PRIMA di unirlo: unito senza virgolette, un `;` dentro un argomento
     (`msfconsole -x "set PASS X; run"`) taglierebbe il segmento lontano dal nome dello strumento */
  const argv = JSON.parse(oscuraComandoKali(JSON.stringify(argvDelComando(voce?.comando))));
  let i = 0; let privilegio = false;
  while (i < argv.length && PRIVILEGIO.has(nomeProgramma(argv[i]))) { privilegio = true; i += 1; while (i < argv.length && argv[i].startsWith('-')) i += OPZIONI_CON_VALORE.has(argv[i]) ? 2 : 1; }
  const resto = argv.slice(i);
  const programma = resto.length ? nomeProgramma(resto[0]) : '';
  let tipo = null; let alternativa = null;
  if (PACCHETTI_A_MANO.has(programma)) tipo = 'pacchetti';
  else if (privilegio || (programma === 'nmap' && resto.some((a) => NMAP_GREZZE.has(a)))) {
    tipo = 'admin';
    const normale = resto.map((a) => (programma === 'nmap' && a === '-sS' ? '-sT' : a));
    const usabile = Object.hasOwn(PROGRAMMI_KALI_RUN, programma) && !(programma === 'nmap' && normale.some((a) => NMAP_GREZZE.has(a)));
    alternativa = usabile ? pulito(normale.join(' '), 300) : null;
  }
  if (!tipo) return null;
  return { voce: voce.n, tipo, comando: pulito(argv.join(' '), 300), alternativa, bersaglio: typeof voce.bersaglio === 'string' ? pulito(voce.bersaglio, 253) : null };
}

function errore(code, messaggio, reason = null) {
  return Object.assign(new Error(messaggio), { code, ...(reason ? { reason } : {}) });
}

/** Il nome scritto dalla persona contro quello del sito: spazi ai lati, maiuscole e il punto finale non contano. Vuoto: mai uguale. */
export function nomeSitoUguale(scritto, sito) {
  const n = (s) => String(s ?? '').trim().toLowerCase().replace(/\.$/u, '');
  return typeof scritto === 'string' && n(sito) !== '' && n(scritto) === n(sito);
}

export function idCartaValido(id) { return typeof id === 'string' && ID_CARTA.test(id); }

function motivoPubblicoAmbito(e) {
  const m = String(e?.motivo ?? '').split(':')[0];
  return /^[a-z0-9-]{1,60}$/u.test(m) ? m : 'ambito-non-valido';
}

export function creaServizioKali({
  funzioniCyberAccese = () => false, registro = null, creaRegistro = null, percorsoRegistro = null, casa = null,
  chiavi = null, ora = Date.now, verifica = verificaAmbitoFirmato, risolviTxt, scarica, cartellaAmbiti = null, alFermaTutto = null,
} = {}) {
  const carte = new Map(); // id → carta (con le funzioni interne)
  const gettoniEmessi = new Map(); // gettone della prova → dominio
  const prove = new Map(); // dominio → { metodo, gettone, scadenza, provata }
  let attivo = null; // { nome, verificato, scade }
  let installazione = null;

  const acceso = () => funzioniCyberAccese() === true;
  function richiediAcceso() { if (!acceso()) throw errore('KALI_CYBER_SPENTA', 'Cyber features off'); }
  function prendiRegistro() {
    if (!registro && typeof creaRegistro === 'function') registro = creaRegistro();
    return registro;
  }
  function scrivi(dati) {
    const r = prendiRegistro();
    return r ? r.registra({ via: 'pc', bersaglio: null, ...dati }) : null;
  }
  function pulisciScadute() {
    const t = ora();
    for (const [id, c] of carte) if (c.scade <= t) carte.delete(id);
  }
  function cartaPubblica(c) {
    return { id: c.id, titolo: c.titolo, perche: c.perche, spiegazione: c.spiegazione, comando: oscuraComandoKali(c.comando), sito: c.sito, porta: c.porta, // giro 5 (K7): la carta aperta senza password
     
      produzione: c.produzione, chi: c.chi, scade: new Date(c.scade).toISOString() };
  }
  function riassuntoAmbito() {
    if (!attivo) return null;
    const v = attivo.verificato;
    return { id: v.id, nome: attivo.nome, produzione: v.produzione === true, soloNonDistruttive: v.soloNonDistruttive === true,
      finestra: v.finestra ? { da: new Date(v.finestra.da).toISOString(), a: new Date(v.finestra.a).toISOString() } : null,
      bloccati: (v.bloccati ?? []).map((b) => ({ bersaglio: b.bersaglio, motivo: b.motivo })) };
  }

  return Object.freeze({
    acceso,
    async stato() {
      if (!acceso()) return { acceso: false };
      /* B5 cablaggio: ciò che manca lo si dice (200), senza errore e senza chiedere niente a WSL; la Console lo mostra. */
      const mancano = [];
      if (!chiavi?.chiavePrivata || !chiavi?.chiavePubblica || !chiavi?.keyId) mancano.push('chiavi');
      if (!registro && typeof creaRegistro !== 'function' && mancano.length === 0) mancano.push('registro'); // senza chiavi il registro manca di conseguenza
      if (!casa || typeof casa.stato !== 'function') mancano.push('casa');
      /* B5 giro 3: chiavi presenti ma rotte (file vuoto, parziale) ⇒ lo stato dice anche il perché (`chiavi: 'chiavi-vuote'`). */
      const motivoChiavi = mancano.includes('chiavi') && typeof chiavi?.problema === 'function' ? chiavi.problema() : null;
      if (mancano.length > 0) return { acceso: true, disponibile: false, mancano, carteInAttesa: carte.size, ...(motivoChiavi ? { chiavi: motivoChiavi } : {}) };
      let installata = null;
      if (casa && typeof casa.stato === 'function') { try { installata = (await casa.stato())?.installata === true; } catch { installata = false; } }
      const r = prendiRegistro();
      pulisciScadute();
      return { acceso: true, disponibile: true, mancano: [], installata, installazioneInCorso: installazione !== null, ambito: riassuntoAmbito(),
        registro: r ? { voci: r.voci } : null, carteInAttesa: carte.size };
    },

    /** SOLO kernel: una carta di conferma per un comando delicato. `alConsenso({ secondaConferma })` riceve il gettone (produzione). */
    chiediConferma({ comando, sito, porta = null, titolo, spiegazione = '', perche = '', produzione = false, impronta = null, chi = 'modello',
      alConsenso = null, alRifiuto = null } = {}) {
      richiediAcceso();
      if (typeof comando !== 'string' || !comando.trim()) throw new Error('carta Kali: serve il comando');
      if (typeof sito !== 'string' || !sito.trim()) throw new Error('carta Kali: serve il sito');
      if (produzione === true && (typeof impronta !== 'string' || !HEX64.test(impronta))) throw new Error('carta Kali: in produzione serve l\'impronta dell\'ambito');
      pulisciScadute();
      if (carte.size >= CARTE_KALI_MASSIME) throw errore('KALI_CARTE_PIENE', 'Too many open Kali cards');
      const id = randomBytes(16).toString('base64url');
      carte.set(id, { id, comando, sito, porta, titolo: String(titolo ?? ''), spiegazione: String(spiegazione), perche: String(perche),
        produzione: produzione === true, impronta, chi, alConsenso, alRifiuto, scade: ora() + DURATA_CARTA_KALI_MS });
      scrivi({ chi, comando, bersaglio: sito, esito: 'aspetta-conferma' });
      return { id };
    },

    elencaCarte() { richiediAcceso(); pulisciScadute(); return [...carte.values()].map(cartaPubblica); },

    /** Giro 3: le carte dei rifiuti (bozzetto s5) degli ultimi 30 minuti, dal registro firmato. */
    elencaRifiuti() {
      richiediAcceso();
      if (!percorsoRegistro || !existsSync(percorsoRegistro)) return [];
      const limite = ora() - FINESTRA_RIFIUTI_MS;
      const uscita = [];
      for (const riga of readFileSync(percorsoRegistro, 'utf8').split(/\r?\n/u).filter(Boolean).slice(-200)) {
        let v; try { v = JSON.parse(riga); } catch { continue; }
        if (typeof v?.esito !== 'string' || !v.esito.startsWith('rifiutato') || !Number.isSafeInteger(v.n)) continue;
        const quando = Date.parse(v.ora);
        if (!Number.isFinite(quando) || quando < limite) continue;
        const c = cartaDelRifiuto(v);
        if (c) uscita.push(c);
      }
      return uscita.slice(-CARTE_RIFIUTO_MASSIME);
    },

    /** Il clic della persona su «Consenti» (solo dalla rotta col gesto). In produzione `nomeSito` deve essere il nome del sito. */
    async consenti(id, { nomeSito = null } = {}) {
      richiediAcceso();
      pulisciScadute();
      const c = idCartaValido(id) ? carte.get(id) : undefined;
      if (!c) throw errore('KALI_CARTA_NON_TROVATA', 'Card not found or expired');
      if (c.produzione && !nomeSitoUguale(nomeSito, c.sito)) throw errore('KALI_NOME_SITO_SBAGLIATO', 'The site name does not match');
      carte.delete(id);
      const secondaConferma = c.produzione ? emettiConfermaUmana({ impronta: c.impronta, origine: ORIGINE_INTERFACCIA }) : null;
      scrivi({ chi: 'persona', comando: c.comando, bersaglio: c.sito, esito: 'consentito' });
      if (typeof c.alConsenso === 'function') await c.alConsenso({ secondaConferma });
      return { id, stato: 'consentita' };
    },

    async rifiuta(id) {
      richiediAcceso();
      pulisciScadute();
      const c = idCartaValido(id) ? carte.get(id) : undefined;
      if (!c) throw errore('KALI_CARTA_NON_TROVATA', 'Card not found or expired');
      carte.delete(id);
      scrivi({ chi: 'persona', comando: c.comando, bersaglio: c.sito, esito: 'rifiutato' });
      if (typeof c.alRifiuto === 'function') await c.alRifiuto();
      return { id, stato: 'rifiutata' };
    },

    /* giro 5 (K4): «Ferma tutto» vale anche a funzioni cyber spente (spegnerle non ferma Kali). K5: l'esito di casa.ferma()
       ({spenta, motivo}) torna a chi preme in `kali`; null se non c'e una casa che sa fermarsi */
    async fermaTutto() {
      const aperte = [...carte.values()];
      carte.clear();
      for (const c of aperte) { try { if (typeof c.alRifiuto === 'function') await c.alRifiuto(); } catch { /* una carta non ferma le altre */ } }
      const esito = typeof alFermaTutto === 'function' ? await alFermaTutto() : null;
      try { scrivi({ chi: 'persona', comando: 'ferma-tutto', esito: 'fermato' }); } catch (e) { if (acceso()) throw e; }
      const kali = esito && typeof esito === 'object' ? { spenta: esito.spenta === true, ...(esito.motivo ? { motivo: String(esito.motivo) } : {}) } : null;
      return { fermate: aperte.length, kali };
    },

    leggiRegistro({ ultime = 50 } = {}) {
      richiediAcceso();
      const r = prendiRegistro();
      if (!r) throw errore('KALI_NON_CONFIGURATA', 'Kali log not configured');
      const esito = r.verifica();
      let voci = [];
      if (percorsoRegistro && existsSync(percorsoRegistro)) {
        voci = readFileSync(percorsoRegistro, 'utf8').split(/\r?\n/u).filter(Boolean).slice(-Math.max(1, Math.min(ultime, 200)))
          .map((riga) => { try { const v = JSON.parse(riga); return { n: v.n, ora: v.ora, chi: v.chi, via: v.via, comando: oscuraComandoKali(v.comando), bersaglio: v.bersaglio, esito: v.esito }; } catch { return null; } })
          .filter(Boolean);
      }
      return { integra: esito?.ok === true, totale: esito?.voci ?? r.voci, voci, keyId: chiavi?.keyId ?? null };
    },

    /** «Esporta (firmato)» del bozzetto B (giro 2, 16/12/2026): il file del registro così com'è, firme comprese, più la chiave PUBBLICA
     *  per verificarlo altrove. Mai la chiave privata. */
    esportaRegistro() {
      richiediAcceso();
      const r = prendiRegistro();
      if (!r) throw errore('KALI_NON_CONFIGURATA', 'Kali log not configured');
      const esito = r.verifica();
      const testo = percorsoRegistro && existsSync(percorsoRegistro) ? readFileSync(percorsoRegistro, 'utf8') : '';
      const pub = chiavi?.chiavePubblica;
      const chiavePubblica = typeof pub === 'string' ? pub : typeof pub?.export === 'function' ? String(pub.export({ type: 'spki', format: 'pem' })) : null;
      const d = new Date(ora());
      const due = (x) => String(x).padStart(2, '0');
      const nome = `talos-kali-registro-${d.getFullYear()}${due(d.getMonth() + 1)}${due(d.getDate())}-${due(d.getHours())}${due(d.getMinutes())}.jsonl`;
      return { nome, testo, integra: esito?.ok === true, keyId: chiavi?.keyId ?? null, chiavePubblica };
    },

    /** Un codice di prova per un dominio (DNS TXT o file sul sito). Il codice è pubblico per natura: va scritto nel DNS. */
    provaProprieta({ dominio } = {}) {
      richiediAcceso();
      const d = nomeDaProvare(dominio);
      if (d.errore) throw errore('KALI_AMBITO_RIFIUTATO', 'Domain not allowed', d.errore);
      const g = emettiGettone({ dominio: d.nome, ora: ora(), durataMs: 7 * 24 * 3600 * 1000, registro: gettoniEmessi });
      prove.set(d.nome, { gettone: g.gettone, scadenza: g.scadenza, provata: false });
      return { dominio: g.dominio, scadenza: g.scadenza, txt: g.txt, wellKnown: g.wellKnown };
    },

    /** «Controlla»: la prova si verifica col kernel (un ambito di prova firmato in memoria, mai attivato). */
    async controllaProva({ dominio, metodo = 'dns-txt' } = {}) {
      richiediAcceso();
      if (!chiavi?.chiavePrivata) throw errore('KALI_NON_CONFIGURATA', 'Kali keys not configured');
      const d = nomeDaProvare(dominio);
      const p = d.errore ? null : prove.get(d.nome);
      if (!p) throw errore('KALI_AMBITO_RIFIUTATO', 'No proof code for this domain', 'prova-assente');
      if (metodo !== 'dns-txt' && metodo !== 'https-well-known') throw errore('KALI_AMBITO_RIFIUTATO', 'Unknown proof method', 'metodo-sconosciuto');
      const t = ora();
      const file = firmaAmbito({ schema: SCHEMA_AMBITO, id: `prova-${randomBytes(8).toString('hex')}`, produzione: false, porte: [443],
        finestra: { da: new Date(t - 1000).toISOString(), a: new Date(t + 3600 * 1000).toISOString() },
        bersagli: [{ host: d.nome, classe: 'solo-visita' }], prove: [{ dominio: d.nome, metodo, gettone: p.gettone, scadenza: p.scadenza }] },
      chiavi.chiavePrivata, chiavi.keyId);
      const v = await verifica({ testo: JSON.stringify(file), chiavePubblica: chiavi.chiavePubblica, ora, risolviTxt, scarica, registroGettoni: gettoniEmessi });
      const bloccato = (v.bloccati ?? []).find((b) => b.bersaglio === d.nome);
      p.provata = !bloccato; p.metodo = metodo;
      return { dominio: d.nome, provata: p.provata, motivo: bloccato ? bloccato.motivo : null, controllatoAlle: new Date(t).toISOString() };
    },

    /**
     * «Firma e attiva l'ambito» (clic della persona). In produzione `confermaNome` deve essere il nome del sito.
     * ⛔ Cura B4R4 (verifica 7): in produzione UN SOLO bersaglio per ambito. Prima il nome si confrontava solo col primo sito e
     *   gli altri entravano senza che nessuno li avesse scritti. Un sito, un nome scritto: niente elenco di nomi da far combaciare,
     *   la stessa forma della carta di conferma per ogni comando (un sito), e l'interfaccia resta con un solo campo.
     */
    async attivaAmbito({ nome, bersagli, porte = [80, 443], da, a, produzione = false, confermaNome = null } = {}) {
      richiediAcceso();
      if (!chiavi?.chiavePrivata) throw errore('KALI_NON_CONFIGURATA', 'Kali keys not configured');
      if (typeof nome !== 'string' || !nome.trim() || nome.length > 80) throw errore('KALI_AMBITO_RIFIUTATO', 'Scope name missing', 'nome-assente');
      if (!Array.isArray(bersagli) || !bersagli.length || bersagli.length > 32) throw errore('KALI_AMBITO_RIFIUTATO', 'Targets missing', 'bersagli-assenti');
      // Cura B4R5: «true» scritto come testo (o 1, null) diventava un ambito di prova con più siti; solo un booleano vero.
      if (typeof produzione !== 'boolean') throw errore('KALI_AMBITO_RIFIUTATO', 'Production must be true or false', 'produzione-non-booleana');
      const lista = bersagli.map((b) => ({ host: String(b?.host ?? ''), classe: CLASSI.includes(b?.classe) ? b.classe : 'bloccato' }));
      if (produzione === true && lista.length !== 1) throw errore('KALI_AMBITO_RIFIUTATO', 'A production scope holds exactly one site: type its name', 'produzione-un-solo-sito');
      if (produzione === true && !nomeSitoUguale(confermaNome, lista[0].host)) throw errore('KALI_NOME_SITO_SBAGLIATO', 'The site name does not match');
      /* Giro 3 (bozzetto s4 «Nuovo ambito»): ogni sito nuovo, non vietato, vuole il codice di prova chiesto qui prima («Dimostra che è
         tuo»). Senza, rifiuto chiaro. Restano fuori localhost e gli indirizzi (li decide il kernel: il laboratorio o niente). */
      const senzaProva = lista.find((b) => {
        if (b.classe === 'bloccato' || isIP(b.host) !== 0) return false;
        const n = nomeDaProvare(b.host);
        return !n.errore && n.nome !== 'localhost' && !prove.has(n.nome);
      });
      if (senzaProva) throw errore('KALI_AMBITO_RIFIUTATO', 'Ask for the ownership proof of every new site first', 'prova-non-chiesta');
      const provePronte = [];
      for (const b of lista) {
        /* Giro 4 (R4): la prova si cerca col nome NORMALIZZATO (maiuscole, punto finale), come al controllo qui sopra e nel kernel */
        const n = isIP(b.host) === 0 ? nomeDaProvare(b.host) : { errore: 'ip' };
        const p = n.errore ? undefined : prove.get(n.nome);
        if (p) provePronte.push({ dominio: n.nome, metodo: p.metodo ?? 'dns-txt', gettone: p.gettone, scadenza: p.scadenza });
      }
      const file = firmaAmbito({ schema: SCHEMA_AMBITO, id: randomBytes(12).toString('hex'), produzione: produzione === true, porte,
        finestra: { da, a }, bersagli: lista, prove: provePronte }, chiavi.chiavePrivata, chiavi.keyId);
      const secondaConferma = produzione === true
        ? emettiConfermaUmana({ impronta: improntaDelFileAmbito(file), origine: ORIGINE_INTERFACCIA }) : null;
      let v;
      try {
        v = await verifica({ testo: JSON.stringify(file), chiavePubblica: chiavi.chiavePubblica, ora, risolviTxt, scarica, secondaConferma, registroGettoni: gettoniEmessi });
      } catch (e) { throw errore('KALI_AMBITO_RIFIUTATO', 'Scope refused', motivoPubblicoAmbito(e)); }
      attivo = { nome: nome.trim(), verificato: v };
      if (cartellaAmbiti) { mkdirSync(cartellaAmbiti, { recursive: true }); writeFileSync(join(cartellaAmbiti, 'talos-ambito.json'), JSON.stringify(file), 'utf8'); }
      scrivi({ chi: 'persona', comando: 'attiva-ambito', bersaglio: lista[0].host, esito: 'ambito-attivo' });
      return riassuntoAmbito();
    },

    /** L'ambito verificato attivo, per il kernel (proxy e attrezzo): mai dalle rotte. */
    ambitoVerificato() { return acceso() ? attivo?.verificato ?? null : null; },

    async installa() {
      richiediAcceso();
      if (!casa || typeof casa.installa !== 'function') throw errore('KALI_NON_CONFIGURATA', 'Kali installer not configured');
      if (!installazione) {
        installazione = Promise.resolve().then(() => casa.installa({ funzioniCyberAccese: true })).finally(() => { installazione = null; });
        installazione.catch(() => {});
      }
      return { stato: 'avviata' };
    },
  });
}
