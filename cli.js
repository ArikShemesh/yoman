#!/usr/bin/env node
async function cmdInit() {
  const fs = require('fs');
  const path = require('path');
  const config = require('./src/config');
  const state = require('./src/state');
  const git = require('./src/git');

  const cwd = process.cwd();

  if (config.isInitialized(cwd)) {
    const existingConfig = JSON.parse(fs.readFileSync(config.configPath(cwd), 'utf8'));
    const existingState = state.loadState(cwd);
    console.log('yoman already initialized in this directory.');
    console.log(`  config: ${JSON.stringify(existingConfig)}`);
    console.log(`  state:  ${JSON.stringify(existingState)}`);
    return;
  }

  const head = git.currentHead(cwd);
  config.writeConfig(config.DEFAULT_CONFIG, cwd);
  state.writeState({ lastSha: head }, cwd);

  const logFile = path.join(cwd, config.DEFAULT_CONFIG.logFile);
  if (!fs.existsSync(logFile)) {
    fs.writeFileSync(logFile, '# Development Log\n');
  }

  console.log('yoman initialized.');
  console.log(`  config: ${config.configPath(cwd)}`);
  console.log(`  state:  lastSha=${head}`);
  console.log(`  log:    ${logFile}`);
}

// Rebase/amend can leave state.lastSha pointing at a commit that no longer
// exists on this branch; every range computation would then crash or lie.
function checkHistoryGuard(st, cwd) {
  const git = require('./src/git');
  if (git.shaExists(st.lastSha, cwd) && git.isAncestor(st.lastSha, git.currentHead(cwd), cwd)) {
    return;
  }
  throw new Error(
    'journal state points at a commit not in this branch\'s history (rebase or amend?). Run `yoman reset` to re-anchor at the current HEAD.'
  );
}

// Shared by run (fresh milestone) and retry/auto-flush (queued milestone):
// builds the filtered diff, calls the LLM, prepends the log entry, and
// advances state.lastSha to the item's range end (plan step 9 applies to
// both call sites).
async function processPendingItem(item, cfg, cwd) {
  const git = require('./src/git');
  const prompt = require('./src/prompt');
  const llm = require('./src/llm');
  const log = require('./src/log');
  const state = require('./src/state');

  const { from, to } = item.shaRange;
  const commitLines = git.commitOneliners(from, to, cwd);
  const { diff, truncated } = git.filteredDiff(from, to, cfg.diffCharLimit, cwd, cfg.logFile);
  // Entry date = the day the human recorded the milestone, not the day a
  // queued item finally flushed (may differ after a failed run + later retry).
  const isoDate = item.timestamp.slice(0, 10);

  const generateBlock = async (steeringNote) => {
    const llmPrompt = prompt.buildPrompt({
      date: isoDate,
      title: item.title,
      why: item.why,
      commitLines,
      diff,
      truncated,
      steeringNote,
    });
    const modelBody = await llm.generateEntry({ model: cfg.model, prompt: llmPrompt });
    return log.buildEntryBlock({
      fromSha: from,
      toSha: to,
      isoDate,
      title: item.title,
      why: item.why,
      modelBody,
    });
  };

  let block = await generateBlock(null);

  if (cfg.preview) {
    const review = require('./src/review');
    const result = await review.reviewLoop({ entryBlock: block, regenerate: generateBlock });
    if (result.action === 'abort') return { aborted: true };
    block = result.entryBlock;
  }

  log.prependEntry({ logFile: cfg.logFile, block }, cwd);
  state.writeState({ lastSha: to }, cwd);
  return { aborted: false };
}

// Flush the pending queue: journal each queued item, dropping items whose
// range was already journaled (item.to is an ancestor of current lastSha).
// Stale items happen when a run covering the same commits succeeded after
// the item was queued; processing them would duplicate log entries and
// regress state.lastSha.
async function flushPending(cfg, cwd) {
  const pending = require('./src/pending');
  const git = require('./src/git');
  const state = require('./src/state');

  const items = pending.loadPending(cwd);
  const result = { total: items.length, recovered: 0, dropped: 0, aborted: 0, failed: 0 };

  for (const item of items) {
    const st = state.loadState(cwd);
    if (git.isAncestor(item.shaRange.to, st.lastSha, cwd)) {
      pending.removePending(item.timestamp, cwd);
      result.dropped++;
      console.log(`dropped stale pending entry (commits already journaled): ${item.title}`);
      continue;
    }
    try {
      const { aborted } = await processPendingItem(item, cfg, cwd);
      if (aborted) {
        result.aborted++;
        console.log(`kept in pending (aborted at preview): ${item.title}`);
        continue;
      }
      pending.removePending(item.timestamp, cwd);
      result.recovered++;
      console.log(`recovered: ${item.title}`);
    } catch (err) {
      result.failed++;
      console.error(`yoman: still failing for "${item.title}": ${err.message}`);
    }
  }

  return result;
}

