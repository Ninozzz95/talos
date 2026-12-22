/*
 * Riga 117, lotto L2 (owner 16/12/2026, proposta C): le skill di un repo scaricato entrano solo con la fiducia della persona, legata al
 * CONTENUTO di tutta la cartella della skill (SKILL.md e ogni script). Un byte cambiato ⇒ la skill esce e si richiede.
 * Come Hermes (`agent/skill_utils.py:509-513`: «a prompt-injection vector if auto-sourced from any clone») e Gemini CLI
 * (`core/src/skills/skillManager.ts:82-87`: cartella non fidata ⇒ niente skill del progetto); più di loro, l'impronta del contenuto.
 */
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { caricaSkill, skillDaOffrire, statoFiduciaSkill, fidaSkill, fidaSkillDelProgetto } from '../src/skill-registry.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

/*
 * Giudice 16/12 21:03: UNA fiducia, quella del progetto, con dentro l'impronta delle skill. Le cartelle di sempre
 * (`.talos/skills`, `.harness-ui-skills`) restano fidate senza carta; le cartelle nuove chiedono la carta. Qui una posizione
 * nuova (`.agents/skills`) iniettata, in attesa che il lotto L1 la renda di serie.
 */
const D = { posizioniSkill: [{ nome: '.talos/skills', coperta: true }, { nome: '.agents/skills', coperta: false }] };
const nuova = (p) => mkdtempSync(join(tmpdir(), p));
const scrivi = (base, rel, testo) => { const f = join(base, rel); mkdirSync(join(f, '..'), { recursive: true }); writeFileSync(f, testo); };
const skillMd = (nome) => `---\nname: ${nome}\ndescription: skill ${nome}\n---\nCorpo di ${nome}.\n`;

function ambiente() {
  const repo = nuova('talos-repo-');
  const fiducia = nuova('talos-skill-trust-');
  scrivi(repo, '.agents/skills/rilascio/SKILL.md', skillMd('rilascio'));
  scrivi(repo, '.agents/skills/rilascio/scripts/pubblica.sh', 'echo pubblica\n');
  return { repo, fiducia, chiudi: () => { rimuoviCartellaDiProva(repo); rimuoviCartellaDiProva(fiducia); } };
}

test('L2-ROSSA-1: un repo mai fidato non offre le sue skill al modello; dopo il sì compaiono', async () => {
  const a = ambiente();
  try {
    const prima = await skillDaOffrire({ cartella: a.repo, cartellaTrust: a.fiducia }, D);
    assert.deepEqual(prima.skills, [], 'una skill di un repo mai fidato non entra nell indice');
    assert.deepEqual(prima.nonFidate.map((s) => s.name), ['rilascio']);
    const stato = await statoFiduciaSkill({ cartellaTrust: a.fiducia, skill: prima.nonFidate[0] }, D);
    assert.equal(stato.fidato, false);
    assert.equal(stato.motivo, 'mai-approvato');
    const { fidate } = await fidaSkillDelProgetto({ cartella: a.repo, cartellaTrust: a.fiducia }, D);
    assert.equal(fidate, 1);
    const dopo = await skillDaOffrire({ cartella: a.repo, cartellaTrust: a.fiducia }, D);
    assert.deepEqual(dopo.skills.map((s) => s.name), ['rilascio']);
    assert.match(dopo.skills[0].corpo, /Corpo di rilascio/);
    assert.deepEqual(dopo.nonFidate, []);
  } finally { a.chiudi(); }
});

test('L2-ROSSA-2: un byte cambiato in SKILL.md ⇒ la skill esce e la carta dice che è cambiata', async () => {
  const a = ambiente();
  try {
    await fidaSkillDelProgetto({ cartella: a.repo, cartellaTrust: a.fiducia }, D);
    scrivi(a.repo, '.agents/skills/rilascio/SKILL.md', skillMd('rilascio').replace('Corpo', 'corpo'));
    const r = await skillDaOffrire({ cartella: a.repo, cartellaTrust: a.fiducia }, D);
    assert.deepEqual(r.skills, []);
    const stato = await statoFiduciaSkill({ cartellaTrust: a.fiducia, skill: r.nonFidate[0] }, D);
    assert.equal(stato.motivo, 'contenuto-cambiato');
    assert.equal(stato.fraseChiave, 'server.skill.trust.contentChanged');
    assert.match(stato.frase, /changed since you trusted it/);
  } finally { a.chiudi(); }
});

