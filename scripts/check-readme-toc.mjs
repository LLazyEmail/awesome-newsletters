#!/usr/bin/env node
/**
 * Check that the README "Table of Contents" matches the document headings.
 *
 * Reports:
 *   - TOC entries whose #anchor does not point at any heading
 *   - ## / ### headings that are missing from the TOC
 *   - TOC entries listed twice
 *   - TOC entries that are out of document order
 *   - TOC entries whose text differs from the heading text
 *   - other in-page links (#anchor) elsewhere in the file that point nowhere
 *
 * Anchors follow GitHub's heading-slug rules for the characters used in this
 * README: lowercase, drop punctuation (so "&" and "/" between spaces leave a
 * double hyphen), spaces become hyphens, and repeated headings get -1, -2, ...
 *
 * Default: report-only (always exit 0), like check-duplicate-links --warn and
 * check-sorted-sections. Pass --strict to exit 1 when problems are found.
 * Pass a file path to check something other than README.md.
 *
 * Usage (from the repo root):
 *   node scripts/check-readme-toc.mjs [--strict] [path/to/file.md]
 */
import fs from 'node:fs';

const args = process.argv.slice(2);
const strict = args.includes('--strict');
const file = args.find((a) => !a.startsWith('--')) ?? 'README.md';
const TOC_TITLE = 'Table of Contents';

/** GitHub-style slug for one heading (without duplicate handling). */
export function slugify(text) {
  return text
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\p{M}_\- ]/gu, '')
    .replace(/ /g, '-');
}

/** Strip inline Markdown (links, code, emphasis) from heading text. */
function plainText(text) {
  return text
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/(\*\*|__)(.*?)\1/g, '$2')
    .trim();
}

export function analyze(markdown) {
  const lines = markdown.split('\n');
  const headings = [];
  const toc = [];
  const anchors = [];
  const occurrences = new Map();
  let fence = null;
  let inToc = false;
  let hasToc = false;

  lines.forEach((line, idx) => {
    const lineNo = idx + 1;
    const fenceMatch = line.match(/^\s*(```+|~~~+)/);
    if (fenceMatch) {
      if (!fence) fence = fenceMatch[1][0];
      else if (fenceMatch[1][0] === fence) fence = null;
      return;
    }
    if (fence) return;

    const h = line.match(/^(#{1,6})\s+(.*?)\s*#*\s*$/);
    if (h) {
      const text = plainText(h[2]);
      const base = slugify(text);
      let slug = base;
      // Mirror github-slugger: bump until the candidate is unused.
      while (occurrences.has(slug)) {
        const n = (occurrences.get(base) ?? 0) + 1;
        occurrences.set(base, n);
        slug = base + '-' + n;
      }
      occurrences.set(slug, 0);
      const level = h[1].length;
      headings.push({level, text, slug, line: lineNo});
      inToc = level === 2 && text === TOC_TITLE;
      if (inToc) hasToc = true;
      return;
    }

    const linkRe = /(?<!!)\[[^\]]*\]\(#([^)\s]+)\)/g;
    let m;
    while ((m = linkRe.exec(line))) {
      const item = line.match(/^\s*[-*]\s+\[([^\]]+)\]\(#([^)\s]+)\)\s*$/);
      if (inToc && item) {
        toc.push({text: plainText(item[1]), anchor: safeDecode(item[2]), line: lineNo});
      } else {
        anchors.push({anchor: safeDecode(m[1]), line: lineNo});
      }
    }
  });

  const problems = [];
  if (!hasToc) problems.push('No "## ' + TOC_TITLE + '" section found');

  const bySlug = new Map(headings.map((h) => [h.slug, h]));
  const expected = headings.filter(
    (h) => (h.level === 2 || h.level === 3) && !(h.level === 2 && h.text === TOC_TITLE),
  );

  const seenToc = new Set();
  for (const t of toc) {
    if (!bySlug.has(t.anchor)) {
      problems.push('L' + t.line + ': TOC entry "#' + t.anchor + '" does not match any heading');
    } else if (bySlug.get(t.anchor).text !== t.text) {
      problems.push(
        'L' + t.line + ': TOC text "' + t.text + '" differs from heading "' + bySlug.get(t.anchor).text + '"',
      );
    }
    if (seenToc.has(t.anchor)) problems.push('L' + t.line + ': TOC lists "#' + t.anchor + '" more than once');
    seenToc.add(t.anchor);
  }

  const inTocSet = new Set(toc.map((t) => t.anchor));
  for (const h of expected) {
    if (!inTocSet.has(h.slug)) {
      problems.push('L' + h.line + ': heading "' + '#'.repeat(h.level) + ' ' + h.text + '" is missing from the TOC');
    }
  }

  const order = new Map(expected.map((h, i) => [h.slug, i]));
  let last = -1;
  let lastText = null;
  for (const t of toc) {
    if (!order.has(t.anchor)) continue;
    const i = order.get(t.anchor);
    if (i < last) {
      problems.push('L' + t.line + ': TOC entry "' + t.text + '" is out of document order (listed after "' + lastText + '")');
    } else {
      last = i;
      lastText = t.text;
    }
  }

  for (const a of anchors) {
    if (!bySlug.has(a.anchor)) problems.push('L' + a.line + ': in-page link "#' + a.anchor + '" does not match any heading');
  }

  return {problems, headings: headings.length, tocEntries: toc.length, hasToc};
}

function safeDecode(s) {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

const isMain = process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(new URL(import.meta.url));
if (isMain) {
  if (!fs.existsSync(file)) {
    console.error('check-readme-toc: file not found: ' + file);
    process.exit(strict ? 1 : 0);
  }
  const result = analyze(fs.readFileSync(file, 'utf8'));
  if (result.problems.length) console.log(result.problems.join('\n'));
  console.log(
    'readme-toc: ' + result.problems.length + ' problem(s); ' + result.tocEntries + ' TOC entries, ' +
      result.headings + ' headings in ' + file + (strict ? '' : ' (report-only; pass --strict to fail)'),
  );
  if (result.problems.length && strict) process.exit(1);
}
