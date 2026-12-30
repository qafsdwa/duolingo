/**
 * The `duolingo` command line interface.
 *
 * Prints JSON by default (`--format markdown` for readable text) and shares
 * its queries with the MCP tools. `duolingo mcp` starts the MCP server.
 *
 * Credentials come from DUOLINGO_USERNAME and DUOLINGO_JWT, or from the
 * config file ~/.config/duolingo/config (complete same-region overrides only).
 */

import { Command, CommanderError, Option } from 'commander';
import {
  DuolingoClientError,
  DuolingoNotFoundError,
} from '../client/errors.js';
import { vocabSort, type VocabQuery } from '../client/china-vocab.js';
import {
  MAX_VOCAB_OFFSET,
  vocabOffset,
  vocabOffsetError,
} from '../client/china-pagination.js';
import { startMcpServer } from '../mcp.js';
import { handleError } from '../tools/helpers.js';
import { version } from '../version.js';
import {
  coursesView,
  currenciesView,
  healthView,
  languagesView,
  shopItemsView,
  switchCourseView,
} from '../views/account.js';
import { coursePathView, xpSummariesView } from '../views/china-study.js';
import { chinaKnownWords } from '../views/china.js';
import { settingsView, userInfoView } from '../views/profile.js';
import {
  calendarView,
  dailyXpProgressView,
  streakGoalView,
  streakInfoView,
} from '../views/progress.js';
import { friendsView, leaderboardView } from '../views/social.js';
import {
  currentCourseSkillsView,
  audioUrlView,
  knownWordsView,
  languageDetailsView,
  languageProgressView,
  languageVoicesView,
  learnedSkillsView,
  TOPIC_FILTERS,
  topicsView,
  type TopicFilter,
} from '../views/language.js';
import { toJson, type ResponseFormat, type View } from '../views/view.js';
import { loadConfigFile } from './config-file.js';

export interface CliOptions {
  /** Config file to load; defaults to ~/.config/duolingo/config. */
  configFile?: string;
}

interface UserOpts {
  offset?: number;
  limit?: number;
  username?: string;
}

/**
 * Render a view for the terminal. JSON always prints the data, markdown the
 * rendered text. A view without data means nothing was found: an error.
 */
export function formatView(view: View, format: ResponseFormat): string {
  if (view.data === undefined) {
    throw new DuolingoNotFoundError(String(view.message));
  }
  if (format === 'json') return toJson(view.data);
  return view.message ?? view.markdown();
}

