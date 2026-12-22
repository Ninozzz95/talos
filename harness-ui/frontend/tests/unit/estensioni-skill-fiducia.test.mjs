/*
 * Riga 117, lotto L2 (giudice 16/12 21:03): il pulsante «Fida» delle skill in Estensioni (estensioni.js, `datiEstensione` e la
 * riga). Una skill di progetto non fidata dice «Da fidare», porta la frase del server e il pulsante; una fidata no; un backend
 * più vecchio, che non manda `fidato`, non fa comparire un pulsante che non saprebbe servire. Senza browser.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { datiEstensione, creaExtensionRow } from '../../src/components/estensioni.js';
import { t } from '../../src/components/lingua.js';
import { documento } from './aiuto-dom-blocchi.mjs';

const BASE = { id: 'rilascio', name: 'Rilascio', description: 'Pubblica una versione.' };
const NON_FIDATA = { ...BASE, fidato: false, motivo: 'contenuto-cambiato', frase: 'This skill has changed since you trusted it. Check it before trusting it again.', fraseChiave: 'server.skill.trust.contentChanged' };

test('EXT-SKILL-01: una skill non fidata è «da fidare», ha il pulsante e la frase, mai il motivo tecnico', () => {
  const d = datiEstensione('skills', NON_FIDATA);
  assert.equal(d.stato, t('modelli.extensions.needsTrust'));
  assert.equal(d.fidabile, true, 'il pulsante della fiducia compare');
  assert.equal(typeof d.frase, 'string');
  assert.ok(d.frase.length > 0, 'la frase del server arriva alla scheda');
  assert.equal(JSON.stringify(d).includes('contenuto-cambiato'), false, 'il motivo tecnico non entra nei dati');
});

test('EXT-SKILL-02 AL CONTRARIO: una skill fidata è «disponibile» e non ha il pulsante', () => {
  const d = datiEstensione('skills', { ...BASE, fidato: true });
  assert.equal(d.stato, t('modelli.extensions.available'));
  assert.equal(d.fidabile, false);
  assert.equal(d.frase, null);
});

test('EXT-SKILL-03 AL CONTRARIO: un backend senza `fidato` non fa comparire il pulsante', () => {
  const d = datiEstensione('skills', BASE);
  assert.equal(d.stato, t('modelli.extensions.available'));
  assert.equal(d.fidabile, false);
});

test('EXT-SKILL-04: nella riga la skill non fidata porta il distintivo d avviso, la fidata no', () => {
  const doc = documento();
  const badge = (riga) => riga.querySelectorAll('.talos-badge')[0];
  const nonFidata = creaExtensionRow('skills', NON_FIDATA, { document: doc });
  const fidata = creaExtensionRow('skills', { ...BASE, fidato: true }, { document: doc });
  assert.equal(badge(nonFidata).classList.contains('talos-badge--warning'), true);
  assert.equal(badge(nonFidata).textContent, t('modelli.extensions.needsTrust'));
  assert.equal(badge(fidata).classList.contains('talos-badge--warning'), false);
  assert.equal(nonFidata.dataset.extId, 'rilascio');
});

test('EXT-SKILL-05 (REV-B 2, 16/12): la scheda della skill dice da quale cartella viene; un backend senza percorso non aggiunge la riga', () => {
  const d = datiEstensione('skills', { ...NON_FIDATA, percorso: '.agents/skills/rilascio' });
  assert.deepEqual(d.righe.at(-1), [t('modelli.extensions.skillFolder'), '.agents/skills/rilascio']);
  assert.notEqual(t('modelli.extensions.skillFolder'), 'modelli.extensions.skillFolder', 'la chiave esiste');
  assert.equal(datiEstensione('skills', BASE).righe.some(([k]) => k === t('modelli.extensions.skillFolder')), false);
});
