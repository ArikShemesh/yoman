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
  const isoDate = new Date().toISOString().slice(0, 10);

  const llmPrompt = prompt.buildPrompt({
    date: isoDate,
    title: item.title,
    why: item.why,
    commitLines,
    diff,
    truncated,
  });

  const modelBody = await llm.generateEntry({ model: cfg.model, prompt: llmPrompt });

  log.prependEntry(
    {
      logFile: cfg.logFile,
      fromSha: from,
      toSha: to,
      isoDate,
      title: item.title,
      why: item.why,
      modelBody,
    },
    cwd
  );

  state.writeState({ lastSha: to }, cwd);
}

// Best-effort: try to clear any older queued items after a successful run.
// Failures here are swallowed (not re-reported) — they stay queued for `yoman retry`.
async function autoFlushPending(cfg, cwd) {
  const pending = require('./src/pending');
  const remaining = pending.loadPending(cwd);
  for (const item of remaining) {
    try {
      await processPendingItem(item, cfg, cwd);
      pending.removePending(item.timestamp, cwd);
      console.log(`(auto-flush) recovered pending entry: ${item.title}`);
    } catch (err) {
      // leave queued; yoman retry will report the failure explicitly
    }
  }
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
  const st = state.loadState(cwd);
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
      `That's pretty thin (aim for ${cfg.minWhyWords}+ words — more context makes a better entry). One more try:`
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
    await processPendingItem(item, cfg, cwd);
    pending.removePending(item.timestamp, cwd);
    console.log(`entry added to ${cfg.logFile}.`);
  } catch (err) {
    console.error(`yoman: ${err.message}`);
    console.error('your input is saved — run `yoman retry` later.');
    return;
  }

  await autoFlushPending(cfg, cwd);
}

async function cmdRetry() {
  const config = require('./src/config');
  const pending = require('./src/pending');
  const cwd = process.cwd();
  const cfg = config.loadConfig(cwd);

  const items = pending.loadPending(cwd);
  if (items.length === 0) {
    console.log('nothing pending.');
    return;
  }

  let recovered = 0;
  for (const item of items) {
    try {
      await processPendingItem(item, cfg, cwd);
      pending.removePending(item.timestamp, cwd);
      recovered++;
      console.log(`recovered: ${item.title}`);
    } catch (err) {
      console.error(`yoman: still failing for "${item.title}": ${err.message}`);
    }
  }

  const remaining = pending.loadPending(cwd);
  console.log(`${recovered}/${items.length} recovered, ${remaining.length} still pending.`);
}

async function main() {
  const [, , sub] = process.argv;

  if (sub === 'init') return cmdInit();
  if (sub === 'retry') return cmdRetry();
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
