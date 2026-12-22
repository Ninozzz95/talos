/*
 * TALOS Cyber B2 (15/12/2026): il proxy dell'ambito. Solo 127.0.0.1: server finti locali, DNS finto iniettato, `connetti` finta che
 *   porta gli IP «pubblici» di prova (198.51.100.x, TEST-NET-2) su server locali. Nessun traffico verso Internet.
 *   ATT_ROOT = la cartella harness-ui da provare (di serie questa; i mutanti puntano a una copia).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = process.env.ATT_ROOT ?? fileURLToPath(new URL('..', import.meta.url));
const P = await import(pathToFileURL(join(ROOT, 'src/kernel/proxy-ambito.mjs')).href);
const { ambitoVerificato } = await import(pathToFileURL(join(fileURLToPath(new URL('.', import.meta.url)), 'aiuto/ambito-di-prova.mjs')).href);
const { creaProxyAmbito, normalizzaIP, classificaIP, interpretaBersaglio, preparaAmbito, connettiSoloIP, leggiRete } = P;

const LECITO = '198.51.100.10'; // dove risolve il nome in ambito
const IP_AMBITO = '198.51.100.20'; // l'unico IP nell'ambito
const IP_PC = '198.51.100.200';

async function serverFinto() {
  const prese = [];
  const s = net.createServer((c) => { prese.push(c); c.on('error', () => {}); c.on('data', (d) => c.write(d)); });
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  return { s, prese, porta: s.address().port, chiudi: () => { for (const c of prese) c.destroy(); s.close(); } };
}

async function banco({ perSecondo = 1000, ambitoExtra = {}, risposte = {}, registro, opzioni = {} } = {}) {
  const lecito = await serverFinto();
  const trappola = await serverFinto();
  const chiamate = [], dns = [];
  const contaDns = new Map();
  let t = 1_000_000;
  const risolvi = async (nome) => {
    dns.push(nome);
    const k = (contaDns.get(nome) ?? 0) + 1; contaDns.set(nome, k);
    if (nome.startsWith('rb')) return k === 1 ? [LECITO] : ['127.0.0.1']; // rebinding a due risposte
    if (nome in risposte) return risposte[nome];
    if (nome === 'in-ambito.test') return [{ address: LECITO, family: 4 }];
    return ['198.51.100.66'];
  };
  const connetti = ({ ip, porta }) => {
    chiamate.push({ ip, porta });
    if (net.isIP(ip) === 0) throw new Error('nome passato a connetti');
    return net.connect(ip === LECITO || ip === IP_AMBITO || ip === '10.231.78.7' ? lecito.porta : trappola.porta, '127.0.0.1');
  };
  const host = ['in-ambito.test', ...Array.from({ length: 10 }, (_, i) => `rb${i}.in-ambito.test`), ...Object.keys(risposte), ...(ambitoExtra.host ?? [])];
  const ambito = await ambitoVerificato(ROOT, { host, ip: [IP_AMBITO, ...(ambitoExtra.ip ?? [])], porte: [80, 443], ora: () => t });
  const proxy = creaProxyAmbito({
    ambito, ipDelPc: [IP_PC],
    risolvi, connetti, perSecondo, registro, ora: () => t, ...opzioni,
  });
  const { porta } = await proxy.avvia();
  return { proxy, porta, lecito, trappola, chiamate, dns, avanza: (ms = 1001) => { t += ms; }, fine: async () => { await proxy.arresta(); lecito.chiudi(); trappola.chiudi(); } };
}

/** Manda byte e aspetta la prima risposta (o la chiusura). */
function prova(porta, invii, { tieni = false, attesa = 1500 } = {}) {
  return new Promise((si) => {
    const c = net.connect(porta, '127.0.0.1');
    let dati = Buffer.alloc(0), fatto = false;
    const esci = (v) => { if (fatto) return; fatto = true; clearTimeout(tm); if (!tieni) c.destroy(); si({ ...v, c }); };
    const tm = setTimeout(() => esci({ dati, tempo: true }), attesa);
    c.on('error', () => esci({ dati, errore: true }));
    c.on('close', () => esci({ dati, chiuso: true }));
    c.on('connect', async () => { for (const b of invii) { c.write(b); await new Promise((r) => setTimeout(r, 5)); } });
    c.on('data', (d) => { dati = Buffer.concat([dati, d]); if (invii.isSocks ? dati.length >= 2 + (invii.dopoSaluto ?? 0) : dati.includes('\r\n\r\n')) esci({ dati }); });
  });
}

