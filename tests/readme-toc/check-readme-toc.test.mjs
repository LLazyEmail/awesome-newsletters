// Unit tests for scripts/check-readme-toc.mjs (node:test, no dependencies).
// Run from the repo root: node --test tests/readme-toc/
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {analyze, slugify} from '../../scripts/check-readme-toc.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');
const script = path.join(repoRoot, 'scripts/check-readme-toc.mjs');
const F = '```';

const run = (...args) => spawnSync(process.execPath, [script, ...args], {cwd: repoRoot, encoding: 'utf8'});

const clean = [
  '# Title',
  '',
  '## Table of Contents',
  '',
  '- [Alpha & beta](#alpha--beta)',
  '- [Gamma](#gamma)',
  '  - [Gamma / one](#gamma--one)',
  '',
  '## Alpha & beta',
  '',
  '- [x](https://example.com)',
  '',
  '## Gamma',
  '',
  '### Gamma / one',
  '',
].join('\n');

test('slugify follows GitHub anchor rules used in the README', () => {
  assert.equal(slugify('Demand Curve & growth tactics'), 'demand-curve--growth-tactics');
  assert.equal(slugify('Ops, deliverability & Sendy notes'), 'ops-deliverability--sendy-notes');
  assert.equal(slugify('Course / lesson scratch notes'), 'course--lesson-scratch-notes');
  assert.equal(slugify('React / component tooling'), 'react--component-tooling');
  assert.equal(slugify('✉ Awesome Newsletters'), '-awesome-newsletters');
});

test('a matching TOC reports no problems', () => {
  const r = analyze(clean);
  assert.deepEqual(r.problems, []);
  assert.equal(r.tocEntries, 3);
  assert.equal(r.hasToc, true);
});

test('reports a heading that is missing from the TOC', () => {
  const r = analyze(clean + '\n## Delta\n');
  assert.equal(r.problems.length, 1);
  assert.match(r.problems[0], /heading "## Delta" is missing from the TOC/);
});

test('reports a TOC entry that points at no heading', () => {
  const r = analyze(clean.replace('- [Gamma](#gamma)', '- [Gamma](#gamma)\n- [Gone](#gone)'));
  assert.ok(r.problems.some((p) => /TOC entry "#gone" does not match any heading/.test(p)));
});

test('reports duplicate TOC entries', () => {
  const r = analyze(clean.replace('- [Gamma](#gamma)', '- [Gamma](#gamma)\n- [Gamma](#gamma)'));
  assert.ok(r.problems.some((p) => /lists "#gamma" more than once/.test(p)));
});

test('reports TOC entries out of document order', () => {
  const swapped = clean.replace(
    '- [Alpha & beta](#alpha--beta)\n- [Gamma](#gamma)',
    '- [Gamma](#gamma)\n- [Alpha & beta](#alpha--beta)',
  );
  const r = analyze(swapped);
  assert.ok(r.problems.some((p) => /"Alpha & beta" is out of document order/.test(p)));
});

test('reports TOC text that differs from the heading', () => {
  const r = analyze(clean.replace('- [Gamma](#gamma)', '- [Gama](#gamma)'));
  assert.ok(r.problems.some((p) => /TOC text "Gama" differs from heading "Gamma"/.test(p)));
});

test('ignores headings and links inside fenced code blocks', () => {
  const withFence = clean + '\n' + F + 'md\n## Not a heading\n[bad](#nowhere)\n' + F + '\n';
  assert.deepEqual(analyze(withFence).problems, []);
});

test('handles repeated headings with -1 suffixes', () => {
  const md = clean + '\n## Gamma\n';
  // The repeated heading comes last in the document, so its TOC entry goes last too.
  const r = analyze(md.replace('  - [Gamma / one](#gamma--one)', '  - [Gamma / one](#gamma--one)\n- [Gamma](#gamma-1)'));
  assert.deepEqual(r.problems, []);
});

test('reports broken in-page links outside the TOC', () => {
  const ok = analyze(clean + '\nSee [Alpha](#alpha--beta).\n');
  assert.deepEqual(ok.problems, []);
  const bad = analyze(clean + '\nSee [Missing](#missing-section).\n');
  assert.ok(bad.problems.some((p) => /in-page link "#missing-section" does not match any heading/.test(p)));
});

test('reports a missing Table of Contents section', () => {
  const r = analyze('# Title\n\n## Alpha\n');
  assert.ok(r.problems.some((p) => /No "## Table of Contents"/.test(p)));
});

test('does not treat #### headings as TOC candidates', () => {
  assert.deepEqual(analyze(clean + '\n#### Deep\n').problems, []);
});

test('CLI is report-only by default and fails with --strict', () => {
  const normal = run();
  assert.equal(normal.status, 0);
  assert.match(normal.stdout, /readme-toc: \d+ problem\(s\)/);
  const strict = run('--strict');
  const count = Number(normal.stdout.match(/readme-toc: (\d+) problem/)[1]);
  assert.equal(strict.status, count > 0 ? 1 : 0);
});

test('CLI accepts another file and tolerates a missing file without --strict', () => {
  const missing = run('does-not-exist.md');
  assert.equal(missing.status, 0);
  assert.match(missing.stderr, /file not found/);
  assert.equal(run('--strict', 'does-not-exist.md').status, 1);
});

test('the current README has no broken TOC anchors or broken in-page links', () => {
  const r = analyze(fs.readFileSync(path.join(repoRoot, 'README.md'), 'utf8'));
  assert.equal(r.hasToc, true);
  const broken = r.problems.filter((p) => /does not match any heading|differs from heading|more than once|out of document order/.test(p));
  assert.deepEqual(broken, []);
});
