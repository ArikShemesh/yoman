const fs = require('fs');
const path = require('path');

function prependEntry(
  { logFile, fromSha, toSha, isoDate, title, why, modelBody },
  cwd = process.cwd()
) {
  const file = path.isAbsolute(logFile) ? logFile : path.join(cwd, logFile);
  const anchor = `<!-- yoman: ${fromSha}..${toSha} | ${isoDate} -->`;
  const entryMarkdown = `## ${isoDate} - ${title}\n**Stated intent:** ${why}\n\n${modelBody.trim()}`;
  const block = `${anchor}\n${entryMarkdown.trim()}\n`;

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

module.exports = { prependEntry };
