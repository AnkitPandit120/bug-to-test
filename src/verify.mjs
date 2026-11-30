import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFile, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';

const require = createRequire(import.meta.url);
const playwrightDir = dirname(require.resolve('@playwright/test/package.json'));
const execute = promisify(execFile);

export function grade(code, report) {
  const results = [];
  function collect(suite) {
    for (const spec of suite.specs ?? []) results.push(...spec.tests);
    for (const child of suite.suites ?? []) collect(child);
  }
  collect(report);
  if (report.errors?.length || results.length !== 1 || results[0].expectedStatus !== 'passed'
    || results[0].results.length !== 1) {
    return { status: 'unable-to-verify', detail: report.errors?.[0]?.message ?? 'Expected one ordinary test and one completed run.' };
  }
  const test = results[0];
  const result = test.results[0];
  const annotations = result.annotations ?? test.annotations ?? [];
  const observations = annotations.filter((note) => [
    'bug-to-test:expected-match', 'bug-to-test:expected-mismatch'
  ].includes(note.type));
  const screenshot = result.attachments?.find((file) => file.name === 'browser-outcome' && file.contentType === 'image/png');
  const observation = observations[0];
  if (observations.length === 1 && screenshot) {
    const isMatch = observation.type === 'bug-to-test:expected-match';
    if (isMatch && code === 0 && result.status === 'passed' && !result.errors?.length) {
      return { status: 'matched', detail: observation.description, screenshot };
    }
    if (!isMatch && code === 1 && result.status === 'failed' && result.errors?.length === 1
      && result.errors[0].message?.includes('Recorded browser outcome: ')) {
      return { status: 'mismatched', detail: observation.description, screenshot };
    }
  }
  return { status: 'unable-to-verify', detail: result.errors?.[0]?.message ?? 'The outcome was not measured.' };
}

function markdown(report) {
  const lines = ['# Bug to Test report', '', '**' + report.verdict + '**', '', 'Test SHA-256 `' + report.testSha256 + '`'];
  for (const [label, phase] of Object.entries(report.runs)) {
    lines.push('', '## ' + label, '', 'App origin `' + phase.origin + '`');
    if (phase.revision) lines.push('Supplied revision `' + phase.revision + '`');
    lines.push('', '**' + phase.status + '**', '');
    const detail = (phase.detail ?? '').replace(/\x1b\[[0-9;]*m/gu, '');
    // Escape report data rather than embedding arbitrary HTML or fence delimiters.
    lines.push(detail.split('\n').map((line) => '    ' + line).join('\n'));
    if (phase.screenshot) lines.push('', '![' + label + ' browser state](' + phase.screenshot + ')');
  }
  return lines.join('\n') + '\n';
}

async function runPhase(temp, label, endpoint, output, timeout) {
  const config = join(temp, 'playwright.config.cjs');
  const json = join(temp, 'pw-' + label + '.json');
  const configData = {
    testDir: '.',
    testMatch: 'recorded.spec.ts',
    outputDir: join(temp, 'run-' + label),
    workers: 1,
    retries: 0,
    timeout,
    reporter: [['json', { outputFile: json }]],
    use: { browserName: 'chromium', baseURL: endpoint, serviceWorkers: 'block' },
  };
  await writeFile(config, 'module.exports = ' + JSON.stringify(configData) + ';\n');
  let code = 0;
  let cliError;
  try {
    await execute(process.execPath, [join(playwrightDir, 'cli.js'), 'test', '--config', config], {
      cwd: temp,
      env: { ...process.env, PW_TEST_HTML_REPORT_OPEN: 'never', BUG_TO_TEST_PROOF: '1', FORCE_COLOR: '0' },
      timeout: timeout + 20_000,
    });
  } catch (error) {
    code = error.code;
    cliError = (error.stderr || error.stdout || error.message).trim();
  }
  let report;
  try {
    report = JSON.parse(await readFile(json, 'utf8'));
  } catch {
    return { status: 'unable-to-verify', detail: cliError || 'Playwright did not produce a report.' };
  }
  const { screenshot, ...result } = grade(code, report);
  if (screenshot) {
    const filename = label + '.png';
    if (screenshot.body) await writeFile(join(output, filename), Buffer.from(screenshot.body, 'base64'));
    else if (screenshot.path) await copyFile(screenshot.path, join(output, filename));
    else return { status: 'unable-to-verify', detail: 'Screenshot attachment had no content.' };
    result.screenshot = filename;
  }
  return result;
}

export async function verify(testPath, phases, output, timeout) {
  const file = await readFile(testPath);
  // A fresh destination prevents screenshots from an earlier run being reused.
  await mkdir(dirname(output), { recursive: true });
  await mkdir(output);
  const temp = await mkdtemp(join(tmpdir(), 'bug-to-test-'));
  try {
    const modules = dirname(dirname(playwrightDir));
    await symlink(modules, join(temp, 'node_modules'), 'junction');
    await writeFile(join(temp, 'recorded.spec.ts'), file);
    const runs = {};
    for (const [label, { origin, revision }] of Object.entries(phases)) {
      runs[label] = { origin, revision, ...await runPhase(temp, label, origin, output, timeout) };
    }
    let verdict = 'Regression not verified';
    if (Object.values(runs).some((run) => run.status === 'unable-to-verify')) {
      verdict = 'Unable to verify';
    } else if (runs.before.status === 'mismatched' && runs.after.status === 'matched') {
      verdict = 'Regression verified';
    }
    const report = { schemaVersion: 1, verdict, testSha256: createHash('sha256').update(file).digest('hex'), runs };
    await writeFile(join(output, 'report.json'), JSON.stringify(report, null, 2) + '\n');
    await writeFile(join(output, 'report.md'), markdown(report));
    return report;
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}