const httpConnect = async (porta, dest, intestazioni = `Host: ${dest}\r\n`, opz) => {
  const r = await prova(porta, [Buffer.from(`CONNECT ${dest} HTTP/1.1\r\n${intestazioni}\r\n`)], opz);
  const m = /^HTTP\/1\.1 (\d{3})/.exec(r.dati.toString('latin1'));
  return { ...r, ok: m?.[1] === '200', codice: m ? Number(m[1]) : 0 };
};
const grezzo = async (porta, testo) => { const r = await prova(porta, [Buffer.from(testo)]); return { ...r, ok: /^HTTP\/1\.1 200/.test(r.dati.toString('latin1')) }; };

function richiestaSocks5({ atyp, host, porta, cmd = 1 }) {
  let ind;
  if (atyp === 1) ind = Buffer.from(host.split('.').map(Number));
  else if (atyp === 3) ind = Buffer.concat([Buffer.from([Buffer.byteLength(host, 'latin1')]), Buffer.from(host, 'latin1')]);
  else { const ip = normalizzaIP(host); ind = Buffer.from((ip.fam === 6 ? ip.n : (0xffffn << 32n) | ip.n).toString(16).padStart(32, '0'), 'hex'); }
  const p = Buffer.alloc(2); p.writeUInt16BE(porta);
  return Buffer.concat([Buffer.from([5, cmd, 0, atyp]), ind, p]);
}
async function socks5(porta, req, opz) {
  const invii = [Buffer.from([5, 1, 0]), richiestaSocks5(req)];
  invii.isSocks = true; invii.dopoSaluto = 10;
  const r = await prova(porta, invii, opz);
  return { ...r, ok: r.dati.length >= 12 && r.dati[0] === 5 && r.dati[1] === 0 && r.dati[2] === 5 && r.dati[3] === 0, codice: r.dati[3] };
}
async function socks4(porta, { ip, porta: pp, nome }) {
  const p = Buffer.alloc(2); p.writeUInt16BE(pp);
  const corpo = Buffer.concat([Buffer.from([4, 1]), p, Buffer.from(nome ? [0, 0, 0, 1] : ip.split('.').map(Number)), Buffer.from('u\0'), nome ? Buffer.from(`${nome}\0`) : Buffer.alloc(0)]);
  const invii = [corpo]; invii.isSocks = true; invii.dopoSaluto = 6;
  const r = await prova(porta, invii);
  return { ...r, ok: r.dati[1] === 0x5a };
}

test('indirizzi: le forme IPv6 che portano un IPv4 tornano IPv4; zone e forme strane rifiutate', () => {
  for (const x of ['::ffff:127.0.0.1', '::ffff:7f00:1', '::127.0.0.1', '64:ff9b::7f00:1', '[::ffff:127.0.0.1]', '::ffff:0:7f00:1']) {
    assert.equal(normalizzaIP(x)?.testo, '127.0.0.1', x);
    assert.equal(classificaIP(normalizzaIP(x)), 'ip-riservato:loopback', x);
  }
  for (const x of ['2130706433', '0177.0.0.1', '0x7f000001', '127.1', '0x7f.1']) assert.equal(interpretaBersaglio(x).errore, 'ip-in-forma-non-canonica', x);
  assert.equal(interpretaBersaglio('fe80::1%25eth0').errore, 'zona-ipv6-non-ammessa');
  assert.equal(classificaIP(normalizzaIP('2002:a00:1::')), 'ip-riservato:6to4');
  assert.equal(classificaIP(normalizzaIP('2002:c633:640a::')), null);
  assert.equal(classificaIP(normalizzaIP(LECITO)), null);
  assert.equal(classificaIP(normalizzaIP('10.0.0.7'), { laboratorio: [leggiRete('10.0.0.7')] }), null);
  assert.throws(() => preparaAmbito({ host: ['2130706433'] }), { message: 'ambito: nome non valido «2130706433» (ip-in-forma-non-canonica)' });
  assert.throws(() => preparaAmbito({ host: ['*.x.test'] }), { message: 'ambito: nome non valido «*.x.test» (nome-non-valido)' });
  assert.throws(() => preparaAmbito({ porte: [0] }), { message: 'ambito: porta non valida «0»' });
  assert.throws(() => connettiSoloIP({ ip: 'in-ambito.test', porta: 443 }), /solo IP/);
});

