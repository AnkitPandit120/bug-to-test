import { execFile } from 'node:child_process';
import { mkdir, mkdtemp } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { startFixture } from './site.mjs';

const exec = promisify(execFile);
const here = fileURLToPath(new URL('.', import.meta.url));
const cli = resolve(here, '../../bin/bug-to-test.mjs');
const output = resolve(process.argv[2] ?? 'demo-output');
await mkdir(output, { recursive: true });
const run = await mkdtemp(join(output, 'settings-'));
const test = join(run, 'settings.spec.ts');
const before = await startFixture('broken');
try {
  const after = await startFixture('fixed');
  try {
    await exec(process.execPath, [cli, 'generate', '--recording', join(here, 'recording.json'),
      '--expect', join(here, 'expected.json'), '--out', test]);
    const { stdout } = await exec(process.execPath, [cli, 'verify', '--test', test,
      '--before', before.origin, '--after', after.origin, '--out-dir', join(run, 'proof')]);
    process.stdout.write(stdout);
  } finally {
    await after.close();
  }
} finally {
  await before.close();
}
