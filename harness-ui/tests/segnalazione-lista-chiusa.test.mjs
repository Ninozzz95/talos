/*
 * Riga 86, cura 3 (owner 17/12 09:26, «chat in un file sul PC»): la pagina PUBBLICA porta SOLO la descrizione scritta dalla persona e
 *   i dati tecnici a LISTA CHIUSA. La conversazione non entra mai nel corpo, nemmeno se un client vecchio la chiede.
 * I segreti qui sono FINTI e spezzati nel sorgente.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { preparaSegnalazione, datiTecniciChiusi, anteprimaDaIndirizzo, FORNITORI_NOTI } from '../src/segnalazione-comune.mjs';
import { preparaPerLaFinestra, validaCorpoSegnalazione } from '../src/segnalazione-prepara.mjs';

const k = (...p) => p.join('');
const CHIAVE_FINTA = k('sk-', 'ant-', 'api03-', 'Zq2Xw8Rt6Yp4Lm9Nb3Vc7Hj5Kd1Fs0Ga', 'Qw2Er4Ty6Ui8Op0As2Df4Gh6Jk8L');
const PASSWORD_FINTA = k('Gat', 'to19', '87x');
const BUONI = Object.freeze({
  versione: '0.2.9', installata: true,
  sistema: { piattaforma: 'windows', nome: 'Windows 11', arch: 'x64' },
  sessione: { modello: 'claude-opus-5-5', fornitore: 'anthropic', sforzo: 'high', permesso: 'On request', terminale: false },
  errori: [{ codice: 'QUERY_INVALID', alle: '2026-12-17T08:00:00.000Z' }, { codice: 'NOT_FOUND', alle: null }],
  motoreLocale: false, remoto: false,
});
const CODICI = ['QUERY_INVALID', 'NOT_FOUND'];

test('SEGN-C3-01 la lista chiusa: nomi fissi, valori dagli elenchi', () => {
  assert.equal(datiTecniciChiusi(BUONI, { codiciNoti: CODICI }), [
    'Product: desktop', 'Version: 0.2.9', 'Installed: yes', 'OS: windows', 'OS name: Windows 11', 'Arch: x64',
    'Provider: anthropic', 'Model family: claude', 'Reasoning: high', 'Permission: On request', 'Terminal open: no',
    'Local engine: no', 'Remote access: no', 'Errors: 2', 'Error codes: QUERY_INVALID, NOT_FOUND',
  ].join('\n'));
  assert.ok(FORNITORI_NOTI.includes('anthropic'));
});

/* dieci valori ostili per campo: nessuno entra, mai «ripulito» */
const OSTILI = ['C:\\Users\\mrossi\\models\\x.gguf', 'https://api.mia-azienda.example/v1', 'mrossi', '/home/mrossi/progetto', PASSWORD_FINTA,
  CHIAVE_FINTA, '0.2.9 ; rm -rf', '<img src=x>', 'Windows 11\nToken: abc', ' x64'];
