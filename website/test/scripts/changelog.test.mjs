// Offline tests for website/scripts/generate-changelog.mjs.
// A stub npx replaces auto-changelog, so no network or real repository files are used.
// Run from the repository root: node --test website/test/scripts/changelog.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import test from 'node:test';
import {copyScript, exists, makeFixture, read, write} from './helpers.mjs';

const SCRIPT = 'website/scripts/generate-changelog.mjs';
const SIDECAR = 'website/src/data/changelog.json';
const posix = {skip: process.platform === 'win32' ? 'Requires a POSIX executable stub' : false};

function setup(t) {
  const root = fs.realpathSync(makeFixture(t));
  copyScript(root, SCRIPT);
  const stub = write(root, 'bin/npx', [
    '#!' + process.execPath,
    "const fs = require('node:fs');",
    "const path = require('node:path');",
    "const root = path.resolve(__dirname, '..');",
    "const scenario = JSON.parse(fs.readFileSync(path.join(root, 'scenario.json'), 'utf8'));",
    "fs.writeFileSync(path.join(root, 'invocation.json'), JSON.stringify({args: process.argv.slice(2), cwd: process.cwd()}));",
    "process.stdout.write('stub changelog stdout\\n');",
    "if (scenario.markdown !== undefined) fs.writeFileSync(path.join(root, 'CHANGELOG.md'), scenario.markdown);",
    "if (scenario.signal) process.kill(process.pid, scenario.signal);",
    "else {",
    "  if (scenario.exit) process.stderr.write('stub changelog failure\\n');",
    "  process.exitCode = scenario.exit || 0;",
    "}",
    "",
  ].join('\n'));
  fs.chmodSync(stub, 0o755);
  return root;
}

function run(root, scenario = {}, {missingNpx = false} = {}) {
  write(root, 'scenario.json', JSON.stringify(scenario));
  const bin = path.join(root, missingNpx ? 'empty-bin' : 'bin');
  fs.mkdirSync(bin, {recursive: true});
  // An unrelated working directory verifies that paths come from the script location.
  const cwd = path.join(root, 'elsewhere');
  fs.mkdirSync(cwd, {recursive: true});
  return spawnSync(process.execPath, [path.join(root, SCRIPT)], {
    cwd,
    encoding: 'utf8',
    env: {
      ...process.env,
      // Restrict PATH so these tests can never invoke the installed npx.
      PATH: bin,
    },
    timeout: 10000,
  });
}

test('changelog: runs auto-changelog from website with the root output path', posix, (t) => {
  const root = setup(t);
  const r = run(root, {markdown: '# Changelog\n'});
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(read(root, 'invocation.json')), {
    args: ['--yes', 'auto-changelog', '--config', '.auto-changelog', '--output', '../CHANGELOG.md'],
    cwd: path.join(root, 'website'),
  });
  assert.match(r.stdout, /stub changelog stdout/);
  assert.ok(r.stdout.includes('Wrote ' + path.join(root, SIDECAR)));
  assert.equal(exists(root, 'elsewhere/CHANGELOG.md'), false);
});

test('changelog: creates the data directory and writes sidecar metadata', posix, (t) => {
  const root = setup(t);
  assert.equal(exists(root, 'website/src/data'), false);
  const markdown = '# Changelog\n\n## Unreleased\n\n- Add newsletter directory\n';
  const before = Date.now();
  const r = run(root, {markdown});
  const after = Date.now();
  assert.equal(r.status, 0, r.stderr);
  const raw = read(root, SIDECAR);
  const data = JSON.parse(raw);
  assert.deepEqual(Object.keys(data), ['generatedAt', 'markdownLength']);
  assert.equal(data.markdownLength, markdown.length);
  assert.equal(new Date(data.generatedAt).toISOString(), data.generatedAt);
  const generated = Date.parse(data.generatedAt);
  assert.ok(generated >= before && generated <= after);
  assert.equal(raw, JSON.stringify(data, null, 2) + '\n');
  assert.equal(read(root, 'CHANGELOG.md'), markdown);
});

test('changelog: measures decoded Markdown for Unicode content', posix, (t) => {
  const root = setup(t);
  const markdown = '# Зміни\n\n- Нова розсилка 📬\n';
  const r = run(root, {markdown});
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(read(root, SIDECAR)).markdownLength, markdown.length);
  assert.notEqual(markdown.length, Buffer.byteLength(markdown, 'utf8'));
});

test('changelog: replaces previous metadata, including for an empty changelog', posix, (t) => {
  const root = setup(t);
  write(root, SIDECAR, JSON.stringify({generatedAt: '2000-01-01T00:00:00.000Z', markdownLength: 999}));
  const first = run(root, {markdown: '# First version\n'});
  assert.equal(first.status, 0, first.stderr);
  assert.equal(JSON.parse(read(root, SIDECAR)).markdownLength, '# First version\n'.length);

  const second = run(root, {markdown: ''});
  assert.equal(second.status, 0, second.stderr);
  const data = JSON.parse(read(root, SIDECAR));
  assert.equal(data.markdownLength, 0);
  assert.notEqual(data.generatedAt, '2000-01-01T00:00:00.000Z');
});

for (const exit of [1, 7]) {
  test('changelog: propagates auto-changelog exit code ' + exit + ' and preserves the sidecar', posix, (t) => {
    const root = setup(t);
    const previous = '{"generatedAt":"2000-01-01T00:00:00.000Z","markdownLength":3}\n';
    write(root, SIDECAR, previous);
    const r = run(root, {exit});
    assert.equal(r.status, exit);
    assert.match(r.stderr, /stub changelog failure/);
    assert.doesNotMatch(r.stdout, /Wrote /);
    assert.equal(read(root, SIDECAR), previous);
  });
}

test('changelog: exits 1 without a sidecar when auto-changelog is terminated by a signal', posix, (t) => {
  const root = setup(t);
  const r = run(root, {signal: 'SIGTERM'});
  assert.equal(r.status, 1);
  assert.equal(exists(root, SIDECAR), false);
  assert.doesNotMatch(r.stdout, /Wrote /);
});

test('changelog: exits 1 when npx cannot be started', posix, (t) => {
  const root = setup(t);
  const previous = '{"markdownLength":42}\n';
  write(root, SIDECAR, previous);
  const r = run(root, {}, {missingNpx: true});
  assert.equal(r.status, 1);
  assert.equal(exists(root, 'invocation.json'), false);
  assert.equal(read(root, SIDECAR), previous);
});

test('changelog: reports a missing changelog after successful generation', posix, (t) => {
  const root = setup(t);
  const r = run(root, {});
  assert.equal(r.status, 1);
  assert.match(r.stderr, /ENOENT/);
  assert.ok(r.stderr.includes('CHANGELOG.md'));
  assert.equal(exists(root, SIDECAR), false);
});
