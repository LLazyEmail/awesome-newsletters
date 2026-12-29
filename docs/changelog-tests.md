# Changelog generator tests

`website/test/scripts/changelog.test.mjs` tests `website/scripts/generate-changelog.mjs` in a temporary repository. A local stub replaces `npx`, so the tests are offline and do not change the repository's changelog. The stub uses a POSIX executable, so the tests run on Linux and macOS and are skipped on Windows.

The tests cover the auto-changelog command and working directory, the `website/src/data/changelog.json` sidecar, and failures when the command exits with an error, is terminated, cannot start, or does not produce a changelog.

Run from the repository root with Node 20 or later:

```bash
node --test website/test/scripts/changelog.test.mjs
```

The `.github/workflows/changelog-tests.yml` workflow runs these tests on Node 20 when the generator, the tests, the shared test helpers, or the workflow itself change. It can also be run manually.