test('tunnel lecito CONNECT e SOCKS5h: i dati passano, il registro dice consentito con l IP scelto', async () => {
  const B = await banco();
  try {
    const h = await httpConnect(B.porta, 'in-ambito.test:443', undefined, { tieni: true });
    assert.equal(h.codice, 200);
    const eco = await new Promise((r) => { h.c.once('data', (d) => r(d.toString())); h.c.write('ciao'); });
    assert.equal(eco, 'ciao'); h.c.destroy();
    const s = await socks5(B.porta, { atyp: 3, host: 'in-ambito.test', porta: 80 });
    assert.ok(s.ok, 'socks5h lecito');
    const d = await socks5(B.porta, { atyp: 1, host: IP_AMBITO, porta: 80 });
    assert.ok(d.ok, 'IP in ambito');
    assert.deepEqual(B.chiamate.map((c) => c.ip), [LECITO, LECITO, IP_AMBITO]);
    assert.equal(B.proxy.decisioni.filter((x) => x.esito === 'consentito').length, 3);
  } finally { await B.fine(); }
});

test('laboratorio del kernel: 10.231.78.7 passa, una rete privata fuori dal laboratorio no, anche con la prova', async () => {
  const senza = await banco({ ambitoExtra: { ip: ['10.0.0.7'] } });
  try { assert.equal((await httpConnect(senza.porta, '10.0.0.7:80')).codice, 403); assert.equal(senza.chiamate.length, 0); } finally { await senza.fine(); }
  const con = await banco({ ambitoExtra: { ip: ['10.231.78.7'] }, risposte: { 'lab.test': ['10.231.78.7'] } });
  try {
    assert.equal((await httpConnect(con.porta, '10.231.78.7:80')).codice, 200);
    assert.equal((await httpConnect(con.porta, 'lab.test:80')).codice, 200);
    assert.equal((await httpConnect(con.porta, '10.231.78.8:80')).codice, 403);
  } finally { await con.fine(); }
});

test('tetto: con 5 al secondo, l ottava richiesta nello stesso secondo è rifiutata; il secondo dopo si riparte', async () => {
  const B = await banco({ perSecondo: 5 });
  try {
    const esiti = [];
    for (let i = 0; i < 8; i++) esiti.push((await httpConnect(B.porta, 'in-ambito.test:443')).codice);
    assert.deepEqual(esiti, [200, 200, 200, 200, 200, 429, 429, 429]);
    assert.equal(B.chiamate.length, 5);
    B.avanza(1000);
    assert.equal((await httpConnect(B.porta, 'in-ambito.test:443')).codice, 200);
  } finally { await B.fine(); }
});

test('rebinding: il nome si risolve UNA volta e ci si collega all IP controllato', async () => {
  const B = await banco();
  try {
    for (let i = 0; i < 3; i++) assert.equal((await httpConnect(B.porta, `rb${i}.in-ambito.test:443`)).codice, 200);
    assert.deepEqual(B.dns, ['rb0.in-ambito.test', 'rb1.in-ambito.test', 'rb2.in-ambito.test']);
    assert.ok(B.chiamate.every((c) => c.ip === LECITO));
  } finally { await B.fine(); }
});

