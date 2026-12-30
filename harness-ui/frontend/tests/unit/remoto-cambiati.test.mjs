import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { testoErroreServer } from '../../src/components/errori.js';
import { impostaLingua } from '../../src/components/lingua.js';
import { fraseDellaVoce } from '../../src/components/notifiche.js';
import { disegnaTelefoni } from '../../src/components/remoto.js';

/* 22/12/2026, riga 132: la scelta «tienili o toglili» sul PC e le frasi degli avvisi dell'accesso da remoto, nelle due lingue. */
function documento() {
  const crea = () => {
    const n = { dataset: {}, figli: [], ascolti: {}, textContent: '', classList: { add() {} } };
    n.append = (...x) => { n.figli.push(...x); };
    n.replaceChildren = (...x) => { n.figli = x; };
    n.addEventListener = (tipo, fn) => { n.ascolti[tipo] = fn; };
    return n;
  };
  return { createElement: crea };
}

test('REMOTO-CAMBIATI-1: il PC dice in testa QUALI dati sono cambiati, con telefoni e cartelle, e chiede tienili o toglili; senza, niente', async () => {
  try {
    for (const [lingua, corpo, chiusi, soloTogliere, scelte] of [['it', /cambiati fuori da TALOS/, /nessuno può collegarsi/, /puoi solo togliere/, ['Tienili', 'Toglili']], ['en', /changed outside TALOS/, /nobody can connect/, /can only remove/, ['Keep them', 'Remove them']]]) {
      await impostaLingua(lingua);
      const doc = documento(); const contenitore = doc.createElement('div'); const scelto = [];
      const disegna = (cambiati) => {
        disegnaTelefoni(contenitore, { telefoni: [], cambiati }, { document: doc, lingua, onCambiati: (...x) => scelto.push(x) });
        const blocco = contenitore.figli[0]; assert.equal(blocco.dataset.remotoCambiati, '');
        return { righe: blocco.figli[0].figli.map((r) => r.textContent), pulsanti: blocco.figli.slice(1) };
      };
      const tutto = disegna({ visto: 'segno', tieni: true, chiusi: true, impostazioni: true, consensi: [{ percorso: 'C:\\lavoro', dispositivo: 'Pad' }], bloccate: [], tolte: [{ percorso: 'C:\\tolta', dispositivo: 'Pixel' }], tolteIgnote: true,
        telefoni: [{ nome: 'Pad', codice: 'abcd1234', collegatoAlle: Date.UTC(2026, 9, 17, 12) }, { nome: null, codice: 'ffff0000', collegatoAlle: null }] });
      assert.match(tutto.righe[0], corpo);
      assert.match(tutto.righe.find((r) => r.startsWith('Pad')), /^Pad · abcd1234 · .*17/);
      assert.ok(tutto.righe.some((r) => / · ffff0000$/.test(r)), 'senza nome resta il codice, senza data niente data');
      assert.ok(tutto.righe.includes('C:\\tolta · Pixel'), 'i blocchi tolti si vedono, col dispositivo');
      assert.ok(tutto.righe.includes('C:\\lavoro · Pad') &&tutto.righe.includes('—') && tutto.righe.some((r) => chiusi.test(r)), JSON.stringify(tutto.righe));
      assert.ok(tutto.righe.every((r) => !r.includes('remoto.')), 'ogni frase ha il suo testo');
      assert.deepEqual(tutto.pulsanti.map((b) => b.textContent), scelte);
      for (const b of tutto.pulsanti) b.ascolti.click();
      assert.deepEqual(scelto, [[true, 'segno'], [false, 'segno']]);
      const cartelle = disegna({ visto: 's', tieni: true, chiusi: false, impostazioni: false, telefoni: null, consensi: [{ percorso: 'D:\\foto', dispositivo: 'Pad' }], bloccate: null, tolte: [], tolteIgnote: false });
      assert.equal(cartelle.righe.length, 4, 'solo le cartelle consentite, e che «Toglili» toglie anche i telefoni non mostrati');
      assert.match(cartelle.righe[3], lingua === 'it' ? /toglie anche tutti i telefoni/ : /also removes every phone/); assert.ok(!tutto.righe.includes(cartelle.righe[3]), 'coi telefoni mostrati non serve');
      assert.ok(tutto.righe.some((r) => (lingua === 'it' ? /spegni e riaccendi le notifiche su ogni telefono\.$/ : /turn notifications off and on again on each phone\.$/).test(r)));
      assert.ok(!cartelle.righe.some((r) => chiusi.test(r)), 'i telefoni si collegano ancora: non si dice il contrario');
      const rotto = disegna({ visto: 's', tieni: false, chiusi: true, impostazioni: false, telefoni: [], consensi: null, bloccate: null });
      assert.ok(rotto.righe.some((r) => chiusi.test(r)) && !rotto.righe.some((r) => /notific/iu.test(r)), 'senza «Tienili» non si parla di chi li tiene');
      assert.ok(rotto.righe.some((r) => soloTogliere.test(r))); assert.deepEqual(rotto.pulsanti.map((b) => b.textContent), scelte.slice(1));
      disegnaTelefoni(contenitore, { telefoni: [], cambiati: null }, { document: doc, lingua });
      assert.ok(contenitore.figli.every((n) => n.dataset.remotoCambiati === undefined));
    }
  } finally { await impostaLingua('it'); }
});

