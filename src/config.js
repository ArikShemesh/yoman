const fs = require('fs');
const path = require('path');

require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const YOMAN_DIR = '.yoman';
const CONFIG_FILE = 'config.json';

const DEFAULT_CONFIG = {
  model: 'gemini-flash-latest',
  logFile: 'DEVELOPMENT_LOG.md',
  minWhyWords: 15,
  diffCharLimit: 20000,
  nagThreshold: 5,
  preview: true,
};

function configPath(cwd = process.cwd()) {
  return path.join(cwd, YOMAN_DIR, CONFIG_FILE);
}

function isInitialized(cwd = process.cwd()) {
  return fs.existsSync(configPath(cwd));
}

function loadConfig(cwd = process.cwd()) {
  if (!isInitialized(cwd)) {
    throw new Error('not initialized in this directory. Run `yoman init` first.');
  }
  const raw = fs.readFileSync(configPath(cwd), 'utf8');
  return { ...DEFAULT_CONFIG, ...JSON.parse(raw) };
}

function requireApiKey() {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error('GEMINI_API_KEY not set. Add it to the .env file next to cli.js.');
  }
}

function writeConfig(config, cwd = process.cwd()) {
  const file = configPath(cwd);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(config, null, 2) + '\n');
}

module.exports = { DEFAULT_CONFIG, configPath, isInitialized, loadConfig, writeConfig, requireApiKey };
