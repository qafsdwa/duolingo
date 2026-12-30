import https from 'node:https';
import { PassThrough, Writable } from 'node:stream';
import { gzipSync } from 'node:zlib';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import axios, { type AxiosAdapter } from 'axios';
import { DuolingoClient, getClient, resetClient } from '../../src/index.js';
import { createServer } from '../../src/mcp.js';
import { callResult, callTool } from '../helpers.js';
import { chinaCaller } from '../../src/client/china.js';

const self = { id: 42, username: 'Fixture' };
const pair = { learningLanguage: 'en', fromLanguage: 'zh' };
const course = {
  ...pair,
  id: 'a',
  subject: 'language',
  xp: 0,
  title: 'English',
};
const row = {
  id: 's',
  name: 'Topic',
  finishedLevels: 1,
  finishedLessons: 0,
  levels: 2,
};
const item = {
  id: 'A',
  type: 'type',
  price: 0,
  currencyType: 'ABC',
  private: 'hidden',
};
const goal = {
  userId: '42',
  lastCompleteGoal: 0,
  checkpoints: [{ private: 'hidden' }],
  nextSelectedGoal: { length: 1, dayInterval: 2, tier: 0 },
};
const friend = {
  userId: 99,
  username: 'example',
  displayName: '[link](x)<b>',
  totalXp: 0,
  userScore: { private: 'hidden' },
};
let body: unknown;
const urls: string[] = [];
const create = axios.create.bind(axios);
const adapter: AxiosAdapter = async (config) => {
  urls.push(config.url!);
  expect(config).toMatchObject({
    method: 'get',
    proxy: false,
    maxRedirects: 0,
  });
  expect(config.maxContentLength).toBeGreaterThan(0);
  if (body instanceof Error) throw body;
  return { config, data: body, headers: {}, status: 200, statusText: 'OK' };
};
beforeEach(() => {
  vi.stubEnv('DUOLINGO_USERNAME', 'fixture');
  vi.stubEnv(
    'DUOLINGO_JWT',
    'fixture.' + Buffer.from('{"sub":42}').toString('base64url') + '.sig',
  );
  vi.stubEnv('DUOLINGO_REGION', 'cn');
  vi.spyOn(axios, 'create').mockImplementation((config) =>
    create({ ...config, adapter }),
  );
  urls.length = 0;
  body = self;
});
afterEach(() => {
  resetClient();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});
const cn = () => getClient().cn!;
const query = (name: string, args: Record<string, unknown> = {}) =>
  callTool(createServer(), 'duolingo_get_' + name, args);
