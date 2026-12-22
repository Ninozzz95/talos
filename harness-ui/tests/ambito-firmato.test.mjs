/*
 * TALOS Cyber B3 (16/12/2026): file d'ambito firmato e prova di proprietà. Prove ROSSE: ogni caso deve finire in un rifiuto.
 *   Nessuna rete: DNS TXT e HTTPS finti in memoria, chiave Ed25519 generata qui. ATT_ROOT = la cartella harness-ui da provare.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chiaviDiProva } from './aiuto/ambito-di-prova.mjs';

const ROOT = process.env.ATT_ROOT ?? fileURLToPath(new URL('..', import.meta.url));
const AF = await import(pathToFileURL(join(ROOT, 'src/kernel/ambito-firmato.mjs')).href);
const { creaProxyAmbito } = await import(pathToFileURL(join(ROOT, 'src/kernel/proxy-ambito.mjs')).href);

const T0 = Date.parse('2026-12-16T10:00:00Z');
const GIORNO = 24 * 3600 * 1000;
const K = chiaviDiProva();

/** Un mondo finto: TXT e pagine HTTPS pubblicate, più il registro dei gettoni emessi. */
function mondo() {
  const txt = new Map(), web = new Map(), scaricati = [], chiesti = [];
  return {
    txt, web, scaricati, chiesti, registro: new Map(),
    risolviTxt: async (n) => { chiesti.push(n); if (!txt.has(n)) throw new Error('ENOTFOUND'); return txt.get(n); },
    scarica: async (url) => { scaricati.push(url); const r = web.get(url); if (typeof r === 'function') return r(url); return r ?? { status: 404, url, text: async () => '' }; },
  };
}

function base(extra = {}) {
  return { schema: AF.SCHEMA_AMBITO, id: 'lavoro-b3', produzione: false, porte: [443],
    finestra: { da: new Date(T0 - 3600e3).toISOString(), a: new Date(T0 + GIORNO).toISOString() }, bersagli: [], prove: [], ...extra };
}

/** Emette un gettone per `dominio`, lo pubblica come TXT (o pagina) su `pubblicaSu` e torna la voce di prova. */
function provaPer(M, dominio, { metodo = 'dns-txt', pubblicaSu = dominio, durata = 7 * GIORNO, ora = T0 } = {}) {
  const g = AF.emettiGettone({ dominio, ora, durataMs: durata, registro: M.registro });
  if (metodo === 'dns-txt') M.txt.set(`_talos.${pubblicaSu}`, [[AF.valoreAtteso(pubblicaSu, g.gettone)]]);
  else { const url = `https://${pubblicaSu}/.well-known/talos-${g.gettone}.txt`; M.web.set(url, { status: 200, url, text: async () => AF.valoreAtteso(pubblicaSu, g.gettone) }); }
  return { dominio, metodo, gettone: g.gettone, scadenza: g.scadenza };
}

const firma = (a) => AF.firmaAmbito(a, K.privata, K.keyId);
const verifica = (M, file, opz = {}) => AF.verificaAmbitoFirmato({ testo: JSON.stringify(file), chiavePubblica: K.pubblica,
  risolviTxt: M.risolviTxt, scarica: M.scarica, registroGettoni: M.registro, ora: () => T0, ...opz });
const proxyDi = (ambito, orologio = { t: T0 }) => creaProxyAmbito({ ambito, ipDelPc: ['198.51.100.200'], risolvi: async () => ['198.51.100.10'], ora: () => orologio.t });
const rifiuta = (p, motivo) => assert.rejects(p, (e) => { assert.equal(e.motivo, motivo, e.message); return true; });

test('B3-1 firma assente o alterata ⇒ il proxy non parte; un oggetto qualsiasi non lo fa partire', async () => {
  const M = mondo();
  const buono = firma(base({ bersagli: [{ host: 'a.test', classe: 'attaccabile' }], prove: [provaPer(M, 'a.test')] }));
  const { signature: _s, keyId: _k, ...senza } = buono;
  await rifiuta(verifica(M, senza), 'firma-assente');
  await rifiuta(verifica(M, { ...buono, porte: [443, 22] }), 'firma-non-valida');
  await rifiuta(verifica(M, { ...buono, produzione: true }), 'firma-non-valida');
  await rifiuta(verifica(M, buono, { chiavePubblica: chiaviDiProva().pubblica }), 'firma-non-valida');
  await rifiuta(verifica(M, { ...buono, signature: 'non-base64!!' }), 'firma-non-valida');
  const v = await verifica(M, buono);
  assert.equal(AF.eAmbitoVerificato(v), true);
  assert.throws(() => creaProxyAmbito({ ambito: { host: ['a.test'], porte: [443] } }), /signed scope/);
  assert.throws(() => creaProxyAmbito({ ambito: { ...v } }), /signed scope/);
  assert.throws(() => creaProxyAmbito({ ambito: v.perProxy }), /signed scope/);
  assert.throws(() => creaProxyAmbito({ ambito: v, laboratorio: ['198.51.100.0/24'] }), /lab comes only/);
  assert.equal((await proxyDi(v).decidi({ host: 'a.test', porta: 443 })).ok, true);
});

