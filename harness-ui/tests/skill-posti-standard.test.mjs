/*
 * Riga 117, lotto L1 (owner 16/12/2026, proposta C; giudice 16/12 21:03): le skill nei posti standard.
 * - `.agents/skills` e `.claude/skills` del progetto, dalla cartella di lavoro fino alla radice git (Codex
 *   `ext/skills/src/host_roots.rs:244-249`; Hermes `agent/skill_utils.py:509-511`, radice = il `.git` più vicino): cartelle NUOVE,
 *   chiedono la carta una volta anche nei progetti già fidati.
 * - Le cartelle dell'utente `~/.talos/skills` e `~/.agents/skills`: fidate (le ha messe la persona). Qui la casa è SEMPRE una
 *   cartella temporanea passata con `casa`, mai la casa vera.
 * - Il progetto vince sull'utente; due skill DIVERSE con lo stesso nome allo stesso livello si rifiutano entrambe, con una frase
 *   (Hermes `agent/skill_utils.py:507`, «ambiguous»); una copia identica non è un conflitto (`:501`). Una skill malformata non fa
 *   cadere le altre.
 */
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync, readdirSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { caricaSkill, skillDaOffrire, fidaSkill, fidaSkillDelProgetto } from '../src/skill-registry.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

const nuova = (p) => realpathSync(mkdtempSync(join(tmpdir(), p)));
const scrivi = (base, rel, testo) => { const f = join(base, rel); mkdirSync(join(f, '..'), { recursive: true }); writeFileSync(f, testo); };
const skillMd = (nome, corpo = `Corpo di ${nome}.`) => `---\nname: ${nome}\ndescription: skill ${nome}\n---\n${corpo}\n`;

/** Un progetto, una casa finta e la cartella della fiducia, tutti temporanei. */
function ambiente() {
  const cartelle = [nuova('talos-l1-repo-'), nuova('talos-l1-casa-'), nuova('talos-l1-trust-')];
  const [repo, casa, fiducia] = cartelle;
  return { repo, casa, fiducia, D: { casa }, chiudi: () => { for (const c of cartelle) rimuoviCartellaDiProva(c); } };
}
const nomi = (xs) => xs.map((s) => s.name);

test('L1-ROSSA-1: .agents/skills e .claude/skills del progetto si leggono, e chiedono la carta', async () => {
  const a = ambiente();
  try {
    scrivi(a.repo, '.agents/skills/uno/SKILL.md', skillMd('uno'));
    scrivi(a.repo, '.claude/skills/due/SKILL.md', skillMd('due'));
    const { skills, errori } = await caricaSkill({ cartella: a.repo }, a.D);
    assert.deepEqual(nomi(skills), ['due', 'uno']);
    assert.deepEqual(errori, []);
    for (const s of skills) { assert.equal(s.coperta, false); assert.equal(s.livello, 'progetto'); }
    const r = await skillDaOffrire({ cartella: a.repo, cartellaTrust: a.fiducia }, a.D);
    assert.deepEqual(r.skills, [], 'una cartella nuova chiede la carta');
    assert.deepEqual(nomi(r.nonFidate).sort(), ['due', 'uno']);
  } finally { a.chiudi(); }
});

test('L1-ROSSA-2: si sale dalla cartella di lavoro fino alla radice git, mai oltre', async () => {
  const a = ambiente();
  try {
    const radice = join(a.repo, 'progetto');
    mkdirSync(join(radice, '.git'), { recursive: true });
    const lavoro = join(radice, 'pacchetti', 'app');
    mkdirSync(lavoro, { recursive: true });
    scrivi(radice, '.agents/skills/in-radice/SKILL.md', skillMd('in-radice'));
    scrivi(radice, 'pacchetti/.claude/skills/in-mezzo/SKILL.md', skillMd('in-mezzo'));
    scrivi(lavoro, '.agents/skills/qui/SKILL.md', skillMd('qui'));
    scrivi(a.repo, '.agents/skills/fuori/SKILL.md', skillMd('fuori')); // sopra la radice git: mai letta
    const { skills } = await caricaSkill({ cartella: lavoro }, a.D);
    assert.deepEqual(nomi(skills), ['in-mezzo', 'in-radice', 'qui']);
    for (const s of skills) assert.equal(s.radice, radice, 'la radice della fiducia è la radice git');
  } finally { a.chiudi(); }
});

