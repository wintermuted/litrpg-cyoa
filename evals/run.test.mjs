import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { grade, loadSuite, summarize } from './run.mjs';

const bytes = readFileSync(new URL('./tasks.json', import.meta.url));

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
