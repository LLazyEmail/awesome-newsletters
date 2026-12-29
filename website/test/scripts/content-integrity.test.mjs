// Integrity checks for the current catalog, docs, navigation and internal links.
// Offline and dependency-free (Node >= 20). Generators run only in a temporary copy.
import {after, before, test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const REPO = 'https://github.com/LLazyEmail/awesome-newsletters';
const SITE = 'https://llazyemail.github.io/awesome-newsletters';
const BT = String.fromCharCode(96);
let generatedRoot;

function walk(root, dir = '') {
  const abs = path.join(root, dir);
  if (!fs.existsSync(abs)) return [];
  return fs.readdirSync(abs, {withFileTypes: true}).sort((a, b) => a.name.localeCompare(b.name)).flatMap((e) => {
    const rel = dir ? dir + '/' + e.name : e.name;
    if (e.isDirectory()) {
      if (['.git', 'node_modules', '.docusaurus', '.cache-loader'].includes(e.name) || rel === 'website/build') return [];
      return walk(root, rel);
    }
    return e.isFile() ? [rel] : [];
  });
}

const read = (root, file) => fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n/g, '\n');
const json = (root, file) => JSON.parse(read(root, file));
const nonempty = (v) => typeof v === 'string' && v.trim().length > 0;
const normalizeRoute = (route) => route.replace(/\/+$/, '') || '/';
const assertNone = (errors) => assert.deepEqual(errors, [], '\n' + errors.join('\n'));

function duplicates(values) {
  const seen = new Set();
  const repeated = new Set();
  for (const v of values) {
    if (seen.has(v)) repeated.add(v);
    seen.add(v);
  }
  return [...repeated];
}

function isHttp(value) {
  if (!nonempty(value) || /\s/.test(value) || !/^https?:\/\//i.test(value)) return false;
  try { return Boolean(new URL(value).hostname); } catch { return false; }
}

before(() => {
  generatedRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'awesome-newsletters-integrity-'));
  for (const file of walk(repoRoot)) {
    const dest = path.join(generatedRoot, file);
    fs.mkdirSync(path.dirname(dest), {recursive: true});
    fs.copyFileSync(path.join(repoRoot, file), dest);
  }
  // Published JSON and the index are refreshed after merging; check fresh output.
  for (const name of [
    'generate-docs-from-readme.mjs',
    'generate-catalog.mjs',
    'generate-notable-newsletters.mjs',
    'generate-metrics.mjs',
    'generate-docs-index.mjs',
  ]) {
    const result = spawnSync(process.execPath, [path.join(generatedRoot, 'website/scripts', name)], {
      cwd: generatedRoot,
      encoding: 'utf8',
    });
    assert.ifError(result.error);
    assert.equal(result.status, 0, name + ' failed:\n' + result.stdout + result.stderr);
    assert.ok(!/skip missing section:|leaving website\/docs unchanged/.test(result.stdout + result.stderr),
      name + ' skipped content:\n' + result.stdout + result.stderr);
  }
});

after(() => {
  if (generatedRoot) fs.rmSync(generatedRoot, {recursive: true, force: true});
});