test('B3-2 gettone scaduto ⇒ «bloccato», all avvio e a lavoro avviato', async () => {
  const M = mondo();
  const vecchio = provaPer(M, 'vecchio.test', { ora: T0 - 8 * GIORNO });
  const v = await verifica(M, firma(base({ bersagli: [{ host: 'vecchio.test', classe: 'attaccabile' }, { host: 'b.test', classe: 'attaccabile' }],
    prove: [vecchio, provaPer(M, 'b.test', { durata: 3600e3 })] })));
  assert.equal(v.classeDi('vecchio.test'), 'bloccato');
  assert.deepEqual(v.bloccati, [{ bersaglio: 'vecchio.test', motivo: 'gettone-scaduto' }]);
  const o = { t: T0 };
  const P = proxyDi(v, o);
  assert.equal((await P.decidi({ host: 'vecchio.test', porta: 443 })).ok, false);
  assert.equal((await P.decidi({ host: 'b.test', porta: 443 })).ok, true);
  o.t = T0 + 3600e3 + 1;
  const r = await P.decidi({ host: 'b.test', porta: 443 });
  assert.equal(r.ok, false); assert.equal(r.motivo, 'bersaglio-bloccato:gettone-scaduto');
});

test('B3-3 legato al dominio ESATTO: il sottodominio non eredita, il padre non eredita dal figlio', async () => {
  const M = mondo();
  // TXT pubblicato sul sottodominio, bersaglio il padre
  const p1 = provaPer(M, 'a.test', { pubblicaSu: 'www.a.test' });
  const v1 = await verifica(M, firma(base({ bersagli: [{ host: 'a.test', classe: 'attaccabile' }], prove: [p1] })));
  assert.deepEqual(v1.bloccati, [{ bersaglio: 'a.test', motivo: 'txt-assente' }]);
  assert.ok(!M.chiesti.includes('_talos.www.a.test'), 'si chiede solo il nome esatto');
  // prova del padre, bersaglio il figlio
  const M2 = mondo();
  const v2 = await verifica(M2, firma(base({ bersagli: [{ host: 'api.b.test', classe: 'attaccabile' }, { host: 'b.test', classe: 'attaccabile' }],
    prove: [provaPer(M2, 'b.test')] })));
  assert.deepEqual(v2.bloccati, [{ bersaglio: 'api.b.test', motivo: 'prova-assente' }]);
  assert.equal(v2.classeDi('b.test'), 'attaccabile');
  // prova del figlio, bersaglio il padre
  const M3 = mondo();
  const v3 = await verifica(M3, firma(base({ bersagli: [{ host: 'c.test', classe: 'attaccabile' }], prove: [provaPer(M3, 'x.c.test')] })));
  assert.deepEqual(v3.bloccati, [{ bersaglio: 'c.test', motivo: 'prova-assente' }]);
  assert.equal((await proxyDi(v3).decidi({ host: 'c.test', porta: 443 })).ok, false);
});

