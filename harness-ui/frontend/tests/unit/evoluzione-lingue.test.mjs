import assert from 'node:assert/strict';
import test from 'node:test';
import evoluzione from '../../src/i18n/testi/evoluzione.js';
import { TESTI } from '../../src/i18n/testi/index.js';

const chiavi = Object.keys(evoluzione.it).sort();
const segnaposto = (testo) => (testo.match(/\{\w+\}/gu) ?? []).sort();

test('LINGUE-R3 · cataloghi di Evolution e TALOS identici e limitati a italiano e inglese', () => {
  for (const cataloghi of [evoluzione, TESTI]) assert.deepEqual(Object.keys(cataloghi).sort(), ['en','it'])
  for (const voci of Object.values(evoluzione)) {
    assert.equal(voci['appearance.icon.server'], 'Server')
    assert.equal(voci['card.tokensOne'], '{n} token')
  }
})

for (const lingua of ['it', 'en']) {
  test('LINGUE-R2 · Evoluzione in ' + lingua + ' ha tutte le chiavi e gli stessi segnaposto', () => {
    const testi = evoluzione[lingua];
    assert.ok(testi, 'Manca il dizionario ' + lingua);
    assert.ok(chiavi.includes('activate'));
    assert.deepEqual(Object.keys(testi).sort(), chiavi);
    for (const chiave of chiavi) {
      const testo = testi[chiave];
      const id = lingua + ' · evoluzione.' + chiave;
      assert.equal(typeof testo, 'string', id);
      assert.ok(testo.trim(), id);
      assert.deepEqual(segnaposto(testo), segnaposto(evoluzione.it[chiave]), id);
      assert.doesNotMatch(testo.replace(/\{\w+\}/gu, ''), /[{}]/u, id);
    }
  });
}

import { impostaLingua, linguaCorrenteDiT, t } from '../../src/components/lingua.js'
test('LINGUE-RUNTIME-R2 accesso a entrambi i cataloghi, riserva e interpolazione', prova => {
  const prima = linguaCorrenteDiT()
  prova.after(() => impostaLingua(prima))
  assert.equal(impostaLingua('zz'), 'it')
  for (const [lingua,voci] of Object.entries(evoluzione)) {
    assert.equal(impostaLingua(lingua),lingua)
    assert.equal(t('evoluzione.versions.number',{versione:9}),voci['versions.number'].replace('{versione}','9'))
    assert.notEqual(t('modello.sidebar.toolWorkshop'),'modello.sidebar.toolWorkshop')
  }
})
