// Repository graders for the shared agent-eval runner in wintermuted/corpo. A check names one with
// "grader"; the runner passes it the normalized field value and the check's "args".

/**
 * Returns whether a command, run from the repository root, runs only one reader test file through
 * the reader project's Nx test target. Vitest treats the filter as part of a path relative to
 * `apps/reader`, so the file's trailing path segments, with or without `.test.ts`, also select it.
 *
 * @param value - The command from the answer's `TEST:` line.
 * @param file - The test file, relative to `apps/reader`.
 */
export function readerTest(value, file) {
  const command = value
    .replace(/^[$>]\s+/, '')
    .replaceAll('\\', '/')
    .replace(/\s+/g, ' ')
    .trim();
  const match = /^npx nx (?:run reader:test|test reader)(?: --)? (\S+)$/.exec(command);
  if (!match) return false;
  const filter = match[1].replace(/^(["'])(.*)\1$/, '$2').replace(/^\.\//, '');
  const segments = file.split('/');
  const filters = segments.flatMap((_, index) => {
    const tail = segments.slice(index).join('/');
    return [tail, tail.replace(/\.ts$/, ''), tail.replace(/\.test\.ts$/, '')];
  });
  return filters.includes(filter);
}
