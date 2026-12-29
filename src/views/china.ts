import type { ChinaProfile } from '../client/china.js';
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
          return `- ${plainText(c.title ?? c.id)} (${c.id})${xp}`;
        }),
      ].join('\n'),
  };
}

async function languageCourses(cn: ChinaProfile, username?: string) {
  const { courses } = await cn.courses(username);
  return courses
    .filter((c) => c.subject === undefined || c.subject === 'language')
    .map((c) => {
      const abbreviation =
        c.learningLanguage ?? (c.subject === 'language' ? c.topic : undefined);
      if (!abbreviation) {
        throw new DuolingoClientError('Missing CN course language.');
      }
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
        ...data.map((l) => `- ${plainText(l.name)} (${l.abbreviation})`),
      ].join('\n'),
  };
}

export async function chinaProgress(
  cn: ChinaProfile,
  language: string,
): Promise<View> {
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
    markdown: () => data.map((c) => `- ${c.id}: ${c.xp} XP`).join('\n'),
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
  const xp = gains.reduce((sum, g) => sum + g.xp, 0);
  return {
    data: { xp_goal: xpGoal, xp_today: xp, gains_today: gains },
    markdown: () => `XP today (UTC+08:00): ${xp} / ${xpGoal}`,
  };
}

export async function chinaHealth(cn: ChinaProfile): Promise<View> {
  const data = await cn.health();
  return {
    data,
    markdown: () => `Hearts: ${data.hearts} / ${data.maxHearts}`,
  };
}
