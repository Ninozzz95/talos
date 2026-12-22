/*
 * Riga 86, cura 1, pezzo 2: la finestra «Segnala un problema» del PC non costruisce più l indirizzo. Il server (`preparaSulServer`,
 *   qui la sua logica vera `preparaPerLaFinestra` con una chiave configurata finta) prepara tutto; la finestra mostra ESATTAMENTE il
 *   testo restituito, apre SOLO l indirizzo restituito, copia e salva lo stesso testo; mentre prepara non invia; server muto ⇒ niente.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { impostaLingua } from '../../src/components/lingua.js';
import { documento, clic } from './aiuto-dom-blocchi.mjs';
import { creaSegnalaProblema } from '../../src/components/segnala-problema.js';
import { preparaPerLaFinestra } from '../../../src/segnalazione-prepara.mjs';
import { anteprimaDaIndirizzo } from '../../../src/segnalazione-comune.mjs';
import TESTI_SEGNALA from '../../src/i18n/testi/segnala.js';

const CHIAVE = 'Pizza-Margherita-2026'; // forma qualunque: la finestra da sola non la riconosce
const pausa = () => new Promise((r) => setTimeout(r, 0));

function finestra({ preparaSulServer, offline = false, messaggi = [] } = {}) {
  const doc = documento();
  const aperti = []; const copiati = []; const salvati = []; const ingressi = []; const risposte = [];
  const server = preparaSulServer ?? (async (ingresso) => {
    ingressi.push(ingresso);
    const eventi = messaggi.map((m, i) => (m.ruolo === 'user' ? { type: 'RunStarted', input: { consegna: m.testo, autore: 'persona' } }
      : { type: 'TextMessageContent', messageId: `m${i}`, delta: m.testo }));
    const r = preparaPerLaFinestra(ingresso, { segretiNoti: [CHIAVE], offline, leggiSessione: (id) => (id === 's1' ? { eventi } : null) });
    risposte.push(r);
    return r;
  });
  const f = creaSegnalaProblema({
    leggiDiagnostica: async () => ({ versione: '0.2.8' }),
    apriIndirizzo: (u) => aperti.push(u),
    copia: async (x) => { copiati.push(x); },
    salvaFile: (nome, testo) => salvati.push({ nome, testo }),
    ...(preparaSulServer === null ? {} : { preparaSulServer: server }),
    document: doc,
  });
  const q = (sel) => doc.body.querySelector(sel);
  const scrivi = async (sel, testo) => { const c = q(sel); c.value = testo; c.dispatchEvent(new Event('input')); await pausa(); };
  return { doc, f, q, scrivi, aperti, copiati, salvati, ingressi, risposte };
}

test('SEGN-P2-F1 la chiave configurata scritta nella descrizione blocca (cura 3: nessun mascheramento): niente apertura né copia, e lo dice', async () => {
  impostaLingua('it');
  const w = finestra();
  await w.f.apri({});
  await pausa();
  await w.scrivi('[data-segnala-titolo]', 'Errore del fornitore');
  await w.scrivi('[data-segnala-descrizione]', `la mia chiave è ${CHIAVE}`);
  const ultima = w.risposte.at(-1);
  assert.equal(w.ingressi.at(-1).descrizione, `la mia chiave è ${CHIAVE}`, 'la descrizione va al server');
  assert.equal(ultima.stato, 'bloccata');
  assert.ok(!w.q('[data-segnala-anteprima]').textContent.includes(CHIAVE), 'l anteprima non mostra un corpo che non parte');
  clic(w.q('[data-segnala-apri]'));
  clic(w.q('[data-segnala-copia]'));
  await pausa();
  assert.deepEqual(w.aperti, [], 'niente apertura');
  assert.deepEqual(w.copiati, [], 'niente copia');
  assert.match(w.q('.talos-segnala__esito').textContent, /sembra una chiave/u);
});

test('SEGN-P2-F2 server che non risponde o assente: niente apertura né copia, e lo dice (IT e EN)', async () => {
  for (const [lingua, frase] of [['it', 'Non riesco a preparare la segnalazione'], ['en', 'The report could not be prepared']]) {
    impostaLingua(lingua);
    for (const preparaSulServer of [async () => { throw new Error('rete'); }, null, async () => ({})]) {
      const w = finestra({ preparaSulServer });
      await w.f.apri({});
      await w.scrivi('[data-segnala-titolo]', 'Errore');
      clic(w.q('[data-segnala-apri]'));
      clic(w.q('[data-segnala-copia]'));
      await pausa();
      assert.deepEqual(w.aperti, [], 'niente apertura');
      assert.deepEqual(w.copiati, [], 'niente copia');
      assert.ok(w.q('.talos-segnala__esito').textContent.startsWith(frase), w.q('.talos-segnala__esito').textContent);
    }
  }
  impostaLingua('it');
});

test('SEGN-P2-F3 mentre il server prepara non si invia; la risposta di campi già cambiati non vale', async () => {
  impostaLingua('it');
  const attese = [];
  const w = finestra({ preparaSulServer: (ingresso) => new Promise((ok) => attese.push({ ingresso, ok })) });
  await w.f.apri({});
  await w.scrivi('[data-segnala-titolo]', 'Primo');
  clic(w.q('[data-segnala-apri]'));
  assert.deepEqual(w.aperti, []);
  assert.equal(w.q('.talos-segnala__esito').textContent, 'Preparo la segnalazione…');
  assert.equal(w.q('[data-segnala-apri]').disabled, true);
  const vecchia = attese.find((a) => a.ingresso.titolo === 'Primo');
  await w.scrivi('[data-segnala-titolo]', 'Secondo');
  vecchia.ok(preparaPerLaFinestra(vecchia.ingresso, {}));
  await pausa();
  clic(w.q('[data-segnala-apri]'));
  assert.deepEqual(w.aperti, [], 'la risposta del titolo vecchio non apre');
  const nuova = attese.at(-1);
  const r = preparaPerLaFinestra(nuova.ingresso, {});
  nuova.ok(r);
  await pausa();
  clic(w.q('[data-segnala-apri]'));
  assert.deepEqual(w.aperti, [r.url]);
  await w.scrivi('[data-segnala-titolo]', 'Terzo');
  clic(w.q('[data-segnala-apri]'));
  assert.deepEqual(w.aperti, [r.url], 'il testo già preparato non vale dopo una modifica');
});

test('SEGN-P2-F4 TALOS_OFFLINE: nessuna apertura, il file si salva, la copia resta; la frase lo dice (IT e EN)', async () => {
  for (const [lingua, frase] of [['it', 'TALOS è fuori linea'], ['en', 'TALOS is offline']]) {
    impostaLingua(lingua);
    const w = finestra({ offline: true });
    await w.f.apri({});
    await w.scrivi('[data-segnala-titolo]', 'Fuori linea');
    const r = w.risposte.at(-1);
    assert.equal(r.stato, 'fuori-linea');
    clic(w.q('[data-segnala-apri]'));
    assert.deepEqual(w.aperti, [], 'fuori linea non apre');
    assert.deepEqual(w.salvati, [{ nome: r.file.nome, testo: r.file.testo }]);
    assert.ok(w.q('.talos-segnala__esito').textContent.startsWith(frase));
    assert.ok(w.q('.talos-segnala__taglio').textContent.startsWith(frase), 'avviso prima di premere');
    clic(w.q('[data-segnala-copia]'));
    await pausa();
    assert.deepEqual(w.copiati, [r.file.testo]);
  }
  impostaLingua('it');
});

/*
 * Riga 86, cura 3 (owner 17/12): niente estratto né «mostra». La pagina porta solo la lista chiusa e la descrizione; l anteprima
 *   completa è byte per byte il corpo dell indirizzo che parte; la chat va in un file locale solo al clic, la finestra ne mostra il percorso.
 */
