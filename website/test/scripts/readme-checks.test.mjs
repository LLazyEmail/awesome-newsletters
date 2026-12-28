// CLI tests for the root README checks in scripts/.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {copyScript, makeFixture, runScript, write} from './helpers.mjs';

function setup(t, script, readme) {
  const root = makeFixture(t);
  copyScript(root, `scripts/${script}`);
  write(root, 'README.md', readme);
  return root;
}

// ---------------------------------------------------------------- duplicates
const DUP = 'check-duplicate-links.mjs';

test('duplicate-links: unique links pass and are counted', (t) => {
  const root = setup(t, DUP, [
    '# List',
    '- [Alpha](https://alpha.example)',
    '- [Beta](https://beta.example/page)',
  ].join('\n'));
  const r = runScript(root, `scripts/${DUP}`);
  assert.equal(r.status, 0);
  assert.match(r.stdout, /duplicate-links: 0 duplicate\(s\) across 2 unique URLs/);
});

test('duplicate-links: reports a repeated URL with first and second titles, exits 1', (t) => {
  const root = setup(t, DUP, [
    '- [First title](https://same.example/x)',
    '- [Other](https://other.example)',
    '- [Second title](https://same.example/x)',
  ].join('\n'));
  const r = runScript(root, `scripts/${DUP}`);
  assert.equal(r.status, 1);
  assert.match(r.stdout, /DUPLICATE https:\/\/same\.example\/x/);
  assert.match(r.stdout, /first: First title/);
  assert.match(r.stdout, /again: Second title/);
  assert.match(r.stdout, /duplicate-links: 1 duplicate\(s\) across 2 unique URLs/);
});

test('duplicate-links: --warn keeps exit code 0 while still reporting', (t) => {
  const root = setup(t, DUP, '- [A](https://a.example)\n- [B](https://a.example)\n');
  const r = runScript(root, `scripts/${DUP}`, ['--warn']);
  assert.equal(r.status, 0);
  assert.match(r.stdout, /duplicate-links: 1 duplicate\(s\)/);
});

test('duplicate-links: trailing slash and host case are ignored', (t) => {
  const root = setup(t, DUP, '- [A](https://Example.com/path/)\n- [B](https://example.COM/path)\n');
  const r = runScript(root, `scripts/${DUP}`);
  assert.equal(r.status, 1);
  assert.match(r.stdout, /1 duplicate\(s\) across 1 unique URLs/);
});

test('duplicate-links: uppercase HTTPS:// scheme is detected as the same URL (regression)', (t) => {
  const root = setup(t, DUP, '- [A](https://example.com/path/)\n- [B](HTTPS://example.COM/path)\n');
  const r = runScript(root, `scripts/${DUP}`);
  assert.equal(r.status, 1, r.stdout);
  assert.match(r.stdout, /duplicate-links: 1 duplicate\(s\) across 1 unique URLs/);
});

test('duplicate-links: badge images are ignored', (t) => {
  const root = setup(t, DUP, [
    '[![Awesome](https://awesome.re/badge.svg)](https://awesome.re)',
    '[![Awesome](https://awesome.re/badge.svg)](https://awesome.re)',
    '![shield](https://img.shields.io/badge/x-y)',
    '![shield](https://img.shields.io/badge/x-y)',
  ].join('\n'));
  const r = runScript(root, `scripts/${DUP}`);
  assert.equal(r.status, 0);
  assert.match(r.stdout, /0 duplicate\(s\)/);
});

// -------------------------------------------------------------------- sorted
const SORTED = 'check-sorted-sections.mjs';

test('sorted-sections: alphabetical sections report no problems', (t) => {
  const root = setup(t, SORTED, [
    '## Tools',
    '- [Alpha](https://a.example)',
    '- [beta](https://b.example)',
    '- [Gamma](https://c.example)',
  ].join('\n'));
  const r = runScript(root, `scripts/${SORTED}`, ['--strict']);
  assert.equal(r.status, 0);
  assert.match(r.stdout, /sorted-sections: 0 section\(s\) out of order/);
});

