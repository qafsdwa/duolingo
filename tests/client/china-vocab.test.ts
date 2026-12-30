import {
  hasNypOffer,
  progressedSkills,
  wordsPage,
} from '../../src/client/china-words-page.js';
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

const create = axios.create.bind(axios);
const adapter = vi.fn<AxiosAdapter>(() => {
  throw new Error('Unexpected HTTP');
});

beforeEach(() => {
  adapter.mockClear();
  vi.stubEnv('DUOLINGO_USERNAME', 'fixture');
  vi.stubEnv('DUOLINGO_JWT', 'fixture.eyJzdWIiOjQyfQ.sig');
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

const cn = () => getClient().cn!;

describe('CN vocabulary helpers', () => {
  it('normalizes only zh to zh-CN for the catalogue check', () => {
    expect(chinaWordsLanguage('zh')).toBe('zh-CN');
    expect(chinaWordsLanguage('zh-CN')).toBe('zh-CN');
    expect(chinaWordsLanguage('en')).toBe('en');
    expect(() => wordsListSupported(catalogue, 'unknown', 'zh')).toThrow(
      'Unknown CN words language',
    );
    expect(() => wordsListSupported(catalogue, 'en', 'zs')).toThrow(
      'Unknown CN words language',
    );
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

  it('allowlists only bounded learned-lexemes POST paths and bodies', () => {
    const list = learnedLexemesPath(42, 'en', 'zh', {
      sortBy: 'ALPHABETICAL',
      startIndex: 0,
      limit: 10,
    });
    const count = learnedLexemesPath(42, 'en', 'zh');
    const body = {
      lastTotalLexemeCount: 0,
      progressedSkills: [
        { finishedLevels: 1, finishedSessions: 2, skillId: { id: 'skill-a' } },
      ],
    };
    expect(assertChinaVocabPost(list, body)).toEqual(body);
    expect(() => assertChinaVocabPost(list.repeat(3), body)).toThrow(
      'learned-lexemes',
    );
    expect(() =>
      assertChinaVocabPost(
        list.replace('startIndex=0', 'startIndex=10001'),
        body,
      ),
    ).toThrow('learned-lexemes');
    expect(
      assertChinaVocabPost(count, { progressedSkills: body.progressedSkills }),
    ).toEqual({ progressedSkills: body.progressedSkills });
    expect(() =>
      assertChinaVocabPost('https://www.duolingo.cn/2017-06-30/sessions', body),
    ).toThrow('learned-lexemes');
    expect(() =>
      assertChinaVocabPost(list, { ...body, lastTotalLexemeCount: -1 }),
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
  it('blocks both operations before any HTTP even with valid inputs', async () => {
    await expect(cn().learnedLexemes({ language_abbr: 'en' })).rejects.toThrow(
      'BLOCKED',
    );
    await expect(
      cn().learnedLexemeCount({ language_abbr: 'en' }),
    ).rejects.toThrow('BLOCKED');
    expect(adapter).not.toHaveBeenCalled();
  });
  it('rejects oversized lexeme text, offset and extra MCP arguments', async () => {
    await expect(
      cn().learnedLexemes({ language_abbr: 'en', offset: 10_001 }),
    ).rejects.toThrow('Use an integer vocabulary offset from 0 to 10000.');
    expect(adapter).not.toHaveBeenCalled();
    expect(() =>
      projectLearnedLexemes(
        { ...page(), learnedLexemes: [{ ...lexeme, text: 'x'.repeat(257) }] },
        { ...pair, skills: [[skill]] },
        { offset: 0, limit: 1, sortBy: 'LEARNED_DATE' },
      ),
    ).toThrow('invalid CN fields');
    expect(
      await callTool(createServer(), 'duolingo_get_known_words', {
        language_abbr: 'en',
        url: 'https://example.invalid',
      }),
    ).toMatch(/listed CN arguments|Error/);
  });
});

describe('CN vocabulary MCP and CLI', () => {
  it.each([
    ['--sort-by', 'MARK_BAD', '--sort-by', 'ALPHABETICAL'],
    ['--sort-by=LEARNED_DATE', '--sort-by=MARK_BAD', '--sort-by=ALPHABETICAL'],
    ['--sort-by=ALPHABETICAL', '--sort-by=MARK_BAD'],
    ['--offset', '10001'],
    ['--offset=10001', '--offset=0'],
  ])(
    'rejects every invalid vocabulary option before dispatch (%s %s)',
    async (...args) => {
      const out = vi.spyOn(process.stdout, 'write').mockReturnValue(true);
      const err = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
      const message = args[0].startsWith('--offset')
        ? 'Use an integer vocabulary offset from 0 to 10000.'
        : 'Use LEARNED_DATE or ALPHABETICAL.';
      const status = await main(['known-words', 'en', ...args]);
      expect(adapter).not.toHaveBeenCalled();
      expect(status).toBe(1);
      expect(out).not.toHaveBeenCalled();
      expect(err.mock.calls).toEqual([[`[duolingo] Error: ${message}\n`]]);
    },
  );

  it('rejects MCP vocabulary offsets above 10000 before dispatch', async () => {
    const text = await callTool(createServer(), 'duolingo_get_known_words', {
      language_abbr: 'en',
      offset: 10001,
    });
    expect(text).toContain('Use an integer vocabulary offset from 0 to 10000.');
    expect(adapter).not.toHaveBeenCalled();
  });

  it('keeps distinct senses at the inclusive server offset bound', async () => {
    const result = projectLearnedLexemes(
      {
        learnedLexemes: [lexeme, { ...lexeme, translations: ['喂'] }],
        pagination: {
          totalLexemes: 10002,
          requestedPageSize: 2,
          pageSize: 2,
          previousStartIndex: 9998,
          nextStartIndex: null,
        },
      },
      { ...pair, skills: [[skill]] },
      { offset: 10000, limit: 2, sortBy: 'LEARNED_DATE' },
    );
    expect(result.learnedLexemes.map((row) => row.translations)).toEqual([
      ['你好'],
      ['喂'],
    ]);
    expect(result.coverage).toContain('No stable snapshot');
  });

  it('blocks valid vocabulary calls through MCP', async () => {
    const text = await callTool(createServer(), 'duolingo_get_known_words', {
      language_abbr: 'en',
      limit: 1,
      response_format: 'json',
    });
    expect(text).toContain('BLOCKED');
    expect(adapter).not.toHaveBeenCalled();
  });

  it('rejects chinaKnownWords outside CN', async () => {
    vi.stubEnv('DUOLINGO_REGION', 'global');
    resetClient();
    await expect(chinaKnownWords({ language_abbr: 'en' })).rejects.toThrow(
      'requires CN',
    );
  });

  it('runs CN known-words on the CLI and rejects Global sort options', async () => {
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
          '--offset',
          '0',
          '--limit',
          '1',
          '--sort-by',
          'ALPHABETICAL',
        ]),
      ).toBe(1);
      expect(stdout).toEqual([]);
      expect(stderr.join('')).toContain('BLOCKED');
      expect(adapter).not.toHaveBeenCalled();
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

describe('CN skills response-header gates', () => {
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
      expect(options.method).toBe('GET');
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
    return path.includes('skills')
      ? { ...self, currentCourse: { ...pair, skills: [[skill]] } }
      : self;
  }

  it.each([429, 401] as const)(
    'gates skills GET at headers: %s',
    async (status) => {
      const client = account();
      const requests = intercept((_index, stream, options) => {
        const path = String(options.path);
        if (!path.includes('skills')) {
          headers(stream, 200);
          stream.end(JSON.stringify(bodyFor(path)));
          return;
        }

        headers(stream, status);
        stream.end('{}');
      });
      await expect(client.currentCourseSkills()).rejects.toMatchObject({
        code: status === 429 ? 'RATE_LIMIT' : 'AUTH',
      });
      await expect(client.user()).rejects.toMatchObject({
        code: status === 429 ? 'RATE_LIMIT' : 'AUTH',
      });
      expect(requests.mock.calls.length).toBeGreaterThanOrEqual(1);
    },
  );

  it.each([
    [206, {}],
    [200, { 'content-range': 'bytes 0-15/300' }],
  ] as const)('rejects partial skills GET HTTP %s', async (status, extra) => {
    intercept((_index, stream, options) => {
      const path = String(options.path);
      const partial = path.includes('skills');
      headers(stream, partial ? status : 200, partial ? extra : {});
      stream.end(JSON.stringify(bodyFor(path)));
    });
    await expect(account().currentCourseSkills()).rejects.toMatchObject({
      code: 'INVALID_BODY',
    });
  });

  it('accepts a complete skills GET through the Node adapter', async () => {
    intercept((_index, stream, options) => {
      headers(stream, 200);
      stream.end(JSON.stringify(bodyFor(String(options.path))));
    });
    await expect(account().currentCourseSkills()).resolves.toMatchObject({
      skills: [[skill]],
    });
  });
});

describe('CN public web words page selectors', () => {
  const level = (
    skillId: string,
    state: string,
    finishedSessions: number,
    type = 'skill',
  ) => ({
    type,
    state,
    finishedSessions,
    pathLevelClientData: { skillId },
  });
  const resolvedPath = [
    {
      levels: [
        level('z', 'passed', 4),
        level('x', 'locked', 0),
        level('a', 'legendary', 2),
      ],
    },
    {
      levels: [
        level('z', 'passed', 9),
        level('b', 'active', 0),
        level('j', 'unit_test', 1),
        level('c', 'passed', 3),
        level('q', 'passed', 1, 'story'),
      ],
    },
    { levels: [level('later', 'passed', 1)] },
  ];
  const rows = [
    { finishedLevels: 1, finishedSessions: 4, skillId: { id: 'z' } },
    { finishedLevels: 1, finishedSessions: 2, skillId: { id: 'a' } },
    { finishedLevels: 1, finishedSessions: 3, skillId: { id: 'c' } },
    { finishedLevels: 0, finishedSessions: 0, skillId: { id: 'b' } },
  ];
  const state = {
    resolvedPath,
    learningLanguage: 'en',
    fromLanguage: 'zh',
    catalogue: { wordsListView: { supportedCourses: { en: ['zh-CN'] } } },
    hasActiveNYPDiscount: false,
    currentCount: 73,
    lastCountOnWordsList: 17,
  };

  it('uses first skill in path order, includes the whole active unit, appends active last', () => {
    expect(progressedSkills(resolvedPath)).toEqual(rows);
    expect(
      progressedSkills([
        { levels: [level('z', 'passed', 4), level('z', 'active', 1)] },
      ]),
    ).toEqual(rows.slice(0, 1));
    expect(
      progressedSkills([
        { levels: [level('z', 'passed', 4), level('s', 'active', 3, 'story')] },
      ]),
    ).toEqual(rows.slice(0, 1));
  });
  it('matches the no-active slice and refuses missing input instead of fabricating progress', () => {
    expect(progressedSkills([resolvedPath[0], resolvedPath[2]])).toEqual(
      rows.slice(0, 2),
    );
    expect(progressedSkills([resolvedPath[0]])).toEqual([]);
    expect(() => progressedSkills(undefined)).toThrow();
    expect(() =>
      progressedSkills([
        { levels: [{ state: 'active', type: 'skill', finishedSessions: 0 }] },
      ]),
    ).toThrow('skill ID');
  });
  it('pins the pre-visit count, uses actual loaded length and checks equality before reset', () => {
    const snapshot = { ...state };
    const request = wordsPage(snapshot);
    snapshot.lastCountOnWordsList = 73;
    expect(request(0, true)).toEqual({
      learningLanguage: 'en',
      fromLanguage: 'zh',
      progressedSkills: rows,
      limit: 50,
      sortBy: 'LEARNED_DATE',
      startIndex: 0,
      lastTotalLexemeCount: 17,
    });
    expect(request(38, false)).toMatchObject({
      startIndex: 38,
      lastTotalLexemeCount: 17,
    });
    expect(request(38, true, 'ALPHABETICAL')).toMatchObject({
      startIndex: 0,
      sortBy: 'ALPHABETICAL',
      lastTotalLexemeCount: 17,
    });
    expect(request(73, true)).toBeNull();
    expect(request(74, false)?.startIndex).toBe(74);
    expect(wordsPage({ ...state, currentCount: 0 })(0, true)).toBeNull();
  });
  it('rejects unknown or denied selectors even with a supported language pair', () => {
    for (const hasActiveNYPDiscount of [true, undefined])
      expect(() => wordsPage({ ...state, hasActiveNYPDiscount })).toThrow();
    expect(() => wordsPage({ ...state, fromLanguage: 'fr' })).toThrow();
    expect(() => wordsPage({ ...state, lastCountOnWordsList: NaN })).toThrow();
  });
  it('selects NYP offers including unactivated entries, with strict expiration for activated ones', () => {
    const offer = {
      discountType: 'NEW_YEARS_2027',
      expirationTime: 10,
      isActivated: true,
    };
    expect(hasNypOffer([offer], 9)).toBe(true);
    expect(hasNypOffer([offer], 10)).toBe(false);
    expect(hasNypOffer([{ ...offer, isActivated: false }], 11)).toBe(true);
    expect(
      hasNypOffer([{ ...offer, discountType: 'NEW_YEARS_2024_FAKE' }], 9),
    ).toBe(true);
    expect(hasNypOffer([{ ...offer, discountType: 'NEW_YEARS_2024' }], 9)).toBe(
      false,
    );
    expect(() => hasNypOffer(undefined, 9)).toThrow();
  });
});