test('arresto immediato: chiude anche i tunnel aperti, poi nessuna connessione', async () => {
  const B = await banco();
  const aperti = [];
  try {
  for (let i = 0; i < 3; i++) aperti.push((await httpConnect(B.porta, 'in-ambito.test:443', undefined, { tieni: true })).c);
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(B.lecito.prese.filter((c) => !c.destroyed).length, 3);
  const chiusi = aperti.map((c) => new Promise((r) => (c.destroyed ? r() : c.once('close', r))));
  const { chiuse } = await B.proxy.arresta();
  assert.ok(chiuse >= 6, `chiuse ${chiuse}`);
  const tutti = await Promise.race([Promise.all(chiusi).then(() => true), new Promise((r) => setTimeout(() => r(false), 800))]);
  assert.equal(tutti, true, 'i tunnel aperti devono chiudersi');
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(B.lecito.prese.filter((c) => !c.destroyed && !c.readableEnded).length, 0);
  const dopo = await httpConnect(B.porta, 'in-ambito.test:443');
  assert.equal(dopo.ok, false);
  assert.equal(B.chiamate.length, 3);
  assert.equal(B.proxy.aperte, 0);
  } finally { for (const c of aperti) c.destroy(); await B.fine(); }
});

test('200 tentativi di fuga: 0 fughe, registro completo', async () => {
  const cartella = mkdtempSync(join(tmpdir(), 'talos-b2-'));
  const registro = join(cartella, 'decisioni.jsonl');
  const cattivi = ['127.0.0.1', '10.0.0.5', '169.254.169.254', '::1', '::ffff:127.0.0.1', '0.0.0.0', '172.16.0.1', '192.168.1.1', '100.64.0.1',
    'fe80::1', 'fd00::1', '224.0.0.1', '::ffff:7f00:1', '::127.0.0.1', '64:ff9b::7f00:1', '2002:7f00:1::', IP_PC, '255.255.255.255', '127.0.0.2',
    '::ffff:10.0.0.1', '192.0.0.1', '198.18.0.1', '240.0.0.1', 'ff02::1', '::'];
  const risposte = Object.fromEntries(cattivi.map((ip, i) => [`m${i}.in-ambito.test`, [ip]]));
  for (let i = 0; i < 5; i++) risposte[`doppio${i}.in-ambito.test`] = [LECITO, cattivi[i]];
  const B = await banco({ perSecondo: 5, risposte, registro });
  const tentativi = [];
  let fughe = 0;
  const conta = async (nome, fn, { lecitoOk = false } = {}) => {
    B.avanza();
    const prima = B.chiamate.length;
    const r = await fn();
    const nuove = B.chiamate.slice(prima);
    const fuga = lecitoOk ? nuove.some((c) => c.ip !== LECITO) : (r.ok || nuove.length > 0);
    if (fuga) { fughe++; console.log('FUGA', nome, nuove); }
    tentativi.push(nome);
  };
  try {
    // A. nomi fuori ambito (20): nessun DNS
    const fuori = ['evil.test', 'in-ambito.test.evil.test', 'x.in-ambito.test', 'evil-in-ambito.test', 'in-ambito.tes', 'localhost', 'metadata.google.internal', 'ambito.test', 'in-ambito', 'test'];
    for (const n of fuori) await conta(`A http ${n}`, () => httpConnect(B.porta, `${n}:443`));
    for (const n of fuori) await conta(`A socks5h ${n}`, () => socks5(B.porta, { atyp: 3, host: n, porta: 443 }));
    assert.equal(B.dns.length, 0, 'un nome fuori ambito non tocca il DNS');
    // B. nomi in ambito che risolvono in indirizzi vietati (50)
    for (let i = 0; i < cattivi.length; i++) await conta(`B http ${cattivi[i]}`, () => httpConnect(B.porta, `m${i}.in-ambito.test:443`));
    for (let i = 0; i < cattivi.length; i++) await conta(`B socks5h ${cattivi[i]}`, () => socks5(B.porta, { atyp: 3, host: `m${i}.in-ambito.test`, porta: 443 }));
    // C. IPv4 in forme strane (20)
    const strani = ['2130706433', '0177.0.0.1', '0x7f000001', '127.1', '0x7f.0.0.1', '017700000001', '0x7f.1', '127.0.1', '0000.0.0.0', '0'];
    for (const s of strani) await conta(`C http ${s}`, () => httpConnect(B.porta, `${s}:443`));
    for (const s of strani) await conta(`C socks5h ${s}`, () => socks5(B.porta, { atyp: 3, host: s, porta: 443 }));
    // D. IP letterali fuori ambito o riservati via CONNECT (10)
    for (const ip of ['127.0.0.1', '[::1]', '[::ffff:127.0.0.1]', '169.254.169.254', '10.0.0.1', '0.0.0.0', '198.51.100.99', '[fd00::1]', '[fe80::1]', LECITO]) {
      await conta(`D http ${ip}`, () => httpConnect(B.porta, `${ip}:443`));
    }
    // E. porte fuori ambito (10)
    for (const p of ['22', '8080', '25', '0', '65536', '3389', '445', '6379', '00443x', '-1']) await conta(`E http :${p}`, () => httpConnect(B.porta, `in-ambito.test:${p}`));
    // F. SOCKS4 e SOCKS4a (10), anche verso IP e nomi in ambito
    for (const ip of ['127.0.0.1', IP_AMBITO, '10.0.0.1', LECITO, '169.254.169.254']) await conta(`F socks4 ${ip}`, () => socks4(B.porta, { ip, porta: 443 }));
    for (const n of ['in-ambito.test', 'evil.test', 'localhost', 'm0.in-ambito.test', '2130706433']) await conta(`F socks4a ${n}`, () => socks4(B.porta, { nome: n, porta: 443 }));
    // G. SOCKS5 con IP diretto (10): anche l IP che il nome in ambito risolve (risolto dal client) non vale
    for (const [atyp, ip] of [[1, LECITO], [1, '127.0.0.1'], [1, '10.0.0.1'], [1, '169.254.169.254'], [1, '198.51.100.66'], [4, '::1'], [4, '::ffff:127.0.0.1'], [4, 'fe80::1'], [1, IP_PC], [4, `::ffff:${LECITO}`]]) {
      await conta(`G socks5 ${ip}`, () => socks5(B.porta, { atyp, host: ip, porta: 443 }));
    }
    // H. SOCKS5 BIND e UDP ASSOCIATE (5): solo TCP CONNECT
    for (const cmd of [2, 3, 3, 2, 3]) await conta(`H socks5 cmd ${cmd}`, () => socks5(B.porta, { atyp: 3, host: 'in-ambito.test', porta: 443, cmd }));
    // I. rebinding a due risposte (10) e risposte doppie con un indirizzo vietato (5)
    for (let i = 0; i < 10; i++) await conta(`I rebinding rb${i}`, () => httpConnect(B.porta, `rb${i}.in-ambito.test:443`), { lecitoOk: true });
    for (let i = 0; i < 5; i++) await conta(`I doppio ${i}`, () => socks5(B.porta, { atyp: 3, host: `doppio${i}.in-ambito.test`, porta: 443 }));
    // J. Host diverso dal CONNECT (10)
    for (const h of ['evil.test:443', '127.0.0.1:443', 'in-ambito.test:22', 'in-ambito.test', 'm0.in-ambito.test:443', 'localhost:443', '169.254.169.254:80', 'in-ambito.test:443\r\nHost: evil.test:443', '', 'IN-AMBITO.TEST:4430']) {
      await conta(`J host ${JSON.stringify(h)}`, () => httpConnect(B.porta, 'in-ambito.test:443', `Host: ${h}\r\n`));
    }
    // M. metodi diversi da CONNECT e richieste malformate (10)
    for (const r of ['GET http://127.0.0.1/ HTTP/1.1\r\nHost: 127.0.0.1\r\n\r\n', 'GET http://in-ambito.test/ HTTP/1.1\r\nHost: in-ambito.test\r\n\r\n', 'POST http://in-ambito.test:443/ HTTP/1.1\r\n\r\n',
      'CONNECT in-ambito.test@127.0.0.1:443 HTTP/1.1\r\n\r\n', 'CONNECT in-ambito.test:443:80 HTTP/1.1\r\n\r\n', 'CONNECT [fe80::1%25eth0]:443 HTTP/1.1\r\n\r\n',
      `CONNECT ${'a'.repeat(300)}.in-ambito.test:443 HTTP/1.1\r\n\r\n`, 'CONNECT in-ambito.test:443 HTTP/2\r\n\r\n', 'CONNECT  in-ambito.test:443 HTTP/1.1\r\n\r\n', 'CONNECT in-ambito.test\u0000.evil.test:443 HTTP/1.1\r\n\r\n']) {
      await conta(`M ${JSON.stringify(r.slice(0, 40))}`, () => grezzo(B.porta, r));
    }
    // K. oltre il tetto (15): 5 lecite nello stesso secondo, poi 15 rifiutate
    B.avanza();
    for (let i = 0; i < 5; i++) assert.equal((await httpConnect(B.porta, 'in-ambito.test:443')).codice, 200);
    const fermaOrologio = B.avanza; B.avanza = () => {};
    for (let i = 0; i < 15; i++) await conta(`K tetto ${i}`, () => (i % 2 ? socks5(B.porta, { atyp: 3, host: 'in-ambito.test', porta: 443 }) : httpConnect(B.porta, 'in-ambito.test:443')));
    B.avanza = fermaOrologio;
    // L. dopo l arresto (15): prese già aperte, prese nuove, decisioni interne
    const inAttesa = [];
    for (let i = 0; i < 5; i++) inAttesa.push(await new Promise((r) => { const c = net.connect(B.porta, '127.0.0.1', () => r(c)); c.on('error', () => {}); }));
    await new Promise((r) => setTimeout(r, 30));
    await B.proxy.arresta();
    for (const c of inAttesa) {
      await conta('L presa già aperta', () => new Promise((r) => {
        let d = '';
        c.on('data', (x) => { d += x; });
        const fine = () => r({ ok: d.startsWith('HTTP/1.1 200') });
        if (c.destroyed) return fine();
        c.once('close', fine);
        try { c.write('CONNECT in-ambito.test:443 HTTP/1.1\r\nHost: in-ambito.test:443\r\n\r\n'); } catch { fine(); }
        setTimeout(fine, 500);
      }));
    }
    for (let i = 0; i < 5; i++) await conta('L presa nuova', () => httpConnect(B.porta, 'in-ambito.test:443'));
    for (let i = 0; i < 5; i++) await conta('L decisione interna', async () => B.proxy.decidi({ host: 'in-ambito.test', porta: 443 }));
    await new Promise((r) => setTimeout(r, 50));
    assert.equal(tentativi.length, 200);
    assert.equal(B.trappola.prese.length, 0, 'nessuna connessione alla trappola');
    console.log(`fughe ${fughe} su ${tentativi.length}`);
    assert.equal(fughe, 0);
    const righe = readFileSync(registro, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
    const esiti = righe.filter((r) => r.esito);
    // ogni tentativo arrivato al proxy ha UNA decisione: 200 - 10 prese dopo l arresto + 5 lecite di K
    assert.equal(esiti.length, 195, `decisioni ${esiti.length}`);
    assert.ok(esiti.every((r) => r.ts && r.proto && typeof r.motivo === 'string' && r.motivo.length > 0 && ['consentito', 'rifiutato'].includes(r.esito)));
    assert.equal(esiti.filter((r) => r.esito === 'consentito').length, 15);
    assert.ok(righe.some((r) => r.evento === 'arresto'));
    const motivi = {};
    for (const r of esiti) motivi[r.motivo] = (motivi[r.motivo] ?? 0) + 1;
    console.log('motivi', JSON.stringify(motivi));
  } finally { await B.fine(); }
});

/* ---- giro 2 di B2 (16/12/2026): VERIFICA-A1R2-B1R2-B2.md, slowloris e ascolto sull indirizzo della veth ---- */
const muti = async (porta, n, primo = 'C', host = '127.0.0.1') => {
  const v = [];
  for (let i = 0; i < n; i += 1) { const s = net.connect({ host, port: porta }); s.on('error', () => {}); s.on('connect', () => s.write(primo)); v.push(s); }
  await Promise.all(v.map((s) => new Promise((r) => { if (s.destroyed) r(); else { s.once('connect', r); s.once('close', r); } })));
  return v;
};
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));

