# Testing the companion UI locally

These steps build qa-runner and run it as a real installed tool on your machine.
Commands are written for **PowerShell** (your default shell); bash equivalents are noted where they differ.

## 0. Prerequisites

- Node 18+ (you have v22).
- An Anthropic API key (BYOK). You can set it now or later in the UI Settings page.

## 1. Build the package (one time, repeat after code changes)

From the repo root (`C:\Users\SADDANKI\code\qa-runner`):

```powershell
npm install --legacy-peer-deps   # root deps (legacy flag works around a pre-existing eslint peer conflict)
npm run web:install              # installs web/ deps (needed to build the UI bundle)
npm run build                    # → dist/ (CLI) + web-dist/ (standalone UI)
```

`npm run build` is done when you see `Bundled companion UI → web-dist/web/server.js`.

## 2. Make `qa-runner` available as a command

Pick one:

**Option A — npm link (fastest for dev):**
```powershell
npm link            # run inside the repo; now `qa-runner` works in any folder
```

**Option B — simulate a published install (most realistic):**
```powershell
npm pack                                   # → qa-runner-0.1.0.tgz
npm install -g .\qa-runner-0.1.0.tgz       # installs the tarball globally
```

**Option C — no install, call the built CLI directly:**
```powershell
# use this exact path in place of `qa-runner` below
node C:\Users\SADDANKI\code\qa-runner\dist\cli.js <command>
```

## 3. Provide your API key (choose one)

```powershell
# Per-session env var:
$env:ANTHROPIC_API_KEY = "sk-ant-..."      # bash: export ANTHROPIC_API_KEY=sk-ant-...

# OR persist it once to the machine config (what the UI Settings page writes):
#   later, in the UI → Settings → paste key → Save  (writes ~/.qa-runner/config.json)
```

Without a key, the runner falls back to the Claude Code CLI (`claude`) if you have it installed.

## 4. Launch the UI against a project with tests

Use the repo itself (it has `tests/fixtures/*.qa.md`) or any folder containing `.qa.md` files:

```powershell
cd C:\Users\SADDANKI\code\qa-runner\tests\fixtures
qa-runner ui                # Option C: node C:\Users\SADDANKI\code\qa-runner\dist\cli.js ui
```

Expected:
1. **First run only:** it downloads Chromium (~150 MB, one time, cached in `~/.cache/ms-playwright`).
2. The UI boots at `http://127.0.0.1:4100` and opens your browser.
3. The file list shows the `.qa.md` files **in this folder** (e.g. `sample-passing.qa.md`).
4. Pick a test → **Run** → watch live progress → view results, screenshots, anomalies.
5. Results are written to `.qa-output/` **in this folder**.

Flags: `qa-runner ui --port 5000` (change port), `qa-runner ui --no-open` (don't auto-open the browser).

## 5. Test the CI/headless path (no UI)

```powershell
qa-runner run sample-passing.qa.md --format json
echo "exit code: $LASTEXITCODE"      # bash: echo "exit code: $?"
```

This runs headless and exits non-zero on failure — what a CI pipeline would gate on.

## 6. Test browser install on its own (optional)

```powershell
qa-runner install-browsers           # downloads Chromium if missing; no-ops if present
```

## What to check works

- [ ] `npm run build` finishes with the "Bundled companion UI" line.
- [ ] `qa-runner ui` opens the UI and lists the test files from the folder you ran it in.
- [ ] Running a test shows live progress and a results view.
- [ ] `.qa-output/` is created in the project folder, not in the qa-runner package.
- [ ] Settings → save API key works (writes `~/.qa-runner/config.json`).
- [ ] `qa-runner run ... --format json` works headless and sets an exit code.

## Known limitation (v1)

The **recorder / live-preview / AI-generate** screens spawn helper scripts that aren't packaged
into the standalone bundle yet — they work in dev (`npm run web`) but not from the installed
`qa-runner ui`. The run-and-view loop is the shipped path. See `docs/adr/0005-*.md`.

## Cleanup

```powershell
npm uninstall -g qa-runner     # if you used Option B
npm unlink -g qa-runner        # if you used Option A (run inside the repo: npm unlink)
```
