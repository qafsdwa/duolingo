import type { ChinaProfile } from '../client/china.js';
import { getClient } from '../client/duolingo.js';
import type { LanguageQuery } from './language.js';

type ChinaKnownWordsQuery = LanguageQuery & {
  sort_by?: 'LEARNED_DATE' | 'ALPHABETICAL';
};
import { DuolingoClientError } from '../client/errors.js';
import { literal as plainText, projection } from './china-format.js';
import { target, languageCourses } from '../client/china-projections.js';
import {
  pageInfo,
  pageSchema,
  validate,
  type Page,
} from '../client/china-pagination.js';
import { bullet as originalBullet, type View } from './view.js';

function bullet(key: string, value: unknown) {
  return originalBullet(
    key,
    typeof value === 'string' ? plainText(value) : value,
  );
}
export async function chinaKnownWords(
  opts: ChinaKnownWordsQuery,
): Promise<View> {
  const { cn } = getClient();
  if (!cn) throw new DuolingoClientError('CN vocabulary requires CN.');
  const { language_abbr, username, sort_by, offset, limit } = opts;
  return projection(
    'Learned vocabulary',
    await cn.learnedLexemes({
      language_abbr,
      username,
      sort_by,
      offset,
      limit,
    }),
  );
}

export async function chinaUser(
  cn: ChinaProfile,
  username?: string,
): Promise<View> {
  const data = await cn.user(username);
  return {
    data,
    markdown: () =>
      [
        `# Duolingo User: ${plainText(data.username)}`,
        ...bullet('Current Course', data.currentCourseId),
        ...bullet('Learning', data.learningLanguage),
        ...bullet('From', data.fromLanguage),
        ...bullet('Total XP', data.totalXp),
      ].join('\n'),
  };
}

type Course = Awaited<ReturnType<ChinaProfile['courses']>>['courses'][number];

function label(c: Course, fallback = c.id) {
  return plainText(
    `${c.title ?? fallback} (${c.fromLanguage ?? 'unknown'} → ${target(c) ?? 'unknown'}, ${c.id})`,
  );
}

export async function chinaCourses(
  cn: ChinaProfile,
  username?: string,
): Promise<View> {
  const data = await cn.courses(username);
  return {
    data: {
      currentCourseId: data.currentCourseId ?? null,
      courses: data.courses.map((c) => ({
        ...c,
        title: c.title ?? null,
        xp: c.xp ?? null,
      })),
    },
    markdown: () =>
      [
        '# Courses',
        ...bullet('Current Course', data.currentCourseId),
        ...data.courses.map((c) => {
          const xp = c.xp == null ? '' : ` — ${c.xp} XP`;
          return `- ${label(c)}${xp}`;
        }),
      ].join('\n'),
  };
}

export async function chinaLanguages(
  cn: ChinaProfile,
  username?: string,
): Promise<View> {
  const courses = languageCourses(await cn.courses(username));
  const data = courses.map(({ course, abbreviation }) => ({
    name: course.title ?? abbreviation,
    abbreviation,
  }));
  return {
    data,
    markdown: () =>
      [
        '# Learning Languages',
        ...courses.map(
          ({ course, abbreviation }) => `- ${label(course, abbreviation)}`,
        ),
      ].join('\n'),
  };
}

export async function chinaProgress(
  cn: ChinaProfile,
  language: string,
  page?: Page,
): Promise<View> {
  const data = await cn.languageProgress(language, page);
  if (!Array.isArray(data)) return projection('Course XP', data);
  return {
    data,
    markdown: () => data.map((c) => `- ${label(c)}: ${c.xp} XP`).join('\n'),
  };
}

export async function chinaStreak(
  cn: ChinaProfile,
  username?: string,
): Promise<View> {
  const { streak, streakData } = await cn.streak(username);
  return {
    data: { site_streak: streak, streakData },
    markdown: () =>
      [
        `Current streak: ${streak} days`,
        projection('Reported streak records (missing values unknown)', {
          streakData,
        }).markdown(),
      ].join('\n'),
  };
}

