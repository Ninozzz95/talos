/*
 * Riga 117, B3 (16/12/2026; REV-B 3): la carta in chat per le skill del progetto «da approvare» (`components/fiducia-skill.js`).
 *   · SKILL-CARTA-01: la carta nomina le skill, il «Sì» le fida una per una (rotta della riga di Estensioni) e chiude con l'esito;
 *   · SKILL-CARTA-02: «Non ora» non scrive niente; un salvataggio che fallisce lascia la carta aperta con l'errore;
 *   · SKILL-CARTA-03: tetto di interruzioni: al massimo 1 carta per conversazione, 0 se sono tutte fidate, 0 su una cartella non
 *     fidata o con la sua domanda in sospeso, 0 sul telefono e durante il rigioco della storia;
 *   · SKILL-CARTA-04: testi in inglese e in italiano, singolare e plurale.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { documento, clic } from './aiuto-dom-blocchi.mjs';
import { impostaLingua } from '../../src/components/lingua.js';
import { creaCartaFiduciaSkill, creaDomandaSkill, skillDaApprovare } from '../../src/components/fiducia-skill.js';

const pausa = () => new Promise((r) => { setTimeout(r, 0); });
const DUE = [{ id: 'lint', name: 'lint-guide', fidato: false }, { id: 'ok', name: 'ok', fidato: true }, { id: 'docs', name: 'docs-style', fidato: false }];
const fidata = (sessionId) => ({ sessionId, cartellaNonFidata: false, pienoTrattenuto: false, fiduciaDaChiedere: false });

test('SKILL-CARTA-01: the card names the skills to approve, the yes trusts each of them and closes with the outcome', async () => {
  impostaLingua('en');
  const doc = documento();
  const salvate = [];
  const { scheda, risposta } = creaCartaFiduciaSkill(doc, { skills: skillDaApprovare({ skills: DUE }), salva: async (lista) => { salvate.push(lista.map((s) => s.id)); } });
  assert.equal(scheda.querySelector('.talos-badge').textContent, 'Trust 2 new skills in this project?');
  assert.match(scheda.textContent, /lint-guide, docs-style/u);
  assert.doesNotMatch(scheda.textContent, /\bok\b/u, 'a trusted skill is not asked again');
  assert.deepEqual(scheda.querySelectorAll('button').map((b) => b.textContent), ['Yes, trust these skills', 'Not now'], 'no «For this session»');
  assert.equal(scheda.querySelector('.talos-approval__foot-note').textContent, 'With Not now they stay to approve in Extensions');
  clic(scheda.querySelector('[data-fiducia-skill-si]'));
  assert.equal(await risposta, true);
  assert.deepEqual(salvate, [['lint', 'docs']]);
  assert.equal(scheda.querySelectorAll('button').length, 0, 'the card closes');
});

test('SKILL-CARTA-02: «Not now» saves nothing; a failed save keeps the card open with the error', async () => {
  impostaLingua('en');
  const doc = documento();
  let salvate = 0;
  const no = creaCartaFiduciaSkill(doc, { skills: [{ id: 'lint', name: 'lint-guide' }], salva: async () => { salvate += 1; } });
  clic(no.scheda.querySelector('[data-fiducia-skill-no]'));
  assert.equal(await no.risposta, false);
  assert.equal(salvate, 0);
  let prova = 0;
  const rotta = creaCartaFiduciaSkill(doc, { skills: [{ id: 'lint', name: 'lint-guide' }], salva: async () => { prova += 1; if (prova === 1) throw new Error('disk full'); } });
  clic(rotta.scheda.querySelector('[data-fiducia-skill-si]'));
  await pausa(); await pausa();
  assert.match(rotta.scheda.querySelector('[role="alert"]').textContent, /The skills were not trusted: disk full/u);
  assert.equal(rotta.scheda.querySelector('[data-fiducia-skill-si]').disabled, false, 'the buttons come back');
  clic(rotta.scheda.querySelector('[data-fiducia-skill-si]'));
  assert.equal(await rotta.risposta, true);
  assert.equal(rotta.scheda.querySelector('[role="alert"]'), null, 'the old error goes away');
});

test('SKILL-CARTA-03: at most one card per conversation, none when all are trusted, never before the folder is trusted', async () => {
  impostaLingua('en');
  const doc = documento();
  const messe = [];
  const letture = [];
  const elenchi = { a: DUE, b: [{ id: 'ok', name: 'ok', fidato: true }], c: DUE, d: DUE, e: DUE };
  const domanda = creaDomandaSkill({ document: doc, leggi: async (id) => { letture.push(id); return { skills: elenchi[id] }; }, salva: async () => {}, metti: (s) => messe.push(s) });
  /* ten typical tasks: three snapshots of the same chat, a chat with all skills trusted, an untrusted folder, a folder question
     still open, the phone, a replay, another chat, then the first chat again */
  assert.equal(await domanda.chiedi({ sessionId: 'a', fiducia: fidata('a') }), true);
  assert.equal(await domanda.chiedi({ sessionId: 'a', fiducia: fidata('a') }), false);
  assert.equal(await domanda.chiedi({ sessionId: 'a', fiducia: fidata('a') }), false);
  assert.equal(await domanda.chiedi({ sessionId: 'b', fiducia: fidata('b') }), false);
  assert.equal(await domanda.chiedi({ sessionId: 'c', fiducia: { ...fidata('c'), cartellaNonFidata: true } }), false);
  assert.equal(await domanda.chiedi({ sessionId: 'c', fiducia: { ...fidata('c'), fiduciaDaChiedere: true } }), false);
  assert.equal(await domanda.chiedi({ sessionId: 'c', fiducia: fidata('c'), cartaCartellaAperta: true }), false);
  assert.equal(await domanda.chiedi({ sessionId: 'd', fiducia: fidata('d'), telefono: true }), false);
  assert.equal(await domanda.chiedi({ sessionId: 'd', fiducia: fidata('d'), inRigiocata: () => true }), false);
  assert.equal(await domanda.chiedi({ sessionId: 'e', fiducia: fidata('x') }), false, 'a snapshot of another chat asks nothing');
  assert.equal(messe.length, 1, 'one card in ten tasks');
  assert.deepEqual(letture, ['a', 'b'], 'the list is read only when the card could be shown');
  /* the replay is over: the chat that was skipped is asked once */
  assert.equal(await domanda.chiedi({ sessionId: 'd', fiducia: fidata('d') }), true);
  assert.equal(await domanda.chiedi({ sessionId: 'd', fiducia: fidata('d') }), false);
  assert.equal(messe.length, 2);
});

