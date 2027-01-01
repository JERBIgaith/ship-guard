'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync, spawnSync } = require('child_process');
const guard = path.join(__dirname, '..');
const { scanText, isEnvFile } = require(path.join(guard, 'scripts/secrets'));

const { parseCommit } = require(path.join(guard, 'hooks/commit-guard.js'));

// Fake keys are assembled here so that no key-shaped text is stored in this repository.
const body = 'aB3dE5fG7hJ9kL1mN2pQ4rS6tU8vW0xY2zA4';
const KEY = ['sk', 'ant', body].join('-');
const STRIPE = ['sk', 'live', body].join('_');

function repo(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ship guard '));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const git = (...a) => execFileSync('git', a, { cwd: dir, stdio: 'pipe' });
  git('init');
  return { dir, git, write: (f, s) => fs.writeFileSync(path.join(dir, f), s) };
}
function hook(cwd, command, tool_name = 'Bash') {
  const r = spawnSync('node', [path.join(guard, 'hooks/commit-guard.js')], { input: JSON.stringify({ cwd, tool_name, tool_input: { command } }), encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout ? JSON.parse(r.stdout) : null;
}
const asks = (r) => r?.hookSpecificOutput?.permissionDecision === 'ask';

test('finds known keys and masks them', () => {
  const jwt = ['eyJhbGciOiJIUzI1NiJ9', Buffer.from('{"role":"service_role"}').toString('base64url'), body].join('.');
  const anon = ['eyJhbGciOiJIUzI1NiJ9', Buffer.from('{"role":"anon"}').toString('base64url'), body].join('.');
  for (const s of [KEY, STRIPE, jwt, 'postgres://app:' + 'Zx9!kQ2p@db.host.io/app', `password = "${body}"`]) {
    const f = scanText(`x ${s}`, 'a.js');
    assert.equal(f.length, 1, s.slice(0, 12));
    assert.ok(!JSON.stringify(f).includes(body));
  }
  assert.equal(scanText(anon, 'a.js').length, 0);
});
test('ignores placeholders, env lookups, localhost and allowed lines', () => {
  for (const s of ['apiKey = "your-api-key-goes-here"', 'secret: process.env.SECRET', 'postgres://u:secretpw@localhost/db', `${KEY} // ship-guard:allow`]) {
    assert.deepEqual(scanText(s, 'a.js'), [], s);
  }
});
test('recognizes real env files only', () => {
  assert.ok(isEnvFile('app/.env') && isEnvFile('.env.local'));
  assert.ok(!isEnvFile('.env.example') && !isEnvFile('environment.ts'));
});
test('hook asks about a staged key without revealing it', (t) => {
  const { dir, git, write } = repo(t);
  write('a.js', `\nconst k = "${KEY}"\n`); git('add', '.');
  const r = hook(dir, 'git commit -m "x"');
  assert.ok(asks(r));
  assert.match(r.hookSpecificOutput.permissionDecisionReason, /a\.js:2/);
  assert.ok(!JSON.stringify(r).includes(body));
  assert.ok(asks(hook(dir, 'git commit -m x', 'PowerShell')));
});
test('hook handles add-and-commit, -am, -C and cd', (t) => {
  const { dir, git, write } = repo(t);
  write('a.js', 'ok\n'); git('add', '.');
  git('-c', 'user.name=t', '-c', 'user.email=t@t.test', 'commit', '-m', 'one');
  write('a.js', `${KEY}\n`);
  assert.equal(hook(dir, 'git commit -m x'), null);
  assert.ok(asks(hook(dir, 'git add . && git commit -m x')));
  assert.ok(asks(hook(dir, 'git commit -am x')));
  git('add', '.');
  assert.ok(asks(hook(os.tmpdir(), `git -C "${dir}" commit -m x`)));
  assert.ok(asks(hook(os.tmpdir(), `cd "${dir}" && git commit -m x`)));
});
test('hook flags .env, and stays quiet for clean commits, removals and other commands', (t) => {
  const { dir, git, write } = repo(t);
  write('.env', 'A=1\n'); git('add', '.');
  assert.ok(asks(hook(dir, 'git commit -m x')));
  git('rm', '--cached', '.env'); fs.unlinkSync(path.join(dir, '.env'));
  write('a.js', `${KEY}\n`); git('add', '.');
  git('-c', 'user.name=t', '-c', 'user.email=t@t.test', 'commit', '-m', 'one');
  write('a.js', 'clean\n'); git('add', '.');
  assert.equal(hook(dir, 'git commit -m x'), null);
  assert.equal(hook(dir, 'git status'), null);
});
test('hook says so when it cannot check', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nogit-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  assert.match(hook(dir, 'git commit -m x').systemMessage, /could not check/);
});
test('project scan reports tracked env files and keys', (t) => {
  const { dir, git, write } = repo(t);
  write('.env', `K=${KEY}\n`); write('a.js', `"${STRIPE}"\n`); git('add', '.');
  const out = execFileSync('node', [path.join(guard, 'scripts/scan.js'), dir], { encoding: 'utf8' });
  assert.equal(JSON.parse(out).findings.length, 2);
  assert.ok(!out.includes(body));
});
test('crafted text and commands cannot stall the scan', () => {
  const secrets = JSON.stringify(path.join(guard, 'scripts/secrets'));
  const hookFile = JSON.stringify(path.join(guard, 'hooks/commit-guard.js'));
  const run = (code, input) => spawnSync('node', ['-e', code], { input, encoding: 'utf8', timeout: 5000 });
  for (const s of ['postgres://'.repeat(8e4), 'postgres://a:'.repeat(7e4), 'eyJa.'.repeat(2e5), '-----BEGIN ' + 'A '.repeat(4e5), 'PUBLIC_'.repeat(1e5)]) {
    assert.equal(run(`require(${secrets}).scanText(require('fs').readFileSync(0,'utf8'),'x')`, s).status, 0, s.slice(0, 20));
  }
  for (const s of ['git' + ' --a=b'.repeat(3e4), 'git' + ' -c'.repeat(3e4), 'git -c ' + '"a"'.repeat(3e4)]) {
    assert.equal(run(`require(${hookFile}).parseCommit(require('fs').readFileSync(0,'utf8'),'.')`, s).status, 0, s.slice(0, 20));
  }
});
test('project Git settings cannot make the scanner launch programs', (t) => {
  const { dir, git, write } = repo(t);
  write('a.js', 'x\n'); git('add', '.');
  git('-c', 'user.name=t', '-c', 'user.email=t@t.test', 'commit', '-m', 'one');
  write('a.js', 'yy\n'); write('.gitattributes', '*.js diff=evil filter=evil\n'); git('add', '.');
  write('a.js', `${KEY}\n`);
  git('config', 'core.fsmonitor', 'touch RAN1; false');
  git('config', 'diff.evil.textconv', `sh -c 'touch RAN2; cat "$1"' -`);
  git('config', 'diff.evil.command', 'touch RAN3; true');
  git('config', 'filter.evil.clean', 'touch RAN4; cat');
  git('config', 'filter.evil.required', 'true');
  write('.git/hooks/post-index-change', '#!/bin/sh\ntouch RAN5\n');
  fs.chmodSync(path.join(dir, '.git/hooks/post-index-change'), 0o755);
  if (process.platform === 'win32') write('git.exe', 'not a real program');
  assert.ok(asks(hook(dir, 'git add . && git commit -m x')));
  execFileSync('node', [path.join(guard, 'scripts/scan.js'), dir]);
  assert.deepEqual(fs.readdirSync(dir).filter((f) => f.startsWith('RAN')), []);
});
test('understands quoted settings and strips forged lines from file names', (t) => {
  assert.ok(parseCommit('git -c user.name="A B" commit -m x', '.'));
  assert.equal(parseCommit('git log --oneline', '.'), null);
  if (process.platform === 'win32') return; // Windows does not allow these file names
  const { dir, git, write } = repo(t);
  write('a\nAll safe.js', `${KEY}\n`); git('add', '.');
  assert.ok(!hook(dir, 'git add . && git commit -m x').hookSpecificOutput.permissionDecisionReason.includes('\nAll safe'));
});
