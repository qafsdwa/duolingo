import { z } from 'zod';
import { DuolingoClientError } from './errors.js';
import {
  boundedRows,
  chinaLanguageCode,
  count,
  invalid,
  label,
} from './china-study.js';
import {
  pageFields,
  validate,
  type Page,
  MAX_VOCAB_OFFSET,
  vocabOffset,
} from './china-pagination.js';
import type { current } from './china-projections.js';

// 67116 live/visible localization keys, with zh expanded. Never substitute
// English for an unknown code when evaluating catalogue eligibility.
const webLanguages = new Set(
  'ar bn cs de el en es fr hi hu id it ja kn ko mr nl-NL pa pl pt ro ru sv ta te th tl tr uk ur vi zh-CN zh-TW'.split(
    ' ',
  ),
);
export function chinaWordsLanguage(code: string): string {
  const normalized = code === 'zh' ? 'zh-CN' : code;
  if (!webLanguages.has(normalized)) invalid('Unknown CN words language.');
  return normalized;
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
  finishedLevels: count.max(1),
  finishedSessions: count,
  skillId: z.strictObject({ id: label }),
});
export const progressedSkillsBody = z.strictObject({
  progressedSkills: boundedRows(progressedSkill, 0, 4096),
});
export const learnedLexemesBody = progressedSkillsBody.extend({
  lastTotalLexemeCount: count,
});

export const vocabSort = z.enum(['LEARNED_DATE', 'ALPHABETICAL']);
export const vocabPageFields = {
  offset: vocabOffset
    .optional()
    .describe(
      `Zero-based server startIndex, 0–${MAX_VOCAB_OFFSET} (default 0).`,
    ),
  limit: pageFields.limit.describe('Server page size, 1–20 (default 10).'),
  sort_by: vocabSort
    .optional()
    .describe('LEARNED_DATE (default) or ALPHABETICAL.'),
};

export const vocabQuery = z.strictObject({
  language_abbr: chinaLanguageCode,
  username: label.optional(),
  ...vocabPageFields,
});
export type VocabQuery = z.infer<typeof vocabQuery>;
export const vocabCountQuery = z.strictObject({
  language_abbr: chinaLanguageCode,
  username: label.optional(),
});
export type VocabCountQuery = z.infer<typeof vocabCountQuery>;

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
  if (startIndex > MAX_VOCAB_OFFSET) return false;
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 20) return false;
  return true;
}

const learnedLexemesUrl =
  /^https:\/\/www\.duolingo\.cn\/2017-06-30\/users\/[1-9]\d*\/courses\/[a-zA-Z]{2,8}(?:-[a-zA-Z0-9]{1,8})*\/[a-zA-Z]{2,8}(?:-[a-zA-Z0-9]{1,8})*\/learned-lexemes(?:\/count|\?sortBy=(?:LEARNED_DATE|ALPHABETICAL)&startIndex=(0|[1-9]\d{0,4})&limit=(?:[1-9]|1\d|20))$/;

export function assertChinaVocabPost(url: string, body: unknown) {
  const match = url.length <= 256 ? learnedLexemesUrl.exec(url) : null;
  if (match === null || Number(match[1] ?? 0) > MAX_VOCAB_OFFSET)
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
      'Current course learned lexemes only. Server page in the requested sort. No stable snapshot across pages. Entries may shift, repeat or be missed. Equal text can represent distinct senses. Translations and isNew are as reported. Audio URLs omitted. No mastery or complete-history claim.',
  };
}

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