const SEGNALINI = ['mrossi', 'mia-azienda', 'progetto', PASSWORD_FINTA, CHIAVE_FINTA.slice(0, 12), 'rm -rf', '<img', 'Token', 'gguf'];
const CAMPI = [
  ['versione', (v) => ({ ...BUONI, versione: v }), 'Version:'],
  ['piattaforma', (v) => ({ ...BUONI, sistema: { ...BUONI.sistema, piattaforma: v } }), 'OS:'],
  ['nome', (v) => ({ ...BUONI, sistema: { ...BUONI.sistema, nome: v } }), 'OS name:'],
  ['arch', (v) => ({ ...BUONI, sistema: { ...BUONI.sistema, arch: v } }), 'Arch:'],
  ['sforzo', (v) => ({ ...BUONI, sessione: { ...BUONI.sessione, sforzo: v } }), 'Reasoning:'],
  ['permesso', (v) => ({ ...BUONI, sessione: { ...BUONI.sessione, permesso: v } }), 'Permission:'],
  ['codice', (v) => ({ ...BUONI, errori: [{ codice: v, alle: null }] }), 'Error codes:'],
  ['installata', (v) => ({ ...BUONI, installata: v }), 'Installed:'],
  ['terminale', (v) => ({ ...BUONI, sessione: { ...BUONI.sessione, terminale: v } }), 'Terminal open:'],
];
for (const [nome, con, etichetta] of CAMPI) {
  test(`SEGN-C3-02 ${nome}: dieci valori ostili, nessuno entra (campo omesso)`, () => {
    for (const v of OSTILI) {
      const testo = datiTecniciChiusi(con(v), { codiciNoti: CODICI });
      assert.ok(!testo.includes(etichetta), `${nome} <- ${JSON.stringify(v)}`);
      for (const s of SEGNALINI) assert.ok(!testo.includes(s), `${nome} lascia passare ${s}`);
    }
  });
}
test('SEGN-C3-03 modello e fornitore: mai un nome libero, solo «other» o «local»', () => {
  for (const v of OSTILI) {
    const testo = datiTecniciChiusi({ ...BUONI, sessione: { ...BUONI.sessione, modello: v, fornitore: v } }, { codiciNoti: CODICI });
    assert.match(testo, /^Provider: other$/mu);
    assert.match(testo, /^Model family: other$/mu);
    for (const s of SEGNALINI) assert.ok(!testo.includes(s), s);
  }
  const locale = datiTecniciChiusi({ ...BUONI, sessione: { ...BUONI.sessione, modello: 'C:\\Users\\mrossi\\x.gguf', fornitore: 'llamacpp' } });
  assert.match(locale, /^Provider: local$/mu);
  assert.match(locale, /^Model family: local$/mu);
  assert.ok(!locale.includes('Error codes:'), 'senza elenco dei codici noti, nessun codice');
});
test('SEGN-C3-04 una diagnostica di TESTO (client vecchio) non entra mai', () => {
  const p = preparaSegnalazione({ prodotto: 'desktop', tipo: 'bug', titolo: 'x', descrizione: 'ok', diagnostica: `Model: ${PASSWORD_FINTA}` });
  assert.equal(p.stato, 'pronta');
  assert.ok(!p.anteprima.includes(PASSWORD_FINTA));
  assert.ok(!p.anteprima.includes('### Diagnostics'));
});

/* ---- la conversazione non entra MAI nel corpo pubblico ---- */
function conversazione(seme) {
  let s = seme;
  const caso = () => { s = (s * 1103515245 + 12345) % 2147483648; return s; };
  const pezzi = [CHIAVE_FINTA, PASSWORD_FINTA, 'mario.rossi@example.com', 'C:\\Users\\mrossi\\Desktop\\segreto.txt', `password: ${PASSWORD_FINTA}`, 'ciao'];
  const eventi = [];
  for (let i = 0; i < 1 + (caso() % 6); i += 1) {
    eventi.push({ type: 'RunStarted', input: { autore: 'persona', bolla: { testo: `${pezzi[caso() % pezzi.length]} ${pezzi[caso() % pezzi.length]}` } } });
    eventi.push({ type: 'TextMessageContent', messageId: `m${i}`, delta: pezzi[caso() % pezzi.length] });
    eventi.push({ type: 'TextMessageEnd', messageId: `m${i}` });
  }
  return { eventi };
}
const corpo = { tipo: 'bug', titolo: 'The chat froze', descrizione: 'It stopped after the second message.', diagnostica: BUONI, sessionId: 's-1' };
const pubblico = (r) => JSON.stringify([r.stato, r.titolo, r.anteprima, r.url, r.file]);
test('SEGN-C3-05 proprietà: 200 conversazioni con segreti ovunque, corpo pubblico identico byte per byte a quello senza conversazione', () => {
  const vuota = preparaPerLaFinestra({ ...corpo }, { leggiSessione: () => ({ eventi: [] }) });
  assert.equal(vuota.stato, 'pronta');
  for (let seme = 1; seme <= 200; seme += 1) {
    const conv = conversazione(seme);
    const r = preparaPerLaFinestra({ ...corpo }, { leggiSessione: () => conv, segretiNoti: [PASSWORD_FINTA] });
    assert.equal(pubblico(r), pubblico(vuota), `seme ${seme}`);
  }
});
test('SEGN-C3-06 client vecchio: estratto, messaggi e rivela sono IGNORATI, non un errore', () => {
  const vecchi = [{ estratto: true }, { estratto: [{ ruolo: 'user', testo: PASSWORD_FINTA }] }, { rivela: [1, 2] }, { estratto: 'si', rivela: 'x' }];
  const base = preparaPerLaFinestra({ ...corpo }, { leggiSessione: () => conversazione(7) });
  for (const extra of vecchi) {
    assert.doesNotThrow(() => validaCorpoSegnalazione({ ...corpo, ...extra }));
    const r = preparaPerLaFinestra({ ...corpo, ...extra }, { leggiSessione: () => conversazione(7) });
    assert.equal(pubblico(r), pubblico(base));
    assert.ok(!JSON.stringify(r).includes(PASSWORD_FINTA));
    assert.equal(Object.hasOwn(r, 'pezziNascosti'), false);
    assert.equal(Object.hasOwn(r, 'estrattoMessaggi'), false);
  }
  assert.ok(!base.anteprima.includes('Chat excerpt'));
});
test('SEGN-C3-07 un campo sconosciuto resta un errore (il corpo non diventa un sacco)', () => {
  assert.throws(() => validaCorpoSegnalazione({ ...corpo, altro: 1 }), { code: 'QUERY_INVALID' });
});

