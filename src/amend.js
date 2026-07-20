const { select, input } = require('@inquirer/prompts');

// Amend the LATEST log entry only: same SHA range, same anchor, same date -
// rewording a milestone does not change when it happened. State untouched.
async function runAmend() {
  const config = require('./config');
  const state = require('./state');
  const git = require('./git');
  const log = require('./log');
  const prompt = require('./prompt');
  const llm = require('./llm');
  const review = require('./review');
  const { askWhy } = require('./ask');

  const cwd = process.cwd();
  const cfg = config.loadConfig(cwd);
  config.requireApiKey();
  state.loadState(cwd);

  const latest = log.readLatestEntry(cfg.logFile, cwd);
  if (!latest) {
    throw new Error(`nothing to amend (no anchored entries in ${cfg.logFile}).`);
  }

  console.log(`amending latest entry: "${latest.title}" (${latest.fromSha.slice(0, 7)}..${latest.toSha.slice(0, 7)}, ${latest.isoDate})`);

  const titleChoice = await select({
    message: 'Title:',
    choices: [
      { name: `Keep: "${latest.title}"`, value: 'keep' },
      { name: 'Enter new title', value: 'new' },
    ],
  });
  const title =
    titleChoice === 'keep'
      ? latest.title
      : await input({
          message: 'New title:',
          validate: (v) => v.trim().length > 0 || 'title is required',
        });

  const whyChoice = await select({
    message: 'Stated intent (why):',
    choices: [
      { name: 'Keep current', value: 'keep' },
      { name: 'Enter new why', value: 'new' },
    ],
  });
  const why = whyChoice === 'keep' ? latest.why : await askWhy(cfg.minWhyWords);

  const commitLines = git.commitOneliners(latest.fromSha, latest.toSha, cwd);
  const { diff, truncated } = git.filteredDiff(latest.fromSha, latest.toSha, cfg.diffCharLimit, cwd, cfg.logFile);

  const generateBlock = async (steeringNote) => {
    const llmPrompt = prompt.buildPrompt({
      date: latest.isoDate,
      title,
      why,
      commitLines,
      diff,
      truncated,
      steeringNote,
    });
    const modelBody = await llm.generateEntry({ model: cfg.model, prompt: llmPrompt });
    return log.buildEntryBlock({
      fromSha: latest.fromSha,
      toSha: latest.toSha,
      isoDate: latest.isoDate,
      title,
      why,
      modelBody,
    });
  };

  const first = await generateBlock(null);
  // Amend always previews - reviewing IS the point of the command.
  const result = await review.reviewLoop({ entryBlock: first, regenerate: generateBlock });
  if (result.action === 'abort') {
    console.log('amend cancelled - log unchanged.');
    return;
  }

  log.replaceLatestEntry({ logFile: cfg.logFile, newBlock: result.entryBlock }, cwd);
  console.log(`latest entry amended in ${cfg.logFile}.`);
}

module.exports = { runAmend };
