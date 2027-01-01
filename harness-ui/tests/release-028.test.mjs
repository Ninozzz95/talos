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
/* Which core each product runs. Pinned by hand to 0.2.7 and 0.2.6 it went red when phone 0.1.56 moved to the core of 0.2.10 and the
   README rightly dropped 0.2.6. Now every «core of the PC app X» is checked against where that version is decided: for the CLI its
   package.json and the changelog section of that version, for a phone its own section of the root changelog. The phone named is the
   published one (the Latest release row) or the one being cut (the newest section): for the latter the pin of the core counts too. */
const CORE_SOURCES = { cli: JSON.parse(read('../../cli/package.json')).version, cliChangelog: read('../../cli/CHANGELOG.md'),
  phoneChangelog: read('../../CHANGELOG.md'), pin: JSON.parse(read('../../mobile/nucleo-del-pc-uscito.json')).pc };
const sectionOf = (text, heading) => text.split(/^(?=## )/mu).find(s => s.startsWith(`## ${heading}`) && !/^[\d.]/u.test(s.slice(heading.length + 3))) ?? '';
const coreIn = section => /core\s+of\s+the\s+(?:TALOS\s+PC|computer)\s+app\s+(\d+\.\d+\.\d+)/u.exec(section.replace(/^[\s\S]*?(?=Code (?:runs|stays)\s+on\s+the\s+core)/u, ''))?.[1] ?? null;
function wrongCores(readme, { cli, cliChangelog, phoneChangelog, pin }) {
  const text = readme.replace(/\s+/gu, ' ');
  const wrong = [];
  const check = (who, written, real) => { if (!real || written !== real) wrong.push(`${who}: wrote ${written}, the source says ${real}`); };
  const phoneCore = v => coreIn(sectionOf(phoneChangelog, `mobile-v${v}`));
  const CORE = 'the core of the PC app (\\d+\\.\\d+\\.\\d+)';
  const ofCli = new RegExp(`CLI (\\d+\\.\\d+\\.\\d+) uses ${CORE}`, 'u').exec(text);
  const ofPhone = new RegExp(`Code on phone (\\d+\\.\\d+\\.\\d+) uses ${CORE}`, 'u').exec(text);
  const before = new RegExp(`\\((\\d+\\.\\d+\\.\\d+) used ${CORE}\\)`, 'u').exec(text);
  const levels = new RegExp(`\\*\\*On the phone\\*\\*, [^.]*? on ${CORE}`, 'u').exec(text);
  if (!ofCli || !ofPhone) return ['the README does not say which core the CLI and the phone use'];
  check('CLI version', ofCli[1], cli);
  check(`CLI ${ofCli[1]}`, ofCli[2], coreIn(sectionOf(cliChangelog, `talos-cli-v${ofCli[1]}`)));
  const newest = /^## mobile-v(\d+\.\d+\.\d+)/mu.exec(phoneChangelog)?.[1];
  const published = /^\| Latest release \|[^|]*\|[^|]*\| \*\*(\d+\.\d+\.\d+)\*\*/mu.exec(readme)?.[1];
  if (ofPhone[1] !== newest && ofPhone[1] !== published) wrong.push(`phone ${ofPhone[1]} is neither the published ${published} nor the newest ${newest}`);
  check(`phone ${ofPhone[1]}`, ofPhone[2], phoneCore(ofPhone[1]));
  if (ofPhone[1] === newest && newest !== published) check('pin of the phone', ofPhone[2], pin);
  if (before) check(`phone ${before[1]}`, before[2], phoneCore(before[1]));
  if (levels) check('levels on the phone', levels[1], ofPhone[2]);
  const claims = text.match(/core of the PC app \d/gu).length;
  const checked = 2 + (before ? 1 : 0) + (levels ? 1 : 0);
  if (claims !== checked) wrong.push(`${claims} sentences name a core, ${checked} are checked`);
  return wrong;
}
test('RELEASE-028-02 a README that names a wrong core, or a phone left behind, is caught', () => {
  const sources = { cli: '0.7.3', cliChangelog: '## talos-cli-v0.7.3 — 2026-12-12\n\nwith the core of the TALOS PC app 0.2.7: x\n\n## talos-cli-v0.7.2\n\ncore of the TALOS PC app 0.2.6',
    phoneChangelog: '## mobile-v0.1.56\n\n- **Code runs on the core of the computer app 0.2.10.** x\n\n## mobile-v0.1.54\n\nas the core of the computer app 0.2.6\n- **Code runs on the core of the computer app 0.2.9.** x\n', pin: '0.2.10' };
  const good = '| Latest release | **0.2.10** (d) | **0.7.3** (d) | **0.1.54** (d) |\n\nCLI 0.7.3 uses the core of the PC app 0.2.7. Code on phone 0.1.56 uses the core of the PC app 0.2.10\n(0.1.54 used the core of the PC app 0.2.9).\n\n**On the phone**, Code has the levels, on the core of the PC app 0.2.10: x\n';
  assert.deepEqual(wrongCores(good, sources), []);
  const red = (from, to, src = sources) => { const text = good.replace(from, to); assert.notEqual(wrongCores(text, src).length, 0, `${from} -> ${to}`); };
  red('app 0.2.7.', 'app 0.2.6.');
  red('CLI 0.7.3 uses', 'CLI 0.7.2 uses');
  red('uses the core of the PC app 0.2.10', 'uses the core of the PC app 0.2.9');
  red('app 0.2.9)', 'app 0.2.6)');
  red('levels, on the core of the PC app 0.2.10', 'levels, on the core of the PC app 0.2.9');
  red('**0.1.54** (d)', '**0.1.56** (d)', { ...sources, phoneChangelog: sources.phoneChangelog.replace('0.2.10', '0.2.9') });
  red('phone 0.1.56 uses the core of the PC app 0.2.10', 'phone 0.1.53 uses the core of the PC app 0.2.6');
  red(': x\n', ': x. Also the core of the PC app 0.2.1\n');
  red(/^$/u, '', { ...sources, pin: '0.2.9' });
  const lagging = good.replace('phone 0.1.56 uses the core of the PC app 0.2.10', 'phone 0.1.54 uses the core of the PC app 0.2.9').replace('levels, on the core of the PC app 0.2.10', 'levels, on the core of the PC app 0.2.9');
  assert.deepEqual(wrongCores(lagging, sources), [], 'before the phone is out, the published phone is still the truth');
  assert.notEqual(wrongCores(lagging.replace('**0.1.54** (d)', '**0.1.56** (d)'), sources).length, 0, 'once it is out, the old phone is red');
});
for (const name of isPublicExport ? ['README.md'] : ['README-MONOREPO.md', 'README.md']) {
  test('RELEASE-028-01 readiness and compatibility in ' + name, () => {
    const readme = read('../../' + name);
    assert.ok(newestTag && newestDate, 'the desktop changelog has no dated desktop-v section');
    assert.ok(notOlder(newestTag, tag), `${newestTag} is older than ${tag}`);
    assert.deepEqual(releaseReadiness({ tag: newestTag, changelog, readme }), []);
    const version = newestTag.slice('desktop-v'.length);
    assert.ok(readme.includes(`**${version}** (${writtenOut(newestDate)})`), `the Latest release row names **${version}** (${writtenOut(newestDate)})`);
    assert.deepEqual(wrongCores(readme, CORE_SOURCES), []);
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
