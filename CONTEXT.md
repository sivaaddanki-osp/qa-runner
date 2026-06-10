# qa-runner

AI-powered visual QA automation: tests are written as natural-language Markdown
(`.qa.md`), driven through a real browser, and judged by a mix of deterministic
checks and Claude.

## Language

**Parser**:
The local, regex-based converter from a `.qa.md` file to typed test steps.
_Avoid_: using "parser" for anything that calls an AI model

**Evaluator**:
The run-time judgment of an assertion against live page state (deterministic or AI).
_Avoid_: interpreter, checker

**Classifier**:
The parse-time categorizer that maps each assertion's wording to an assert class, disk-cached per file hash.

**Resolver**:
The executor of a deterministic check for a classified assertion inside the browser engine.

**Assert window**:
A run of consecutive non-WCAG assert steps that share one page state — deterministic checks run inline, the AI-bound remainder shares one snapshot and one Claude call.
_Avoid_: batch (the window subsumes the old batch path)

**Assert class**:
One of `text-present`, `text-absent`, `url-contains`, `element-state`, `count` (mechanical), or `semantic`, `visual` (AI-only).

**Deterministic verdict**:
The pass/fail outcome of a Resolver check; final on failure — the AI can never overturn it.

**Second opinion**:
The AI's independent judgment attached to a deterministic failure for human comparison; advisory only.

**Needs review**:
The report state of a step whose deterministic verdict and AI second opinion disagree; the step stays failed until a human settles it.

**Snapshot**:
The cached, enriched capture of page state (ARIA tree + curated element layer) used by the AI Evaluator.

**Step**:
One bullet line of a test (`Navigate`, `Click`, `Assert`, …) parsed into a typed action.

**Suite**:
One `.qa.md` file: frontmatter config plus its tests.

## Relationships

- A **Suite** contains **Tests**; a **Test** contains ordered **Steps**
- The **Classifier** assigns each assert **Step** an **Assert class** (one Haiku call per **Suite** file, cached)
- The **Evaluator** resolves a mechanical class via a **Resolver** and everything else via Claude over a **Snapshot**
- A failed **Deterministic verdict** may carry a **Second opinion**; disagreement produces **Needs review**

## Example dialogue

> **Dev:** "The parser feels slow — every assert takes half a second."
> **Domain expert:** "That's not the **Parser** — parsing is local regex and takes milliseconds. You're seeing the **Evaluator**. Check whether those asserts got a mechanical **Assert class**; if the **Classifier** marked them `semantic`, they go to Claude."
> **Dev:** "And if a deterministic check fails but Claude thinks it passed?"
> **Domain expert:** "The **Deterministic verdict** stands. Claude's view is recorded as a **Second opinion** and the step is flagged **Needs review** for a human."

## Flagged ambiguities

- "parser" was used to mean both the `.qa.md` parser and the run-time assertion
  evaluation — resolved: **Parser** is parse-time only; run-time judgment is the
  **Evaluator** (2026-06-10).
