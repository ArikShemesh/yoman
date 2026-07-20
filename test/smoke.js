const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const SRC = path.join(__dirname, '..', 'src');
const titles = require(path.join(SRC, 'titles.js'));
const log = require(path.join(SRC, 'log.js'));
const pending = require(path.join(SRC, 'pending.js'));
const config = require(path.join(SRC, 'config.js'));
const git = require(path.join(SRC, 'git.js'));

let passed = 0;
const cleanups = [];

function test(name, fn) {
  try {
    fn();
    passed++;
  } catch (err) {
    console.error(`FAIL: ${name}\n  ${err.message}`);
    runCleanups();
    process.exit(1);
  }
}

function tempDir(prefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  cleanups.push(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function makeTempRepo() {
  const dir = tempDir('yoman-smoke-');
  const g = (args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8' }).trim();
  g(['init', '-q']);
  g(['config', 'user.email', 't@t.com']);
  g(['config', 'user.name', 't']);
  g(['config', 'core.autocrlf', 'false']);
  return { dir, g };
}

function commitFile(repo, name, content, message) {
  fs.writeFileSync(path.join(repo.dir, name), content);
  repo.g(['add', name]);
  repo.g(['commit', '-qm', message]);
  return repo.g(['rev-parse', 'HEAD']);
}

function runCleanups() {
  for (const fn of cleanups) {
    try { fn(); } catch (err) { /* best-effort */ }
  }
}

// --- titles ---

test('deriveTitles: multiple subjects -> newest, oldest, count summary', () => {
  const out = titles.deriveTitles(['newest fix', 'middle work', 'oldest feature']);
  assert.deepStrictEqual(out, ['newest fix', 'oldest feature', '3 changes: newest fix']);
});

test('deriveTitles: single subject -> just it', () => {
  assert.deepStrictEqual(titles.deriveTitles(['solo commit']), ['solo commit']);
});

test('deriveTitles: empty -> empty', () => {
  assert.deepStrictEqual(titles.deriveTitles([]), []);
});

// --- log.prependEntry ---

function entryParts(overrides) {
  return {
    fromSha: 'aaaaaaa',
    toSha: 'bbbbbbb',
    isoDate: '2026-07-20',
    title: 't',
    why: 'w',
    modelBody: '**Summary:** s',
    ...overrides,
  };
}

test('prependEntry: file with header -> entry lands after header', () => {
  const dir = tempDir('yoman-log-');
  fs.writeFileSync(path.join(dir, 'LOG.md'), '# My Log\n\nold text\n');
  const block = log.buildEntryBlock(entryParts({}));
  log.prependEntry({ logFile: 'LOG.md', block }, dir);
  const content = fs.readFileSync(path.join(dir, 'LOG.md'), 'utf8');
  assert.ok(content.startsWith('# My Log\n\n<!-- yoman: aaaaaaa..bbbbbbb | 2026-07-20 -->'), 'header kept on top');
  assert.ok(content.includes('old text'), 'old content preserved');
});

test('prependEntry: no header -> entry lands on top', () => {
  const dir = tempDir('yoman-log-');
  fs.writeFileSync(path.join(dir, 'LOG.md'), 'plain text\n');
  const block = log.buildEntryBlock(entryParts({}));
  log.prependEntry({ logFile: 'LOG.md', block }, dir);
  const content = fs.readFileSync(path.join(dir, 'LOG.md'), 'utf8');
  assert.ok(content.startsWith('<!-- yoman: '), 'entry first');
  assert.ok(content.includes('plain text'), 'old content preserved');
});

test('prependEntry: missing file -> created', () => {
  const dir = tempDir('yoman-log-');
  const block = log.buildEntryBlock(entryParts({}));
  log.prependEntry({ logFile: 'LOG.md', block }, dir);
  assert.ok(fs.existsSync(path.join(dir, 'LOG.md')));
});

test('prependEntry: nested missing dirs -> created', () => {
  const dir = tempDir('yoman-log-');
  const block = log.buildEntryBlock(entryParts({}));
  log.prependEntry({ logFile: 'deep/nested/LOG.md', block }, dir);
  assert.ok(fs.existsSync(path.join(dir, 'deep', 'nested', 'LOG.md')));
});

test('prependEntry: heading uses plain dash and verbatim why', () => {
  const dir = tempDir('yoman-log-');
  const block = log.buildEntryBlock(entryParts({ title: 'my title', why: 'my exact why' }));
  log.prependEntry({ logFile: 'LOG.md', block }, dir);
  const content = fs.readFileSync(path.join(dir, 'LOG.md'), 'utf8');
  assert.ok(content.includes('## 2026-07-20 - my title'), 'plain-dash heading');
  assert.ok(content.includes('**Stated intent:** my exact why'), 'verbatim why');
});

// --- pending ---

test('pending: add/load/remove round-trip', () => {
  const dir = tempDir('yoman-pending-');
  const item = { title: 't', why: 'w', shaRange: { from: 'a', to: 'b' }, timestamp: '2026-07-20T00:00:00.000Z' };
  pending.addPending(item, dir);
  assert.strictEqual(pending.loadPending(dir).length, 1);
  pending.removePending(item.timestamp, dir);
  assert.strictEqual(pending.loadPending(dir).length, 0);
  assert.ok(!fs.existsSync(pending.pendingPath(dir)), 'empty queue file removed');
});

test('pending: load with no file -> empty array', () => {
  const dir = tempDir('yoman-pending-');
  assert.deepStrictEqual(pending.loadPending(dir), []);
});

// --- config ---

test('config: missing keys get defaults via merge', () => {
  const dir = tempDir('yoman-config-');
  config.writeConfig({ model: 'custom-model' }, dir);
  const cfg = config.loadConfig(dir);
  assert.strictEqual(cfg.model, 'custom-model');
  assert.strictEqual(cfg.nagThreshold, 5, 'missing key filled from defaults');
  assert.strictEqual(cfg.diffCharLimit, 20000);
  assert.strictEqual(cfg.preview, true, 'missing preview key filled from defaults');
});

test('config: requireApiKey throws without key, passes with', () => {
  const saved = process.env.GEMINI_API_KEY;
  try {
    delete process.env.GEMINI_API_KEY;
    assert.throws(() => config.requireApiKey(), /GEMINI_API_KEY not set/);
    process.env.GEMINI_API_KEY = 'x';
    config.requireApiKey();
  } finally {
    if (saved === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = saved;
  }
});

// --- date-from-timestamp contract (as used by processPendingItem) ---

test('pending item timestamp -> entry date via slice(0, 10)', () => {
  assert.strictEqual('2026-07-10T15:00:00.000Z'.slice(0, 10), '2026-07-10');
});

// --- git helpers ---

test('git: isAncestor and filteredDiff exclusions', () => {
  const repo = makeTempRepo();
  const first = commitFile(repo, 'code.js', 'real code\n', 'add code');
  commitFile(repo, '.env', 'SECRET=x\n', 'add env');
  commitFile(repo, 'MYLOG.md', 'log text\n', 'add log');
  const head = commitFile(repo, 'code.js', 'real code\nmore\n', 'more code');

  assert.strictEqual(git.isAncestor(first, head, repo.dir), true);
  assert.strictEqual(git.isAncestor(head, first, repo.dir), false);
  assert.strictEqual(git.isAncestor(head, head, repo.dir), true, 'same sha counts as ancestor');

  const { diff } = git.filteredDiff(first, head, 100000, repo.dir, 'MYLOG.md');
  assert.ok(!diff.includes('SECRET'), '.env excluded');
  assert.ok(!diff.includes('log text'), 'log file excluded');
  assert.ok(diff.includes('more'), 'normal code included');

  assert.strictEqual(git.commitCount(first, head, repo.dir), 3);
});

// --- log: block builder + latest-entry parsing (v0.3) ---

test('buildEntryBlock: assembles anchor, heading, intent, body', () => {
  const block = log.buildEntryBlock({
    fromSha: 'aaa', toSha: 'bbb', isoDate: '2026-07-20',
    title: 'my title', why: 'my why', modelBody: '**Summary:** s\n',
  });
  const lines = block.split('\n');
  assert.strictEqual(lines[0], '<!-- yoman: aaa..bbb | 2026-07-20 -->');
  assert.strictEqual(lines[1], '## 2026-07-20 - my title');
  assert.strictEqual(lines[2], '**Stated intent:** my why');
  assert.strictEqual(lines[3], '');
  assert.strictEqual(lines[4], '**Summary:** s');
});

test('readLatestEntry: parses topmost entry of a multi-entry log', () => {
  const dir = tempDir('yoman-parse-');
  const older = log.buildEntryBlock({ fromSha: '111', toSha: '222', isoDate: '2026-07-01', title: 'old', why: 'old why', modelBody: 'old body' });
  fs.writeFileSync(path.join(dir, 'LOG.md'), `# Log\n\n${older}\n`);
  log.prependEntry({ logFile: 'LOG.md', block: log.buildEntryBlock({ fromSha: '333', toSha: '444', isoDate: '2026-07-20', title: 'new', why: 'new why', modelBody: '**Summary:** newest' }) }, dir);
  const latest = log.readLatestEntry('LOG.md', dir);
  assert.strictEqual(latest.fromSha, '333');
  assert.strictEqual(latest.toSha, '444');
  assert.strictEqual(latest.isoDate, '2026-07-20');
  assert.strictEqual(latest.title, 'new');
  assert.strictEqual(latest.why, 'new why');
  assert.ok(latest.body.includes('**Summary:** newest'));
});

test('readLatestEntry: legacy em-dash heading parses too', () => {
  const dir = tempDir('yoman-parse-');
  const legacy = '<!-- yoman: aaa..bbb | 2026-07-19 -->\n## 2026-07-19 — legacy title\n**Stated intent:** legacy why\n\nbody text\n';
  fs.writeFileSync(path.join(dir, 'LOG.md'), `# Log\n\n${legacy}\n`);
  const latest = log.readLatestEntry('LOG.md', dir);
  assert.strictEqual(latest.title, 'legacy title');
  assert.strictEqual(latest.why, 'legacy why');
});

test('readLatestEntry: empty/absent log -> null', () => {
  const dir = tempDir('yoman-parse-');
  assert.strictEqual(log.readLatestEntry('LOG.md', dir), null);
  fs.writeFileSync(path.join(dir, 'LOG.md'), '# Log\n\nno anchors here\n');
  assert.strictEqual(log.readLatestEntry('LOG.md', dir), null);
});

test('replaceLatestEntry: only topmost block replaced', () => {
  const dir = tempDir('yoman-parse-');
  const older = log.buildEntryBlock({ fromSha: '111', toSha: '222', isoDate: '2026-07-01', title: 'old', why: 'old why', modelBody: 'old body' });
  const newer = log.buildEntryBlock({ fromSha: '333', toSha: '444', isoDate: '2026-07-20', title: 'new', why: 'new why', modelBody: 'new body' });
  fs.writeFileSync(path.join(dir, 'LOG.md'), `# Log\n\n${newer}\n${older}\n`);
  const amended = log.buildEntryBlock({ fromSha: '333', toSha: '444', isoDate: '2026-07-20', title: 'new', why: 'better why', modelBody: 'better body' });
  log.replaceLatestEntry({ logFile: 'LOG.md', newBlock: amended }, dir);
  const content = fs.readFileSync(path.join(dir, 'LOG.md'), 'utf8');
  assert.ok(content.includes('better why'), 'amended content in');
  assert.ok(!content.includes('new why'), 'old topmost content gone');
  assert.ok(content.includes('old why'), 'older entry untouched');
  assert.ok(content.startsWith('# Log\n'), 'header untouched');
  assert.ok(content.includes('better body\n\n<!-- yoman: 111..222'), 'blank-line separator preserved before next entry');
});

test('replaceLatestEntry: single-entry log (block at EOF)', () => {
  const dir = tempDir('yoman-parse-');
  const only = log.buildEntryBlock({ fromSha: '111', toSha: '222', isoDate: '2026-07-01', title: 'solo', why: 'solo why', modelBody: 'solo body' });
  fs.writeFileSync(path.join(dir, 'LOG.md'), `# Log\n\n${only}\n`);
  const amended = log.buildEntryBlock({ fromSha: '111', toSha: '222', isoDate: '2026-07-01', title: 'solo', why: 'better solo why', modelBody: 'better solo body' });
  log.replaceLatestEntry({ logFile: 'LOG.md', newBlock: amended }, dir);
  const content = fs.readFileSync(path.join(dir, 'LOG.md'), 'utf8');
  assert.ok(content.includes('better solo why'));
  assert.ok(!content.includes('**Stated intent:** solo why\n'), 'old why gone');
  assert.ok(!content.endsWith('\n\n\n'), 'no newline pileup at EOF');
});

// --- git.shaExists (v0.3) ---

test('shaExists: real sha true, garbage false', () => {
  const repo = makeTempRepo();
  const head = commitFile(repo, 'a.txt', 'x\n', 'c1');
  assert.strictEqual(git.shaExists(head, repo.dir), true);
  assert.strictEqual(git.shaExists('0000000000000000000000000000000000000000', repo.dir), false);
  assert.strictEqual(git.shaExists('not-a-sha', repo.dir), false);
});

runCleanups();
console.log(`smoke: ${passed} tests passed`);
