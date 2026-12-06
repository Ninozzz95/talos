/*
 * ⛔⛔ «Sempre esatto» 0.2.6 (owner 04/12/2026, giudice v3185) — sulla carta di un comando della shell che SCRIVE, «Always for this exact
 *   command» / «Sempre per questo comando esatto» ricorda il testo ESATTO della riga (tolti solo gli spazi in fondo) con la cartella di
 *   lavoro di quel momento, per la sessione. Poi quella STESSA riga nella STESSA cartella passa da sola; ogni differenza (un carattere,
 *   un argomento, un'altra cartella, spazi diversi in mezzo) chiede. La rete sicura resta per tutto il resto.
 *   La chiave la scrive il NUCLEO sulla carta (`comandoEsatto`), il registro la ricorda solo dalla domanda in attesa, mai dal client.
 * ⛔ NESSUNA PROVA ESEGUE UN COMANDO: le stringhe sono testo per il cancello.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { verificaPermessoScrittura } from '../src/kernel/talosHarness.mjs';
import { createSessionRegistry } from '../src/session-registry.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

function radice(t) {
  const r = realpathSync.native(mkdtempSync(join(tmpdir(), 'talos-sempre-esatto-')));
  const progetto = join(r, 'lavori', 'progetto');
  const altro = join(r, 'lavori', 'altro');
  for (const d of [progetto, join(progetto, 'src'), altro, join(r, 'casa'), join(r, 'tmp')]) mkdirSync(d, { recursive: true });
  /* TEMP dentro la radice: «altro» non è la cartella temporanea, dove scrivere è ammesso (come la rete sicura) */
  const era = { TEMP: process.env.TEMP, TMP: process.env.TMP, TMPDIR: process.env.TMPDIR, HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE };
  Object.assign(process.env, { TEMP: join(r, 'tmp'), TMP: join(r, 'tmp'), TMPDIR: join(r, 'tmp'), HOME: join(r, 'casa'), USERPROFILE: join(r, 'casa') });
  t.after(() => {
    for (const [k, v] of Object.entries(era)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
    return rimuoviCartellaDiProva(r);
  });
  return { r, progetto, altro };
}

async function cancello(azione, opzioni) {
  const domande = [];
  const esito = await verificaPermessoScrittura(azione, { chiediApprovazioneFn: async (d) => { domande.push(d); return false; }, ...opzioni });
  return { esito, domande };
}

/* i tre modi in cui una scrittura della shell chiede oggi: «Chiede prima» (col «sempre» e senza) e «Scrive nel progetto» col «sempre» */
const SCENARI = [['su-richiesta', { shell: 'sempre' }], ['su-richiesta', undefined], ['scrittura-progetto', { shell: 'sempre' }]];
const COMANDO = 'npm test -- --grep "a b"';

test('SE026-01 la carta di una scrittura porta la riga esatta (senza gli spazi in fondo) e la cartella; una lettura e le carte forzate no', async (t) => {
  const { progetto } = radice(t);
  for (const [livelloAccesso, permessiPerAttrezzo] of SCENARI) {
    for (const comando of [COMANDO, `${COMANDO}   `, `${COMANDO} \t`]) {
      const { domande } = await cancello({ tipo: 'shell', comando }, { livelloAccesso, cartella: progetto, permessiPerAttrezzo });
      assert.deepEqual([domande.length, domande[0]?.comandoEsatto, domande[0]?.sempreNonBasta], [1, `${progetto}\n${COMANDO}`, true], `${livelloAccesso}: ${JSON.stringify(comando)}`);
    }
    /* fuori dal progetto: la carta del fuori (la sua «per questa cartella»), niente riga esatta; un segreto: idem */
    for (const comando of ['echo hi > ../altro/x.txt', 'cat .env > b.txt']) {
      const { domande } = await cancello({ tipo: 'shell', comando }, { livelloAccesso, cartella: progetto, permessiPerAttrezzo });
      assert.equal(domande.length, 1, comando);
      assert.equal(domande[0].comandoEsatto, undefined, `${livelloAccesso}: ${comando}`);
    }
  }
  /* «Chiedi» scelto per la shell resta sovrano: nessuna riga esatta da offrire */
  const chiedi = await cancello({ tipo: 'shell', comando: COMANDO }, { livelloAccesso: 'scrittura-progetto', cartella: progetto, permessiPerAttrezzo: { shell: 'chiedi' } });
  assert.equal(chiedi.domande[0]?.comandoEsatto, undefined);
  /* una lettura in «Chiede prima»: la carta del livello offre il «sempre» di sempre, non la riga esatta */
  const legge = await cancello({ tipo: 'shell', comando: 'cat a.txt' }, { livelloAccesso: 'su-richiesta', cartella: progetto });
  assert.deepEqual([legge.domande[0]?.comandoEsatto, legge.domande[0]?.sempreNonBasta], [undefined, undefined]);
});

