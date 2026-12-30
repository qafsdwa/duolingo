import { z } from 'zod';
import type { AxiosInstance } from 'axios';
import { DuolingoClientError } from './errors.js';
import { withRetries } from './retry.js';
import {
  boundedRows,
  chinaLanguageCode,
  count,
  invalid,
  label,
} from './china-study.js';
import { pageFields, validate, type Page } from './china-pagination.js';
import type { current } from './china-projections.js';

/** Official CN words-list gate maps `zh` to `zh-CN` before the catalogue check. */
export function chinaWordsLanguage(code: string): string {
  return code === 'zh' ? 'zh-CN' : code;
}

const lexemeText = z
  .string()
  .max(256)
  .regex(/^\S(?:.*\S)?$/)
  .refine((value) => !/[\p{Cc}\p{Bidi_Control}\u2028\u2029]/u.test(value));

const catalogueCodes = boundedRows(chinaLanguageCode, 0, 256);
const supportedCourses = z
  .record(z.string().max(32), z.unknown())
  .refine((value) => Object.keys(value).length <= 256)
  .transform((value, ctx) => {
    const courses: Record<string, string[]> = {};
    for (const [learning, sources] of Object.entries(value)) {
      if (!chinaLanguageCode.safeParse(learning).success) {
        ctx.addIssue({ code: 'custom', message: 'catalogue language' });
        return z.NEVER;
      }
      const parsed = catalogueCodes.safeParse(sources);
      if (!parsed.success) {
        ctx.addIssue({ code: 'custom', message: 'catalogue sources' });
        return z.NEVER;
      }
      courses[learning] = parsed.data;
    }
    return courses;
  });

export const wordsCatalogueSchema = z.object({
  wordsListView: z.object({ supportedCourses }),
});

export function wordsListSupported(
  body: unknown,
  learningLanguage: string,
  fromLanguage: string,
): boolean {
  const { wordsListView } = validate(wordsCatalogueSchema, body);
  const learning = chinaWordsLanguage(learningLanguage);
  const source = chinaWordsLanguage(fromLanguage);
  return wordsListView.supportedCourses[learning]?.includes(source) === true;
}

type Skills = z.infer<typeof current>['currentCourse'];
const progressedSkill = z.strictObject({
  finishedLevels: count,
  finishedSessions: count,
  skillId: z.strictObject({ id: label }),
});
export const progressedSkillsBody = z.strictObject({
  progressedSkills: boundedRows(progressedSkill, 0, 4096),
});
export const learnedLexemesBody = progressedSkillsBody.extend({
  lastTotalLexemeCount: count.max(0),
});

export function progressedSkills(course: Skills) {
  return course.skills.flatMap((group) =>
    group.flatMap((skill) => {
      const finishedLevels = skill.finishedLevels ?? 0;
      const finishedSessions = skill.finishedLessons ?? 0;
      if (finishedLevels <= 0 && finishedSessions <= 0) return [];
      return [
        {
          finishedLevels,
          finishedSessions,
          skillId: { id: skill.id },
        },
      ];
    }),
  );
}

export const vocabSort = z.enum(['LEARNED_DATE', 'ALPHABETICAL']);
export const vocabQuery = z.strictObject({
  language_abbr: chinaLanguageCode,
  username: label.optional(),
  sort_by: vocabSort.optional(),
  ...pageFields,
});
export type VocabQuery = z.infer<typeof vocabQuery>;
export const vocabCountQuery = z.strictObject({
  language_abbr: chinaLanguageCode,
  username: label.optional(),
});
export type VocabCountQuery = z.infer<typeof vocabCountQuery>;

export const vocabPageFields = {
  sort_by: vocabSort
    .optional()
    .describe('LEARNED_DATE (default) or ALPHABETICAL.'),
};

const lexeme = z.object({
  text: lexemeText,
  translations: boundedRows(lexemeText, 0, 32),
  isNew: z.boolean(),
  audioURL: z.unknown().optional(),
});
const pagination = z.object({
  totalLexemes: count,
  requestedPageSize: count,
  pageSize: count,
  previousStartIndex: count.nullable(),
  nextStartIndex: count.nullable(),
});
const learnedLexemesResponse = z.object({
  learnedLexemes: boundedRows(lexeme, 0, 20),
  pagination,
});
export const lexemeCountResponse = z.object({
  lexemeCount: count,
});

