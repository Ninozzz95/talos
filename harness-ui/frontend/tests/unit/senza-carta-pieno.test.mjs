import assert from 'node:assert/strict';
import test from 'node:test';
import { leggiAvvisoSenzaCarta, creaAvvisoSenzaCarta } from '../../src/components/senza-carta-pieno.js';
import { impostaLingua } from '../../src/components/lingua.js';

/* Owner 20/12/2026: in Full access remote control, the QR, device folders and deep research start without a card; the chat keeps a
 * notice with the opposite action, shown only while that action still undoes something. */
const FINE = ' Full access: done without asking the person.';
const ID = 'abcdef0123456789';
const APERTA = { cartellaId: 'cart-1', nome: 'app', percorso: 'C:\\lavoro (2)\\app' };
function finto(tag, doc) {
  const n = { tag, figli: [], dataset: {}, attributi: {}, textContent: '', className: '', hidden: false, disabled: false, clic: [],
    setAttribute: (k, v) => { n.attributi[k] = v; }, append: (...x) => n.figli.push(...x), addEventListener: (_, f) => n.clic.push(f), ownerDocument: doc };
  return n;
}
const doc = { createElement: (tag) => finto(tag, doc) };
const testi = (b) => b.figli.map((f) => f.textContent).filter(Boolean);
const bottone = (b) => b.figli.find((f) => f.tag === 'button');
function api(su = {}) {
  const s = { acceso: true, disponibile: true, sceltaFatta: true, cartelle: [APERTA], ricerca: 'running', fatti: [], ...su };
  return { s,
    stato: async () => ({ acceso: s.acceso, disponibile: s.disponibile, sceltaFatta: s.sceltaFatta, telefoni: [{ id: ID, nome: 'Pixel' }, { id: 'abcdef99', nome: 'Vecchio', revocatoAlle: 1 }] }),
    imposta: async (x) => { if (s.guasto) throw Object.assign(new Error('x'), { messaggio: 'Non va' }); s.fatti.push(['imposta', x]); s.acceso = x.acceso; },
    cartelle: async (id) => { assert.equal(id, ID); return s.cartelle; },
    togliCartella: async (...x) => { s.fatti.push(['togli', ...x]); s.cartelle = []; },
    ricerca: async () => ({ stato: s.ricerca }), fermaRicerca: async (id) => { s.fatti.push(['ferma', id]); s.ricerca = 'paused'; } };
}
const monta = async (avviso, a) => { const x = creaAvvisoSenzaCarta(doc, avviso, a); await x.pronto; return x.blocco; };
const preme = async (b) => { for (const f of bottone(b).clic) await f(); };
const CONSENTI = `Allowed "Pixel \\"9\\"" (id abcdef01) to work in "app" (${APERTA.percorso}): from the device, it can read there.${FINE}`;
const SBLOCCA = `Unblocked "app" (${APERTA.percorso}) for "Pixel" (id abcdef01): it can reach it again.${FINE}`;

test('SCP-01: only a result done without asking becomes a notice', () => {
  assert.equal(leggiAvvisoSenzaCarta('remote_control', 'Remote control is on: the paired devices can reach this computer.'), null, 'the card was there');
  assert.equal(leggiAvvisoSenzaCarta('remote_phone_revoke', `Disconnected "Pixel" (id abcdef01).${FINE}`), null, 'it has its own block');
  assert.equal(leggiAvvisoSenzaCarta('research_start', `x${FINE}`), null);
  assert.deepEqual(leggiAvvisoSenzaCarta('remote_phone_pair', `Remote control is now on. The pairing QR code is now on the screen.${FINE}`), { tipo: 'qr', acceso: true });
  assert.deepEqual(leggiAvvisoSenzaCarta('remote_phone_folder_allow', CONSENTI), { tipo: 'cartella', dispositivo: 'Pixel "9"', id: 'abcdef01', cartella: 'app', percorso: APERTA.percorso });
  assert.equal(leggiAvvisoSenzaCarta('remote_phone_folder_unblock', SBLOCCA), null, 'unblocking always asks: no notice');
});

