import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  CARTE_BLOCCANTI, CARTE_RIMANDABILI, LETTURE_CERTE, SEGNI_DEL_CANCELLO, azioneDellaCarta, cambiaIlMondo, siPuoRimandareIlPermesso,
} from '../src/kernel/azione-della-carta.mjs';
import { ErroreImpronta, creaRegistroPermessiTardivi, improntaDellAzione } from '../src/kernel/permesso-tardivo.mjs';
import { NOME_CHIAMATA_ATTREZZO, NOME_DESCRIZIONE_ATTREZZI, NOME_RICERCA_ATTREZZI } from '../src/kernel/ponte-attrezzi.mjs';
import {
  ATTREZZI_ANNULLA, ATTREZZI_AUTOMAZIONI, ATTREZZI_ESTESI_OPENAI, ATTREZZI_FORNITORI, ATTREZZI_LUOGHI, ATTREZZI_OBIETTIVO, ATTREZZI_OPENAI,
  ATTREZZI_SENZA_CARTA_DALL_OSPITE, ATTREZZI_TELEFONI, CARTA_SEMPRE, SEGNI_DI_CARTA_FORZATA, SICUREZZA_PER_ATTREZZO, argomentiPerLaCarta,
} from '../src/kernel/talosHarness.mjs';

/*
 * Riga 316, N1e lotto E5a (24/12/2026) — quali permessi si possono rimandare, e l'azione che il registro ricorda.
 * Moduli puri: il disco è una mappa, i comandi sono solo testo e non partono mai.
 */
const sha = (testo) => createHash('sha256').update(testo).digest('hex');
const DAVANTI = Object.freeze({ nessunoDavanti: false, sessioneFiglia: false, dentroUnoScript: false });
const carta = (tipo, altro = {}) => ({ tipo, toolCallId: 'call_1', ...altro });
const motivo = (domanda, contesto = DAVANTI) => siPuoRimandareIlPermesso(domanda, contesto).motivo;

/** Il disco finto: testo = presente, `null` = c'è ma non si legge, chiave che manca = assente. */
function dati(cambi = {}, disco = { 'C:/progetto/a.txt': 'prima' }) {
  return {
    domanda: carta('scrivi', { percorso: 'C:/progetto/a.txt' }),
    chiamata: { toolCallId: 'call_1', nome: 'scrivi', argomenti: { path: 'a.txt', content: 'ciao' } },
    cartella: 'C:/progetto', modalita: 'normale', permessi: { livello: 'su-richiesta', perAttrezzo: { shell: 'chiedi' } },
    risolvi: (argomenti) => `C:/progetto/${argomenti.path}`,
    impronta: async (percorso) => (!Object.hasOwn(disco, percorso) ? { stato: 'assente' }
      : disco[percorso] === null ? null : { stato: 'presente', sha256: sha(disco[percorso]) }),
    ...cambi,
  };
}
const comando = (command, altro = {}) => dati({
  domanda: carta('shell', { comando: command, ...altro }), chiamata: { toolCallId: 'call_1', nome: 'shell', argomenti: { command } },
  risolvi: () => assert.fail('un comando non ha un percorso da risolvere'), impronta: () => assert.fail('un comando non ha file da leggere'),
});
const rifiuto = (atteso, campo) => (e) => {
  assert.ok(e instanceof ErroreImpronta, String(e));
  assert.deepEqual({ motivo: e.motivo, campo: e.campo }, { motivo: atteso, campo });
  return true;
};
const SI = { giro: 'g1', mondo: 0, daPersona: true };

test('si rimanda tutto ciò che ha una carta ordinaria, anche le quattro carte più serie', () => {
  for (const tipo of CARTE_RIMANDABILI) assert.deepEqual(siPuoRimandareIlPermesso(carta(tipo), DAVANTI), { si: true }, tipo);
  for (const segno of SEGNI_DI_CARTA_FORZATA) assert.deepEqual(siPuoRimandareIlPermesso(carta('shell', { [segno]: true }), DAVANTI), { si: true }, String(segno));
});

