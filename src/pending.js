const fs = require('fs');
const path = require('path');

const YOMAN_DIR = '.yoman';
const PENDING_FILE = 'pending.json';

function pendingPath(cwd = process.cwd()) {
  return path.join(cwd, YOMAN_DIR, PENDING_FILE);
}

function loadPending(cwd = process.cwd()) {
  const file = pendingPath(cwd);
  if (!fs.existsSync(file)) return [];
  const raw = fs.readFileSync(file, 'utf8').trim();
  return raw ? JSON.parse(raw) : [];
}

function writePending(items, cwd = process.cwd()) {
  const file = pendingPath(cwd);
  if (items.length === 0) {
    if (fs.existsSync(file)) fs.unlinkSync(file);
    return;
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(items, null, 2) + '\n');
}

// item: { title, why, shaRange: { from, to }, timestamp }
function addPending(item, cwd = process.cwd()) {
  const items = loadPending(cwd);
  items.push(item);
  writePending(items, cwd);
  return item;
}

function removePending(timestamp, cwd = process.cwd()) {
  const items = loadPending(cwd);
  const remaining = items.filter((item) => item.timestamp !== timestamp);
  writePending(remaining, cwd);
  return remaining;
}

module.exports = { pendingPath, loadPending, writePending, addPending, removePending };
