const { select, input } = require('@inquirer/prompts');

// UI-only preview loop. Knows nothing about git, state, or pending - takes
// a ready-to-write entry block and a regenerate callback, returns a decision.
async function reviewLoop({ entryBlock, regenerate }) {
  let current = entryBlock;
  for (;;) {
    console.log(`\n--- entry preview ${'-'.repeat(42)}`);
    console.log(current.trim());
    console.log('-'.repeat(60));
    let action;
    try {
      action = await select({
        message: 'Write this entry to the log?',
        choices: [
          { name: 'Accept - write it', value: 'accept' },
          { name: 'Regenerate', value: 'regen' },
          { name: 'Abort - keep in pending', value: 'abort' },
        ],
      });
    } catch (err) {
      if (err.name === 'ExitPromptError') return { action: 'abort', entryBlock: current };
      throw err;
    }
    if (action !== 'regen') return { action, entryBlock: current };
    const note = await input({ message: 'Steering note (optional, Enter to skip):' });
    console.log('regenerating...');
    current = await regenerate(note.trim() || null);
  }
}

module.exports = { reviewLoop };