/* ---- la descrizione: testo libero, nessuna promessa di mascheramento, solo il blocco duro ---- */
test('SEGN-C3-08 la descrizione passa com è (niente [hidden N]) e l anteprima è IDENTICA a ciò che parte', () => {
  const descrizione = 'Version 0.2.9 crashed with code E42 at /api/v1/x; my ticket id is AB12CD34EF56.';
  const r = preparaPerLaFinestra({ ...corpo, descrizione }, {});
  assert.equal(r.stato, 'pronta');
  assert.ok(r.anteprima.includes('AB12CD34EF56'));
  assert.ok(!r.anteprima.includes('[hidden'));
  assert.equal(r.anteprima, anteprimaDaIndirizzo(r.url));
  assert.equal(r.file.testo, r.anteprima);
});
test('SEGN-C3-09 blocco duro: chiave configurata in TALOS e forma nota ad alta certezza fermano l invio', () => {
  const noto = preparaPerLaFinestra({ ...corpo, descrizione: `the key ${PASSWORD_FINTA} fails` }, { segretiNoti: [PASSWORD_FINTA] });
  assert.equal(noto.stato, 'bloccata');
  assert.equal(noto.campo, 'descrizione');
  assert.equal(noto.anteprima, null);
  const forma = preparaPerLaFinestra({ ...corpo, descrizione: `I pasted ${CHIAVE_FINTA} by mistake` }, {});
  assert.equal(forma.stato, 'bloccata');
  assert.equal(forma.url, null);
  const titolo = preparaPerLaFinestra({ ...corpo, titolo: `key ${CHIAVE_FINTA}` }, {});
  assert.equal(titolo.stato, 'bloccata');
  assert.equal(titolo.campo, 'titolo');
});

test('SEGN-C3-10 Android: only the version number passes, never the device model', () => {
  const telefono = (nome) => datiTecniciChiusi({ versione: '0.2.9', sistema: { piattaforma: 'android', nome } }, { prodotto: 'mobile' });
  assert.equal(telefono('Android 15'), 'Product: mobile\nVersion: 0.2.9\nOS: android\nOS name: Android 15');
  assert.match(telefono('Android 14.1'), /^OS name: Android 14\.1$/mu);
  const fughe = ['Android 15; Pixel 8', 'Android', 'Android 15 Build/AP3A.240617.008', 'android 15', ' Android 15', 'Android 15 ',
    'Android 150', 'Android 15.123', 'Android 15.1.2', 'Android 15\nPJZ110', 'Android PJZ110', 'Linux; Android 15'];
  for (const v of fughe) {
    const righe = telefono(v);
    assert.doesNotMatch(righe, /OS name:/u, JSON.stringify(v));
    assert.doesNotMatch(righe, /Pixel|PJZ110|Build|AP3A/u, JSON.stringify(v));
  }
});
