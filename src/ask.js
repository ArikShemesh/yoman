const { input } = require('@inquirer/prompts');

async function askWhy(minWhyWords) {
  const ask = (message) =>
    input({ message, validate: (v) => v.trim().length > 0 || 'why is required' });

  let why = await ask('Why did you make this change? (context, mandatory):');
  const wordCount = why.trim().split(/\s+/).filter(Boolean).length;
  if (wordCount < minWhyWords) {
    console.log(
      `That's pretty thin (aim for ${minWhyWords}+ words - more context makes a better entry). One more try:`
    );
    why = await ask('Why did you make this change?:');
  }
  return why;
}

module.exports = { askWhy };
