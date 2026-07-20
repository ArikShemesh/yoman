# Development Log

<!-- yoman: da4db5713d8b6bca39ca6f8b4e6c36806dcebdf6..ffb3f4c93f1c0c16fd1b847b3dfa706b22002e95 | 2026-07-20 -->
## 2026-07-20 - docs: v0.2 design spec + implementation plan
**Stated intent:** First real test of the subagent-driven workflow: five planned tasks, each implemented and reviewed by a fresh agent, then a whole-branch review that caught cross-task drift the per-task reviews structurally couldn't - like the prompt claiming "today's date" after the retry-date fix made that false. v0.2 goal was daily-driver friction removal: nag hook so journaling stops depending on memory, status for orientation, correct dates on retried entries, and a global yoman command via npm link.

**Summary:** Implemented the v0.2 milestone focused on removing daily-driver friction from the journaling process. This release introduces a post-commit nag hook, a repository status overview command, a global `yoman` command executable via `npm link`, and corrected dating logic for queued entries. This release served as a test of a subagent-driven workflow, utilizing five tasks implemented by fresh agents followed by a whole-branch consolidation review.

**Key technical decisions:**
* *Queued item dating:* Modified the dating logic for pending entries to extract the timestamp from when the milestone was originally recorded, preventing retried runs from erroneously using the live retry execution date.
* *Whole-branch review:* Executed a comprehensive branch review to catch cross-task drift that isolated agent reviews structurally could not detect, such as updating the prompt documentation to no longer claim "today's date" is sent after the retry-date fix made that assertion false.
* *Silent nag command execution:* Built the post-commit nag hook to swallow all internal errors and exit 0, ensuring that yoman errors never break or block a git commit.
* *Non-destructive hook installer:* Programmed the hook installer to check for custom `core.hooksPath` configurations, outputting manual setup instructions instead of modifying directories managed by other tools.

**Impact:** Journaling no longer relies purely on user memory due to automatic post-commit reminders when unjournaled commits cross the configured threshold. Users gain immediate state orientation through the `yoman status` command, retries reflect correct historical dates, and the tool can be invoked globally without referencing its local path.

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