test('sorted-sections: disorder is a warning by default and fails with --strict', (t) => {
  const readme = [
    '## Podcasts',
    '- [Zeta show](https://z.example)',
    '- [Alpha show](https://a.example)',
  ].join('\n');
  const root = setup(t, SORTED, readme);
  const warn = runScript(root, `scripts/${SORTED}`);
  assert.equal(warn.status, 0);
  assert.match(warn.stdout, /Section "Podcasts": not alphabetical near "Zeta show" \(expected "Alpha show"\)/);
  assert.match(warn.stdout, /sorted-sections: 1 section\(s\) out of order/);

  const strict = runScript(root, `scripts/${SORTED}`, ['--strict']);
  assert.equal(strict.status, 1);
});

test('sorted-sections: each ## and ### heading starts a new section', (t) => {
  const root = setup(t, SORTED, [
    '## One',
    '- [Zeta](https://z.example)',
    '### Two',
    '- [Alpha](https://a.example)',
    '- [Beta](https://b.example)',
  ].join('\n'));
  const r = runScript(root, `scripts/${SORTED}`, ['--strict']);
  assert.equal(r.status, 0, r.stdout);
});

test('sorted-sections: nested bullets and plain bullets are not entries', (t) => {
  const root = setup(t, SORTED, [
    '## Tools',
    '- [Alpha](https://a.example)',
    '- plain note without a link',
    '- [Beta](https://b.example)',
  ].join('\n'));
  const r = runScript(root, `scripts/${SORTED}`, ['--strict']);
  assert.equal(r.status, 0, r.stdout);
});

// -------------------------------------------------------------- entry format
const FORMAT = 'validate-entry-format.mjs';

test('entry-format: well-formed entries pass', (t) => {
  const root = setup(t, FORMAT, [
    '## Section',
    '- [Alpha](https://alpha.example) — a description',
    '* [Beta](http://beta.example) (Source)',
    '- [Mail](mailto:hi@example.com)',
    '- [Contents](#section)',
    '- plain bullet without a link',
  ].join('\n'));
  const r = runScript(root, `scripts/${FORMAT}`);
  assert.equal(r.status, 0, r.stdout);
  assert.match(r.stdout, /entry-format: 0 error\(s\), 0 warning\(s\)/);
});

test('entry-format: relative URLs are errors with a line number', (t) => {
  const root = setup(t, FORMAT, '# Title\n\n- [Notes](./notes/README.md)\n');
  const r = runScript(root, `scripts/${FORMAT}`);
  assert.equal(r.status, 1);
  assert.match(r.stdout, /ERROR L3: non-http\(s\) URL for "Notes": \.\/notes\/README\.md/);
  assert.match(r.stdout, /entry-format: 1 error\(s\)/);
});

test('entry-format: --warn turns errors into exit code 0', (t) => {
  const root = setup(t, FORMAT, '- [Notes](./notes/README.md)\n');
  const r = runScript(root, `scripts/${FORMAT}`, ['--warn']);
  assert.equal(r.status, 0);
  assert.match(r.stdout, /1 error\(s\)/);
});

test('entry-format: bullets inside fenced code blocks are skipped', (t) => {
  const root = setup(t, FORMAT, [
    '```md',
    '- [Broken](not-a-url)',
    '```',
    '- [Fine](https://fine.example)',
  ].join('\n'));
  const r = runScript(root, `scripts/${FORMAT}`);
  assert.equal(r.status, 0, r.stdout);
  assert.match(r.stdout, /0 error\(s\), 0 warning\(s\)/);
});

test('entry-format: link-like bullets that fail to parse are warnings only', (t) => {
  const root = setup(t, FORMAT, '- see [Alpha](https://alpha.example) and [Beta](https://beta.example) [\n');
  const r = runScript(root, `scripts/${FORMAT}`);
  assert.equal(r.status, 0, r.stdout);
});

test('entry-format: empty link titles are errors', (t) => {
  const root = setup(t, FORMAT, '- [ ](https://empty.example)\n');
  const r = runScript(root, `scripts/${FORMAT}`);
  assert.equal(r.status, 1);
  assert.match(r.stdout, /empty link title/);
});
