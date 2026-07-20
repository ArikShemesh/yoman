const fs = require('fs');
const path = require('path');

const ANCHOR_LINE_RE = /^<!-- yoman: ([^.\s]+)\.\.(\S+) \| (\d{4}-\d{2}-\d{2}) -->$/;
// Heading separator: entries written today use " - "; v0.1 entries used an
// em-dash. Parse both, write only "-".
const HEADING_RE = /^## (\d{4}-\d{2}-\d{2}) [-—] (.*)$/;
const INTENT_RE = /^\*\*Stated intent:\*\* (.*)$/;

function resolveLogFile(logFile, cwd) {
  return path.isAbsolute(logFile) ? logFile : path.join(cwd, logFile);
}

function buildEntryBlock({ fromSha, toSha, isoDate, title, why, modelBody }) {
  const anchor = `<!-- yoman: ${fromSha}..${toSha} | ${isoDate} -->`;
  return `${anchor}\n## ${isoDate} - ${title}\n**Stated intent:** ${why}\n\n${modelBody.trim()}\n`;
}

// Locate the topmost anchored block: [start, end) character offsets.
function findLatestBlock(content) {
  const start = content.search(/^<!-- yoman: /m);
  if (start === -1) return null;
  const afterAnchorLine = content.indexOf('\n', start) + 1;
  const nextRel = content.slice(afterAnchorLine).search(/^<!-- yoman: /m);
  const end = nextRel === -1 ? content.length : afterAnchorLine + nextRel;
  return { start, end };
}

function prependEntry({ logFile, block }, cwd = process.cwd()) {
  const file = resolveLogFile(logFile, cwd);
  const existing = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  const headerMatch = existing.match(/^(#[^\n]*\n)/);

  let updated;
  if (headerMatch) {
    const header = headerMatch[1];
    const rest = existing.slice(header.length).replace(/^\n+/, '');
    updated = `${header}\n${block}\n${rest}`;
  } else {
    updated = `${block}\n${existing}`;
  }

  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, updated);
}

function readLatestEntry(logFile, cwd = process.cwd()) {
  const file = resolveLogFile(logFile, cwd);
  if (!fs.existsSync(file)) return null;
  const content = fs.readFileSync(file, 'utf8');
  const loc = findLatestBlock(content);
  if (!loc) return null;

  const raw = content.slice(loc.start, loc.end);
  const lines = raw.split('\n');
  const anchorMatch = lines[0].match(ANCHOR_LINE_RE);
  if (!anchorMatch) return null;

  let title = null;
  let isoDate = anchorMatch[3];
  let why = null;
  let bodyStart = -1;
  for (let i = 1; i < lines.length; i++) {
    const heading = lines[i].match(HEADING_RE);
    if (heading && title === null) {
      isoDate = heading[1];
      title = heading[2];
      continue;
    }
    const intent = lines[i].match(INTENT_RE);
    if (intent && why === null) {
      why = intent[1];
      bodyStart = i + 1;
      break;
    }
  }
  if (title === null || why === null) return null;

  const body = lines.slice(bodyStart).join('\n').replace(/^\n+/, '').replace(/\n+$/, '\n');
  return { fromSha: anchorMatch[1], toSha: anchorMatch[2], isoDate, title, why, body, raw };
}

function replaceLatestEntry({ logFile, newBlock }, cwd = process.cwd()) {
  const file = resolveLogFile(logFile, cwd);
  const content = fs.readFileSync(file, 'utf8');
  const loc = findLatestBlock(content);
  if (!loc) {
    throw new Error(`no anchored entry found in ${logFile}`);
  }
  const withNewline = newBlock.endsWith('\n') ? newBlock : `${newBlock}\n`;
  const sep = loc.end < content.length ? '\n' : '';
  fs.writeFileSync(file, content.slice(0, loc.start) + withNewline + sep + content.slice(loc.end));
}

module.exports = { buildEntryBlock, prependEntry, readLatestEntry, replaceLatestEntry };
