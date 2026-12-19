// CLI tests for the generators in website/scripts/, run on fixture repos.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {copyScript, exists, makeFixture, read, runScript, write} from './helpers.mjs';

const BLOB = 'https://github.com/LLazyEmail/awesome-newsletters/blob/main';

function readmeWith(sections) {
  return ['# Awesome Newsletters', '', 'Intro.', '']
    .concat(sections.flatMap(([title, body]) => [`## ${title}`, '', body, '']))
    .join('\n');
}

const FIVE = [
  ['Newsletter directories & roundups', '- [Dir](https://dir.example)'],
  ['Great articles to read', '- [Article](https://article.example)'],
  ['Demand Curve & growth tactics', '- [Growth](https://growth.example)'],
  ['Building a list', '- [List](https://list.example)'],
  ['Monetization', '- [Money](https://money.example)'],
];

// ------------------------------------------------------ docs from README
const DOCS = 'website/scripts/generate-docs-from-readme.mjs';

function docsFixture(t, readme) {
  const root = makeFixture(t);
  copyScript(root, DOCS);
  if (readme !== undefined) write(root, 'README.md', readme);
  return root;
}

test('docs-from-readme: writes front matter, heading and body for each mapped section', (t) => {
  const root = docsFixture(t, readmeWith(FIVE));
  const r = runScript(root, DOCS);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /wrote 5 docs from README\.md/);
  assert.equal(
    read(root, 'website/docs/directories.md'),
    [
      '---',
      'title: "Newsletter directories"',
      'sidebar_label: "Newsletter directories"',
      'description: "Curated resources: Newsletter directories"',
      '---',
      '',
      '# Newsletter directories',
      '',
      '- [Dir](https://dir.example)',
      '',
    ].join('\n'),
  );
  assert.match(r.stdout + r.stderr, /skip missing section: Templates & HTML email/);
  assert.equal(exists(root, 'website/docs/templates.md'), false);
});

test('docs-from-readme: rewrites repo-relative and README-anchor links', (t) => {
  const root = docsFixture(
    t,
    readmeWith([
      ...FIVE,
      [
        'Course / lesson scratch notes',
        'See [notes](./notes/README.md), [contributing](./CONTRIBUTING.md), [license](./LICENSE) and [Course / lesson scratch notes](#course--lesson-scratch-notes).',
      ],
    ]),
  );
  const r = runScript(root, DOCS);
  assert.equal(r.status, 0, r.stderr);
  const out = read(root, 'website/docs/course-notes.md');
  assert.ok(out.includes(`[notes](${BLOB}/notes/README.md)`), out);
  assert.ok(out.includes(`[contributing](${BLOB}/CONTRIBUTING.md)`), out);
  assert.ok(out.includes(`[license](${BLOB}/LICENSE)`), out);
  assert.ok(out.includes('[Course / lesson scratch notes](./course-notes.md)'), out);
  assert.ok(!out.includes('](./notes/README.md)'));
});

test('docs-from-readme: appends the notable-newsletters footer only to newsletters-to-study', (t) => {
  const root = docsFixture(t, readmeWith([...FIVE, ['Newsletters to study', '- [Brew](https://brew.example)']]));
  assert.equal(runScript(root, DOCS).status, 0);
  assert.ok(
    read(root, 'website/docs/newsletters-to-study.md').endsWith(
      '- [Brew](https://brew.example)\n\nLonger profiles of many of these titles are under [Notable newsletters](./notable-newsletters/overview.md).\n',
    ),
  );
  assert.ok(read(root, 'website/docs/monetization.md').endsWith('- [Money](https://money.example)\n'));
});

test('docs-from-readme: ### subsections stay inside their ## section', (t) => {
  const root = docsFixture(
    t,
    readmeWith([...FIVE.slice(0, 4), ['Monetization', '### Paid\n\n- [A](https://a.example)\n\n### Sponsors\n\n- [B](https://b.example)']]),
  );
  assert.equal(runScript(root, DOCS).status, 0);
  const out = read(root, 'website/docs/monetization.md');
  assert.ok(out.includes('### Paid') && out.includes('### Sponsors'), out);
});