test('SEGN-C3-F5 anteprima completa identica al corpo inviato; la finestra non manda mai sessione né estratto', async () => {
  for (const lingua of ['it', 'en']) {
    impostaLingua(lingua);
    const w = finestra({ messaggi: [{ ruolo: 'user', testo: 'messaggio della chat che non deve uscire' }, { ruolo: 'assistant', testo: 'risposta privata' }] });
    await w.f.apri({ sessionId: 's1' });
    await w.scrivi('[data-segnala-titolo]', 'La chat si blocca');
    await w.scrivi('[data-segnala-descrizione]', 'si blocca dopo il secondo messaggio àèì «virgolette» & = ? # %');
    const r = w.risposte.at(-1);
    assert.equal(r.stato, 'pronta');
    const vista = w.q('[data-segnala-anteprima]');
    assert.equal(vista.hidden, false, 'l anteprima è sempre visibile');
    assert.equal(vista.textContent, anteprimaDaIndirizzo(r.url), 'anteprima === corpo dell indirizzo, byte per byte');
    assert.equal(Buffer.compare(Buffer.from(vista.textContent, 'utf8'), Buffer.from(anteprimaDaIndirizzo(r.url), 'utf8')), 0);
    for (const ing of w.ingressi) assert.deepEqual(Object.keys(ing).sort(), ['descrizione', 'diagnostica', 'tipo', 'titolo'], 'mai estratto, rivela né sessione');
    assert.ok(!vista.textContent.includes('messaggio della chat') && !r.url.includes('risposta'), 'la chat non entra nella pagina');
    assert.equal(w.q('[data-segnala-estratto]'), null, 'niente casella dell estratto');
    assert.equal(w.q('[data-segnala-nascosti]'), null, 'niente elenco dei nascosti');
    assert.equal(w.q('[data-segnala-mostra]'), null, 'niente «mostra»');
    clic(w.q('[data-segnala-apri]'));
    assert.deepEqual(w.aperti, [r.url]);
  }
  impostaLingua('it');
});

