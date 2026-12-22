/*
 * ⛔⛔ TALOS Cyber, fase B2 (owner 15/12/2026, giudice/ricerche/PIANO-CYBER-B-KALI.md «B2» e
 *   DECISIONE-OWNER-2026-12-15-TALOS-CYBER.md) — il proxy dell'ambito.
 *
 * Il netns `talos-ambito` (kernel/recinto-kali.mjs) non ha rotte d'uscita né DNS: l'unica porta verso fuori è questo proxy. Così
 *   l'ambito lo fa rispettare la RETE, anche per gli script, per il DNS e per l'IPv6 (one-up 1 di TALOS-CYBER-CONCORRENTI-2026-12-15:
 *   Burp AT ammette che i suoi script escono dall'ambito; Codex network-proxy fa un controllo DNS «best-effort» prima di consentire).
 *   · Protocolli: HTTP CONNECT e SOCKS5 col nome (SOCKS5h). Solo TCP (decisione dell'owner: nmap solo -sT via proxychains).
 *     SOCKS4/4a, BIND, UDP ASSOCIATE e ogni metodo HTTP diverso da CONNECT: rifiutati.
 *   · Il nome lo risolve SOLO il proxy, e solo se è nell'elenco chiuso dell'ambito (un nome fuori ambito non tocca nemmeno il DNS).
 *     Si controlla OGNI indirizzo risolto; ci si collega all'IP controllato, passato come letterale: mai una seconda risoluzione
 *     (anti-rebinding). Un IP diretto (CONNECT su IP, SOCKS5 ATYP 1/4) passa solo se è nell'elenco degli IP dell'ambito: un nome
 *     risolto dal client non vale.
 *   · Bloccati sempre (salvo bersagli «laboratorio» espliciti): loopback, RFC1918, link-local, CGNAT, 0.0.0.0/8, multicast, 240/4,
 *     IPv6 ::, ::1, ULA, link-local, site-local, multicast, Teredo, 6to4 verso IPv4 riservati, e l'IP del PC. Le forme IPv6 che
 *     contengono un IPv4 (::ffff:a.b.c.d, ::a.b.c.d, 64:ff9b::/96) si riportano all'IPv4 prima di ogni controllo. Le forme strane
 *     dell'IPv4 (2130706433, 0177.0.0.1, 0x7f000001, 127.1) sono rifiutate come nomi.
 *   · Tetto di richieste al secondo, tetto di connessioni aperte, arresto immediato che chiude anche le aperte.
 *   · Registro: ogni decisione (consentito/rifiutato, motivo) in JSONL.
 * ⛔ B3 (16/12/2026): il proxy legge l'ambito SOLO da un ambito firmato e verificato (kernel/ambito-firmato.mjs, verificaAmbitoFirmato):
 *   un oggetto qualsiasi non lo fa partire, il laboratorio viene dall'ambito verificato e non dal chiamante, e a ogni richiesta
 *   l'ambito ricontrolla finestra oraria, gettone scaduto e file cambiato a lavoro avviato.
 */
import net from 'node:net';
import { promises as dnsPromesse } from 'node:dns';
import { appendFileSync } from 'node:fs';
import os from 'node:os';
import { eAmbitoVerificato } from './ambito-firmato.mjs';

// ---------------------------------------------------------------- indirizzi

function v4aNumero(s) {
  if (!net.isIPv4(s)) return null;
  const p = s.split('.').map(Number);
  return BigInt(((p[0] << 24) >>> 0) + (p[1] << 16) + (p[2] << 8) + p[3]);
}

