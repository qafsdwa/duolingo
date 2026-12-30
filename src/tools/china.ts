import { pageFields } from '../client/china-pagination.js';
import { label } from '../client/china-study.js';
import { friendsView } from '../views/social.js';
import { coursePathView, xpSummariesView } from '../views/china-study.js';
import { pathFields, startDateSchema } from '../client/china-study.js';
import { chinaCaller, chinaLanguageCode } from '../client/china.js';
import { vocabPageFields } from '../client/china-vocab.js';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { getClient } from '../client/duolingo.js';
import { DuolingoClientError } from '../client/errors.js';
import {
  shopItemsView,
  currenciesView,
  coursesView,
  healthView,
  languagesView,
} from '../views/account.js';
import {
  currentCourseSkillsView,
  topicsView,
  languageDetailsView,
  learnedSkillsView,
  languageProgressView,
} from '../views/language.js';
import { chinaKnownWords } from '../views/china.js';
import { settingsView, userInfoView } from '../views/profile.js';
import {
  calendarView,
  dailyXpProgressView,
  streakGoalView,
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
    checkAccount();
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

const usernameField = label.optional().describe('Your own username only.');

function checkAccount(username?: string): void {
  const client = getClient();
  if (!client.cn || !client.isAuthenticatedUser(username)) {
    throw new DuolingoClientError('CN only supports the authenticated user.');
  }
}

// The SDK formats schema failures before the handler runs. Never echo
// arbitrary keys in its validation messages. Field paths are fixed here.
function input<T extends z.ZodRawShape>(shape: T) {
  return z.strictObject(shape, { error: 'Use only the listed CN arguments.' });
}

const activity = [
  [
    'calendar',
    'Page observed XP by UTC+08:00 date, newest first. Missing days unknown, no course attribution',
    calendarView,
  ],
  [
    'daily_xp_progress',
    'Daily XP goal, observed sample sum today (UTC+08:00) and a local page of gains. Actual total unknown',
    dailyXpProgressView,
  ],
] as const;
const queries = [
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
  [
    'languages',
    'Exact names for duolingo_get_language_details (code if untitled) and abbreviations',
    languagesView,
  ],
  [
    'streak_info',
    'Current streak and directly reported current, previous and longest records, missing values unknown',
    streakInfoView,
  ],
  ['health', 'Current and maximum hearts', healthView],
] as const;

export function registerChinaTools(server: McpServer): void {
  for (const [name, title, view] of [
    [
      'settings',
      'Six reported CN profile flags only, without device permissions or personal details',
      settingsView,
    ],
    [
      'streak_goal',
      'Own reported CN streak goal, without unverified checkpoints or rewards',
      streakGoalView,
    ],
    [
      'friends',
      'Own CN following first page only, up to five names and reported cumulative XP, no mutual status or ranking',
      friendsView,
    ],
  ] as const) {
    server.registerTool(
      'duolingo_get_' + name,
      {
        title,
        description: title + '.',
        inputSchema: input({ response_format: ResponseFormatSchema }),
        annotations: READ_ONLY,
      },
      ({ response_format }, { signal }) => reply(view, response_format, signal),
    );
  }
  server.registerTool(
    'duolingo_get_shop_items',
    {
      title: 'CN marketplace catalogue',
      description:
        'Read a local page of reported marketplace prices and currency codes. No inventory, eligibility or purchase.',
      inputSchema: input({
        ...pageFields,
        response_format: ResponseFormatSchema,
      }),
      annotations: READ_ONLY,
    },
    ({ response_format, ...query }, { signal }) =>
      reply(() => shopItemsView(query), response_format, signal),
  );
  server.registerTool(
    'duolingo_get_language_details',
    {
      title: 'CN language enrollments',
      description:
        'Find your CN courses by exact language name from duolingo_get_languages. Includes distinct source languages and reported XP only.',
      inputSchema: input({
        username: usernameField,
        language_name: label.describe('Exact reported language name.'),
        response_format: ResponseFormatSchema,
      }),
      annotations: READ_ONLY,
    },
    ({ response_format, ...query }, { signal }) =>
      reply(() => languageDetailsView(query), response_format, signal),
  );
  server.registerTool(
    'duolingo_get_topics',
    {
      title: 'CN current course topics',
      description:
        'Page through grouped skill titles for your current course. Known means positive finished levels, unknown means zero. No words, review history or mastery evidence.',
      inputSchema: input({
        username: usernameField,
        language_abbr: chinaLanguageCode,
        filter: z
          .enum(['known', 'unknown'])
          .default('known')
          .describe('Positive or zero finished levels. Null excluded.'),
        ...pageFields,
        response_format: ResponseFormatSchema,
      }),
      annotations: READ_ONLY,
    },
    ({ response_format, ...query }, { signal }) =>
      reply(() => topicsView(query), response_format, signal),
  );
  server.registerTool(
    'duolingo_get_known_words',
    {
      title: 'CN learned vocabulary',
      description:
        'Page learned lexemes for your current CN course after the words-list catalogue check. Preserves text, translations, isNew and LEARNED_DATE or ALPHABETICAL order. No audio, mastery or complete-history claim.',
      inputSchema: input({
        username: usernameField,
        language_abbr: chinaLanguageCode,
        ...vocabPageFields,
        ...pageFields,
        response_format: ResponseFormatSchema,
      }),
      annotations: READ_ONLY,
    },
    ({ response_format, ...query }, { signal }) =>
      reply(() => chinaKnownWords(query), response_format, signal),
  );
  server.registerTool(
    'duolingo_get_current_course_skills',
    {
      title: 'CN current course skills',
      description:
        'Read a local page of grouped skill titles and reported counts for your current course without mastery or vocabulary estimates.',
      inputSchema: input({
        username: usernameField,
        ...pageFields,
        response_format: ResponseFormatSchema,
      }),
      annotations: READ_ONLY,
    },
    ({ response_format, ...query }, { signal }) =>
      reply(() => currentCourseSkillsView(query), response_format, signal),
  );
  server.registerTool(
    'duolingo_get_xp_summaries',
    {
      title: 'Recent CN XP summaries',
      description:
        'Read returned daily summaries for your CN account from start_date through today (UTC keys). Missing days, null values and the totalSessionTime duration unit are unknown. No course or complete history guarantee.',
      inputSchema: input({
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
        'List reported sections for your current CN course. Supply section_index for a page of units and nullable objectives in server order. Status and current unit unknown. Precise active level and its session counts are unavailable.',
      inputSchema: input({
        ...pathFields,
        response_format: ResponseFormatSchema,
      }),
      annotations: READ_ONLY,
    },
    ({ response_format, ...query }, { signal }) =>
      reply(() => coursePathView(query), response_format, signal),
  );
  for (const [name, title, view] of activity) {
    server.registerTool(
      `duolingo_get_${name}`,
      {
        title,
        description: `${title}. Authenticated CN account only.`,
        inputSchema: input({
          username: usernameField,
          ...pageFields,
          response_format: ResponseFormatSchema,
        }),
        annotations: READ_ONLY,
      },
      ({ response_format, ...query }, { signal }) =>
        reply(() => view(query), response_format, signal),
    );
  }
  for (const [name, title, view] of queries) {
    server.registerTool(
      `duolingo_get_${name}`,
      {
        title,
        description: `${title} for the authenticated Duolingo CN account only.`,
        inputSchema: input({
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
        inputSchema: input({
          username: usernameField,
          language_abbr: chinaLanguageCode,
          ...pageFields,
          response_format: ResponseFormatSchema,
        }),
        annotations: READ_ONLY,
      },
      ({ username, language_abbr, response_format, ...page }, { signal }) =>
        reply(
          () => {
            checkAccount(username);
            return view({ language_abbr, ...page });
          },
          response_format,
          signal,
        ),
    );
  }
}
