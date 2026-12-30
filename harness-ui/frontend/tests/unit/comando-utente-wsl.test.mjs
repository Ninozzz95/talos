/*
 * Riga 9 dell'owner (19/12/2026, «Tasto Crea utente»): il nome proposto ripulito per Linux, il comando senza segnaposto e uguale
 * a quello che il server apre, e il ricontrollo automatico (al ritorno sulla finestra, ogni 5 s, al massimo 2 minuti).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { nomeLinuxProposto, nomeLinuxValido, comandoCreaUtente, avviaRicontrolloAutomatico, NOME_DI_RISERVA } from '../../src/components/comando-utente-wsl.js';
import { scriptCreaUtente, argomentiWslCreaUtente, NOME_UTENTE_LINUX } from '../../../src/crea-utente-wsl.mjs';

test('R9-N1: il nome di Windows ripulito per Linux: maiuscole, accenti, spazi, caratteri strani', () => {
  assert.equal(nomeLinuxProposto('Giovanni'), 'giovanni');
  assert.equal(nomeLinuxProposto('Niccolò Rossi'), 'niccolo-rossi');
  assert.equal(nomeLinuxProposto('ann.bianchi'), 'ann-bianchi');
  assert.equal(nomeLinuxProposto('a;b$(rm -rf)`c`'), 'abrm--rfc');
  assert.equal(nomeLinuxProposto('9lives'), 'lives', 'mai una cifra in testa');
  assert.equal(nomeLinuxProposto('_svc'), '_svc');
});

test('R9-N2: vuoto, solo simboli, root e troppo lungo', () => {
  assert.equal(nomeLinuxProposto(''), NOME_DI_RISERVA);
  assert.equal(nomeLinuxProposto(null), NOME_DI_RISERVA);
  assert.equal(nomeLinuxProposto('???'), NOME_DI_RISERVA);
  assert.equal(nomeLinuxProposto('123'), NOME_DI_RISERVA);
  assert.equal(nomeLinuxProposto('Root'), NOME_DI_RISERVA, 'mai root');
  const lungo = nomeLinuxProposto('a'.repeat(40));
  assert.equal(lungo.length, 32);
  assert.equal(nomeLinuxProposto(`${'b'.repeat(31)}-x`).length <= 32, true);
  assert.equal(nomeLinuxProposto(`${'c'.repeat(31)} zz`), 'c'.repeat(31), 'niente trattino in coda dopo il taglio');
  for (const nome of ['giovanni', 'niccolo-rossi', NOME_DI_RISERVA, lungo]) assert.equal(nomeLinuxValido(nome) && NOME_UTENTE_LINUX.test(nome), true, nome);
  for (const nome of ['', 'Mario', '1a', 'a;b', 'a$(x)', 'root', 'a'.repeat(33)]) assert.equal(nomeLinuxValido(nome), false, nome);
});

test('R9-C1: il comando non ha segnaposti ed è lo stesso script che il server apre', () => {
  const comando = comandoCreaUtente('Ubuntu', 'giovanni');
  assert.equal(comando, 'wsl -d Ubuntu -u root --exec sh -c "adduser giovanni && usermod -aG sudo giovanni"');
  assert.doesNotMatch(comando, /<nome>|<name>/u);
  assert.ok(comando.endsWith(`"${scriptCreaUtente('giovanni')}"`), 'scrittore e lettore nella stessa prova');
  assert.deepEqual(argomentiWslCreaUtente('Ubuntu', 'giovanni').slice(0, 7), ['-d', 'Ubuntu', '-u', 'root', '--exec', 'sh', '-c']);
});

function orologioFinto() {
  let ora = 0, prossimo = null;
  const ascoltatori = new Map();
  return {
    adesso: () => ora,
    setIntervalFn: (fn, ms) => { prossimo = { fn, ms }; return 1; },
    clearIntervalFn: () => { prossimo = null; },
    finestra: { addEventListener: (e, fn) => ascoltatori.set(e, fn), removeEventListener: (e) => ascoltatori.delete(e) },
    avanza: async (ms) => { ora += ms; if (prossimo) await prossimo.fn(); },
    focus: async () => { await ascoltatori.get('focus')?.(); },
    get attivo() { return prossimo !== null; },
    get ms() { return prossimo?.ms; },
    get ascolta() { return ascoltatori.has('focus'); },
  };
}

test('R9-A1: il ricontrollo parte al ritorno sulla finestra e ogni 5 s, e si ferma quando l utente c è', async () => {
  const o = orologioFinto();
  let chiamate = 0, trovato = false;
  const r = avviaRicontrolloAutomatico({ ricontrolla: async () => { chiamate += 1; return trovato; }, ...o });
  assert.equal(o.ms, 5_000);
  assert.equal(o.ascolta, true);
  await o.focus();
  assert.equal(chiamate, 1, 'il focus ricontrolla subito');
  await o.avanza(5_000);
  assert.equal(chiamate, 2);
  trovato = true;
  await o.avanza(5_000);
  assert.equal(chiamate, 3);
  assert.equal(r.fermo, true);
  assert.equal(o.attivo, false);
  assert.equal(o.ascolta, false, 'niente più ascolto del focus');
});

test('R9-A2: dopo 2 minuti senza utente il ricontrollo automatico si ferma da solo', async () => {
  const o = orologioFinto();
  let chiamate = 0;
  const r = avviaRicontrolloAutomatico({ ricontrolla: async () => { chiamate += 1; return false; }, ...o });
  for (let i = 0; i < 24; i += 1) await o.avanza(5_000);
  assert.equal(chiamate, 24);
  assert.equal(r.fermo, false);
  await o.avanza(5_000);
  assert.equal(chiamate, 24, 'oltre 120 s non chiama più');
  assert.equal(r.fermo, true);
});

/* Un documento finto minimo: basta per contare i pulsanti e leggere i testi del blocco, senza un browser. */
function documentoFinto() {
  class Elemento {
    constructor(tag) { this.tag = tag; this.figli = []; this.dataset = {}; this.attributi = {}; this.textContent = ''; }
    append(...figli) { this.figli.push(...figli); }
    replaceChildren() { this.figli = []; }
    setAttribute(k, v) { this.attributi[k] = v; }
    addEventListener() {}
    tutti() { return [this, ...this.figli.flatMap((f) => f.tutti())]; }
  }
  return { createElement: (tag) => new Elemento(tag), Elemento };
}

