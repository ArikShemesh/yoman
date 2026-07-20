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

function entryArgs(overrides) {
  return {
    logFile: 'LOG.md',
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
  log.prependEntry(entryArgs({}), dir);
  const content = fs.readFileSync(path.join(dir, 'LOG.md'), 'utf8');
  assert.ok(content.startsWith('# My Log\n\n<!-- yoman: aaaaaaa..bbbbbbb | 2026-07-20 -->'), 'header kept on top');
  assert.ok(content.includes('old text'), 'old content preserved');
});

test('prependEntry: no header -> entry lands on top', () => {
  const dir = tempDir('yoman-log-');
  fs.writeFileSync(path.join(dir, 'LOG.md'), 'plain text\n');
  log.prependEntry(entryArgs({}), dir);
  const content = fs.readFileSync(path.join(dir, 'LOG.md'), 'utf8');
  assert.ok(content.startsWith('<!-- yoman: '), 'entry first');
  assert.ok(content.includes('plain text'), 'old content preserved');
});

test('prependEntry: missing file -> created', () => {
  const dir = tempDir('yoman-log-');
  log.prependEntry(entryArgs({}), dir);
  assert.ok(fs.existsSync(path.join(dir, 'LOG.md')));
});

test('prependEntry: nested missing dirs -> created', () => {
  const dir = tempDir('yoman-log-');
  log.prependEntry(entryArgs({ logFile: 'deep/nested/LOG.md' }), dir);
  assert.ok(fs.existsSync(path.join(dir, 'deep', 'nested', 'LOG.md')));
});

test('prependEntry: heading uses plain dash and verbatim why', () => {
  const dir = tempDir('yoman-log-');
  log.prependEntry(entryArgs({ title: 'my title', why: 'my exact why' }), dir);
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

runCleanups();
console.log(`smoke: ${passed} tests passed`);