it('follows shop cursors across empty, absent, null and populated names', async () => {
  body = {
    shopItems: [
      { ...item, name: '' },
      { ...item, id: 'B' },
      { ...item, id: 'C', name: null },
      { ...item, id: 'D', name: 'Sample' },
    ],
  };
  const first = await cn().shopItems({ limit: 2 });
  expect(first).toMatchObject({
    total: 4,
    next_offset: 2,
    items: [
      { id: 'A', name: null, price: 0 },
      { id: 'B', name: null },
    ],
  });
  expect(
    JSON.parse(
      await query('shop_items', {
        offset: first.next_offset,
        limit: 2,
        response_format: 'json',
      }),
    ),
  ).toMatchObject({
    offset: 2,
    next_offset: null,
    items: [
      { id: 'C', name: null },
      { id: 'D', name: 'Sample' },
    ],
  });
  expect(urls).toHaveLength(2);
});
it('rejects negative shop offsets before HTTP and out-of-range offsets after validation', async () => {
  body = { shopItems: [item] };
  await expect(cn().shopItems({ offset: -1 })).rejects.toThrow(
    'nonnegative integer offset',
  );
  expect(urls).toHaveLength(0);
  await expect(cn().shopItems({ offset: 1 })).rejects.toThrow(
    'offset outside the selected rows',
  );
  expect(urls).toHaveLength(1);
});
it('still rejects invalid off-page shop labels', async () => {
  for (const change of [
    { name: ' ' },
    { name: 'bad\n' },
    { name: 'x'.repeat(129) },
    { name: 0 },
    { id: '' },
    { type: '' },
    { currencyType: '' },
  ]) {
    body = { shopItems: [item, { ...item, id: 'B', ...change }] };
    await expect(cn().shopItems({ limit: 1 })).rejects.toMatchObject({
      code: 'INVALID_FIELDS',
    });
  }
});
it('projects six nullable flags, goal with owner and direct streak fields', async () => {
  body = {
    ...self,
    animationEnabled: false,
    emailWeeklyProgressReport: null,
    private: 'hidden',
  };
  expect(await cn().settings()).toMatchObject({
    animationEnabled: false,
    enableSpeaker: null,
  });
  expect(await query('settings')).not.toContain('hidden');
  body = { hasActiveGoal: true, streakGoal: goal };
  expect(await cn().streakGoal()).toMatchObject({
    lastCompleteGoal: 0,
    nextSelectedGoal: goal.nextSelectedGoal,
  });
  expect(await query('streak_goal')).not.toMatch(/hidden|userId/);
  body = {
    ...self,
    streak: 0,
    streakData: {
      currentStreak: { length: 0, startDate: '2028-02-29', endDate: null },
      previousStreak: null,
    },
  };
  expect(await query('streak_info')).toContain('2028-02-29');
});
it('enforces owner, valid dates and numeric contracts', async () => {
  for (const streakGoal of [
    null,
    { ...goal, userId: '042' },
    { ...goal, userId: 42 },
    { ...goal, lastCompleteGoal: -1 },
    { ...goal, nextSelectedGoal: { tier: '0' } },
  ]) {
    body = { hasActiveGoal: false, streakGoal };
    await expect(cn().streakGoal()).rejects.toThrow();
  }
  body = {
    ...self,
    streak: 1,
    streakData: { longestStreak: { startDate: '2027-02-29' } },
  };
  await expect(cn().streak()).rejects.toThrow();
  body = { ...self, enableSpeaker: 1 };
  await expect(cn().settings()).rejects.toThrow();
});
it('preserves duplicate names and cumulative XP without identifiers or cursor', async () => {
  body = {
    following: {
      users: [friend, { ...friend, userId: 100, username: 'example2' }],
      totalUsers: 8,
      cursor: 'hidden',
    },
  };
  expect(await cn().friends()).toMatchObject({
    totalUsers: 8,
    users: [{ totalXp: 0 }, { totalXp: 0 }],
  });
  expect(await query('friends')).not.toMatch(/hidden|userId|userScore/);
});
it('rejects malformed and oversized following and shop responses', async () => {
  for (const following of [
    null,
    {},
    { users: [], totalUsers: -1 },
    ...[
      null,
      [null],
      Array(6).fill(friend),
      [friend, friend],
      [{ ...friend, totalXp: '0' }],
      [{ ...friend, displayName: 'x\n' }],
    ].map((users) => ({ users, totalUsers: 9 })),
  ]) {
    body = { following };
    await expect(cn().friends()).rejects.toThrow();
  }
  for (const shopItems of [
    null,
    [item, item],
    [{ ...item, price: '0' }],
    Array(1025).fill(item),
  ]) {
    body = { shopItems };
    await expect(cn().shopItems()).rejects.toThrow();
  }
  body = { shopItems: [item, { ...item, id: 'B', name: null, price: null }] };
  expect(await cn().shopItems({ limit: 1 })).toMatchObject({
    items: [{ currencyType: 'ABC', price: 0 }],
    next_offset: 1,
  });
  expect(await query('shop_items', { offset: 1 })).not.toContain('hidden');
});
it('retains enrollment pairs and current ID evidence', async () => {
  body = {
    ...self,
    courses: [
      course,
      { ...course, id: 'b', fromLanguage: 'ja', xp: undefined },
      { id: 'c', subject: 'math' },
    ],
    currentCourseId: 'b',
  };
  expect(await cn().languageDetails('English')).toMatchObject({
    courses: [
      { current: false, xp: 0 },
      { current: true, xp: null },
    ],
  });
  expect(
    await query('language_details', { language_name: 'English' }),
  ).toContain('ja');
  body = { ...self, courses: [course] };
  expect(
    (await cn().languageDetails('English')).courses[0]?.current,
  ).toBeNull();
  body = { ...self, courses: [course, course] };
  await expect(cn().languageDetails('English')).rejects.toThrow();
});
it('pages grouped skill titles in reported order, excluding null from both filters', async () => {
  body = {
    ...self,
    currentCourse: {
      ...pair,
      skills: [
        [row],
        [
          { ...row, id: 'b', finishedLevels: null },
          { ...row, id: 'c', finishedLevels: 0 },
          { ...row, id: 'd' },
        ],
      ],
    },
  };
  expect(await cn().topics({ language_abbr: 'en', limit: 1 })).toMatchObject({
    next_offset: 1,
    skills: [[{ id: 's' }], []],
  });
  expect(
    await cn().topics({ language_abbr: 'en', filter: 'unknown' }),
  ).toMatchObject({ skills: [[], [{ id: 'c' }]] });
  expect(await query('topics', { language_abbr: 'en', offset: 1 })).toContain(
    'Topic',
  );
});
it('rejects malformed, foreign and unsupported selections before HTTP', async () => {
  for (const [tool, args] of [
    ['friends', { username: 'other' }],
    ['shop_items', { url: 'hidden' }],
    ['settings', { fields: 'hidden' }],
    ['topics', { language_abbr: 'en', filter: 'golden' }],
    ['topics', { language_abbr: 'en', filter: 'reviewable' }],
    ['language_details', { language_name: '' }],
  ] as const) {
    expect(
      (await callResult(createServer(), 'duolingo_get_' + tool, args)).isError,
    ).toBe(true);
  }
  expect(urls).toHaveLength(0);
});
const failure = (status: number, delay: string) =>
  Object.assign(Error('hidden'), {
    isAxiosError: true,
    response: { status, headers: { 'retry-after': delay } },
  });
