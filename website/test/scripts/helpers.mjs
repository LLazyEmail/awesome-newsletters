// Shared fixture helpers for the script unit tests.
// Every test runs the real script inside a throwaway copy of the repo layout,
// so the working tree (README.md, website/docs, generated JSON) is never touched.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const websiteRoot = path.resolve(here, '../..');
export const repoRoot = path.resolve(websiteRoot, '..');

/** Create an empty temp repo with website/scripts, website/docs and website/static. */
export function makeFixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'awesome-newsletters-test-'));
  for (const dir of ['scripts', 'website/scripts', 'website/docs', 'website/static']) {
    fs.mkdirSync(path.join(root, dir), {recursive: true});
  }
  t.after(() => fs.rmSync(root, {recursive: true, force: true}));
  return root;
}

export function write(root, rel, content) {
  const file = path.join(root, rel);
  fs.mkdirSync(path.dirname(file), {recursive: true});
  fs.writeFileSync(file, content);
  return file;
}

export function read(root, rel) {
  return fs.readFileSync(path.join(root, rel), 'utf8');
}

export function exists(root, rel) {
  return fs.existsSync(path.join(root, rel));
}

/** Copy a repo script (path relative to repo root) into the fixture at the same path. */
export function copyScript(root, rel) {
  const dest = path.join(root, rel);
  fs.mkdirSync(path.dirname(dest), {recursive: true});
  fs.copyFileSync(path.join(repoRoot, rel), dest);
  return dest;
}

/** Run `node <script>` with the fixture as cwd. */
export function runScript(root, rel, args = [], {cwd = root} = {}) {
  const result = spawnSync(process.execPath, [path.join(root, rel), ...args], {
    cwd,
    encoding: 'utf8',
  });
  return {status: result.status, stdout: result.stdout, stderr: result.stderr};
}
