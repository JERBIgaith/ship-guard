'use strict';
// Shared secret detection. Never returns a full secret: every match is masked.
// Repeats in these patterns are bounded so that a crafted line cannot stall the scan.

const PLACEHOLDER = /example|your[_-]|xxxx|change[_-]?me|placeholder|dummy|redacted|^<.*>$|\$\{|\{\{|process\.env|os\.environ/i;

const RULES = [
  { id: 'Anthropic API key', severity: 'critical', re: /\bsk-ant-[A-Za-z0-9_-]{20,}/g },
  { id: 'OpenAI API key', severity: 'critical', re: /\bsk-(?!ant-)(?:proj-|svcacct-|admin-)?[A-Za-z0-9_-]{32,}/g },
  { id: 'Stripe live secret key', severity: 'critical', re: /\b[sr]k_live_[A-Za-z0-9]{16,}/g },
  { id: 'Stripe webhook secret', severity: 'high', re: /\bwhsec_[A-Za-z0-9+/=]{24,}/g },
  { id: 'AWS access key ID', severity: 'critical', re: /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g },
  { id: 'GitHub token', severity: 'critical', re: /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{50,})/g },
  { id: 'Slack token', severity: 'critical', re: /\bxox[baprs]-[A-Za-z0-9-]{20,}/g },
  { id: 'Supabase secret key', severity: 'critical', re: /\bsb_secret_[A-Za-z0-9_-]{16,}/g },
  { id: 'Google API key (may be a public Firebase key; check its restrictions)', severity: 'medium', re: /\bAIza[A-Za-z0-9_-]{35}/g },
  { id: 'Private key', severity: 'critical', re: /-----BEGIN (?:[A-Z]{1,20} ){0,4}PRIVATE KEY(?: BLOCK)?-----/g },
  {
    id: 'Supabase service_role key', severity: 'critical',
    re: /\beyJ[A-Za-z0-9_-]{1,1000}\.(eyJ[A-Za-z0-9_-]{1,4000})\.[A-Za-z0-9_-]+/g,
    accept: (m) => {
      try { return JSON.parse(Buffer.from(m[1], 'base64url').toString()).role === 'service_role'; }
      catch { return false; }
    },
  },
  {
    id: 'Database URL containing a password', severity: 'critical',
    re: /\b(?:postgres(?:ql)?|mysql|mariadb|mongodb(?:\+srv)?|rediss?):\/\/[^\s:@/"'`]{0,128}:([^\s@"'`]{1,256})@([^\s/:"'`?]{1,255})/gi,
    value: (m) => m[1],
    accept: (m) => !/^(localhost|127\.0\.0\.1|db|postgres|mysql|redis|mongo)$/i.test(m[2]) && !/^(password|pass)$/i.test(m[1]),
  },
  {
    id: 'Secret exposed to the browser by its public prefix', severity: 'high',
    re: /\b(?:NEXT_PUBLIC|VITE|EXPO_PUBLIC|REACT_APP|PUBLIC)_[A-Z0-9_]{0,80}(?:SECRET|SERVICE_ROLE|PRIVATE_KEY)[A-Z0-9_]{0,80}/g,
    plain: true,
  },
  {
    id: 'Possible hard-coded secret', severity: 'medium',
    re: /(?:api[_-]?key|secret|passwd|password|access[_-]?token|auth[_-]?token|private[_-]?key)["']?\s*[:=]\s*["'`]([^"'`\s]{12,})["'`]/gi,
    value: (m) => m[1],
    accept: (m) => entropy(m[1]) >= 3.3,
  },
];

function entropy(text) {
  const counts = {};
  for (const c of text) counts[c] = (counts[c] || 0) + 1;
  return Object.values(counts).reduce((sum, n) => sum - (n / text.length) * Math.log2(n / text.length), 0);
}

function mask(value) {
  return value.length <= 12 ? '****' : `${value.slice(0, 4)}…(${value.length} characters)`;
}

function scanLine(line, file, number) {
  if (line.includes('ship-guard:allow')) return [];
  const found = [];
  const taken = [];
  for (const rule of RULES) {
    for (const m of line.matchAll(rule.re)) {
      const value = rule.value ? rule.value(m) : m[0];
      if (!rule.plain && PLACEHOLDER.test(value)) continue;
      if (rule.accept && !rule.accept(m)) continue;
      const start = m.index, end = m.index + m[0].length;
      if (taken.some(([a, b]) => start < b && end > a)) continue; // a more specific rule got it
      taken.push([start, end]);
      found.push({ file, line: number, type: rule.id, severity: rule.severity, preview: rule.plain ? m[0] : mask(value) });
    }
  }
  return found;
}

function scanText(text, file) {
  return text.split(/\r?\n/).flatMap((line, i) => scanLine(line, file, i + 1));
}

function isEnvFile(file) {
  const base = file.split(/[\\/]/).pop();
  return /^\.env(\..+)?$/i.test(base) && !/\.(example|sample|template|dist)$/i.test(base);
}

module.exports = { scanLine, scanText, isEnvFile };
