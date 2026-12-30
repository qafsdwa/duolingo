import { coursePathView, xpSummariesView } from '../views/china-study.js';
import { pathFields, startDateSchema } from '../client/china-study.js';
import { chinaCaller, chinaLanguageCode } from '../client/china.js';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { getClient } from '../client/duolingo.js';
import { DuolingoClientError } from '../client/errors.js';
import {
  currenciesView,
  coursesView,
  healthView,
  languagesView,
} from '../views/account.js';
import {
  currentCourseSkillsView,
  learnedSkillsView,
  languageProgressView,
} from '../views/language.js';
import { userInfoView } from '../views/profile.js';
import {
  calendarView,
  dailyXpProgressView,
  streakInfoView,
} from '../views/progress.js';
import { renderView, type View, type ResponseFormat } from '../views/view.js';
import { READ_ONLY, ResponseFormatSchema } from './helpers.js';

async function reply(
  load: () => Promise<View>,
  format: ResponseFormat,
  signal: AbortSignal,
) {
  try {
    return {
      content: [
        {
          type: 'text' as const,
          text: renderView(await chinaCaller.run(signal, load), format),
        },
      ],
    };
  } catch (error) {
    const failure =
      error instanceof DuolingoClientError
        ? error
        : new DuolingoClientError('Unexpected CN error.');
    return {
      isError: true,
      structuredContent: { code: failure.code },
      content: [{ type: 'text' as const, text: 'Error: ' + failure.message }],
    };
  }
}

const usernameField = z.string().optional().describe('Your own username only.');

function checkAccount(username?: string): void {
  const client = getClient();
  if (!client.cn || !client.isAuthenticatedUser(username)) {
    throw new DuolingoClientError('CN only supports the authenticated user.');
  }
}

const queries = [
  [
    'current_course_skills',
    'Current course only, grouped skill titles and reported counts without mastery or vocabulary estimates',
    currentCourseSkillsView,
  ],
  [
    'calendar',
    'Returned XP gains sample by day (UTC+08:00), missing days unknown, no legacy calendar or course attribution',
    calendarView,
  ],
  ['currencies', 'Reported gems and lingots balances only', currenciesView],
  [
    'user_info',
    'Profile, current course and total XP when reported',
    userInfoView,
  ],
  [
    'courses',
    'Enrolled courses and current course ID when reported',
    coursesView,
  ],
  ['languages', 'Language courses and abbreviations', languagesView],
  ['streak_info', 'Current streak in days', streakInfoView],
  [
    'daily_xp_progress',
    'Daily XP goal and observed sample sum today (UTC+08:00), actual total unknown',
    dailyXpProgressView,
  ],
  ['health', 'Current and maximum hearts', healthView],
] as const;

export function registerChinaTools(server: McpServer): void {
  server.registerTool(
    'duolingo_get_xp_summaries',
    {
      title: 'Recent CN XP summaries',
      description:
        'Read returned daily summaries for your CN account from start_date through today (UTC keys). Missing days and null values are unknown. No course or complete history guarantee.',
      inputSchema: z.strictObject({
        start_date: startDateSchema,
        response_format: ResponseFormatSchema,
      }),
      annotations: READ_ONLY,
    },
    ({ start_date, response_format }, { signal }) =>
      reply(() => xpSummariesView(start_date), response_format, signal),
  );
  server.registerTool(
    'duolingo_get_course_path',
    {
      title: 'Current CN course path',
      description:
        'List reported sections for your current CN course. Supply section_index for a page of units and nullable objectives in server order. Status and current unit unknown.',
      inputSchema: z.strictObject({
        ...pathFields,
        response_format: ResponseFormatSchema,
      }),
      annotations: READ_ONLY,
    },
    ({ response_format, ...query }, { signal }) =>
      reply(() => coursePathView(query), response_format, signal),
  );
  for (const [name, title, view] of queries) {
    server.registerTool(
      `duolingo_get_${name}`,
      {
        title,
        description: `${title} for the authenticated Duolingo CN account only.`,
        inputSchema: z.strictObject({
          username: usernameField,
          response_format: ResponseFormatSchema,
        }),
        annotations: READ_ONLY,
      },
      ({ username, response_format }, { signal }) =>
        reply(
          () => {
            checkAccount(username);
            return view({ username });
          },
          response_format,
          signal,
        ),
    );
  }
  for (const [name, title, view] of [
    ['language_progress', 'XP for each matching course', languageProgressView],
    [
      'learned_skills',
      'Current course skills with reported finishedLevels > 0 only, in response order, without mastery estimates',
      learnedSkillsView,
    ],
  ] as const) {
    server.registerTool(
      `duolingo_get_${name}`,
      {
        title,
        description: `${title} for the authenticated CN account only. Use duolingo_get_languages for codes.`,
        inputSchema: z.strictObject({
          username: usernameField,
          language_abbr: chinaLanguageCode,
          response_format: ResponseFormatSchema,
        }),
        annotations: READ_ONLY,
      },
      ({ username, language_abbr, response_format }, { signal }) =>
        reply(
          () => {
            checkAccount(username);
            return view({ language_abbr });
          },
          response_format,
          signal,
        ),
    );
  }
}
