// Runs in the Faddy monorepo's `npm test` (vitest.config.ts includes agent/faddy-mcp/test). Fails when anything in
// agent/faddy-mcp drifts from agent/mcp-server, or a manifest stops matching its published schema.
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { checkAll, validate } from '../scripts/check.mjs';
import { SERVER_DIR, expected, parseTools, source } from '../scripts/sync.mjs';

const inMonorepo = existsSync(`${SERVER_DIR}/src/server.ts`);

describe('faddy-mcp listing files', () => {
  it('are in step with the server and valid against every schema', () => {
    const { problems } = checkAll();
    expect(problems).toEqual([]);
  });

  it('notice a new server version (the drift check bites)', () => {
    const src = source();
    const bumped = { ...src, serverJson: { ...src.serverJson, version: '9.9.9' } };
    const out = expected(bumped);
    expect(JSON.parse(out['plugin.json']).version).toBe('9.9.9');
    expect(JSON.parse(out['gemini-extension.json']).version).toBe('9.9.9');
    expect(out['README.md']).toContain('Version **9.9.9**');
    const onDisk = readFileSync(new URL('../plugin.json', import.meta.url), 'utf8');
    expect(out['plugin.json']).not.toBe(onDisk);
  });

  it('reject a manifest the schemas reject', () => {
    expect(validate('plugin', { $schema: 'https://agent-plugins.org/schemas/1.0.0/plugin.schema.json', name: 'Faddy App' }, 'x')).not.toEqual([]);
    expect(
      validate('mcp', { $schema: 'https://agent-plugins.org/schemas/1.0.0/mcp.schema.json', mcpServers: { f: { type: 'http', url: 'u' } } }, 'x'),
    ).not.toEqual([]);
    expect(validate('server', { name: 'faddy' }, 'x')).not.toEqual([]);
    expect(validate('gemini', { name: 'faddy', version: '1', description: 'd', mcpServers: { f: { httpUrl: 'https://x', trust: true } } }, 'x')).not.toEqual(
      [],
    );
  });

  it('read the annotation presets and overrides out of tools.ts', () => {
    const src = `const read = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
      server.registerTool(
        'a_tool',
        { title: 'A', annotations: { title: 'A tool', ...read, openWorldHint: true } },
        () => {},
      );`;
    expect(parseTools(src)).toEqual([
      {
        name: 'a_tool',
        title: 'A tool',
        annotations: { title: 'A tool', readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
      },
    ]);
  });

  it.skipIf(!inMonorepo)('list exactly the tools, titles and annotations the live server reports', async () => {
    const { Client } = await import('@modelcontextprotocol/sdk/client/index.js');
    const { InMemoryTransport } = await import('@modelcontextprotocol/sdk/inMemory.js');
    const { createServer } = await import('../../mcp-server/src/server.ts');
    const server = createServer({ apiUrl: 'https://api.test', formsUrl: 'https://forms.test', fetch: async () => new Response('{}') }, 'fdy_' + 'a'.repeat(40));
    const [a, b] = InMemoryTransport.createLinkedPair();
    await server.connect(a);
    const client = new Client({ name: 'faddy-mcp-test', version: '0' });
    await client.connect(b);
    const live = (await client.listTools()).tools.map((t) => ({ name: t.name, title: t.annotations?.title, annotations: t.annotations }));
    expect(source().tools).toEqual(live);
    expect(client.getServerVersion()?.version).toBe(source().serverJson.version);
  });
});
