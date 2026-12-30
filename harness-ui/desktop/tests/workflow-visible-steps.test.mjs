import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

/*
 * 22/12/2026, 0.2.10. In the public checks the first red step hid every step after it: in the 0.2.9 release seven steps of the
 * `desktop` job never ran in two runs, and the reds came out one at a time, one hour each. Every test step after the installation
 * now runs when the run is not cancelled AND the steps it really uses are green. The job stays red with a single red step:
 * nothing here may hide one (`continue-on-error`, `always()`, `|| true`).
 * release.yml is out on purpose: a release stops at its first red.
 * The table is the contract: a new step after the installation is red here until its dependencies are written down.
 */
const { load } = createRequire(import.meta.url)('js-yaml');
const flow = (name) => load(readFileSync(new URL(`../../../.github/workflows/${name}`, import.meta.url), 'utf8'));
const FLOWS = Object.freeze({ 'ci.yml': flow('ci.yml'), 'cli.yml': flow('cli.yml') });
const DESKTOP = "steps.dove.outputs.ci == 'si'";

/* `install`: the steps up to the last installation, which stop at the first red as always (no status function in their `if`).
   `after`: every later step, with the ids it uses directly. A green build already says that its own installation was green. */
const JOBS = Object.freeze([
  { flow: 'ci.yml', job: 'mobile', install: ['actions/checkout', "dove sta l'app", 'actions/setup-node', 'npm ci', 'dipendenze del lanciatore'],
    after: { typecheck: ['dipendenze'], test: ['dipendenze', 'lanciatore'], build: ['dipendenze'], "grafo d'avvio": ['build'] } },
  { flow: 'ci.yml', job: 'android',
    install: ['actions/checkout', "dove sta l'app", 'actions/setup-node', 'actions/setup-java', 'gradle/actions/setup-gradle',
      'il CMake che il motore locale pretende', "l'NDK che il motore locale pretende", 'npm ci'],
    after: { 'build web': ['dipendenze'], 'sync android': ['web'], 'compila tutto, C++ compreso': ['sync'], 'i test Java': ['sync'], 'lint android': ['sync'] } },
  { flow: 'ci.yml', job: 'desktop', where: DESKTOP,
    install: ['actions/checkout', "c'e il desktop in questo repo?", 'actions/setup-node', 'dipendenze dai quattro lock con addon nativi', 'Go 1.27.1 verificato per il server'],
    after: {
      'il browser': ['dipendenze'],
      server: ['go', 'browser'], // chat-files.test.mjs uses the Go helper, chrome-browser.test.mjs opens Chrome for Testing
      'server, il sensore vero da solo': ['dipendenze'],
      kernel: ['dipendenze'],
      'il kernel del repo e quello della fonte': ['dipendenze'],
      'motore del contesto': ['dipendenze'], // its own lock file is one of the four of that step
      'build del frontend': ['dipendenze'],
      'unit del frontend': ['browser', 'build'], // playwright-public-dir.test.mjs reads dist/, the console tests open a browser
      'test puri desktop': ['go', 'build'], // helper-allegati.test.mjs copies the Go helper, public-fresco.test.mjs compares public/
      'guscio Electron reale': ['build'],
    } },
  { flow: 'ci.yml', job: 'browser', install: ['actions/checkout', "dove sta l'app", 'actions/setup-node', 'npm ci', 'il browser'],
    after: { 'build web': ['dipendenze'], e2e: ['browser', 'build'] } },
  { flow: 'cli.yml', job: 'cli-windows', install: ['actions/checkout', 'actions/setup-node', 'install CLI dependencies', 'install TALOS runtime dependencies'],
    after: { 'CLI typecheck': ['dipendenze'], 'CLI build': ['runtime'], 'CLI tests': ['build'] } },
  { flow: 'cli.yml', job: 'cli-desktop-regression', install: ['actions/checkout', 'actions/setup-node', 'install shared runtime dependencies'],
    after: { 'shared runtime boundary': ['dipendenze'], 'M1-E focused kernel tests': ['dipendenze'], 'TALOS kernel source check': ['dipendenze'] } },
]);

const label = (step) => step.name ?? step.uses?.split('@')[0] ?? step.run;
const isUpload = (step) => step.uses?.startsWith('actions/upload-artifact@') === true;
const condition = ({ where }, ids) => ['!cancelled()', ...(where ? [where] : []), ...ids.map((id) => `steps.${id}.outcome == 'success'`)].join(' && ');
const stepsOf = ({ flow: name, job }) => FLOWS[name].jobs[job].steps;

/* What GitHub does with one red step: a condition without a status function gets success() for free. Reads only the forms of the
   table, so an unknown term is an error and not a guess. */
