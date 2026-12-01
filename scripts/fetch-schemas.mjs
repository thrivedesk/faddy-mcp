#!/usr/bin/env node
// Downloads the published JSON schemas the manifests here are checked against into schemas/ (so the check runs offline).
//
//   node scripts/fetch-schemas.mjs           refresh schemas/
//   node scripts/fetch-schemas.mjs --check   fail if a published schema differs from the copy in schemas/
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { setDefaultAutoSelectFamilyAttemptTimeout } from 'node:net';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SCHEMAS } from './sync.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const check = process.argv.includes('--check');
// Some hosts (glama.ai) answer slowly on IPv4 when IPv6 is unreachable; Node's 250 ms default gives up too early.
setDefaultAutoSelectFamilyAttemptTimeout(5000);
let drift = 0;
for (const { url, file } of Object.values(SCHEMAS)) {
  if (!url) continue; // written here (no published schema)
  const res = await fetch(url);
  if (!res.ok) throw new Error(`fetch-schemas: ${url} answered ${res.status}`);
  const text = JSON.stringify(await res.json(), null, 2) + '\n';
  const path = join(ROOT, file);
  if (check) {
    const same = existsSync(path) && readFileSync(path, 'utf8') === text;
    console.log(`${same ? '✓' : '✗'} ${file} ${same ? 'matches' : 'differs from'} ${url}`);
    if (!same) drift++;
  } else {
    writeFileSync(path, text);
    console.log(`wrote ${file} from ${url}`);
  }
}
if (drift) process.exit(1);