export function learnedLexemesPath(
  id: number,
  learningLanguage: string,
  fromLanguage: string,
  query?: {
    sortBy: z.infer<typeof vocabSort>;
    startIndex: number;
    limit: number;
  },
) {
  if (
    !chinaLanguageCode.safeParse(learningLanguage).success ||
    !chinaLanguageCode.safeParse(fromLanguage).success
  )
    invalid('Unsupported CN language code.');
  const base = `https://www.duolingo.cn/2017-06-30/users/${id}/courses/${learningLanguage}/${fromLanguage}/learned-lexemes`;
  if (!query) return `${base}/count`;
  const { sortBy, startIndex, limit } = query;
  if (!validVocabPage(sortBy, startIndex, limit))
    invalid('Invalid CN vocabulary page.');
  return `${base}?sortBy=${sortBy}&startIndex=${startIndex}&limit=${limit}`;
}

function validVocabPage(sortBy: string, startIndex: number, limit: number) {
  if (!vocabSort.safeParse(sortBy).success) return false;
  if (!Number.isSafeInteger(startIndex) || startIndex < 0) return false;
  if (startIndex > 10_000) return false;
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 20) return false;
  return true;
}

const learnedLexemesUrl =
  /^https:\/\/www\.duolingo\.cn\/2017-06-30\/users\/[1-9]\d*\/courses\/[a-zA-Z]{2,8}(?:-[a-zA-Z0-9]{1,8})*\/[a-zA-Z]{2,8}(?:-[a-zA-Z0-9]{1,8})*\/learned-lexemes(?:\/count|\?sortBy=(?:LEARNED_DATE|ALPHABETICAL)&startIndex=(?:0|[1-9]\d{0,4})&limit=(?:[1-9]|1\d|20))$/;

export function chinaPendingKey(url: string, post?: unknown) {
  if (post === undefined) return url;
  assertChinaVocabPost(url, post);
  return `POST ${url} ${JSON.stringify(post)}`;
}

export function chinaHttp(
  http: AxiosInstance,
  url: string,
  config: Parameters<AxiosInstance['get']>[1],
  post?: unknown,
) {
  return post === undefined
    ? http.get<unknown>(url, config)
    : http.post<unknown>(url, post, config);
}

export function chinaSend<T>(
  send: () => Promise<T>,
  post: unknown,
  signal: AbortSignal,
) {
  return post === undefined ? withRetries(send, signal) : send();
}

export function assertChinaVocabPost(url: string, body: unknown) {
  if (!learnedLexemesUrl.test(url) || url.length > 256)
    throw new DuolingoClientError(
      'CN POST is limited to bounded learned-lexemes queries.',
      'INVALID_FIELDS',
    );
  const schema = url.endsWith('/count')
    ? progressedSkillsBody
    : learnedLexemesBody;
  return validate(schema, body);
}

export function projectLearnedLexemes(
  body: unknown,
  course: Skills,
  query: Required<Pick<Page, 'offset' | 'limit'>> & {
    sortBy: z.infer<typeof vocabSort>;
  },
) {
  const parsed = validate(learnedLexemesResponse, body);
  const { learnedLexemes, pagination: page } = parsed;
  assertContiguousVocabPage(page, learnedLexemes.length, query);
  return {
    learningLanguage: course.learningLanguage,
    fromLanguage: course.fromLanguage,
    sort_by: query.sortBy,
    total: page.totalLexemes,
    offset: query.offset,
    limit: query.limit,
    next_offset: page.nextStartIndex,
    pagination: page,
    learnedLexemes: learnedLexemes.map(({ text, translations, isNew }) => ({
      text,
      translations,
      isNew,
    })),
    coverage:
      'Current course learned lexemes only. Server page in the requested sort. Null skill counts were sent as zero. Translations and isNew are as reported. Audio URLs omitted. No mastery or complete-history claim.',
  };
}

const MAX_VOCAB_OFFSET = 10_000;