it('gates across masks, honors long Retry-After and separates generic errors', async () => {
  const now = vi.spyOn(Date, 'now').mockReturnValue(100000);
  body = failure(429, '120');
  await expect(cn().friends()).rejects.toMatchObject({ code: 'RATE_LIMIT' });
  body = { ...self, error: 'hidden' };
  now.mockReturnValue(219999);
  await expect(cn().settings()).rejects.toMatchObject({ code: 'RATE_LIMIT' });
  expect(urls).toHaveLength(1);
  now.mockReturnValue(220000);
  await expect(cn().settings()).rejects.toMatchObject({ code: 'API_ERROR' });
  body = { blockScript: 'hidden' };
  await expect(cn().shopItems()).rejects.toMatchObject({ code: 'CHALLENGE' });
  await expect(cn().friends()).rejects.toMatchObject({ code: 'CHALLENGE' });
  expect(urls).toHaveLength(3);
});
it('redacts a pre-cancelled reason', async () => {
  const signal = AbortSignal.abort(Error('hidden'));
  await expect(
    chinaCaller.run(signal, () => cn().settings()),
  ).rejects.toMatchObject({ code: 'CANCELLED' });
  expect(urls).toHaveLength(0);
});
it('distinguishes missing values, calendar date validation and explicitly zero', async () => {
  body = { hasActiveGoal: false, streakGoal: { userId: '42' } };
  expect(await cn().streakGoal()).toMatchObject({
    hasActiveGoal: false,
    lastCompleteGoal: null,
    nextSelectedGoal: null,
  });
  body = {
    ...self,
    streak: 2,
    streakData: {
      previousStreak: { startDate: '2028-02-29', endDate: '2028-02-28' },
    },
  };
  await expect(cn().streak()).rejects.toThrow();
  body = {
    following: { users: [{ userId: 1, username: 'one' }], totalUsers: 1 },
  };
  expect(await cn().friends()).toMatchObject({
    users: [{ totalXp: null, displayName: null }],
    cursor_present: false,
  });
  body = { following: { users: [friend], totalUsers: 0 } };
  await expect(cn().friends()).rejects.toThrow();
  body = {
    ...self,
    courses: [{ id: 'a', subject: 'language', topic: 'en' }],
    currentCourseId: 'missing',
  };
  expect(await cn().languageDetails('en')).toMatchObject({
    courses: [{ fromLanguage: null, current: null }],
  });
  await expect(cn().languageDetails('English')).rejects.toThrow();
});
it('pages XP by reported order when requested and keeps default output', async () => {
  body = {
    ...self,
    courses: [course, { ...course, id: 'b', fromLanguage: 'ja' }],
  };
  expect(await cn().languageProgress('en')).toHaveLength(2);
  expect(
    await query('language_progress', { language_abbr: 'en', limit: 1 }),
  ).toContain('next');
  expect(await cn().languageProgress('en', { offset: 1 })).toMatchObject({
    courses: [{ id: 'b' }],
    next_offset: null,
  });
});
it.each(['bad', '0', '9'.repeat(400), 'Tue, 01 Jan 2030 00:00:00 GMT'])(
  'applies shared cooldown to %s',
  async (delay) => {
    vi.spyOn(Date, 'now').mockReturnValue(100);
    body = failure(429, delay);
    await expect(cn().settings()).rejects.toMatchObject({ code: 'RATE_LIMIT' });
    vi.mocked(Date.now).mockReturnValue(60099);
    await expect(cn().user()).rejects.toMatchObject({ code: 'RATE_LIMIT' });
    expect(urls).toHaveLength(1);
  },
);
it('bounds outstanding masks and same-request subscribers, without queueing work', async () => {
  const batch = Array.from({ length: 16 }, () => cn().settings());
  const other = cn().user();
  await Promise.all([
    expect(cn().settings()).rejects.toMatchObject({ code: 'BUSY' }),
    expect(cn().friends()).rejects.toMatchObject({ code: 'BUSY' }),
  ]);
  await Promise.all([...batch, other]);
  expect(urls).toHaveLength(2);
});
it('distinguishes the shared deadline from subscriber cancellation and allows a fresh read', async () => {
  const deadline = new AbortController();
  const timeout = vi
    .spyOn(AbortSignal, 'timeout')
    .mockReturnValueOnce(deadline.signal);
  const pending = cn().settings();
  deadline.abort();
  await expect(pending).rejects.toMatchObject({ code: 'DEADLINE' });
  expect(timeout).toHaveBeenCalledWith(10000);
  await expect(cn().settings()).resolves.toHaveProperty('enableSpeaker');
  expect(urls).toHaveLength(2);
});
it('separates replacement reads when the last subscriber cancels', async () => {
  const caller = new AbortController();
  const pending = chinaCaller.run(caller.signal, () => cn().settings());
  caller.abort();
  const replacement = cn().settings();
  await expect(pending).rejects.toMatchObject({ code: 'CANCELLED' });
  await expect(replacement).resolves.toHaveProperty('enableSpeaker');
  expect(urls).toHaveLength(2);
});
it('blocks retries of a different pending mask when auth fails', async () => {
  body = failure(503, '0');
  const pending = cn().user();
  body = failure(401, '0');
  await expect(cn().settings()).rejects.toMatchObject({ code: 'AUTH' });
  await expect(pending).rejects.toMatchObject({ code: 'AUTH' });
  expect(urls).toHaveLength(2);
});
it('rejects unsafe labels and excessive existing profile collections and keeps Markdown inert', async () => {
  body = { following: { users: [friend], totalUsers: 1 } };
  const md = await query('friends');
  expect(md).not.toContain('[link](x)');
  expect(md).not.toContain('<b>');
  expect(md).toContain('\\[link\\]');
  body = { ...self, courses: Array(129).fill(course) };
  await expect(cn().courses()).rejects.toThrow();
  body = { ...self, xpGoal: 0, xpGains: Array(2049).fill({ time: 1, xp: 0 }) };
  await expect(cn().dailyXp()).rejects.toThrow();
  for (const skills of [
    [[row], [row]],
    Array(513).fill([]),
    [[{ ...row, name: 'topic\u2028more' }]],
  ]) {
    body = { ...self, currentCourse: { ...pair, skills } };
    await expect(cn().currentCourseSkills()).rejects.toThrow();
  }
});
it.each([
  'settings',
  'language_details',
  'topics',
  'streak_goal',
  'friends',
  'shop_items',
])(
  'fails closed on protected and malformed %s responses',
  async (name: string) => {
    const args =
      name === 'language_details'
        ? { language_name: 'English' }
        : name === 'topics'
          ? { language_abbr: 'en' }
          : {};
    for (const [payload, code] of [
      [{ blockScript: 'hidden' }, 'CHALLENGE'],
      [failure(429, '0'), 'RATE_LIMIT'],
      [failure(401, '0'), 'AUTH'],
      [{ error: 'hidden' }, 'API_ERROR'],
      ['hidden', 'INVALID_BODY'],
      [
        { id: 99, username: 'hidden' },
        ['friends', 'shop_items'].includes(name)
          ? 'INVALID_FIELDS'
          : 'IDENTITY',
      ],
    ] as const) {
      resetClient();
      body = payload;
      const result = await callResult(
        createServer(),
        'duolingo_get_' + name,
        args,
      );
      expect(result).toMatchObject({
        isError: true,
        structuredContent: { code },
      });
      expect(JSON.stringify(result)).not.toContain('hidden');
    }
    expect(urls).toHaveLength(6);
  },
);
it('excludes missing counts from the unknown topic filter', async () => {
  body = {
    ...self,
    currentCourse: {
      ...pair,
      skills: [[{ ...row, finishedLevels: undefined }]],
    },
  };
  expect(
    await cn().topics({ language_abbr: 'en', filter: 'unknown' }),
  ).toMatchObject({ total: 0 });
});
it('refuses a region change after CN server registration', async () => {
  const server = createServer();
  vi.stubEnv('DUOLINGO_REGION', 'global');
  expect(await callTool(server, 'duolingo_get_friends')).toContain(
    'authenticated user',
  );
  expect(urls).toHaveLength(0);
});
it('rejects excessive aggregate skill counts before rendering', async () => {
  body = {
    ...self,
    currentCourse: { ...pair, skills: Array(9).fill(Array(512).fill(row)) },
  };
  await expect(cn().currentCourseSkills()).rejects.toThrow();
});