// CN calendar days start at UTC+08:00. xpGains.time is in Unix seconds.
export async function chinaDailyXp(
  cn: ChinaProfile,
  page: Page,
  username?: string,
): Promise<View> {
  const query = validate(pageSchema, page);
  const { xpGoal, xpGains } = await cn.dailyXp(username);
  const now = Math.floor(Date.now() / 1000);
  const midnight = now - ((now + 8 * 3600) % 86400);
  const gains = xpGains.filter((g) => g.time >= midnight && g.time <= now);
  const info = pageInfo(gains.length, query);
  const rows = gains.slice(info.offset, info.offset + info.limit);
  const xp = gains.reduce((sum, g) => addXp(sum, g.xp), 0);
  const coverage =
    'Returned xpGains sample only, UTC+08:00. Repeated rows counted. Actual total unknown. Sum covers all observed gains today. Details are a local page in returned order.';
  return {
    data: {
      xp_goal: xpGoal,
      xp_today: null,
      observed_xp_today: xp,
      ...info,
      gains_today: rows,
      coverage,
      as_of_unix_seconds: now,
    },
    markdown: () =>
      [
        `Observed XP: ${xp} today through Unix second ${now}. Goal: ${xpGoal}. ${coverage}`,
        `${info.total} gains, offset ${info.offset}, next offset ${info.next_offset ?? 'end of results'}`,
        ...rows.map((g) => `- ${g.time} (Unix seconds) — ${g.xp} XP`),
      ].join('\n'),
  };
}

export async function chinaHealth(cn: ChinaProfile): Promise<View> {
  const data = await cn.health();
  return {
    data,
    markdown: () => `Hearts: ${data.hearts} / ${data.maxHearts}`,
  };
}

export async function chinaSkills(
  cn: ChinaProfile,
  username?: string,
  learnedLanguage?: string,
  page?: Page,
): Promise<View> {
  const learned = learnedLanguage !== undefined;
  const course = await cn.skillsPage(page, username, learnedLanguage);
  const { skills } = course;
  const scope = learned
    ? 'Current course · reported finishedLevels > 0'
    : 'Current course · reported skill progress';
  return {
    data: { scope, ...course, skills },
    markdown: () =>
      [
        `# ${scope} (${plainText(course.fromLanguage)} → ${plainText(course.learningLanguage)})`,
        course.coverage,
        `Offset ${course.offset}, next offset ${course.next_offset ?? 'none'}`,
        ...(skills.some((group) => group.length)
          ? []
          : [
              learned
                ? 'No returned skills with finishedLevels > 0.'
                : 'No skills returned for this course.',
            ]),
        ...skills
          .flat()
          .map(
            (s) =>
              `- ${plainText(s.name)} — finished levels ${s.finishedLevels ?? 'unknown'}, levels ${s.levels}, finished lessons ${s.finishedLessons ?? 'unknown'}`,
          ),
      ].join('\n'),
  };
}

function addXp(sum: number, xp: number) {
  if (!Number.isSafeInteger(sum + xp))
    throw new DuolingoClientError('Invalid CN XP sum.');
  return sum + xp;
}

export async function chinaCalendar(
  cn: ChinaProfile,
  username: string | undefined,
  page: Page,
): Promise<View> {
  const query = validate(pageSchema, page);
  const { xpGains } = await cn.dailyXp(username);
  const now = Math.floor(Date.now() / 1000);
  const buckets = new Map<
    string,
    { date: string; xp: number; gains: number }
  >();
  for (const gain of xpGains) {
    if (gain.time > now) continue;
    const date = new Date((gain.time + 28800) * 1000)
      .toISOString()
      .slice(0, 10);
    const day = buckets.get(date) ?? { date, xp: 0, gains: 0 };
    day.xp = addXp(day.xp, gain.xp);
    day.gains++;
    buckets.set(date, day);
  }
  const allDays = [...buckets.values()].sort((a, b) =>
    b.date.localeCompare(a.date),
  );
  const info = pageInfo(allDays.length, query);
  const days = allDays.slice(info.offset, info.offset + info.limit);
  const coverage =
    'Returned xpGains sample only, UTC+08:00. Newest days first, local page. Missing days unknown. Repeated rows counted. No legacy calendar or course attribution.';
  return {
    data: {
      coverage,
      as_of_unix_seconds: now,
      ...info,
      first_observed_date: allDays.at(-1)?.date ?? null,
      last_observed_date: allDays[0]?.date ?? null,
      days,
    },
    markdown: () =>
      [
        coverage,
        `${info.total} observed days, offset ${info.offset}, next offset ${info.next_offset ?? 'end of results'}`,
        ...(days.length
          ? []
          : ['No observed XP gains in this sample. Activity is unknown.']),
        ...days.map((d) => `- ${d.date} — ${d.xp} XP (${d.gains} gains)`),
      ].join('\n'),
  };
}
