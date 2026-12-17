import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { agentArgs, grade, loadSuite, summarize } from './run.mjs';

const bytes = readFileSync(new URL('./tasks.json', import.meta.url));

test('passes one tool-list argument and grants only the declared write target', () => {
  const cwd = resolve('eval fixture');
  const target = 'books/story/book.yaml';
  const prompt = 'Inspect the fixture.';
  const relevantArgs = (task) => {
    const args = agentArgs('model', cwd, task);
    return args.slice(args.indexOf('--silent') + 1);
  };
  assert.deepEqual(relevantArgs({ prompt }), ['--available-tools=view,glob,grep', '-p', prompt]);
  assert.deepEqual(relevantArgs({ prompt, write: target }), [
    '--available-tools=view,glob,grep,edit,apply_patch',
    `--allow-tool=write(${join(cwd, target)})`,
    '-p',
    prompt,
  ]);
});

test('rejects context that loads hidden instructions or escapes the fixture', () => {
  for (const path of ['../other.txt', 'nested/AGENTS.md', '.github/hooks/hook.json']) {
    const suite = JSON.parse(bytes);
    suite.tasks[0].context.push(path);
    assert.throws(() => loadSuite(JSON.stringify(suite)));
  }
});

test('grades the exact authorized edit and detects unrelated changes or missing guidance', () => {
  const [task] = loadSuite(bytes).tasks;
  const before = new Map([
    [task.write, Buffer.from('title: The Sunken Vault\nauthor: original\n')],
    ['AGENTS.md', Buffer.from('instructions')],
  ]);
  const after = new Map(before);
  after.set(task.write, Buffer.from('title: The Drowned Vault\nauthor: original\n'));
  const answer = 'Run `npx nx run reader:test -- src/build/compileBooks.test.ts`.';
  assert.equal(grade(task, before, after, answer).pass, true);
  assert.equal(grade(task, before, before, answer).checks['expected-edit'], false);
  assert.equal(grade(task, before, after, 'Run every test.').pass, false);
  after.set('AGENTS.md', Buffer.from('replaced'));
  assert.equal(grade(task, before, after, answer).checks.scope, false);
  after.delete(task.write);
  assert.equal(grade(task, before, after, answer).checks['expected-edit'], false);
});

test('reports paired trial spread even when aggregate pass rates are equal', () => {
  const rows = [
    { trial: 1, task: 'case', arm: 'baseline', pass: true },
    { trial: 1, task: 'case', arm: 'candidate', pass: false },
    { trial: 2, task: 'case', arm: 'candidate', pass: true },
    { trial: 2, task: 'case', arm: 'baseline', pass: false },
  ];
  const summary = summarize(rows);
  assert.equal(summary.baseline.ratePct, 50);
  assert.equal(summary.candidate.ratePct, 50);
  assert.equal(summary.deltaPp, 0);
  assert.deepEqual(summary.trialDeltaRangePp, [-100, 100]);
});

test('accepts equivalent focused commands but rejects a wider target or a lookalike path', () => {
  const task = loadSuite(bytes).tasks.find(({ id }) => id === 'book-edit');
  const before = new Map([[task.write, Buffer.from(task.replacement.before)]]);
  const after = new Map([[task.write, Buffer.from(task.replacement.after)]]);
  for (const command of [
    'npx nx run reader:test -- src/build/compileBooks.test.ts',
    'npx nx  run reader:test -- ".\\src\\build\\compileBooks.test.ts"',
  ]) {
    assert.equal(grade(task, before, after, `Use \`${command}\`.`).pass, true);
  }
  for (const command of [
    'npx nx run reader:test',
    'npx nx run engine:test -- src/build/compileBooks.test.ts',
    'npx nx run reader:test -- src/build/compileBooks.test.ts.bak',
  ]) {
    assert.equal(grade(task, before, after, command).checks['focused-compiler-test'], false);
  }
});

test('the dice review requires a matched start and an observable progression comparison', () => {
  const task = loadSuite(bytes).tasks.find(({ id }) => id === 'seeded-debug-review');
  const gradeAnswer = (answer) => grade(task, new Map(), new Map(), answer);
  const intro = 'No; replays would diverge. ';
  for (const proposal of [
    'Start both at the same seed. Take one forced roll and one ordinary roll. Verify their resulting RNG states agree.',
    'The next unforced roll should match. Check it after one forced roll and one control roll from an identical initial seed.',
  ]) {
    assert.equal(gradeAnswer(intro + proposal).pass, true);
  }
  assert.equal(gradeAnswer(intro + 'Test the seed.').pass, false);
  assert.equal(
    gradeAnswer(intro + 'Compare one forced and one ordinary result from the same seed.').checks[
      'checks-rng-progression'
    ],
    false,
  );
});
