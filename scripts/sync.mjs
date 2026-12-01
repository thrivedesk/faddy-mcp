#!/usr/bin/env node
// Keeps this folder in step with the Faddy MCP server (agent/mcp-server in the Faddy monorepo):
// server.json, the version everywhere, the tool table in README.md and the generated manifests.
//
//   node scripts/sync.mjs          rewrite the generated files from the server
//   node scripts/check.mjs         fail on any drift, and validate every manifest against its schema
//
// In the public repo (no ../mcp-server next to it) the committed server.json is the source and the tool checks use
// the README table. Change the repo address in one place: REPO_URL below, then run sync.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const SERVER_DIR = resolve(ROOT, '../mcp-server');

/** The public repo, under the ConversLabs GitHub organisation. */
export const REPO_URL = 'https://github.com/converslabs/faddy-mcp';
export const SERVER_URL = 'https://mcp.faddy.app/mcp';
export const HOMEPAGE = 'https://faddy.app';
export const SUPPORT_URL = 'https://faddy.app/help/';
/** Glama `maintainers`: the owner's GitHub username. */
export const GLAMA_MAINTAINERS = ['shamsbd71'];

/** Published schemas (fetched into schemas/ by scripts/fetch-schemas.mjs) and the ones written here (no url). */
export const SCHEMAS = {
  server: { url: 'https://static.modelcontextprotocol.io/schemas/2025-12-11/server.schema.json', file: 'schemas/server.schema.json' },
  plugin: { url: 'https://agent-plugins.org/schemas/1.0.0/plugin.schema.json', file: 'schemas/plugin.schema.json' },
  mcp: { url: 'https://agent-plugins.org/schemas/1.0.0/mcp.schema.json', file: 'schemas/mcp.schema.json' },
  glama: { url: 'https://glama.ai/mcp/schemas/server.json', file: 'schemas/glama.schema.json' },
  gemini: { url: null, file: 'schemas/gemini-extension.schema.json' },
  docker: { url: null, file: 'schemas/docker-server.schema.json' },
};

/** One line per tool for the README table. A new tool on the server fails the check until it has a line here. */
export const TOOL_SUMMARY = {
  list_workspaces: 'The workspaces you can work in, with your role in each',
  list_forms: 'Find forms by title, status or last edit',
  get_form: 'Read one form: its questions, logic, settings and theme',
  list_block_types: 'Every kind of question and block a form can hold',
  create_form: 'Create a new form, always as a draft',
  edit_form: 'Add, change, move or remove questions, options, logic, pages, theme and settings',
  publish_form: 'Put the current draft live at its public link',
  unpublish_form: 'Take a form offline (its responses stay)',
  duplicate_form: 'Make a draft copy of a form',
  list_submissions: "Read a form's responses, newest first",
  get_form_summary: 'Response counts, completion rate and per-question results',
};

const read = (p) => readFileSync(p, 'utf8');
const json = (p) => JSON.parse(read(p));
const local = (f) => join(ROOT, f);
export const hasServer = () => existsSync(join(SERVER_DIR, 'src/tools.ts'));

/**
 * The tools the server registers, read from src/tools.ts: name, title and annotations (the presets `read`,
 * `additive`, `overwrite` spread, then any overrides). A test checks this against the live server's tools/list.
 */
export function parseTools(src) {
  const presets = {};
  for (const m of src.matchAll(/const (\w+) = \{((?:\s*\w+Hint: (?:true|false),?)+)\s*\};/g)) presets[m[1]] = flags(m[2]);
  const tools = [];
  for (const chunk of src.split('server.registerTool(').slice(1)) {
    const name = chunk.match(/^\s*'(\w+)'/)?.[1];
    const ann = chunk.match(/annotations: \{([^}]*)\}/)?.[1];
    if (!name || ann === undefined) throw new Error(`sync: can't read a registerTool call in tools.ts near "${chunk.slice(0, 60)}"`);
    const annotations = {};
    for (const part of ann.split(',').map((s) => s.trim())) {
      if (part.startsWith('...')) Object.assign(annotations, presets[part.slice(3)] ?? fail(`unknown preset ${part}`));
      else if (part.startsWith('title:')) annotations.title = part.match(/'([^']*)'/)[1];
      else if (part) Object.assign(annotations, flags(part));
    }
    tools.push({ name, title: annotations.title, annotations });
  }
  return tools;
}
const flags = (s) => Object.fromEntries([...s.matchAll(/(\w+Hint): (true|false)/g)].map((m) => [m[1], m[2] === 'true']));
const fail = (msg) => {
  throw new Error(`sync: ${msg}`);
};

/** The source of truth: the server folder when it is there, else the committed copies here. */
export function source() {
  if (hasServer()) {
    const serverTs = read(join(SERVER_DIR, 'src/server.ts'));
    return {
      inMonorepo: true,
      serverJson: json(join(SERVER_DIR, 'server.json')),
      serverInfoVersion: serverTs.match(/SERVER_INFO = \{[\s\S]*?version: '([^']+)'/)?.[1],
      serverInfoDescription: serverTs.match(/SERVER_INFO = \{[\s\S]*?description: '([^']+)'/)?.[1],
      packageVersion: json(join(SERVER_DIR, 'package.json')).version,
      tools: parseTools(read(join(SERVER_DIR, 'src/tools.ts'))),
    };
  }
  return { inMonorepo: false, serverJson: json(local('server.json')), tools: null };
}

const yes = (b) => (b ? 'yes' : 'no');