async function cmdRun() {
  const { select, input } = require('@inquirer/prompts');
  const config = require('./src/config');
  const state = require('./src/state');
  const git = require('./src/git');
  const titles = require('./src/titles');
  const pending = require('./src/pending');

  const cwd = process.cwd();
  const cfg = config.loadConfig(cwd);
  config.requireApiKey();

  // Flush leftovers from failed runs BEFORE computing the new range.
  // Otherwise the new range overlaps the queued one and the same commits
  // get journaled twice with state.lastSha regressing afterward.
  if (pending.loadPending(cwd).length > 0) {
    console.log('pending entries from a failed run found - recovering them first...');
    const flush = await flushPending(cfg, cwd);
    if (flush.failed > 0 || flush.aborted > 0) {
      console.error(
        'yoman: pending entries remain - a new run now would journal the same commits twice.'
      );
      console.error('fix the problem (or accept the previews), then run `yoman retry`.');
      process.exitCode = 1;
      return;
    }
  }

  const st = state.loadState(cwd);
  checkHistoryGuard(st, cwd);
  const head = git.currentHead(cwd);

  const count = git.commitCount(st.lastSha, head, cwd);
  if (count === 0) {
    console.log('nothing to journal (no commits since last entry).');
    return;
  }

  const oneliners = git.commitOneliners(st.lastSha, head, cwd);
  console.log(`${count} commit(s) since last entry:`);
  for (const line of oneliners.slice(0, 20)) console.log(`  ${line}`);
  if (oneliners.length > 20) console.log(`  +${oneliners.length - 20} more`);

  const subjects = git.commitSubjects(st.lastSha, head, cwd);
  const OTHER = '__other__';
  const choices = [
    ...titles.deriveTitles(subjects).map((t) => ({ name: t, value: t })),
    { name: 'Other (type manually)', value: OTHER },
  ];
  let title = await select({ message: 'Title for this entry:', choices });
  if (title === OTHER) {
    title = await input({
      message: 'Enter a title:',
      validate: (v) => v.trim().length > 0 || 'title is required',
    });
  }

  const askWhy = (message) =>
    input({ message, validate: (v) => v.trim().length > 0 || 'why is required' });

  let why = await askWhy('Why did you make this change? (context, mandatory):');
  const wordCount = (s) => s.trim().split(/\s+/).filter(Boolean).length;
  if (wordCount(why) < cfg.minWhyWords) {
    console.log(
      `That's pretty thin (aim for ${cfg.minWhyWords}+ words - more context makes a better entry). One more try:`
    );
    why = await askWhy('Why did you make this change?:');
  }

  const item = {
    title,
    why,
    shaRange: { from: st.lastSha, to: head },
    timestamp: new Date().toISOString(),
  };
  pending.addPending(item, cwd);

  try {
    const { aborted } = await processPendingItem(item, cfg, cwd);
    if (aborted) {
      console.log('kept in pending - run `yoman retry` when ready.');
      return;
    }
    pending.removePending(item.timestamp, cwd);
    console.log(`entry added to ${cfg.logFile}.`);
  } catch (err) {
    console.error(`yoman: ${err.message}`);
    console.error('your input is saved - run `yoman retry` later.');
    process.exitCode = 1;
  }
}

async function cmdRetry() {
  const config = require('./src/config');
  const pending = require('./src/pending');
  const cwd = process.cwd();
  const cfg = config.loadConfig(cwd);
  config.requireApiKey();

  if (pending.loadPending(cwd).length === 0) {
    console.log('nothing pending.');
    return;
  }

  const result = await flushPending(cfg, cwd);
  console.log(
    `${result.recovered}/${result.total} recovered, ${result.dropped} dropped as stale, ${result.aborted} aborted, ${result.failed} still pending.`
  );
  if (result.failed > 0) process.exitCode = 1;
}

