# Test discovery: every `.qa.md` in the project is a test; `.qa/` folders are optional grouping

qa-runner discovers tests by walking the whole project tree and collecting every `*.qa.md`
file — whether grouped under a `.qa/` folder (and there may be many, co-located with the code
they test) or sitting loose — excluding vendor/build/output directories and `_`-prefixed
folders. We chose project-wide discovery over a single canonical `.qa/` directory so tests can
live next to the code they exercise, and we deliberately exclude `node_modules` because the
published package ships its own example `.qa.md` fixtures that would otherwise be discovered in
consumers' installs. A Suite's **Group** (its run/report subset label) is its folder location
relative to the project root — purely organizational, never the URL under test.

## Considered Options

- **Single root `.qa/` directory** (rejected): simplest and bounded, but forces all tests into
  one tree away from the code they test, breaking co-location.
- **Scan everything but skip all dot-directories** (rejected): the prior Companion UI behavior
  and the source of the "files in `.qa` not found" bug — it excluded the very `.qa/` folder
  tests are meant to live in.

## Consequences

- Discovery walks the project on each CLI run and UI load; large repos rely on the exclude list
  to stay fast.
- The CLI and Companion UI must share one discovery implementation or they drift — they
  previously did, with different dot-folder and `_`-prefix handling, which is what caused the bug.
