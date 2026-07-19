const fs = require('fs');
const path = require('path');

const YOMAN_DIR = '.yoman';
const STATE_FILE = 'state.json';

function statePath(cwd = process.cwd()) {
  return path.join(cwd, YOMAN_DIR, STATE_FILE);
}

function loadState(cwd = process.cwd()) {
  const file = statePath(cwd);
  if (!fs.existsSync(file)) {
    throw new Error('not initialized in this directory. Run `yoman init` first.');
  }
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function writeState(state, cwd = process.cwd()) {
  const file = statePath(cwd);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(state, null, 2) + '\n');
}

module.exports = { statePath, loadState, writeState };
