import { z } from 'zod';
import { DuolingoAuthError, DuolingoClientError } from './errors.js';
import {
  boundedRows,
  chinaLanguageCode,
  count,
  invalid,
  label,
} from './china-study.js';
import {
  pageFields,
  pageInfo,
  unique,
  validate,
  type Page,
} from './china-pagination.js';

const flag = z.boolean().nullish().default(null);
export const settingsSchema = z.object({
  animationEnabled: flag,
  enableMicrophone: flag,
  enableSoundEffects: flag,
  enableSpeaker: flag,
  emailWeeklyProgressReport: flag,
  emailWeeklyReport: flag,
});
export const settingsMask = Object.keys(settingsSchema.shape).join(',');
const date = z.iso
  .date()
  .refine((d) => d >= '0001-01-01')
  .nullish();
const streakRecord = z
  .object({ length: count.nullish(), startDate: date, endDate: date })
  .refine((r) => !r.startDate || !r.endDate || r.startDate <= r.endDate)
  .nullish();
export const streakSchema = z.object({
  streak: count,
  streakData: z
    .object({
      currentStreak: streakRecord,
      longestStreak: streakRecord,
      previousStreak: streakRecord,
    })
    .nullish(),
});
const owner = z.object({ streakGoal: z.object({ userId: z.string() }) });
const goalSchema = z.object({
  hasActiveGoal: z.boolean(),
  streakGoal: z.object({
    lastCompleteGoal: count.nullish(),
    checkpoints: boundedRows(z.unknown(), 0, 128).nullish(),
    nextSelectedGoal: z
      .object({ length: count, dayInterval: count, tier: count })
      .nullish(),
  }),
});
export function goalProjection(body: unknown, id: number) {
  const check = owner.safeParse(body);
  if (!check.success || check.data.streakGoal.userId !== String(id))
    throw new DuolingoAuthError(
      'CN goal owner missing or mismatched.',
      'IDENTITY',
    );
  const { hasActiveGoal, streakGoal } = validate(goalSchema, body);
  return {
    hasActiveGoal,
    lastCompleteGoal: streakGoal.lastCompleteGoal ?? null,
    nextSelectedGoal: streakGoal.nextSelectedGoal ?? null,
    coverage:
      'Reported goal values only. Units, rewards and checkpoint contents unverified. Missing values unknown.',
  };
}
const item = z.object({
  id: label,
  type: label,
  currencyType: label,
  price: count.nullish().default(null),
  name: z.preprocess(
    (value) => (value === '' ? null : value),
    label.nullish().default(null),
  ),
});
const shop = z.object({ shopItems: boundedRows(item, 0, 1024) });
export function catalogue(body: unknown, query: Page) {
  const { shopItems } = validate(shop, body);
  const ids = new Set<string>();
  for (const row of shopItems) unique(ids, row.id);
  const page = pageInfo(shopItems.length, query);
  return {
    ...page,
    items: shopItems.slice(page.offset, page.offset + page.limit),
    coverage:
      'Marketplace catalogue only. Local page of a fresh snapshot. No inventory, purchase eligibility or currency conversion. Nulls unknown.',
  };
}
const following = z.object({
  following: z.object({
    users: boundedRows(
      z.object({
        userId: count.positive(),
        username: label,
        displayName: label.nullish(),
        totalXp: count.nullish(),
      }),
      0,
      5,
    ),
    totalUsers: count,
    cursor: z.string().max(4096).nullish(),
  }),
});
export function firstFollowing(body: unknown) {
  const {
    following: { users, totalUsers, cursor },
  } = validate(following, body);
  if (totalUsers < users.length) invalid('Inconsistent CN following count.');
  const ids = new Set<number>();
  return {
    totalUsers,
    returned: users.length,
    cursor_present: Boolean(cursor),
    pagination_supported: false,
    users: users.map(({ userId, username, displayName, totalXp }) => {
      unique(ids, userId);
      return {
        username,
        displayName: displayName ?? null,
        totalXp: totalXp ?? null,
      };
    }),
    coverage:
      'Own following, first page only (up to 5). Reported cumulative XP only. No mutual relationship, ranking, period or complete coverage implied. Nulls unknown.',
  };
}

export const course = z
  .object({
    id: label,
    subject: label.optional(),
    title: label.nullish(),
    learningLanguage: label.optional(),
    fromLanguage: label.optional(),
    topic: label.optional(),
    xp: count.nullish(),
  })
  .transform(({ title, xp, ...fields }) => ({
    ...fields,
    ...(title != null && { title }),
    ...(xp != null && { xp }),
  }));