/** Build the CLI. It throws instead of exiting, see `main`. */
export function buildProgram(options: CliOptions = {}): Command {
  const program = new Command();

  program
    .name('duolingo')
    .description(
      'Read your Duolingo data: profile, streak, XP, courses, topics, words and more,\n' +
        'and switch your active course.\n' +
        'DUOLINGO_REGION=cn limits commands to user, courses, languages, progress, streak, xp, health, currencies, calendar, current-course-skills, learned-skills, known-words (blocked), xp-summaries, course-path, settings, streak-goal, friends, language, topics and shop.\n' +
        'Credentials: DUOLINGO_USERNAME and DUOLINGO_JWT, from the environment or\n' +
        '~/.config/duolingo/config (include DUOLINGO_REGION, KEY=VALUE, mode 0600).',
    )
    .version(version)
    .addOption(
      new Option('-f, --format <format>', 'output format')
        .choices(['json', 'markdown'])
        .default('json'),
    )
    .exitOverride()
    .hook('preAction', (_, cmd) => {
      loadConfigFile(options.configFile);
      const { offset, limit } = cmd.opts<UserOpts>();
      if (
        (offset !== undefined || limit !== undefined) &&
        process.env.DUOLINGO_REGION !== 'cn' &&
        cmd.name() !== 'course-path'
      )
        throw new DuolingoClientError('Page options require CN.');
    });

  async function show(load: () => Promise<View>): Promise<void> {
    const { format } = program.opts<{ format: ResponseFormat }>();
    const text = formatView(await load(), format);
    process.stdout.write(`${text}\n`);
  }

  const index = (value: string) => {
    const parsed = /^(0|[1-9][0-9]*)$/.test(value) ? Number(value) : NaN;
    return Number.isSafeInteger(parsed) ? parsed : NaN;
  };
  const paged = (command: string) =>
    program
      .command(command)
      .option('--offset <position>', 'CN only: local offset', index)
      .option('--limit <count>', 'CN only: page size 1–20', index);
  const usernameOption = (): Option =>
    new Option(
      '-u, --username <name>',
      'Duolingo user to query (default: the authenticated user)',
    );

  // ── MCP ───────────────────────────────────────────────────────────────────

  program
    .command('mcp')
    .description('Start the MCP server (stdio)')
    .action(startMcpServer);

  // ── Account ───────────────────────────────────────────────────────────────

  program
    .command('user')
    .description('Profile: name, bio, location, followers, languages')
    .addOption(usernameOption())
    .action((opts: UserOpts) => show(() => userInfoView(opts)));

  program
    .command('settings')
    .description('Account settings of the authenticated user')
    .action(() => show(settingsView));

  program
    .command('streak')
    .description('Streak records (daily goal only on Global)')
    .addOption(usernameOption())
    .action((opts: UserOpts) => show(() => streakInfoView(opts)));

  paged('xp')
    .description('Daily XP (CN pages observed gains, actual total unknown)')
    .action((opts: UserOpts) => show(() => dailyXpProgressView(opts)));

  program
    .command('languages')
    .description(
      "Languages the user is learning, with abbreviations (e.g. 'fr')",
    )
    .addOption(usernameOption())
    .action((opts: UserOpts) => show(() => languagesView(opts)));

  program
    .command('courses')
    .description('All courses, including Math, Chess and Music')
    .addOption(usernameOption())
    .action((opts: UserOpts) => show(() => coursesView(opts)));

  program
    .command('switch-course <abbr>')
    .description(
      "Global only: Make another of your language courses the active one (e.g. 'es'); " +
        'the Duolingo apps switch too',
    )
    .option('--from <abbr>', "language the course is taught in (e.g. 'en')")
    .action((abbr: string, opts: { from?: string }) =>
      show(() =>
        switchCourseView({ language_abbr: abbr, from_language: opts.from }),
      ),
    );

  program
    .command('friends')
    .description(
      'Users the authenticated user follows (CN first page, up to five)',
    )
    .action(() => show(friendsView));

  paged('current-course-skills')
    .description(
      'CN only: grouped skill names and reported counts for the current course',
    )
    .addOption(usernameOption())
    .action((opts: UserOpts) => show(() => currentCourseSkillsView(opts)));

  program
    .command('xp-summaries <start-date>')
    .description(
      'CN only: returned XP summaries since YYYY-MM-DD (last 31 UTC dates, duration unit unknown)',
    )
    .action((start: string) => show(() => xpSummariesView(start)));

  program
    .command('course-path')
    .description(
      'CN only: current course sections and unit objectives. Active level unavailable',
    )
    .option('--section-index <index>', 'exact reported section index', index)
    .option('--offset <position>', 'zero-based position within section', index)
    .option('--limit <count>', '1–20 units, default 10', index)
    .action(
      ({
        sectionIndex,
        offset,
        limit,
      }: {
        sectionIndex?: number;
        offset?: number;
        limit?: number;
      }) =>
        show(() =>
          coursePathView({ section_index: sectionIndex, offset, limit }),
        ),
    );

  paged('calendar')
    .description(
      'Recent activity, newest first (CN: paged XP sample, missing days unknown)',
    )
    .addOption(usernameOption())
    .action((opts: UserOpts) => show(() => calendarView(opts)));

  program
    .command('leaderboard')
    .description('Global only: Friends ranked by XP')
    .addOption(
      new Option('--unit <unit>', 'time unit')
        .choices(['week', 'month'])
        .default('week'),
    )
    .action((opts: { unit: 'week' | 'month' }) =>
      show(() => leaderboardView(opts)),
    );

  paged('shop')
    .description('Shop items and their prices (read-only)')
    .action((opts: UserOpts) => show(() => shopItemsView(opts)));

  program
    .command('health')
    .description('Hearts and refill status')
    .action(() => show(healthView));

  program
    .command('currencies')
    .description('Gem and lingot balances')
    .action(() => show(currenciesView));

  program
    .command('streak-goal')
    .description('Current streak goal (CN excludes checkpoints)')
    .action(() => show(streakGoalView));

  // ── Language ──────────────────────────────────────────────────────────────

  program
    .command('language <name>')
    .description(
      'Language details (CN matches exact enrollment names and reports XP)',
    )
    .addOption(usernameOption())
    .action((name: string, opts: UserOpts) =>
      show(() => languageDetailsView({ language_name: name, ...opts })),
    );

  paged('progress <abbr>')
    .description("Detailed progress in a language (e.g. 'fr')")
    .action((abbr: string, opts: UserOpts) =>
      show(() => languageProgressView({ language_abbr: abbr, ...opts })),
    );

  paged('topics <abbr>')
    .description('Topic names (CN: finished levels only, no review history)')
    .addOption(usernameOption())
    .addOption(
      new Option(
        '--filter <filter>',
        'Global: known, unknown, golden or reviewable. CN: known (>0 finished levels) or unknown (=0) only',
      )
        .choices(TOPIC_FILTERS)
        .default('known'),
    )
    .action((abbr: string, opts: UserOpts & { filter: TopicFilter }) =>
      show(() => topicsView({ language_abbr: abbr, ...opts })),
    );

  program
    .command('known-words <abbr>')
    .option(
      '--offset <position>',
      `CN only: zero-based server startIndex, 0–${MAX_VOCAB_OFFSET} (default 0)`,
      (value) => {
        const parsed = vocabOffset.safeParse(index(value));
        if (!parsed.success) throw new DuolingoClientError(vocabOffsetError);
        return parsed.data;
      },
    )
    .option(
      '--limit <count>',
      'CN only: server page size 1–20 (default 10)',
      index,
    )
    .description(
      "Words learned in a language (e.g. 'fr'). CN POST BLOCKED before HTTP, side effects unverified. No stable snapshot across pages. Equal text may have different senses.",
    )
    .addOption(usernameOption())
    .option(
      '--sort-by <order>',
      'CN only: LEARNED_DATE (default) or ALPHABETICAL',
      (value) => {
        const parsed = vocabSort.safeParse(value);
        if (!parsed.success)
          throw new DuolingoClientError('Use LEARNED_DATE or ALPHABETICAL.');
        return parsed.data;
      },
    )
    .action(
      (abbr: string, opts: UserOpts & { sortBy?: VocabQuery['sort_by'] }) => {
        if (opts.sortBy !== undefined && process.env.DUOLINGO_REGION !== 'cn')
          throw new DuolingoClientError('Sort options require CN.');
        return show(async () => {
          const query = {
            language_abbr: abbr,
            ...opts,
            sort_by: opts.sortBy,
          };
          if (process.env.DUOLINGO_REGION !== 'cn')
            return knownWordsView(query);
          return chinaKnownWords(query);
        });
      },
    );

  paged('learned-skills <abbr>')
    .description(
      "Learned skills (CN: current course, finishedLevels > 0) in a language (e.g. 'fr')",
    )
    .addOption(usernameOption())
    .action((abbr: string, opts: UserOpts) =>
      show(() => learnedSkillsView({ language_abbr: abbr, ...opts })),
    );

  program
    .command('voices [abbr]')
    .description(
      'Global only: Text-to-speech voices (default: current language)',
    )
    .action((abbr?: string) =>
      show(() => languageVoicesView({ language_abbr: abbr })),
    );

  program
    .command('audio-url <word> [abbr]')
    .description('Global only: URL of the pronunciation audio of a word')
    .option('--voice <voice>', "voice to use (e.g. 'mathieu')")
    .option('--no-random', 'use the default voice instead of a random one')
    .action(
      (
        word: string,
        abbr: string | undefined,
        opts: { voice?: string; random: boolean },
      ) => show(() => audioUrlView({ word, language_abbr: abbr, ...opts })),
    );

  return program;
}

/** Run the CLI with the given arguments. Returns the exit code. */
export async function main(
  argv: string[],
  options: CliOptions = {},
): Promise<number> {
  try {
    await buildProgram(options).parseAsync(argv, { from: 'user' });
    return 0;
  } catch (err) {
    // Commander already printed help, the version or a usage error.
    if (err instanceof CommanderError) return err.exitCode;
    const message =
      process.env.DUOLINGO_REGION === 'cn' &&
      !(err instanceof DuolingoClientError)
        ? 'Error: Unexpected CN error.'
        : handleError(err);
    process.stderr.write(`[duolingo] ${message}\n`);
    return 1;
  }
}