test('SKILL-CARTA-03 bis: two snapshots in a row while the list is read make one card; a chat left meanwhile is asked later', async () => {
  impostaLingua('en');
  const doc = documento();
  const messe = [];
  let lasciata = true;
  const domanda = creaDomandaSkill({ document: doc, leggi: async () => ({ skills: DUE }), salva: async () => {}, metti: (s) => messe.push(s) });
  const [uno, due] = await Promise.all([domanda.chiedi({ sessionId: 'a', fiducia: fidata('a') }), domanda.chiedi({ sessionId: 'a', fiducia: fidata('a') })]);
  assert.deepEqual([uno, due], [true, false]);
  assert.equal(await domanda.chiedi({ sessionId: 'b', fiducia: fidata('b'), ancoraLei: () => !lasciata }), false);
  lasciata = false;
  assert.equal(await domanda.chiedi({ sessionId: 'b', fiducia: fidata('b'), ancoraLei: () => !lasciata }), true);
  assert.equal(messe.length, 2);
});

test('SKILL-CARTA-04: Italian and one skill', async () => {
  impostaLingua('it');
  const doc = documento();
  const { scheda } = creaCartaFiduciaSkill(doc, { skills: [{ id: 'lint', name: 'lint-guide' }], salva: async () => {} });
  assert.equal(scheda.querySelector('.talos-badge').textContent, 'Ti fidi della skill nuova di questo progetto?');
  assert.deepEqual(scheda.querySelectorAll('button').map((b) => b.textContent), ['Sì, mi fido di questa skill', 'Non ora']);
  assert.equal(scheda.querySelector('.talos-approval__foot-note').textContent, 'Con Non ora resta da approvare in Estensioni');
  assert.match(scheda.querySelector('.talos-approval__why').textContent, /Una skill porta istruzioni e script che il modello segue/u);
  impostaLingua('en');
  assert.deepEqual(skillDaApprovare(null), []);
  assert.deepEqual(skillDaApprovare({ skills: [{ id: 'x', fidato: false }, { id: 1, fidato: false }, null] }).map((s) => s.id), ['x']);
});

