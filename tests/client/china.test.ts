import axios, { type AxiosAdapter } from 'axios';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { DuolingoClient, getClient, resetClient } from '../../src/index.js';
import { createServer } from '../../src/mcp.js';
import { callTool } from '../helpers.js';

const encode = (claims: unknown) =>
  Buffer.from(JSON.stringify(claims)).toString('base64url');
const token = (sub: unknown) => `fixture.${encode({ sub })}.signature`;
const identity = { id: 42, username: 'Fixture' };
const course = { id: 'a', subject: 'language', topic: 'en', xp: 0 };
const create = axios.create.bind(axios);
let payload: unknown;
let requests: number;

const adapter: AxiosAdapter = async (config) => {
  requests++;
  expect(config.method).toBe('get');
  expect(config.maxRedirects).toBe(0);
  expect(config.timeout).toBe(10_000);
  expect(config.signal).toBeDefined();
  expect(config.url).toMatch(
    /^https:\/\/www\.duolingo\.cn\/2023-05-23\/users\/42\?fields=id,username,/,
  );
  expect(config.headers.Authorization === 'Bearer ' + token('42')).toBe(true);
  if (payload instanceof Error) throw payload;
  return { config, data: payload, headers: {}, status: 200, statusText: 'OK' };
};

beforeEach(() => {
  requests = 0;
  payload = identity;
  vi.stubEnv('DUOLINGO_USERNAME', 'fixture');
  vi.stubEnv('DUOLINGO_JWT', token('42'));
  vi.stubEnv('DUOLINGO_REGION', 'cn');
  vi.spyOn(axios, 'create').mockImplementation((config) =>
    create({ ...config, adapter }),
  );
});

afterEach(() => {
  resetClient();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

it('rejects arbitrary origins and unsafe subjects locally', () => {
  vi.stubEnv('DUOLINGO_REGION', 'https://example.invalid');
  expect(() => getClient()).toThrow('DUOLINGO_REGION');
  for (const jwt of [
    'malformed',
    'a.b.c',
    'a.bm90anNvbg.c',
    token(null),
    token(0),
    token('9007199254740992'),
  ]) {
    expect(() => new DuolingoClient('fixture', jwt, 'cn')).toThrow('subject');
  }
  expect(requests).toBe(0);
});

it('blocks legacy and other-user queries before HTTP', async () => {
  const client = getClient();
  await expect(client.getUserData()).rejects.toThrow('unsupported');
  await expect(client.cn!.user('someone')).rejects.toThrow('authenticated');
  expect(
    await callTool(createServer(), 'duolingo_get_health', {
      username: 'someone',
    }),
  ).toContain('authenticated');
  expect(requests).toBe(0);
});

it('checks both identity fields and redacts failures', async () => {
  const cn = getClient().cn!;
  await expect(cn.user('FIXTURE')).resolves.toEqual(identity);
  for (payload of [
    null,
    { ...identity, id: 43 },
    { ...identity, username: 'x' },
  ]) {
    await expect(cn.user()).rejects.toThrow('identity');
  }
  payload = new Error('sensitive mock headers');
  await expect(cn.user()).rejects.toThrow('Network error or request timeout.');
  payload = Object.assign(new Error('private redirect'), {
    isAxiosError: true,
    response: { status: 302, data: 'private response' },
  });
  await expect(cn.user()).rejects.toThrow('redirect refused');
  payload = { ...identity, health: { hearts: '0' } };
  await expect(cn.health()).rejects.toThrow('Missing or invalid');
  expect(requests).toBe(7);
});

it('renders only reported CN values across all seven tools', async () => {
  payload = {
    ...identity,
    currentCourseId: 'a',
    totalXp: 120,
    courses: [course, { id: 'b', subject: 'math' }],
    health: { hearts: 0, maxHearts: 5 },
    streak: 0,
    xpGoal: 20,
    xpGains: [],
  };
  for (const [name, text] of [
    ['user_info', '120'],
    ['courses', '0 XP'],
    ['languages', 'en'],
    ['streak_info', '0 days'],
    ['health', '0 / 5'],
    ['daily_xp_progress', '0 / 20'],
  ] as const) {
    expect(await callTool(createServer(), 'duolingo_get_' + name)).toContain(
      text,
    );
  }
  expect(
    await callTool(createServer(), 'duolingo_get_language_progress', {
      language_abbr: 'en',
    }),
  ).toContain('0 XP');
  expect(requests).toBe(7);
});

it('does not infer a missing language, course or XP', async () => {
  const progress = () =>
    callTool(createServer(), 'duolingo_get_language_progress', {
      language_abbr: 'en',
    });
  payload = { ...identity, courses: [{ id: 'a' }] };
  expect(await progress()).toContain('Missing CN course language');
  payload = { ...identity, courses: [] };
  expect(await progress()).toContain('No matching');
  payload = { ...identity, courses: [{ id: 'a', learningLanguage: 'en' }] };
  expect(await progress()).toContain('Missing CN course XP');
});

it('counts only reported gains inside the current China calendar day', async () => {
  const midnight = Date.UTC(2026, 5, 1, 16) / 1000;
  vi.spyOn(Date, 'now').mockReturnValue((midnight + 60) * 1000);
  payload = {
    ...identity,
    xpGoal: 20,
    xpGains: [
      { time: midnight - 1, xp: 99 },
      { time: midnight, xp: 3 },
      { time: midnight + 60, xp: 4 },
      { time: midnight + 61, xp: 98 },
    ],
  };
  expect(
    await callTool(createServer(), 'duolingo_get_daily_xp_progress'),
  ).toContain('7 / 20');
  expect(requests).toBe(1);
});
