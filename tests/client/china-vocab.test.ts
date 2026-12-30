import https from 'node:https';
import { PassThrough, Writable } from 'node:stream';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import axios, { type AxiosAdapter } from 'axios';
import { DuolingoClient, getClient, resetClient } from '../../src/index.js';
import { createServer } from '../../src/mcp.js';
import { callTool } from '../helpers.js';
import {
  assertChinaVocabPost,
  chinaWordsLanguage,
  learnedLexemesPath,
  progressedSkills,
  projectLearnedLexemes,
  projectLexemeCount,
  wordsListSupported,
} from '../../src/client/china-vocab.js';
import { main } from '../../src/cli/program.js';
import { chinaKnownWords } from '../../src/views/china.js';

const self = { id: 42, username: 'Fixture' };
const pair = { learningLanguage: 'en', fromLanguage: 'zh' };
const skill = {
  id: 'skill-a',
  name: 'Basics',
  finishedLevels: 1,
  finishedLessons: 2,
  levels: 3,
};
const catalogue = {
  wordsListView: { supportedCourses: { en: ['zh-CN', 'fr'] } },
  wordsPracticeSession: { supportedCourses: { en: ['zh-CN'] } },
};
const lexeme = {
  text: 'hello',
  translations: ['你好'],
  audioURL: 'https://cdn.example.invalid/a.mp3',
  isNew: true,
};
const page = (start = 0, next: number | null = 1, limit = 1) => ({
  learnedLexemes: [lexeme],
  pagination: {
    totalLexemes: 2,
    requestedPageSize: limit,
    pageSize: 1,
    previousStartIndex: start === 0 ? null : 0,
    nextStartIndex: next,
  },
});

interface Call {
  method?: string;
  url?: string;
  data?: unknown;
}
const calls: Call[] = [];
const create = axios.create.bind(axios);
let route: (call: Call) => unknown;

const adapter: AxiosAdapter = async (config) => {
  const data =
    typeof config.data === 'string' ? JSON.parse(config.data) : config.data;
  const call = { method: config.method, url: config.url, data };
  calls.push(call);
  expect(config.maxRedirects).toBe(0);
  expect(config.proxy).toBe(false);
  const payload = route(call);
  if (payload instanceof Error) throw payload;
  return {
    config,
    data: payload,
    headers: {},
    status: 200,
    statusText: 'OK',
  };
};

function skillsBody(
  rows: Record<string, unknown>[] = [skill],
  language = pair,
) {
  return {
    ...self,
    currentCourse: { ...language, skills: [rows] },
  };
}

beforeEach(() => {
  calls.length = 0;
  vi.stubEnv('DUOLINGO_USERNAME', 'fixture');
  vi.stubEnv(
    'DUOLINGO_JWT',
    'fixture.' + Buffer.from('{"sub":42}').toString('base64url') + '.sig',
  );
  vi.stubEnv('DUOLINGO_REGION', 'cn');
  vi.spyOn(axios, 'create').mockImplementation((config) =>
    create({ ...config, adapter }),
  );
  route = ({ url }) => {
    if (url?.includes('supported-courses')) return catalogue;
    if (url?.includes('learned-lexemes/count')) return { lexemeCount: 2 };
    if (url?.includes('learned-lexemes')) return page(0, 1, 10);
    if (url?.includes('skills{')) return skillsBody();
    return self;
  };
});