test('restano bloccanti solo i casi scelti, ognuno col suo motivo', () => {
  const attesi = {
    computer_use: 'uso-del-computer', abbonamento: 'claude-con-abbonamento', 'chiamata-dal-testo': 'chiamata-dal-testo',
    'giri-in-tondo': 'giri-in-tondo', remote_device_send_file: 'invio-a-dispositivo',
  };
  assert.deepEqual({ ...CARTE_BLOCCANTI }, attesi);
  for (const [tipo, atteso] of Object.entries(attesi)) assert.deepEqual(siPuoRimandareIlPermesso(carta(tipo), DAVANTI), { si: false, motivo: atteso });
  assert.equal(motivo(carta('shell', { semprePersona: true })), 'chiamata-dal-testo');
  assert.equal(motivo(carta('shell', { emulata: true })), 'chiamata-dal-testo');
  assert.equal(motivo(carta('shell', { toolCallId: undefined })), 'senza-id-della-chiamata');
  assert.equal(motivo(carta('shell', { toolCallId: 'call_1#3' })), 'dentro-uno-script');
  assert.equal(motivo(carta('shell'), { ...DAVANTI, dentroUnoScript: true }), 'dentro-uno-script');
  assert.equal(motivo(carta('shell'), { ...DAVANTI, sessioneFiglia: true }), 'sessione-figlia');
  assert.equal(motivo(carta('shell'), { ...DAVANTI, nessunoDavanti: true }), 'nessuno-davanti');
  assert.equal(motivo({ requestId: 'e1', richiesta: { message: 'nome?' } }), 'tipo-sconosciuto', 'la domanda di un server MCP non ha tipo');
});

test('tipo sconosciuto o contesto non dichiarato: la carta resta bloccante', async () => {
  for (const tipo of ['nuovo_tipo', 'creazione.attiva', 'creazione.spegni', 'toString', '__proto__', '', undefined, null, 3, ['shell']]) {
    assert.equal(motivo(carta(tipo)), 'tipo-sconosciuto', String(tipo));
    await assert.rejects(azioneDellaCarta(dati({ domanda: carta(tipo) })), rifiuto('tipo-sconosciuto', 'domanda'));
  }
  for (const domanda of [undefined, null, 'shell', {}]) assert.equal(motivo(domanda), 'tipo-sconosciuto');
  for (const contesto of [undefined, null, {}, ...Object.keys(DAVANTI).flatMap((k) => [{ ...DAVANTI, [k]: undefined }, { ...DAVANTI, [k]: 0 }])]) {
    assert.deepEqual(siPuoRimandareIlPermesso(carta('shell'), contesto), { si: false, motivo: 'contesto-mancante' });
  }
});