/* Giro di cura 3 (giudice 16/12, R2): la carta mostra il testo che andrà al modello, apribile, col taglio detto; il sì vale per
   le impronte mostrate e un file cambiato fra la carta e il clic chiude la carta senza fiducia e ne apre una nuova. */
const CON_TESTO = [
  { id: 'lint', name: 'lint-guide', description: 'Lint rules', percorso: '.agents/skills/lint', fidato: false, impronta: 'a'.repeat(64), testo: 'Use tabs.\n', testoTotale: 10, strumentiChiesti: 'Bash(git:*), Read' },
  { id: 'mp', name: 'means-plan', description: 'Plan', fidato: false, impronta: 'b'.repeat(64), testo: 'x'.repeat(8), testoTotale: 20000, copreIntegrata: true },
];

test('SKILL-CARTA-05: each skill opens to the exact text the model gets, with the cut, the tools it asks for and a built-in it replaces', async () => {
  impostaLingua('en');
  const doc = documento();
  const salvate = [];
  const { scheda, risposta } = creaCartaFiduciaSkill(doc, { skills: CON_TESTO, salva: async (lista) => { salvate.push(...lista.map((s) => [s.id, s.impronta])); } });
  const aperture = scheda.querySelectorAll('details.talos-system-note__tecnico');
  assert.equal(aperture.length, 2, 'one openable row per skill');
  assert.equal(aperture[0].querySelector('summary').textContent, 'lint-guide · .agents/skills/lint');
  assert.equal(aperture[0].querySelector('pre.talos-approval__codice').textContent, 'Lint rules\n\nUse tabs.\n');
  assert.match(aperture[0].textContent, /It asks for these tools: Bash\(git:\*\), Read\. TALOS does not apply this list/u);
  assert.doesNotMatch(aperture[0].textContent, /characters/u, 'a whole text says no cut');
  assert.match(aperture[1].textContent, /Characters shown: the first 8 of 20000\./u);
  assert.match(aperture[1].textContent, /same name as a built-in skill \(means-plan\)/u);
  clic(scheda.querySelector('[data-fiducia-skill-si]'));
  assert.equal(await risposta, true);
  assert.deepEqual(salvate, [['lint', 'a'.repeat(64)], ['mp', 'b'.repeat(64)]], 'the yes carries the hashes shown');
  impostaLingua('it');
  const it = creaCartaFiduciaSkill(doc, { skills: CON_TESTO, salva: async () => {} }).scheda;
  assert.match(it.textContent, /Caratteri mostrati: i primi 8 su 20000\./u);
  assert.match(it.textContent, /Chiede questi strumenti: Bash\(git:\*\), Read/u);
  assert.match(it.textContent, /stesso nome di una skill di TALOS \(means-plan\)/u);
  impostaLingua('en');
});

test('SKILL-CARTA-06: a skill changed after the card was shown closes it without trust and a new card asks again', async () => {
  impostaLingua('en');
  const doc = documento();
  const messe = [];
  let letture = 0;
  let prova = 0;
  const domanda = creaDomandaSkill({ document: doc,
    leggi: async () => { letture += 1; return { skills: CON_TESTO }; },
    salva: async () => { prova += 1; if (prova === 1) throw Object.assign(new Error('changed'), { code: 'SKILL_CHANGED' }); },
    metti: (s) => messe.push(s) });
  assert.equal(await domanda.chiedi({ sessionId: 'a', fiducia: fidata('a') }), true);
  clic(messe[0].querySelector('[data-fiducia-skill-si]'));
  for (let i = 0; i < 6; i += 1) await pausa();
  assert.equal(messe[0].querySelectorAll('button').length, 0, 'the old card closes');
  assert.match(messe[0].textContent, /changed on disk after this card was shown, so nothing was trusted/u);
  assert.equal(letture, 2, 'the list is read again');
  assert.equal(messe.length, 2, 'a new card shows what is there now');
});