test('SEGN-C3-F6 l avviso «sarà pubblica» sta sopra la descrizione (IT e EN); nessuna frase promette di nascondere i segreti', async () => {
  for (const [lingua, frase] of [['it', 'Questa pagina sarà pubblica: non scrivere password, chiavi o dati personali'], ['en', 'This page will be public: do not write passwords, keys or personal data']]) {
    impostaLingua(lingua);
    const w = finestra();
    await w.f.apri({});
    const avviso = w.q('[data-segnala-pubblica]');
    assert.ok(avviso && avviso.textContent.startsWith(frase), avviso?.textContent);
    const area = w.q('[data-segnala-descrizione]');
    assert.equal(avviso.parentNode, area.parentNode);
    const figli = [...(avviso.parentNode.children ?? avviso.parentNode.childNodes)];
    assert.equal(figli.indexOf(avviso) + 1, figli.indexOf(area), 'subito sopra la descrizione');
    const tutto = w.doc.body.textContent;
    assert.doesNotMatch(tutto, /nascost|mascher|\bhid(den|e)?\b|mask/iu, 'nessuna promessa di nascondere');
  }
  for (const lingua of ['it', 'en']) {
    for (const [k, v] of Object.entries(TESTI_SEGNALA[lingua])) {
      assert.doesNotMatch(v, /nascost|mascher|\bhid(den|e)?\b|mask|automaticamente|automatically/iu, `${lingua}.${k}`);
    }
  }
  impostaLingua('it');
});

test('SEGN-C3-F7 «Salva la conversazione in un file»: solo con la sessione, chiama il server al clic, mostra il percorso da copiare', async () => {
  impostaLingua('it');
  const chiamate = [];
  const PERCORSO = 'C:\\dati\\TALOS\\store\\segnalazioni\\talos-conversazione-2026-12-17-095501.md';
  const conServizio = (salvaConversazione) => {
    const w = finestra();
    const f = creaSegnalaProblema({ leggiDiagnostica: async () => ({}), apriIndirizzo: () => {}, copia: async (x) => { w.copiati.push(x); },
      preparaSulServer: async (i) => { w.ingressi.push(i); return preparaPerLaFinestra(i, {}); }, salvaConversazione, document: w.doc });
    return { ...w, f };
  };
  const senza = conServizio(async (sid) => { chiamate.push(sid); return { percorso: PERCORSO }; });
  await senza.f.apri({});
  assert.equal(senza.q('[data-segnala-conversazione]').hidden, true, 'senza sessione il pulsante non c è');
  const w = conServizio(async (sid) => { chiamate.push(sid); return { percorso: PERCORSO, troncata: true, messaggi: 3, totali: 9 }; });
  await w.f.apri({ sessionId: 's1' });
  await pausa();
  assert.equal(chiamate.length, 0, 'aprire la finestra non salva niente');
  const blocco = w.q('[data-segnala-conversazione]');
  assert.equal(blocco.hidden, false);
  const bottone = w.q('[data-segnala-salva-conversazione]');
  assert.equal(bottone.textContent, 'Salva la conversazione in un file');
  clic(bottone);
  await pausa(); await pausa();
  assert.deepEqual(chiamate, ['s1'], 'un clic, una chiamata, con la sessione corrente');
  const campo = w.q('[data-segnala-percorso]');
  assert.equal(campo.hidden, false);
  assert.equal(campo.readOnly, true);
  assert.equal(campo.value, PERCORSO);
  assert.ok(blocco.textContent.includes('solo i messaggi più recenti: 3 su 9'), 'il taglio si dice');
  clic(w.q('[data-segnala-copia-percorso]'));
  await pausa();
  assert.deepEqual(w.copiati, [PERCORSO]);
  for (const ing of w.ingressi) assert.ok(!JSON.stringify(ing).includes('segnalazioni'), 'il percorso non entra nella pagina');
  const rotto = conServizio(async () => { throw new Error('500'); });
  await rotto.f.apri({ sessionId: 's1' });
  clic(rotto.q('[data-segnala-salva-conversazione]'));
  await pausa(); await pausa();
  assert.equal(rotto.q('[data-segnala-percorso]').hidden, true);
  assert.ok(rotto.q('[data-segnala-conversazione]').textContent.includes('Non riesco a salvare la conversazione'));
});
