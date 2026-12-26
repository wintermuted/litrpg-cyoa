// Writes the accessibility standard's checks badge, a Shields.io endpoint JSON file, from Playwright Test JSON
// reports of the page scans. Copy it unchanged from accessibility/tools/ in wintermuted/corpo; change it there.
// It needs Node 18.3 or later and nothing else.
//
// node a11y-badge.mjs --report <report.json> [--report <report.json>] --out <badge.json>
//   [--outcome <outcome>] [--exit-code] [--file <regex>]... [--tests-as <noun>] [--projects-as <noun>]
//
// --report       A JSON report from Playwright's json reporter. Repeat it to combine reports; each must contain
//                at least one scan.
// --out          Where to write the badge, for example site/badges/accessibility.json.
// --outcome      The outcome of the step that ran the scans, ${{ steps.<id>.outcome }} in GitHub Actions. Give it
//                only when that step ran nothing but the scans. Anything but `success` fails the badge, which
//                catches a run that failed after its report was written, for example in a reporter.
// --exit-code    Exit 1 after writing a failing badge, so the step fails whenever the badge does, including for a
//                scan that failed and was then skipped on retry, which Playwright itself passes.
// --file         Count only tests in spec files whose path matches this regular expression. The path is relative
//                to the report's config.rootDir, usually the configuration's testDir, with forward slashes. Repeat
//                it to allow several. Without it, every test in the reports counts.
// --tests-as     Name each test, when every test scans one route or state, for example `routes` or
//                `page state/page states`. The count drops a final "s" for one unless the noun gives both forms.
// --projects-as  Name each Playwright project, when the projects are themes or viewports, for example `themes`.
//                It's used only when every test ran in every project; otherwise the badge counts the tests.
//
// The badge passes only when every scan passed on its last attempt. A test skipped on purpose doesn't count,
// unless an earlier attempt failed. A test marked to fail (test.fail), a test that didn't finish (for example
// after --max-failures), a test that failed and was then skipped on retry, and a test that passed only on retry
// when the config sets failOnFlakyTests all fail it, as do a missing or unreadable report, a report with no scans,
// an error outside a test and an --outcome other than `success`. A test that ran in more than one report counts
// once, and fails if it failed in any. The script writes the badge whatever the result and, without --exit-code,
// exits 0, so run it with `if: ${{ !cancelled() }}`; it exits 1 when its own arguments are wrong.

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { parseArgs } from "node:util";

const label = "WCAG 2.2 AA checks";
const colors = { passing: "1a7f37", failing: "cf222e" };
const usage =
  "Usage: node a11y-badge.mjs --report <report.json> [--report <report.json>] --out <badge.json> " +
  "[--outcome <outcome>] [--exit-code] [--file <regex>]... [--tests-as <noun>] [--projects-as <noun>]";

/** Parses the command line, or prints the usage and exits. */
function options() {
  try {
    const { values } = parseArgs({
      options: {
        report: { type: "string", multiple: true },
        out: { type: "string" },
        outcome: { type: "string" },
        "exit-code": { type: "boolean" },
        file: { type: "string", multiple: true },
        "tests-as": { type: "string" },
        "projects-as": { type: "string" },
      },
    });
    if (!values.report?.length || !values.out) throw new Error("--report and --out are required.");
    return { ...values, file: (values.file ?? []).map((pattern) => new RegExp(pattern)) };
  } catch (error) {
    console.error(`${error.message}\n${usage}`);
    process.exit(1);
  }
}

/** Returns a function that writes a count with a noun given as `themes` or `theme/themes`. */
function counter(noun) {
  const [one, many] = noun.includes("/") ? noun.split("/") : [noun.replace(/s$/, ""), noun];
  return (count) => `${count} ${count === 1 ? one : many}`;
}