function v6aNumero(s) {
  if (s.includes('%') || !net.isIPv6(s)) return null;
  let testo = s.toLowerCase();
  const coda4 = /^(.*:)(\d+\.\d+\.\d+\.\d+)$/.exec(testo);
  if (coda4) {
    const n = v4aNumero(coda4[2]);
    if (n === null) return null;
    testo = `${coda4[1]}${(n >> 16n).toString(16)}:${(n & 0xffffn).toString(16)}`;
  }
  const parti = (x) => (x ? x.split(':') : []);
  let gruppi;
  if (testo.includes('::')) {
    const [testa, coda] = testo.split('::');
    const a = parti(testa), b = parti(coda);
    gruppi = [...a, ...Array(8 - a.length - b.length).fill('0'), ...b];
  } else gruppi = parti(testo);
  if (gruppi.length !== 8 || !gruppi.every((g) => /^[0-9a-f]{1,4}$/.test(g))) return null;
  return gruppi.reduce((acc, g) => (acc << 16n) | BigInt(parseInt(g, 16)), 0n);
}

function da4(n) {
  return { fam: 4, n, testo: [24n, 16n, 8n, 0n].map((k) => Number((n >> k) & 255n)).join('.') };
}

function da6(n) {
  const g = [];
  for (let k = 112n; k >= 0n; k -= 16n) g.push(((n >> k) & 0xffffn).toString(16));
  return { fam: 6, n, testo: g.join(':') };
}

/** Un IP letterale in forma canonica, con le forme IPv6 che portano un IPv4 riportate all'IPv4. `null` se non è un IP. */
export function normalizzaIP(grezzo) {
  const s = String(grezzo ?? '').trim().replace(/^\[(.*)\]$/, '$1');
  const n4 = v4aNumero(s);
  if (n4 !== null) return da4(n4);
  const n6 = v6aNumero(s);
  if (n6 === null) return null;
  const alto96 = n6 >> 32n, basso = n6 & 0xffffffffn;
  if (alto96 === 0xffffn) return da4(basso); // ::ffff:a.b.c.d (IPv4-mapped)
  if (alto96 === 0xffff0000n) return da4(basso); // ::ffff:0:a.b.c.d (SIIT)
  if (alto96 === 0x64ff9b0000000000000000n) return da4(basso); // 64:ff9b::/96 (NAT64)
  if (alto96 === 0n && basso > 1n) return da4(basso); // ::a.b.c.d (IPv4-compatible, deprecato)
  return da6(n6);
}

/** Una rete «ip» o «ip/prefisso». Lancia se non è valida. */
export function leggiRete(testo) {
  const [ipTesto, pref, ...altro] = String(testo).split('/');
  const ip = normalizzaIP(ipTesto);
  const bit = ip?.fam === 4 ? 32 : 128;
  const prefisso = pref === undefined ? bit : Number(pref);
  if (!ip || altro.length || !Number.isInteger(prefisso) || prefisso < 0 || prefisso > bit || (pref !== undefined && !/^\d{1,3}$/.test(pref))) {
    throw new Error(`rete non valida: ${testo}`);
  }
  return { fam: ip.fam, n: ip.n, prefisso };
}

export function inRete(ip, rete) {
  if (!ip || ip.fam !== rete.fam) return false;
  const spost = BigInt((ip.fam === 4 ? 32 : 128) - rete.prefisso);
  return (ip.n >> spost) === (rete.n >> spost);
}

const RISERVATI = [
  ['0.0.0.0/8', 'questa-rete'], ['10.0.0.0/8', 'privato'], ['100.64.0.0/10', 'cgnat'], ['127.0.0.0/8', 'loopback'],
  ['169.254.0.0/16', 'link-local'], ['172.16.0.0/12', 'privato'], ['192.0.0.0/24', 'ietf'], ['192.168.0.0/16', 'privato'],
  ['198.18.0.0/15', 'banco'], ['224.0.0.0/4', 'multicast'], ['240.0.0.0/4', 'riservato'],
  ['::/128', 'non-specificato'], ['::1/128', 'loopback'], ['fc00::/7', 'ula'], ['fe80::/10', 'link-local'], ['fec0::/10', 'site-local'],
  ['ff00::/8', 'multicast'], ['100::/64', 'scarto'], ['2001::/32', 'teredo'], ['64:ff9b:1::/48', 'nat64-locale'],
].map(([r, tipo]) => ({ ...leggiRete(r), tipo }));
const SEI_A_QUATTRO = leggiRete('2002::/16');