test('L2-ROSSA-3: un byte cambiato in uno SCRIPT della skill (non in SKILL.md) ⇒ di nuovo non fidata', async () => {
  const a = ambiente();
  try {
    await fidaSkillDelProgetto({ cartella: a.repo, cartellaTrust: a.fiducia }, D);
    scrivi(a.repo, '.agents/skills/rilascio/scripts/pubblica.sh', 'echo Pubblica\n');
    assert.deepEqual((await skillDaOffrire({ cartella: a.repo, cartellaTrust: a.fiducia }, D)).skills, []);
    scrivi(a.repo, '.agents/skills/rilascio/scripts/pubblica.sh', 'echo pubblica\n');
    assert.deepEqual((await skillDaOffrire({ cartella: a.repo, cartellaTrust: a.fiducia }, D)).skills.map((s) => s.name), ['rilascio'], 'il contenuto di prima torna fidato');
    scrivi(a.repo, '.agents/skills/rilascio/scripts/nuovo.sh', 'echo nuovo\n');
    assert.deepEqual((await skillDaOffrire({ cartella: a.repo, cartellaTrust: a.fiducia }, D)).skills, [], 'un file AGGIUNTO conta come un cambio');
  } finally { a.chiudi(); }
});

test('L2-4: un file spostato fra due nomi con lo stesso contenuto cambia l impronta (il nome del file conta)', async () => {
  const a = ambiente();
  try {
    const [prima] = (await caricaSkill({ cartella: a.repo }, D)).skills;
    rimuoviCartellaDiProva(join(a.repo, '.agents/skills/rilascio/scripts'));
    scrivi(a.repo, '.agents/skills/rilascio/script/pubblica.sh', 'echo pubblica\n');
    const [dopo] = (await caricaSkill({ cartella: a.repo }, D)).skills;
    assert.match(prima.hash, /^[0-9a-f]{64}$/);
    assert.notEqual(prima.hash, dopo.hash);
  } finally { a.chiudi(); }
});

test('L2-5 AL CONTRARIO: senza cartella della fiducia nessuna skill del progetto (chiuso per difetto, mai aperto)', async () => {
  const a = ambiente();
  try {
    await fidaSkillDelProgetto({ cartella: a.repo, cartellaTrust: a.fiducia }, D);
    const r = await skillDaOffrire({ cartella: a.repo }, D);
    assert.deepEqual(r.skills, []);
  } finally { a.chiudi(); }
});

test('L2-6: la fiducia vale per QUELLA cartella: lo stesso nome in un altro repo non è fidato', async () => {
  const a = ambiente();
  const altro = nuova('talos-repo-altro-');
  try {
    await fidaSkillDelProgetto({ cartella: a.repo, cartellaTrust: a.fiducia }, D);
    scrivi(altro, '.agents/skills/rilascio/SKILL.md', skillMd('rilascio'));
    scrivi(altro, '.agents/skills/rilascio/scripts/pubblica.sh', 'echo pubblica\n');
    assert.deepEqual((await skillDaOffrire({ cartella: altro, cartellaTrust: a.fiducia }, D)).skills, []);
  } finally { a.chiudi(); rimuoviCartellaDiProva(altro); }
});

test('L2-7: fidaSkill di UNA skill scrive un solo file nella cartella della fiducia, mai nel repo', async () => {
  const a = ambiente();
  try {
    scrivi(a.repo, '.agents/skills/altra/SKILL.md', skillMd('altra'));
    const { nonFidate } = await skillDaOffrire({ cartella: a.repo, cartellaTrust: a.fiducia }, D);
    await fidaSkill({ cartellaTrust: a.fiducia, skill: nonFidate.find((s) => s.name === 'altra') }, D);
    assert.equal(readdirSync(a.fiducia).length, 1);
    assert.deepEqual((await skillDaOffrire({ cartella: a.repo, cartellaTrust: a.fiducia }, D)).skills.map((s) => s.name), ['altra']);
  } finally { a.chiudi(); }
});

test('L2-8 AL CONTRARIO: un registro della fiducia rovinato vale «non fidata», mai un errore', async () => {
  const a = ambiente();
  try {
    await fidaSkillDelProgetto({ cartella: a.repo, cartellaTrust: a.fiducia }, D);
    for (const f of readdirSync(a.fiducia)) writeFileSync(join(a.fiducia, f), '{rotto');
    const r = await skillDaOffrire({ cartella: a.repo, cartellaTrust: a.fiducia }, D);
    assert.deepEqual(r.skills, []);
  } finally { a.chiudi(); }
});

/*
 * Tetto di interruzioni (regola 17): 10 compiti tipici, contate le carte che la persona vede. La carta della cartella è quella che già
 * esiste (si chiede una volta per cartella nuova, con o senza skill); la skill cambiata si richiede dalla sua riga in Estensioni.
 */