test('L1-3 AL CONTRARIO: senza .git si legge solo la cartella di lavoro, niente cartelle dei genitori', async () => {
  const a = ambiente();
  try {
    const lavoro = join(a.repo, 'sotto');
    mkdirSync(lavoro, { recursive: true });
    scrivi(a.repo, '.agents/skills/genitore/SKILL.md', skillMd('genitore'));
    scrivi(lavoro, '.claude/skills/qui/SKILL.md', skillMd('qui'));
    const { skills } = await caricaSkill({ cartella: lavoro }, a.D);
    assert.deepEqual(nomi(skills), ['qui']);
    assert.equal(skills[0].radice, lavoro);
  } finally { a.chiudi(); }
});

test('L1-4: un .git che è un FILE (worktree) segna la radice come una cartella .git', async () => {
  const a = ambiente();
  try {
    writeFileSync(join(a.repo, '.git'), 'gitdir: altrove\n');
    const lavoro = join(a.repo, 'src');
    mkdirSync(lavoro, { recursive: true });
    scrivi(a.repo, '.agents/skills/radice/SKILL.md', skillMd('radice'));
    const { skills } = await caricaSkill({ cartella: lavoro }, a.D);
    assert.deepEqual(nomi(skills), ['radice']);
  } finally { a.chiudi(); }
});

test('L1-ROSSA-5: le cartelle utente ~/.talos/skills e ~/.agents/skills sono fidate senza carta; ~/.claude/skills no', async () => {
  const a = ambiente();
  try {
    scrivi(a.casa, '.talos/skills/mia/SKILL.md', skillMd('mia'));
    scrivi(a.casa, '.agents/skills/mia-due/SKILL.md', skillMd('mia-due'));
    scrivi(a.casa, '.claude/skills/di-claude/SKILL.md', skillMd('di-claude'));
    const r = await skillDaOffrire({ cartella: a.repo, cartellaTrust: a.fiducia }, a.D);
    assert.deepEqual(nomi(r.skills), ['mia', 'mia-due']);
    for (const s of r.skills) assert.equal(s.livello, 'utente');
    assert.deepEqual(r.nonFidate, []);
    assert.equal(readdirSync(a.fiducia).length, 0, 'nessuna scrittura della fiducia per le skill dell utente');
  } finally { a.chiudi(); }
});

test('L1-6: il progetto vince sull utente a parità di nome', async () => {
  const a = ambiente();
  try {
    scrivi(a.casa, '.talos/skills/rilascio/SKILL.md', skillMd('rilascio', 'Versione della persona.'));
    scrivi(a.repo, '.talos/skills/rilascio/SKILL.md', skillMd('rilascio', 'Versione del progetto.'));
    const { skills, errori } = await caricaSkill({ cartella: a.repo }, a.D);
    assert.equal(skills.length, 1);
    assert.equal(skills[0].livello, 'progetto');
    assert.match(skills[0].corpo, /Versione del progetto/);
    assert.deepEqual(errori, [], 'la precedenza fra livelli non è un errore');
  } finally { a.chiudi(); }
});

test('L1-ROSSA-7: due skill DIVERSE con lo stesso nome nello stesso livello si rifiutano entrambe; le altre restano', async () => {
  const a = ambiente();
  try {
    scrivi(a.repo, '.agents/skills/rilascio/SKILL.md', skillMd('rilascio', 'Prima.'));
    scrivi(a.repo, '.claude/skills/rilascio-due/SKILL.md', skillMd('rilascio', 'Seconda.'));
    scrivi(a.repo, '.agents/skills/altra/SKILL.md', skillMd('altra'));
    const { skills, errori } = await caricaSkill({ cartella: a.repo }, a.D);
    assert.deepEqual(nomi(skills), ['altra']);
    assert.equal(errori.length, 1);
    assert.equal(errori[0].codice, 'SKILL_CONFLICT');
    assert.equal(errori[0].fraseChiave, 'server.skill.load.conflict');
    assert.equal(errori[0].fraseParams.nome, 'rilascio');
    assert.match(errori[0].frase, /rilascio/);
    assert.match(errori[0].fraseParams.percorsi, /\.agents\/skills\/rilascio/);
    assert.match(errori[0].fraseParams.percorsi, /\.claude\/skills\/rilascio-due/);
  } finally { a.chiudi(); }
});