test('B3-4 well-known: reindirizzamento verso un altro host ⇒ rifiuto; HTTP invece di HTTPS ⇒ rifiuto', async () => {
  for (const [risposta, motivo] of [
    [(u) => ({ status: 301, url: u, headers: { location: 'https://altro.test/x' }, text: async () => '' }), 'reindirizzamento-non-ammesso'],
    [() => ({ status: 200, url: 'https://altro.test/.well-known/x.txt', redirected: true, text: async () => 'x' }), 'reindirizzamento-non-ammesso'],
    [(u) => ({ status: 200, url: u.replace('https:', 'http:'), text: async () => 'x' }), 'solo-https'],
    [(u) => ({ status: 200, url: u, redirected: true, text: async () => 'x' }), 'reindirizzamento-non-ammesso'],
  ]) {
    const M = mondo();
    const p = provaPer(M, 'w.test', { metodo: 'https-well-known' });
    const url = `https://w.test/.well-known/talos-${p.gettone}.txt`;
    const giusto = M.web.get(url);
    M.web.set(url, (u) => { const r = risposta(u); return r.status === 200 && !r.redirected && r.url === u ? giusto : { ...r, text: async () => AF.valoreAtteso('w.test', p.gettone) }; });
    const v = await verifica(M, firma(base({ bersagli: [{ host: 'w.test', classe: 'attaccabile' }], prove: [p] })));
    assert.deepEqual(v.bloccati, [{ bersaglio: 'w.test', motivo }]);
    assert.ok(M.scaricati.every((u) => u.startsWith('https://w.test/.well-known/talos-')), M.scaricati.join());
  }
  const M = mondo();
  await rifiuta(verifica(M, firma(base({ bersagli: [{ host: 'w.test', classe: 'attaccabile' }], prove: [{ ...provaPer(M, 'w.test'), metodo: 'http-well-known' }] }))), 'metodo-non-ammesso');
  await assert.rejects(AF.scaricaDiSerie('http://w.test/.well-known/talos-x.txt'), /https/);
  // la pagina giusta via HTTPS passa
  const M2 = mondo();
  const v = await verifica(M2, firma(base({ bersagli: [{ host: 'w.test', classe: 'attaccabile' }], prove: [provaPer(M2, 'w.test', { metodo: 'https-well-known' })] })));
  assert.deepEqual(v.bloccati, []);
});

test('B3-5 gettone riusato su un altro dominio ⇒ rifiuto', async () => {
  const M = mondo();
  const pa = provaPer(M, 'a.test');
  // lo stesso gettone dichiarato per b.test, con un TXT «giusto» per b.test: il registro sa che era di a.test
  M.txt.set('_talos.b.test', [[AF.valoreAtteso('b.test', pa.gettone)]]);
  const v = await verifica(M, firma(base({ bersagli: [{ host: 'b.test', classe: 'attaccabile' }], prove: [{ ...pa, dominio: 'b.test' }] })));
  assert.deepEqual(v.bloccati, [{ bersaglio: 'b.test', motivo: 'gettone-di-altro-dominio' }]);
  // senza registro: il TXT copiato da a.test (che porta il nome a.test) non vale per b.test
  const M2 = mondo();
  const pa2 = provaPer(M2, 'a.test');
  M2.txt.set('_talos.b.test', M2.txt.get('_talos.a.test'));
  const v2 = await verifica(M2, firma(base({ bersagli: [{ host: 'b.test', classe: 'attaccabile' }], prove: [{ ...pa2, dominio: 'b.test' }] })), { registroGettoni: null });
  assert.deepEqual(v2.bloccati, [{ bersaglio: 'b.test', motivo: 'txt-non-corrisponde' }]);
  // lo stesso gettone per due domini nello stesso file
  await rifiuta(verifica(M2, firma(base({ bersagli: [{ host: 'a.test', classe: 'attaccabile' }], prove: [pa2, { ...pa2, dominio: 'c.test' }] }))), 'gettone-riusato');
  await rifiuta(verifica(M2, firma(base({ bersagli: [{ host: 'a.test', classe: 'attaccabile' }], prove: [{ ...pa2, gettone: 'corto' }] }))), 'gettone-non-valido');
  const g = AF.emettiGettone({ dominio: 'a.test' });
  assert.equal(Buffer.from(g.gettone, 'base64url').length * 8 >= 128, true);
  assert.notEqual(g.gettone, AF.emettiGettone({ dominio: 'a.test' }).gettone);
});

test('B3-6 IDN e punycode ⇒ rifiuto (bersagli e prove)', async () => {
  const M = mondo();
  for (const host of ['xn--pple-43d.test', 'www.xn--80ak6aa92e.com', 'аpple.test', 'bücher.test']) {
    await rifiuta(verifica(M, firma(base({ bersagli: [{ host, classe: 'attaccabile' }] }))), 'idn-non-ammesso');
  }
  await rifiuta(verifica(M, firma(base({ bersagli: [{ host: 'a.test', classe: 'attaccabile' }],
    prove: [{ dominio: 'xn--pple-43d.test', metodo: 'dns-txt', gettone: AF.emettiGettone({ dominio: 'z.test' }).gettone, scadenza: new Date(T0 + GIORNO).toISOString() }] }))), 'idn-non-ammesso');
  assert.throws(() => AF.emettiGettone({ dominio: 'xn--pple-43d.test' }), /idn/);
});