test('R9-D1: il comando automatico è per Debian e Ubuntu; per le altre distro il comando resta, «Crea utente» no', async () => {
  const { distroFamigliaDebian, montaBloccoCreaUtente } = await import('../../src/components/comando-utente-wsl.js');
  for (const d of ['Ubuntu', 'Ubuntu-22.04', 'Debian', 'kali-linux']) assert.equal(distroFamigliaDebian(d), true, d);
  for (const d of ['FedoraLinux-42', 'archlinux', 'openSUSE-Tumbleweed', 'Alpine', '', null]) assert.equal(distroFamigliaDebian(d), false, String(d));
  const prima = globalThis.document;
  const documento = documentoFinto();
  globalThis.document = documento;
  try {
    const blocco = (distro) => {
      const contenitore = documento.createElement('div');
      montaBloccoCreaUtente(contenitore, { distro, nomeWindows: 'Giovanni', apiPost: async () => ({}), finestra: null });
      return contenitore.tutti();
    };
    const ubuntu = blocco('Ubuntu');
    assert.equal(ubuntu.filter((e) => e.dataset.wslCreaApri).length, 1, 'Ubuntu: «Crea utente» c è');
    assert.match(ubuntu.find((e) => e.tag === 'p').textContent, /Debian/u, 'la carta dice per chi è il comando automatico');
    const fedora = blocco('FedoraLinux-42');
    assert.equal(fedora.filter((e) => e.dataset.wslCreaApri).length, 0, 'Fedora: niente «Crea utente»');
    assert.equal(fedora.filter((e) => e.dataset.wslCreaComando).length, 1, 'il comando da adattare resta');
    assert.match(fedora.find((e) => e.tag === 'p').textContent, /Debian\/Ubuntu/u);
  } finally { globalThis.document = prima; }
});