it('keeps optional SDK course fields and round-trips the displayed fallback', async () => {
  body = {
    ...self,
    currentCourseId: null,
    courses: [{ ...pair, id: 'course-A', title: null, xp: null }],
  };
  const snapshot = await cn().courses();
  expect(snapshot.currentCourseId).toBeUndefined();
  expect(snapshot.courses[0]?.title).toBeUndefined();
  expect(snapshot.courses[0]?.xp).toBeUndefined();
  expect(
    JSON.parse(await query('courses', { response_format: 'json' })),
  ).toMatchObject({
    currentCourseId: null,
    courses: [{ title: null, xp: null }],
  });
  const name = (await query('languages')).split('\n')[1]!.split(' ')[1]!;
  expect(name).toBe('en');
  expect(
    JSON.parse(await query('languages', { response_format: 'json' })),
  ).toEqual([{ name, abbreviation: 'en' }]);
  expect(await query('language_details', { language_name: name })).toContain(
    'course-A',
  );
});
it('renders terminal cursors, keeps group positions and skips empty Markdown groups', async () => {
  body = {
    ...self,
    currentCourse: {
      ...pair,
      skills: [...Array(511).fill([]), [row, { ...row, id: 'z' }]],
    },
  };
  const args = { language_abbr: 'en', limit: 1 };
  const first = await query('topics', args);
  expect(first).toContain('next\\_offset: 1');
  expect(first).toContain('511:');
  expect(first.split('\n').length).toBeLessThan(30);
  expect(await query('topics', { ...args, offset: 1 })).toContain(
    'next\\_offset: end of results',
  );
  const page = JSON.parse(
    await query('topics', { ...args, offset: 1, response_format: 'json' }),
  );
  expect(page.next_offset).toBeNull();
  expect(page.skills[511][0].id).toBe('z');
});
it('pages calendar dates and gain details while summing the full sample', async () => {
  const now = Date.parse('2026-12-30T16:30:00Z') / 1000;
  vi.spyOn(Date, 'now').mockReturnValue(now * 1000);
  for (const [tool, field, step, total] of [
    ['calendar', 'days', 86400, 2048],
    ['daily_xp_progress', 'gains_today', 1, 1801],
  ] as const) {
    body = {
      ...self,
      xpGoal: 20,
      xpGains: Array.from({ length: 2048 }, (_, i) => ({
        time: now - i * step,
        xp: 1,
      })),
    };
    const data = JSON.parse(await query(tool, { response_format: 'json' }));
    expect(data).toMatchObject({
      offset: 0,
      limit: 10,
      total,
      next_offset: 10,
    });
    expect(data[field]).toHaveLength(10);
    expect((await query(tool)).length).toBeLessThan(1200);
    const last = JSON.parse(
      await query(tool, {
        response_format: 'json',
        offset: total - 1,
        limit: 2,
      }),
    );
    expect(last.next_offset).toBeNull();
    expect(last[field]).toHaveLength(1);
    expect(await query(tool, { offset: total - 1 })).toContain(
      'end of results',
    );
    if (step === 1)
      expect(last).toMatchObject({
        observed_xp_today: 1801,
        xp_today: null,
        gains_today: [{ time: now - 1800, xp: 1 }],
      });
    else expect(last.last_observed_date).toBe(data.days[0].date);
  }
});
it('provides short, non-echoing validation guidance before HTTP', async () => {
  await expect(cn().topics({ language_abbr: 'en', limit: 21 })).rejects.toThrow(
    '1–20',
  );
  const message = await query('topics', {
    language_abbr: 'en',
    ['private\u202e' + 'x'.repeat(2048)]: 1,
  });
  expect(message).not.toMatch(/private|\u202e/);
  expect(message.length).toBeLessThan(200);
  expect(urls).toHaveLength(0);
});