function outcomes(entry, red) {
  const byId = {};
  const byStep = new Map();
  let failed = false;
  for (const step of stepsOf(entry)) {
    const terms = step.if === undefined ? [] : String(step.if).split(' && ');
    const status = terms.some((t) => /^(!cancelled|failure|always|success)\(\)$/u.test(t));
    const runs = (status || !failed) && terms.every((t) => {
      if (t === '!cancelled()' || t === DESKTOP) return true;
      if (t === 'failure()') return failed;
      const need = /^steps\.([A-Za-z_][\w-]*)\.outcome == 'success'$/u.exec(t);
      assert.ok(need, `${entry.job} «${label(step)}»: unknown term «${t}»`);
      return byId[need[1]] === 'success';
    });
    const outcome = runs ? (label(step) === red ? 'failure' : 'success') : 'skipped';
    if (outcome === 'failure') failed = true;
    if (step.id) byId[step.id] = outcome;
    byStep.set(label(step), outcome);
  }
  return { byStep, failed };
}

for (const entry of JOBS) {
  const where = `${entry.flow} ${entry.job}`;

  test(`CI-VISIBLE-STEPS ${where}: every step after the installation waits only for what it uses`, () => {
    const steps = stepsOf(entry);
    assert.deepEqual(steps.filter((s) => !isUpload(s)).map(label), [...entry.install, ...Object.keys(entry.after)],
      'a step was added, removed or moved: write its dependencies in the table');
    for (const step of steps.slice(0, entry.install.length)) {
      assert.doesNotMatch(String(step.if ?? ''), /cancelled\(\)|failure\(\)|always\(\)/u, `«${label(step)}»: an installation stops at the first red`);
    }
    for (const [name, ids] of Object.entries(entry.after)) {
      const index = steps.findIndex((s) => s.name === name);
      assert.equal(steps[index].if, condition(entry, ids), `«${name}»`);
      for (const id of ids) {
        const source = steps.findIndex((s) => s.id === id);
        assert.ok(source >= 0 && source < index, `«${name}» waits for «${id}», which is not a step before it`);
      }
    }
    const ids = steps.map((s) => s.id).filter(Boolean);
    assert.equal(new Set(ids).size, ids.length, 'one id, one step');
  });

  test(`CI-VISIBLE-STEPS ${where}: one red step stops only the steps that use it, and the job stays red`, () => {
    const steps = stepsOf(entry);
    const names = Object.keys(entry.after);
    const idOf = (name) => steps.find((s) => s.name === name).id;
    for (const red of names) {
      const stopped = new Set();
      for (const name of names) {
        if (entry.after[name].some((id) => id === idOf(red) || [...stopped].some((s) => idOf(s) === id))) stopped.add(name);
      }
      const { byStep, failed } = outcomes(entry, red);
      assert.equal(failed, true);
      for (const name of names) {
        const expected = name === red ? 'failure' : stopped.has(name) ? 'skipped' : 'success';
        assert.equal(byStep.get(name), expected, `«${red}» red: «${name}»`);
      }
    }
    // the first real installation red: no test runs on an empty tree
    const { byStep } = outcomes(entry, label(steps.find((s) => s.id === 'dipendenze')));
    for (const name of names) assert.equal(byStep.get(name), 'skipped', `installation red: «${name}»`);
  });
}

test('CI-VISIBLE-STEPS: nothing in ci.yml and cli.yml can turn a red step green', () => {
  /* `|| true` stays only where it does not cover a result: the two SDK installations check the folder right after. */
  const SDK = new Set(['il CMake che il motore locale pretende', "l'NDK che il motore locale pretende"]);
  for (const [name, content] of Object.entries(FLOWS)) {
    for (const [jobName, job] of Object.entries(content.jobs)) {
      assert.equal(Object.hasOwn(job, 'continue-on-error'), false, `${name} ${jobName}`);
      assert.doesNotMatch(String(job.if ?? ''), /always\(\)/u, `${name} ${jobName}`);
      for (const step of job.steps ?? []) {
        const at = `${name} ${jobName} «${label(step)}»`;
        assert.equal(Object.hasOwn(step, 'continue-on-error'), false, at);
        assert.doesNotMatch(String(step.if ?? ''), /always\(\)/u, at);
        if (!SDK.has(step.name)) assert.doesNotMatch(String(step.run ?? ''), /\|\|\s*(?:true|:)(?:\s|$)/u, at);
      }
    }
  }
  const covered = JOBS.map((e) => `${e.flow} ${e.job}`);
  const withSteps = Object.entries(FLOWS).flatMap(([name, c]) => Object.entries(c.jobs).filter(([, j]) => j.steps).map(([j]) => `${name} ${j}`));
  assert.deepEqual(withSteps.filter((j) => !covered.includes(j)), ['ci.yml cli-dove'], 'a new job is written in the table (cli-dove only asks the checkout)');
});
