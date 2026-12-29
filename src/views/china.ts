import { chinaLanguageCode, type ChinaProfile } from '../client/china.js';
import { DuolingoClientError } from '../client/errors.js';
import { bullet, plainText, type View } from './view.js';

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

function target(c: Course) {
  return c.learningLanguage ?? (c.subject === 'language' ? c.topic : undefined);
}

function label(c: Course) {
  return plainText(
    `${c.title ?? c.id} (${c.fromLanguage ?? 'unknown'} → ${target(c) ?? 'unknown'}, ${c.id})`,
  );
}

export async function chinaCourses(
  cn: ChinaProfile,
  username?: string,
): Promise<View> {
  const data = await cn.courses(username);
  return {
    data,
    markdown: () =>
      [
        '# Courses',
        ...bullet('Current Course', data.currentCourseId),
        ...data.courses.map((c) => {
          const xp = c.xp === undefined ? '' : ` — ${c.xp} XP`;
          return `- ${label(c)}${xp}`;
        }),
      ].join('\n'),
  };
}

function checkLanguage(code: string) {
  if (!chinaLanguageCode.safeParse(code).success)
    throw new DuolingoClientError(
      'Unsupported CN language code.',
      'INVALID_FIELDS',
    );
}

async function languageCourses(cn: ChinaProfile, username?: string) {
  const { courses } = await cn.courses(username);
  return courses
    .filter((c) => c.subject === undefined || c.subject === 'language')
    .map((c) => {
      const abbreviation = target(c);
      if (!abbreviation) {
        throw new DuolingoClientError('Missing CN course language.');
      }
      checkLanguage(abbreviation);
      return { course: c, abbreviation };
    });
}

export async function chinaLanguages(
  cn: ChinaProfile,
  username?: string,
): Promise<View> {
  const courses = await languageCourses(cn, username);
  const data = courses.map(({ course, abbreviation }) => ({
    name: course.title ?? abbreviation,
    abbreviation,
  }));
  return {
    data,
    markdown: () =>
      [
        '# Learning Languages',
        ...courses.map(({ course }) => `- ${label(course)}`),
      ].join('\n'),
  };
}

export async function chinaProgress(
  cn: ChinaProfile,
  language: string,
): Promise<View> {
  checkLanguage(language);
  const courses = await languageCourses(cn);
  const data = courses
    .filter(({ abbreviation }) => abbreviation === language)
    .map(({ course }) => {
      if (course.xp === undefined) {
        throw new DuolingoClientError('Missing CN course XP.');
      }
      return { ...course, xp: course.xp };
    });
  if (!data.length) {
    throw new DuolingoClientError('No matching CN language course.');
  }
  return {
    data,
    markdown: () => data.map((c) => `- ${label(c)}: ${c.xp} XP`).join('\n'),
  };
}

export async function chinaStreak(
  cn: ChinaProfile,
  username?: string,
): Promise<View> {
  const { streak } = await cn.streak(username);
  return {
    data: { site_streak: streak },
    markdown: () => `Current streak: ${streak} days`,
  };
}

// CN calendar days start at UTC+08:00. xpGains.time is in Unix seconds.
export async function chinaDailyXp(cn: ChinaProfile): Promise<View> {
  const { xpGoal, xpGains } = await cn.dailyXp();
  const now = Math.floor(Date.now() / 1000);
  const midnight = now - ((now + 8 * 3600) % 86400);
  const gains = xpGains.filter((g) => g.time >= midnight && g.time <= now);
  const xp = gains.reduce((sum, g) => addXp(sum, g.xp), 0);
  const coverage =
    'Returned xpGains sample only, UTC+08:00. Repeated rows counted. Actual total unknown.';
  return {
    data: {
      xp_goal: xpGoal,
      xp_today: null,
      observed_xp_today: xp,
      gains_today: gains,
      coverage,
      as_of_unix_seconds: now,
    },
    markdown: () =>
      `Observed XP: ${xp} today through Unix second ${now}. Goal: ${xpGoal}. ${coverage}`,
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
): Promise<View> {
  if (learnedLanguage !== undefined) checkLanguage(learnedLanguage);
  const course = await cn.currentCourseSkills(username);
  const learned = learnedLanguage !== undefined;
  if (learned && learnedLanguage !== course.learningLanguage) {
    throw new DuolingoClientError(
      'CN supports only the current course language. Check the current course and language code.',
    );
  }
  const skills = learned
    ? course.skills.map((group) =>
        group.filter((s) => s.finishedLevels !== null && s.finishedLevels > 0),
      )
    : course.skills;
  const scope = learned
    ? 'Current course · reported finishedLevels > 0'
    : 'Current course · reported skill progress';
  return {
    data: { scope, ...course, skills },
    markdown: () =>
      [
        `# ${scope} (${plainText(course.fromLanguage)} → ${plainText(course.learningLanguage)})`,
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
  username?: string,
): Promise<View> {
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
  const days = [...buckets.values()].sort((a, b) =>
    b.date.localeCompare(a.date),
  );
  const coverage =
    'Returned xpGains sample only, UTC+08:00. Missing days unknown. Repeated rows counted. No legacy calendar or course attribution.';
  return {
    data: {
      coverage,
      as_of_unix_seconds: now,
      first_observed_date: days.at(-1)?.date ?? null,
      last_observed_date: days[0]?.date ?? null,
      days,
    },
    markdown: () =>
      [
        coverage,
        ...(days.length
          ? []
          : ['No observed XP gains in this sample. Activity is unknown.']),
        ...days.map((d) => `- ${d.date} — ${d.xp} XP (${d.gains} gains)`),
      ].join('\n'),
  };
}
