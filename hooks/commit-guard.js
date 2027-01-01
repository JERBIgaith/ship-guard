#!/usr/bin/env node
'use strict';
// PreToolUse hook: when Claude runs `git commit`, look for secrets in what would be
// committed and ask the user before continuing. It never blocks outright.
const path = require('path');
const { scanLine, scanText, isEnvFile } = require('../scripts/secrets');
const { git, splitNul, readText, SAFE_DIFF } = require('../scripts/files');

// Each character can match in only one way, which keeps crafted commands from stalling the hook.
const ARG = `(?:"[^"]*"|'[^']*'|[^\\s;&|"'])+`;
const COMMIT = new RegExp(`\\bgit(?:\\.exe)?((?:\\s+(?:-[cC]\\s+${ARG}|(?!-[cC]\\s)-{1,2}\\w[\\w-]*(?:=${ARG})?))*)\\s+commit\\b([^;&|\\n]*)`, 'i');
const unquote = (s) => s.replace(/"([^"]*)"|'([^']*)'/g, '$1$2');
// File names come from the project. Strip characters that could forge extra lines in the prompt.
const clean = (s) => s.replace(/[\u0000-\u001f\u007f-\u009f\u2028-\u202e\u2066-\u2069]/g, '?').slice(0, 200);

function toNative(p) {
  return process.platform === 'win32' ? p.replace(/^\/([a-zA-Z])(?=\/|$)/, '$1:/') : p;
}

// Works out which folder the commit runs in, and whether it also stages files.
function parseCommit(command, cwd) {
  const m = COMMIT.exec(command);
  if (!m) return null;
  const before = command.slice(0, m.index);
  let dir = cwd;
  for (const c of before.matchAll(new RegExp(`(?:^|[;&|\\n(])\\s*(?:cd|pushd|Set-Location)\\s+(?:-(?:Literal)?Path\\s+)?(${ARG})`, 'gi'))) {
    dir = path.resolve(dir, toNative(unquote(c[1])));
  }
  for (const c of m[1].matchAll(new RegExp(`-C\\s+(${ARG})`, 'g'))) {
    dir = path.resolve(dir, toNative(unquote(c[1])));
  }
  const stagesMore = /\bgit(?:\.exe)?\b[^;&|\n]*\s(?:add|stage)\b/i.test(before) || /\s(?:-[a-zA-Z]*a[a-zA-Z]*|--all)(?=\s|$)/.test(m[2]);
  return { dir, stagesMore };
}

// Scans only added lines, so removing a secret never triggers the warning.
function scanDiff(diff) {
  const found = [];
  let file = '', line = 0, oldLeft = 0, newLeft = 0;
  for (const row of diff.split('\n')) {
    if (oldLeft > 0 || newLeft > 0) {
      if (row[0] === '+') { found.push(...scanLine(row.slice(1), file, line++)); newLeft--; }
      else if (row[0] === '-') oldLeft--;
      continue;
    }
    const hunk = /^@@ -\d+(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(row);
    if (hunk) {
      oldLeft = Number(hunk[1] ?? 1); line = Number(hunk[2]); newLeft = Number(hunk[3] ?? 1);
    } else if (row.startsWith('+++ b/')) file = row.slice(6).replace(/\t$/, '');
  }
  return found;
}

function inspect(dir, stagesMore) {
  const root = git(dir, ['rev-parse', '--show-toplevel']).trim();
  const findings = [];
  const envFile = (file) => findings.push({ file, line: null, type: '.env file', preview: null });
  for (const scope of stagesMore ? [['--cached'], []] : [['--cached']]) {
    splitNul(git(root, ['diff', ...scope, ...SAFE_DIFF, '--name-only', '-z', '--diff-filter=d'])).filter(isEnvFile).forEach(envFile);
    findings.push(...scanDiff(git(root, ['diff', ...scope, '-U0', '--no-color', ...SAFE_DIFF, '--src-prefix=a/', '--dst-prefix=b/'])));
  }
  if (stagesMore) {
    for (const file of splitNul(git(root, ['ls-files', '--others', '--exclude-standard', '-z']))) {
      if (isEnvFile(file)) { envFile(file); continue; }
      const { text } = readText(path.join(root, file));
      if (text) findings.push(...scanText(text, file));
    }
  }
  const seen = new Set();
  return findings.filter((f) => {
    const key = `${f.file}:${f.line}:${f.type}`;
    return !seen.has(key) && seen.add(key);
  });
}

function main(raw) {
  let input;
  try { input = JSON.parse(raw); } catch { return; }
  const commit = parseCommit(String(input.tool_input?.command || ''), input.cwd || process.cwd());
  if (!commit) return;
  let findings;
  try { findings = inspect(commit.dir, commit.stagesMore); }
  catch {
    console.log(JSON.stringify({ systemMessage: 'Ship Guard could not check this commit for secrets.' }));
    return;
  }
  if (!findings.length) return;
  const list = findings.slice(0, 8).map((f) => `- ${clean(f.file)}${f.line ? `:${f.line}` : ''}: ${f.type}${f.preview ? ` (${f.preview})` : ''}`);
  if (findings.length > 8) list.push(`- and ${findings.length - 8} more`);
  console.log(JSON.stringify({
    hookSpecificOutput: {
      hookEventName: 'PreToolUse',
      permissionDecision: 'ask',
      permissionDecisionReason: `Ship Guard: this commit may include secrets.\n${list.join('\n')}\nIf these are real, cancel, move them to an ignored .env file, and replace any key that was already shared.`,
    },
  }));
}

if (require.main === module) {
  let raw = '';
  process.stdin.setEncoding('utf8').on('data', (d) => { raw += d; }).on('end', () => main(raw));
}
module.exports = { parseCommit, scanDiff };