function scalar(raw, file) {
  const value = raw.trim().replace(/\s+#.*$/, '');
  if (value.startsWith('"')) {
    assert.match(value, /^"(?:[^"\\]|\\.)*"$/, file + ': invalid double-quoted value: ' + value);
    return value.slice(1, -1).replace(/\\(["\\])/g, '$1');
  }
  if (value.startsWith("'")) {
    assert.match(value, /^'(?:[^']|'')*'$/, file + ': invalid single-quoted value: ' + value);
    return value.slice(1, -1).replace(/''/g, "'");
  }
  assert.ok(!/:(?:\s|$)/.test(value), file + ': unquoted YAML mapping separator in: ' + value);
  return value;
}

// Support the scalar, list and nested mapping fields used by this site's front matter.
function frontMatter(text, file) {
  const normalized = text.replace(/\r\n/g, '\n');
  assert.ok(normalized.startsWith('---\n'), file + ': must start with front matter');
  const end = /^---[ \t]*(?:\n|$)/m.exec(normalized.slice(4));
  assert.ok(end, file + ': front matter has no closing delimiter');
  const header = normalized.slice(4, 4 + end.index);
  const body = normalized.slice(4 + end.index + end[0].length);
  const data = Object.create(null);
  let parent;
  let blockScalar = false;
  for (const line of header.split('\n')) {
    if (!line.trim() || /^\s*#/.test(line)) continue;
    assert.ok(!/^ *\t/.test(line), file + ': tab indentation in front matter');
    const indent = line.match(/^ */)[0].length;
    if (indent && blockScalar) {
      data[parent] = [data[parent], line.trim()].filter(Boolean).join('\n');
      continue;
    }
    blockScalar = false;
    if (!indent) {
      const m = line.match(/^([A-Za-z0-9_-]+):(?:\s+(.*)|\s*)$/);
      assert.ok(m, file + ': invalid front matter line: ' + line);
      const [, key, raw = ''] = m;
      assert.ok(!Object.hasOwn(data, key), file + ': duplicate front matter key ' + key);
      parent = key;
      const value = raw.trim();
      if (!value || value.startsWith('#')) data[key] = '';
      else if (/^[|>][+-]?$/.test(value)) {
        data[key] = '';
        blockScalar = true;
      } else if (value.startsWith('[')) {
        assert.ok(value.endsWith(']'), file + ': unterminated list for ' + key);
        data[key] = value.slice(1, -1).split(',').map((v) => v.trim()).filter(Boolean).map((v) => scalar(v, file));
      } else data[key] = scalar(value, file);
    } else {
      assert.ok(parent, file + ': unexpected indentation: ' + line);
      const item = line.match(/^\s+-\s+(.+)$/);
      if (item) {
        if (data[parent] === '') data[parent] = [];
        assert.ok(Array.isArray(data[parent]), file + ': mixed values for ' + parent);
        data[parent].push(scalar(item[1], file));
      } else {
        const m = line.match(/^\s+([A-Za-z0-9_-]+):(?:\s+(.*)|\s*)$/);
        assert.ok(m, file + ': invalid nested front matter line: ' + line);
        if (indent > 2) continue;
        if (data[parent] === '') data[parent] = Object.create(null);
        assert.ok(data[parent] && typeof data[parent] === 'object' && !Array.isArray(data[parent]),
          file + ': mixed values for ' + parent);
        assert.ok(!Object.hasOwn(data[parent], m[1]), file + ': duplicate key ' + parent + '.' + m[1]);
        data[parent][m[1]] = scalar(m[2] ?? '', file);
      }
    }
  }
  return {data, body};
}

function docFiles(root) {
  return walk(root, 'website/docs').filter((f) => /\.mdx?$/.test(f) &&
    !f.slice('website/docs/'.length).split('/').some((p) => p.startsWith('_')));
}

function docs(root) {
  return docFiles(root).map((file) => {
    const {data, body} = frontMatter(read(root, file), file);
    const local = file.slice('website/docs/'.length).replace(/\.mdx?$/, '');
    const dir = path.posix.dirname(local);
    const id = data.id ? (dir === '.' ? data.id : dir + '/' + data.id) : local;
    let slug = '/' + local.replace(/(^|\/)(index|readme)$/i, '$1');
    if (data.slug) slug = data.slug.startsWith('/') ? data.slug : path.posix.join('/', dir, data.slug);
    return {file, id, route: normalizeRoute('/docs' + (slug === '/' ? '' : slug)), data, body};
  });
}

// Read the literal sidebar configuration without installing TypeScript.
function sidebarConfig(root) {
  const source = read(root, 'website/sidebars.ts');
  const tokens = [...source.matchAll(/\s+|\/\/[^\n]*|\/\*[\s\S]*?\*\/|'(?:\\[\s\S]|[^'\\])*'|"(?:\\[\s\S]|[^"\\])*"|[A-Za-z_$][\w$]*|-?\d+(?:\.\d+)?|[\s\S]/g)]
    .map((m) => m[0])
    .filter((t) => !/^\s|^\/\/|^\/\*/.test(t));
  const start = tokens.indexOf('sidebars');
  assert.ok(start >= 0, 'sidebars declaration not found');
  let cursor = tokens.indexOf('=', start) + 1;
  assert.ok(cursor > 0, 'sidebars initializer not found');
  const consume = (expected) => assert.equal(tokens[cursor++], expected, 'unexpected syntax in sidebars.ts');
  const unquote = (t) => t.slice(1, -1).replace(/\\(.)/g, '$1');

  function parse() {
    const t = tokens[cursor++];
    assert.ok(t !== undefined, 'unexpected end of sidebars.ts');
    if (t === '[' || t === '{') {
      const array = t === '[';
      const close = array ? ']' : '}';
      const result = array ? [] : Object.create(null);
      while (tokens[cursor] !== close) {
        if (array) result.push(parse());
        else {
          const token = tokens[cursor++];
          const key = /^['"]/.test(token ?? '') ? unquote(token) : token;
          consume(':');
          assert.ok(!Object.hasOwn(result, key), 'duplicate sidebar key: ' + key);
          result[key] = parse();
        }
        if (tokens[cursor] === close) break;
        consume(',');
      }
      consume(close);
      return result;
    }
    if (/^['"]/.test(t)) return unquote(t);
    if (t === 'true' || t === 'false') return t === 'true';
    if (t === 'null') return null;
    if (/^-?\d/.test(t)) return Number(t);
    throw new Error('unsupported sidebar token: ' + t);
  }
  return parse();
}

function stripCode(text, inline = false) {
  let fence = null;
  const result = text.replace(/\r\n/g, '\n').split('\n').map((line) => {
    const fenced = line.trimStart();
    const first = fenced[0];
    let length = 0;
    if (first === BT || first === '~') {
      while (fenced[length] === first) length++;
    }
    if (length >= 3) {
      if (!fence) fence = fenced.slice(0, length);
      else if (first === fence[0] && length >= fence.length && !fenced.slice(length).trim()) fence = null;
      return '';
    }
    return fence ? '' : line;
  }).join('\n');
  if (!inline) return result;
  return result.replace(new RegExp('(' + BT + '+)([\\s\\S]*?)\\1(?!' + BT + ')', 'g'),
    (m) => m.replace(/[^\n]/g, ' '));
}

function links(text) {
  const clean = stripCode(text, true);
  const result = [];
  const inline = /!?\[(?:[^\[\]\\\n]|\\.|\[[^\[\]\n]*\])*\]\(\s*(<[^>\n]*>|(?:[^()\s]|\([^()\s]*\))*)(?:\s+(?:"[^"\n]*"|'[^'\n]*'))?\s*\)/g;
  for (const m of clean.matchAll(inline)) result.push(m[1].replace(/^<|>$/g, ''));
  for (const m of clean.matchAll(/^\s{0,3}\[([^\]^][^\]]*)\]:\s*(<[^>\n]+>|\S+)/gm)) {
    result.push(m[2].replace(/^<|>$/g, ''));
  }
  return result;
}

function decode(value) {
  try { return decodeURIComponent(value); } catch { return value; }
}

function anchors(text) {
  const body = text.replace(/^---\n[\s\S]*?\n---(?:\n|$)/, '');
  const clean = stripCode(body);
  const result = new Set();
  for (const m of clean.matchAll(/^ {0,3}#{1,6}\s+(.+?)\s*#*\s*$/gm)) {
    const custom = m[1].match(/\s*\{#([^}]+)\}\s*$/);
    if (custom) {
      result.add(custom[1]);
      continue;
    }
    const plain = m[1].replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
      .split(BT).join('')
      .replace(/(\*\*|__)(.*?)\1/g, '$2')
      .replace(/<[^>]+>/g, '')
      .trim();
    const base = plain.toLowerCase().replace(/[^\p{L}\p{N}\p{M}_\- ]/gu, '').replace(/ /g, '-');
    let slug = base;
    for (let n = 1; result.has(slug); n++) slug = base + '-' + n;
    result.add(slug);
  }
  for (const m of clean.matchAll(/<[A-Za-z][\w-]*\b[^>]*\b(?:id|name)=["']([^"']+)["'][^>]*>/g)) {
    result.add(m[1]);
  }
  return result;
}

// Require exact spelling so paths also work on case-sensitive CI and hosting.
function exactExists(root, relative) {
  const clean = path.posix.normalize(relative).replace(/\/$/, '');
  if (clean === '.' || clean === '') return true;
  if (clean === '..' || clean.startsWith('../') || path.posix.isAbsolute(clean)) return false;
  let current = root;
  for (const part of clean.split('/')) {
    if (!fs.existsSync(current) || !fs.statSync(current).isDirectory()) return false;
    if (!fs.readdirSync(current).includes(part)) return false;
    current = path.join(current, part);
  }
  return true;
}

function siteRoutes(root) {
  const routes = new Map(docs(root).map((d) => [d.route, d.file]));
  for (const file of walk(root, 'website/docs').filter((f) => f.endsWith('/_category_.json'))) {
    const category = json(root, file);
    if (category.link?.type === 'generated-index') {
      const dir = path.posix.dirname(file).slice('website/docs/'.length);
      const route = normalizeRoute('/docs/' + (category.link.slug ?? dir).replace(/^\//, ''));
      if (!routes.has(route)) routes.set(route, null);
    }
  }
  for (const file of walk(root, 'website/src/pages')) {
    if (!/\.(tsx?|jsx?|mdx?)$/.test(file)) continue;
    const name = file.slice('website/src/pages/'.length).replace(/\.[^.]+$/, '');
    routes.set(normalizeRoute('/' + name.replace(/(^|\/)index$/, '$1')), /\.mdx?$/.test(file) ? file : null);
  }
  routes.set('/blog', null);
  for (const file of walk(root, 'website/blog')) {
    const m = path.posix.basename(file).match(/^(\d{4})-(\d{2})-(\d{2})-(.+)\.mdx?$/);
    if (!m) continue;
    const {data} = frontMatter(read(root, file), file);
    const slug = data.slug ? data.slug.replace(/^\//, '') : [m[1], m[2], m[3], m[4]].join('/');
    routes.set(normalizeRoute('/blog/' + slug), file);
  }
  for (const file of walk(root, 'website/static')) {
    const route = '/' + file.slice('website/static/'.length);
    if (!routes.has(route)) routes.set(route, null);
  }
  return routes;
}

function linkError(root, file, target, routes) {
  if (!target) return 'empty link target';
  let url = target;
  let repositoryLink = !file.startsWith('website/');
  const repoPrefix = [REPO + '/blob/main/', REPO + '/tree/main/'].find((prefix) => url.startsWith(prefix));
  if (repoPrefix) {
    url = '/' + url.slice(repoPrefix.length);
    repositoryLink = true;
  } else if (url === SITE || url.startsWith(SITE + '/') || url.startsWith(SITE + '#')) {
    url = url.slice(SITE.length) || '/';
    if (!url.startsWith('/')) url = '/' + url;
    repositoryLink = false;
  } else if (/^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(url)) {
    return /^https?:/i.test(url) && !isHttp(url) ? 'invalid HTTP URL' : null;
  }

  const hash = url.indexOf('#');
  const fragment = hash < 0 ? '' : decode(url.slice(hash + 1));
  const pathname = decode((hash < 0 ? url : url.slice(0, hash)).split('?')[0]);
  let resolved = null;
  if (!pathname) {
    resolved = file;
  } else if (repositoryLink) {
    const relative = pathname.startsWith('/') ? pathname.slice(1) : path.posix.join(path.posix.dirname(file), pathname);
    if (!exactExists(root, relative)) return 'repository path does not exist';
    resolved = path.posix.normalize(relative);
  } else if (pathname.startsWith('/')) {
    let route = pathname;
    if (route === '/awesome-newsletters') route = '/';
    else if (route.startsWith('/awesome-newsletters/')) route = route.slice('/awesome-newsletters'.length);
    route = normalizeRoute(route);
    if (!routes.has(route)) return 'site route does not exist';
    resolved = routes.get(route);
  } else {
    const relative = path.posix.normalize(path.posix.join(path.posix.dirname(file), pathname));
    if (exactExists(root, relative) && fs.statSync(path.join(root, relative)).isFile()) {
      resolved = relative;
    } else {
      const allDocs = docs(root);
      const from = allDocs.find((d) => d.file === file);
      const sourceRelative = allDocs.find((d) => d.file.replace(/\.mdx?$/, '') === relative);
      if (sourceRelative) resolved = sourceRelative.file;
      else {
        const route = from && normalizeRoute(new URL(pathname, 'https://local.invalid' + from.route).pathname);
        if (!route || !routes.has(route)) return 'relative file or route does not exist';
        resolved = routes.get(route);
      }
    }
  }
  if (fragment && resolved && /\.mdx?$/i.test(resolved) && fs.statSync(path.join(root, resolved)).isFile()) {
    if (!anchors(read(root, resolved)).has(fragment)) return 'anchor does not exist in ' + resolved;
  }
  return null;
}

test('front matter: every docs page and blog post has metadata and content', () => {
  const files = [...docFiles(repoRoot), ...walk(repoRoot, 'website/blog').filter((f) => /\.mdx?$/.test(f))];
  assert.ok(files.length > 0, 'no documentation found');
  const errors = [];
  for (const file of files) {
    try {
      const {data, body} = frontMatter(read(repoRoot, file), file);
      assert.ok(nonempty(data.title), 'title must be a non-empty string');
      if (file.startsWith('website/docs/')) assert.ok(nonempty(data.description), 'description must be a non-empty string');
      for (const key of ['sidebar_label', 'slug', 'id']) {
        if (data[key] !== undefined) assert.ok(nonempty(data[key]), key + ' must be a non-empty string');
      }
      if (data.sidebar_position !== undefined) {
        assert.match(String(data.sidebar_position), /^-?\d+(?:\.\d+)?$/, 'sidebar_position must be numeric');
      }
      for (const key of ['keywords', 'topics', 'audience']) {
        if (data[key] !== undefined) {
          assert.ok(Array.isArray(data[key]) && data[key].length > 0 && data[key].every(nonempty),
            key + ' must be a non-empty list of strings');
        }
      }
      assert.ok(body.trim(), 'page body is empty');
    } catch (error) {
      errors.push(error.message.startsWith(file + ':') ? error.message : file + ': ' + error.message);
    }
  }
  assertNone(errors);
});

test('front matter: docs IDs and routes are unique and canonical paths match', () => {
  const pages = docs(repoRoot);
  const errors = [];
  for (const id of duplicates(pages.map((d) => d.id))) errors.push('duplicate docs ID: ' + id);
  for (const route of duplicates(pages.map((d) => d.route))) errors.push('duplicate docs route: ' + route);
  for (const doc of pages) {
    const canonical = doc.data.seo?.canonical_path;
    if (canonical !== undefined && (typeof canonical !== 'string' || normalizeRoute(canonical) !== doc.route)) {
      errors.push(doc.file + ': canonical_path ' + canonical + ' does not match ' + doc.route);
    }
  }
  assertNone(errors);
});

test('sidebar: every docs page is reachable exactly once', () => {
  const pages = docs(repoRoot);
  const byId = new Map(pages.map((doc) => [doc.id, doc]));
  const sidebars = sidebarConfig(repoRoot);
  const errors = [];
  assert.ok(Object.keys(sidebars).length > 0, 'no sidebars defined');

  for (const [name, sidebar] of Object.entries(sidebars)) {
    assert.ok(Array.isArray(sidebar), name + ' must be a list');
    const reached = [];
    function addDoc(id, reference = false) {
      if (!byId.has(id)) errors.push(name + ': unknown docs ID ' + id);
      else if (!reference) reached.push(id);
    }
    function visit(item) {
      if (typeof item === 'string') return addDoc(item);
      assert.ok(item && typeof item === 'object', name + ': invalid sidebar item');
      if (item.type === 'doc') return addDoc(item.id);
      if (item.type === 'ref') return addDoc(item.id, true);
      if (item.type === 'autogenerated') {
        assert.ok(nonempty(item.dirName), name + ': autogenerated item needs dirName');
        const prefix = 'website/docs/' + item.dirName + '/';
        const children = pages.filter((doc) => doc.file.startsWith(prefix));
        if (!children.length) errors.push(name + ': empty or missing sidebar directory ' + item.dirName);
        for (const child of children) reached.push(child.id);
        return;
      }
      if (item.type === 'category') {
        if (!nonempty(item.label)) errors.push(name + ': category needs a label');
        if (item.link?.type === 'doc') addDoc(item.link.id);
        assert.ok(Array.isArray(item.items), name + ': category ' + item.label + ' needs items');
        item.items.forEach(visit);
        return;
      }
      if (item.type === 'link') {
        if (!nonempty(item.href)) errors.push(name + ': link needs href');
        else {
          const error = linkError(repoRoot, 'website/sidebars.ts', item.href, siteRoutes(repoRoot));
          if (error) errors.push(name + ' -> ' + item.href + ': ' + error);
        }
        return;
      }
      errors.push(name + ': unsupported sidebar item type ' + item.type);
    }
    sidebar.forEach(visit);
    for (const id of duplicates(reached)) errors.push(name + ': docs page appears more than once: ' + id);
    for (const [id, doc] of byId) {
      if (!reached.includes(id) && doc.data.draft !== 'true' && doc.data.unlisted !== 'true') {
        errors.push(name + ': docs page is missing from sidebar: ' + id);
      }
    }
  }
  assertNone(errors);
});

test('sidebar: category metadata and linked docs are valid', () => {
  const pages = docs(repoRoot);
  const categories = walk(repoRoot, 'website/docs').filter((f) => f.endsWith('/_category_.json'));
  const errors = [];
  for (const file of categories) {
    const category = json(repoRoot, file);
    if (!nonempty(category.label)) errors.push(file + ': missing label');
    if (category.position !== undefined && !Number.isFinite(category.position)) errors.push(file + ': position must be numeric');
    if (category.link?.type === 'doc' && !pages.some((d) => d.id === category.link.id)) {
      errors.push(file + ': unknown linked doc ' + category.link.id);
    }
  }
  assertNone(errors);
});

test('docs: README mappings and mirrored pages stay consistent', () => {
  const generator = read(repoRoot, 'website/scripts/generate-docs-from-readme.mjs');
  const block = generator.match(/const MAPPING = \[([\s\S]*?)\n\];/);
  assert.ok(block, 'README-to-docs mapping not found');
  const mapping = [...block[1].matchAll(/\[\s*'([^']+)'\s*,\s*'([^']+)'\s*,\s*'([^']+)'\s*\]/g)];
  assert.ok(mapping.length > 0, 'README-to-docs mapping is empty');
  const headings = [...stripCode(read(repoRoot, 'README.md')).matchAll(/^## (.+)$/gm)].map((m) => m[1].trim());
  const errors = duplicates(headings).map((title) => 'duplicate README section: ' + title);
  for (const file of duplicates(mapping.map((m) => m[2]))) errors.push('multiple README sections write to ' + file);
  for (const [, title, file, pageTitle] of mapping) {
    if (!headings.includes(title)) errors.push('README section is missing: ' + title);
    const target = 'website/docs/' + file;
    if (!exactExists(generatedRoot, target)) {
      errors.push('mirrored page was not generated: ' + target);
      continue;
    }
    const {data, body} = frontMatter(read(generatedRoot, target), target);
    if (data.title !== pageTitle) errors.push(target + ': unexpected generated title ' + data.title);
    if (!body.trim()) errors.push(target + ': generated page is empty');
  }
  assertNone(errors);
});

function checkCatalog(catalog) {
  assert.equal(catalog.version, '1.0.0');
  assert.ok(nonempty(catalog.generatedAt) && Number.isFinite(Date.parse(catalog.generatedAt)), 'invalid generatedAt');
  assert.ok(Array.isArray(catalog.items) && catalog.items.length > 0, 'catalog must contain items');
  assert.ok(Array.isArray(catalog.tags), 'catalog tags must be a list');
  const errors = [];
  catalog.items.forEach((item, index) => {
    const label = 'catalog item ' + index + ' (' + item.name + ')';
    for (const key of ['id', 'name', 'section', 'sourcePage', 'sourceFile']) {
      if (!nonempty(item[key])) errors.push(label + ': missing ' + key);
    }
    if (!isHttp(item.url)) errors.push(label + ': invalid URL ' + item.url);
    if (typeof item.description !== 'string') errors.push(label + ': description must be a string');
    if (!Array.isArray(item.tags) || !item.tags.length || !item.tags.every(nonempty)) {
      errors.push(label + ': tags must be a non-empty list of strings');
    } else if (duplicates(item.tags).length) errors.push(label + ': duplicate tags');
  });
  assertNone(errors);
  const usedTags = [...new Set(catalog.items.flatMap((item) => item.tags))].sort();
  assert.deepEqual(catalog.tags, usedTags, 'catalog tag index must list exactly the tags in use, sorted');
}

test('catalog: published data is valid and matches the website copy', () => {
  const data = json(repoRoot, 'website/src/data/catalog.json');
  checkCatalog(data);
  assert.deepEqual(json(repoRoot, 'website/static/api/v1/catalog.json'), data,
    'public catalog API differs from website catalog');
});

test('catalog: regenerated entries point to their source pages and links', () => {
  const catalog = json(generatedRoot, 'website/src/data/catalog.json');
  checkCatalog(catalog);
  assert.deepEqual(json(generatedRoot, 'website/static/api/v1/catalog.json'), catalog);
  const routes = siteRoutes(generatedRoot);
  const errors = [];
  const sourceCache = new Map();
  for (const item of catalog.items) {
    const file = item.sourceFile === 'README.md' ? 'README.md' : 'website/docs/' + item.sourceFile;
    if (!exactExists(generatedRoot, file)) {
      errors.push(item.name + ': missing source file ' + file);
      continue;
    }
    if (file === 'README.md') {
      if (item.sourcePage !== '/') errors.push(item.name + ': README entry must point to /');
    } else if (routes.get(normalizeRoute(item.sourcePage)) !== file) {
      errors.push(item.name + ': ' + item.sourcePage + ' does not resolve to ' + file);
    }
    if (!sourceCache.has(file)) sourceCache.set(file, read(generatedRoot, file));
    if (!sourceCache.get(file).includes(item.url)) {
      errors.push(item.name + ': URL is absent from ' + file + ': ' + item.url);
    }
  }
  assertNone(errors);
});

test('catalog: regenerated mirrored entries are also present in the README catalog', () => {
  const catalog = json(generatedRoot, 'website/src/data/catalog.json');
  const readmeUrls = new Set(catalog.items.filter((item) => item.sourceFile === 'README.md').map((item) => item.url));
  assert.ok(readmeUrls.size > 0, 'catalog contains no README entries');
  const missing = catalog.items.filter((item) => item.sourceFile !== 'README.md' && !readmeUrls.has(item.url));
  assertNone(missing.map((item) => item.sourceFile + ': URL missing from README catalog: ' + item.url));
});

test('notable newsletters: regenerated profiles resolve to the correct docs pages', () => {
  const committed = json(repoRoot, 'website/static/api/v1/notable-newsletters.json');
  const current = json(generatedRoot, 'website/static/api/v1/notable-newsletters.json');
  for (const payload of [committed, current]) {
    assert.ok(Array.isArray(payload.newsletters) && payload.newsletters.length > 0);
    assert.equal(payload.count, payload.newsletters.length);
    assertNone(duplicates(payload.newsletters.map((n) => n.id)).map((id) => 'duplicate profile ID: ' + id));
    const counts = new Map();
    for (const n of payload.newsletters) {
      assert.ok(nonempty(n.id) && nonempty(n.name) && nonempty(n.topic), 'profile needs id, name and topic');
      if (n.homepage) assert.ok(isHttp(n.homepage), n.id + ': invalid homepage ' + n.homepage);
      counts.set(n.topic, (counts.get(n.topic) ?? 0) + 1);
    }
    assert.deepEqual(new Map(Object.entries(payload.byTopic)), counts);
  }
  const routes = siteRoutes(generatedRoot);
  const errors = [];
  for (const n of current.newsletters) {
    const file = 'website/docs/' + n.path;
    if (!exactExists(generatedRoot, file)) {
      errors.push(n.id + ': missing profile ' + file);
      continue;
    }
    if (routes.get(normalizeRoute(n.sourcePage)) !== file) errors.push(n.id + ': sourcePage does not resolve to ' + file);
    const {data} = frontMatter(read(generatedRoot, file), file);
    if (data.source?.homepage && data.source.homepage !== n.homepage) {
      errors.push(n.id + ': homepage differs from front matter');
    }
  }
  const profiles = docFiles(generatedRoot).filter((f) =>
    f.startsWith('website/docs/notable-newsletters/') &&
    !['index.md', 'overview.md', '_SOURCE_TEMPLATE.md'].includes(path.posix.basename(f)));
  assert.deepEqual(current.newsletters.map((n) => 'website/docs/' + n.path).sort(), profiles.sort());
  assertNone(errors);
});

test('glossary: published copy matches the site and terms are unique', () => {
  const data = json(repoRoot, 'website/src/data/glossary.json');
  assert.ok(Array.isArray(data) && data.length > 0);
  for (const entry of data) {
    assert.ok(nonempty(entry.term) && nonempty(entry.definition), 'glossary entry needs a term and definition');
  }
  assertNone(duplicates(data.map((entry) => entry.term.trim().toLowerCase())).map((term) => 'duplicate term: ' + term));
  assert.deepEqual(json(repoRoot, 'website/static/api/v1/glossary.json'), data);
});

test('metrics: regenerated counts match the current README and docs', () => {
  const committed = json(repoRoot, 'website/static/api/v1/metrics.json');
  const current = json(generatedRoot, 'website/static/api/v1/metrics.json');
  for (const metrics of [committed, current]) {
    for (const key of ['readmeLinks', 'docsFiles', 'docsLinks', 'totalTrackedLinks']) {
      assert.ok(Number.isInteger(metrics[key]) && metrics[key] >= 0, key + ' must be a non-negative integer');
    }
    assert.equal(metrics.totalTrackedLinks, metrics.readmeLinks + metrics.docsLinks);
  }
  const count = (text) => [...text.matchAll(/\[[^\]]+\]\((https?:\/\/[^)]+)\)/g)].length;
  const files = walk(generatedRoot, 'website/docs').filter((f) => f.endsWith('.md'));
  assert.equal(current.docsFiles, files.length);
  assert.equal(current.readmeLinks, count(read(generatedRoot, 'README.md')));
  assert.equal(current.docsLinks, files.reduce((sum, file) => sum + count(read(generatedRoot, file)), 0));
});

test('docs index: regeneration lists every other docs page exactly once', () => {
  const file = 'website/docs/pages-index.md';
  const {body} = frontMatter(read(generatedRoot, file), file);
  const targets = links(body).map((link) => path.posix.normalize(path.posix.join('website/docs', link)));
  assert.deepEqual([...targets].sort(), docFiles(generatedRoot).filter((f) => f !== file).sort());
});

test('links: README, docs and blog internal links and anchors resolve', () => {
  const errors = new Set();
  for (const root of [repoRoot, generatedRoot]) {
    const routes = siteRoutes(root);
    const files = ['README.md', ...docFiles(root), ...walk(root, 'website/blog').filter((f) => /\.mdx?$/.test(f))];
    for (const file of files) {
      for (const target of links(read(root, file))) {
        const error = linkError(root, file, target, routes);
        if (error) errors.add(file + ' -> ' + target + ': ' + error);
      }
    }
  }
  assertNone([...errors]);
});

test('links: navbar, footer and site images resolve', () => {
  const source = read(repoRoot, 'website/docusaurus.config.ts');
  const routes = siteRoutes(repoRoot);
  const errors = [];
  const navigation = [...source.matchAll(/\b(to|href):\s*(['"])(.*?)\2/g)];
  assert.ok(navigation.length > 0, 'no navigation links found');
  for (const [, , , target] of navigation) {
    const error = linkError(repoRoot, 'website/docusaurus.config.ts', target, routes);
    if (error) errors.push('navigation -> ' + target + ': ' + error);
  }
  const sidebars = sidebarConfig(repoRoot);
  for (const m of source.matchAll(/\bsidebarId:\s*['"]([^'"]+)['"]/g)) {
    if (!Object.hasOwn(sidebars, m[1])) errors.push('navbar references unknown sidebar ' + m[1]);
  }
  for (const m of source.matchAll(/\b(?:favicon|src|image):\s*['"]([^'"]+)['"]/g)) {
    const target = m[1];
    if (/^https?:/i.test(target)) continue;
    if (!exactExists(repoRoot, 'website/static/' + target.replace(/^\//, ''))) {
      errors.push('missing site image: ' + target);
    }
  }
  assertNone(errors);
});

test('validators: detect malformed front matter and broken links, ignoring code examples', () => {
  for (const text of [
    '# No front matter',
    '---\ntitle: Missing end\n',
    '---\ntitle: One\ntitle: Two\n---\nBody',
    '---\ntitle: Broken: mapping\n---\nBody',
    '---\ntitle: "Unclosed\n---\nBody',
  ]) {
    assert.throws(() => frontMatter(text, 'bad.md'), /bad\.md/, text);
  }
  const code = BT.repeat(3);
  const sample = [
    '[Page](./README.md)',
    BT + '[Example](missing.md)' + BT,
    code + 'md',
    '[Fenced](also-missing.md)',
    code,
    '[Reference]: ./README.md',
  ].join('\n');
  assert.deepEqual(links(sample), ['./README.md', './README.md']);
  const routes = siteRoutes(repoRoot);
  assert.equal(linkError(repoRoot, 'README.md', './README.md', routes), null);
  assert.ok(linkError(repoRoot, 'README.md', './does-not-exist.md', routes));
  assert.ok(linkError(repoRoot, 'README.md', '#does-not-exist-anchor', routes));
  assert.ok(linkError(repoRoot, 'README.md', '../outside.md', routes));
  assert.ok(linkError(repoRoot, 'website/docs/intro.md', '/docs/does-not-exist', routes));
});