function assertContiguousVocabPage(
  page: z.infer<typeof pagination>,
  learnedCount: number,
  query: { offset: number; limit: number },
) {
  if (
    page.requestedPageSize !== query.limit ||
    page.pageSize !== learnedCount ||
    page.pageSize > query.limit
  )
    invalid('Inconsistent CN vocabulary page.');
  if (query.offset > 0 && query.offset >= page.totalLexemes)
    invalid('CN offset outside the selected rows.');
  const end = query.offset + page.pageSize;
  if (end > page.totalLexemes) invalid('Inconsistent CN vocabulary page.');
  if (query.offset === 0) {
    if (page.previousStartIndex !== null)
      invalid('Inconsistent CN vocabulary page.');
  } else if (
    page.previousStartIndex === null ||
    page.previousStartIndex >= query.offset
  )
    invalid('Inconsistent CN vocabulary page.');
  if (page.nextStartIndex === null) {
    if (end < page.totalLexemes)
      invalid('CN vocabulary page ended before the reported total.');
    return;
  }
  if (end >= page.totalLexemes)
    invalid('CN vocabulary page ended before the reported total.');
  if (
    page.nextStartIndex > MAX_VOCAB_OFFSET ||
    page.nextStartIndex > page.totalLexemes
  )
    invalid('CN vocabulary next page is out of range.');
  if (page.nextStartIndex !== end)
    invalid('CN vocabulary page skipped or overlapped items.');
  if (page.nextStartIndex <= query.offset)
    invalid('CN vocabulary page did not advance.');
}

export function projectLexemeCount(body: unknown, course: Skills) {
  const { lexemeCount } = validate(lexemeCountResponse, body);
  return {
    learningLanguage: course.learningLanguage,
    fromLanguage: course.fromLanguage,
    lexemeCount,
    coverage:
      'Reported learned-lexeme count for the current course only. Not a word list.',
  };
}

export interface ChinaVocabClient {
  id: number;
  currentCourseSkills(username?: string): Promise<Skills>;
  get(url: string, maxContentLength: number): Promise<unknown>;
  post(url: string, body: unknown, maxContentLength: number): Promise<unknown>;
}

async function vocabCourse(
  client: ChinaVocabClient,
  language: string,
  username?: string,
) {
  const course = await client.currentCourseSkills(username);
  if (language !== course.learningLanguage)
    throw new DuolingoClientError(
      'CN supports only the current course language. Check the current course and language code.',
    );
  const catalogue = await client.get(
    'https://www.duolingo.cn/2017-06-30/words-list/supported-courses',
    256 * 1024,
  );
  if (
    !wordsListSupported(catalogue, course.learningLanguage, course.fromLanguage)
  )
    throw new DuolingoClientError(
      'CN words list does not support this language pair.',
      'UNSUPPORTED_LANGUAGE',
    );
  return course;
}

export async function loadLearnedLexemeCount(
  client: ChinaVocabClient,
  query: VocabCountQuery,
) {
  const { language_abbr, username } = validate(vocabCountQuery, query);
  const course = await vocabCourse(client, language_abbr, username);
  const body = { progressedSkills: progressedSkills(course) };
  const url = learnedLexemesPath(
    client.id,
    course.learningLanguage,
    course.fromLanguage,
  );
  return projectLexemeCount(
    await client.post(url, assertChinaVocabPost(url, body), 64 * 1024),
    course,
  );
}

export async function loadLearnedLexemes(
  client: ChinaVocabClient,
  query: VocabQuery,
) {
  const {
    language_abbr,
    username,
    sort_by = 'LEARNED_DATE',
    offset = 0,
    limit = 10,
  } = validate(vocabQuery, query);
  if (offset > MAX_VOCAB_OFFSET) invalid('Use a nonnegative integer offset.');
  const course = await vocabCourse(client, language_abbr, username);
  const body = {
    lastTotalLexemeCount: 0,
    progressedSkills: progressedSkills(course),
  };
  const url = learnedLexemesPath(
    client.id,
    course.learningLanguage,
    course.fromLanguage,
    { sortBy: sort_by, startIndex: offset, limit },
  );
  return projectLearnedLexemes(
    await client.post(url, assertChinaVocabPost(url, body), 256 * 1024),
    course,
    { sortBy: sort_by, offset, limit },
  );
}