test('SE026-02 la stessa riga nella stessa cartella passa da sola; ogni differenza chiede', async (t) => {
  const { progetto, altro } = radice(t);
  const consensiSessione = { comandiEsatti: [`${progetto}\n${COMANDO}`] };
  for (const [livelloAccesso, permessiPerAttrezzo] of SCENARI) {
    for (const comando of [COMANDO, `${COMANDO}  `]) {
      const { esito, domande } = await cancello({ tipo: 'shell', comando }, { livelloAccesso, cartella: progetto, permessiPerAttrezzo, consensiSessione });
      assert.deepEqual([esito.consentito, domande.length], [true, 0], `${livelloAccesso}: ${JSON.stringify(comando)}`);
    }
    const diversi = [
      'npm test -- --grep "a c"', // un carattere
      `${COMANDO} --bail`, // un argomento
      'npm  test -- --grep "a b"', // spazi diversi in mezzo
      `  ${COMANDO}`, // spazi in testa
      `${COMANDO}\n`, // a capo in fondo
      'NPM test -- --grep "a b"', // maiuscole
      `${COMANDO}; echo hi > ../altro/x.txt`, // una coda
    ];
    for (const comando of diversi) {
      const { esito, domande } = await cancello({ tipo: 'shell', comando }, { livelloAccesso, cartella: progetto, permessiPerAttrezzo, consensiSessione });
      assert.deepEqual([esito.consentito, domande.length], [false, 1], `${livelloAccesso}: ${JSON.stringify(comando)}`);
    }
    /* la stessa riga in un'altra cartella, o in una sottocartella */
    for (const cartella of [altro, join(progetto, 'src')]) {
      const { esito, domande } = await cancello({ tipo: 'shell', comando: COMANDO }, { livelloAccesso, cartella, permessiPerAttrezzo, consensiSessione });
      assert.deepEqual([esito.consentito, domande.length], [false, 1], `${livelloAccesso}: ${cartella}`);
    }
  }
});

test('SE026-03 la riga esatta non apre ciò che chiede per altro: fuori dal progetto, segreto, «Chiedi», «Nega», «Sola lettura»', async (t) => {
  const { progetto } = radice(t);
  const fuori = 'echo hi > ../altro/x.txt';
  const segreto = 'cat .env > b.txt';
  const consensiSessione = { comandiEsatti: [`${progetto}\n${fuori}`, `${progetto}\n${segreto}`, `${progetto}\n${COMANDO}`] };
  for (const [livelloAccesso, permessiPerAttrezzo] of SCENARI) {
    for (const comando of [fuori, segreto]) {
      const { esito, domande } = await cancello({ tipo: 'shell', comando }, { livelloAccesso, cartella: progetto, permessiPerAttrezzo, consensiSessione });
      assert.deepEqual([esito.consentito, domande.length], [false, 1], `${livelloAccesso}: ${comando}`);
    }
  }
  const chiedi = await cancello({ tipo: 'shell', comando: COMANDO }, { livelloAccesso: 'scrittura-progetto', cartella: progetto, permessiPerAttrezzo: { shell: 'chiedi' }, consensiSessione });
  assert.deepEqual([chiedi.esito.consentito, chiedi.domande.length], [false, 1]);
  const nega = await cancello({ tipo: 'shell', comando: COMANDO }, { livelloAccesso: 'su-richiesta', cartella: progetto, permessiPerAttrezzo: { shell: 'nega' }, consensiSessione });
  assert.deepEqual([nega.esito.consentito, nega.domande.length], [false, 0]);
  const sola = await cancello({ tipo: 'shell', comando: COMANDO }, { livelloAccesso: 'lettura', cartella: progetto, permessiPerAttrezzo: { shell: 'sempre' }, consensiSessione });
  assert.deepEqual([sola.esito.consentito, sola.domande.length], [false, 0]);
});