/** `null` se l'IP si può raggiungere, altrimenti il motivo. Il laboratorio vince su tutto, ma solo se esplicito. */
export function classificaIP(ip, { laboratorio = [], ipDelPc = [] } = {}) {
  if (laboratorio.some((r) => inRete(ip, r))) return null;
  if (ipDelPc.some((r) => inRete(ip, r))) return 'ip-del-pc';
  const r = RISERVATI.find((x) => inRete(ip, x));
  if (r) return `ip-riservato:${r.tipo}`;
  if (inRete(ip, SEI_A_QUATTRO) && classificaIP(da4((ip.n >> 80n) & 0xffffffffn), { ipDelPc })) return 'ip-riservato:6to4';
  return null;
}

/** Un nome DNS in minuscolo; le forme strane dell'IPv4 («2130706433», «0x7f000001», «0177.0.0.1», «127.1») non sono nomi. */
export function normalizzaNome(grezzo) {
  let s = String(grezzo ?? '').toLowerCase();
  if (s.endsWith('.')) s = s.slice(0, -1);
  if (!s || s.length > 253) return { errore: 'nome-non-valido' };
  const etichette = s.split('.');
  if (!etichette.every((e) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(e))) return { errore: 'nome-non-valido' };
  if (/^(?:0x[0-9a-f]*|\d+)$/.test(etichette.at(-1))) return { errore: 'ip-in-forma-non-canonica' };
  return { nome: s };
}

/** Il bersaglio richiesto: `{ ip }`, `{ nome }` o `{ errore }`. */
export function interpretaBersaglio(grezzo) {
  const s = String(grezzo ?? '');
  if (s.includes('%')) return { errore: 'zona-ipv6-non-ammessa' };
  if (s.startsWith('[') || s.includes(':') || net.isIPv4(s)) {
    const ip = normalizzaIP(s);
    return ip ? { ip } : { errore: 'ip-non-valido' };
  }
  return normalizzaNome(s);
}

/** L'ambito come elenco CHIUSO: nomi esatti, IP o reti, porte. Lancia se una voce non è valida. */
export function preparaAmbito({ host = [], ip = [], porte = [] } = {}) {
  const nomi = new Set();
  for (const h of host) {
    const b = normalizzaNome(h);
    if (b.errore) throw new Error(`ambito: nome non valido «${h}» (${b.errore})`);
    nomi.add(b.nome);
  }
  const reti = ip.map(leggiRete);
  for (const p of porte) if (!Number.isInteger(p) || p < 1 || p > 65535) throw new Error(`ambito: porta non valida «${p}»`);
  return Object.freeze({ host: nomi, reti, porte: new Set(porte) });
}

function indirizzoDi(r) {
  return typeof r === 'string' ? r : r?.address;
}

/** La connessione d'uscita di serie: SOLO verso un IP letterale; un nome non arriva mai al DNS del sistema da qui. */
export function connettiSoloIP({ ip, porta, famiglia }) {
  if (net.isIP(ip) === 0) throw new Error('connetti: solo IP letterali');
  return net.connect({ host: ip, port: porta, family: famiglia, lookup: (_n, _o, cb) => cb(new Error('nessuna risoluzione in uscita')) });
}

function ipDelPcDiSerie() {
  const tutti = [];
  for (const voci of Object.values(os.networkInterfaces())) for (const v of voci ?? []) if (normalizzaIP(v.address)) tutti.push(v.address);
  return tutti;
}

// ---------------------------------------------------------------- lettore dei primi byte

function lettore(sock, limite = 16384) {
  let buf = Buffer.alloc(0), chiuso = false, sveglia = null;
  const suDati = (d) => {
    buf = Buffer.concat([buf, d]);
    if (buf.length > limite) sock.destroy();
    sveglia?.();
  };
  sock.on('data', suDati);
  sock.once('close', () => { chiuso = true; sveglia?.(); });
  async function finche(cond) {
    while (!cond()) {
      if (chiuso) throw new Error('chiuso');
      await new Promise((r) => { sveglia = () => { sveglia = null; r(); }; });
    }
  }
  return {
    async primo() { await finche(() => buf.length >= 1); return buf[0]; },
    async prendi(n) { await finche(() => buf.length >= n); const t = buf.subarray(0, n); buf = buf.subarray(n); return t; },
    async finoA(sep) { await finche(() => buf.indexOf(sep) >= 0); const i = buf.indexOf(sep); const t = buf.subarray(0, i); buf = buf.subarray(i + sep.length); return t; },
    smetti() { sock.pause(); sock.removeListener('data', suDati); const r = buf; buf = Buffer.alloc(0); return r; },
  };
}