test('L1-7-BIS: lo stesso nome con un id diverso dentro le cartelle utente è un conflitto anche lì', async () => {
  const a = ambiente();
  try {
    scrivi(a.casa, '.talos/skills/x/SKILL.md', skillMd('mia', 'Uno.'));
    scrivi(a.casa, '.agents/skills/y/SKILL.md', skillMd('mia', 'Due.'));
    const { skills, errori } = await caricaSkill({ cartella: a.repo }, a.D);
    assert.deepEqual(skills, []);
    assert.equal(errori[0].codice, 'SKILL_CONFLICT');
  } finally { a.chiudi(); }
});

test('L1-8 AL CONTRARIO: una copia IDENTICA della stessa skill in due cartelle non è un conflitto', async () => {
  const a = ambiente();
  try {
    scrivi(a.repo, '.agents/skills/rilascio/SKILL.md', skillMd('rilascio'));
    scrivi(a.repo, '.claude/skills/rilascio/SKILL.md', skillMd('rilascio'));
    const { skills, errori } = await caricaSkill({ cartella: a.repo }, a.D);
    assert.deepEqual(nomi(skills), ['rilascio']);
    assert.deepEqual(errori, []);
  } finally { a.chiudi(); }
});

test('L1-ROSSA-9: una skill malformata non fa cadere le altre, e resta detta', async () => {
  const a = ambiente();
  try {
    scrivi(a.repo, '.talos/skills/rotta/SKILL.md', 'niente frontmatter\n');
    scrivi(a.repo, '.talos/skills/buona/SKILL.md', skillMd('buona'));
    scrivi(a.casa, '.agents/skills/mia/SKILL.md', '---\nname: mia\n---\nsenza descrizione\n');
    const { skills, errori } = await caricaSkill({ cartella: a.repo }, a.D);
    assert.deepEqual(nomi(skills), ['buona']);
    assert.deepEqual(errori.map((e) => [e.id, e.codice]).sort(), [['mia', 'SKILL_MALFORMED'], ['rotta', 'SKILL_MALFORMED']]);
    for (const e of errori) { assert.equal(e.fraseChiave, 'server.skill.load.malformed'); assert.equal(typeof e.dettaglio, 'string'); }
    const r = await skillDaOffrire({ cartella: a.repo, cartellaTrust: a.fiducia }, a.D);
    assert.deepEqual(nomi(r.skills), ['buona']);
    assert.equal(r.errori.length, 2);
  } finally { a.chiudi(); }
});

test('L1-10: il sì del progetto si raggruppa per radice: un registro per la radice git, le skill della radice fidate da una sottocartella', async () => {
  const a = ambiente();
  try {
    mkdirSync(join(a.repo, '.git'));
    const lavoro = join(a.repo, 'app');
    scrivi(a.repo, '.agents/skills/radice/SKILL.md', skillMd('radice'));
    scrivi(lavoro, '.claude/skills/app/SKILL.md', skillMd('app'));
    const { fidate } = await fidaSkillDelProgetto({ cartella: lavoro, cartellaTrust: a.fiducia }, a.D);
    assert.equal(fidate, 2);
    assert.equal(readdirSync(a.fiducia).length, 1, 'un solo registro: quello della radice git');
    assert.deepEqual(nomi((await skillDaOffrire({ cartella: lavoro, cartellaTrust: a.fiducia }, a.D)).skills), ['app', 'radice']);
    const dallaRadice = await skillDaOffrire({ cartella: a.repo, cartellaTrust: a.fiducia }, a.D);
    assert.deepEqual(nomi(dallaRadice.skills), ['radice'], 'la stessa radice, la stessa fiducia');
  } finally { a.chiudi(); }
});

