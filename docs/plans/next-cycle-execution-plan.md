# Next-cycle execution plan

Snapshot: 2026-12-29, about 00:45 Kyiv time (UTC+2), against `main` at `0cc002d` (2026-12-27 13:37 Kyiv time). This is a planning document only. No open PR or issue was merged, closed, approved, commented on or pushed to while writing it. Recheck GitHub before acting, because the scheduled auto-rebase and contributors can change PR state.

## 1. Current state snapshot

- **Default branch:** `main`. Branch protection is not enabled on `main` (`GET /branches/main/protection` returns 404 "Branch not protected").
- **Open PRs:** 4, all contributor PRs from forks, all open for review (none is a draft), all targeting `main`. There are no internal, Dependabot or Renovate PRs open. `renovate.json` is present and schedules updates "before 6am on monday".
- **Open issues:** 6 (#1, #135, #136, #137, #143, #150). See [section 3](#open-issues).

### CI workflows (`.github/workflows/`)

| Workflow | Trigger | What it does |
| --- | --- | --- |
| [`docs-ci.yml`](../../.github/workflows/docs-ci.yml) | PRs and pushes to `main` touching `README.md`, `CONTRIBUTING.md`, `AGENTS.md`, `CLAUDE.md`, `CHANGELOG.md`, `notes/**`, `website/**`, the workflow, `.markdownlint.json`, `.lychee.toml`; weekly Monday schedule | Calls `LLazyEmail/documentation-actions/.github/workflows/reusable-docs-ci.yml@v2`: markdownlint on the four root docs, lychee on `README.md` and `notes/**`, Docusaurus build, log annotations and a PR build comment (`pr-comment: true`). |
| [`build-images.yml`](../../.github/workflows/build-images.yml) | Every PR | Builds `website/` and checks images (`reusable-image-check.yml@v2`). |
| [`validate-entries.yml`](../../.github/workflows/validate-entries.yml) | PRs touching `README.md` | Entry-format check, `entry-format-mode: fail`. |
| [`check-duplicate-links.yml`](../../.github/workflows/check-duplicate-links.yml) | PRs touching `README.md` | Duplicate links, `duplicate-mode: warn`. |
| [`check-sorted-sections.yml`](../../.github/workflows/check-sorted-sections.yml) | PRs touching `README.md` | Alphabetical sections, `sorted-mode: warn`. |
| [`readme-toc-check.yml`](../../.github/workflows/readme-toc-check.yml) | PRs touching `README.md`, the script or its tests | Report-only TOC check plus `node --test tests/readme-toc/`. |
| [`script-tests.yml`](../../.github/workflows/script-tests.yml) | PRs touching `scripts/**`, `website/scripts/**`, `website/test/**`, `website/package.json` | `npm run test:scripts` in `website/`. |
| [`star-request.yml`](../../.github/workflows/star-request.yml) | PR opened (`pull_request_target`) | Posts the star-request comment. |
| [`deploy.yml`](../../.github/workflows/deploy.yml), [`catalog-api.yml`](../../.github/workflows/catalog-api.yml), [`notable-newsletters-api.yml`](../../.github/workflows/notable-newsletters-api.yml), [`docs-index.yml`](../../.github/workflows/docs-index.yml), [`changelog.yml`](../../.github/workflows/changelog.yml) | Push to `main` | Pages deploy and regenerated catalog, metrics, notable-newsletters, docs index and changelog files. |

All reusable callers except auto-rebase use `LLazyEmail/documentation-actions` at `@v2`.

### Auto-rebase setup

- [`auto-rebase-prs.yml`](../../.github/workflows/auto-rebase-prs.yml) runs every 6 hours and on manual dispatch. It calls `LLazyEmail/pr-rebase/.github/workflows/reusable-auto-rebase.yml@v1`, which matches the LLazyEmail standard, since [#153](https://github.com/LLazyEmail/awesome-newsletters/pull/153) merged on 2026-12-27. Inputs: `conflict-label: has-conflicts`, `fail-on-skipped-conflicts: true`, `report-failing-checks: true`, `failing-checks-label: checks-failing`, `secrets: inherit`.
- **The scheduled runs have failed since the migration.** Runs on 2026-12-27 at 14:27 and 23:44 Kyiv time, and on 2026-12-28 at 06:06 and 17:16 Kyiv time, all failed. The latest run ([52323925364](https://github.com/LLazyEmail/awesome-newsletters/actions/runs/52323925364)) reports for #152, #146 and #145: `Failed: refusing to allow a GitHub App to create or update workflow .github/workflows/auto-rebase-prs.yml without workflows permission`. The same comment was posted on each of those PRs four times.
- Cause visible in the history: #145, #146 and #152 branch from `8966dd9` (2026-11-28), before #153 changed `.github/workflows/auto-rebase-prs.yml`. Updating them to current `main` therefore changes a workflow file, which the default `GITHUB_TOKEN` may not do. #151 was synced by its author on 2026-12-28 and is 0 commits behind, so the latest run did not list it.
- The repository has **no Actions secrets** (`gh secret list` is empty), so `AUTO_REBASE_TOKEN` from reminder issue [#143](https://github.com/LLazyEmail/awesome-newsletters/issues/143) is not configured. #143 notes that the token needs "Workflows: Read and write" if PRs edit `.github/workflows/**`.

### Link and Markdown lint setup

- Markdown lint: `docs-ci.yml` lints `README.md`, `CONTRIBUTING.md`, `AGENTS.md`, `CLAUDE.md` with [`.markdownlint.json`](../../.markdownlint.json). [`.markdownlintignore`](../../.markdownlintignore) excludes `MERGE_ORDER.md`.
- Link check: lychee in `docs-ci.yml` on `README.md` and `notes/**`, accepting 200, 204, 206, 403, 429. [`.lychee.toml`](../../.lychee.toml) excludes twitter.com and x.com URLs and the path `MERGE_ORDER.md`. The latest scheduled Docs CI run on `main` (2026-12-28 21:43 Kyiv time) succeeded.
- List checks on `main` today: entry-format 0 errors; duplicate-links 3 duplicates (warn); sorted-sections 6 sections out of order (warn); README TOC 3 problems (report-only).

### Agent and contributor docs

- [`AGENTS.md`](../../AGENTS.md) and [`CLAUDE.md`](../../CLAUDE.md) exist. `AGENTS.md` still describes the workflow layout as "deploy, test-deploy, lint, link-check, star-request, auto-rebase, changelog"; markdown lint, link check and the test build are now combined in `docs-ci.yml`.
- [`CONTRIBUTING.md`](../../CONTRIBUTING.md) asks for the format `- [Name](https://example.com) — short description`, alphabetical placement "when practical", and "No spam / affiliate dumps".
- [`docs/CI.md`](../../docs/CI.md) documents the checks and notes that `website/docs/ops.md`, `list-building.md` and `referral-tools.md` are regenerated from `README.md` at build time.
- [`MERGE_ORDER.md`](../../MERGE_ORDER.md) was generated on 2026-10-29 and lists PRs #58–#123, none of which is open now.

## 2. Open PR merge order and triage audit

| PR | Author | Files | Behind `main` | Mergeable | CI status | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| [#146](https://github.com/LLazyEmail/awesome-newsletters/pull/146) Add Awesome Lead Magnet Ebooks to Building a list | grades2018 (fork) | `README.md`, `website/docs/list-building.md` | 12 | MERGEABLE / UNSTABLE | Held: 5 workflow runs `action_required` (2026-12-04). Only the star-request check is recorded. | Entry placed alphabetically before "Email list building ideas". Submitted on behalf of ImagineYourBook. |
| [#152](https://github.com/LLazyEmail/awesome-newsletters/pull/152) Add BestAffiliatePrograms.cc free affiliate commission calculator embed widget | founden-bot (fork) | `README.md`, `website/docs/referral-tools.md` | 12 | MERGEABLE / UNSTABLE | Held: 5 workflow runs `action_required` (2026-12-26). Only the star-request check is recorded. | Uses ` - ` instead of the ` — ` separator in CONTRIBUTING.md. Appended after Rewardful; the sorted-sections warning for "Referral & growth tools" then names this entry. The title mentions BestAffiliatePrograms.cc, but the link goes to `github.com/founden-bot/affiliate-earnings-widget`. Says "built by the submitter". |
| [#151](https://github.com/LLazyEmail/awesome-newsletters/pull/151) Add Mailcheck and DMARC-Check to Ops & deliverability | moersberger-cmd (fork) | `README.md`, `website/docs/ops.md` | 0 | MERGEABLE / UNSTABLE | Held: 6 workflow runs `action_required` after the author's 2026-12-28 update (also held on 2026-12-23). No checks recorded. | Adds two entries, both alphabetical. Body says the API allows "500 free API checks/month", the entry says "500 free checks per day". Discloses both tools are built by the submitter. |
| [#145](https://github.com/LLazyEmail/awesome-newsletters/pull/145) Add MAILALO Clean guide to newsletter operations resources | meleganza (fork) | `README.md`, `website/docs/ops.md` | 12 | MERGEABLE / UNSTABLE | Ran on 2026-11-28: markdownlint, lychee, duplicates, sorted, entry-format and images passed; `docs-ci / Test build` **failed**. Labelled `checks-failing`. | The failed step is "PR comment with build results": `POST .../issues/145/comments - 403 ... Resource not accessible by integration`. The "Build Docusaurus" step succeeded with 0 warnings and 0 errors. Discloses the author represents MAILALO. |

Held (`action_required`) runs do not appear in the PR check rollups, so an empty or partly green rollup is not a pass.

### Local verification

Each PR head was merged locally onto `main` (`0cc002d`): all four merge cleanly on their own. On each merged result, `node scripts/validate-entry-format.mjs` reports 0 errors, and the duplicate, sorted and TOC checks report the same counts as `main` (warnings only).

### File overlap

- All four PRs edit `README.md`.
- #145 and #151 both edit `website/docs/ops.md` and insert a line at the same spot, between "Google Apps CheckMX" and "Postmark Spamcheck". Merging #145 and then #151 locally produces a content conflict in `README.md` and `website/docs/ops.md`. The fix keeps both lines, with "MAILALO Clean guide" before "Mailcheck" (alphabetical).
- #146 (`list-building.md`) and #152 (`referral-tools.md`) touch different sections and merge cleanly in combination with every other PR.
- This plan file, `docs/plans/next-cycle-execution-plan.md`, is not touched by any open PR.

### Recommended merge order

1. [#146](https://github.com/LLazyEmail/awesome-newsletters/pull/146), after approving its held workflows and reviewing the entry.
2. [#152](https://github.com/LLazyEmail/awesome-newsletters/pull/152), after approving its held workflows and deciding on the entry (separator, link target, affiliate content).
3. [#151](https://github.com/LLazyEmail/awesome-newsletters/pull/151), after approving its held workflows. It is already up to date with `main`.
4. [#145](https://github.com/LLazyEmail/awesome-newsletters/pull/145) last. If #151 merged first, resolve the keep-both conflict. Because it is a fork PR that the bot cannot update, use a base-repo PR that starts with "Supersedes #145" if the conflict cannot be resolved on the fork.

None of the four is ready to merge today: three have no completed CI, and #145 has a red check.

## 3. Next-cycle execution milestones

Each item is one small PR or one maintainer action.

### M1: Clear the open PR queue

1. Maintainer approves the held workflow runs on #146, #152 and #151 and reviews each entry against CONTRIBUTING.md.
2. Merge in the order above, one at a time, letting the post-merge workflows on `main` finish between merges.
3. If #145 conflicts after #151, open a "Supersedes #145" base-repo PR that keeps both entries.

### M2: Auto-rebase and CI hygiene

1. Decide on `AUTO_REBASE_TOKEN` ([#143](https://github.com/LLazyEmail/awesome-newsletters/issues/143)) with Workflows permission, so fork branches that are behind a workflow change can be updated. Until then the scheduled auto-rebase keeps failing while #145, #146 or #152 are open and behind.
2. One CI PR: the `docs-ci / Test build` job fails on fork PRs when the build-comment step gets a 403 (seen on #145). Make the comment step non-fatal or skip it when the token cannot comment. The reusable workflow lives in `LLazyEmail/documentation-actions`, so any change there must be opt-in and off by default.
3. One small docs PR: update the workflow list in the "Layout" section of `AGENTS.md` to name `docs-ci.yml`, `build-images.yml`, the README checks and `script-tests.yml`.

### M3: Contributor guidance and stale tracking files

1. One docs PR: add a short note to `CONTRIBUTING.md` (extending, not replacing, existing text) that mirrored `website/docs/` pages are regenerated from `README.md`, and that fork PRs may wait for a maintainer to approve workflows.
2. `MERGE_ORDER.md` lists only PRs that are no longer open. Decide whether to annotate it as historical or replace its checklist; do not delete it without a decision.
3. Maintainer review of issues that look resolved on `main`: [#135](https://github.com/LLazyEmail/awesome-newsletters/issues/135) (`overview.md` is in the generator skip list and absent from `notable-newsletters.json`, count 14), [#136](https://github.com/LLazyEmail/awesome-newsletters/issues/136) (Explore now paginates with "Show more" / "Show all" and shows "showing N"), [#137](https://github.com/LLazyEmail/awesome-newsletters/issues/137) (regenerating `metrics.json` gives the committed `readmeLinks: 141`).

### Open issues

| Issue | Summary | State on `main` |
| --- | --- | --- |
| [#150](https://github.com/LLazyEmail/awesome-newsletters/issues/150) | Suggests "B2B sponsorship prices by format" for Monetization | Not in `README.md`; no PR yet. Content decision. |
| [#143](https://github.com/LLazyEmail/awesome-newsletters/issues/143) | Add `AUTO_REBASE_TOKEN` secret | No Actions secrets configured. |
| [#137](https://github.com/LLazyEmail/awesome-newsletters/issues/137) | Stale `metrics.json` | Regenerated output matches the committed file. |
| [#136](https://github.com/LLazyEmail/awesome-newsletters/issues/136) | Explore caps results at 200 | Component paginates instead of silently capping. |
| [#135](https://github.com/LLazyEmail/awesome-newsletters/issues/135) | Skip `overview.md` in notable generator | `overview.md` is skipped. |
| [#1](https://github.com/LLazyEmail/awesome-newsletters/issues/1) | 2022 personal message | Unrelated to the codebase. |

## 4. Open decisions for Arthur

1. **Approve the held workflow runs** on #146, #152 and #151 so their CI can run? (yes/no)
2. **Accept the four contributor entries** (#146, #152, #151, #145), given that each submitter discloses a connection to the resource? (yes/no; answer per PR if needed)
3. **Add `AUTO_REBASE_TOKEN`** with Workflows permission as described in #143, so auto-rebase can update fork branches that are behind workflow changes? (yes/no)
4. **Open a "Supersedes #145" PR** if #145 conflicts with `main` after #151 merges? (yes/no)
5. **Close #135, #136 and #137** if you agree they are fixed on `main`, and add the #150 resource to Monetization? (yes/no for each)
