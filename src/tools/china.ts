import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { getClient } from '../client/duolingo.js';
import { DuolingoClientError } from '../client/errors.js';
import { coursesView, healthView, languagesView } from '../views/account.js';
import { languageProgressView } from '../views/language.js';
import { userInfoView } from '../views/profile.js';
import { dailyXpProgressView, streakInfoView } from '../views/progress.js';
import { READ_ONLY, reply, ResponseFormatSchema } from './helpers.js';

const usernameField = z.string().optional().describe('Your own username only.');

function checkAccount(username?: string): void {
  const client = getClient();
  if (!client.cn || !client.isAuthenticatedUser(username)) {
    throw new DuolingoClientError('CN only supports the authenticated user.');
  }
}

const queries = [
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
    'Daily XP goal and gains today (UTC+08:00)',
    dailyXpProgressView,
  ],
  ['health', 'Current and maximum hearts', healthView],
] as const;

export function registerChinaTools(server: McpServer): void {
  for (const [name, title, view] of queries) {
    server.registerTool(
      `duolingo_get_${name}`,
      {
        title,
        description: `${title} for the authenticated Duolingo CN account only.`,
        inputSchema: {
          username: usernameField,
          response_format: ResponseFormatSchema,
        },
        annotations: READ_ONLY,
      },
      ({ username, response_format }) =>
        reply(() => {
          checkAccount(username);
          return view({ username });
        }, response_format),
    );
  }
  server.registerTool(
    'duolingo_get_language_progress',
    {
      title: 'Language course XP',
      description:
        'Read XP for each matching course of the authenticated CN account. Use duolingo_get_languages for codes.',
      inputSchema: {
        username: usernameField,
        language_abbr: z.string().min(2).max(5),
        response_format: ResponseFormatSchema,
      },
      annotations: READ_ONLY,
    },
    ({ username, language_abbr, response_format }) =>
      reply(() => {
        checkAccount(username);
        return languageProgressView({ language_abbr });
      }, response_format),
  );
}
