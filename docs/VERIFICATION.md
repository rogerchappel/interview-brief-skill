# Verification Results

Updated on 2026-12-01 (Australia/Brisbane), based on the current CI workflow.

- `npm run release:check` - CI matrix covers Node.js 18, 20, 22, and 24; consult the workflow run for pass/fail results
- `npm run check` - pass: static package checks completed
- `npm test` - pass: 20 tests passed
- `npm run build` - pass: build verification completed
- `npm run smoke` - pass: generated a Markdown brief from `fixtures/sample-interview.md`
- `npm run package:smoke` - pass: packed artifact contents and installed CLI/library behavior verified

The release gate runs every command above and must pass on every supported CI
runtime before the release candidate is classified as ready to ship.