function leggiAutorita(s) {
  const m = /^\[([^\]]+)\]:(\d{1,5})$/.exec(s) ?? /^([^:[\]]+):(\d{1,5})$/.exec(s);
  if (!m) return null;
  return { host: m[1], porta: Number(m[2]) };
}

/** Un indirizzo su cui il proxy può ascoltare: IPv4 preciso (non 0.0.0.0) o ::1. */
export function indirizzoDiAscoltoValido(h) {
  if (h === '::1') return true;
  return typeof h === 'string' && net.isIPv4(h) && h.split('.').some((x) => Number(x) !== 0) && h !== '255.255.255.255';
}

// ---------------------------------------------------------------- il proxy

export function creaProxyAmbito({
  ambito, laboratorio, ipDelPc = ipDelPcDiSerie(), risolvi = (nome) => dnsPromesse.lookup(nome, { all: true, verbatim: true }),
  connetti = connettiSoloIP, perSecondo = 20, massimoAperte = 64, attesaMs = 10000, attesaDnsMs = 5000, registro = null, ora = Date.now,
  massimoMute = 32, attesaTestaMs = Math.min(5000, attesaMs),
} = {}) {
  if (!eAmbitoVerificato(ambito)) throw new Error('Scope proxy refused to start: the scope must be a signed scope verified by kernel/ambito-firmato.mjs (missing or altered signature).');
  if (laboratorio !== undefined) throw new Error('Scope proxy refused to start: the lab comes only from the verified scope, never from the caller.');
  const A = preparaAmbito(ambito.perProxy);
  const opzioniIP = { laboratorio: ambito.laboratorio.map(leggiRete), ipDelPc: ipDelPc.map(leggiRete) };
  if (!Number.isInteger(perSecondo) || perSecondo < 1) throw new Error('tetto di richieste al secondo non valido');
  const decisioni = [];
  const aperte = new Set();
  const clienti = new Set();
  /* giro 2 di B2 (slowloris): le connessioni accettate che non hanno ancora mandato la testa, in ordine d'arrivo; col tetto si chiude la più vecchia */
  const mute = new Set();
  let muteChiuse = 0;
  const finestra = [];
  let fermo = false;
  const serverAperti = [];

  function scrivi(voce) {
    const riga = { ts: new Date(ora()).toISOString(), ...voce };
    decisioni.push(riga);
    if (typeof registro === 'function') registro(riga);
    else if (typeof registro === 'string') appendFileSync(registro, `${JSON.stringify(riga)}\n`);
    return riga;
  }

  function sottoTetto() {
    const t = ora();
    while (finestra.length && t - finestra[0] >= 1000) finestra.shift();
    if (finestra.length >= perSecondo) return false;
    finestra.push(t);
    return true;
  }

  /** La decisione su UNA richiesta. Torna `{ ok, motivo, ip, nome, porta }`; registra sempre. */
  async function decidi({ proto = 'interno', host, porta }) {
    const voce = { proto, host: String(host ?? '').slice(0, 300), porta };
    const rifiuta = (motivo, extra = {}) => ({ ok: false, ...scrivi({ ...voce, ...extra, esito: 'rifiutato', motivo }) });
    if (fermo) return rifiuta('arrestato');
    if (!sottoTetto()) return rifiuta('tetto');
    if (clienti.size - mute.size > massimoAperte) return rifiuta('troppe-aperte'); // le mute hanno il loro tetto: non bloccano chi parla
    if (!Number.isInteger(porta) || porta < 1 || porta > 65535) return rifiuta('porta-non-valida');
    if (!A.porte.has(porta)) return rifiuta('porta-fuori-ambito');
    const b = interpretaBersaglio(host);
    if (b.errore) return rifiuta(b.errore);
    let ip;
    if (b.ip) {
      if (!A.reti.some((r) => inRete(b.ip, r))) return rifiuta('ip-fuori-ambito', { ip: b.ip.testo });
      const mA = ambito.controlla({ ip: b.ip, ora: ora() });
      if (mA) return rifiuta(mA, { ip: b.ip.testo });
      const m = classificaIP(b.ip, opzioniIP);
      if (m) return rifiuta(m, { ip: b.ip.testo });
      ip = b.ip;
    } else {
      if (!A.host.has(b.nome)) return rifiuta('nome-fuori-ambito');
      const mA = ambito.controlla({ nome: b.nome, ora: ora() });
      if (mA) return rifiuta(mA);
      let risposte;
      try {
        risposte = await Promise.race([
          Promise.resolve(risolvi(b.nome)),
          new Promise((_, no) => setTimeout(() => no(new Error('tempo')), attesaDnsMs).unref()),
        ]);
      } catch { return rifiuta('dns-fallito'); }
      if (fermo) return rifiuta('arrestato');
      if (!Array.isArray(risposte) || risposte.length === 0) return rifiuta('dns-vuoto');
      const indirizzi = risposte.map((r) => normalizzaIP(indirizzoDi(r)));
      if (indirizzi.some((x) => !x)) return rifiuta('dns-risposta-non-valida');
      for (const r of indirizzi) {
        /* giro 7 (verifica 6, K3-c): un IP risolto dentro il laboratorio passa dallo stesso controllo dell'IP scritto a mano: fuori
           da ogni rete dell'ambito e ip-fuori-ambito (il nome provato copre solo gli IP pubblici, mai il resto del laboratorio; localhost nell'ambito resta l'eccezione del loopback).
           Giro 8 (verifica 7, K3-e): l'eccezione vale solo per il nome letterale «localhost»; un altro nome che risolve in 127.x o
           ::1 si rifiuta (un dominio col DNS dell'utente non apre i servizi del PC) */
        const loopback = classificaIP(r) === 'ip-riservato:loopback';
        if (loopback && b.nome !== 'localhost' && opzioniIP.laboratorio.some((l) => inRete(r, l))) return rifiuta('ip-fuori-ambito', { ip: r.testo });
        if (opzioniIP.laboratorio.some((l) => inRete(r, l)) && !A.reti.some((x) => inRete(r, x)) && !loopback) return rifiuta('ip-fuori-ambito', { ip: r.testo });
        const m = classificaIP(r, opzioniIP);
        if (m) return rifiuta(`risolve-in-${m}`, { ip: r.testo });
        /* Console Kali giro 6 (verifica K3-a): ogni IP risolto passa anche dall'ambito. Un nome attaccabile che risolve in un IP
           che l'ambito dice bloccato si rifiuta come l'IP scritto a mano (il bloccato vince); un IP fuori da ogni rete dell'ambito
           resta del nome provato. DNS rebinding: ci si collega a indirizzi[0], controllato qui, passato come letterale */
        const mI = ambito.controlla({ ip: r, ora: ora() });
        if (mI && mI !== 'fuori-ambito') return rifiuta(mI, { ip: r.testo });
      }
      ip = indirizzi[0];
    }
    return { ok: true, ...scrivi({ ...voce, esito: 'consentito', motivo: b.nome ? 'nome-in-ambito' : 'ip-in-ambito', ip: ip.testo }), ipScelto: ip, nome: b.nome ?? null };
  }

  function traccia(s) {
    aperte.add(s);
    s.once('close', () => aperte.delete(s));
    s.on('error', () => {});
  }

  async function apriUscita(cliente, esito, resto, siOk, siNo) {
    if (fermo) { cliente.destroy(); return; }
    const ipFinale = esito.ipScelto.testo;
    let uscita;
    try { uscita = connetti({ ip: ipFinale, porta: esito.porta, famiglia: esito.ipScelto.fam }); } catch { siNo(); return; }
    traccia(uscita);
    let collegata = false;
    uscita.once('error', () => { if (!collegata) { scrivi({ evento: 'uscita-fallita', ip: ipFinale, porta: esito.porta }); siNo(); } });
    uscita.once('connect', () => {
      if (fermo) { uscita.destroy(); cliente.destroy(); return; }
      collegata = true;
      siOk();
      if (resto.length) uscita.write(resto);
      cliente.pipe(uscita);
      uscita.pipe(cliente);
      cliente.resume();
    });
    cliente.once('close', () => uscita.destroy());
    uscita.once('close', () => cliente.destroy());
  }

  async function gestisciHttp(cliente, L, testaArrivata) {
    const testa = (await L.finoA('\r\n\r\n')).toString('latin1');
    testaArrivata();
    const righe = testa.split('\r\n');
    const prima = righe[0].split(' ');
    const rispondi = (codice, testo) => { cliente.end(`HTTP/1.1 ${codice} ${testo}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`); };
    const no = (codice, testo, motivo, extra = {}) => { scrivi({ proto: 'http', host: String(prima[1] ?? '').slice(0, 300), ...extra, esito: 'rifiutato', motivo }); rispondi(codice, testo); };
    if (prima.length !== 3 || !/^HTTP\/1\.[01]$/.test(prima[2])) return no(400, 'Bad Request', 'richiesta-non-valida');
    if (prima[0] !== 'CONNECT') return no(405, 'Method Not Allowed', 'solo-connect');
    const aut = leggiAutorita(prima[1]);
    if (!aut) return no(400, 'Bad Request', 'destinazione-non-valida');
    const host = righe.slice(1).filter((r) => /^host\s*:/i.test(r)).map((r) => r.slice(r.indexOf(':') + 1).trim().toLowerCase());
    if (host.length > 1) return no(400, 'Bad Request', 'host-doppio', { porta: aut.porta });
    if (host.length === 1 && host[0] !== prima[1].toLowerCase()) return no(403, 'Forbidden', 'host-diverso', { porta: aut.porta });
    const esito = await decidi({ proto: 'http', host: aut.host, porta: aut.porta });
    if (!esito.ok) return rispondi(esito.motivo === 'tetto' ? 429 : 403, 'Forbidden');
    const resto = L.smetti();
    await apriUscita(cliente, esito, resto, () => cliente.write('HTTP/1.1 200 Connection Established\r\n\r\n'), () => rispondi(502, 'Bad Gateway'));
  }

  async function gestisciSocks5(cliente, L, testaArrivata) {
    const [, nMetodi] = await L.prendi(2);
    const metodi = await L.prendi(nMetodi);
    const risposta = (codice) => cliente.end(Buffer.from([5, codice, 0, 1, 0, 0, 0, 0, 0, 0]));
    if (!metodi.includes(0)) { scrivi({ proto: 'socks5', esito: 'rifiutato', motivo: 'socks5-senza-metodo' }); return cliente.end(Buffer.from([5, 0xff])); }
    cliente.write(Buffer.from([5, 0]));
    const [ver, cmd, , atyp] = await L.prendi(4);
    let host;
    if (atyp === 1) host = [...(await L.prendi(4))].join('.');
    else if (atyp === 4) host = `[${da6(BigInt(`0x${(await L.prendi(16)).toString('hex')}`)).testo}]`;
    else if (atyp === 3) { const [n] = await L.prendi(1); host = (await L.prendi(n)).toString('latin1'); }
    else { scrivi({ proto: 'socks5', esito: 'rifiutato', motivo: 'atyp-non-valido' }); return risposta(8); }
    const pb = await L.prendi(2);
    testaArrivata();
    const porta = pb.readUInt16BE(0);
    if (ver !== 5 || cmd !== 1) { scrivi({ proto: 'socks5', host, porta, esito: 'rifiutato', motivo: 'solo-tcp-connect' }); return risposta(7); }
    const esito = await decidi({ proto: atyp === 3 ? 'socks5h' : 'socks5', host, porta });
    if (!esito.ok) return risposta(2);
    const resto = L.smetti();
    await apriUscita(cliente, esito, resto, () => cliente.write(Buffer.from([5, 0, 0, 1, 0, 0, 0, 0, 0, 0])), () => risposta(4));
  }

  async function gestisciSocks4(cliente, L, testaArrivata) {
    const t = await L.prendi(8);
    testaArrivata();
    scrivi({ proto: 'socks4', host: [...t.subarray(4, 8)].join('.'), porta: t.readUInt16BE(2), esito: 'rifiutato', motivo: 'socks4-non-ammesso' });
    cliente.end(Buffer.from([0, 0x5b, 0, 0, 0, 0, 0, 0]));
  }

  function gestisci(cliente) {
    if (fermo) { cliente.destroy(); return; }
    traccia(cliente);
    clienti.add(cliente);
    /* giro 2 di B2: contata APPENA accettata, prima della testa; oltre il tetto delle mute si chiude la più vecchia, così chi parla entra */
    while (mute.size >= massimoMute) { const vecchia = mute.values().next().value; mute.delete(vecchia); muteChiuse += 1; vecchia.destroy(); }
    mute.add(cliente);
    cliente.once('close', () => { clienti.delete(cliente); mute.delete(cliente); });
    const timer = setTimeout(() => cliente.destroy(), attesaMs);
    timer.unref();
    const timerTesta = setTimeout(() => { if (mute.delete(cliente)) { muteChiuse += 1; cliente.destroy(); } }, attesaTestaMs); // la testa ha un tempo massimo
    timerTesta.unref();
    const testaArrivata = () => { mute.delete(cliente); clearTimeout(timerTesta); };
    const L = lettore(cliente);
    // il primo byte sceglie il protocollo: 5 SOCKS5, 4 SOCKS4, altrimenti HTTP
    (async () => {
      const primo = await L.primo();
      if (primo === 5) await gestisciSocks5(cliente, L, testaArrivata);
      else if (primo === 4) await gestisciSocks4(cliente, L, testaArrivata);
      else await gestisciHttp(cliente, L, testaArrivata);
    })().catch(() => cliente.destroy()).finally(() => { clearTimeout(timer); testaArrivata(); });
  }

  return {
    decidi,
    decisioni,
    get aperte() { return aperte.size; },
    get mute() { return mute.size; },
    get muteChiuse() { return muteChiuse; },
    get fermo() { return fermo; },
    /**
     * Ascolta su `host` (di serie 127.0.0.1) e, con `anche`, sugli altri indirizzi dati con la stessa porta (giro 2 di B2: il lato
     * fuori della veth, 10.231.77.1). Solo indirizzi IPv4 precisi o ::1: mai 0.0.0.0, ::, nomi o forme strane.
     */
    async avvia({ host = '127.0.0.1', porta = 0, anche = [] } = {}) {
      if (fermo) throw new Error('proxy arrestato');
      const indirizzi = [host, ...anche];
      for (const h of indirizzi) if (!indirizzoDiAscoltoValido(h)) throw new Error(`Refused listen address «${h}»: only a specific IPv4 address or ::1, never a wildcard or a name.`);
      const ascolta = (h, p) => new Promise((si, no) => {
        const sv = net.createServer(gestisci);
        sv.once('error', no);
        sv.listen(p, h, () => { serverAperti.push(sv); si(sv.address()); });
      });
      try {
        const a = await ascolta(host, porta);
        for (const h of anche) await ascolta(h, a.port);
        scrivi({ evento: 'avvio', host: a.address, porta: a.port, ...(anche.length ? { anche: [...anche] } : {}) });
        return { host: a.address, porta: a.port, indirizzi };
      } catch (e) {
        for (const sv of serverAperti.splice(0)) sv.close();
        throw e;
      }
    },
    async arresta() {
      if (fermo) return { chiuse: 0 };
      fermo = true;
      for (const sv of serverAperti.splice(0)) sv.close();
      const chiuse = aperte.size;
      for (const s of aperte) s.destroy();
      scrivi({ evento: 'arresto', chiuse });
      return { chiuse };
    },
  };
}
