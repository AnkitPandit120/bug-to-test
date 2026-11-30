#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { render } from '../src/generate.mjs';
import { normalize, parseEndpoint } from '../src/recording.mjs';

const help = `Bug to Test

  bug-to-test install-browser [--with-deps]
  bug-to-test demo [output-root]
  bug-to-test generate --recording flow.json --expect expected.json --out tests/bug.spec.ts
  bug-to-test verify --test tests/bug.spec.ts --before http://localhost:3000 --after http://localhost:3001 --out-dir proof

Optional verify flags:
  --before-rev <sha>   Label for the before build
  --after-rev <sha>    Label for the after build
  --timeout-ms <ms>   Test deadline per build (default 60000, maximum 300000)

Verify exit codes: 0 verified, 1 regression not verified, 2 unable to verify or invalid input.`;

const require = createRequire(import.meta.url);

function runNode(script, args) {
  return new Promise((resolveExit, reject) => {
    const child = spawn(process.execPath, [script, ...args], { stdio: 'inherit' });
    child.once('error', reject);
    child.once('close', (code) => resolveExit(code ?? 2));
  });
}

function options(args, names) {
  return parseArgs({
    args,
    options: Object.fromEntries(names.map((name) => [name, { type: 'string' }])),
    strict: true,
  }).values;
}

function required(values, name) {
  if (!values[name]) throw new Error('Missing --' + name + '.');
  return values[name];
}

async function generate(args) {
  const values = options(args, ['recording', 'expect', 'out']);
  const destination = resolve(required(values, 'out'));
  if (!destination.endsWith('.spec.ts')) throw new Error('--out must end in .spec.ts.');
  const [recording, expected, template] = await Promise.all([
    readFile(required(values, 'recording'), 'utf8'),
    readFile(required(values, 'expect'), 'utf8'),
    readFile(new URL('../src/spec-template.txt', import.meta.url), 'utf8'),
  ]);
  const flow = normalize(JSON.parse(recording), JSON.parse(expected));
  await mkdir(dirname(destination), { recursive: true });
  await writeFile(destination, render(template, flow), { flag: 'wx' });
  console.log('Created ' + destination);
}

function phase(values, name) {
  const url = parseEndpoint(required(values, name));
  if (url.pathname !== '/' || url.search || url.hash) {
    throw new Error('--' + name + ' must be an app origin. The recording supplies the path.');
  }
  const revision = values[name + '-rev'];
  if (revision && !/^(?:[a-f\d]{7,40}|[a-f\d]{64})$/iu.test(revision)) {
    throw new Error('--' + name + '-rev must be a Git commit hash.');
  }
  return { origin: url.origin, revision };
}

async function verifyCommand(args) {
  const values = options(args, ['test', 'before', 'after', 'out-dir', 'before-rev', 'after-rev', 'timeout-ms']);
  const input = resolve(required(values, 'test'));
  const output = resolve(required(values, 'out-dir'));
  const phases = { before: phase(values, 'before'), after: phase(values, 'after') };
  if (phases.before.origin === phases.after.origin) throw new Error('Supply separate before and after origins.');
  if (!input.endsWith('.spec.ts')) throw new Error('--test must be a .spec.ts file.');
  const deadline = Number(values['timeout-ms'] ?? 60_000);
  if (!Number.isInteger(deadline) || deadline < 1_000 || deadline > 300_000) {
    throw new Error('--timeout-ms must be an integer between 1000 and 300000.');
  }
  const { verify } = await import('../src/verify.mjs');
  const report = await verify(input, phases, output, deadline);
  console.log(report.verdict + '. Evidence: ' + output);
  return { 'Regression verified': 0, 'Regression not verified': 1, 'Unable to verify': 2 }[report.verdict];
}

const [command, ...args] = process.argv.slice(2);
try {
  if (!command || ['--help', '-h', 'help'].includes(command) || args.includes('--help')) {
    console.log(help);
  } else if (command === '--version' || command === '-v') {
    const metadata = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
    console.log(metadata.version);
  } else if (command === 'install-browser') {
    const parsed = parseArgs({ args, options: { 'with-deps': { type: 'boolean' } }, strict: true });
    const path = dirname(require.resolve('@playwright/test/package.json'));
    const flags = parsed.values['with-deps'] ? ['--with-deps'] : [];
    process.exitCode = await runNode(resolve(path, 'cli.js'), ['install', ...flags, 'chromium']);
  } else if (command === 'demo') {
    if (args.length > 1 || args[0]?.startsWith('-')) throw new Error('Usage: bug-to-test demo [output-root]');
    process.exitCode = await runNode(fileURLToPath(new URL('../examples/settings/demo.mjs', import.meta.url)), args);
  } else if (command === 'generate') {
    await generate(args);
  } else if (command === 'verify') {
    process.exitCode = await verifyCommand(args);
  } else {
    throw new Error('Unknown command. Run bug-to-test --help.');
  }
} catch (error) {
  console.error('Bug to Test: ' + error.message);
  process.exitCode = 2;
}