test('ogni tipo di carta che nasce nel nucleo è classificato: uno nuovo fa rossa questa prova', () => {
  const leggi = (nome) => readFileSync(new URL(`../src/${nome}`, import.meta.url), 'utf8');
  const nucleo = leggi('kernel/talosHarness.mjs');
  const scritti = [...`${nucleo}\n${leggi('abbonamento-claude.mjs')}`.matchAll(/tipo: ?'([\w.-]+)',[^\n]*(?:\btoolCallId\b|\bc, nome\b)/gu)].map((m) => m[1]);
  const EVENTI = new Set(['registro-tentativi']); // stato e diario, non carte
  const figlie = nucleo.match(/const AZIONI_FIGLIO = \{([\s\S]*?)\n {20}const /u)[1];
  const azioni = [...figlie.matchAll(/\b([a-z]+): \[[a-zA-Z]+ChildFn,/gu)].map((m) => `${m[1]}_child`);
  assert.ok(azioni.length >= 6, azioni.join(' '));
  const ospiti = [ATTREZZI_AUTOMAZIONI, ATTREZZI_FORNITORI, ATTREZZI_OBIETTIVO, ATTREZZI_ANNULLA, ATTREZZI_TELEFONI, ATTREZZI_LUOGHI].flatMap((s) => [...s])
    .filter((n) => !ATTREZZI_SENZA_CARTA_DALL_OSPITE.has(n) && !LETTURE_CERTE.includes(n))
    .flatMap((n) => (n === 'automation_control' ? ['automation_pause', 'automation_resume', 'automation_run', 'automation_stop'] : [n]));
  const nati = new Set([...scritti.filter((t) => !t.startsWith('tool-') && !EVENTI.has(t)), ...azioni, ...ospiti, 'app_settings', 'computer_use']);
  const classificati = new Set([...CARTE_RIMANDABILI, ...Object.keys(CARTE_BLOCCANTI)]);
  assert.ok(nati.size > 50, String(nati.size));
  assert.deepEqual([...nati].filter((t) => !classificati.has(t)), [], 'tipo di carta da classificare in azione-della-carta.mjs');
  assert.deepEqual([...classificati].filter((t) => !nati.has(t) && t !== 'cerca'), [], 'tipo classificato che nel codice non c è più'); // cerca nasce da una variabile
});

test('nome e argomenti vengono dalla chiamata, mai dalla domanda', async () => {
  const d = dati({ domanda: carta('scrivi', { nome: 'altro', argomenti: { path: 'mascherato' }, percorso: 'C:/altrove/z.txt' }) });
  assert.deepEqual(await azioneDellaCarta(d), {
    strumento: 'scrivi', cancello: 'scrivi', argomenti: { path: 'a.txt', content: 'ciao' }, cartella: 'C:/progetto',
    percorsi: [{ percorso: 'C:/progetto/a.txt', stato: 'presente', sha256: sha('prima') }],
    modalita: 'normale', permessi: { livello: 'su-richiesta', perAttrezzo: { shell: 'chiedi' } },
  });
  for (const toolCallId of ['call_2', '', undefined]) {
    await assert.rejects(azioneDellaCarta(dati({ chiamata: { ...d.chiamata, toolCallId } })), rifiuto('chiamata-diversa', 'toolCallId'));
  }
  await assert.rejects(azioneDellaCarta(dati({ domanda: carta('scrivi', { toolCallId: undefined }), chiamata: { ...d.chiamata, toolCallId: undefined } })),
    rifiuto('chiamata-diversa', 'toolCallId'));
  await assert.rejects(azioneDellaCarta(dati({ chiamata: { ...d.chiamata, nome: 'shell' } })), rifiuto('chiamata-diversa', 'strumento'));
  await assert.rejects(azioneDellaCarta(), rifiuto('tipo-sconosciuto', 'domanda'));
});

test('stessa chiamata con due cancelli: due carte, e il sì a una non apre l altra', async () => {
  const rete = await azioneDellaCarta(dati({ domanda: carta('scrivi', { percorsoDiRete: { ospite: 'nas', via: 'stringa' } }) }));
  const ordinaria = await azioneDellaCarta(dati());
  assert.equal(rete.cancello, 'scrivi+percorsoDiRete');
  const registro = creaRegistroPermessiTardivi();
  registro.rimanda({ requestId: 'r1', azione: rete, mondo: SI.mondo });
  registro.rispondi('r1', true, SI);
  assert.deepEqual(registro.consuma(ordinaria, SI), { consentito: false, motivo: 'nessun-si' });
  assert.deepEqual(registro.rimanda({ requestId: 'r2', azione: ordinaria, mondo: SI.mondo }), { esito: 'aperta', requestId: 'r2' });
  assert.equal(registro.consuma(rete, SI).consentito, true);
});

test('il cancello porta i segni presenti e nessun valore, uguale a ogni ordine e a ogni testo della carta', async () => {
  assert.deepEqual([...SEGNI_DEL_CANCELLO], [...SEGNI_DI_CARTA_FORZATA], 'un segno nuovo del nucleo va aggiunto al cancello');
  const cancello = async (altro) => (await azioneDellaCarta(comando('npm test', altro))).cancello;
  assert.equal(await cancello({ segreto: false, trifecta: null, wslRoot: undefined, motivo: 'uno' }), 'shell');
  assert.equal(await cancello({ [CARTA_SEMPRE]: true, fileDiControllo: true, segreto: { percorso: 'C:/chiave' } }), 'shell+segreto+fileDiControllo+talos.cartaSempre');
  assert.equal(await cancello({ segreto: 1, fileDiControllo: ['x'], [CARTA_SEMPRE]: 1 }), 'shell+segreto+fileDiControllo+talos.cartaSempre');
  const uno = await Promise.all(SEGNI_DI_CARTA_FORZATA.map((segno) => cancello({ [segno]: segno === 'percorsoDiRete' ? { ospite: 'nas', via: 'stringa' } : true })));
  assert.equal(new Set(uno).size, SEGNI_DI_CARTA_FORZATA.length);
});

test('sì a un comando, poi TALOS cambia un file: il sì è bruciato; se ha solo letto, vale ancora', async () => {
  for (const [strumento, atteso] of [['scrivi', false], ['shell', false], ['strumento_mai_visto', false], ['leggi', true], ['cerca', true]]) {
    let mondo = 7;
    const registro = creaRegistroPermessiTardivi();
    registro.rimanda({ requestId: 'r1', azione: await azioneDellaCarta(comando('npm test')), mondo });
    registro.rispondi('r1', true, { ...SI, mondo });
    if (cambiaIlMondo(strumento)) mondo += 1;
    const esito = registro.consuma(await azioneDellaCarta(comando('npm test')), { ...SI, mondo });
    assert.equal(esito.consentito, atteso, strumento);
    if (!atteso) assert.equal(esito.motivo, 'mondo-cambiato');
  }
});

test('i percorsi sono noti solo per scrittura e modifica: gli altri strumenti li dichiarano ignoti', async () => {
  const modifica = { domanda: carta('file_edit'), chiamata: { toolCallId: 'call_1', nome: 'file_edit', argomenti: { path: 'nuovo.txt' } } };
  assert.deepEqual((await azioneDellaCarta(dati(modifica))).percorsi, [{ percorso: 'C:/progetto/nuovo.txt', stato: 'assente' }]);
  assert.equal((await azioneDellaCarta(comando('npm test'))).percorsi, 'ignoti');
  const fuori = { domanda: carta('mcp_tool'), chiamata: { toolCallId: 'call_1', nome: 'mcp__server__scrivi', argomenti: {} } };
  const azione = await azioneDellaCarta(dati(fuori));
  assert.deepEqual([azione.strumento, azione.cancello, azione.percorsi], ['mcp__server__scrivi', 'mcp_tool', 'ignoti']);
});

test('file illeggibile e file assente non sono la stessa cosa: sull illeggibile l azione non si costruisce', async () => {
  assert.equal((await azioneDellaCarta(dati({}, {}))).percorsi[0].stato, 'assente');
  await assert.rejects(azioneDellaCarta(dati({}, { 'C:/progetto/a.txt': null })), rifiuto('file-illeggibile', 'percorsi'));
  for (const letta of [undefined, {}, { stato: 'illeggibile' }, 'presente']) {
    await assert.rejects(azioneDellaCarta(dati({ impronta: () => letta })), rifiuto('file-illeggibile', 'percorsi'));
  }
  await assert.rejects(azioneDellaCarta(dati({ impronta: () => ({ stato: 'presente' }) })), rifiuto('impronta-del-file-mancante', 'percorsi'));
  await assert.rejects(azioneDellaCarta(dati({ impronta: undefined })), rifiuto('file-illeggibile', 'percorsi'));
  for (const percorso of [undefined, null, '', 3]) await assert.rejects(azioneDellaCarta(dati({ risolvi: () => percorso })), rifiuto('percorso-non-risolto', 'percorsi'));
  await assert.rejects(azioneDellaCarta(dati({ risolvi: () => 'a.txt' })), rifiuto('percorso-non-risolto', 'percorsi'));
});

test('stesso testo mascherato e segreti diversi: due azioni diverse', async () => {
  const conChiave = (api_key) => {
    const argomenti = { url: 'https://esempio.test', api_key };
    return dati({ domanda: carta('mcp_tool', { argomenti: argomentiPerLaCarta(argomenti) }), chiamata: { toolCallId: 'call_1', nome: 'mcp__x__invia', argomenti } });
  };
  const [uno, due] = [conChiave('sk-uno-1111111111'), conChiave('sk-due-2222222222')];
  assert.deepEqual(uno.domanda, due.domanda, 'la premessa: sulla carta le due azioni sono identiche');
  assert.notEqual(improntaDellAzione(await azioneDellaCarta(uno)), improntaDellAzione(await azioneDellaCarta(due)));
});

test('permessi e argomenti cambiati nell originale, dopo o durante la lettura del disco, non entrano nell azione', async () => {
  const d = dati();
  const lettura = d.impronta;
  d.impronta = async (percorso) => {
    d.permessi.livello = 'accesso-pieno';
    d.chiamata.argomenti.content = 'altro';
    return lettura(percorso);
  };
  d.risolvi = (argomenti) => { const { path } = argomenti; argomenti.path = 'ritoccato'; return `C:/progetto/${path}`; };
  const azione = await azioneDellaCarta(d);
  const prima = improntaDellAzione(azione);
  d.permessi.perAttrezzo.shell = 'sempre';
  assert.equal(improntaDellAzione(azione), prima);
  assert.deepEqual(azione.permessi, { livello: 'su-richiesta', perAttrezzo: { shell: 'chiedi' } });
  assert.deepEqual(azione.argomenti, { path: 'a.txt', content: 'ciao' });
});

test('sì automatico o ambito largo: rifiutati, e la carta aspetta ancora la persona', async () => {
  const azione = await azioneDellaCarta(comando('npm test'));
  const registro = creaRegistroPermessiTardivi();
  registro.rimanda({ requestId: 'r1', azione, mondo: SI.mondo });
  assert.equal(registro.rispondi('r1', true, { giro: 'g1', mondo: 0 }).motivo, 'senza-persona');
  assert.equal(registro.rispondi('r1', true, { ...SI, ambito: 'sessione' }).motivo, 'ambito-largo');
  assert.equal(registro.consuma(azione, SI).motivo, 'ancora-aperta');
  assert.equal(registro.rispondi('r1', true, SI).esito, 'approvata');
});

test('esiti ed errori non portano mai gli argomenti, nemmeno quelli delle funzioni ricevute', async () => {
  const SEGRETO = 'segreto-in-chiaro-9f3';
  const chiamata = { toolCallId: 'call_1', nome: 'scrivi', argomenti: { path: `${SEGRETO}.txt`, content: SEGRETO } };
  const lancia = () => { throw new Error(`ENOENT ${SEGRETO}`); };
  const rotti = [
    dati({ chiamata, risolvi: lancia }), dati({ chiamata, impronta: lancia }), dati({ chiamata, risolvi: () => SEGRETO }),
    dati({ chiamata: { ...chiamata, toolCallId: SEGRETO } }), dati({ chiamata, permessi: { [SEGRETO]: () => 1 } }),
    dati({ chiamata: { ...chiamata, argomenti: { [SEGRETO]: NaN } } }), dati({ chiamata: { ...chiamata, argomenti: SEGRETO } }),
    dati({ chiamata: { ...chiamata, argomenti: { x: new Proxy({ [SEGRETO]: 1 }, {}) } } }),
  ];
  for (const d of rotti) {
    await assert.rejects(azioneDellaCarta(d), (e) => {
      assert.ok(e instanceof ErroreImpronta, String(e));
      assert.equal(`${e.message}${e.stack}${JSON.stringify({ ...e })}${e.cause ?? ''}`.includes(SEGRETO), false);
      return true;
    });
  }
  const domanda = carta('shell', { comando: SEGRETO, segreto: { percorso: SEGRETO }, trifecta: SEGRETO });
  const { cancello } = await azioneDellaCarta({ ...comando(SEGRETO), domanda });
  assert.equal(JSON.stringify([cancello, siPuoRimandareIlPermesso(domanda, DAVANTI)]).includes(SEGRETO), false);
});

test('ogni strumento è classificato: uno nuovo fa rossa questa prova e intanto cambia il mondo', () => {
  /* steps_update riscrive solo l'elenco dei passi a schermo; browser_page e local_page aprono pagine che possono fare cose. */
  assert.deepEqual(['steps_update', 'browser_page', 'local_page'].map(cambiaIlMondo), [false, true, true]);
  const CAMBIANO = `scrivi prova shell artifact_create artifact_update blocco_aggiorna document_create delega_sottotask generate_image
    run_script local_page browser_page library_rename library_delete library_export library_context_policy_update notes_create notes_update
    notes_delete tasks_create tasks_complete tasks_update tasks_delete memory_write memory_update memory_delete research_start research_rename
    research_control research_delete research_deposit tool_create file_edit workflow_plan_propose ask_user_question present_plan ask_parent
    answer_child_question ask_child child_control answer_parent_question workflow_control request_plan_mode automation_create automation_update
    automation_control file_changes_undo report_problem app_settings remote_phone_pair remote_control remote_phone_revoke remote_phone_folder_allow
    remote_phone_folder_revoke remote_phone_folder_unblock remote_device_send_file computer_use_places_remove computer_use goal_create goal_update
    provider_exclude provider_allow chatgpt_account local_model_window local_model workflow_run tool_call`.split(/\s+/u);
  const nel_codice = [...ATTREZZI_OPENAI, ...ATTREZZI_ESTESI_OPENAI].map((a) => a.function.name)
    .concat(NOME_RICERCA_ATTREZZI, NOME_DESCRIZIONE_ATTREZZI, NOME_CHIAMATA_ATTREZZO);
  assert.deepEqual([...nel_codice].sort(), [...LETTURE_CERTE, ...CAMBIANO].sort(), 'strumento da classificare: lettura certa o no?');
  for (const nome of LETTURE_CERTE) {
    assert.equal(cambiaIlMondo(nome), false, nome);
    assert.ok([undefined, 'R0'].includes(SICUREZZA_PER_ATTREZZO[nome]?.risk), `${nome}: il catalogo della sicurezza dice che tocca qualcosa`);
  }
  for (const nome of [...CAMBIANO, 'mcp__server__leggi', 'Leggi', '', undefined, null, {}]) assert.equal(cambiaIlMondo(nome), true, String(nome));
});
