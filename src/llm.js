const { GoogleGenAI } = require('@google/genai');

const REQUEST_TIMEOUT_MS = 60000;

const SPINNER_FRAMES = ['|', '/', '-', '\\'];

function startSpinner(label) {
  if (!process.stdout.isTTY) return null;
  let i = 0;
  process.stdout.write(`${label} `);
  return setInterval(() => {
    process.stdout.write(`\r${label} ${SPINNER_FRAMES[(i = (i + 1) % SPINNER_FRAMES.length)]}`);
  }, 100);
}

function stopSpinner(timer) {
  if (!timer) return;
  clearInterval(timer);
  process.stdout.write('\r' + ' '.repeat(40) + '\r');
}

async function generateEntry({ model, prompt }) {
  const ai = new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    httpOptions: { timeout: REQUEST_TIMEOUT_MS },
  });
  const spinner = startSpinner('yoman: waiting for Gemini...');
  try {
    const response = await ai.models.generateContent({ model, contents: prompt });
    return response.text;
  } catch (err) {
    if (err.name === 'AbortError') {
      throw new Error(
        `Gemini request timed out after ${REQUEST_TIMEOUT_MS / 1000}s - no response. Check your connection and retry.`
      );
    }
    if (err.status === 404) {
      throw new Error(
        `model "${model}" not found or not available for this key. Update "model" in .yoman/config.json. (${err.message})`
      );
    }
    if (err.status === 429) {
      throw new Error(`rate limited / quota exceeded for model "${model}". (${err.message})`);
    }
    throw new Error(`Gemini API call failed: ${err.message}`);
  } finally {
    stopSpinner(spinner);
  }
}

module.exports = { generateEntry };
