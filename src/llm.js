const { GoogleGenAI } = require('@google/genai');

async function generateEntry({ model, prompt }) {
  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  try {
    const response = await ai.models.generateContent({ model, contents: prompt });
    return response.text;
  } catch (err) {
    if (err.status === 404) {
      throw new Error(
        `model "${model}" not found or not available for this key. Update "model" in .yoman/config.json. (${err.message})`
      );
    }
    if (err.status === 429) {
      throw new Error(`rate limited / quota exceeded for model "${model}". (${err.message})`);
    }
    throw new Error(`Gemini API call failed: ${err.message}`);
  }
}

module.exports = { generateEntry };