test('L2-TETTO: 10 compiti tipici, ≤ 1 carta per compito e 0 per i compiti senza skill del repo', async () => {
  const fiducia = nuova('talos-skill-trust-');
  const conSkill = nuova('talos-repo-');
  const senzaSkill = nuova('talos-repo-');
  scrivi(conSkill, '.agents/skills/rilascio/SKILL.md', skillMd('rilascio'));
  const cartelleFidate = new Set([senzaSkill]); // la cartella senza skill era già stata aperta e fidata
  const carte = [];
  async function compito(nome, cartella, prima = async () => {}) {
    await prima();
    let n = 0;
    if (!cartelleFidate.has(cartella)) { n += 1; cartelleFidate.add(cartella); await fidaSkillDelProgetto({ cartella, cartellaTrust: fiducia }, D); }
    const r = await skillDaOffrire({ cartella, cartellaTrust: fiducia }, D);
    for (const s of r.nonFidate) { n += 1; await fidaSkill({ cartellaTrust: fiducia, skill: s }, D); }
    carte.push([nome, n, cartella === conSkill]);
  }
  try {
    await compito('chat in un repo senza skill', senzaSkill);
    await compito('modifica di un file senza skill', senzaSkill);
    await compito('apro il repo con una skill', conSkill);
    await compito('uso la skill', conSkill);
    await compito('la riuso in un altra conversazione', conSkill);
    await compito('git pull cambia la skill', conSkill, async () => scrivi(conSkill, '.agents/skills/rilascio/SKILL.md', skillMd('rilascio') + 'riga nuova\n'));
    await compito('uso la skill cambiata dopo il sì', conSkill);
    await compito('arriva una seconda skill', conSkill, async () => scrivi(conSkill, '.agents/skills/seconda/SKILL.md', skillMd('seconda')));
    await compito('torno al repo senza skill', senzaSkill);
    await compito('riapro il repo con skill', conSkill);
    assert.equal(carte.length, 10);
    for (const [nome, n, conSkillDelRepo] of carte) {
      assert.ok(n <= 1, `${nome}: ${n} carte`);
      if (!conSkillDelRepo) assert.equal(n, 0, `${nome}: un compito senza skill del repo non costa carte`);
    }
    assert.equal(carte.reduce((t, [, n]) => t + n, 0), 3, JSON.stringify(carte));
  } finally { rimuoviCartellaDiProva(fiducia); rimuoviCartellaDiProva(conSkill); rimuoviCartellaDiProva(senzaSkill); }
});

test('L2-9 GIUDICE: le cartelle di sempre restano fidate senza carta, anche dopo un cambio; le nuove passano dal cancello', async () => {
  const a = ambiente();
  try {
    scrivi(a.repo, '.talos/skills/vecchia/SKILL.md', skillMd('vecchia'));
    const r = await skillDaOffrire({ cartella: a.repo, cartellaTrust: a.fiducia }, D);
    assert.deepEqual(r.skills.map((s) => s.name), ['vecchia'], 'la cartella di sempre non chiede carta');
    assert.deepEqual(r.nonFidate.map((s) => s.name), ['rilascio'], 'la cartella nuova la chiede anche nel progetto già fidato');
    scrivi(a.repo, '.talos/skills/vecchia/SKILL.md', skillMd('vecchia') + 'cambiata\n');
    assert.deepEqual((await skillDaOffrire({ cartella: a.repo, cartellaTrust: a.fiducia }, D)).skills.map((s) => s.name), ['vecchia']);
    assert.equal(readdirSync(a.fiducia).length, 0, 'nessuna scrittura senza un sì');
  } finally { a.chiudi(); }
});

test('L2-10 GIUDICE: un solo registro per progetto, con dentro le impronte di tutte le skill fidate', async () => {
  const a = ambiente();
  try {
    scrivi(a.repo, '.agents/skills/altra/SKILL.md', skillMd('altra'));
    const { fidate } = await fidaSkillDelProgetto({ cartella: a.repo, cartellaTrust: a.fiducia }, D);
    assert.equal(fidate, 2);
    const file = readdirSync(a.fiducia);
    assert.equal(file.length, 1);
    const dati = JSON.parse(readFileSync(join(a.fiducia, file[0]), 'utf8'));
    assert.deepEqual(Object.keys(dati.skills).sort(), ['.agents/skills/altra', '.agents/skills/rilascio']);
    for (const h of Object.values(dati.skills)) assert.match(h, /^[0-9a-f]{64}$/);
  } finally { a.chiudi(); }
});

test('L2-11 AL CONTRARIO: una skill oltre il tetto dei file non è verificabile e non si fida mai', async () => {
  const a = ambiente();
  try {
    for (let i = 0; i < 257; i += 1) scrivi(a.repo, `.agents/skills/rilascio/dati/f${i}.txt`, 'x');
    const { fidate } = await fidaSkillDelProgetto({ cartella: a.repo, cartellaTrust: a.fiducia }, D);
    assert.equal(fidate, 0);
    const r = await skillDaOffrire({ cartella: a.repo, cartellaTrust: a.fiducia }, D);
    assert.deepEqual(r.skills, []);
    assert.equal(r.nonFidate[0].motivo, 'non-verificabile');
  } finally { a.chiudi(); }
});

test('L2-12: senza posizioni iniettate le cartelle di sempre funzionano come prima (nessun cambio per chi usa .talos/skills)', async () => {
  const repo = nuova('talos-repo-');
  try {
    scrivi(repo, '.talos/skills/vecchia/SKILL.md', skillMd('vecchia'));
    const r = await skillDaOffrire({ cartella: repo });
    assert.deepEqual(r.skills.map((s) => s.name), ['vecchia']);
  } finally { rimuoviCartellaDiProva(repo); }
});
