import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import axios, { type AxiosAdapter } from 'axios';
import { afterEach, expect, it, vi } from 'vitest';
import { resetClient } from '../../src/index.js';
import { createServer } from '../../src/mcp.js';

const create = axios.create.bind(axios);
const profile = { id: 1, username: 'demo' };
async function run(
  adapter: AxiosAdapter,
  test: (client: Client) => Promise<void>,
) {
  vi.stubEnv('DUOLINGO_USERNAME', 'demo');
  vi.stubEnv('DUOLINGO_JWT', 'synthetic');
  vi.stubEnv('DUOLINGO_REGION', 'global');
  vi.spyOn(axios, 'create').mockImplementation((config) =>
    create({ ...config, adapter }),
  );
  const server = createServer();
  const client = new Client({ name: 'offline', version: '1' });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await server.connect(a);
  await client.connect(b);
  try {
    await test(client);
  } finally {
    await client.close();
    await server.close();
  }
}
afterEach(() => {
  resetClient();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});
const info = {
  name: 'duolingo_get_user_info',
  arguments: { response_format: 'json' },
};
it('flags invalid profiles and recovers on the next MCP call', async () => {
  let calls = 0;
  await run(
    async (config) => ({
      config,
      data: ++calls === 1 ? '<html>private</html>' : profile,
      status: 200,
      statusText: 'OK',
      headers: {},
    }),
    async (client) => {
      const result = await client.callTool(info);
      expect(result.isError).toBe(true);
      expect(JSON.stringify(result)).not.toContain('private');
      expect(JSON.stringify(await client.callTool(info))).toContain('demo');
      expect(calls).toBe(2);
    },
  );
});
it.each([200, 503])(
  'cancels an in-flight Global GET before cache or retry (%i)',
  async (status) => {
    let calls = 0;
    let first: boolean | undefined;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    await run(
      async (config) => {
        if (++calls === 1) {
          await gate;
          first = config.signal?.aborted;
          if (status === 503)
            throw Object.assign(new Error('private'), {
              isAxiosError: true,
              response: { status, headers: { 'retry-after': '0' } },
            });
        }
        return {
          config,
          data: profile,
          status: 200,
          statusText: 'OK',
          headers: {},
        };
      },
      async (client) => {
        const ctl = new AbortController();
        const pending = client
          .callTool(info, undefined, { signal: ctl.signal })
          .catch(() => undefined);
        await vi.waitFor(() => {
          expect(calls).toBe(1);
        });
        ctl.abort();
        await pending;
        await new Promise((resolve) => setImmediate(resolve));
        release();
        await vi.waitFor(() => {
          expect(first).toBeDefined();
        });
        expect(first).toBe(true);
        expect(calls).toBe(1);
        expect(JSON.stringify(await client.callTool(info))).toContain('demo');
        expect(calls).toBe(2);
      },
    );
  },
);

it('stops Global retry waits on MCP cancellation', async () => {
  let calls = 0;
  await run(
    async (config) => {
      calls++;
      if (calls === 1)
        throw Object.assign(new Error('private'), {
          isAxiosError: true,
          response: { status: 503, headers: { 'retry-after': '1' } },
        });
      return {
        config,
        data: profile,
        status: 200,
        statusText: 'OK',
        headers: {},
      };
    },
    async (client) => {
      const ctl = new AbortController();
      const pending = client
        .callTool(info, undefined, { signal: ctl.signal })
        .catch(() => undefined);
      await vi.waitFor(() => {
        expect(calls).toBe(1);
      });
      ctl.abort();
      await pending;
      await new Promise((resolve) => setTimeout(resolve, 1150));
      expect(calls).toBe(1);
    },
  );
});
it('reports throttled voice discovery without exposing the response or caching an empty result', async () => {
  let posts = 0;
  await run(
    async (config) => {
      if (config.method === 'post') {
        posts++;
        throw Object.assign(new Error('private'), {
          isAxiosError: true,
          response: { status: 429, data: 'private' },
        });
      }
      return {
        config,
        data: profile,
        status: 200,
        statusText: 'OK',
        headers: {},
      };
    },
    async (client) => {
      for (const n of [1, 2]) {
        const r = await client.callTool({
          name: 'duolingo_get_language_voices',
          arguments: { language_abbr: 'en' },
        });
        expect(r.isError).toBe(true);
        expect(JSON.stringify(r)).toContain('429');
        expect(JSON.stringify(r)).not.toContain('private');
        expect(posts).toBe(n);
      }
    },
  );
});
