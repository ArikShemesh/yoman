# Development Log

<!-- yoman: c3850c80112f7c556ebfe88ed3495e5ad26cfe73..0691f12fecf9370cc91de7570fb3c292eee75c7c | 2026-07-20 -->
## 2026-07-20 - fix: v0.3 final-review polish - README command list, Ctrl+C abort, test coverage
**Stated intent:** Built the "trust pack": nothing writes to the log unseen anymore. Added a preview step with regenerate-and-steer or abort before any entry lands, yoman amend to fix the latest entry after the fact, a guard against rebased/amended history with yoman reset to recover, and the project's first regression test suite. Caught and fixed a real bug along the way where amending an entry silently ate the blank line separating it from the next one - the kind of thing a test suite exists to catch before it becomes permanent.

**Summary:** Implemented the "trust pack" to ensure no log entries are written without user review. This includes an interactive preview loop where users can accept, abort, or regenerate entries with custom steering instructions. Additionally, introduced the `yoman amend` command to revise the latest log entry, a history-rewrite safety guard to detect rebased or amended histories, and the `yoman reset` command to recover and re-anchor state at the current HEAD. Also added the project's first regression test suite, which caught and fixed a bug where amending an entry silently ate the blank line separating it from the subsequent entry.

**Key technical decisions:**
* **Preview and Steer Loop:** Integrated a preview step in the write flow (via `src/review.js`) that blocks the write, displays the generated entry, and prompts for action. Aborts safely return the item to the `.yoman/pending.json` queue.
* **History-Rewrite Guard:** Added an ancestor validation check in `cli.js` comparing `lastSha` to the current HEAD. If the ancestral chain is broken (due to rebase or amend), execution halts, prompting the user to resolve the state with the new `yoman reset` command.
* **Regression Testing:** Added a smoke testing script to act as a deterministic gate for formatting logic, ensuring formatting bugs are caught before becoming permanent.
* **Extraction of `src/ask.js` and entry parsing helpers:** Rationale not recorded.

**Impact:** Users now have full visibility and editing control over generated entries before they land in the development log. History-rewriting operations no longer silently break range tracking, and formatting regressions are caught automatically by the new test suite.

<!-- yoman: ffb3f4c93f1c0c16fd1b847b3dfa706b22002e95..c3850c80112f7c556ebfe88ed3495e5ad26cfe73 | 2026-07-20 -->
## 2026-07-20 - 4 changes: chore: publish as @arik_shemesh/yoman
**Stated intent:** Decided the project was ready to claim its name before someone else took it. GitHub push went clean, but npm rejected "yoman" as too similar to an existing "yo-man" package - a risk the original plan never caught since the name showed as unregistered. Went with the scoped @arik_shemesh/yoman instead of renaming: the installed command stays yoman, and the unscoped name can still be claimed later if npm ever frees it. MIT license chosen as the no-friction default for a solo tool meant to be tried by strangers.

**Summary:** Prepared the project for its public release and successfully published it to npm as a scoped package, `@arik_shemesh/yoman`, at version 0.2.0. This release adds an MIT license, removes the private flag from the package manifest, updates the README with installation and updating guides, and configures the package for npm distribution.

**Key technical decisions:**
*   **Scoped Package Name (`@arik_shemesh/yoman`):** Although the name "yoman" appeared to be unregistered, npm rejected the publication attempt because it was too similar to an existing package named "yo-man". Selecting a scoped package name bypassed this naming conflict without requiring a rename of the CLI command itself (which remains `yoman`), and preserves the option to claim the unscoped name in the future if npm frees it.
*   **MIT License:** Chosen as a friction-free default licensing option suitable for a solo project intended to be easily adopted and tested by strangers.
*   **Package Configuration Changes (defining the `files` array, `repository` details, and tweaking the `bin` path):** Rationale not recorded.

**Impact:** The tool is now publicly available for global installation via npm using `npm install -g @arik_shemesh/yoman`. It is officially open-sourced under the MIT license, and users tracking the repository directly have clear, documented instructions for updating their local installations.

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

