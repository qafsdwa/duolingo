import axios, { AxiosError, type AxiosAdapter } from 'axios';
import { chinaCaller } from '../../src/client/china.js';
import { getClient, resetClient } from '../../src/client/duolingo.js';
import { createServer } from '../../src/mcp.js';
import { callTool, callResult } from '../helpers.js';

const now = Date.parse('2028-03-01T16:00:00Z') / 1000;
const start = '2028-02-29';
const first = Date.parse(start) / 1000;
const row = {
  userId: 42,
  date: first,
  gainedXp: 0,
  dailyGoalXp: null,
  numSessions: null,
  totalSessionTime: 0,
  frozen: false,
  extra: 'private',
};
const section = {
  index: 9,
  type: 'regular',
  debugName: 'Intro',
  completedUnits: 1,
  totalUnits: 2,
  units: [
    { unitIndex: 8, teachingObjective: null },
    { unitIndex: 3, teachingObjective: 'Tea\nplease', extra: 'private' },
  ],
};
const other = {
  ...section,
  index: 2,
  completedUnits: 0,
  totalUnits: 1,
  units: [{ unitIndex: 19, teachingObjective: 'Soup' }],
};
function path(...pathSectioned: unknown[]) {
  return {
    id: 42,
    username: 'Fixture',
    currentCourse: {
      fromLanguage: 'zh',
      learningLanguage: 'en',
      pathSectioned,
    },
  };
}

let data: unknown;
const requests: string[] = [];
const create = axios.create.bind(axios);
const base = 'https://www.duolingo.cn/2023-05-23/users/42';
const mask =
  'id,username,currentCourse{learningLanguage,fromLanguage,pathSectioned{index,debugName,completedUnits,totalUnits,type,units{unitIndex,teachingObjective}}}';
const adapter: AxiosAdapter = async (config) => {
  requests.push(config.url!);
  expect(config).toMatchObject({
    method: 'get',
    maxRedirects: 0,
    proxy: false,
    timeout: 10000,
    maxContentLength: config.url!.includes('xp_summaries') ? 65536 : 2097152,
  });
  if (data instanceof Error) throw data;
  return { config, data, headers: {}, status: 200, statusText: 'OK' };
};
beforeEach(() => {
  vi.spyOn(Date, 'now').mockReturnValue(now * 1000);
  vi.stubEnv('DUOLINGO_REGION', 'cn');
  vi.stubEnv('DUOLINGO_USERNAME', 'fixture');
  vi.stubEnv(
    'DUOLINGO_JWT',
    `fixture.${Buffer.from('{"sub":42}').toString('base64url')}.sig`,
  );
  vi.spyOn(axios, 'create').mockImplementation((config) =>
    create({ ...config, adapter }),
  );
  requests.length = 0;
  data = path(section, other);
});
afterEach(() => {
  resetClient();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});
const cn = () => getClient().cn!;
const xp = 'duolingo_get_xp_summaries';
const course = 'duolingo_get_course_path';

it('preserves UTC date keys, raw seconds, gaps and zero vs null without owner or extra fields', async () => {
  data = { summaries: [row, { ...row, date: now, gainedXp: null }] };
  const result = await cn().xpSummaries(start);
  expect(requests).toEqual([base + '/xp_summaries?startDate=2028-02-29']);
  expect(result).toMatchObject({
    start_date: start,
    end_date: '2028-03-01',
    as_of_unix_seconds: now,
    summaries: [
      { date: now, utc_date: '2028-03-01', gainedXp: null },
      { date: first, utc_date: start, gainedXp: 0, frozen: false },
    ],
  });
  expect(JSON.stringify(result)).not.toMatch(/userId|private|Fixture/);
  const text = await callTool(createServer(), xp, { start_date: start });
  expect(text).toContain('gainedXp=0, dailyGoalXp=unknown');
  expect(text).toContain('frozen=false');
  expect(text).not.toMatch(/userId|private/);
});

