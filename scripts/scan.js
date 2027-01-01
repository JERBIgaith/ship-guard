#!/usr/bin/env node
'use strict';
// Usage: node scan.js [project folder]
// Read-only. Scans current files (not git history) and prints masked JSON.
const fs = require('fs');
const path = require('path');
const { scanText, isEnvFile } = require('./secrets');
const { git, splitNul, readText, walk } = require('./files');

const root = path.resolve(process.argv[2] || '.');
if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) {
  console.error(`Not a folder: ${root}`);
  process.exit(2);
}

let tracked = null;
try { tracked = new Set(splitNul(git(root, ['ls-files', '-z']))); } catch { /* not a git project */ }

const findings = [];
const skipped = [];
const files = walk(root, skipped);
for (const file of files) {
  const inGit = tracked ? tracked.has(file) : null;
  if (isEnvFile(file)) {
    // Secrets belong in .env, so its contents are not findings. Its being tracked is.
    if (inGit) findings.push({ file, line: null, type: '.env file tracked by git', severity: 'critical', preview: null, trackedByGit: true });
    continue;
  }
  const { text, skipped: reason } = readText(path.join(root, file));
  if (reason) {
    if (reason !== 'binary') skipped.push({ file, reason });
    continue;
  }
  for (const f of scanText(text, file)) findings.push({ ...f, trackedByGit: inGit });
}

const order = { critical: 0, high: 1, medium: 2 };
findings.sort((a, b) => order[a.severity] - order[b.severity]);
console.log(JSON.stringify({
  root, isGitProject: tracked !== null, filesFound: files.length, gitHistoryScanned: false, findings, skipped,
}, null, 2));
