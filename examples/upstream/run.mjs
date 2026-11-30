import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { cases } from './cases.mjs';

const exec = promisify(execFile);
const cli = resolve(import.meta.dirname, '../../bin/bug-to-test.mjs');
const upstream = 'https://raw.githubusercontent.com/simonw/tools/';
const output = resolve(process.argv[2] ?? 'demo-output');
const requested = process.argv.slice(3);
for (const id of requested) {
  if (!cases.some((item) => item.id === id)) throw new Error('Unknown example ' + id);
}
await mkdir(output, { recursive: true });
const run = await mkdtemp(join(output, 'upstream-'));

async function start(item, revision) {
  const url = upstream + revision + '/' + item.file;
  const response = await fetch(url, { signal: AbortSignal.timeout(20_000) });
  if (!response.ok) throw new Error(url + ' returned HTTP ' + response.status);
  const html = await response.text();
  const server = createServer((request, reply) => {
    if (request.url !== '/' + item.file) {
      reply.writeHead(404).end();
      return;
    }
    reply.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(html);
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  return {
    origin: 'http://127.0.0.1:' + server.address().port,
    close: () => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())),
  };
}

for (const item of cases.filter((entry) => !requested.length || requested.includes(entry.id))) {
  const folder = join(run, item.id);
  await mkdir(folder);
  const recording = join(folder, 'recording.json');
  const expected = join(folder, 'expected.json');
  const test = join(folder, item.id + '.spec.ts');
  await writeFile(recording, JSON.stringify({
    title: item.title,
    steps: [
      { type: 'setViewport', width: item.width ?? 900, height: 720, deviceScaleFactor: 1 },
      { type: 'navigate', url: 'http://localhost/' + item.file },
      ...(item.actions ?? []),
    ],
  }, null, 2) + '\n');
  await writeFile(expected, JSON.stringify(item.expect, null, 2) + '\n');
  await exec(process.execPath, [cli, 'generate', '--recording', recording, '--expect', expected, '--out', test]);
  if (item.fixedDate) {
    // The product relies on local date and time. Freeze the same clock in both test runs.
    const spec = await readFile(test, 'utf8');
    await writeFile(test, spec.replace('\ntest(', "\ntest.use({ timezoneId: 'America/Los_Angeles' });\n\ntest(")
      .replace('  const proofMode', '  await page.clock.setFixedTime(new Date(' + JSON.stringify(item.fixedDate) + '));\n  const proofMode'));
  }
  const before = await start(item, item.before);
  try {
    const after = await start(item, item.after);
    try {
      const args = [cli, 'verify', '--test', test, '--before', before.origin, '--before-rev', item.before,
        '--after', after.origin, '--after-rev', item.after, '--out-dir', join(folder, 'proof')];
      try {
        const result = await exec(process.execPath, args);
        console.log(item.id + '  ' + result.stdout.trim());
      } catch (error) {
        console.error(item.id + '  ' + (error.stdout || error.stderr || error.message).trim());
        process.exitCode = 1;
      }
    } finally {
      await after.close();
    }
  } finally {
    await before.close();
  }
}
