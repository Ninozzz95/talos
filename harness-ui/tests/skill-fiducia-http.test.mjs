/*
 * Riga 117, lotto L2 (giudice 16/12 21:03): le prove HTTP che mancavano. La rotta POST `/api/v1/sessions/:id/skills/:id/trust`
 * (la riga in Estensioni) e l'aggancio sul sì della carta della cartella (`/api/v1/folder-trust`), sul registro VERO, la rotta
 * VERA e lo store della fiducia VERO, ognuno in cartelle temporanee. Niente chiavi, niente dati veri.
 * Come la rotta MCP (`.../mcp/:id/trust`): l'impronta si rilegge dal disco al momento, mai passata dal client.
 */
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { creaFiduciaCartelle, opzioniFiduciaPerIlRegistro } from '../src/fiducia-cartelle.mjs';
import { createSessionRegistry } from '../src/session-registry.mjs';
import { createHttpApp } from '../src/http-app.mjs';
import { creaChiamataInterna } from '../src/remoto/chiamata-interna.mjs';
import { caricaSkill, fidaSkillDelProgetto, skillDaOffrire } from '../src/skill-registry.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

/* Una posizione nuova (non coperta) e una di sempre, come in skill-fiducia.test.mjs. */
const D = { posizioniSkill: [{ nome: '.talos/skills', coperta: true }, { nome: '.agents/skills', coperta: false }] };
const temp = (p) => realpathSync(mkdtempSync(join(tmpdir(), p)));
const pausa = (ms = 80) => new Promise((r) => { setTimeout(r, ms); });
const scrivi = (base, rel, testo) => { const f = join(base, rel); mkdirSync(join(f, '..'), { recursive: true }); writeFileSync(f, testo); };
const skillMd = (nome) => `---\nname: ${nome}\ndescription: skill ${nome}\n---\nCorpo di ${nome}.\n`;

function banco(t) {
  const cartelle = [];
  const nuova = (p) => { const c = temp(p); cartelle.push(c); return c; };
  const casa = nuova('talos-skillhttp-casa-');
  const fiduciaSkill = nuova('talos-skillhttp-trust-');
  const store = creaFiduciaCartelle({ file: join(nuova('talos-skillhttp-fid-'), 'fiducia-cartelle.json'), avvisa: () => {}, casaFn: () => casa });
  const registro = createSessionRegistry({ cartellaStore: nuova('talos-skillhttp-store-'), modello: 'm', chiave: 'k', guardaWorkspaceFn: () => () => {}, cartellaEsisteFn: () => true,
    ...opzioniFiduciaPerIlRegistro(store),
    cartellaTrustSkill: fiduciaSkill,
    caricaSkillRegistroFn: (a) => caricaSkill(a, D),
    fidaSkillDelProgettoFn: (a) => fidaSkillDelProgetto(a, D),
    preparaEsecuzioneLiberaFn: (_c, { cartellaLibera, consegna }) => ({ cartella: cartellaLibera, comandoProva: null, task: { consegna, consegnaCorta: consegna } }),
    avviaSessioneFn: async (input) => {
      input.onEvento({ type: 'RunStarted', threadId: 't', runId: 'r' });
      input.onEvento({ type: 'RunFinished' });
      return { ok: true, esito: { esito: 'completato', motivo: 'fine', messaggiFinali: [{ role: 'user', content: 'x' }, { role: 'assistant', content: 'ok' }] } };
    } });
  t.after(() => { registro.chiudi(); for (const c of cartelle) rimuoviCartellaDiProva(c); });
  const httpApp = createHttpApp({ senzaGettone: 'prove', staticHandler: async () => null, sessionRegistry: registro, fiduciaCartelle: store });
  const chiama = creaChiamataInterna({ httpApp, porta: 4997 });
  const sessione = async (cartella) => { const { sessionId } = registro.avviaLibero({ cartellaLibera: cartella, consegna: 'ciao', permessi: 'Workspace write' }); await pausa(); return sessionId; };
  const elenco = (sessionId) => chiama({ metodo: 'GET', percorso: `/api/v1/sessions/${encodeURIComponent(sessionId)}/skills` }).then((r) => r.dati);
  /* Giro 3 (R2): il sì porta l'impronta che l'elenco ha mostrato; una skill che l'elenco non ha porta un'impronta qualsiasi. */
  const fida = async (sessionId, skillId) => {
    const mostrata = await elenco(sessionId).then((d) => d?.skills?.find((s) => s.id === skillId)?.impronta, () => null);
    return chiama({ metodo: 'POST', percorso: `/api/v1/sessions/${encodeURIComponent(sessionId)}/skills/${encodeURIComponent(skillId)}/trust`, corpo: { impronta: mostrata ?? '0'.repeat(64) } });
  };
  const offerte = (cartella) => skillDaOffrire({ cartella, cartellaTrust: fiduciaSkill }, D);
  return { nuova, chiama, sessione, fida, elenco, offerte, store };
}

test('L2-HTTP-1: il sì dalla riga in Estensioni porta la skill nell indice del modello e nell elenco come fidata', async (t) => {
  const b = banco(t);
  const repo = b.nuova('talos-skillhttp-repo-');
  scrivi(repo, '.agents/skills/rilascio/SKILL.md', skillMd('rilascio'));
  const sessionId = await b.sessione(repo);
  assert.deepEqual((await b.offerte(repo)).skills, [], 'prima del sì la skill non entra nell indice');
  const prima = await b.elenco(sessionId);
  assert.equal(prima.skills[0].fidato, false);
  assert.equal(prima.skills[0].motivo, 'mai-approvato');
  const r = await b.fida(sessionId, 'rilascio');
  assert.equal(r.stato, 200);
  assert.equal(r.dati.ok, true);
  assert.deepEqual((await b.offerte(repo)).skills.map((s) => s.name), ['rilascio']);
  const dopo = await b.elenco(sessionId);
  assert.equal(dopo.skills[0].fidato, true);
  assert.equal('motivo' in dopo.skills[0], false);
});