it('accepts inclusive oldest date, missing days and adjacent seconds across UTC midnight', async () => {
  data = { summaries: [{ ...row, date: first - 1 }, row] };
  const result = await cn().xpSummaries('2028-01-31');
  expect(result.summaries.map((x) => x.utc_date)).toEqual([
    start,
    '2028-02-28',
  ]);
  data = { summaries: [{ ...row, date: now }] };
  expect((await cn().xpSummaries('2028-03-01')).summaries).toHaveLength(1);
});
it.each([
  '2028-01-30',
  '2028-03-02',
  '2028-02-30',
  '2028-02-00',
  '2028-2-29',
  '2028-02-29&x=1',
])('rejects %s before HTTP', async (date) => {
  await expect(cn().xpSummaries(date)).rejects.toMatchObject({
    code: 'INVALID_FIELDS',
  });
  expect(requests).toHaveLength(0);
});
it.each([
  {},
  { summaries: Array(33).fill(row) },
  { summaries: [row, row] },
  ...[
    { date: first + 1 },
    { date: first - 1 },
    { date: Date.parse('2028-03-02') / 1000 },
    { date: first * 1000 },
    { date: 1.5 },
    { userId: '42' },
    { userId: undefined },
    { dailyGoalXp: undefined },
    { gainedXp: -1 },
    { numSessions: 0.1 },
    { totalSessionTime: 2 ** 53 },
    { frozen: 0 },
  ].map((changes) => ({ summaries: [row, { ...row, date: now, ...changes }] })),
])('fails closed on invalid history %#', async (body) => {
  data = body;
  await expect(cn().xpSummaries(start)).rejects.toMatchObject({
    code: 'INVALID_FIELDS',
  });
});
it('rejects another owner anywhere, challenges and echoed errors without data', async () => {
  for (const [body, code] of [
    [{ summaries: [row, { ...row, date: now, userId: 71 }] }, 'IDENTITY'],
    [{ blockScript: 'private' }, 'CHALLENGE'],
    [{ error: 'private', summaries: [row] }, 'API_ERROR'],
    ['private', 'INVALID_BODY'],
  ] as const) {
    resetClient();
    data = body;
    const result = await callResult(createServer(), xp, { start_date: start });
    expect(result).toMatchObject({
      isError: true,
      structuredContent: { code },
    });
    expect(JSON.stringify(result)).not.toMatch(/private|userId|71/);
  }
});
it('shares the full path GET across different pages, retaining server order and reported indices', async () => {
  const [all, page, last] = await Promise.all([
    cn().coursePath(),
    cn().coursePath({ section_index: 9, limit: 1 }),
    cn().coursePath({ section_index: 9, offset: 1 }),
  ]);
  expect(requests).toEqual([base + '?fields=' + mask]);
  expect(all).toMatchObject({
    fromLanguage: 'zh',
    learningLanguage: 'en',
    status_reported: false,
    sections: [
      { index: 9, debugName: 'Intro', completedUnits: 1, totalUnits: 2 },
      { index: 2 },
    ],
  });
  expect(JSON.stringify(all)).not.toMatch(
    /unitIndex|username|currentUnit|teachingObjective/,
  );
  expect(page).toMatchObject({
    offset: 0,
    next_offset: 1,
    units: [{ unitIndex: 8, teachingObjective: null }],
  });
  expect(last).toMatchObject({
    next_offset: null,
    units: [{ unitIndex: 3, teachingObjective: 'Tea\nplease' }],
  });
  expect(JSON.stringify(last)).not.toContain('private');
  expect(await callTool(createServer(), course)).toContain('Section 9 · Intro');
  const text = await callTool(createServer(), course, { section_index: 9 });
  expect(text).toContain('Unit 8 — unknown objective');
  expect(text).toContain('Unit 3 — Tea please');
  expect(requests).toHaveLength(3);
});
it.each([
  { offset: 0 },
  { limit: 1 },
  { section_index: -1 },
  { section_index: 0, limit: 21 },
  { section_index: 1, offset: 0.1 },
])('rejects invalid path input %# locally', async (query) => {
  await expect(cn().coursePath(query)).rejects.toMatchObject({
    code: 'INVALID_FIELDS',
  });
  expect(requests).toHaveLength(0);
});
it('refuses missing sections, invalid offsets and owner mismatches', async () => {
  await expect(cn().coursePath({ section_index: 0 })).rejects.toThrow(
    'matching',
  );
  await expect(
    cn().coursePath({ section_index: 9, offset: 2 }),
  ).rejects.toThrow('offset');
  data = { ...path(section), username: 'other' };
  await expect(cn().coursePath()).rejects.toMatchObject({ code: 'IDENTITY' });
});
it.each([
  path(),
  path(section, section),
  path(section, { ...section, index: 1 }),
  ...[
    { completedUnits: 2 },
    { totalUnits: 2 },
    { type: null },
    { debugName: '' },
    { status: 'active' },
    { index: 1.5 },
    { units: [{ unitIndex: 1 }] },
    { units: [{ unitIndex: 3, teachingObjective: 42 }] },
    { units: [{ unitIndex: 5, teachingObjective: 'x'.repeat(513) }] },
  ].map((fields) => path(section, { ...other, ...fields })),
])('validates unselected nested data %#', async (body) => {
  data = body;
  await expect(
    cn().coursePath({ section_index: 9, limit: 1 }),
  ).rejects.toMatchObject({ code: 'INVALID_FIELDS' });
});
it('limits large sections without treating positions as IDs', async () => {
  data = path({
    ...section,
    totalUnits: 500,
    units: Array.from({ length: 500 }, (_, i) => ({
      unitIndex: 100 + i,
      teachingObjective: 'read',
    })),
  });
  const result = await cn().coursePath({
    section_index: 9,
    offset: 40,
    limit: 20,
  });
  expect(result).toMatchObject({ next_offset: 60 });
  if (!('units' in result)) throw Error('missing units');
  expect(result.units).toHaveLength(20);
  expect(result.units[0]?.unitIndex).toBe(140);
});
it('stops oversized reads immediately and removes pending failures', async () => {
  data = new AxiosError('private', 'ERR_BAD_RESPONSE');
  await expect(cn().coursePath()).rejects.toMatchObject({
    code: 'INVALID_BODY',
  });
  data = path(section);
  await expect(cn().coursePath()).resolves.toHaveProperty('sections');
  expect(requests).toHaveLength(2);
});
it('detaches one cancelled waiter and separates different start dates', async () => {
  data = { summaries: [row] };
  const controller = new AbortController();
  const pending = chinaCaller.run(controller.signal, () =>
    cn().xpSummaries(start),
  );
  const other = cn().xpSummaries(start);
  const earlier = cn().xpSummaries('2028-02-28');
  controller.abort();
  await expect(pending).rejects.toThrow('cancelled');
  await Promise.all([other, earlier]);
  expect(requests).toHaveLength(2);
});
it('rejects injected identity and routing at protocol boundary', async () => {
  for (const name of [course, xp]) {
    const result = await callResult(createServer(), name, {
      ...(name === xp ? { start_date: start } : {}),
      username: 'other',
      url: 'private',
    });
    expect(result.isError).toBe(true);
  }
  expect(requests).toHaveLength(0);
});

