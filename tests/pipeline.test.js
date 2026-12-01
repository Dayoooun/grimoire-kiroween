// Integration tests for tasks 8.2 and 10.2: scaffold an app, build it, check output.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, cp, readFile, writeFile, rm, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { scaffold } from '../grimoire/new-app.js';
import { build } from '../grimoire/scripts/build.js';

const ROOT = resolve(import.meta.dirname, '..');

async function sandbox() {
  const root = await mkdtemp(join(tmpdir(), 'grimoire-'));
  await mkdir(join(root, 'grimoire'));
  await cp(join(ROOT, 'grimoire'), join(root, 'grimoire'), { recursive: true });
  return root;
}

test('new-app scaffolds every required file', async () => {
  const root = await sandbox();
  try {
    const dir = await scaffold('demo-radar', root);
    for (const f of ['index.html', 'app.config.js', 'rules.yaml', 'sources/example.js', 'data/opportunities.json']) {
      await readFile(join(dir, f));
    }
    const src = await import(join(dir, 'sources', 'example.js'));
    assert.equal(typeof src.fetch, 'function');
    await assert.rejects(scaffold('demo-radar', root), /already exists/);
    await assert.rejects(scaffold('Bad Name', root), /lowercase/);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('build: scaffolded app produces judged opportunities with generatedAt', async () => {
  const root = await sandbox();
  try {
    const dir = await scaffold('demo-radar', root);
    const out = await build(dir, { log: () => {} });
    const file = JSON.parse(await readFile(join(dir, 'data', 'opportunities.json'), 'utf8'));
    assert.ok(file.generatedAt);
    assert.equal(file.opportunities.length, 1);
    const o = file.opportunities[0];
    assert.equal(o.verdict, 'recommend', 'title contains profile topic "ai" -> boost 2 >= threshold 2');
    assert.deepEqual(o.fired.map((f) => f.id), ['topic-match']);
    assert.deepEqual(out.sources, [{ name: 'example', ok: true, count: 1 }]);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('build: a failing source is reported and the others continue', async () => {
  const root = await sandbox();
  try {
    const dir = await scaffold('demo-radar', root);
    await writeFile(join(dir, 'sources', 'broken.js'),
      "export const name='broken'; export async function fetch(){ throw new Error('host down'); }\n");
    const out = await build(dir, { log: () => {} });
    assert.equal(out.opportunities.length, 1);
    assert.deepEqual(out.sources.find((s) => s.name === 'broken'), { name: 'broken', ok: false, count: 0, error: 'host down' });
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('build: invalid rules.yaml fails the build', async () => {
  const root = await sandbox();
  try {
    const dir = await scaffold('demo-radar', root);
    await writeFile(join(dir, 'rules.yaml'), '- id: x\n  when: { field: title, op: teleport, value: a }\n  effect: boost\n  weight: 1\n  reason: r\n');
    await assert.rejects(build(dir, { log: () => {} }), /rules.yaml is invalid/);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('both shipped apps build from their saved fixtures', async () => {
  for (const app of ['app-grant-hunter', 'app-hackathon-radar']) {
    const names = await readdir(join(ROOT, app, 'sources')).catch(() => []);
    if (!names.length) continue; // app not created yet
    const out = await build(join(ROOT, app), { fixtures: true, write: false, log: () => {}, today: '2026-12-01' });
    assert.ok(out.opportunities.length > 0, `${app} has items`);
    assert.ok(out.sources.every((s) => s.ok), `${app} sources ok: ${JSON.stringify(out.sources)}`);
    assert.ok(out.opportunities.some((o) => o.verdict === 'recommend'), `${app} recommends something`);
    assert.ok(out.opportunities.some((o) => o.verdict === 'excluded'), `${app} excludes something`);
  }
});