/** Lists every test in a report's suites, with its file, its full title, its project and its result. */
function testsIn(suites, flakyFails, titles = []) {
  return (suites ?? []).flatMap((suite) => {
    const path = [...titles, suite.title];
    const own = (suite.specs ?? []).flatMap((spec) =>
      (spec.tests ?? []).map((test) => {
        const attempts = (test.results ?? []).map((result) => result.status);
        const last = attempts.at(-1);
        const failedBefore = attempts.some((status) => status === "failed" || status === "timedOut");
        let result;
        if (test.expectedStatus === "skipped" && !failedBefore) result = "skipped";
        else if (test.expectedStatus !== "passed" && test.expectedStatus !== "skipped") result = "marked to fail";
        else if (last === undefined || last === "skipped" || last === "interrupted") {
          result = failedBefore ? "failed" : "didn't finish";
        } else if (last !== "passed") result = "failed";
        else if (test.status === "flaky" && flakyFails) result = "flaky";
        else result = "passed";
        return {
          file: String(spec.file ?? suite.file).replaceAll("\\", "/"),
          title: [...path, spec.title].join(" › "),
          project: test.projectName,
          result,
        };
      }),
    );
    return [...own, ...testsIn(suite.suites, flakyFails, path)];
  });
}

const {
  report: reports,
  out,
  outcome,
  "exit-code": exitCode,
  file: files,
  "tests-as": testsAs,
  "projects-as": projectsAs,
} = options();
const runs = [];
const problems = [];
let missingScans = false;

if (outcome !== undefined && outcome !== "success") {
  problems.push(`The step that ran the scans ended with the outcome "${outcome}", not "success".`);
}

for (const path of reports) {
  try {
    const report = JSON.parse(await readFile(path, "utf8"));
    if (!Array.isArray(report?.suites)) throw new Error("it isn't a Playwright JSON report");
    for (const error of report.errors ?? []) problems.push(`${path}: ${String(error?.message).split("\n")[0]}`);
    const scans = testsIn(report.suites, report.config?.failOnFlakyTests === true).filter(
      (test) => test.result !== "skipped" && (files.length === 0 || files.some((pattern) => pattern.test(test.file))),
    );
    if (scans.length === 0) throw new Error("no scans ran");
    runs.push(...scans);
  } catch (error) {
    missingScans = true;
    problems.push(`${path}: ${error.message}`);
  }
}

// A test that ran in more than one report counts once, with its worst result.
const byRun = new Map();
for (const run of runs) {
  const key = `${run.project} › ${run.file} › ${run.title}`;
  if (!byRun.has(key) || byRun.get(key).result === "passed") byRun.set(key, run);
}
const results = [...byRun.values()];
const failed = results.filter((run) => run.result !== "passed");
const tests = counter("test/tests");
let message;
if (failed.length > 0) message = `failing · ${failed.length} of ${tests(results.length)}`;
else if (missingScans) message = "failing · no scans ran";
else if (problems.length > 0) message = "failing · run error";
else {
  const distinct = new Set(results.map((run) => `${run.file} › ${run.title}`)).size;
  const projects = new Set(results.map((run) => run.project)).size;
  if (projectsAs && distinct * projects === results.length) {
    message = `passing · ${counter(testsAs ?? "test/tests")(distinct)} · ${counter(projectsAs)(projects)}`;
  } else if (testsAs && !projectsAs) message = `passing · ${counter(testsAs)(distinct)}`;
  else {
    if (projectsAs) problems.push(`Not every test ran in every project, so the badge counts tests, not ${projectsAs}.`);
    message = `passing · ${tests(results.length)}`;
  }
}

const badge = { schemaVersion: 1, label, message, color: message.startsWith("passing") ? colors.passing : colors.failing };
await mkdir(dirname(out), { recursive: true });
await writeFile(out, `${JSON.stringify(badge, null, 2)}\n`);

console.log(`${label}: ${message}`);
for (const run of failed) console.log(`  ${run.result}: [${run.project}] ${run.title}`);
for (const problem of problems) console.log(`  ${problem}`);
if (exitCode && badge.color === colors.failing) process.exitCode = 1;
