/*
 * Riga 8 del registro (PC 0.2.7): il caricamento a pezzi dal compositore. Server finto in memoria con la stessa forma del vero
 * (POST apre, PUT con Content-Range, HEAD con Upload-Offset, 409 con l offset vero, 201 alla fine).
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { annullaCaricamento, caricaAPezzi, misureDelChip } from '../../src/components/allegati-grandi.js';
import { scartoDelFile, eImmagineVisiva } from '../../src/components/allegati.js';

const MiB = 1024 * 1024;
const fileFinto = (byte, name = 'video.bin') => new Blob([new Uint8Array(byte)]).slice(0, byte, 'application/octet-stream');

function serverFinto({ stacchi = [] } = {}) {
  const s = { offset: 0, totale: 0, chiamate: [], cancellato: false, put: 0 };
  s.fetch = async (url, { method, headers = {}, body } = {}) => {
    s.chiamate.push(method);
    if (method === 'POST') { s.totale = JSON.parse(body).bytes; return new Response(JSON.stringify({ ok: true, data: { caricamentoId: 'c'.repeat(24), offset: 0, pezzo: 8 * MiB } }), { status: 201 }); }
    if (method === 'HEAD') return new Response(null, { status: 200, headers: { 'Upload-Offset': String(s.offset) } });
    if (method === 'DELETE') { s.cancellato = true; return new Response(JSON.stringify({ ok: true, data: {} })); }
    s.put += 1;
    const [, a, b, n] = /bytes (\d+)-(\d+)\/(\d+)/u.exec(headers['Content-Range']).map(Number);
    if (a !== s.offset) return new Response(JSON.stringify({ ok: false, error: { code: 'UPLOAD_OFFSET_MISMATCH' } }), { status: 409, headers: { 'Upload-Offset': String(s.offset) } });
    assert.equal(body.size, b - a + 1);
    assert.ok(body.size <= 8 * MiB, 'mai più di un pezzo');
    if (stacchi.includes(s.put)) { s.offset += Math.floor(body.size / 2); throw new TypeError('Failed to fetch'); }
    s.offset = b + 1;
    if (s.offset === n) return new Response(JSON.stringify({ ok: true, data: { tipo: 'file', nome: 'video.bin', percorso: `attachments/${'c'.repeat(24)}/video.bin`, bytes: n, allegatoId: 'c'.repeat(24) } }), { status: 201 });
    return new Response(JSON.stringify({ ok: true, data: { offset: s.offset } }), { status: 200, headers: { 'Upload-Offset': String(s.offset) } });
  };
  return s;
}
const api = (p) => p;

test('PEZZI-01: 20 MiB salgono in tre pezzi in ordine; il progresso cresce fino al 100%', async () => {
  const srv = serverFinto();
  const stato = {};
  const passi = [];
  const ricevuta = await caricaAPezzi({ file: fileFinto(20 * MiB), stato, api, fetchFn: srv.fetch, onProgresso: (s) => passi.push(misureDelChip(s).percento) });
  assert.equal(ricevuta.bytes, 20 * MiB);
  assert.deepEqual(srv.chiamate, ['POST', 'PUT', 'PUT', 'PUT']);
  assert.deepEqual(passi, [40, 80, 100]);
  assert.equal(stato.fase, 'fatto');
});

test('PEZZI-02: uno stacco a metà pezzo riprende dall offset del server (HEAD), senza rimandare i byte arrivati', async () => {
  const srv = serverFinto({ stacchi: [2] });
  const stato = {};
  const ricevuta = await caricaAPezzi({ file: fileFinto(20 * MiB), stato, api, fetchFn: srv.fetch, attendi: async () => {} });
  assert.equal(ricevuta.bytes, 20 * MiB);
  assert.deepEqual(srv.chiamate, ['POST', 'PUT', 'PUT', 'HEAD', 'PUT'], 'da 12 MiB un pezzo da 8 MiB finisce il file');
});

test('PEZZI-03: dopo cinque stacchi il chip resta in errore; Riprova con lo stesso stato riparte dall offset, senza riaprire', async () => {
  const srv = serverFinto({ stacchi: [2, 3, 4, 5, 6, 7] });
  const stato = {};
  await assert.rejects(caricaAPezzi({ file: fileFinto(20 * MiB), stato, api, fetchFn: srv.fetch, attendi: async () => {} }), (e) => e.rete === true);
  assert.equal(stato.fase, 'errore');
  const prima = srv.chiamate.filter((m) => m === 'POST').length;
  const ricevuta = await caricaAPezzi({ file: fileFinto(20 * MiB), stato, api, fetchFn: srv.fetch, attendi: async () => {} });
  assert.equal(ricevuta.bytes, 20 * MiB);
  assert.equal(srv.chiamate.filter((m) => m === 'POST').length, prima, 'Riprova non apre un caricamento nuovo');
});

test('PEZZI-04: un 409 riallinea all offset vero; Annulla manda DELETE e dimentica il caricamento', async () => {
  const srv = serverFinto();
  const stato = { caricamentoId: 'c'.repeat(24), inviati: 0 };
  srv.offset = 8 * MiB;
  srv.totale = 9 * MiB;
  const ricevuta = await caricaAPezzi({ file: fileFinto(9 * MiB), stato, api, fetchFn: srv.fetch });
  assert.equal(ricevuta.bytes, 9 * MiB);
  assert.deepEqual(srv.chiamate, ['PUT', 'PUT']);
  const altro = { caricamentoId: 'd'.repeat(24) };
  await annullaCaricamento({ stato: altro, api, fetchFn: srv.fetch });
  assert.equal(srv.cancellato, true);
  assert.equal(altro.caricamentoId, null);
});

test('PEZZI-05: misure del chip e scarto dal posto unico (256 MiB passa, un byte oltre no)', () => {
  assert.deepEqual(misureDelChip({ inviati: 64 * MiB, totale: 256 * MiB }), { percento: 25, mbInviati: 64, mbTotali: 256 });
  assert.equal(misureDelChip({}).percento, 0);
  assert.equal(scartoDelFile({ name: 'a.bin', size: 256 * MiB, type: '' }), null);
  assert.notEqual(scartoDelFile({ name: 'a.bin', size: 256 * MiB + 1, type: '' }), null);
  assert.equal(eImmagineVisiva({ name: 'foto.png', size: 1000, type: 'image/png' }), true);
  assert.equal(eImmagineVisiva({ name: 'enorme.png', size: 6 * MiB, type: 'image/png' }), false, 'un immagine grande sale come file');
});