test('SCP-02: remote control on and off, each with the gesture that really undoes it', async () => {
  impostaLingua('it');
  const a = api();
  const b = await monta(leggiAvvisoSenzaCarta('remote_control', `Remote control is on: ok.${FINE}`), a);
  assert.equal(testi(b)[0], 'Controllo remoto acceso'); assert.equal(bottone(b).textContent, 'Spegni'); assert.equal(bottone(b).hidden, false);
  await preme(b);
  assert.deepEqual(a.s.fatti, [['imposta', { acceso: false }]]); assert.equal(bottone(b).hidden, true); assert.ok(testi(b).includes('Controllo remoto spento.'));
  const spento = leggiAvvisoSenzaCarta('remote_control', `Remote control is off. ok.${FINE}`);
  assert.equal(bottone(await monta(spento, a)).hidden, false);
  assert.equal(bottone(await monta(spento, api({ acceso: false, sceltaFatta: false }))).hidden, true, 'no relay chosen: only the person can turn it on');
});

test('SCP-03: the QR notice never pretends to undo: a button only when it also turned remote control on', async () => {
  impostaLingua('it');
  assert.equal(bottone(await monta({ tipo: 'qr', acceso: false }, api())), undefined);
  const b = await monta({ tipo: 'qr', acceso: true }, api());
  assert.equal(bottone(b).textContent, 'Spegni'); assert.match(testi(b).join(' '), /6 cifre lo confermi sempre tu/u);
});

test('SCP-04: folder opened: take it back; already taken back: no button; failure: the button stays', async () => {
  impostaLingua('it');
  const a = api(); const avviso = leggiAvvisoSenzaCarta('remote_phone_folder_allow', CONSENTI);
  const b = await monta(avviso, a);
  assert.equal(testi(b)[0], 'Cartella «app» aperta a «Pixel "9"»'); assert.ok(testi(b).includes(APERTA.percorso));
  await preme(b);
  assert.deepEqual(a.s.fatti, [['togli', ID, 'cart-1']]);
  assert.equal(bottone(await monta(avviso, a)).hidden, true);
  const g = await monta({ tipo: 'acceso' }, api({ guasto: true }));
  await preme(g);
  assert.ok(testi(g).includes('Non va')); assert.equal(bottone(g).hidden, false); assert.equal(bottone(g).disabled, false);
});

test('SCP-05: a folder whose name has invisible characters: the button is there and takes back that folder, not its twin', async () => {
  const vera = { ...APERTA, cartellaId: 'cart-9', percorso: APERTA.percorso.replace('app', 'a\u200Bpp') };
  const avviso = leggiAvvisoSenzaCarta('remote_phone_folder_allow', CONSENTI.replace(FINE, ` Folder id: cart-9.${FINE}`));
  assert.equal(avviso.cartellaId, 'cart-9');
  const a = api({ cartelle: [APERTA, vera] });
  const b = await monta(avviso, a);
  assert.equal(bottone(b).hidden, false);
  await preme(b);
  assert.deepEqual(a.s.fatti, [['togli', ID, 'cart-9']]);
  assert.equal(bottone(await monta(avviso, api({ cartelle: [APERTA] }))).hidden, true, 'only the twin is left');
});

test('SCP-06: research: question, price or «not known», and a Stop that stops; finished: no button', async () => {
  impostaLingua('it');
  const unasked = { research: { id: 'ric-1', question: 'Chi vince?', costKey: 'server.approval.research.quick', costParams: { ricerche: 3, pagine: 10, token: 100, minuti: 2 }, priced: false } };
  const avviso = leggiAvvisoSenzaCarta('research_start', '', unasked); const a = api();
  const b = await monta(avviso, a);
  assert.match(testi(b).join(' | '), /Chi vince\? \| .*pagine ~10.* \| Prezzo non noto\./u);
  await preme(b); assert.deepEqual(a.s.fatti, [['ferma', 'ric-1']]);
  assert.equal(bottone(await monta(avviso, api({ ricerca: 'done' }))).hidden, true);
  const caro = await monta({ ...avviso, costKey: 'server.approval.research.quickPriced', costParams: { ...avviso.costParams, dollari: '$0.12' }, priced: true }, api());
  assert.match(testi(caro).join(' '), /\$0\.12/u); assert.doesNotMatch(testi(caro).join(' '), /Prezzo non noto/u);
});

test('SCP-07: it finished between the drawing and the click: nothing is done and it says so', async () => {
  impostaLingua('en');
  const a = api(); const b = await monta({ tipo: 'ricerca', id: 'r', question: 'q' }, a);
  a.s.ricerca = 'done'; await preme(b);
  assert.deepEqual(a.s.fatti, []); assert.ok(testi(b).includes('There is nothing left to undo.'));
  impostaLingua('it');
});