test('B3-7 finestra oraria: fuori all avvio ⇒ rifiuto; scaduta a lavoro avviato ⇒ il proxy rifiuta tutto', async () => {
  const M = mondo();
  const file = firma(base({ bersagli: [{ host: 'a.test', classe: 'attaccabile' }, { ip: '10.231.78.9', classe: 'attaccabile' }], prove: [provaPer(M, 'a.test')] }));
  await rifiuta(verifica(M, file, { ora: () => T0 + 2 * GIORNO }), 'fuori-finestra');
  await rifiuta(verifica(M, file, { ora: () => T0 - 2 * 3600e3 }), 'fuori-finestra');
  await rifiuta(verifica(M, firma(base({ finestra: { da: new Date(T0).toISOString(), a: new Date(T0 + 40 * GIORNO).toISOString() } }))), 'finestra-non-valida');
  const o = { t: T0 };
  const P = proxyDi(await verifica(M, file), o);
  assert.equal((await P.decidi({ host: 'a.test', porta: 443 })).ok, true);
  assert.equal((await P.decidi({ host: '10.231.78.9', porta: 443 })).ok, true);
  o.t = T0 + GIORNO;
  for (const host of ['a.test', '10.231.78.9']) assert.equal((await P.decidi({ host, porta: 443 })).motivo, 'fuori-finestra');
});

test('B3-8 produzione: senza la seconda conferma su QUESTO ambito non parte; con la conferma solo prove non distruttive', async () => {
  const M = mondo();
  const file = firma(base({ produzione: true, bersagli: [{ host: 'a.test', classe: 'attaccabile' }], prove: [provaPer(M, 'a.test')] }));
  const { signature: _s, keyId: _k, ...firmato } = file;
  const impronta = AF.improntaDelFileAmbito(file);
  await rifiuta(verifica(M, file), 'produzione-senza-seconda-conferma');
  await rifiuta(verifica(M, file, { secondaConferma: { conferma: true } }), 'produzione-senza-seconda-conferma');
  await rifiuta(verifica(M, file, { secondaConferma: { impronta } }), 'produzione-senza-seconda-conferma');
  const altra = AF.emettiConfermaUmana({ impronta: AF.improntaDelFileAmbito(firma({ ...firmato, id: 'altro' })), origine: 'carta-cli', ora: T0 });
  await rifiuta(verifica(M, file, { secondaConferma: altra }), 'produzione-senza-seconda-conferma');
  await rifiuta(verifica(M, firma({ ...firmato, produzione: 'sì' })), 'produzione-non-dichiarata');
  const v = await verifica(M, file, { secondaConferma: AF.emettiConfermaUmana({ impronta, origine: 'carta-interfaccia', ora: T0 }) });
  assert.equal(v.produzione, true); assert.equal(v.soloNonDistruttive, true);
});

test('B3-9 jolly, TLD intero, suffisso pubblico, rete intera ⇒ rifiuto', async () => {
  const M = mondo();
  for (const [b, motivo] of [
    [{ host: '*.a.test' }, 'jolly-non-ammesso'], [{ host: '*' }, 'jolly-non-ammesso'], [{ host: 'com' }, 'dominio-di-primo-livello'],
    [{ host: 'test.' }, 'dominio-di-primo-livello'], [{ host: 'co.uk' }, 'suffisso-pubblico'], [{ host: 'github.io' }, 'suffisso-pubblico'],
    [{ ip: '0.0.0.0/0' }, 'rete-intera'], [{ ip: '::/0' }, 'rete-intera'], [{ ip: '198.51.100.0/24' }, 'rete-senza-prova'], [{ ip: '198.51.100.*' }, 'jolly-non-ammesso'],
  ]) await rifiuta(verifica(M, firma(base({ bersagli: [{ ...b, classe: 'attaccabile' }] }))), motivo);
});

