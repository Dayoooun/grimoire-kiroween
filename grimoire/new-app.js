#!/usr/bin/env node
// Scaffold a new Grimoire app next to the template.
// Usage: node grimoire/new-app.js <name>   ->   creates app-<name>/
import { mkdir, writeFile, copyFile, access } from 'node:fs/promises';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));

/**
 * @param {string} name  lowercase letters, digits and dashes
 * @param {string} [root] repository root (default: parent of grimoire/)
 * @returns {Promise<string>} created directory
 */
export async function scaffold(name, root = resolve(HERE, '..')) {
  if (!/^[a-z][a-z0-9-]{1,40}$/.test(name ?? '')) {
    throw new Error('app name must be lowercase letters, digits or dashes (e.g. "grant-hunter")');
  }
  const dir = join(root, `app-${name}`);
  try { await access(dir); throw new Error(`${dir} already exists`); } catch (e) { if (e.code !== 'ENOENT') throw e; }

  await mkdir(join(dir, 'sources'), { recursive: true });
  await mkdir(join(dir, 'data'), { recursive: true });
  await copyFile(join(HERE, 'ui', 'index.html'), join(dir, 'index.html'));

  await writeFile(join(dir, 'app.config.js'), `export default {
  name: '${name}',
  title: '${name}',
  tagline: 'Describe who this radar is for.',
  lang: 'en',
  theme: { accent: '#a78bfa', 'accent-2': '#f97316' },
  profileFields: [
    { key: 'topic', label: 'Topic you care about', type: 'text' },
    { key: 'threshold', label: 'Score needed to recommend', type: 'number' },
  ],
  defaultProfile: { topic: 'ai', threshold: 2 },
};
`);

  await writeFile(join(dir, 'rules.yaml'), `# Rules are checked top to bottom. exclude beats everything; boost adds weight.
- id: closed
  when: { field: deadline, op: before_days, value: 0 }
  effect: exclude
  weight: 0
  reason: The deadline has passed.
- id: topic-match
  when: { field: title, op: contains, value: \${profile.topic} }
  effect: boost
  weight: 2
  reason: The title mentions your topic.
`);

  await writeFile(join(dir, 'sources', 'example.js'), `// A source exports name, defaults and fetch({fixtures, dir}) -> raw items.
export const name = 'example';
export const defaults = { source: 'example', deadlineZone: 'UTC' };

export async function fetch() {
  return [
    { id: 'example-1', title: 'Example AI grant', url: 'https://example.org/1', org: 'Example Org',
      tags: ['ai'], deadline: new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10) },
  ];
}
`);
  await writeFile(join(dir, 'data', 'opportunities.json'), JSON.stringify({ generatedAt: new Date(0).toISOString(), opportunities: [] }) + '\n');
  return dir;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const name = process.argv[2];
  scaffold(name).then((dir) => {
    console.log(`Created ${dir}
Next:
  1. edit app.config.js (title, profile fields, theme)
  2. write sources/<your-source>.js
  3. write rules.yaml
  4. node grimoire/scripts/build.js app-${name}
  5. open app-${name}/index.html through any static server`);
  }).catch((e) => { console.error(e.message); process.exit(1); });
}
