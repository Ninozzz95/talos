/*
 * 22/12/2026, riga 132 — gli archivi dell'accesso da remoto (telefoni, consensi, cartelle bloccate, impostazioni) sotto il custode della
 * decisione 374: si legge la versione approvata, mai il file cambiato da fuori; il «temporaneo + rename» dei moduli diventa `scrivi`.
 * Ciò che non torna con la voce del portachiavi resta fuori uso finché la persona non sceglie sul PC (`decidi`); le impostazioni valgono
 * spente. Due processi: sotto `impronte.lock` si rilegge la voce, e la versione approvata dall'altro si adotta senza avviso.
 * ⚠ Limite, come il custode: chi scrive o toglie apposta la voce ottiene un'adozione, e l'avviso elenca i telefoni. */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import * as fsp from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import { accountDelleImpronte, creaCustodeFileComputerUse } from '../computer-use/file-approvati.mjs';
import { creaLucchettoFraProcessi } from '../lucchetto-fra-processi.mjs';
import { ID_TELEFONO, inParte, nonProtetto, normalizza } from './dispositivi.mjs';
import { pulisciNomeDispositivo } from './nome-dispositivo.mjs';

export const SERVIZIO_IMPRONTE_REMOTO = 'talos-remote-files';
const errore = (code, message) => Object.assign(new Error(message), { code });
const segno = (testo) => createHash('sha256').update(testo).digest('hex');
const doppi = (valori) => new Set(valori).size !== valori.length, data = (ms) => (Math.abs(ms) <= 8.64e15 ? ms : null);
const codice = (v) => pulisciNomeDispositivo(v.endpointId, 16)?.match(/.{1,4}/gu)?.join(' ') ?? '?';
/** I telefoni di un testo, con la stessa `normalizza` che decide chi entra; `vivi` non lancia mai, serve ai nomi. */
const elenco = (testo) => { const d = JSON.parse(testo)?.dispositivi; return (Array.isArray(d) ? d : []).map(normalizza).filter(Boolean); };
const vivi = (testo) => { try { return elenco(testo).filter((v) => !v.revocatoAlle); } catch { return []; } };
const coppie = (testo) => (testo === null ? [] : Object.entries(JSON.parse(testo).dispositivi).flatMap(([id, lista]) => lista.map((v) => [id, v.percorso])));
export const voceDelRemoto = (azione, nomi, istante = new Date().toISOString()) => ({ id: `remoto:${azione}:${istante}`, fatto: 'remoto', azione, istante, porta: null,
  cosa: { tipo: 'impostazioni', id: 'remoto', nome: 'Connected devices' }, dato: { genere: 'testo', valore: nomi.join(', ') } });