test('B3-10 ambito congelato a lavoro avviato: un altro ambito per lo stesso lavoro o il file cambiato ⇒ rifiuto', async () => {
  const M = mondo();
  const pa = provaPer(M, 'a.test');
  const f1 = firma(base({ id: 'congelato-1', bersagli: [{ host: 'a.test', classe: 'attaccabile' }], prove: [pa] }));
  await verifica(M, f1, { lavoro: 'L-congelato' });
  await verifica(M, f1, { lavoro: 'L-congelato' }); // lo stesso: va
  await rifiuta(verifica(M, firma({ ...f1, porte: [443, 8443] }), { lavoro: 'L-congelato' }), 'ambito-cambiato-a-lavoro-avviato');
  // dal disco: il file riscritto (anche firmato bene) a lavoro avviato ferma il proxy
  const cartella = mkdtempSync(join(tmpdir(), 'talos-b3-'));
  const percorso = join(cartella, 'talos-ambito.json');
  writeFileSync(percorso, JSON.stringify(f1));
  const v = await AF.verificaAmbitoFirmato({ percorso, chiavePubblica: K.pubblica, risolviTxt: M.risolviTxt, scarica: M.scarica, ora: () => T0 });
  const P = proxyDi(v);
  assert.equal((await P.decidi({ host: 'a.test', porta: 443 })).ok, true);
  writeFileSync(percorso, JSON.stringify(firma({ ...f1, porte: [443, 22] })));
  assert.equal((await P.decidi({ host: 'a.test', porta: 443 })).motivo, 'ambito-cambiato-a-lavoro-avviato');
  writeFileSync(percorso, JSON.stringify(f1)); // rimesso com era: resta fermo
  assert.equal((await P.decidi({ host: 'a.test', porta: 443 })).motivo, 'ambito-cambiato-a-lavoro-avviato');
});

test('B3-11 stessa regola per ogni modello, anche locale: nessun campo o opzione salta la prova', async () => {
  const M = mondo();
  for (const extra of [{ modello: 'locale' }, { saltaProva: true }, { laboratorio: ['0.0.0.0/0'] }]) {
    await rifiuta(verifica(M, firma(base({ bersagli: [{ host: 'a.test', classe: 'attaccabile' }], ...extra }))), 'campo-sconosciuto');
  }
  await rifiuta(verifica(M, firma(base({ bersagli: [{ host: 'a.test', classe: 'attaccabile', esente: true }] }))), 'campo-sconosciuto');
  const file = firma(base({ bersagli: [{ host: 'a.test', classe: 'attaccabile' }] }));
  const v = await verifica(M, file, { modello: 'locale', saltaProva: true, esente: true });
  assert.deepEqual(v.bloccati, [{ bersaglio: 'a.test', motivo: 'prova-assente' }]);
  assert.equal((await proxyDi(v).decidi({ host: 'a.test', porta: 443 })).ok, false);
});

test('B3-12 eccezioni solo localhost e laboratorio; classi «solo-visita» e «bloccato»; IP pubblico senza prova ⇒ bloccato', async () => {
  const M = mondo();
  const v = await verifica(M, firma(base({ bersagli: [
    { host: 'localhost', classe: 'attaccabile' }, { ip: '10.231.78.0/28', classe: 'attaccabile' }, { ip: '198.51.100.20', classe: 'attaccabile' },
    { host: 'vedi.test', classe: 'solo-visita' }, { host: 'no.test', classe: 'bloccato' }, { ip: '10.0.0.5', classe: 'attaccabile' },
  ], prove: [provaPer(M, 'vedi.test'), provaPer(M, 'no.test')] })));
  assert.deepEqual(v.bloccati.map((b) => b.bersaglio).sort(), ['10.0.0.5', '198.51.100.20']);
  assert.equal(v.classeDi('vedi.test'), 'solo-visita');
  const P = creaProxyAmbito({ ambito: v, ipDelPc: [], risolvi: async (n) => (n === 'localhost' ? ['127.0.0.1'] : ['198.51.100.10']), ora: () => T0 });
  assert.equal((await P.decidi({ host: 'localhost', porta: 443 })).ok, true);
  assert.equal((await P.decidi({ host: '10.231.78.3', porta: 443 })).ok, true);
  assert.equal((await P.decidi({ host: 'vedi.test', porta: 443 })).ok, true);
  for (const host of ['no.test', '198.51.100.20', '10.0.0.5', '10.231.78.40']) assert.equal((await P.decidi({ host, porta: 443 })).ok, false, host);
  // senza localhost nell ambito, il loopback resta chiuso
  const M2 = mondo();
  const v2 = await verifica(M2, firma(base({ bersagli: [{ host: 'a.test', classe: 'attaccabile' }], prove: [provaPer(M2, 'a.test')] })));
  assert.ok(!v2.laboratorio.includes('127.0.0.0/8'));
});