afterEach(() => {
  resetClient();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

const cn = () => getClient().cn!;

describe('CN vocabulary helpers', () => {
  it('normalizes only zh to zh-CN for the catalogue check', () => {
    expect(chinaWordsLanguage('zh')).toBe('zh-CN');
    expect(chinaWordsLanguage('zh-CN')).toBe('zh-CN');
    expect(chinaWordsLanguage('en')).toBe('en');
    expect(wordsListSupported(catalogue, 'en', 'zh')).toBe(true);
    expect(wordsListSupported(catalogue, 'zh', 'en')).toBe(false);
    expect(
      wordsListSupported(
        { wordsListView: { supportedCourses: { en: ['zh'] } } },
        'en',
        'zh',
      ),
    ).toBe(false);
    expect(() => wordsListSupported({ wordsListView: {} }, 'en', 'zh')).toThrow(
      'invalid CN fields',
    );
    expect(() =>
      wordsListSupported(
        { wordsListView: { supportedCourses: { en_US: ['zh-CN'] } } },
        'en',
        'zh',
      ),
    ).toThrow('invalid CN fields');
    expect(() =>
      wordsListSupported(
        { wordsListView: { supportedCourses: { en: ['zh_CN'] } } },
        'en',
        'zh',
      ),
    ).toThrow('invalid CN fields');
  });

  it('maps null skill counts to zero and drops idle skills', () => {
    expect(
      progressedSkills({
        ...pair,
        skills: [
          [
            { ...skill, finishedLevels: null, finishedLessons: null },
            { ...skill, id: 'b', finishedLevels: null, finishedLessons: 1 },
            { ...skill, id: 'c', finishedLevels: 0, finishedLessons: 0 },
          ],
        ],
      }),
    ).toEqual([
      {
        finishedLevels: 0,
        finishedSessions: 1,
        skillId: { id: 'b' },
      },
    ]);
  });

  it('allowlists only bounded learned-lexemes POST paths and bodies', () => {
    const list = learnedLexemesPath(42, 'en', 'zh', {
      sortBy: 'ALPHABETICAL',
      startIndex: 0,
      limit: 10,
    });
    const count = learnedLexemesPath(42, 'en', 'zh');
    const body = {
      lastTotalLexemeCount: 0,
      progressedSkills: progressedSkills({ ...pair, skills: [[skill]] }),
    };
    expect(assertChinaVocabPost(list, body)).toEqual(body);
    expect(
      assertChinaVocabPost(count, { progressedSkills: body.progressedSkills }),
    ).toEqual({ progressedSkills: body.progressedSkills });
    expect(() =>
      assertChinaVocabPost('https://www.duolingo.cn/2017-06-30/sessions', body),
    ).toThrow('learned-lexemes');
    expect(() =>
      assertChinaVocabPost(list, { ...body, lastTotalLexemeCount: 3 }),
    ).toThrow('invalid CN fields');
    expect(() => learnedLexemesPath(42, 'en/zh', 'zh')).toThrow(
      'Unsupported CN language',
    );
    expect(() =>
      learnedLexemesPath(42, 'en', 'zh', {
        sortBy: 'LEARNED_DATE',
        startIndex: 0,
        limit: 21,
      }),
    ).toThrow('Invalid CN vocabulary page');
    expect(() =>
      learnedLexemesPath(42, 'en', 'zh', {
        sortBy: 'NEWEST' as 'LEARNED_DATE',
        startIndex: 0,
        limit: 10,
      }),
    ).toThrow('Invalid CN vocabulary page');
    expect(() =>
      learnedLexemesPath(42, 'en', 'zh', {
        sortBy: 'LEARNED_DATE',
        startIndex: -1,
        limit: 10,
      }),
    ).toThrow('Invalid CN vocabulary page');
    expect(() =>
      learnedLexemesPath(42, 'en', 'zh', {
        sortBy: 'LEARNED_DATE',
        startIndex: 10_001,
        limit: 10,
      }),
    ).toThrow('Invalid CN vocabulary page');
  });

  it('projects bounded lexemes and rejects inconsistent pages', () => {
    const course = { ...pair, skills: [[skill]] };
    const projected = projectLearnedLexemes(page(), course, {
      sortBy: 'LEARNED_DATE',
      offset: 0,
      limit: 1,
    });
    expect(projected.learnedLexemes).toEqual([
      { text: 'hello', translations: ['你好'], isNew: true },
    ]);
    expect(JSON.stringify(projected)).not.toContain('cdn.example');
    expect(projectLexemeCount({ lexemeCount: 2 }, course).lexemeCount).toBe(2);
    expect(() => projectLexemeCount({ lexemeCount: -1 }, course)).toThrow(
      'invalid CN fields',
    );
    expect(() =>
      projectLearnedLexemes(
        { ...page(), pagination: { ...page().pagination, pageSize: 2 } },
        course,
        { sortBy: 'LEARNED_DATE', offset: 0, limit: 1 },
      ),
    ).toThrow('Inconsistent');
    expect(() =>
      projectLearnedLexemes(page(2, null), course, {
        sortBy: 'LEARNED_DATE',
        offset: 2,
        limit: 1,
      }),
    ).toThrow('offset outside');
    expect(() =>
      projectLearnedLexemes(page(0, 0), course, {
        sortBy: 'LEARNED_DATE',
        offset: 0,
        limit: 1,
      }),
    ).toThrow('skipped or overlapped');
    expect(() =>
      projectLearnedLexemes(
        {
          learnedLexemes: Array.from({ length: 21 }, () => lexeme),
          pagination: page().pagination,
        },
        course,
        { sortBy: 'LEARNED_DATE', offset: 0, limit: 1 },
      ),
    ).toThrow('invalid CN fields');
  });

  it('rejects skipped items, premature termination and inconsistent cursors', () => {
    const course = { ...pair, skills: [[skill]] };
    const sample = (
      items: number,
      pagination: Record<string, number | null>,
    ) => ({
      learnedLexemes: Array.from({ length: items }, () => lexeme),
      pagination,
    });
    expect(() =>
      projectLearnedLexemes(
        sample(1, {
          totalLexemes: 3,
          requestedPageSize: 1,
          pageSize: 1,
          previousStartIndex: null,
          nextStartIndex: 2,
        }),
        course,
        { sortBy: 'LEARNED_DATE', offset: 0, limit: 1 },
      ),
    ).toThrow('skipped or overlapped');
    expect(() =>
      projectLearnedLexemes(
        sample(1, {
          totalLexemes: 3,
          requestedPageSize: 1,
          pageSize: 1,
          previousStartIndex: null,
          nextStartIndex: null,
        }),
        course,
        { sortBy: 'LEARNED_DATE', offset: 0, limit: 1 },
      ),
    ).toThrow('ended before the reported total');
    expect(() =>
      projectLearnedLexemes(
        sample(1, {
          totalLexemes: 2,
          requestedPageSize: 1,
          pageSize: 1,
          previousStartIndex: 0,
          nextStartIndex: 1,
        }),
        course,
        { sortBy: 'LEARNED_DATE', offset: 0, limit: 1 },
      ),
    ).toThrow('Inconsistent CN vocabulary page');
    expect(() =>
      projectLearnedLexemes(
        sample(1, {
          totalLexemes: 3,
          requestedPageSize: 1,
          pageSize: 1,
          previousStartIndex: null,
          nextStartIndex: 2,
        }),
        course,
        { sortBy: 'LEARNED_DATE', offset: 1, limit: 1 },
      ),
    ).toThrow('Inconsistent CN vocabulary page');
    expect(() =>
      projectLearnedLexemes(
        sample(2, {
          totalLexemes: 2,
          requestedPageSize: 2,
          pageSize: 2,
          previousStartIndex: null,
          nextStartIndex: 2,
        }),
        course,
        { sortBy: 'LEARNED_DATE', offset: 0, limit: 2 },
      ),
    ).toThrow('ended before the reported total');
    expect(
      projectLearnedLexemes(
        sample(1, {
          totalLexemes: 2,
          requestedPageSize: 1,
          pageSize: 1,
          previousStartIndex: 0,
          nextStartIndex: null,
        }),
        course,
        { sortBy: 'LEARNED_DATE', offset: 1, limit: 1 },
      ).next_offset,
    ).toBeNull();
    expect(() =>
      projectLearnedLexemes(
        {
          learnedLexemes: [],
          pagination: {
            totalLexemes: 3,
            requestedPageSize: 1,
            pageSize: 0,
            previousStartIndex: null,
            nextStartIndex: 0,
          },
        },
        course,
        { sortBy: 'LEARNED_DATE', offset: 0, limit: 1 },
      ),
    ).toThrow('did not advance');
    expect(() =>
      projectLearnedLexemes(
        sample(2, {
          totalLexemes: 1,
          requestedPageSize: 2,
          pageSize: 2,
          previousStartIndex: null,
          nextStartIndex: null,
        }),
        course,
        { sortBy: 'LEARNED_DATE', offset: 0, limit: 2 },
      ),
    ).toThrow('Inconsistent CN vocabulary page');
  });

  it('rejects next-page cursors beyond the offset bound or total', () => {
    const course = { ...pair, skills: [[skill]] };
    const items = Array.from({ length: 10 }, () => lexeme);
    expect(() =>
      projectLearnedLexemes(
        {
          learnedLexemes: items,
          pagination: {
            totalLexemes: 20_000,
            requestedPageSize: 10,
            pageSize: 10,
            previousStartIndex: 9_980,
            nextStartIndex: 10_001,
          },
        },
        course,
        { sortBy: 'LEARNED_DATE', offset: 9_991, limit: 10 },
      ),
    ).toThrow('out of range');
    expect(() =>
      projectLearnedLexemes(
        {
          learnedLexemes: [lexeme],
          pagination: {
            totalLexemes: 3,
            requestedPageSize: 1,
            pageSize: 1,
            previousStartIndex: null,
            nextStartIndex: 4,
          },
        },
        course,
        { sortBy: 'LEARNED_DATE', offset: 0, limit: 1 },
      ),
    ).toThrow('out of range');
    expect(
      projectLearnedLexemes(
        {
          learnedLexemes: items,
          pagination: {
            totalLexemes: 20_000,
            requestedPageSize: 10,
            pageSize: 10,
            previousStartIndex: 9_980,
            nextStartIndex: 10_000,
          },
        },
        course,
        { sortBy: 'LEARNED_DATE', offset: 9_990, limit: 10 },
      ).next_offset,
    ).toBe(10_000);
  });
});

describe('CN learned vocabulary client', () => {
  it('checks zh-CN support, posts bounded queries and preserves page fields', async () => {
    route = ({ url, method, data }) => {
      if (url?.includes('supported-courses')) {
        expect(method).toBe('get');
        return catalogue;
      }
      if (url?.includes('/courses/en/zh/learned-lexemes/count')) {
        expect(method).toBe('post');
        expect(data).toEqual({
          progressedSkills: [
            {
              finishedLevels: 1,
              finishedSessions: 2,
              skillId: { id: 'skill-a' },
            },
          ],
        });
        return { lexemeCount: 2 };
      }
      if (url?.includes('sortBy=ALPHABETICAL&startIndex=1&limit=1')) {
        expect(method).toBe('post');
        expect(url).toContain('/courses/en/zh/learned-lexemes?');
        expect(data).toMatchObject({ lastTotalLexemeCount: 0 });
        return page(1, null);
      }
      if (url?.includes('skills{')) return skillsBody();
      return self;
    };
    await expect(
      cn().learnedLexemes({
        language_abbr: 'en',
        sort_by: 'ALPHABETICAL',
        offset: 1,
        limit: 1,
      }),
    ).resolves.toMatchObject({
      sort_by: 'ALPHABETICAL',
      offset: 1,
      next_offset: null,
      learnedLexemes: [{ text: 'hello', translations: ['你好'], isNew: true }],
    });
    await expect(
      cn().learnedLexemeCount({ language_abbr: 'en' }),
    ).resolves.toMatchObject({ lexemeCount: 2 });
    await expect(
      cn().learnedLexemeCount({
        language_abbr: 'en',
        offset: 0,
      } as never),
    ).rejects.toThrow('invalid CN fields');
    await expect(
      cn().learnedLexemeCount({
        language_abbr: 'en',
        limit: 10,
      } as never),
    ).rejects.toThrow('invalid CN fields');
    await expect(
      cn().learnedLexemeCount({
        language_abbr: 'en',
        sort_by: 'ALPHABETICAL',
      } as never),
    ).rejects.toThrow('invalid CN fields');
    await expect(
      cn().learnedLexemeCount({
        language_abbr: 'en',
        extra: true,
      } as never),
    ).rejects.toThrow('invalid CN fields');
    expect(calls.some((call) => call.method === 'post')).toBe(true);
    expect(calls.every((call) => call.url?.includes('www.duolingo.cn'))).toBe(
      true,
    );
  });

  it('sends null finished counts as zero in progressedSkills', async () => {
    route = ({ url, data }) => {
      if (url?.includes('supported-courses')) return catalogue;
      if (url?.includes('learned-lexemes')) {
        expect(data).toEqual({
          lastTotalLexemeCount: 0,
          progressedSkills: [
            {
              finishedLevels: 0,
              finishedSessions: 1,
              skillId: { id: 'skill-a' },
            },
          ],
        });
        return {
          learnedLexemes: [{ ...lexeme, isNew: false }],
          pagination: {
            totalLexemes: 1,
            requestedPageSize: 10,
            pageSize: 1,
            previousStartIndex: null,
            nextStartIndex: null,
          },
        };
      }
      if (url?.includes('skills{'))
        return skillsBody([
          { ...skill, finishedLevels: null, finishedLessons: 1 },
        ]);
      return self;
    };
    await expect(
      cn().learnedLexemes({ language_abbr: 'en' }),
    ).resolves.toMatchObject({
      learnedLexemes: [{ text: 'hello', isNew: false }],
    });
  });

  it('refuses unsupported pairs and other languages before POST', async () => {
    await expect(cn().learnedLexemes({ language_abbr: 'fr' })).rejects.toThrow(
      'current course language',
    );
    expect(calls.some((call) => call.method === 'post')).toBe(false);
    await expect(
      cn().learnedLexemes({ language_abbr: 'en', username: 'other' }),
    ).rejects.toThrow('authenticated');
    route = ({ url }) => {
      if (url?.includes('supported-courses'))
        return { wordsListView: { supportedCourses: { en: ['fr'] } } };
      if (url?.includes('skills{')) return skillsBody();
      return self;
    };
    resetClient();
    calls.length = 0;
    await expect(cn().learnedLexemes({ language_abbr: 'en' })).rejects.toThrow(
      'does not support',
    );
    expect(calls.some((call) => call.method === 'post')).toBe(false);
  });

  it('does not retry a failed vocabulary POST', async () => {
    let posts = 0;
    route = ({ url, method }) => {
      if (url?.includes('supported-courses')) return catalogue;
      if (url?.includes('skills{')) return skillsBody();
      if (method === 'post') {
        posts++;
        return Object.assign(new Error('gateway'), {
          isAxiosError: true,
          response: { status: 503, data: {}, headers: {} },
        });
      }
      return self;
    };
    await expect(
      cn().learnedLexemes({ language_abbr: 'en' }),
    ).rejects.toThrow();
    expect(posts).toBe(1);
  });

  it('rejects oversized lexeme text, offset and extra MCP arguments', async () => {
    await expect(
      cn().learnedLexemes({ language_abbr: 'en', offset: 10_001 }),
    ).rejects.toThrow('offset');
    route = ({ url }) => {
      if (url?.includes('supported-courses')) return catalogue;
      if (url?.includes('learned-lexemes'))
        return {
          learnedLexemes: [
            { ...lexeme, text: 'x'.repeat(257), translations: ['你好'] },
          ],
          pagination: {
            totalLexemes: 1,
            requestedPageSize: 10,
            pageSize: 1,
            previousStartIndex: null,
            nextStartIndex: null,
          },
        };
      if (url?.includes('skills{')) return skillsBody();
      return self;
    };
    await expect(cn().learnedLexemes({ language_abbr: 'en' })).rejects.toThrow(
      'invalid CN fields',
    );
    expect(
      await callTool(createServer(), 'duolingo_get_known_words', {
        language_abbr: 'en',
        url: 'https://example.invalid',
      }),
    ).toMatch(/listed CN arguments|Error/);
  });
});

describe('CN vocabulary MCP and CLI', () => {
  it('returns a bounded known_words page through MCP', async () => {
    route = ({ url }) => {
      if (url?.includes('supported-courses')) return catalogue;
      if (url?.includes('learned-lexemes')) return page();
      if (url?.includes('skills{')) return skillsBody();
      return self;
    };
    const text = await callTool(createServer(), 'duolingo_get_known_words', {
      language_abbr: 'en',
      limit: 1,
      response_format: 'json',
    });
    expect(text).toContain('"text": "hello"');
    expect(text).toContain('"isNew": true');
    expect(text).not.toContain('cdn.example');
  });

  it('rejects chinaKnownWords outside CN', async () => {
    vi.stubEnv('DUOLINGO_REGION', 'global');
    resetClient();
    await expect(chinaKnownWords({ language_abbr: 'en' })).rejects.toThrow(
      'requires CN',
    );
  });

  it('runs CN known-words on the CLI and rejects Global sort options', async () => {
    route = ({ url }) => {
      if (url?.includes('supported-courses')) return catalogue;
      if (url?.includes('learned-lexemes')) return page();
      if (url?.includes('skills{')) return skillsBody();
      return self;
    };
    const stdout: string[] = [];
    const stderr: string[] = [];
    const out = vi
      .spyOn(process.stdout, 'write')
      .mockImplementation((chunk) => {
        stdout.push(String(chunk));
        return true;
      });
    const err = vi
      .spyOn(process.stderr, 'write')
      .mockImplementation((chunk) => {
        stderr.push(String(chunk));
        return true;
      });
    try {
      expect(
        await main([
          'known-words',
          'en',
          '--limit',
          '1',
          '--sort-by',
          'ALPHABETICAL',
        ]),
      ).toBe(0);
      expect(stdout.join('')).toContain('hello');
      vi.stubEnv('DUOLINGO_REGION', 'global');
      resetClient();
      expect(
        await main(['known-words', 'en', '--sort-by', 'ALPHABETICAL']),
      ).toBe(1);
      expect(stderr.join('')).toContain('Sort options require CN');
      vi.stubEnv('DUOLINGO_REGION', 'cn');
      resetClient();
      stderr.length = 0;
      const marker = 'UNTRUSTED_SORT_VALUE_<script>';
      expect(await main(['known-words', 'en', '--sort-by', marker])).toBe(1);
      expect(stderr.join('')).toContain('LEARNED_DATE or ALPHABETICAL');
      expect(stderr.join('')).not.toContain(marker);
      expect(stderr.join('')).not.toContain('UNTRUSTED_SORT_VALUE');
    } finally {
      out.mockRestore();
      err.mockRestore();
    }
  });
});

describe('CN vocabulary response-header gates', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.stubEnv('DUOLINGO_USERNAME', 'fixture');
    vi.stubEnv('DUOLINGO_JWT', 'fixture.eyJzdWIiOjQyfQ.sig');
    vi.stubEnv('DUOLINGO_REGION', 'cn');
  });
  const account = () =>
    new DuolingoClient('Fixture', 'fixture.eyJzdWIiOjQyfQ.sig', 'cn').cn!;

  function intercept(
    respond: (
      index: number,
      stream: PassThrough,
      options: https.RequestOptions,
    ) => void,
  ) {
    let count = 0;
    return vi.spyOn(https, 'request').mockImplementation(((
      options: https.RequestOptions,
      callback: (stream: PassThrough) => void,
    ) => {
      expect(options.hostname).toBe('www.duolingo.cn');
      expect(['GET', 'POST']).toContain(options.method);
      const index = ++count;
      const req = new Writable({
        write(_chunk, _enc, done) {
          done();
        },
        final(done) {
          const stream = new PassThrough();
          respond(index, stream, options);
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

  function bodyFor(path: string) {
    if (path.includes('supported-courses')) return catalogue;
    if (path.includes('learned-lexemes/count')) return { lexemeCount: 2 };
    if (path.includes('learned-lexemes'))
      return {
        learnedLexemes: [lexeme],
        pagination: {
          totalLexemes: 1,
          requestedPageSize: 10,
          pageSize: 1,
          previousStartIndex: null,
          nextStartIndex: null,
        },
      };
    if (path.includes('skills')) return skillsBody();
    return self;
  }

  it.each([429, 401] as const)(
    'gates vocabulary POST at headers: %s',
    async (status) => {
      const client = account();
      const requests = intercept((_index, stream, options) => {
        const path = String(options.path);
        if (!path.includes('learned-lexemes')) {
          headers(stream, 200);
          stream.end(JSON.stringify(bodyFor(path)));
          return;
        }
        expect(options.method).toBe('POST');
        headers(stream, status);
        stream.end('{}');
      });
      await expect(
        client.learnedLexemes({ language_abbr: 'en' }),
      ).rejects.toMatchObject({
        code: status === 429 ? 'RATE_LIMIT' : 'AUTH',
      });
      await expect(client.user()).rejects.toMatchObject({
        code: status === 429 ? 'RATE_LIMIT' : 'AUTH',
      });
      expect(requests.mock.calls.length).toBeGreaterThanOrEqual(3);
    },
  );

  it.each([
    [206, {}],
    [200, { 'content-range': 'bytes 0-15/300' }],
  ] as const)(
    'rejects partial vocabulary POST HTTP %s',
    async (status, extra) => {
      intercept((_index, stream, options) => {
        const path = String(options.path);
        const partial = path.includes('learned-lexemes');
        headers(stream, partial ? status : 200, partial ? extra : {});
        stream.end(JSON.stringify(bodyFor(path)));
      });
      await expect(
        account().learnedLexemes({ language_abbr: 'en' }),
      ).rejects.toMatchObject({ code: 'INVALID_BODY' });
    },
  );

  it('accepts a complete vocabulary POST through the Node adapter', async () => {
    intercept((_index, stream, options) => {
      headers(stream, 200);
      stream.end(JSON.stringify(bodyFor(String(options.path))));
    });
    await expect(
      account().learnedLexemes({ language_abbr: 'en' }),
    ).resolves.toMatchObject({
      learnedLexemes: [{ text: 'hello', translations: ['你好'], isNew: true }],
    });
  });
});
