# Contributor and CI guide

How changes to [LLazyEmail/awesome-newsletters](https://github.com/LLazyEmail/awesome-newsletters) are checked, how the Docusaurus site is built from the list, and what happens after a merge. Everything here is taken from the files in this repository (`.github/workflows/`, `scripts/`, `website/package.json`, `website/scripts/`). For the contributor rules themselves, see [`CONTRIBUTING.md`](../CONTRIBUTING.md).

## Repository layout

| Path | What it is |
| --- | --- |
| `README.md` | The curated awesome list. Source of truth for the mirrored docs pages. |
| `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, `SECURITY.md` | Contributor rules, conduct, private security reporting. |
| `AGENTS.md`, `CLAUDE.md` | Guidance for AI coding agents. |
| `notes/` | Preserved scratch / course notes. |
| `scripts/` | Local list checks: `validate-entry-format.mjs`, `check-duplicate-links.mjs`, `check-sorted-sections.mjs`. |
| `website/` | Docusaurus 3 site (Node >= 20). Generators live in `website/scripts/`; JSON output in `website/static/api/v1/`. |
| `MERGE_ORDER.md` | Maintainer merge checklist (excluded from markdownlint and lychee). |

## Adding a newsletter or resource

1. Add the entry to the most relevant `##` section of `README.md`, in this format:

   ```markdown
   - [Name](https://example.com) — short description
   ```

2. If the section is mirrored on the docs site, the matching page under `website/docs/` is regenerated from `README.md` by `generate-docs-from-readme.mjs` (see the mapping below). Contributor PRs usually update both files so the committed docs page matches the README.
3. Run the local checks (see [Running checks locally](#running-checks-locally)).
4. Open a **draft** pull request against `main` and fill in [`.github/PULL_REQUEST_TEMPLATE.md`](../.github/PULL_REQUEST_TEMPLATE.md). Say why the resource belongs here.
5. Keep each PR to one concern, and keep existing entries.

Entry rules enforced or reported by the list checks:

- **Entry format** (`scripts/validate-entry-format.mjs`, CI mode `fail`): list bullets that contain a link must parse as `- [Title](https://url)` with a non-empty title and an `http(s)` or `mailto:` URL. Plain bullets without links are fine, and code fences are skipped.
- **Duplicate links** (`scripts/check-duplicate-links.mjs`, CI mode `warn`): reports URLs that appear more than once (trailing slash and case ignored; badge images skipped). Warnings do not fail CI, so intentional cross-references stay green.
- **Sorted sections** (`scripts/check-sorted-sections.mjs`, CI mode `warn`): reports `##` / `###` sections whose link titles are not alphabetical (case-insensitive). Warnings do not fail CI.

## How the docs site is built from the list

`website/package.json` runs `prebuild` before `docusaurus build`:

```bash
npm run generate:docs-from-readme && npm run generate:metrics
```

`prestart` runs `generate:docs-from-readme` before the dev server.

`website/scripts/generate-docs-from-readme.mjs` splits `README.md` on level-2 (`##`) headings and rewrites these docs pages from the matching README sections:

| README section | Docs page |
| --- | --- |
| Newsletter directories & roundups | `website/docs/directories.md` |
| Great articles to read | `website/docs/articles.md` |
| Demand Curve & growth tactics | `website/docs/growth.md` |
| Building a list | `website/docs/list-building.md` |
| Monetization | `website/docs/monetization.md` |
| Templates & HTML email | `website/docs/templates.md` |
| GitHub repositories | `website/docs/github-repos.md` |
| Ops, deliverability & Sendy notes | `website/docs/ops.md` |
| Compliance & privacy | `website/docs/compliance.md` |
| Careers & jobs | `website/docs/careers.md` |
| Writer & editing tools | `website/docs/writer-tools.md` |
| Referral & growth tools | `website/docs/referral-tools.md` |
| Arthur Tkachenko articles | `website/docs/arthur-articles.md` |
| Course / lesson scratch notes | `website/docs/course-notes.md` |
| Link health | `website/docs/link-health.md` |
| Newsletters to study | `website/docs/newsletters-to-study.md` |
| Newsletter analytics & metrics | `website/docs/analytics.md` |

Consequences:

- For these pages, an edit made only in `website/docs/` is overwritten on the next build. Change the README section instead.
- Each generated page gets fresh front matter (`title`, `sidebar_label`, `description`), and README-relative links such as `./CONTRIBUTING.md` are rewritten to GitHub blob URLs.
- If fewer than 5 mapped sections are found in the README, the script leaves `website/docs/` unchanged.
- Other docs pages (for example `intro.md`, `guides/`, `notable-newsletters/`, `contributing.md`) are not generated from the README.

Other generators in `website/scripts/`: `generate-catalog.mjs`, `generate-metrics.mjs`, `generate-notable-newsletters.mjs`, `generate-docs-index.mjs`, `generate-changelog.mjs`. See [`website/README.md`](../website/README.md) for the public JSON API.

## CI checks on pull requests

| Workflow | Runs on | What it does | Fails the PR? |
| --- | --- | --- | --- |
| `docs-ci.yml` (Docs CI) | PR touching `README.md`, `CONTRIBUTING.md`, `AGENTS.md`, `CLAUDE.md`, `CHANGELOG.md`, `notes/**`, `website/**`, the workflow, `.markdownlint.json`, `.lychee.toml`; also weekly | markdownlint on `README.md`, `CONTRIBUTING.md`, `AGENTS.md`, `CLAUDE.md`; lychee link check on `README.md` and `notes/**` (accepts 200, 204, 206, 403, 429; twitter/x.com excluded); Docusaurus build of `website/`; annotates logs and comments on the PR | Yes, on lint, link, or build errors |
| `build-images.yml` (Build images) | Every PR | Builds `website/` and checks images | Yes, on broken images |
| `validate-entries.yml` (Validate README entries) | PR touching `README.md`, the script, or the workflow | Entry format check | Yes |
| `check-duplicate-links.yml` | PR touching `README.md`, the script, or the workflow | Duplicate link check in warn mode | No (warnings only) |
| `check-sorted-sections.yml` | PR touching `README.md`, the script, or the workflow | Alphabetical section check in warn mode | No (warnings only) |
| `star-request.yml` | PR opened (`pull_request_target`) | Posts a star-request comment | No |

All of these call reusable workflows from [`LLazyEmail/documentation-actions`](https://github.com/LLazyEmail/documentation-actions) at `@v2`.

## What runs after a merge to `main`

| Workflow | Trigger | Result |
| --- | --- | --- |
| `deploy.yml` | Push to `main` touching `website/**` | Builds and deploys the site to GitHub Pages |
| `catalog-api.yml` | Push to `main` touching `README.md`, `website/docs/**`, or the generators | Commits regenerated `website/src/data/catalog.json`, `website/static/api/v1/catalog.json`, and `metrics.json` |
| `notable-newsletters-api.yml` | Push to `main` touching `website/docs/notable-newsletters/**` | Commits regenerated `website/static/api/v1/notable-newsletters.json` |
| `docs-index.yml` | Push to `main` touching `website/docs/**` | Commits regenerated `website/docs/pages-index.md` |
| `changelog.yml` | Push to `main` (except changelog-only commits) | Commits regenerated `CHANGELOG.md` and `website/src/data/changelog.json` |
| `auto-rebase-prs.yml` | Every 6 hours or manually | Rebases open PRs that are behind `main`; labels conflicts (`has-conflicts`) and failing checks (`checks-failing`) |

Contributors do not need to commit regenerated catalog, metrics, changelog, or pages-index files; the workflows refresh them on `main`.

## Running checks locally

```bash
# List checks (from the repo root)
node scripts/validate-entry-format.mjs
node scripts/check-duplicate-links.mjs --warn
node scripts/check-sorted-sections.mjs

# Markdown lint and links
markdownlint-cli2 README.md CONTRIBUTING.md AGENTS.md CLAUDE.md
lychee --no-progress --accept 200,204,206,403,429 README.md notes/**

# Website (Node >= 20)
cd website
npm ci
npm run test:scripts
node --test test/scripts/content-integrity.test.mjs
npm run build      # runs generate:docs-from-readme and generate:metrics first
npm run typecheck
npm start          # local dev server
```

`npm run build` regenerates the mirrored docs pages and updates the `generatedAt` timestamp in `website/static/api/v1/metrics.json`. Check `git status` afterwards and do not commit timestamp-only changes.

## Website content integrity tests

Run `node --test website/test/scripts/content-integrity.test.mjs` from the repository root (Node >= 20, no dependencies or network required). These tests check front matter, sidebar coverage, catalog and public API data, and internal links and anchors. They regenerate docs and API data in a temporary copy, because contributors do not need to commit refreshed generated files, and leave the working tree unchanged.

The tests run in CI as an additional step of `.github/workflows/script-tests.yml` whenever a pull request or a push to `main` changes the README, notes, scripts, website, or that workflow.
