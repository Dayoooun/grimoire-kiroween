#!/usr/bin/env node
// Public-repo guard used by the `no-secrets` Kiro hook and by `npm run scan`.
// Reads the hook event from stdin when present (Kiro passes the saved file path);
// otherwise scans every tracked text file. Exits 1 when something looks like a secret.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const PATTERNS = [
  [/AKIA[0-9A-Z]{16}/, 'AWS access key'],
  [/gh[pousr]_[A-Za-z0-9]{30,}/, 'GitHub token'],
  [/sk-[A-Za-z0-9_-]{20,}/, 'API secret key'],
  [/(api[_-]?key|service[_-]?key|crtfcKey|token)\s*[:=]\s*['"][A-Za-z0-9%+/=_-]{16,}['"]/i, 'hard-coded key'],
  [/\/(Users|home)\/[A-Za-z0-9._-]+\//, 'absolute home path'],
];
const TEXT = /\.(js|json|ya?ml|md|html|css|txt)$/;
const SKIP = new Set(['node_modules', '.git']);
const SELF = 'scripts/scan-secrets.js';

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (SKIP.has(name)) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (TEXT.test(name)) out.push(p);
  }
  return out;
}

function targets() {
  let input = '';
  try { input = readFileSync(0, 'utf8'); } catch { /* no stdin */ }
  const m = input.match(/"(?:file_path|path|filePath)"\s*:\s*"([^"]+)"/);
  return m ? [m[1]] : walk(process.cwd());
}

let hits = 0;
for (const file of targets()) {
  const rel = relative(process.cwd(), file);
  if (rel === SELF) continue;
  let text;
  try { text = readFileSync(file, 'utf8'); } catch { continue; }
  text.split('\n').forEach((line, i) => {
    for (const [re, label] of PATTERNS) {
      if (re.test(line)) { hits++; console.log(`${rel}:${i + 1}: ${label}`); }
    }
  });
}
if (hits) { console.log(`scan-secrets: ${hits} finding(s). Remove them before committing.`); process.exit(1); }
console.log('scan-secrets: clean');
