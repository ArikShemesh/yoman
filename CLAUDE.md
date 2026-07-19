# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

yoman: local-first CLI that generates engineering log entries (`DEVELOPMENT_LOG.md`) from git history plus a human-typed "why", via the Gemini API. The core differentiator: the model is never trusted to infer intent. The human's stated reason is captured verbatim at run time and is the only source of motivation in the prompt; the diff is evidence of *what* changed only.

`yoman v0.1 - Implementation Plan.md` holds the settled design decisions (marked "do not re-litigate") and v0.2+ backlog. Read it before proposing structural changes.

## Commands

No build, lint, or test tooling. Plain CommonJS, run directly:

```
node cli.js init     # set up .yoman/ + log file in the current repo
node cli.js          # journal commits since lastSha (interactive)
node cli.js retry    # flush .yoman/pending.json after a failure
```

Requires `GEMINI_API_KEY` in `.env` next to `cli.js` (gitignored). Model name lives in `.yoman/config.json` of the *target* repo, never in code (Gemini retires/gates models; 404/429 are mapped to friendly messages in `src/llm.js`).

## Testing

Manual, in a scratch git repo (use the session scratchpad dir). The interactive prompts (`@inquirer/prompts`) need a real TTY, so drive `src/` modules directly with `node -e` for automated checks; only the title/why prompts need a human. Failure paths are tested by setting `"model"` to a garbage value in the scratch repo's `.yoman/config.json`. This repo dogfoods itself: its own `.yoman/` and `DEVELOPMENT_LOG.md` are committed.

## Architecture

`cli.js` owns all orchestration and the interactive flow; `src/` modules are small, stateless, and take `cwd` as a parameter (defaulting to `process.cwd()`) so they work against any target repo.

Data flow of a run: `state.json` gives `lastSha` -> `git.js` lists commits and builds a secret-filtered diff for `lastSha..HEAD` -> `titles.js` derives menu options locally (no API) -> user picks title, types why -> item saved to `pending.json` **before** the API call -> `prompt.js` + `llm.js` generate the entry body -> `log.js` prepends to the log -> `state.json` advances to HEAD -> pending item removed.

Invariants that must survive any refactor:

- **Save-before-call**: the user's input is written to `.yoman/pending.json` before any network call. A failed call must never lose typed input.
- **Flush-first**: `cmdRun` flushes the pending queue before computing a new range. Skipping this creates overlapping ranges (duplicate entries, `lastSha` regression). Stale queued items (range end already ancestor of `lastSha`) are dropped, not processed.
- **Deterministic assembly**: the entry heading and the verbatim "Stated intent" line are built in `log.js`, never by the model. The model only produces the Summary/Key decisions/Impact body.
- **Prompt guards** (`src/prompt.js`): real date injected; human context declared the only source of intent; missing rationale must yield "Rationale not recorded".
- **Diff filtering** (`src/git.js` `EXCLUDED_PATTERNS`): secrets, lockfiles, `.yoman/`, and the configured log file are excluded from the diff sent to the API. The commit still appears in the commit list; only its diff content is filtered.
- `state.lastSha` only moves forward, and only after a successful log write.