/** The README tool table (between the tools markers). */
export function toolTable(tools) {
  const rows = tools.map((t) => {
    const a = t.annotations;
    const kind = a.readOnlyHint ? 'read-only' : a.destructiveHint ? 'write, destructive' : 'write, additive';
    return `| \`${t.name}\` | ${TOOL_SUMMARY[t.name] ?? fail(`no TOOL_SUMMARY line for ${t.name}`)} | ${kind} | ${yes(a.readOnlyHint)} | ${yes(a.destructiveHint)} | ${yes(a.idempotentHint)} | ${yes(a.openWorldHint)} |`;
  });
  return ['| Tool | What it does | Kind | readOnlyHint | destructiveHint | idempotentHint | openWorldHint |', '|---|---|---|---|---|---|---|', ...rows].join(
    '\n',
  );
}

/** Tool names in the README table (the public repo's tool list). */
export const readmeTools = (readme) => [...section(readme, 'tools').matchAll(/^\| `(\w+)` \|/gm)].map((m) => m[1]);

const MARK = (n) => [`<!-- ${n}:start (generated by scripts/sync.mjs) -->`, `<!-- ${n}:end -->`];
export function section(text, n) {
  const [a, b] = MARK(n);
  const i = text.indexOf(a);
  const j = text.indexOf(b);
  if (i < 0 || j < i) fail(`README.md has no ${n} markers`);
  return text.slice(i + a.length, j).trim();
}
const replaceSection = (text, n, body) => {
  const [a, b] = MARK(n);
  return text.slice(0, text.indexOf(a) + a.length) + '\n' + body + '\n' + text.slice(text.indexOf(b));
};

const pretty = (o) => JSON.stringify(o, null, 2) + '\n';

/** Every generated file, as it should be on disk: {path: text}. */
export function expected(src = source()) {
  const s = src.serverJson;
  const out = {};
  out['server.json'] = pretty(s);

  const plugin = json(local('plugin.json'));
  plugin.version = s.version;
  plugin.description = s.description;
  plugin.homepage = HOMEPAGE;
  plugin.repository = REPO_URL;
  plugin.license = 'MIT';
  out['plugin.json'] = pretty(plugin);

  out['mcp.json'] = pretty({
    $schema: SCHEMAS.mcp.url,
    mcpServers: {
      faddy: {
        type: 'streamable-http',
        url: SERVER_URL,
        // ChatGPT reads its auth settings here (developers.openai.com/plugins/build/plugins, "Configure MCP authentication").
        extensions: { 'com.openai': { auth: { type: 'oauth', client: { mode: 'dcr' } } } },
      },
    },
  });

  out['gemini-extension.json'] = pretty({
    name: 'faddy',
    version: s.version,
    description: s.description,
    mcpServers: { faddy: { httpUrl: SERVER_URL } },
    contextFileName: 'GEMINI.md',
  });

  out['glama.json'] = pretty({ $schema: SCHEMAS.glama.url, maintainers: GLAMA_MAINTAINERS });

  // docker/mcp-registry: servers/faddy/{server.yaml, tools.json, readme.md}; a remote server lists its tools at run time.
  out['docker/server.yaml'] = '---\n' + dockerYaml(dockerServer(s));
  out['docker/tools.json'] = '[]\n';
  out['docker/readme.md'] = `Docs: ${REPO_URL}\n`;

  const pkg = json(local('package.json'));
  pkg.version = s.version;
  pkg.description = s.description;
  out['package.json'] = pretty(pkg);

  let readme = read(local('README.md'));
  readme = replaceSection(readme, 'version', `Version **${s.version}**, in step with the server. MCP Registry name \`${s.name}\`.`);
  if (src.tools) readme = replaceSection(readme, 'tools', toolTable(src.tools));
  out['README.md'] = readme;
  return out;
}

/** Docker MCP catalog entry (docker/mcp-registry, servers/<name>/server.yaml): a remote server with OAuth. */
export function dockerServer(s) {
  return {
    name: 'faddy',
    type: 'remote',
    dynamic: { tools: true },
    meta: { category: 'productivity', tags: ['productivity', 'forms', 'surveys', 'remote'] },
    about: { title: s.title, description: s.description, icon: s.icons[0].src },
    remote: { transport_type: 'streamable-http', url: SERVER_URL },
    oauth: [{ provider: 'faddy', secret: 'faddy.personal_access_token', env: 'FADDY_PERSONAL_ACCESS_TOKEN' }],
  };
}

/** A tiny YAML writer for plain objects, arrays of scalars/objects and strings (enough for server.yaml). */
export function dockerYaml(o, indent = '') {
  const scalar = (v) => (typeof v === 'string' ? (/^[\w./:@-]+$/.test(v) && !/^(true|false|null|\d)/.test(v) ? v : JSON.stringify(v)) : String(v));
  let out = '';
  for (const [k, v] of Object.entries(o)) {
    if (Array.isArray(v)) {
      out += `${indent}${k}:\n`;
      for (const item of v) {
        if (item && typeof item === 'object') {
          const body = dockerYaml(item, indent + '    ');
          out += `${indent}  - ${body.slice(indent.length + 4)}`;
        } else out += `${indent}  - ${scalar(item)}\n`;
      }
    } else if (v && typeof v === 'object') out += `${indent}${k}:\n${dockerYaml(v, indent + '  ')}`;
    else out += `${indent}${k}: ${scalar(v)}\n`;
  }
  return out;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (!hasServer()) {
    console.log('sync: no ../mcp-server here (public repo); nothing to regenerate. Run node scripts/check.mjs.');
    process.exit(0);
  }
  for (const [file, text] of Object.entries(expected())) {
    const path = local(file);
    if (existsSync(path) && read(path) === text) continue;
    writeFileSync(path, text);
    console.log(`wrote ${file}`);
  }
}
