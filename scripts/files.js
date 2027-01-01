'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const MAX_BYTES = 1024 * 1024;
const SKIP_DIRS = new Set(['.git', 'node_modules', 'vendor', '.venv', 'venv', '__pycache__']);

// Windows can pick up a git.exe from the project folder, so find Git on PATH ourselves.
function findGit() {
  const name = process.platform === 'win32' ? 'git.exe' : 'git';
  for (const dir of (process.env.PATH || '').split(path.delimiter)) {
    if (!path.isAbsolute(dir)) continue;
    const file = path.join(dir, name);
    try { fs.accessSync(file, fs.constants.X_OK); if (fs.statSync(file).isFile()) return file; } catch { /* keep looking */ }
  }
  throw new Error('Git not found');
}

function run(cwd, args, config) {
  const env = { ...process.env, GIT_OPTIONAL_LOCKS: '0', GIT_NO_LAZY_FETCH: '1', GIT_CONFIG_COUNT: String(config.length) };
  config.forEach(([key, value], i) => { env[`GIT_CONFIG_KEY_${i}`] = key; env[`GIT_CONFIG_VALUE_${i}`] = value; });
  return execFileSync(findGit(), args, {
    cwd, env, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true,
  });
}

// A project's own Git settings can name programs for Git to launch. The project may be
// untrusted, so switch those off: file monitor, hooks and content filters.
// Callers of `git diff` must also pass SAFE_DIFF.
const SAFE = [['core.quotepath', 'off'], ['core.fsmonitor', 'false'], ['core.hooksPath', '/dev/null']];
const SAFE_DIFF = ['--no-ext-diff', '--no-textconv', '--ignore-submodules=all'];

function git(cwd, args) {
  let filters = [];
  try { filters = splitNul(run(cwd, ['config', '-z', '--name-only', '--get-regexp', '^filter\\.'], SAFE)); } catch { /* none set */ }
  const off = filters.flatMap((key) => {
    if (/\.(clean|smudge|process)$/i.test(key)) return [[key, '']];
    return /\.required$/i.test(key) ? [[key, 'false']] : [];
  });
  return run(cwd, args, [...SAFE, ...off]);
}

const splitNul = (out) => out.split('\0').filter(Boolean);

// Returns { text } or { skipped: reason }.
function readText(file) {
  let stat;
  try { stat = fs.lstatSync(file); } catch { return { skipped: 'missing' }; }
  if (!stat.isFile()) return { skipped: 'not a regular file' };
  if (stat.size > MAX_BYTES) return { skipped: 'larger than 1 MB' };
  try {
    const data = fs.readFileSync(file);
    return data.includes(0) ? { skipped: 'binary' } : { text: data.toString('utf8') };
  } catch { return { skipped: 'unreadable' }; }
}

function walk(root, skipped, dir = '') {
  let entries;
  try { entries = fs.readdirSync(path.join(root, dir), { withFileTypes: true }); }
  catch { skipped.push({ file: dir || '.', reason: 'unreadable folder' }); return []; }
  return entries.flatMap((e) => {
    const rel = path.posix.join(dir, e.name);
    if (e.isDirectory()) {
      if (!SKIP_DIRS.has(e.name)) return walk(root, skipped, rel);
      if (e.name !== '.git') skipped.push({ file: rel, reason: 'third-party folder' });
      return [];
    }
    return e.isFile() ? [rel] : [];
  });
}

module.exports = { git, splitNul, readText, walk, SAFE_DIFF };
