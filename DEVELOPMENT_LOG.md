# Development Log

<!-- yoman: 8241567e7b126e4d4e0299f913c1739f4a79f179..da4db5713d8b6bca39ca6f8b4e6c36806dcebdf6 | 2026-07-19 -->
## 2026-07-19 - Flush pending queue before new runs; add README and CLAUDE.md
**Stated intent:** Asked what happens if a failed run is followed by plain yoman instead of retry, and found a real duplicate-entry and state-regression bug. Chose flush-first over post-run auto-flush so overlapping ranges can never form, plus a stale-item guard as cheap insurance. Bundled README and CLAUDE.md since the project now has a public remote and future agent sessions need the invariants written down.

**Summary:** Implemented a flush-first mechanism in the main command flow that processes any queued items in `pending.json` before a new run is calculated. Added a stale-item check using a new git ancestry utility to drop queued entries that have already been journaled. Additionally, added a `README.md` file and a `CLAUDE.md` guide containing project architecture, commands, and rules, and normalized em-dashes (`—`) to hyphens (`-`) across output templates and prompts.

**Key technical decisions:** 
* *Flush-first execution over post-run auto-flush:* Chose to resolve the pending queue before computing a new commit range to completely prevent overlapping ranges from forming, which previously caused duplicate entries and state regression on `lastSha` if a plain `yoman` run was executed after a failure.
* *Stale-item guard:* Implemented an ancestry check (`git merge-base --is-ancestor`) as a low-cost insurance mechanism to detect and safely drop queued items whose target ranges are already ancestors of the current `lastSha`.
* *Documenting invariants:* Bundled `README.md` and `CLAUDE.md` to explicitly write down the project's strict invariants (such as save-before-call and deterministic assembly) for future AI agent sessions and because the repository now has a public remote.

**Impact:** Eliminates state regression and duplicate entry creation when running a standard execution flow following a failed run. Ensures future development sessions have explicit, persistent guardrails for maintaining the tool's core architectural invariants.

<!-- yoman: 68d9241a6ff5c29ab4f192796f30cf6a9cf1ec0d..8241567e7b126e4d4e0299f913c1739f4a79f179 | 2026-07-19 -->
## 2026-07-19 — Exclude log file and .yoman/ from the diff sent to the LLM
**Stated intent:** Dogfooding the tool on itself surfaced a self-inflicted noise bug: log/state files aren't code, but nothing stopped them going into the LLM's evidence. Fixed it with the same exclude mechanism already trusted for secrets, so future runs stay focused on real work.

**Summary:** Excluded the active log file and the `.yoman/` directory from the git diff data sent to the LLM. This addresses a noise issue discovered during dogfooding where non-code log and state files were being included in the LLM's evidence.

**Key technical decisions:**
* Added `.yoman/**` to the static `EXCLUDED_PATTERNS` array in `src/git.js`.
* Updated `filteredDiff` to accept a dynamic `logFile` parameter from `cli.js` and append it to the exclusion list when present.
* Utilized Git's native pathspec exclusion (`:(exclude)`) mechanism to filter out both the static directory and the dynamic log file path directly in the shell command.

**Impact:** Eliminates self-inflicted noise from log and state files in the LLM context, ensuring that future runs remain focused on real code changes.

<!-- yoman: f7019b2b748fa9766da01c26399b7df5df604a39..68d9241a6ff5c29ab4f192796f30cf6a9cf1ec0d | 2026-07-19 -->
## 2026-07-19 — test: dogfood run
**Stated intent:** just testing yoman functionallity for the first time

**Summary:** Initiated a first-time test of the yoman tool, which generated the initial configuration and state tracking files, established a development log file, and appended a test placeholder to the implementation plan.

**Key technical decisions:** Rationale not recorded.

**Impact:** Establishes the necessary configuration (`.yoman/config.json`), state (`.yoman/state.json`), and log (`DEVELOPMENT_LOG.md`) files required for yoman's operations, verifying the tool's execution and file-creation workflow.

