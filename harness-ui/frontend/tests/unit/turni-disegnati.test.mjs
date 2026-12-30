/* Apertura a freddo delle chat lunghe (21/12/2026), lotto 2: i turni si segnano con tutte le letture prima e tutte le
   scritture dopo, e sotto il velo del ripristino non si lavora affatto. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { segnaTurniDisegnati, SEGNO_DISEGNATO } from '../../src/components/turni-disegnati.js';

function banco({ velata = false, turni = 0 } = {}) {
  const passi = []; const fotogrammi = []; const classi = new Set(velata ? ['is-restoring'] : []);
  let osservatore = null;
  const turno = (nome, { riquadro = true } = {}) => {
    const segni = new Set();
    return { nome, nodeType: 1, isConnected: true, riquadro, classList: { contains: (c) => c === 'talos-turn' },
      hasAttribute: (a) => segni.has(a),
      setAttribute(a) { passi.push(`scrive ${nome}`); segni.add(a); },
      getClientRects() { passi.push(`legge ${nome}`); return this.riquadro ? [{}] : []; } };
  };
  const conversazione = { classList: { contains: (c) => classi.has(c) },
    children: Array.from({ length: turni }, (_, i) => turno(`t${i}`)) };
  const finestra = {
    requestAnimationFrame: (cb) => fotogrammi.push(cb),
    MutationObserver: class {
      constructor(cb) { this.cb = cb; osservatore = this; }
      observe(_nodo, opzioni) { this.opzioni = opzioni; }
      disconnect() { this.cb = () => {}; }
    },
  };
  const ferma = segnaTurniDisegnati(conversazione, finestra);
  const monta = (...nuovi) => { conversazione.children.push(...nuovi);
    osservatore.cb([{ type: 'childList', addedNodes: nuovi }]); };
  const velo = (su) => { const oldValue = [...classi].join(' '); if (su) classi.add('is-restoring'); else classi.delete('is-restoring');
    if (osservatore.opzioni.attributeOldValue) osservatore.cb([{ type: 'attributes', attributeName: 'class', oldValue, addedNodes: [] }]); };
  const fotogramma = () => { for (const cb of fotogrammi.splice(0)) cb(); };
  const segnati = () => conversazione.children.filter(t => t.hasAttribute(SEGNO_DISEGNATO)).map(t => t.nome);
  return { passi, fotogrammi, conversazione, turno, monta, velo, fotogramma, segnati, ferma };
}

test('TURNI-01 prima tutte le letture, poi tutte le scritture', () => {
  const h = banco({ turni: 4 });
  h.fotogramma(); h.fotogramma();
  assert.deepEqual(h.passi, ['legge t0', 'legge t1', 'legge t2', 'legge t3', 'scrive t0', 'scrive t1', 'scrive t2', 'scrive t3']);
  assert.deepEqual(h.segnati(), ['t0', 't1', 't2', 't3']);
});

test('TURNI-02 sotto il velo nessun fotogramma e nessuna lettura; caduto il velo si segna tutto cio che e montato', () => {
  const h = banco({ velata: true, turni: 1 });
  for (let i = 0; i < 50; i += 1) h.monta(h.turno(`storia${i}`));
  h.conversazione.children.splice(0, 40); // la finestra della rigiocata smonta i piu vecchi
  assert.equal(h.fotogrammi.length, 0, 'nessun lavoro mentre la storia arriva');
  h.fotogramma(); h.fotogramma();
  assert.deepEqual(h.passi, []);
  h.velo(false);
  h.fotogramma();
  assert.deepEqual(h.segnati(), [], 'il primo fotogramma visibile DISEGNA: segnare qui ricorderebbe la stima, non l altezza vera');
  h.fotogramma();
  assert.equal(h.segnati().length, 11);
  assert.equal(h.passi.filter(p => p.startsWith('legge')).length, 11, 'i turni smontati sotto il velo non costano niente');
});

test('TURNI-03 cambio di chat fra la richiesta e il segno: sotto il velo nuovo non si segna, dopo si', () => {
  const h = banco({ turni: 2 });
  h.fotogramma();
  h.velo(true);
  h.conversazione.children.splice(0, 2, h.turno('nuovo'));
  h.fotogramma();
  assert.deepEqual(h.passi, [], 'il giro in volo si annulla');
  h.velo(false);
  h.fotogramma(); assert.deepEqual(h.segnati(), []);
  h.fotogramma(); assert.deepEqual(h.segnati(), ['nuovo']);
});

test('TURNI-04 velo su e giu mentre un giro e in volo: il segno aspetta comunque un disegno intero dopo la scoperta', () => {
  const h = banco({ turni: 1 });
  h.fotogramma();
  h.velo(true);
  h.conversazione.children.splice(0, 1, h.turno('nuovo'));
  h.velo(false);
  h.fotogramma();
  assert.deepEqual(h.segnati(), [], 'il fotogramma del giro vecchio non vale per i turni nuovi');
  h.fotogramma();
  assert.deepEqual(h.segnati(), ['nuovo']);
});

test('TURNI-05 un turno senza riquadro aspetta il giro dopo, e chi smette smette', () => {
  const h = banco();
  const nascosto = h.turno('nascosto', { riquadro: false });
  h.monta(nascosto); h.fotogramma(); h.fotogramma();
  assert.deepEqual(h.segnati(), []);
  nascosto.riquadro = true;
  h.monta(h.turno('altro')); h.fotogramma(); h.fotogramma();
  assert.deepEqual(h.segnati(), ['nascosto', 'altro']);
  h.monta(h.turno('tardi')); h.ferma(); h.fotogramma(); h.fotogramma();
  assert.deepEqual(h.segnati(), ['nascosto', 'altro']);
});