export const enrollment = z
  .object({
    courses: boundedRows(course, 0, 128),
    currentCourseId: label.nullish(),
  })
  .refine(
    ({ courses }) => new Set(courses.map((c) => c.id)).size === courses.length,
  )
  .transform(({ courses, currentCourseId }) => ({
    courses,
    ...(currentCourseId != null && { currentCourseId }),
  }));
type Course = z.infer<typeof course>;
export function target(c: Course) {
  return c.learningLanguage ?? (c.subject === 'language' ? c.topic : undefined);
}
export function checkLanguage(code: string) {
  if (!chinaLanguageCode.safeParse(code).success)
    invalid('Unsupported CN language code.');
}
export function languageCourses({ courses }: z.infer<typeof enrollment>) {
  return courses
    .filter((c) => c.subject === undefined || c.subject === 'language')
    .map((course) => {
      const abbreviation = target(course);
      if (!abbreviation) invalid('Missing CN course language.');
      checkLanguage(abbreviation);
      if (course.fromLanguage) checkLanguage(course.fromLanguage);
      return { course, abbreviation };
    });
}
export function details(snapshot: z.infer<typeof enrollment>, name: string) {
  const { currentCourseId } = snapshot;
  const coherent = snapshot.courses.some((c) => c.id === currentCourseId);
  const courses = languageCourses(snapshot)
    .filter(
      ({ course, abbreviation }) => (course.title ?? abbreviation) === name,
    )
    .map(({ course, abbreviation }) => ({
      id: course.id,
      name,
      learningLanguage: abbreviation,
      fromLanguage: course.fromLanguage ?? null,
      xp: course.xp ?? null,
      current: coherent ? course.id === currentCourseId : null,
    }));
  if (!courses.length) invalid('No matching CN language course.');
  return {
    courses,
    coverage:
      'Exact enrollment names across source languages. Nulls unknown. Course XP only. No legacy level, fluency or mastery.',
  };
}
export const topicQuery = z.strictObject({
  language_abbr: chinaLanguageCode,
  username: label.optional(),
  filter: z.enum(['known', 'unknown']).optional(),
  ...pageFields,
});
export type TopicQuery = z.infer<typeof topicQuery>;
export const skill = z.object({
  id: label,
  name: label,
  finishedLevels: count.nullish().default(null),
  finishedLessons: count.nullable(),
  levels: count,
});
// Count the whole sample before per-skill parsing and error collection.
const groups = z
  .custom<unknown[][]>(
    (value) =>
      Array.isArray(value) &&
      value.length <= 512 &&
      value.every(
        (group: unknown) => Array.isArray(group) && group.length <= 512,
      ),
  )
  .refine(
    (value) => value.reduce((sum, group) => sum + group.length, 0) <= 4096,
  )
  .pipe(z.array(z.array(skill)));
export const current = z.object({
  currentCourse: z
    .object({
      learningLanguage: chinaLanguageCode,
      fromLanguage: chinaLanguageCode,
      skills: groups,
    })
    .refine(({ skills }) => {
      const rows = skills.flat();
      return new Set(rows.map((r) => r.id)).size === rows.length;
    }),
});
type Skills = z.infer<typeof current>['currentCourse'];
export function skillPage(
  course: Skills,
  query: Page,
  language?: string,
  filter?: 'known' | 'unknown',
) {
  if (language !== undefined && language !== course.learningLanguage)
    throw new DuolingoClientError(
      'CN supports only the current course language. Check the current course and language code.',
    );
  const groups = course.skills.map((group) =>
    group.filter(
      (s) =>
        !filter ||
        (s.finishedLevels !== null &&
          (filter === 'known' ? s.finishedLevels > 0 : s.finishedLevels === 0)),
    ),
  );
  const page = pageInfo(groups.flat().length, query);
  let position = 0;
  const skills = groups.map((group) =>
    group.filter(() => {
      const i = position++;
      return i >= page.offset && i < page.offset + page.limit;
    }),
  );
  return {
    ...course,
    ...page,
    skills,
    coverage:
      'Current course only. Local page in server group order. Known means finishedLevels > 0, unknown filter means exactly zero. Null counts excluded from both filters. No words or mastery claims.',
  };
}