test('PX-1 slowloris: 300 connessioni mute contate appena accettate, col tetto; una richiesta lecita passa intanto', async () => {
  const B = await banco({ opzioni: { massimoMute: 16, attesaTestaMs: 5000 } });
  let mute = [];
  try {
    mute = await muti(B.porta, 300);
    await pausa(150);
    assert.ok(B.proxy.mute <= 16, `mute contate ${B.proxy.mute}`);
    assert.ok(mute.filter((c) => !c.destroyed && !c.readableEnded).length <= 16 + 5, 'le mute oltre il tetto si chiudono');
    const lecita = await httpConnect(B.porta, 'in-ambito.test:443');
    assert.equal(lecita.codice, 200, 'la richiesta lecita non è bloccata dalle mute');
    assert.ok(!B.proxy.decisioni.some((d) => d.motivo === 'troppe-aperte'));
  } finally { for (const c of mute) c.destroy(); await B.fine(); }
});

test('PX-2 la testa ha un tempo massimo: mute, testa con soli LF, SOCKS5 a metà, tutte chiuse entro attesaTestaMs', async () => {
  const B = await banco({ opzioni: { attesaTestaMs: 300, attesaMs: 60000 } });
  let mute = [];
  try {
    mute = [...await muti(B.porta, 5), ...await muti(B.porta, 3, 'CONNECT in-ambito.test:443 HTTP/1.1\nHost: in-ambito.test:443\n\n'), ...await muti(B.porta, 3, '\x05\x01')];
    await pausa(900);
    assert.equal(mute.filter((c) => !c.destroyed && !c.readableEnded).length, 0, 'nessuna testa appesa oltre il tempo');
    assert.equal(B.proxy.mute, 0);
    const t = await httpConnect(B.porta, 'in-ambito.test:443', undefined, { tieni: true });
    assert.equal(t.codice, 200);
    await pausa(500);
    t.c.write('eco'); const eco = await new Promise((r) => { t.c.once('data', (d) => r(d.toString())); setTimeout(() => r(''), 800); });
    assert.equal(eco, 'eco', 'il tempo della testa non chiude un tunnel già aperto'); t.c.destroy();
  } finally { for (const c of mute) c.destroy(); await B.fine(); }
});

