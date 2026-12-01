#!/usr/bin/env node
// The check behind `npm test`: nothing has drifted from the MCP server (versions, server.json, tool list, generated
// manifests), every manifest is valid against its published schema (offline copies in schemas/), and the directory
// rules we know of hold (ChatGPT listing limits, logo sizes, no unreachable support address).
//
//   node scripts/check.mjs       prints problems and exits 1 if there are any; TODO placeholders are only warnings
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import AjvModule from 'ajv';
import Ajv2020Module from 'ajv/dist/2020.js';
import formatsModule from 'ajv-formats';
import { ROOT, REPO_URL, SCHEMAS, SERVER_URL, SUPPORT_URL, dockerServer, expected, readmeTools, source } from './sync.mjs';

const Ajv = AjvModule.default ?? AjvModule;
const Ajv2020 = Ajv2020Module.default ?? Ajv2020Module;
const addFormats = formatsModule.default ?? formatsModule;

const read = (f) => readFileSync(join(ROOT, f), 'utf8');
const json = (f) => JSON.parse(read(f));
// Written in two parts so this file doesn't contain the address it looks for.
const DEAD_EMAIL = 'support' + '@faddy.app';

/** Width and height of a PNG (from its IHDR chunk). */
export function pngSize(file) {
  const b = readFileSync(join(ROOT, file));
  if (b.toString('latin1', 1, 4) !== 'PNG') return null;
  return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
}

function validator(name) {
  const schema = json(SCHEMAS[name].file);
  const draft2020 = String(schema.$schema).includes('2020-12');
  const ajv = draft2020 ? new Ajv2020({ strict: false, allErrors: true }) : new Ajv({ strict: false, allErrors: true });
  addFormats(ajv);
  return ajv.compile(schema);
}

/** Problems with `data` against schema `name`, one line each. */
export function validate(name, data, label) {
  const v = validator(name);
  if (v(data)) return [];
  return v.errors.map(
    (e) =>
      `${label}: ${e.instancePath || '/'} ${e.message}${e.params ? ` ${JSON.stringify(e.params)}` : ''} (schema ${SCHEMAS[name].url ?? SCHEMAS[name].file})`,
  );
}

/** Every file in the folder (not node_modules), relative paths. */
function files(dir = ROOT) {
  const out = [];
  for (const n of readdirSync(dir)) {
    if (n === 'node_modules' || n === '.git') continue;
    const p = join(dir, n);
    if (statSync(p).isDirectory()) out.push(...files(p));
    else out.push(relative(ROOT, p));
  }
  return out;
}

