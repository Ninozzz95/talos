import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { releaseReadiness } from '../../cli/scripts/release-plan.mjs';

const read = file => readFileSync(new URL(file, import.meta.url), 'utf8');
const tag = 'desktop-v0.2.8';
const changelog = read('../desktop/CHANGELOG.md');
test('RELEASE-028-01 both desktop manifests match the tag', () => {
  const pkg = JSON.parse(read('../desktop/package.json'));
  const lock = JSON.parse(read('../desktop/package-lock.json'));
  for (const root of [pkg, lock, lock.packages['']]) assert.equal('desktop-v' + root.version, tag);
});
/* The private tree has README-MONOREPO.md beside its own README.md; the public export renames README-MONOREPO.md to README.md and
   .gitignore-pubblico to .gitignore (prepara-monorepo-pubblico.ps1:349), so there only README.md exists and it is the monorepo one.
   README.md is checked in both trees; README-MONOREPO.md is left out only in a tree that is the export, never by a missing file alone
   (CI of PR 125 read the missing file and failed with ENOENT). */
const fromRoot = file => existsSync(new URL('../../' + file, import.meta.url));
const isPublicExport = !fromRoot('README-MONOREPO.md') && !fromRoot('.gitignore-pubblico') && fromRoot('.gitignore');
test('RELEASE-028-00 the README under test exists in this tree (private: both; public export: README.md only)', () => {
  assert.ok(fromRoot('README.md'), 'README.md is missing');
  assert.ok(isPublicExport || fromRoot('README-MONOREPO.md'), 'README-MONOREPO.md is missing from a private tree');
});
for (const name of isPublicExport ? ['README.md'] : ['README-MONOREPO.md', 'README.md']) {
  test('RELEASE-028-01 readiness and compatibility in ' + name, () => {
    const readme = read('../../' + name);
    assert.deepEqual(releaseReadiness({ tag, changelog, readme }), []);
    assert.match(readme, /\*\*0\.2\.8\*\* \(15 December 2026\)/u);
    assert.match(readme, /core of the PC app 0\.2\.7/u);
    assert.match(readme, /core of the PC app 0\.2\.6/u);
    assert.doesNotMatch(readme, /(?:Phone|Telefono)\*\*.*releases\/tag\/desktop-v/u);
    assert.doesNotMatch(readme, /Every write is refused|carry the same core/u);
  });
}
test('RELEASE-028-01 English notes cover Edit and the actual approval limits', () => {
  const notes = changelog.split('## ' + tag)[1].split('\n## desktop-v')[0];
  for (const pattern of [/2026-12-15/u, /Edit/u, /Undo/u, /new block/iu, /long line/iu, /double quotes/iu, /shell/iu]) assert.match(notes, pattern);
  assert.doesNotMatch(notes, /In italiano|not released|planned for 0\.2\.8|never folded|Fixed in 0\.2\.7|TBD/iu);
});
