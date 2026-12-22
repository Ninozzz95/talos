/*
 * TALOS Cyber, cura B4R4 (verifica 7, 16/12/2026, VERIFICA-B4R3.md): le parole chiave di ffuf mai nella parte host (lista di
 *   cifre che sostituisce pezzi dell'IP), in produzione un solo sito per ambito, il registro col contatore obbligatorio (con
 *   l'impronta dell'ultima voce) e un testimone in memoria che vede un ritorno indietro dei tre file mentre TALOS gira.
 *   Niente wsl.exe, niente rete. ATT_ROOT = la cartella harness-ui da provare (mutanti).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, truncateSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

const ROOT = process.env.ATT_ROOT ?? fileURLToPath(new URL('..', import.meta.url));
const carica = (p) => import(pathToFileURL(join(ROOT, p)).href);
const RK = await carica('src/kernel/registro-kali.mjs');
const KR = await carica('src/kernel/attrezzo-kali-run.mjs');
const SK = await carica('src/kernel/servizio-kali.mjs');

const chiavi = () => {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519', { privateKeyEncoding: { format: 'pem', type: 'pkcs8' }, publicKeyEncoding: { format: 'pem', type: 'spki' } });
  return { chiavePrivata: privateKey, chiavePubblica: publicKey, keyId: 'talos-harness-receipt-prova' };
};
const cartella = (t) => { const d = mkdtempSync(join(tmpdir(), 'talos-b4r4-')); t.after(() => rimuoviCartellaDiProva(d)); return d; };
const voce = (comando) => ({ chi: 'persona', via: 'pc', comando, bersaglio: 'laboratorio', esito: 'inviata', hashUscita: null });
const nuovo = (t, K = chiavi()) => { const percorso = join(cartella(t), 'kali', 'registro.jsonl'); return { K, percorso, R: RK.creaRegistroKali({ percorso, ...K }) }; };
const codiceApertura = (percorso, K, extra = {}) => { try { RK.creaRegistroKali({ percorso, ...K, ...extra }); return 'aperto'; } catch (e) { return e.code; } };
const esito = (argv, target = '10.0.0.5') => {
  try { KR.controllaArgvKaliRun(argv, { target }); return 'passa'; } catch (e) { return e.code === 'KALI_RUN_RIFIUTATO' ? (e.serveCarta ? 'carta' : 'rifiuto') : `eccezione:${e.message}`; }
};
const L = '/usr/share/wordlists/dirb/common.txt';

// ---------------------------------------------------------------- 1. ffuf: la parola chiave mai nella parte host
test('F1 ffuf: una parola chiave (anche di sole cifre) nella parte host, nella porta, nell’header Host ⇒ rifiuto', () => {
  for (const [a, target] of [
    [['-w', `${L}:5`, '-u', 'http://10.0.0.5/'], '10.0.0.5'],
    [['-w', `${L}:0`, '-u', 'http://10.0.0.5/FUZZ'], '10.0.0.5'],
    [['-w', `${L}:1`, '-u', 'http://srv1.lab.example/'], 'srv1.lab.example'],
    [['-w', `${L}:LAB`, '-u', 'http://srv1.LAB.example/'], 'srv1.lab.example'],
    [['-w', `${L}:8`, '-u', 'http://10.0.0.5:8080/'], '10.0.0.5'],
    [['-w', `${L}:TTP`, '-u', 'HTTP://10.0.0.5/'], '10.0.0.5'],
    [['-w', L, '-w', `${L}:W2`, '-u', 'http://10.0.0.5/W2/FUZZ', '-H', 'Host: FUZZ.lab'], '10.0.0.5'],
    [['-w', L, '-u', 'http://10.0.0.5/', '-H', 'host:FUZZ'], '10.0.0.5'],
    [['-w', `${L}:K`, '-u', 'http://10.0.0.5/', '-H', 'K: 10.0.0.9'], '10.0.0.5'],
    [['-w', `${L}:5`, '-u', 'http://10.0.0.5/x', '-u', 'http://10.0.0.5/'], '10.0.0.5'],
  ]) assert.equal(esito(['ffuf', ...a], target), 'rifiuto', JSON.stringify(a));
  for (const a of [['-w', L, '-u', 'http://10.0.0.5/FUZZ'], ['-w', `${L}:W1`, '-u', 'http://10.0.0.5/W1'],
    ['-w', `${L}:7`, '-u', 'http://10.0.0.5/a7'], ['-w', L, '-u', 'http://10.0.0.5/', '-H', 'X-Prova: FUZZ'],
    ['-w', L, '-u', 'http://10.0.0.5/FUZZ', '-H', 'Host: 10.0.0.5']]) {
    assert.equal(esito(['ffuf', ...a]), 'passa', JSON.stringify(a));
  }
});

// ---------------------------------------------------------------- 2. produzione: un solo sito per ambito
async function servizio() {
  const K = chiavi(); const txt = new Map();
  const s = SK.creaServizioKali({ funzioniCyberAccese: () => true, chiavi: K,
    risolviTxt: async (n) => { if (!txt.has(n)) throw new Error('ENOTFOUND'); return txt.get(n); }, scarica: async () => { throw new Error('no'); },
    registro: { registra: () => ({}) } });
  for (const d of ['blog.esempio.it', 'negozio.altro.com']) { const p = s.provaProprieta({ dominio: d }); txt.set(p.txt.nome, [[p.txt.valore]]); await s.controllaProva({ dominio: d, metodo: 'dns-txt' }); }
  return s;
}
const fin = () => ({ da: new Date(Date.now() - 1000).toISOString(), a: new Date(Date.now() + 86_400_000).toISOString() });

test('P1 produzione: due siti nello stesso ambito ⇒ rifiuto (anche col primo solo-visita); un sito col suo nome ⇒ attivo', async () => {
  for (const classe of ['attaccabile', 'solo-visita']) {
    const s = await servizio();
    await assert.rejects(s.attivaAmbito({ nome: 'x', bersagli: [{ host: 'blog.esempio.it', classe }, { host: 'negozio.altro.com', classe: 'attaccabile' }],
      porte: [443], ...fin(), produzione: true, confermaNome: 'blog.esempio.it' }), (e) => e.code === 'KALI_AMBITO_RIFIUTATO' && e.reason === 'produzione-un-solo-sito', classe);
    assert.equal(s.ambitoVerificato(), null, classe);
  }
  const s = await servizio();
  await s.attivaAmbito({ nome: 'x', bersagli: [{ host: 'negozio.altro.com', classe: 'attaccabile' }], porte: [443], ...fin(), produzione: true, confermaNome: 'negozio.altro.com' });
  assert.deepEqual(s.ambitoVerificato()?.perProxy?.host, ['negozio.altro.com']);
  const s2 = await servizio();
  await assert.rejects(s2.attivaAmbito({ nome: 'x', bersagli: [{ host: 'negozio.altro.com', classe: 'attaccabile' }], porte: [443], ...fin(), produzione: true, confermaNome: 'blog.esempio.it' }),
    { code: 'KALI_NOME_SITO_SBAGLIATO' });
});

test('P3 produzione non booleana («true» scritto come testo, 1, null, «false») ⇒ rifiuto chiaro, mai un ambito di prova', async () => {
  for (const produzione of ['true', 1, null, 'false', {}]) {
    const s = await servizio();
    await assert.rejects(s.attivaAmbito({ nome: 'x', bersagli: [{ host: 'blog.esempio.it', classe: 'attaccabile' }, { host: 'negozio.altro.com', classe: 'attaccabile' }],
      porte: [443], ...fin(), produzione, confermaNome: 'blog.esempio.it' }), (e) => e.code === 'KALI_AMBITO_RIFIUTATO' && e.reason === 'produzione-non-booleana', String(produzione));
    assert.equal(s.ambitoVerificato(), null, String(produzione));
  }
});

// ---------------------------------------------------------------- 3. registro: contatore obbligatorio, impronta, testimone in memoria
const contatoreDi = (percorso) => RK.percorsoContatoreKali(percorso);
const ancoraDi = (percorso) => RK.percorsoAncoraKali(percorso);

test('R1 contatore cancellato + ancora vecchia + coda tagliata (anche a 0 voci) ⇒ rotto, anche in un processo nuovo', (t) => {
  for (const voci of [2, 0]) {
    const { K, percorso, R } = nuovo(t);
    if (voci === 2) { R.registra(voce('a')); R.registra(voce('b')); }
    const ancora = readFileSync(ancoraDi(percorso)); const byte = existsSync(percorso) ? statSync(percorso).size : 0;
    R.registra(voce('nmap -A 10.9.9.9')); R.registra(voce('curl -d @/etc/passwd'));
    unlinkSync(contatoreDi(percorso)); writeFileSync(ancoraDi(percorso), ancora); truncateSync(percorso, byte);
    for (const memoria of [true, false]) {
      if (!memoria) RK.dimenticaTestimoniKali();
      const v = RK.verificaRegistroKaliSuDisco(percorso, K.chiavePubblica);
      assert.equal(v.ok, false, `${voci} voci, memoria ${memoria}`);
      assert.equal(codiceApertura(percorso, K), 'KALI_REGISTRO_PERSO', `${voci} voci, memoria ${memoria}`);
    }
  }
});

test('R2 solo il contatore cancellato ⇒ perso finché la persona non ricomincia; il gesto lascia una voce firmata', (t) => {
  const { K, percorso, R } = nuovo(t);
  R.registra(voce('a')); R.registra(voce('b'));
  unlinkSync(contatoreDi(percorso)); RK.dimenticaTestimoniKali();
  assert.equal(RK.verificaRegistroKaliSuDisco(percorso, K.chiavePubblica).errore?.motivo, 'contatore-assente');
  assert.equal(codiceApertura(percorso, K), 'KALI_REGISTRO_PERSO');
  assert.throws(() => R.registra(voce('dopo')), { code: 'KALI_REGISTRO_PERSO' });
  const R2 = RK.creaRegistroKali({ percorso, ...K, ricomincia: true });
  assert.equal(R2.voci, 3);
  const ultima = JSON.parse(readFileSync(percorso, 'utf8').trim().split('\n').at(-1));
  assert.equal(ultima.esito, 'ricominciato');
  assert.match(ultima.comando, /contatore perso, 2 voci/u);
  assert.equal(R2.verifica().ok, true);
  assert.equal(codiceApertura(percorso, K), 'aperto');
});

test('R3 i tre file rimessi indietro insieme mentre TALOS gira: il testimone in memoria li smentisce', (t) => {
  const { K, percorso, R } = nuovo(t);
  R.registra(voce('a'));
  const tre = [percorso, ancoraDi(percorso), contatoreDi(percorso)];
  const copie = tre.map((p) => readFileSync(p));
  R.registra(voce('nmap 10.9.9.9')); R.registra(voce('b'));
  tre.forEach((p, i) => writeFileSync(p, copie[i]));
  assert.equal(RK.verificaRegistroKaliSuDisco(percorso, K.chiavePubblica).ok, false);
  assert.equal(codiceApertura(percorso, K), 'KALI_REGISTRO_PERSO');
  assert.throws(() => R.registra(voce('dopo')), { code: 'KALI_REGISTRO_PERSO' });
});

test('R4 il contatore porta l’impronta dell’ultima voce: stesso numero, impronta diversa ⇒ rotto', (t) => {
  const { K, percorso, R } = nuovo(t);
  R.registra(voce('a')); R.registra(voce('b'));
  const c = JSON.parse(readFileSync(contatoreDi(percorso), 'utf8'));
  assert.match(c.ultimoHash, /^[0-9a-f]{64}$/u);
  writeFileSync(contatoreDi(percorso), JSON.stringify(RK.creaContatoreKali({ registro: c.registro, voci: c.voci, ultimoHash: 'f'.repeat(64) }, K)));
  RK.dimenticaTestimoniKali();
  assert.equal(RK.verificaRegistroKaliSuDisco(percorso, K.chiavePubblica).errore?.motivo, 'contatore-diverso');
  assert.equal(codiceApertura(percorso, K), 'KALI_REGISTRO_ROTTO');
});

test('R6 coda tagliata + ancora vecchia, contatore al suo posto, processo nuovo ⇒ coda-tagliata', (t) => {
  const { K, percorso, R } = nuovo(t);
  R.registra(voce('a'));
  const ancora = readFileSync(ancoraDi(percorso)); const byte = statSync(percorso).size;
  R.registra(voce('nmap -A 10.9.9.9'));
  writeFileSync(ancoraDi(percorso), ancora); truncateSync(percorso, byte);
  RK.dimenticaTestimoniKali();
  assert.equal(RK.verificaRegistroKaliSuDisco(percorso, K.chiavePubblica).errore?.motivo, 'coda-tagliata');
  assert.equal(codiceApertura(percorso, K), 'KALI_REGISTRO_PERSO');
});

test('R7 coda tagliata + ancora vecchia + contatore rifatto con un’altra chiave, processo nuovo ⇒ contatore-non-valido', (t) => {
  const { K, percorso, R } = nuovo(t);
  R.registra(voce('a'));
  const ancora = readFileSync(ancoraDi(percorso)); const byte = statSync(percorso).size; const vecchia = JSON.parse(ancora);
  R.registra(voce('nmap -A 10.9.9.9'));
  writeFileSync(ancoraDi(percorso), ancora); truncateSync(percorso, byte);
  writeFileSync(contatoreDi(percorso), JSON.stringify(RK.creaContatoreKali({ registro: vecchia.registro, voci: vecchia.voci, ultimoHash: vecchia.ultimoHash }, chiavi())));
  RK.dimenticaTestimoniKali();
  assert.equal(RK.verificaRegistroKaliSuDisco(percorso, K.chiavePubblica).errore?.motivo, 'contatore-non-valido');
  assert.notEqual(codiceApertura(percorso, K), 'aperto');
});

test('R8 contatore firmato ma di un altro registro (stesse voci, stessa impronta), processo nuovo ⇒ registro-scambiato', (t) => {
  const { K, percorso, R } = nuovo(t);
  R.registra(voce('a'));
  const a = JSON.parse(readFileSync(ancoraDi(percorso), 'utf8'));
  writeFileSync(contatoreDi(percorso), JSON.stringify(RK.creaContatoreKali({ registro: 'a'.repeat(32), voci: a.voci, ultimoHash: a.ultimoHash }, K)));
  RK.dimenticaTestimoniKali();
  assert.equal(RK.verificaRegistroKaliSuDisco(percorso, K.chiavePubblica).errore?.motivo, 'registro-scambiato');
  assert.notEqual(codiceApertura(percorso, K), 'aperto');
});

// Cura B4R5 (verifica B4R4, mutanti M9, M11, M12): il testimone in memoria, ogni riga di confrontaTestimone con la sua prova.
const treFile = (percorso) => [percorso, ancoraDi(percorso), contatoreDi(percorso)];
test('R9 i tre file indietro di UNA sola voce mentre TALOS gira ⇒ coda-tagliata (M9)', (t) => {
  const { K, percorso, R } = nuovo(t);
  R.registra(voce('a'));
  const copie = treFile(percorso).map((p) => readFileSync(p));
  R.registra(voce('nmap 10.9.9.9'));
  treFile(percorso).forEach((p, i) => writeFileSync(p, copie[i]));
  assert.equal(RK.verificaRegistroKaliSuDisco(percorso, K.chiavePubblica).errore?.motivo, 'coda-tagliata');
});

test('R10 stesso id, stesse voci, impronta diversa (un altro ramo) mentre TALOS gira ⇒ contatore-diverso (M11)', (t) => {
  const { K, percorso, R } = nuovo(t);
  R.registra(voce('a'));
  const base = treFile(percorso).map((p) => readFileSync(p));
  R.registra(voce('ramo c'));
  const ramo = treFile(percorso).map((p) => readFileSync(p));
  treFile(percorso).forEach((p, i) => writeFileSync(p, base[i]));
  RK.dimenticaTestimoniKali();
  const R2 = RK.creaRegistroKali({ percorso, ...K });
  R2.registra(voce('ramo b'));
  assert.equal(R2.verifica().ok, true);
  treFile(percorso).forEach((p, i) => writeFileSync(p, ramo[i]));
  assert.equal(RK.verificaRegistroKaliSuDisco(percorso, K.chiavePubblica).errore?.motivo, 'contatore-diverso');
  assert.equal(codiceApertura(percorso, K), 'KALI_REGISTRO_ROTTO');
});

test('R11 i tre file di un ALTRO registro (più voci) mentre TALOS gira ⇒ registro-scambiato (M12)', (t) => {
  const { K, percorso, R } = nuovo(t);
  R.registra(voce('a'));
  assert.equal(RK.verificaRegistroKaliSuDisco(percorso, K.chiavePubblica).ok, true);
  const altro = join(cartella(t), 'kali', 'registro.jsonl'); const RA = RK.creaRegistroKali({ percorso: altro, ...K });
  RA.registra(voce('x')); RA.registra(voce('y')); RA.registra(voce('z'));
  const da = treFile(altro).map((p) => readFileSync(p));
  treFile(percorso).forEach((p, i) => writeFileSync(p, da[i]));
  assert.equal(RK.verificaRegistroKaliSuDisco(percorso, K.chiavePubblica).errore?.motivo, 'registro-scambiato');
});

test('R5 arresto alla nascita fra contatore e ancora (0 voci): si riapre, niente da perdere', (t) => {
  const { K, percorso } = nuovo(t);
  unlinkSync(ancoraDi(percorso)); if (existsSync(percorso)) unlinkSync(percorso);
  RK.dimenticaTestimoniKali();
  assert.equal(codiceApertura(percorso, K), 'aperto');
  const R = RK.creaRegistroKali({ percorso, ...K });
  R.registra(voce('a'));
  assert.equal(R.verifica().ok, true);
});