test('L1-11 AL CONTRARIO: se la cartella di lavoro è la casa, ~/.agents/skills resta dell utente e non chiede carta', async () => {
  const a = ambiente();
  try {
    scrivi(a.casa, '.agents/skills/mia/SKILL.md', skillMd('mia'));
    const { skills, errori } = await caricaSkill({ cartella: a.casa }, a.D);
    assert.deepEqual(nomi(skills), ['mia']);
    assert.equal(skills[0].livello, 'utente');
    assert.deepEqual(errori, []);
  } finally { a.chiudi(); }
});

test('L1-12: con casa = null nessuna cartella utente si legge (prove e superfici senza casa)', async () => {
  const a = ambiente();
  try {
    scrivi(a.casa, '.talos/skills/mia/SKILL.md', skillMd('mia'));
    const { skills } = await caricaSkill({ cartella: a.repo }, { casa: null });
    assert.deepEqual(skills, []);
  } finally { a.chiudi(); }
});

test('L1-TETTO: 10 compiti tipici, ≤ 1 carta per compito e 0 senza skill del repo (skill dell utente comprese)', async () => {
  const a = ambiente();
  const senzaSkill = nuova('talos-l1-vuoto-');
  scrivi(a.casa, '.talos/skills/mia/SKILL.md', skillMd('mia')); // la persona ha le sue skill: mai una carta
  scrivi(a.repo, '.talos/skills/vecchia/SKILL.md', skillMd('vecchia')); // cartella di sempre: coperta
  const cartelleFidate = new Set([senzaSkill, a.repo]); // progetti già fidati prima dell aggiornamento
  const carte = [];
  async function compito(nome, cartella, prima = async () => {}) {
    await prima();
    let n = 0;
    if (!cartelleFidate.has(cartella)) { n += 1; cartelleFidate.add(cartella); await fidaSkillDelProgetto({ cartella, cartellaTrust: a.fiducia }, a.D); }
    const r = await skillDaOffrire({ cartella, cartellaTrust: a.fiducia }, a.D);
    if (r.nonFidate.length > 0) { n += 1; for (const s of r.nonFidate) await fidaSkill({ cartellaTrust: a.fiducia, skill: s }, a.D); }
    assert.ok(r.skills.some((s) => s.name === 'mia'), `${nome}: la skill della persona c è sempre`);
    carte.push([nome, n, cartella === a.repo]);
  }
  try {
    await compito('chat in un repo senza skill', senzaSkill);
    await compito('apro il repo già fidato con la cartella di sempre', a.repo);
    await compito('arrivano .agents e .claude dal git pull', a.repo, async () => {
      scrivi(a.repo, '.agents/skills/uno/SKILL.md', skillMd('uno'));
      scrivi(a.repo, '.claude/skills/due/SKILL.md', skillMd('due'));
    });
    await compito('uso le skill', a.repo);
    await compito('altra conversazione nello stesso repo', a.repo);
    await compito('cambia la skill di sempre', a.repo, async () => scrivi(a.repo, '.talos/skills/vecchia/SKILL.md', skillMd('vecchia', 'nuovo')));
    await compito('cambia una skill nuova', a.repo, async () => scrivi(a.repo, '.claude/skills/due/SKILL.md', skillMd('due', 'nuovo')));
    await compito('torno al repo senza skill', senzaSkill);
    await compito('la persona aggiunge una sua skill', senzaSkill, async () => scrivi(a.casa, '.agents/skills/mia-due/SKILL.md', skillMd('mia-due')));
    await compito('riapro il repo', a.repo);
    assert.equal(carte.length, 10);
    for (const [nome, n, conSkillDelRepo] of carte) {
      assert.ok(n <= 1, `${nome}: ${n} carte`);
      if (!conSkillDelRepo) assert.equal(n, 0, `${nome}: senza skill del repo nessuna carta`);
    }
    assert.equal(carte.reduce((t, [, n]) => t + n, 0), 2, JSON.stringify(carte));
  } finally { a.chiudi(); rimuoviCartellaDiProva(senzaSkill); }
});