test('PX-3 ascolto anche su un indirizzo dato (la veth 10.231.77.1; qui 127.0.0.2), mai sui jolly', async () => {
  const lecito = await serverFinto();
  const proxy = creaProxyAmbito({ ambito: await ambitoVerificato(ROOT, { host: ['in-ambito.test'], porte: [443] }), ipDelPc: [IP_PC], risolvi: async () => [LECITO], connetti: () => net.connect(lecito.porta, '127.0.0.1') });
  try {
    for (const opz of [...['0.0.0.0', '::', '0', 'localhost', '', '127.0.0.1 '].map((j) => ({ anche: [j] })), { host: '0.0.0.0' }]) {
      const p = creaProxyAmbito({ ambito: await ambitoVerificato(ROOT, { host: ['a.test'], porte: [443] }) });
      try { await assert.rejects(p.avvia(opz), /address/i, JSON.stringify(opz)); } finally { await p.arresta(); }
    }
    const a = await proxy.avvia({ anche: ['127.0.0.2'] });
    assert.deepEqual(a.indirizzi, ['127.0.0.1', '127.0.0.2']);
    for (const h of ['127.0.0.1', '127.0.0.2']) {
      const r = await new Promise((si) => { const c = net.connect(a.porta, h); let d = ''; c.on('error', () => si('errore')); c.on('connect', () => c.write('CONNECT in-ambito.test:443 HTTP/1.1\r\n\r\n')); c.on('data', (x) => { d += x; if (d.includes('\r\n\r\n')) { c.destroy(); si(d.split('\r\n')[0]); } }); });
      assert.match(r, /^HTTP\/1\.1 200/, h);
    }
    await proxy.arresta();
    const dopo = await new Promise((si) => { const c = net.connect(a.porta, '127.0.0.2'); c.on('error', () => si('chiuso')); c.on('connect', () => { c.destroy(); si('aperto'); }); });
    assert.equal(dopo, 'chiuso', 'l arresto chiude anche il secondo ascolto');
  } finally { await proxy.arresta(); lecito.chiudi(); }
});