test('REMOTO-CAMBIATI-3: una revoca che non riesce lo dice alla persona, con la frase del suo codice, e l\'elenco si aggiorna lo stesso', async () => {
  const app = readFileSync(new URL('../../src/legacy/app.js', import.meta.url), 'utf8').replaceAll('\r', '');
  const onRevoca = /^\s*onRevoca: (async \(id\) => \{.*\}),$/mu.exec(app)[1]; const erroreRemoto = /^\s*(function erroreRemoto\(e\) \{.*\})$/mu.exec(app)[1];
  try {
    for (const [lingua, frasi] of [
      ['it', { REMOTE_FILES_NOT_PROTECTED: /salvata, ma TALOS non ha potuto aggiornare la protezione/, REMOTE_DEVICES_CHANGED_AGAIN: /^(?!.*(?:ancora|di nuovo)).*scegli nelle Impostazioni di questo computer/, REMOTE_FILE_UNREADABLE: /non si può cambiare: niente è stato salvato/, REMOTE_FILE_PARTLY_SAVED: /^(?!.*niente).*non si può cambiare/ }],
      ['en', { REMOTE_FILES_NOT_PROTECTED: /saved, but TALOS could not update the protection/, REMOTE_DEVICES_CHANGED_AGAIN: /^(?!.*again).*choose in Settings on this computer/, REMOTE_FILE_UNREADABLE: /or changed: nothing was saved/, REMOTE_FILE_PARTLY_SAVED: /^(?!.*nothing).*or changed/ }]]) {
      await impostaLingua(lingua);
      for (const [code, frase] of Object.entries(frasi)) {
        const detti = []; let aggiornato = 0;
        const revoca = new Function('apiCentrale', 'toast', 'tr', 'testoErroreServer', 'aggiornaRemoto', `${erroreRemoto}; return ${onRevoca};`)(
          () => ({ post: async () => { throw Object.assign(new Error(''), { problem: { code } }); } }), (...x) => detti.push(x), (k) => k, testoErroreServer, () => { aggiornato += 1; });
        await revoca('telefono-01');
        assert.equal(detti.length, 1, code); assert.match(detti[0][1], frase); assert.equal(aggiornato, 1);
      }
    }
  } finally { await impostaLingua('it'); }
});

test('REMOTO-CAMBIATI-2:ogni avviso del remoto ha la sua frase, coi nomi come dato; un\'azione sconosciuta resta generica', async () => {
  try {
    for (const lingua of ['it', 'en']) {
      await impostaLingua(lingua);
      const voce = (azione) => fraseDellaVoce({ fatto: 'remoto', azione, cosa: { tipo: 'impostazioni', id: 'remoto', nome: '' }, dato: { genere: 'testo', valore: 'Pad' } });
      const generica = voce('mai-vista').frase;
      const frasi = ['changed', 'settings', 'start', 'adopted', 'new'].map((a) => { const v = voce(a); assert.equal(v.dato.valore, 'Pad'); return v.frase; });
      assert.equal(new Set([...frasi, generica]).size, 6, JSON.stringify(frasi));
      assert.ok(frasi.every((f) => !f.includes('remoto.notice')), JSON.stringify(frasi));
    }
  } finally { await impostaLingua('it'); }
});
