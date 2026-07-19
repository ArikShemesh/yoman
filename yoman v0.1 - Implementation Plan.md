# yoman v0.1 — Implementation Plan

## Context

**yoman** (Hebrew: יומן, "journal") — local-first CLI that generates engineering log entries (`DEVELOPMENT_LOG.md`) from git history + human-provided intent, via Gemini API.

Origin: prototype `journaler.js` lived in ElectraWifi repo (`dev-journal/`). During debugging sessions we identified core design flaws in the prototype and the whole tool category (all competitors are diff-only). This plan builds the standalone tool fixing those flaws.

**Differentiator**: every existing tool (ananno/devlog, CommitLM, etc.) infers narrative from diff alone → hallucinated rationale. yoman captures the human "why" verbatim at milestone time — the one piece of information not in the diff.

**Observed failure modes to fix** (all happened during prototype testing):
- Model invented entry date ("October 24, 2023" — actual year 2026)
- Model fabricated rationale from one-word context ("replace")
- `git diff HEAD~1 HEAD` covers only last commit — milestone with N commits silently loses N−1
- User typed context, API returned 429, context lost forever
- Model name hardcoded → broke twice in one day (model retirements/gating)
- Diff sent raw to cloud API (could include `.env` edits, secrets)

## Repo state

`C:\Users\arik\Documents\Private\Arik\Git\yoman\` — already exists, `git init` done, `.gitignore` (`node_modules/`, `.env`, `.env.*`) present. Seeded with prototype `journaler.js` + `.env` (contains `GEMINI_API_KEY`). Nothing committed yet.

Prototype `journaler.js` (52 lines): dotenv → `@google/genai` SDK → `git diff HEAD~1 HEAD` → readline question → `ai.models.generateContent` → append to `DEVELOPMENT_LOG.md`. Working reference for SDK call shape; will be replaced entirely.

## Decisions (settled, do not re-litigate)

| Topic | Decision |
|---|---|
| Name | `yoman` (npm free, GitHub free — claim later, not v0.1) |
| Stack | Node.js, CommonJS, `@google/genai` SDK (already installed in prototype's node_modules — reinstall fresh here) |
| Provider | Gemini only; **model name in config, never in code**. Current known-working candidate: `gemini-flash-latest`. Account has free-tier `limit: 0` on some models — 404/429 handling matters |
| Trigger | Manual command (`yoman`), milestone-based. NO git hooks in v0.1 (hook-chaining rabbit hole — v0.2) |
| Diff range | `lastSHA..HEAD` from state file, NOT `HEAD~1` |
| Context UX | **What/why split**: title selectable from commit-message-derived options (local, no API call); "why" always free-text, mandatory, never AI-suggested (anchoring risk) |
| Thin context | "why" < ~15 words → re-ask once with explanation, then accept |
| Log order | **Newest first** (prepend after any header) |
| Entry anchor | HTML comment with SHA range + machine-readable date per entry |
| Raw context | Human's why stored **verbatim** in entry (labeled), LLM prose secondary |
| Hallucination guard | Prompt: context = only source of intent; diff = evidence only; missing rationale → write "Rationale not recorded". Inject today's real date |
| Secret filter | Exclude sensitive paths from diff before sending (`.env*`, `*.pem`, `*.key`, `*credentials*`, `*secret*`, lockfiles, binary) |
| Failure handling | Save `{title, why, shaRange, timestamp}` to `.yoman/pending.json` BEFORE API call; `yoman retry` flushes; auto-flush attempt on next successful run |
| v0.1 scope | Core flow + pending queue/retry ONLY. NO: status command, npm packaging, nag hook, provider abstraction (all deferred) |
| Menu lib | `@inquirer/prompts` for title selection (arrow keys), plain input for why |

## File structure

```
yoman/
├── .gitignore              (exists)
├── package.json            name: yoman, private for now, bin later
├── cli.js                  entry point, command dispatch (default run / init / retry)
├── src/
│   ├── config.js           load/validate .yoman/config.json + .env key
│   ├── state.js            read/write .yoman/state.json (lastSHA)
│   ├── git.js              commit list, diff range, secret-path filtering
│   ├── titles.js           derive 2-3 title options from commit messages (local heuristic)
│   ├── prompt.js           build LLM prompt (date injection, hallucination guards, few-shot example)
│   ├── llm.js              @google/genai call, error mapping (404 model gone / 429 quota → friendly msg)
│   ├── log.js              prepend entry to DEVELOPMENT_LOG.md with SHA-range anchor
│   └── pending.js          queue save/flush (.yoman/pending.json)
└── .env                    GEMINI_API_KEY (gitignored; exists)
```

Target project layout (created by `yoman init` in consumer repo):
```
.yoman/config.json   { "model": "gemini-flash-latest", "logFile": "DEVELOPMENT_LOG.md", "minWhyWords": 15, "diffCharLimit": 20000 }
.yoman/state.json    { "lastSha": "<HEAD at init>" }
DEVELOPMENT_LOG.md   created if missing
```
`.yoman/` should be committed by consumer (state travels with repo — solo use assumption).

## Commands (v0.1)

- `yoman init` — create `.yoman/`, config with defaults, state at current HEAD, log file if missing. Idempotent (refuse overwrite, print current state).
- `yoman` (default) — milestone run:
  1. Load config/state; error clearly if not initialized ("run yoman init")
  2. `git rev-list lastSha..HEAD` → if 0 commits: "nothing to journal", exit
  3. Show commit list (oneline, capped ~20 with "+N more")
  4. Title menu: 2-3 options derived from commit messages + "Other (type manually)"
  5. Why prompt (free text; <15 words → one re-ask)
  6. Save to pending.json
  7. Build filtered diff (`git diff lastSha HEAD -- . ':(exclude).env*' ...` + char cap from config, truncate at hunk boundary with note)
  8. LLM call → entry; prepend to log with anchor `<!-- yoman: {lastSha}..{head} | {ISO date} -->`; entry includes verbatim "**Stated intent:** <user's why>"
  9. Update state.json, clear pending entry
  10. On API error: keep pending, print friendly error + "your input is saved, run `yoman retry` later"
- `yoman retry` — flush pending queue (re-run step 7-9 per pending item using its stored shaRange)

## Prompt design (src/prompt.js)

Structure:
- System framing: professional engineering log writer
- **Hard rules**: "The human context below is the ONLY source of truth for intent/motivation. The diff and commit messages are evidence of WHAT changed only. Never invent motivations, alternatives, or reasoning not stated in the context. If rationale for a change is not stated, write 'Rationale not recorded.' Today's date is {date} — use it for the entry heading."
- Inputs, clearly labeled: today's date, chosen title, verbatim why, commit messages (`git log --format='%h %s' range`), filtered diff
- One few-shot example of a good entry (concise, no boilerplate impact-fluff)
- Output format: `## {date} — {title}` / Stated intent (verbatim) / Summary / Key technical decisions / Impact — return only markdown