test('SE026-04 le vie della rete e le 13 vie chiedono anche con una riga esatta ricordata per un altro comando', async (t) => {
  const { progetto } = radice(t);
  const consensiSessione = { comandiEsatti: [`${progetto}\n${COMANDO}`, `${progetto}\nnpm test`] };
  const vie = [
    `echo "require('fs').writeFileSync('../altro/x.txt','hi')" | node`, 'sed -n "w ../altro/x.txt" a.txt', 'git -c core.fsmonitor="echo hi>x" status',
    'cd.. && echo hi> altro\\x.txt', '$p = @{Path=\'..\\altro\\x.txt\';Value=\'hi\'}; Set-Content @p', 'node -e "1"', 'npm test; echo hi > a.txt',
    '(Get-Process -Id 4940).CloseMainWindow()', 'taskk^ill /PID 4940 /F', 'start c^hrome', 'mshta https://example.com/', '.\\chiudi.bat', 'npm test ',
  ];
  for (const comando of vie.slice(0, -1)) {
    for (const [livelloAccesso, permessiPerAttrezzo] of SCENARI) {
      const { esito, domande } = await cancello({ tipo: 'shell', comando }, { livelloAccesso, cartella: progetto, permessiPerAttrezzo, consensiSessione });
      assert.deepEqual([esito.consentito, domande.length], [false, 1], `${livelloAccesso}: ${comando}`);
    }
  }
});

async function scena(t, carta) {
  const runs = [];
  const registry = createSessionRegistry({ cartellaStore: mkdtempSync(join(tmpdir(), 'talos-se026-')), modello: 'm', chiave: 'k', cartellaEsisteFn: () => true,
    preparaEsecuzioneFn: () => ({ cartella: 'C:/progetto', comandoProva: null, task: { id: 'task', consegna: 'x' } }),
    avviaSessioneFn: (input) => { input.onEvento({ type: 'RunStarted', threadId: 't', runId: 'r' }); runs.push(input); return new Promise(() => {}); } });
  t.after(() => registry.chiudi?.());
  const { sessionId } = registry.avvia('task', { permessiScelto: 'On request', modalitaOperativaScelta: 'normale' });
  const domanda = runs[0].chiediApprovazioneFn(carta);
  await new Promise((r) => setTimeout(r, 10));
  return { registry, sessionId, domanda, run: runs[0], requestId: registry.domandaInAttesa(sessionId)?.requestId };
}

test('SE026-05 il registro ricorda la riga esatta della DOMANDA solo col sì della persona; senza riga esatta l\'ambito si rifiuta', async (t) => {
  const chiave = 'C:/progetto\nnpm test';
  const conRiga = await scena(t, { tipo: 'shell', comando: 'npm test', sempreNonBasta: true, comandoEsatto: chiave });
  assert.deepEqual(conRiga.registry.rispondiApprovazione(conRiga.sessionId, conRiga.requestId, true, { ambito: 'comando' }), { ok: true });
  assert.equal(await conRiga.domanda, true);
  assert.deepEqual([...conRiga.run.consensiSessione.comandiEsatti], [chiave]);
  const senzaRiga = await scena(t, { tipo: 'shell', comando: 'npm test', sempreNonBasta: true });
  assert.equal(senzaRiga.registry.rispondiApprovazione(senzaRiga.sessionId, senzaRiga.requestId, true, { ambito: 'comando' }).code, 'QUERY_INVALID');
  assert.equal(senzaRiga.registry.domandaInAttesa(senzaRiga.sessionId)?.requestId, senzaRiga.requestId, 'la carta resta in attesa');
  for (const motivo of ['regola', 'modalita']) {
    const auto = await scena(t, { tipo: 'shell', comando: 'npm test', sempreNonBasta: true, comandoEsatto: chiave });
    auto.registry.rispondiApprovazione(auto.sessionId, auto.requestId, true, { ambito: 'comando', motivo });
    assert.equal(auto.run.consensiSessione?.comandiEsatti, undefined, `un sì automatico («${motivo}») non ricorda la riga`);
  }
  const no = await scena(t, { tipo: 'shell', comando: 'npm test', sempreNonBasta: true, comandoEsatto: chiave });
  assert.equal(no.registry.rispondiApprovazione(no.sessionId, no.requestId, false, { ambito: 'comando' }).code, 'QUERY_INVALID');
  assert.equal(no.run.consensiSessione?.comandiEsatti, undefined);
});