test('docs-from-readme: leaves docs untouched when fewer than 5 sections match', (t) => {
  const root = docsFixture(t, readmeWith(FIVE.slice(0, 4)));
  write(root, 'website/docs/directories.md', 'keep me\n');
  const r = runScript(root, DOCS);
  assert.equal(r.status, 0);
  assert.match(r.stderr, /only 4\/17 sections found in README; leaving website\/docs unchanged/);
  assert.equal(read(root, 'website/docs/directories.md'), 'keep me\n');
});

test('docs-from-readme: exits 1 when README.md is missing', (t) => {
  const root = docsFixture(t, undefined);
  const r = runScript(root, DOCS);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /README\.md not found/);
});

// ------------------------------------------------------------- docs index
const INDEX = 'website/scripts/generate-docs-index.mjs';

test('docs-index: lists pages with front-matter, heading or filename titles', (t) => {
  const root = makeFixture(t);
  copyScript(root, INDEX);
  write(root, 'website/docs/a-front.md', '---\ntitle: "Front title"\n---\n\n# Heading\n');
  write(root, 'website/docs/b-heading.md', 'Intro\n\n# Heading title\n');
  write(root, 'website/docs/c-fallback.mdx', 'no title here\n');
  write(root, 'website/docs/guides/d.md', "---\ntitle: 'Quoted'\n---\n");
  write(root, 'website/docs/_partial.md', '# Hidden\n');
  write(root, 'website/docs/.draft.md', '# Draft\n');
  write(root, 'website/docs/pages-index.md', '# old index\n');
  write(root, 'website/docs/image.png', 'not markdown');
  const r = runScript(root, INDEX);
  assert.equal(r.status, 0, r.stderr);
  const out = read(root, 'website/docs/pages-index.md');
  const items = out.split('\n').filter((l) => l.startsWith('- ['));
  assert.deepEqual(items, [
    '- [Front title](./a-front.md)',
    '- [Heading title](./b-heading.md)',
    '- [c-fallback.mdx](./c-fallback.mdx)',
    '- [Quoted](./guides/d.md)',
  ]);
  assert.match(out, /^---\nsidebar_position: 99\ntitle: All docs pages/);
  assert.match(r.stdout, /\(4 pages\)/);
});

// ---------------------------------------------------------------- catalog
const CATALOG = 'website/scripts/generate-catalog.mjs';

test('catalog: parses entries, tags them, skips badges and non-http links', (t) => {
  const root = makeFixture(t);
  copyScript(root, CATALOG);
  write(root, 'website/src/data/.keep', '');
  write(
    root,
    'README.md',
    [
      '[![Awesome](https://awesome.re/badge.svg)](https://awesome.re)',
      '- [Notes](./notes/README.md)',
      '- [Beehiiv Growth Guide](https://beehiiv.example/guide) — how to grow',
      '- [Repo](https://github.com/example/repo)',
    ].join('\n'),
  );
  write(
    root,
    'website/docs/ops.md',
    '- [SPF setup](https://spf.example): configure SPF — ⚠️ 404 when checked\n',
  );
  const r = runScript(root, CATALOG);
  assert.equal(r.status, 0, r.stderr);
  const api = read(root, 'website/static/api/v1/catalog.json');
  assert.equal(read(root, 'website/src/data/catalog.json'), api);
  const data = JSON.parse(api);
  assert.equal(data.name, 'Awesome Newsletters catalog');
  assert.deepEqual(
    data.items.map((i) => i.name),
    ['Beehiiv Growth Guide', 'Repo', 'SPF setup'],
  );
  const [beehiiv, repo, spf] = data.items;
  assert.equal(beehiiv.id, 'beehiiv-growth-guide');
  assert.equal(beehiiv.description, 'how to grow');
  assert.deepEqual(beehiiv.tags, ['growth', 'platform', 'readme']);
  assert.equal(beehiiv.sourcePage, '/');
  assert.deepEqual(repo.tags, ['github', 'readme']);
  assert.equal(spf.description, 'configure SPF');
  assert.equal(spf.section, 'ops');
  assert.deepEqual(spf.tags, ['deliverability', 'ops']);
  assert.deepEqual(data.tags, ['deliverability', 'github', 'growth', 'ops', 'platform', 'readme']);
  assert.match(r.stdout, /catalog: 3 items, 6 tags/);
});

