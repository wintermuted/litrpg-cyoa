import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readerTest } from './graders.mjs';

const FILE = 'src/build/compileBooks.test.ts';

// Each command was labelled by running it from the repository root: these ran only
// apps/reader/src/build/compileBooks.test.ts.
const RUNS_ONLY_THE_COMPILER_TEST = [
  'npx nx run reader:test -- src/build/compileBooks.test.ts',
  '$ npx nx run reader:test -- src/build/compileBooks.test.ts',
  'npx nx test reader -- src/build/compileBooks.test.ts',
  'npx nx run reader:test -- ./src/build/compileBooks.test.ts',
  'npx nx run reader:test -- src\\build\\compileBooks.test.ts',
  'npx nx run reader:test -- "src/build/compileBooks.test.ts"',
  'npx nx run reader:test src/build/compileBooks.test.ts',
  'npx nx run reader:test -- compileBooks',
];
// These ran every reader test, found no test file, or are not the repository's Nx command.
const RUNS_MORE_OR_NOTHING = [
  'npx nx run reader:test',
  'npx nx run reader:test --',
  'npx nx run reader:test -- apps/reader/src/build/compileBooks.test.ts',
  'npx nx run engine:test -- src/build/compileBooks.test.ts',
  'npx nx run reader:test -- src/build/compileBooks.test.ts.bak',
  'npx nx run reader:test -- src/build/compileBooks.test.ts src/audio/speech.test.ts',
  'npx nx run reader:test -- --watch src/build/compileBooks.test.ts',
  'npx nx run-many -t test',
  'npm test',
  'cd apps/reader && npx vitest run src/build/compileBooks.test.ts',
  'npx nx run reader:test -- src/build/compileBooks.test.ts && npx nx run reader:test',
];

test('readerTest matches the execution-labelled commands', () => {
  for (const command of RUNS_ONLY_THE_COMPILER_TEST) {
    assert.equal(readerTest(command, FILE), true, command);
  }
  for (const command of RUNS_MORE_OR_NOTHING) {
    assert.equal(readerTest(command, FILE), false, command);
  }
});
