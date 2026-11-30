import { execFile } from 'node:child_process';
import { mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';

const exec = promisify(execFile);
const root = resolve(import.meta.dirname, '..');
const example = (name) => join(root, 'examples', 'settings', name);

test('generated specs typecheck under strict TypeScript', async (context) => {
  const folder = await mkdtemp(join(tmpdir(), 'bug-to-test-typecheck-'));
  context.after(() => rm(folder, { recursive: true, force: true }));
  await symlink(join(root, 'node_modules'), join(folder, 'node_modules'), 'junction');
  const variant = join(folder, 'scroll-recording.json');
  await writeFile(variant, JSON.stringify({ steps: [
    { type: 'navigate', url: 'http://localhost:4173/settings' },
    { type: 'scroll', x: 0, y: 350 },
    { type: 'scroll', selectors: [['main']], x: 0, y: 25 },
    { type: 'keyDown', key: 'End' },
    { type: 'keyUp', key: 'End' },
  ] }));
  for (const [name, recording] of [['settings', example('recording.json')], ['scroll', variant]]) {
    await exec(process.execPath, [join(root, 'bin', 'bug-to-test.mjs'), 'generate',
      '--recording', recording, '--expect', example('expected.json'), '--out', join(folder, name + '.spec.ts')]);
  }
  try {
    await exec(process.execPath, [join(root, 'node_modules', 'typescript', 'bin', 'tsc'),
      '--noEmit', '--strict', '--target', 'ES2022', '--module', 'node16',
      '--types', 'node', 'settings.spec.ts', 'scroll.spec.ts'], { cwd: folder });
  } catch (error) {
    throw new Error(error.stdout || error.stderr || error.message, { cause: error });
  }
});
