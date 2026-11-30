import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { startFixture } from '../examples/settings/site.mjs';

const run = promisify(execFile);
const cli = fileURLToPath(new URL('../bin/bug-to-test.mjs', import.meta.url));
const sampleFile = (file) => fileURLToPath(new URL('../examples/settings/' + file, import.meta.url));
const generate = (spec) => run(process.execPath, [cli, 'generate', '--recording', sampleFile('recording.json'),
  '--expect', sampleFile('expected.json'), '--out', spec]);

async function capture(args) {
  try {
    return { code: 0, ...await run(process.execPath, [cli, ...args]) };
  } catch (error) {
    if (typeof error.code !== 'number') throw error;
    return error;
  }
}

test('CLI generates portable, rerunnable evidence for both app versions', { timeout: 120_000 }, async (context) => {
  const temp = await mkdtemp(join(tmpdir(), 'bug-to-test-test-'));
  context.after(() => rm(temp, { recursive: true, force: true }));
  const variants = {};
  for (const name of ['broken', 'alsoBroken', 'fixed', 'alsoFixed', 'unavailable', 'missing-button', 'navigation-unavailable']) {
    variants[name] = await startFixture(name === 'alsoFixed' ? 'fixed' : name);
    context.after(variants[name].close);
  }
  const spec = join(temp, 'tests', 'recorded.spec.ts');
  await generate(spec);
  const initialSpec = await readFile(spec);
  await assert.rejects(generate(spec), ({ code, stderr }) => code === 2 && /EEXIST/.test(stderr));
  assert.deepEqual(await readFile(spec), initialSpec);

  async function compare(before, after, folder, input = spec) {
    const output = join(temp, folder);
    const result = await capture(['verify', '--test', input, '--before', variants[before].origin,
      '--after', variants[after].origin, '--before-rev', '123abcd', '--after-rev', '234abcd', '--out-dir', output]);
    return { ...result, output, report: JSON.parse(await readFile(join(output, 'report.json'), 'utf8')) };
  }

  for (const [name, runCase] of [
    ['measured mismatch before and match after', async () => {
      const result = await compare('broken', 'fixed', 'proof');
      assert.equal(result.code, 0, result.stdout + result.stderr);
      assert.equal(result.report.verdict, 'Regression verified');
      assert.equal(result.report.testSha256, createHash('sha256').update(initialSpec).digest('hex'));
      assert.equal(result.report.runs.before.revision, '123abcd');
      assert.equal(JSON.parse(result.report.runs.before.detail).actual, '');
      assert.equal(JSON.parse(result.report.runs.after.detail).actual, 'Ada Lovelace');
      for (const phase of ['before', 'after']) {
        const screenshot = await readFile(join(result.output, phase + '.png'));
        assert.deepEqual(screenshot.subarray(0, 8), Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
      }
      assert.match(await readFile(join(result.output, 'report.md'), 'utf8'), /before\.png[\s\S]*after\.png/);
      const reused = await capture(['verify', '--test', spec, '--before', variants.broken.origin,
        '--after', variants.fixed.origin, '--out-dir', result.output]);
      assert.equal(reused.code, 2);
      assert.equal(JSON.parse(await readFile(join(result.output, 'report.json'))).verdict, 'Regression verified');
    }],
    ['existing passing behavior does not verify a regression', async () => {
      const result = await compare('alsoFixed', 'fixed', 'both-pass');
      assert.equal(result.code, 1);
      assert.equal(result.report.runs.before.status, 'matched');
      assert.equal(result.report.runs.after.status, 'matched');
    }],
    ['a candidate that leaves the bug in place does not verify a fix', async () => {
      const result = await compare('broken', 'alsoBroken', 'both-fail');
      assert.equal(result.code, 1);
      assert.equal(result.report.runs.before.status, 'mismatched');
      assert.equal(result.report.runs.after.status, 'mismatched');
    }],
    ['an HTTP error cannot prove the bug', async () => {
      const result = await compare('unavailable', 'fixed', 'unavailable');
      assert.equal(result.code, 2);
      assert.equal(result.report.verdict, 'Unable to verify');
      assert.match(result.report.runs.before.detail, /HTTP 503/);
      assert.equal(result.report.runs.before.screenshot, undefined);
    }],
    ['a stale selector cannot prove the bug', async () => {
      const result = await compare('missing-button', 'fixed', 'missing');
      assert.equal(result.code, 2);
      assert.equal(result.report.runs.before.status, 'unable-to-verify');
      assert.match(result.report.runs.before.detail, /visible action target/);
    }],
    ['an HTTP error after a click cannot prove a missing element', async () => {
      const navigationSpec = join(temp, 'navigate.spec.ts');
      const recording = join(temp, 'navigate.json');
      const expected = join(temp, 'expected.json');
      await writeFile(recording, JSON.stringify({ steps: [
        { type: 'navigate', url: 'http://localhost:4173/settings' },
        { type: 'click', selectors: [['aria/Next page[role="link"]']],
          assertedEvents: [{ type: 'navigation', url: 'http://localhost:4173/next' }] }
      ] }));
      await writeFile(expected, JSON.stringify({ kind: 'visible', locator: { kind: 'text', value: 'Saved' } }));
      await capture(['generate', '--recording', recording, '--expect', expected, '--out', navigationSpec]);
      const result = await compare('navigation-unavailable', 'fixed', 'click-503', navigationSpec);
      assert.equal(result.code, 2);
      assert.equal(result.report.runs.before.status, 'unable-to-verify');
      assert.match(result.report.runs.before.detail, /HTTP 503/);
      assert.equal(result.report.runs.after.status, 'matched');
    }],
    ['an unrelated failure and a no-op pass cannot supply evidence', async () => {
      const unrelated = join(temp, 'unrelated.spec.ts');
      await writeFile(unrelated, "import { test, expect } from '@playwright/test';\n"
        + "test('unrelated', ({ baseURL }) => expect(baseURL).toBe(" + JSON.stringify(variants.fixed.origin) + "));\n");
      const result = await compare('broken', 'fixed', 'unrelated', unrelated);
      assert.equal(result.code, 2);
      assert.equal(result.report.runs.before.status, 'unable-to-verify');
      assert.equal(result.report.runs.after.status, 'unable-to-verify');
    }],
  ]) await context.test(name, runCase);
});
