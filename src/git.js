const { execFileSync } = require('child_process');

const EXCLUDED_PATTERNS = [
  '.env',
  '.env.*',
  '*.pem',
  '*.key',
  '*credentials*',
  '*secret*',
  'package-lock.json',
  'yarn.lock',
  'pnpm-lock.yaml',
  '.yoman/**',
];

function git(args, cwd) {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    maxBuffer: 1024 * 1024 * 50,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

function currentHead(cwd = process.cwd()) {
  return git(['rev-parse', 'HEAD'], cwd).trim();
}

// true if sha resolves to a commit in this repo
function shaExists(sha, cwd = process.cwd()) {
  try {
    git(['cat-file', '-e', `${sha}^{commit}`], cwd);
    return true;
  } catch (err) {
    return false;
  }
}

// true if maybeAncestor is an ancestor of sha (or the same commit)
function isAncestor(maybeAncestor, sha, cwd = process.cwd()) {
  try {
    git(['merge-base', '--is-ancestor', maybeAncestor, sha], cwd);
    return true;
  } catch (err) {
    return false;
  }
}

function commitCount(fromSha, toSha, cwd = process.cwd()) {
  const out = git(['rev-list', `${fromSha}..${toSha}`], cwd).trim();
  return out ? out.split('\n').length : 0;
}

function commitSubjects(fromSha, toSha, cwd = process.cwd()) {
  const out = git(['log', '--format=%s', `${fromSha}..${toSha}`], cwd).trim();
  return out ? out.split('\n') : [];
}

function commitOneliners(fromSha, toSha, cwd = process.cwd()) {
  const out = git(['log', '--format=%h %s', `${fromSha}..${toSha}`], cwd).trim();
  return out ? out.split('\n') : [];
}

function filteredDiff(fromSha, toSha, charLimit, cwd = process.cwd(), logFile) {
  const patterns = logFile ? [...EXCLUDED_PATTERNS, logFile] : EXCLUDED_PATTERNS;
  const excludeArgs = patterns.map((p) => `:(exclude)${p}`);
  const raw = git(['diff', fromSha, toSha, '--', '.', ...excludeArgs], cwd);
  if (raw.length <= charLimit) {
    return { diff: raw, truncated: false };
  }
  const truncated = raw.slice(0, charLimit);
  const lastHunk = truncated.lastIndexOf('\ndiff --git ');
  const cut = lastHunk > 0 ? truncated.slice(0, lastHunk) : truncated;
  return {
    diff: `${cut}\n\n[... diff truncated at ${charLimit} chars ...]\n`,
    truncated: true,
  };
}

module.exports = {
  currentHead,
  isAncestor,
  shaExists,
  commitCount,
  commitSubjects,
  commitOneliners,
  filteredDiff,
};
