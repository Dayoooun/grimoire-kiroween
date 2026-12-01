#!/usr/bin/env node
// Grimoire build pipeline: sources -> normalize -> judge -> data/opportunities.json
// Usage: node grimoire/scripts/build.js <app-dir> [--fixtures]
//   --fixtures  sources read their saved fixture files instead of the network
//               (used by tests and offline demos).
import { readFile, readdir, writeFile, mkdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { normalize } from '../core/model.js';
import { parseRules } from '../core/rules.js';
import { judge } from '../core/judge.js';

/**
 * Run the pipeline for one app directory.
 * @param {string} appDir
 * @param {{fixtures?: boolean, today?: string, write?: boolean, log?: (msg: string) => void}} [opts]
 * @returns {Promise<{generatedAt: string, app: string, sources: object[], opportunities: object[]}>}
 */
export async function build(appDir, opts = {}) {
  const log = opts.log ?? ((m) => console.log(m));
  const dir = resolve(appDir);
  const today = opts.today ?? new Date().toISOString().slice(0, 10);

  const config = (await import(pathToFileURL(join(dir, 'app.config.js')).href)).default;
  const rulesText = await readFile(join(dir, 'rules.yaml'), 'utf8');
  const { rules, errors } = parseRules(rulesText);
  if (errors.length) {
    throw new Error(`rules.yaml is invalid:\n  ${errors.join('\n  ')}`);
  }

  const sourceFiles = (await readdir(join(dir, 'sources'))).filter((f) => f.endsWith('.js')).sort();
  const sourceReport = [];
  const seen = new Map();
  for (const file of sourceFiles) {
    const mod = await import(pathToFileURL(join(dir, 'sources', file)).href);
    const name = mod.name ?? file.replace(/\.js$/, '');
    try {
      const raws = await mod.fetch({ fixtures: !!opts.fixtures, dir: join(dir, 'sources') });
      let added = 0;
      for (const raw of raws) {
        const item = normalize(raw, mod.defaults ?? { source: name });
        if (!seen.has(item.id)) { seen.set(item.id, item); added++; }
      }
      sourceReport.push({ name, ok: true, count: added });
      log(`  ✓ ${name}: ${added} items`);
    } catch (err) {
      sourceReport.push({ name, ok: false, count: 0, error: String(err?.message ?? err) });
      log(`  ✗ ${name}: ${err?.message ?? err}`);
    }
  }

  const profile = config.defaultProfile ?? {};
  const opportunities = [...seen.values()].map((item) => ({
    ...item,
    ...judge(item, rules, profile, today),
  }));

  const out = {
    generatedAt: new Date().toISOString(),
    app: config.name,
    today,
    sources: sourceReport,
    opportunities,
  };
  if (opts.write !== false) {
    await mkdir(join(dir, 'data'), { recursive: true });
    await writeFile(join(dir, 'data', 'opportunities.json'), JSON.stringify(out, null, 2) + '\n');
  }
  const counts = opportunities.reduce((a, o) => ((a[o.verdict] = (a[o.verdict] ?? 0) + 1), a), {});
  log(`  → ${opportunities.length} opportunities ${JSON.stringify(counts)}`);
  return out;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [appDir, ...flags] = process.argv.slice(2);
  if (!appDir) {
    console.error('usage: node grimoire/scripts/build.js <app-dir> [--fixtures]');
    process.exit(2);
  }
  console.log(`Building ${appDir}`);
  build(appDir, { fixtures: flags.includes('--fixtures') }).catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
}
