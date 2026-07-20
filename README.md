# yoman

Local-first CLI that generates engineering log entries (`DEVELOPMENT_LOG.md`) from git history + your own stated intent, via the Gemini API.

## Why

Every existing "AI changelog" tool infers narrative from the diff alone - which means it hallucinates rationale. A diff shows *what* changed, never *why*. yoman fixes this by capturing your reasoning verbatim at milestone time, the one piece of information that was never in the diff to begin with. The diff is only used as supporting evidence.

## Install

From npm:

```
npm install -g @arik_shemesh/yoman
```

Or from source:

```
git clone https://github.com/ArikShemesh/yoman.git
cd yoman
npm install
```

Create a `.env` file next to `cli.js` with your Gemini API key:

```
GEMINI_API_KEY=your-key-here
```

`.env` is gitignored - never committed.

## Global command

Run once inside the cloned yoman folder:

```
npm link
```

This puts a `yoman` command on your PATH, so every command below is just `yoman`, `yoman init`, `yoman status`, etc.

## Updating

```
cd /path/to/yoman
git pull
npm install   # only if dependencies changed
```

Nothing else: `npm link` is a symlink to the clone, so pulled code is live everywhere immediately. New config defaults reach existing repos automatically - a `.yoman/config.json` without a newly added key just gets that key's default; add the key to the file only to override it. Installed hooks keep working untouched (they only call `yoman nag`; all logic lives in the clone).

## Usage

Run these from inside the git repo you want to journal (not from the yoman folder itself, unless you're journaling yoman's own history):

```
yoman init
```

Creates `.yoman/config.json` and `.yoman/state.json` in the current repo, and `DEVELOPMENT_LOG.md` if it doesn't exist yet. Safe to re-run - refuses to overwrite and prints the current state instead.

```
yoman
```

The main command. Run it after finishing a milestone (one commit or several):

1. Shows the commits since the last journal entry.
2. Asks you to pick a title (derived from commit messages) or type your own.
3. Asks **why** you made the change - free text, mandatory. Under ~15 words, it asks once more for more context, then accepts whatever you give it.
4. Sends your stated intent + the commit messages + a secret-filtered diff to Gemini, and prepends a new entry to `DEVELOPMENT_LOG.md` (newest entry first).

If the API call fails (bad model name, rate limit, network), your title/why/commit-range is saved to `.yoman/pending.json` - nothing is lost. Fix whatever broke and run:

```
yoman retry
```

This flushes everything queued in `.yoman/pending.json`.

Before anything is written, yoman shows the generated entry and asks: accept, regenerate (optionally with a steering note like "shorter" or "focus on the refactor"), or abort. Abort keeps your input queued for `yoman retry`. Set `"preview": false` in `.yoman/config.json` to skip the preview and write immediately.

Got a weak entry into the log anyway? Fix the newest one:

```
yoman amend
```

Keep or replace the title and the stated intent, regenerate, review, accept - same SHA range, same date, older entries untouched.

Rebased or amended commits after journaling? `yoman` and `yoman status` will refuse with a clear message instead of guessing; run:

```
yoman reset
```

to re-anchor the journal state at the current HEAD (confirms first; skipped commits stay unjournaled).

## Nag hook

Forgetting to journal is the default failure mode. Install a reminder per repo:

```
yoman hook
```

This adds a `post-commit` hook that prints one line once you have `nagThreshold` (default 5) unjournaled commits - and stays silent otherwise. It never blocks or breaks a commit: any yoman error is swallowed. If your repo manages hooks via `core.hooksPath` (husky etc.), yoman refuses to touch the managed directory and prints the line to add manually.

`yoman status` shows where you stand any time: model, unjournaled commits, pending queue.

## What gets sent to the LLM, and what doesn't

- Sent: commit subjects, a filtered diff, your stated intent, the entry date (the day the milestone was recorded).
- Never sent: anything matching `.env`, `.env.*`, `*.pem`, `*.key`, `*credentials*`, `*secret*`, lockfiles (`package-lock.json`, `yarn.lock`, `pnpm-lock.yaml`), the `.yoman/` directory, or the log file itself.
- The prompt explicitly instructs the model that your stated intent is the *only* source of truth for motivation - the diff is evidence of *what* changed, never *why*. If no rationale was stated, the entry says "Rationale not recorded" instead of guessing.
- The "Stated intent" line in every log entry is your verbatim text, assembled by the code - never something the model is trusted to reproduce or paraphrase.

## Config

`.yoman/config.json` (created by `init`, per-repo):

```json
{
  "model": "gemini-flash-latest",
  "logFile": "DEVELOPMENT_LOG.md",
  "minWhyWords": 15,
  "diffCharLimit": 20000,
  "nagThreshold": 5,
  "preview": true
}
```

Edit freely - e.g. swap `model` if Gemini retires/renames one (this happens; the tool maps 404s to a clear "update your config" message instead of a stack trace).

`.yoman/state.json` tracks `lastSha` - the last commit journaled. Commit both `.yoman/` and your log file to your repo so state travels with it.

## Not yet included

Deliberately deferred:

- No npm registry publish (global command is via `npm link` only)
- No other LLM providers (Gemini only)
- No log splitting or cross-entry narrative continuity

## Project layout

```
cli.js              entry point, command dispatch (init / run / retry / status / hook / amend / reset)
src/
  config.js          .yoman/config.json load/validate + .env key
  state.js            .yoman/state.json (lastSha) read/write
  git.js               commit list, filtered diff, secret-path exclusion
  titles.js            local (non-AI) title candidates from commit subjects
  prompt.js            hallucination-guarded prompt construction
  llm.js               Gemini API call + friendly error mapping
  log.js                prepend entry to DEVELOPMENT_LOG.md with SHA-range anchor
  pending.js            save-before-call queue (.yoman/pending.json)
  review.js             entry preview loop (accept / regenerate / abort)
  amend.js              regenerate the latest entry (same range, same date)
  ask.js                shared why prompt with thin-context re-ask
```
