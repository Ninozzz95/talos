/**
 * Riga 0.2.9 (giudice 17/12/2026 10:48): `.husky`, `.vscode`, `.idea` e `.github` alla radice del progetto sono cartelle di controllo
 * anche sul PC, come nella CLI (`cli/src/security/permission-engine.ts:118`, PROTECTED_PROJECT_ROOTS) e in Claude Code
 * (CHANGELOG: «Added `.husky` to protected directories (acceptEdits mode)»; `.vscode/` fra i percorsi protetti).
 * `.husky/pre-commit` gira al prossimo commit della persona e `.vscode/tasks.json` (runOn folderOpen) all'apertura della cartella:
 * una scrittura del modello lì è la stessa classe del gancio di git. In Accesso pieno resta tutto com'era (decisione 155):
 * questa funzione lì non si chiama.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ePercorsoDiControllo, eGancioOConfigurazioneDiGit, FILE_DI_CONTROLLO } from '../src/path-policy.mjs';

const progetto = () => mkdtempSync(join(tmpdir(), 'talos-cartelle-protette-'));

const ALLA_RADICE = ['.husky/pre-commit', '.husky/_/h', '.vscode/tasks.json', '.vscode/settings.json', '.vscode/launch.json',
  '.idea/workspace.xml', '.github/workflows/ci.yml', '.github/hooks/x.sh'];

test('PROTETTE-01 — le quattro cartelle sono nominate a mano nell elenco (un elenco che le perde fa diventare rossa questa prova)', () => {
  for (const c of ['.husky', '.vscode', '.idea', '.github']) assert.ok(FILE_DI_CONTROLLO.cartelleAllaRadice.includes(c), c);
});

test('PROTETTE-02 — alla radice del progetto una scrittura in .husky, .vscode, .idea, .github è controllo', () => {
  const cartella = progetto();
  for (const p of ALLA_RADICE) assert.equal(ePercorsoDiControllo(cartella, p), true, p);
});

test('PROTETTE-03 — grafie di Windows: maiuscole e barre rovesciate chiedono lo stesso', () => {
  const cartella = progetto();
  const w = { piattaforma: 'win32' };
  for (const p of ['.HUSKY/pre-commit', '.VSCode\\tasks.json', '.Idea/workspace.xml', '.GitHub\\workflows\\ci.yml']) {
    assert.equal(ePercorsoDiControllo(cartella, p, w), true, p);
  }
});

test('PROTETTE-04 al contrario — fuori dalla radice e nomi simili restano liberi (decisione 375: nessuna carta in più)', () => {
  const cartella = progetto();
  for (const p of ['pacchetti/web/.vscode/settings.json', 'src/.husky/x', 'husky/pre-commit', 'vscode/tasks.json', 'docs/.github.md',
    '.githooks/pre-commit', 'src/a.js', 'README.md', '.gitignore']) {
    assert.equal(ePercorsoDiControllo(cartella, p), false, p);
  }
});

test('PROTETTE-05 — Accesso pieno: la regola dei ganci di git (7c) non si allarga a queste cartelle', () => {
  const cartella = progetto();
  for (const p of ALLA_RADICE) assert.equal(eGancioOConfigurazioneDiGit(cartella, p), false, p);
});