export function checkAll() {
  const problems = [];
  const warnings = [];
  const src = source();
  const s = src.serverJson;

  // 1. Drift from the server and the generators.
  if (src.inMonorepo) {
    if (src.serverInfoVersion !== s.version) problems.push(`SERVER_INFO.version ${src.serverInfoVersion} ≠ server.json ${s.version} (agent/mcp-server)`);
    if (src.packageVersion !== s.version) problems.push(`agent/mcp-server/package.json ${src.packageVersion} ≠ server.json ${s.version}`);
    if (src.serverInfoDescription !== s.description) problems.push('SERVER_INFO.description differs from server.json description');
  }
  for (const [file, text] of Object.entries(expected(src))) {
    if (!existsSync(join(ROOT, file)) || read(file) !== text) problems.push(`${file} is out of date: run node scripts/sync.mjs`);
  }
  if (!read('CHANGELOG.md').includes(`## [${s.version}]`)) problems.push(`CHANGELOG.md has no "## [${s.version}]" section`);

  // 2. Schemas.
  problems.push(...validate('server', s, 'server.json'));
  if (s.description.length > 100) problems.push(`server.json description is ${s.description.length} characters (MCP Registry: 100 at most)`);
  const plugin = json('plugin.json');
  problems.push(...validate('plugin', plugin, 'plugin.json'));
  // ChatGPT reads each server's auth from `extensions["com.openai"]` in mcp.json, which the closed Agent Plugins 1.0.0
  // schema doesn't list. Validate the portable part, and allow only that one documented extension on top.
  const mcp = json('mcp.json');
  const portable = structuredClone(mcp);
  for (const [name, srv] of Object.entries(portable.mcpServers ?? {})) {
    const ext = srv.extensions;
    delete srv.extensions;
    if (ext && Object.keys(ext).some((k) => k !== 'com.openai')) problems.push(`mcp.json: server ${name} has extensions other than com.openai`);
  }
  problems.push(...validate('mcp', portable, 'mcp.json'));
  if (mcp.mcpServers?.faddy?.url !== SERVER_URL) problems.push(`mcp.json: faddy url is not ${SERVER_URL}`);
  if (plugin.$schema.split('/schemas/')[1].split('/')[0] !== mcp.$schema.split('/schemas/')[1].split('/')[0])
    problems.push('plugin.json and mcp.json target different Agent Plugins versions');
  problems.push(...validate('glama', json('glama.json'), 'glama.json'));
  problems.push(...validate('gemini', json('gemini-extension.json'), 'gemini-extension.json'));
  problems.push(...validate('docker', dockerServer(s), 'docker/server.yaml'));

  // 3. Tool names: the server's (or, in the public repo, the README table's) and the ChatGPT review cases.
  const toolNames = src.tools ? src.tools.map((t) => t.name) : readmeTools(read('README.md'));
  const inReadme = readmeTools(read('README.md'));
  if (inReadme.join() !== toolNames.join()) problems.push(`README tool table (${inReadme.join(', ')}) ≠ server tools (${toolNames.join(', ')})`);
  const oa = plugin.extensions?.['com.openai'] ?? {};
  const cases = oa.review?.test_cases ?? {};
  if (cases.positive?.length !== 5 || cases.negative?.length !== 3)
    problems.push('plugin.json: ChatGPT review needs exactly 5 positive and 3 negative test cases');
  for (const c of cases.positive ?? []) {
    if (typeof c.tools_triggered !== 'string')
      problems.push(`plugin.json: tools_triggered must be a string ("a, b"), got ${JSON.stringify(c.tools_triggered)}`);
    for (const t of String(c.tools_triggered)
      .split(',')
      .map((x) => x.trim()))
      if (!toolNames.includes(t)) problems.push(`plugin.json: test case "${c.description}" names unknown tool ${t}`);
    if (!c.expected_behavior) problems.push(`plugin.json: test case "${c.description}" has no expected_behavior`);
  }

  // 4. ChatGPT listing limits (developers.openai.com/plugins/deploy/submission, "Listing metadata").
  const ui = oa.interface ?? {};
  const max = { displayName: 30, shortDescription: 30, longDescription: 4000, developerName: 80 };
  for (const [k, n] of Object.entries(max)) if (!ui[k] || ui[k].length > n) problems.push(`plugin.json: interface.${k} missing or over ${n} characters`);
  if ((ui.defaultPrompt ?? []).length > 3 || ui.defaultPrompt?.some((p) => p.length > 128))
    problems.push('plugin.json: at most 3 defaultPrompt of 128 characters');
  if ((plugin.keywords ?? []).length > 25) problems.push('plugin.json: at most 25 keywords');
  for (const k of ['websiteURL', 'supportURL', 'privacyPolicyURL', 'termsOfServiceURL'])
    if (!/^https:\/\//.test(ui[k] ?? '')) problems.push(`plugin.json: interface.${k} must be an https URL`);
  if (ui.supportURL !== SUPPORT_URL) problems.push(`plugin.json: interface.supportURL should be ${SUPPORT_URL}`);
  for (const k of ['logo', 'logoDark', 'composerIcon', 'composerIconDark']) {
    const p = ui[k];
    if (!p) continue;
    if (!p.startsWith('./assets/') || !existsSync(join(ROOT, p))) problems.push(`plugin.json: interface.${k} ${p} is not a file under ./assets/`);
  }
  if (plugin.repository !== REPO_URL) problems.push(`plugin.json: repository is not ${REPO_URL}`);
  if (!read('README.md').includes(REPO_URL)) problems.push(`README.md does not mention ${REPO_URL}`);

  // 5. Logos: square PNGs of the sizes the directories ask for.
  for (const [file, size] of [
    ['assets/faddy-512.png', 512],
    ['assets/faddy-400.png', 400],
    ['assets/faddy-dark-512.png', 512],
  ]) {
    const d = existsSync(join(ROOT, file)) ? pngSize(file) : null;
    if (!d || d.width !== size || d.height !== size) problems.push(`${file} must be a ${size}×${size} PNG`);
  }
  for (const file of ['assets/faddy.svg', 'assets/faddy-dark.svg'])
    if (!existsSync(join(ROOT, file)) || !/viewBox="0 0 512 512"/.test(read(file))) problems.push(`${file} must be a square SVG (viewBox 0 0 512 512)`);

  // 6. Words and placeholders.
  for (const f of files()) {
    if (!/\.(json|md|yaml|mjs|ts)$/.test(f)) continue;
    const text = read(f);
    if (text.includes(DEAD_EMAIL)) problems.push(`${f} names ${DEAD_EMAIL}, which can't receive mail yet: use ${SUPPORT_URL}`);
    if (f.startsWith('scripts/') || f.startsWith('test/') || f.startsWith('schemas/')) continue;
    for (const m of text.matchAll(/TODO-OWNER[\w-]*|REPLACE_WITH_[A-Z_]+/g)) warnings.push(`${f}: placeholder ${m[0]}`);
  }
  return { problems: [...new Set(problems)], warnings: [...new Set(warnings)] };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { problems, warnings } = checkAll();
  for (const w of warnings) console.log(`! ${w}`);
  if (problems.length) {
    console.error(`✗ faddy-mcp check:\n${problems.map((p) => `  ${p}`).join('\n')}`);
    process.exit(1);
  }
  console.log('✓ faddy-mcp: in step with the server, every manifest valid against its schema');
}