it('reports an empty filtered page without invented group rows', async () => {
  body = { ...self, currentCourse: { ...pair, skills: [[], [row]] } };
  expect(
    await query('topics', { language_abbr: 'en', filter: 'unknown' }),
  ).toContain('skills: []');
});

describe('CN response headers with the Node adapter', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });
  const account = () =>
    new DuolingoClient('Fixture', 'fixture.eyJzdWIiOjQyfQ.sig', 'cn').cn!;

  // Keep Axios' Node adapter (including decompression) and replace only the socket boundary.
  function intercept(respond: (index: number, stream: PassThrough) => void) {
    let count = 0;
    return vi.spyOn(https, 'request').mockImplementation(((
      options: https.RequestOptions,
      callback: (stream: PassThrough) => void,
    ) => {
      expect(options.hostname).toBe('www.duolingo.cn');
      expect(options.method).toBe('GET');
      const index = ++count;
      const req = new Writable({
        final(done) {
          const stream = new PassThrough();
          respond(index, stream);
          callback(stream);
          done();
        },
      });
      return Object.assign(req, { setTimeout: () => req });
    }) as unknown as typeof https.request);
  }
  function headers(stream: PassThrough, statusCode: number, extra = {}) {
    Object.assign(stream, {
      statusCode,
      headers: { 'retry-after': '120', ...extra },
    });
  }
  for (const status of [429, 401, 403]) {
    const code = status === 429 ? 'RATE_LIMIT' : 'AUTH';
    it.each(['plain', 'gzip', 'cancel', 'stall', 'challenge', 'generic'])(
      `gates %s at headers across masks: ${status}`,
      async (mode) => {
        const client = account();
        const caller = new AbortController();
        let first!: PassThrough;
        const requests = intercept((index, stream) => {
          if (index > 1) {
            headers(stream, 200);
            stream.end(JSON.stringify(self));
            return;
          }
          first = stream;
          headers(
            stream,
            status,
            mode === 'gzip' ? { 'content-encoding': 'gzip' } : {},
          );
        });
        const pending = chinaCaller.run(caller.signal, () =>
          client.streakGoal(),
        );
        // Issue a distinct mask immediately, before even yielding a microtask.
        const during = client.settings().catch((e: unknown) => e);
        if (mode === 'cancel') {
          first.write('{');
          caller.abort();
        } else if (mode === 'challenge') first.end('{"blockScript":null}');
        else if (mode === 'generic') first.end('{"error":"private"}');
        else if (mode !== 'stall') {
          const bytes = JSON.stringify({ pad: 'x'.repeat(65536) });
          first.end(mode === 'gzip' ? gzipSync(bytes) : bytes);
        }
        const timeout = setTimeout(() => first.end('{}'), 1500);
        try {
          await expect(pending).rejects.toMatchObject({
            code:
              mode === 'cancel'
                ? 'CANCELLED'
                : mode === 'challenge'
                  ? 'CHALLENGE'
                  : code,
          });
          if (mode === 'stall') expect(first.writableEnded).toBe(false);
          expect(await during).toMatchObject({ code });
          await expect(client.user()).rejects.toMatchObject({
            code: mode === 'challenge' ? 'CHALLENGE' : code,
          });
          expect(requests).toHaveBeenCalledTimes(1);
        } finally {
          clearTimeout(timeout);
          first.destroy();
        }
      },
    );
  }
  it('measures Retry-After from headers and blocks a different in-flight retry', async () => {
    const now = vi.spyOn(Date, 'now').mockReturnValue(1000);
    const client = account();
    let held!: PassThrough;
    const requests = intercept((i, stream) => {
      if (i === 1) {
        headers(stream, 503, { 'retry-after': '0' });
        stream.end('{}');
      } else if (i === 2) {
        headers(stream, 429);
        held = stream;
      } else {
        headers(stream, 200);
        stream.end(JSON.stringify(self));
      }
    });
    const retry = client.settings().catch((e: unknown) => e);
    const stop = client.user().catch((e: unknown) => e);
    now.mockReturnValue(2000);
    expect(await retry).toMatchObject({ code: 'RATE_LIMIT' });
    held.end('{}');
    expect(await stop).toMatchObject({ code: 'RATE_LIMIT' });
    now.mockReturnValue(120999);
    await expect(client.user()).rejects.toMatchObject({ code: 'RATE_LIMIT' });
    expect(requests).toHaveBeenCalledTimes(2);
    now.mockReturnValue(121000);
    await expect(client.user()).resolves.toEqual(self);
  });
  it.each([
    [206, {}],
    [200, { 'content-range': 'bytes 0-15/300' }],
    [200, { 'Content-Range': 'bytes 0-15/300' }],
  ] as const)(
    'rejects partial HTTP %i before accepting a valid profile',
    async (status, extra) => {
      const requests = intercept((_, stream) => {
        headers(stream, status, extra);
        stream.end(JSON.stringify(self));
      });
      await expect(account().user()).rejects.toMatchObject({
        code: 'INVALID_BODY',
      });
      expect(requests).toHaveBeenCalledTimes(1);
    },
  );
});