test('L2-HTTP-2 AL CONTRARIO: una skill inesistente dà 404 NOT_FOUND e non fissa niente', async (t) => {
  const b = banco(t);
  const repo = b.nuova('talos-skillhttp-repo-');
  scrivi(repo, '.agents/skills/rilascio/SKILL.md', skillMd('rilascio'));
  const sessionId = await b.sessione(repo);
  await assert.rejects(b.fida(sessionId, 'mai-esistita'), (e) => e.code === 'NOT_FOUND' && e.stato === 404);
  await assert.rejects(b.fida('sessione-mai-esistita', 'rilascio'), (e) => e.code === 'NOT_FOUND' && e.stato === 404);
  assert.deepEqual((await b.offerte(repo)).skills, []);
});

test('L2-HTTP-3 AL CONTRARIO: una skill non verificabile (oltre il tetto dei file) dà 422 SKILL_INVALID e resta fuori', async (t) => {
  const b = banco(t);
  const repo = b.nuova('talos-skillhttp-repo-');
  scrivi(repo, '.agents/skills/enorme/SKILL.md', skillMd('enorme'));
  for (let i = 0; i < 257; i += 1) scrivi(repo, `.agents/skills/enorme/f/${i}.txt`, 'x');
  const sessionId = await b.sessione(repo);
  await assert.rejects(b.fida(sessionId, 'enorme'), (e) => e.code === 'SKILL_INVALID' && e.stato === 422);
  assert.deepEqual((await b.offerte(repo)).skills, []);
  assert.equal((await b.elenco(sessionId)).skills[0].motivo, 'non-verificabile');
});

test('L2-HTTP-3-BIS AL CONTRARIO: una skill malformata dà 422 SKILL_INVALID e la fiducia non si scrive', async (t) => {
  const b = banco(t);
  const repo = b.nuova('talos-skillhttp-repo-');
  scrivi(repo, '.agents/skills/rotta/SKILL.md', 'niente frontmatter\n');
  const sessionId = await b.sessione(repo);
  await assert.rejects(b.fida(sessionId, 'rotta'), (e) => e.code === 'SKILL_INVALID' && e.stato === 422);
});

test('L2-HTTP-4: la fiducia data da una sessione vale solo per il SUO progetto, mai per la stessa skill di un altro', async (t) => {
  const b = banco(t);
  const repoA = b.nuova('talos-skillhttp-a-');
  const repoB = b.nuova('talos-skillhttp-b-');
  scrivi(repoA, '.agents/skills/rilascio/SKILL.md', skillMd('rilascio'));
  scrivi(repoB, '.agents/skills/rilascio/SKILL.md', skillMd('rilascio'));
  const sessioneA = await b.sessione(repoA);
  const sessioneB = await b.sessione(repoB);
  await b.fida(sessioneA, 'rilascio');
  assert.deepEqual((await b.offerte(repoA)).skills.map((s) => s.name), ['rilascio']);
  assert.deepEqual((await b.offerte(repoB)).skills, [], 'stesso nome e stesso contenuto, ma un altro progetto: non fidata');
  assert.equal((await b.elenco(sessioneB)).skills[0].fidato, false);
});

test('L2-HTTP-5: il sì sulla carta della cartella fissa le impronte attuali; un byte cambiato dopo toglie la skill', async (t) => {
  const b = banco(t);
  const repo = b.nuova('talos-skillhttp-repo-');
  scrivi(repo, '.agents/skills/rilascio/SKILL.md', skillMd('rilascio'));
  scrivi(repo, '.agents/skills/rilascio/scripts/pubblica.sh', 'echo pubblica\n');
  const sessionId = await b.sessione(repo);
  assert.deepEqual((await b.offerte(repo)).skills, []);
  const carta = await b.chiama({ metodo: 'POST', percorso: '/api/v1/folder-trust', corpo: { sessionId, fidata: true } }).then((r) => r.dati);
  assert.equal(carta.fidata, true);
  assert.deepEqual((await b.offerte(repo)).skills.map((s) => s.name), ['rilascio'], 'il sì della cartella fissa le impronte di adesso');
  scrivi(repo, '.agents/skills/rilascio/scripts/pubblica.sh', 'echo pubblicA\n');
  assert.deepEqual((await b.offerte(repo)).skills, [], 'un byte cambiato in uno script toglie la skill');
  const dopo = await b.elenco(sessionId);
  assert.equal(dopo.skills[0].motivo, 'contenuto-cambiato');
});

test('L2-HTTP-6 AL CONTRARIO: un secondo sì sulla carta di una cartella già fidata NON rifida la skill cambiata', async (t) => {
  const b = banco(t);
  const repo = b.nuova('talos-skillhttp-repo-');
  scrivi(repo, '.agents/skills/rilascio/SKILL.md', skillMd('rilascio'));
  const sessionId = await b.sessione(repo);
  await b.chiama({ metodo: 'POST', percorso: '/api/v1/folder-trust', corpo: { sessionId, fidata: true } });
  scrivi(repo, '.agents/skills/rilascio/SKILL.md', skillMd('rilascio').replace('Corpo', 'corpo'));
  await b.chiama({ metodo: 'POST', percorso: '/api/v1/folder-trust', corpo: { sessionId, fidata: true } });
  assert.deepEqual((await b.offerte(repo)).skills, [], 'la carta già fidata non riapre in silenzio una skill cambiata');
});