## Implementation order

1. `package.json` + deps (`@google/genai`, `dotenv`, `@inquirer/prompts`) + `cli.js` skeleton with dispatch
2. `config.js` + `state.js` + `yoman init`
3. `git.js` (rev-list, filtered diff) + `titles.js`
4. Interactive flow in `cli.js` (menu + why + thin-context re-ask)
5. `pending.js` (save-before-call)
6. `prompt.js` + `llm.js` + `log.js` (prepend with anchor)
7. Wire together + `yoman retry`
8. First commit; test end-to-end on yoman repo itself (dogfood — its own commits become first log entries)

## Verification

- `yoman init` in scratch repo → `.yoman/` created correctly, second run refuses politely
- Make 2-3 commits incl. a `.env` change → `yoman` → verify: all commits in range covered, `.env` hunk absent from what would be sent (add `--debug` flag or log prompt to file for inspection), entry prepended newest-first, anchor comment correct, date = real today, why appears verbatim, state advanced
- Kill network / bad model name → run → input lands in pending.json, friendly message; `yoman retry` after fix → entry created, pending cleared
- One-word why → re-ask fires once
- 0 commits since last entry → clean "nothing to journal" exit
- Dogfood: journal yoman's own first milestone

## Deferred (v0.2+ backlog — record in README or TODO.md)

nag post-commit hook (with husky/hooksPath detection), `yoman status`, npm publish + name claim (GitHub repo claim can happen anytime), Ollama/local fallback, log split per quarter + index, feeding previous entries for narrative continuity

TESTING