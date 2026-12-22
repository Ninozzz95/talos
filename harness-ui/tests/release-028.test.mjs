import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { releaseReadiness } from '../../cli/scripts/release-plan.mjs';

const read = file => readFileSync(new URL(file, import.meta.url), 'utf8');
const tag = 'desktop-v0.2.8';
const changelog = read('../desktop/CHANGELOG.md');
/* The manifests follow the release being cut: the newest dated `## desktop-v` section of the changelog. Pinned to 0.2.8 it
   went red at the 0.2.9 bump (4b52d8588); now it reads the tag from the changelog, which must still be 0.2.8 or later and must
   still keep the dated 0.2.8 section below it. A manifest left behind a changelog bump, or the reverse, stays red. */
const newestTag = /^## (desktop-v\d+\.\d+\.\d+) — \d{4}-\d{2}-\d{2}$/mu.exec(changelog)?.[1] ?? null;
const versionParts = t => t.slice('desktop-v'.length).split('.').map(Number);
const notOlder = (a, b) => { const [x, y] = [versionParts(a), versionParts(b)]; const i = x.findIndex((n, k) => n !== y[k]); return i < 0 || x[i] > y[i]; };
test('RELEASE-028-01 both desktop manifests match the tag', () => {
  const pkg = JSON.parse(read('../desktop/package.json'));
  const lock = JSON.parse(read('../desktop/package-lock.json'));
  assert.ok(newestTag, 'the desktop changelog has no dated desktop-v section');
  assert.ok(notOlder(newestTag, tag), `${newestTag} is older than ${tag}`);
  assert.match(changelog, new RegExp('^## ' + tag.replace(/\./gu, '\\.') + ' — \\d{4}-\\d{2}-\\d{2}$', 'mu'));
  for (const root of [pkg, lock, lock.packages['']]) assert.equal('desktop-v' + root.version, newestTag);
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
/* Like the manifests, the README follows the release being cut. Pinned to 0.2.8 and to 15 December it went red twice: at the
   English-only documents (80d813621, 0.2.8 dated 16 December, the day its tag was published) and at the 0.2.9 bump (4b52d8588),
   where DOC-04 wants the Latest release row on 0.2.9. Now the readiness runs on the newest dated changelog section, and the row
   must carry that version with the changelog's own date written out: a README left behind the changelog, or with another date,
   stays red. */
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const newestDate = newestTag && new RegExp('^## ' + newestTag.replace(/\./gu, '\\.') + ' — (\\d{4})-(\\d{2})-(\\d{2})$', 'mu').exec(changelog);
const writtenOut = d => `${Number(d[3])} ${MONTHS[Number(d[2]) - 1]} ${d[1]}`;
for (const name of isPublicExport ? ['README.md'] : ['README-MONOREPO.md', 'README.md']) {
  test('RELEASE-028-01 readiness and compatibility in ' + name, () => {
    const readme = read('../../' + name);
    assert.ok(newestTag && newestDate, 'the desktop changelog has no dated desktop-v section');
    assert.ok(notOlder(newestTag, tag), `${newestTag} is older than ${tag}`);
    assert.deepEqual(releaseReadiness({ tag: newestTag, changelog, readme }), []);
    const version = newestTag.slice('desktop-v'.length);
    assert.ok(readme.includes(`**${version}** (${writtenOut(newestDate)})`), `the Latest release row names **${version}** (${writtenOut(newestDate)})`);
    assert.match(readme, /core of the PC app 0\.2\.7/u);
    assert.match(readme, /core of the PC app 0\.2\.6/u);
    assert.doesNotMatch(readme, /(?:Phone|Telefono)\*\*.*releases\/tag\/desktop-v/u);
    assert.doesNotMatch(readme, /Every write is refused|carry the same core/u);
  });
}
/* The 0.2.8 notes stay pinned to 0.2.8: they are its released text. Its date is 16 December 2026, the day the tag was published
   (80d813621, owner rule on public documents, request register lines 273 and 292); the date must sit on the heading itself. */
test('RELEASE-028-01 English notes cover Edit and the actual approval limits', () => {
  assert.match(changelog, /^## desktop-v0\.2\.8 — 2026-12-16$/mu);
  const notes = changelog.split('## ' + tag)[1].split('\n## desktop-v')[0];
  for (const pattern of [/2026-12-16/u, /Edit/u, /Undo/u, /new block/iu, /long line/iu, /double quotes/iu, /shell/iu]) assert.match(notes, pattern);
  assert.doesNotMatch(notes, /In italiano|not released|planned for 0\.2\.8|never folded|Fixed in 0\.2\.7|TBD/iu);
});