it('rejects sections and units over the local structural limits', async () => {
  for (const body of [
    path(...Array(65).fill(section)),
    path({
      ...section,
      totalUnits: 1025,
      units: Array.from({ length: 1025 }, (_, unitIndex) => ({
        unitIndex,
        teachingObjective: null,
      })),
    }),
  ]) {
    data = body;
    await expect(cn().coursePath()).rejects.toMatchObject({
      code: 'INVALID_FIELDS',
    });
  }
});
it('rejects malformed source and target codes even with a valid owner', async () => {
  for (const codes of [{ learningLanguage: null }, { fromLanguage: 'z/h' }]) {
    const body = path(section);
    data = { ...body, currentCourse: { ...body.currentCourse, ...codes } };
    await expect(cn().coursePath()).rejects.toMatchObject({
      code: 'INVALID_FIELDS',
    });
  }
});
it('accepts same request when its response crosses UTC midnight', async () => {
  vi.mocked(Date.now).mockReturnValue((first - 1) * 1000);
  data = { summaries: [row] };
  const pending = cn().xpSummaries('2028-02-28');
  vi.mocked(Date.now).mockReturnValue(first * 1000);
  await expect(pending).resolves.toMatchObject({
    end_date: start,
    summaries: [{ utc_date: start }],
  });
});

it('accepts an empty observed window without implying zero or row identity', async () => {
  data = { summaries: [] };
  expect(await cn().xpSummaries(start)).toMatchObject({
    summaries: [],
    row_identity_verified: false,
  });
  expect(await callTool(createServer(), xp, { start_date: start })).toContain(
    'No summaries returned',
  );
});
it.each([null, [], 4, true])(
  'rejects nonobject XP payload %# without misclassifying as challenge',
  async (body) => {
    data = body;
    await expect(cn().xpSummaries(start)).rejects.toMatchObject({
      code: 'INVALID_BODY',
    });
  },
);
it.each(['\u009b31m', '\u001b', '\u007f', '\u202e', '\u2067'])(
  'rejects unsafe text in CN path labels and objectives %#',
  async (bad: string) => {
    for (const body of [
      path({ ...section, debugName: 'Intro' + bad }),
      path({ ...section, type: 'type' + bad }),
      path({
        ...other,
        units: [{ unitIndex: 19, teachingObjective: 'Soup' + bad }],
      }),
    ]) {
      data = body;
      await expect(cn().coursePath()).rejects.toMatchObject({
        code: 'INVALID_FIELDS',
      });
    }
  },
);
it('renders a blank objective as unknown without asserting an objective', async () => {
  data = path({
    ...other,
    units: [{ unitIndex: 19, teachingObjective: '   ' }],
  });
  expect(
    await callTool(createServer(), course, { section_index: 2 }),
  ).toContain('unknown objective');
});
it('accepts a date key within the response UTC day even when the raw timestamp is later that day', async () => {
  data = { summaries: [{ ...row, date: now + 1 }] };
  await expect(cn().xpSummaries(start)).resolves.toMatchObject({
    end_date: '2028-03-01',
  });
});