export function creaArchiviCustoditi({ cartella, portachiavi, avvisa = () => {}, attendi = (ms) => new Promise((x) => { setTimeout(x, ms); }), adesso = Date.now }) {
  const percorsi = ['cartelle-bloccate', 'consensi', 'impostazioni', 'telefoni'].map((n) => resolve(join(cartella, `${n}.json`))); // l'ordine della voce
  const [bloccate, consensi, impostazioni, telefoni] = percorsi;
  const copiaDi = (f) => f.replace(/\.json$/u, '.approvate.json'); // blocchi e telefoni approvati, solo per dire quali blocchi mancano: vale se torna con la voce
  const lucchetto = (file) => creaLucchettoFraProcessi({ file, attesaMs: 10_000, scadenzaMs: 30_000, codice: 'REMOTE_STORE_BUSY', messaggio: 'Another TALOS window is changing the remote access data: try again in a moment.' });
  const [conTelefoni, conConsensi, conImpronte] = [telefoni, consensi, join(cartella, 'impronte')].map((f) => lucchetto(`${f}.lock`));
  const detti = new Map(), bozze = new Map(); // file ⇒ quando se n'è parlato; temporaneo ⇒ testo
  let custode = null, vista = null, fallita = false, chiesto = false, impostazioniTolte = false, aMeta = false /* «Toglili» cominciato e non finito */, coda = Promise.resolve();
  const grezza = () => portachiavi?.get(SERVIZIO_IMPRONTE_REMOTO, accountDelleImpronte(percorsi)) ?? null;
  const dici = (azione, f, nomi) => { if (adesso() - (detti.get(f) ?? -Infinity) >= 600_000) { detti.set(f, adesso()); avvisa(azione, nomi); } };

  const adessoDi = (f) => (custode.sospeso(f) ?? { testo: custode.testo(f) }).testo;
  /** Una cartella come si mostra: il percorso e il dispositivo per cui vale (nome e codice, o l'id se non è in elenco). */
  const mostra = ([id, percorso], chi = vivi(adessoDi(telefoni))) => {
    const v = chi.find((x) => x.id === id);
    return { percorso: pulisciNomeDispositivo(percorso, 4096), dispositivo: v ? (v.nome ? `${v.nome} (${codice(v)})` : codice(v)) : pulisciNomeDispositivo(id, 40) || '?' };
  };
  /** Ciò che la persona vede di un file; null ⇒ non si legge, o due telefoni si confondono: non si può tenere. */
  function voci(f, { testo, illeggibile }) {
    if (testo === null) return illeggibile || f === telefoni ? null : []; // telefoni spariti: non c'è niente da tenere
    try {
      if (f === telefoni) return elenco(testo).some((v) => !ID_TELEFONO.test(v.id)) || doppi(elenco(testo).map((v) => v.id)) || doppi(vivi(testo).map((v) => v.endpointId)) ? null
        : vivi(testo).map((v) => ({ nome: v.nome, codice: codice(v), collegatoAlle: data(v.collegatoAlle) }));
      const tutte = coppie(testo), ora = vivi(adessoDi(telefoni)); if (!tutte.every((c) => mostra(c).percorso)) return null;
      /* coi telefoni fuori uso un blocco senza il suo telefono non è «ancora valido»: lo dice `blocchiTolti` */
      return tutte.filter(([id]) => f !== bloccate || !custode.sospeso(telefoni) || ora.some((v) => v.id === id)).map((c) => mostra(c));
    } catch { return null; }
  }
  const nomi = (f, s) => { const n = f === telefoni ? vivi(s.testo).map((v) => v.nome ?? codice(v)) : []; return n.length ? n : [basename(f)]; };
  /** Il testo approvato anche di un file fuori uso, dalla sua copia; undefined ⇒ la copia non torna con la voce, non si sa. */
  function approvato(f) {
    if (!custode.sospeso(f)) return custode.testo(f);
    const segnata = vista?.slice(3).split(',')[percorsi.indexOf(f)]; if (segnata === 'assente') return null;
    try { const testo = readFileSync(copiaDi(f), 'utf8'); return segno(testo) === segnata ? testo : undefined; } catch { return undefined; }
  }
  /** I blocchi approvati che non ci sono più, o il cui id non è più dello stesso telefono; quelli rimasti di un telefono già revocato non sono «tolti». */
  function blocchiTolti() {
    const testo = approvato(bloccate), prima = approvato(telefoni); if (testo === undefined) return { tolte: [], ignote: true };
    try {
      const era = prima === undefined ? null : vivi(prima), ora = vivi(adessoDi(telefoni)), tutti = coppie(testo), restano = new Set(coppie(adessoDi(bloccate)).map(String));
      const vale = ([id]) => { const e = era?.find((x) => x.id === id); return (era && !e) || ora.some((x) => x.id === id && (!e || x.endpointId === e.endpointId)); };
      return { tolte: tutti.filter((c) => !restano.has(String(c)) || !vale(c)).map((c) => mostra(c, era ?? ora)), ignote: !era && tutti.length > 0 };
    } catch { return { tolte: [], ignote: true }; }
  }
  const copia = async () => { for (const f of [bloccate, telefoni]) if (!fallita && custode.testo(f) !== null) await fsp.writeFile(copiaDi(f), custode.testo(f), { encoding: 'utf8', mode: 0o600 }).catch(() => {}); };
  /** Il custode confronta alla nascita: se ne fa uno nuovo sulla voce di adesso. Un file che la voce non ha cambiato tiene il testo già approvato qui. */
  function costruisci(voce) {
    const prima = custode; const salvate = voce?.slice(3).split(',');
    const tenuto = (f) => (prima && (!salvate || salvate[percorsi.indexOf(f)] === prima.impronta(f)) ? prima.testo(f) : null);
    custode = creaCustodeFileComputerUse({ file: percorsi, deps: { readFileSync: (f, ...r) => tenuto(f) ?? readFileSync(f, ...r) },
      portachiavi: portachiavi && { get: () => { vista = grezza(); return vista; }, set: (servizio, account, v) => { fallita = true; portachiavi.set(servizio, account, v); vista = v; fallita = false; } },
      politica: { servizio: SERVIZIO_IMPRONTE_REMOTO, etichetta: 'remote-files', chi: 'remote control', adottato: (f, testo) => { if (f === telefoni) dici('adopted', f, nomi(f, { testo })); }, sospende: (f) => f !== impostazioni } });
  }
  async function pulito() {
    if (!custode || fallita) return false;
    try { const v = grezza(); if (v && v !== vista) return false; } catch { /* un portachiavi che non risponde non prova un cambio */ }
    for (const f of percorsi) {
      const s = custode.sospeso(f);
      if (s?.illeggibile || custode.attesa(f) || await fsp.readFile(f, 'utf8').catch((e) => (e?.code === 'ENOENT' ? null : undefined)) !== (s ?? { testo: custode.testo(f) }).testo) return false;
    }
    return true;
  }
  const sotto = (fn) => { const p = coda.then(() => conImpronte(fn)); coda = p.catch(() => {}); return p; };
  async function giro() {
    if (await pulito()) return;
    for (const ms of [100, 200, 400, 0]) {
      let v; try { v = grezza(); } catch { if (ms) await attendi(ms); continue; }
      if (!custode || (portachiavi && (v === vista ? !fallita && percorsi.some((f) => custode.impronta(f) === null) : v))) costruisci(v);
      const { ripristinati, errori } = await custode.controlla();
      for (const e of errori) if (!detti.has(`${e.file}:${e.codice}`)) { detti.set(`${e.file}:${e.codice}`, 0); console.warn(`[remote-files] ${e.file} was changed outside TALOS and could not be put back (${e.codice}): the approved version is used`); }
      for (const r of ripristinati) { impostazioniTolte ||= Boolean(r.allAvvio); dici(r.allAvvio ? 'settings' : 'changed', r.file, [basename(r.file)]); }
      const fermi = percorsi.filter((f) => custode.sospeso(f)); const f = fermi.findLast((x) => x !== impostazioni) ?? fermi[0];
      if (!percorsi.some((x) => custode.attesa(x)) && (!ms || chiesto || !fermi.some((x) => custode.sospeso(x).illeggibile))) {
        if (f && !chiesto) dici(f === impostazioni ? 'settings' : 'start', f, nomi(f, custode.sospeso(f)));
        chiesto = Boolean(f); return copia();
      }
      if (ms) await attendi(ms);
    }
    throw errore('REMOTE_STORE_BUSY', 'The system keychain does not answer: try again in a moment.');
  }
  /** La domanda per la finestra: quali file (null = non cambiato), che cosa c'è dentro, `visto` = il segno di ciò che si è mostrato. */
  function cambiati() {
    const fermi = percorsi.filter((f) => f !== impostazioni && custode?.sospeso(f)); if (!fermi.length && !aMeta) return null;
    const chiusi = fermi.includes(telefoni), { tolte, ignote } = blocchiTolti();
    /* un id scambiato fra due telefoni sposta cartelle che nessuno ha toccato: coi telefoni cambiati si mostrano anche quelle */
    const di = (f) => (fermi.includes(f) ? voci(f, custode.sospeso(f)) ?? [] : (chiusi && voci(f, { testo: custode.testo(f) })?.length ? voci(f, { testo: custode.testo(f) }) : null));
    const c = { tieni: !aMeta && fermi.every((f) => voci(f, custode.sospeso(f))), chiusi, telefoni: di(telefoni), consensi: di(consensi), bloccate: di(bloccate), tolte, tolteIgnote: ignote, impostazioni: impostazioniTolte };
    return { visto: segno(JSON.stringify([percorsi.map((f) => custode.sospeso(f)), c])), ...c };
  }
  const illeggibile = (f) => errore('REMOTE_FILE_UNREADABLE', `TALOS cannot read or change ${basename(f)}: close the programs that use it, then try again.`);
  const fermo = (f) => (custode.sospeso(f).illeggibile ? illeggibile(f) : errore(resolve(f) === telefoni ? 'REMOTE_DEVICES_UNREADABLE' : 'REMOTE_DEVICES_CHANGED_AGAIN','The connected devices were changed outside TALOS: choose in Settings on this computer whether to keep them.'));
  const scrivi = (f, testo) => custode.scrivi(f, testo).then(copia, (e) => { throw ['COMPUTER_USE_FILE_NOT_SET_ASIDE', 'EPERM', 'EACCES', 'EBUSY'].includes(e?.code) ? illeggibile(f) : e; });
  /** Ciò che «Tienili» approva: dei telefoni solo un elenco chiuso di campi (la sveglia non si vede, quindi si azzera); dei consensi non le conversazioni. */
  const approvabile = (f, testo) => (f === telefoni ? JSON.stringify({ v: 1, dispositivi: elenco(testo).map(({ id, endpointId, nome, collegatoAlle, revocatoAlle, revocatoDa }) => ({ id, endpointId, nome, collegatoAlle: data(collegatoAlle), revocatoAlle, revocatoDa })) })
    : f === consensi ? JSON.stringify({ ...JSON.parse(testo), sessioniChat: undefined }) : testo);
  async function leggi(f) {
    if (!await pulito()) await sotto(giro);
    if (custode.sospeso(f) && ![telefoni, impostazioni].includes(resolve(f))) throw fermo(f);
    if (custode.testo(f) === null) throw errore('ENOENT', `${basename(f)} is absent.`);
    return custode.testo(f);
  }
  return Object.freeze({
    cambiati,
    /** Solo dalla finestra del PC: `true` approva ciò che `visto` dice d'aver mostrato, `false` toglie telefoni e cartelle. Le impostazioni restano. */
    decidi: (tieni, visto) => conTelefoni(() => conConsensi(() => sotto(async () => {
      await giro(); const c = cambiati(); let guasto = null;
      if (!c || (tieni && (!c.tieni || visto !== c.visto))) throw errore('REMOTE_DEVICES_CHANGED_AGAIN', 'The remote access data was changed outside TALOS: look at the list and choose in Settings on this computer.');
      /* «Toglili» toglie per PRIMI i telefoni: fermo lì, non ha perso nessun blocco; fermo dopo, nessun telefono entra. «Tienili» li riammette per ultimi. */
      let scritto = false; for (const f of (tieni ? percorsi : percorsi.toReversed()).filter((x) => x !== impostazioni && (!tieni || custode.sospeso(x)))) {
        const testo = tieni ? custode.sospeso(f).testo : null;
        guasto = await scrivi(f, testo === null ? `{"v":1,"dispositivi":${f === telefoni ? '[]' : '{}'}}` : approvabile(f, testo)).catch((e) => nonProtetto(scritto ? inParte(e) : e)); // l'ultima scrittura salva la voce di tutti
        scritto = true; aMeta = !tieni;
      }
      await custode.controlla(); chiesto = false; aMeta = false; impostazioniTolte = false; // le copie messe da parte dalla scelta non sono un cambio nuovo da dire
      if (guasto) throw guasto;
    }))),
    fs: { ...fsp, fraProcessi: true,
      readFile: (f, ...r) => (percorsi.includes(resolve(f)) ? leggi(f) : fsp.readFile(f, ...r)),
      stat: async (f, ...r) => { if (!percorsi.includes(resolve(f))) return fsp.stat(f, ...r); await leggi(f); return { mtimeNs: 0n, size: custode.impronta(f) }; },
      writeFile: async (f, testo, ...r) => { if (percorsi.some((p) => resolve(f).startsWith(`${p}.`))) bozze.set(f, String(testo)); else await fsp.writeFile(f, testo, ...r); },
      rename: async (da, a) => {
        const testo = bozze.get(da); if (!bozze.delete(da)) return fsp.rename(da, a);
        return sotto(async () => { await giro(); if (custode.sospeso(a) && resolve(a) !== impostazioni) throw fermo(a); await scrivi(a, testo); });
      } },
  });
}