async function cmdStatus() {
  const config = require('./src/config');
  const state = require('./src/state');
  const git = require('./src/git');
  const pending = require('./src/pending');

  const cwd = process.cwd();
  const cfg = config.loadConfig(cwd);
  const st = state.loadState(cwd);
  checkHistoryGuard(st, cwd);
  const head = git.currentHead(cwd);
  const count = git.commitCount(st.lastSha, head, cwd);
  const pendingCount = pending.loadPending(cwd).length;

  console.log(`model:              ${cfg.model}`);
  console.log(`log file:           ${cfg.logFile}`);
  console.log(`nag threshold:      ${cfg.nagThreshold}`);
  console.log(`last journaled sha: ${st.lastSha.slice(0, 7)}`);
  console.log(
    `pending queue:      ${pendingCount === 0 ? 'none' : `${pendingCount} item(s) - run \`yoman retry\``}`
  );
  if (count === 0) {
    console.log('commits since last entry: none');
    return;
  }
  console.log(`commits since last entry: ${count}`);
  const oneliners = git.commitOneliners(st.lastSha, head, cwd);
  for (const line of oneliners.slice(0, 5)) console.log(`  ${line}`);
  if (oneliners.length > 5) console.log(`  +${oneliners.length - 5} more`);
}

// Called from the post-commit hook. Must NEVER break or pollute a commit:
// prints nothing below threshold, prints nothing on ANY error, always exits 0.
async function cmdNag() {
  try {
    const config = require('./src/config');
    const state = require('./src/state');
    const git = require('./src/git');

    const cwd = process.cwd();
    const cfg = config.loadConfig(cwd);
    const st = state.loadState(cwd);
    const head = git.currentHead(cwd);
    const count = git.commitCount(st.lastSha, head, cwd);
    if (count >= cfg.nagThreshold) {
      console.log(`yoman: ${count} commits unjournaled - consider a milestone entry`);
    }
  } catch (err) {
    // silent by contract
  }
}

async function cmdReset() {
  const { confirm } = require('@inquirer/prompts');
  const config = require('./src/config');
  const state = require('./src/state');
  const git = require('./src/git');

  const cwd = process.cwd();
  config.loadConfig(cwd);
  const st = state.loadState(cwd);
  const head = git.currentHead(cwd);

  if (st.lastSha === head) {
    console.log('journal state already at HEAD - nothing to reset.');
    return;
  }

  const oldDesc = git.shaExists(st.lastSha, cwd)
    ? st.lastSha.slice(0, 7)
    : `${st.lastSha.slice(0, 7)} (no longer exists)`;
  console.log(`re-anchor journal state: ${oldDesc} -> ${head.slice(0, 7)}`);
  const ok = await confirm({
    message: 'Commits between these points will never be journaled automatically. Continue?',
    default: false,
  });
  if (!ok) {
    console.log('no changes.');
    return;
  }
  state.writeState({ lastSha: head }, cwd);
  console.log(`journal state re-anchored at ${head.slice(0, 7)}.`);
}

async function cmdHook() {
  const fs = require('fs');
  const path = require('path');
  const { execFileSync } = require('child_process');
  const cwd = process.cwd();

  const MARKER = '# yoman-nag';
  const CALL_LINE = 'yoman nag 2>/dev/null || true';

  let hooksPath = '';
  try {
    hooksPath = execFileSync('git', ['config', 'core.hooksPath'], { cwd, encoding: 'utf8' }).trim();
  } catch (err) {
    // exit 1 = unset; we manage .git/hooks ourselves
  }

  if (hooksPath) {
    console.log(`core.hooksPath is set (${hooksPath}) - another tool manages hooks in this repo.`);
    console.log('yoman will not modify a managed hooks directory.');
    console.log('Add these two lines to that post-commit hook yourself:');
    console.log(`  ${MARKER}`);
    console.log(`  ${CALL_LINE}`);
    return;
  }

  const gitDir = execFileSync('git', ['rev-parse', '--git-dir'], { cwd, encoding: 'utf8' }).trim();
  const hookFile = path.resolve(cwd, gitDir, 'hooks', 'post-commit');

  if (fs.existsSync(hookFile)) {
    const content = fs.readFileSync(hookFile, 'utf8');
    if (content.includes(MARKER)) {
      console.log('yoman nag hook already installed.');
      return;
    }
    const updated = content.replace(/\n*$/, '\n') + `\n${MARKER}\n${CALL_LINE}\n`;
    fs.writeFileSync(hookFile, updated);
    console.log(`appended yoman nag to existing post-commit hook: ${hookFile}`);
  } else {
    fs.mkdirSync(path.dirname(hookFile), { recursive: true });
    fs.writeFileSync(hookFile, `#!/bin/sh\n\n${MARKER}\n${CALL_LINE}\n`);
    console.log(`created post-commit hook: ${hookFile}`);
  }

  try {
    fs.chmodSync(hookFile, 0o755);
  } catch (err) {
    // best-effort; git-bash on Windows executes hooks regardless
  }
}

async function main() {
  const [, , sub] = process.argv;

  if (sub === 'init') return cmdInit();
  if (sub === 'retry') return cmdRetry();
  if (sub === 'status') return cmdStatus();
  if (sub === 'nag') return cmdNag();
  if (sub === 'hook') return cmdHook();
  if (sub === 'reset') return cmdReset();
  if (sub && sub !== 'run') {
    console.error(`yoman: unknown command "${sub}"`);
    process.exitCode = 1;
    return;
  }
  return cmdRun();
}

main().catch((err) => {
  console.error(`yoman: ${err.message}`);
  process.exitCode = 1;
});