test('catalog: missing source files are skipped', (t) => {
  const root = makeFixture(t);
  copyScript(root, CATALOG);
  write(root, 'website/src/data/.keep', '');
  const r = runScript(root, CATALOG);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(read(root, 'website/static/api/v1/catalog.json')).items, []);
});

// ---------------------------------------------------------------- metrics
const METRICS = 'website/scripts/generate-metrics.mjs';

test('metrics: counts README and nested docs links separately', (t) => {
  const root = makeFixture(t);
  copyScript(root, METRICS);
  write(root, 'README.md', '- [A](https://a.example)\n- [B](http://b.example)\n- [rel](./x.md)\n');
  write(root, 'website/docs/one.md', '[C](https://c.example) and [D](https://d.example)\n');
  write(root, 'website/docs/nested/two.md', '[E](https://e.example)\n');
  write(root, 'website/docs/nested/skip.mdx', '[F](https://f.example)\n');
  const r = runScript(root, METRICS);
  assert.equal(r.status, 0, r.stderr);
  const m = JSON.parse(read(root, 'website/static/api/v1/metrics.json'));
  assert.equal(m.readmeLinks, 2);
  assert.equal(m.docsFiles, 2);
  assert.equal(m.docsLinks, 3);
  assert.equal(m.totalTrackedLinks, 5);
  assert.ok(!Number.isNaN(Date.parse(m.generatedAt)));
});

// ------------------------------------------------------ notable newsletters
const NOTABLE = 'website/scripts/generate-notable-newsletters.mjs';

test('notable-newsletters: builds profiles from nested front matter, sorted by name', (t) => {
  const root = makeFixture(t);
  copyScript(root, NOTABLE);
  const dir = 'website/docs/notable-newsletters';
  write(
    root,
    `${dir}/zeta.md`,
    '---\ntitle: "Zeta"\ndescription: "Why Zeta"\nsource:\n  name: Zeta Daily\n  homepage: https://zeta.example/\n  topic: tech\n---\n\n# Zeta\n',
  );
  write(root, `${dir}/sub/alpha.md`, "---\ntitle: 'Alpha'\nsource:\n  name: 'Alpha Letter'\n---\n");
  write(root, `${dir}/plain.md`, '# Plain page\n');
  for (const skip of ['index.md', 'overview.md', '_SOURCE_TEMPLATE.md', '_category_.json']) {
    write(root, `${dir}/${skip}`, '---\ntitle: skip\n---\n');
  }
  const r = runScript(root, NOTABLE);
  assert.equal(r.status, 0, r.stderr);
  const data = JSON.parse(read(root, 'website/static/api/v1/notable-newsletters.json'));
  assert.equal(data.count, 3);
  assert.deepEqual(
    data.newsletters.map((n) => n.name),
    ['Alpha Letter', 'plain', 'Zeta Daily'],
  );
  const zeta = data.newsletters.find((n) => n.id === 'zeta');
  assert.deepEqual(
    {...zeta},
    {
      id: 'zeta',
      name: 'Zeta Daily',
      topic: 'tech',
      homepage: 'https://zeta.example/',
      sourcePage: '/docs/notable-newsletters/zeta',
      path: 'notable-newsletters/zeta.md',
      whyStudy: 'Why Zeta',
    },
  );
  const alpha = data.newsletters.find((n) => n.id === 'alpha');
  assert.equal(alpha.topic, 'general');
  assert.equal(alpha.path, 'notable-newsletters/sub/alpha.md');
  assert.deepEqual(data.byTopic, {general: 2, tech: 1});
  assert.match(r.stdout, /notable-newsletters: 3 profiles/);
});

test('notable-newsletters: writes an empty list when the folder is missing', (t) => {
  const root = makeFixture(t);
  copyScript(root, NOTABLE);
  const r = runScript(root, NOTABLE);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(read(root, 'website/static/api/v1/notable-newsletters.json')).count, 0);
});
