import {
  boundedRows,
  count,
  label as text,
  finishHistoryWindow,
  historyWindow,
  parseHistory,
  pathMask,
  pathSchema,
  selectPath,
  validatePathQuery,
  type PathQuery,
} from './china-study.js';
export { chinaLanguageCode } from './china-study.js';
import https from 'node:https';
import type { IncomingMessage } from 'node:http';
import { AsyncLocalStorage } from 'node:async_hooks';
import { isAxiosError, type AxiosInstance } from 'axios';
import { z } from 'zod';
import {
  DuolingoAuthError,
  DuolingoCaptchaError,
  hasBlockScript,
  httpError,
  DuolingoClientError,
  toRequestError,
} from './errors.js';
import { parseRetryAfter, retryAfterMs } from './retry.js';

import {
  validate,
  pageSchema,
  pageInfo,
  type Page,
} from './china-pagination.js';
import {
  catalogue,
  checkLanguage,
  current,
  details,
  enrollment,
  firstFollowing,
  goalProjection,
  languageCourses,
  settingsMask,
  settingsSchema,
  skillPage,
  streakSchema,
  topicQuery,
  type TopicQuery,
} from './china-projections.js';
import {
  chinaHttp,
  chinaPendingKey,
  chinaSend,
  loadLearnedLexemeCount,
  loadLearnedLexemes,
  type ChinaVocabClient,
  type VocabCountQuery,
  type VocabQuery,
} from './china-vocab.js';

const identity = z.object({ id: count.positive(), username: text });
const envelope = z.object({
  error: z.never().optional(),
  errors: z.never().optional(),
});
const summary = identity.extend({
  currentCourseId: text.optional(),
  learningLanguage: text.optional(),
  fromLanguage: text.optional(),
  totalXp: count.optional(),
});
const health = z.object({
  hearts: count,
  maxHearts: count,
  healthEnabled: z.boolean().optional(),
  unlimitedHeartsAvailable: z.boolean().optional(),
  eligibleForFreeRefill: z.boolean().optional(),
  secondsUntilNextHeartSegment: count.nullish(),
  secondsPerHeartSegment: count.optional(),
  useHealth: z.boolean().optional(),
});
const skillsMask =
  'currentCourse{learningLanguage,fromLanguage,skills{id,name,finishedLevels,finishedLessons,levels}}';
const daily = z.object({
  xpGoal: count,
  xpGains: boundedRows(
    z.object({ time: count.max(9_999_999_999), xp: count }),
    0,
    2048,
  ),
});

function checkBody(data: unknown) {
  if (typeof data === 'string')
    throw new DuolingoClientError(
      'Invalid CN response body. Expected a profile object.',
      'INVALID_BODY',
    );
  if (hasBlockScript(data)) throw new DuolingoCaptchaError();
}
function checkEnvelope(data: unknown) {
  if (
    data !== null &&
    typeof data === 'object' &&
    !Array.isArray(data) &&
    !envelope.safeParse(data).success
  ) {
    throw new DuolingoClientError(
      'CN returned an error response.',
      'API_ERROR',
    );
  }
}

// The subject selects a path only. Duolingo authenticates the bearer token.
function subject(jwt: string): number {
  const invalid = new DuolingoAuthError('Invalid CN JWT or numeric subject.');
  const payload = /^[\w-]+\.([\w-]+)\.[\w-]+$/.exec(jwt)?.[1];
  if (!payload) throw invalid;

  const bytes = Buffer.from(payload, 'base64url');
  if (bytes.toString('base64url') !== payload) throw invalid;
  let claims: unknown;
  try {
    claims = JSON.parse(bytes.toString('utf8'));
  } catch {
    throw invalid;
  }
  const result = z
    .object({ sub: z.union([count, z.string().regex(/^[1-9]\d*$/)]) })
    .safeParse(claims);
  if (!result.success) throw invalid;
  const id = Number(result.data.sub);
  if (!Number.isSafeInteger(id) || id < 1) throw invalid;
  return id;
}

// Carry the caller across shared CLI/MCP views without storing it on the singleton.
export const chinaCaller = new AsyncLocalStorage<AbortSignal>();
interface PendingRead {
  controller: AbortController;
  request: Promise<unknown>;
  subscribers: number;
}

/** Only authenticated profile reads. No arbitrary fields, IDs or origin. */
export class ChinaProfile {
  readonly #id: number;
  readonly #username: string;
  readonly #pending = new Map<string, PendingRead>();
  readonly #http: AxiosInstance;
  #pausedUntil = 0;
  #halt?: DuolingoClientError;

  #guard() {
    if (this.#halt) throw this.#halt;
    if (Date.now() < this.#pausedUntil)
      throw new DuolingoClientError(
        'CN cooldown active. Do not retry automatically.',
        'RATE_LIMIT',
      );
  }

  constructor(http: AxiosInstance, username: string, jwt: string) {
    this.#id = subject(jwt);
    this.#username = username.toLowerCase();
    this.#http = http;
  }

  // A cancelled request may settle after a new request for the same URL starts.
  #remove(url: string, pending: PendingRead) {
    if (this.#pending.get(url) === pending) this.#pending.delete(url);
  }

  #stop(error: DuolingoClientError, delay?: number) {
    if (error.code === 'RATE_LIMIT') {
      this.#pausedUntil = Math.max(
        this.#pausedUntil,
        Date.now() + Math.max(60000, delay ?? 0),
      );
    }
    if (error.code === 'AUTH' || error.code === 'CHALLENGE') this.#halt = error;
  }

  async #attempt(
    url: string,
    maxContentLength: number,
    signal: AbortSignal,
    post?: unknown,
  ) {
    this.#guard();
    let stopped: DuolingoClientError | undefined;
    const probe = new AbortController();
    let timer: NodeJS.Timeout | undefined;
    // Axios can lose the status on overflow or abort. Observe headers on the
    // same direct HTTPS request, before Axios starts decoding the bounded body.
    const transport = {
      request: (
        options: https.RequestOptions,
        receive: (res: IncomingMessage) => void,
      ) =>
        https.request(options, (res) => {
          const status = res.statusCode;
          if (status === 429 || status === 401 || status === 403) {
            stopped = httpError(status);
            this.#stop(stopped, parseRetryAfter(res.headers['retry-after']));
            // Allow a small, prompt challenge response to refine the error.
            // A stalled peer cannot hold the caller for the full GET deadline.
            timer = setTimeout(() => probe.abort(), 100);
          }
          receive(res);
        }),
    };
    try {
      const config = {
        transport,
        maxContentLength,
        signal: AbortSignal.any([signal, probe.signal]),
      };
      const { data, status, headers } = await chinaHttp(
        this.#http,
        url,
        config,
        post,
      );
      if (
        status === 206 ||
        Object.keys(headers).some(
          (key) => key.toLowerCase() === 'content-range',
        )
      )
        throw new DuolingoClientError(
          'Partial CN response refused.',
          'INVALID_BODY',
        );
      checkBody(data);
      checkEnvelope(data);
      return data;
    } catch (error) {
      const safe = toRequestError(error);
      if (stopped && safe.code !== 'CHALLENGE') throw stopped;
      if (
        isAxiosError(error) &&
        !error.response &&
        error.code === 'ERR_BAD_RESPONSE'
      )
        throw new DuolingoClientError(
          'Invalid or oversized CN response.',
          'INVALID_BODY',
        );
      this.#stop(safe, retryAfterMs(error));
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }

  #start(
    key: string,
    url: string,
    maxContentLength = 2 * 1024 * 1024,
    post?: unknown,
  ): PendingRead {
    if (this.#pending.size >= 2)
      throw new DuolingoClientError('CN request capacity reached.', 'BUSY');
    const controller = new AbortController();
    const deadline = AbortSignal.timeout(10000);
    const signal = AbortSignal.any([controller.signal, deadline]);
    const send = () => this.#attempt(url, maxContentLength, signal, post);
    // Vocabulary POSTs are queries, but they are still not retried.
    const request = chinaSend(send, post, signal)
      .catch((error: unknown) => {
        if (deadline.aborted)
          throw new DuolingoClientError(
            'CN request deadline exceeded.',
            'DEADLINE',
          );
        throw toRequestError(error);
      })
      .finally(() => this.#remove(key, pending));
    const pending: PendingRead = { controller, request, subscribers: 0 };
    this.#pending.set(key, pending);
    return pending;
  }

  #fetch(url: string, maxContentLength?: number, post?: unknown) {
    const caller = chinaCaller.getStore();
    const cancelled = new DuolingoClientError(
      'CN request cancelled.',
      'CANCELLED',
    );
    if (caller?.aborted) throw cancelled;
    this.#guard();
    const key = chinaPendingKey(url, post);
    const pending =
      this.#pending.get(key) ?? this.#start(key, url, maxContentLength, post);
    if (pending.subscribers >= 16)
      throw new DuolingoClientError('Too many CN subscribers.', 'BUSY');
    pending.subscribers++;
    if (!caller) return pending.request;
    return new Promise<unknown>((resolve, reject) => {
      const cancel = () => {
        reject(cancelled);
        if (--pending.subscribers === 0) {
          this.#remove(key, pending);
          pending.controller.abort();
        }
      };
      caller.addEventListener('abort', cancel, { once: true });
      void pending.request
        .then(resolve, reject)
        .finally(() => caller.removeEventListener('abort', cancel));
    });
  }

  async #read<T>(fields: string, schema: z.ZodType<T>, username?: string) {
    if (
      username !== undefined &&
      (typeof username !== 'string' ||
        username.toLowerCase() !== this.#username)
    ) {
      throw new DuolingoClientError('CN only supports the authenticated user.');
    }
    const version = fields === skillsMask ? '2017-06-30' : '2023-05-23';
    const data = await this.#fetch(
      `https://www.duolingo.cn/${version}/users/${this.#id}?fields=id,username,${fields}`,
    );
    const user = identity.safeParse(data);
    if (
      !user.success ||
      user.data.id !== this.#id ||
      user.data.username.toLowerCase() !== this.#username
    ) {
      throw new DuolingoAuthError(
        'CN profile identity missing or mismatched.',
        'IDENTITY',
      );
    }
    const result = schema.safeParse(data);
    if (!result.success) {
      throw new DuolingoClientError(
        `Missing or invalid CN fields: ${fields}.`,
        'INVALID_FIELDS',
      );
    }
    return result.data;
  }

  user(username?: string) {
    return this.#read(
      'currentCourseId,learningLanguage,fromLanguage,totalXp',
      summary,
      username,
    );
  }

  courses(username?: string) {
    return this.#read('courses,currentCourseId', enrollment, username);
  }

  streak(username?: string) {
    return this.#read(
      'streak,streakData{currentStreak,longestStreak,previousStreak}',
      streakSchema,
      username,
    );
  }

  async currentCourseSkills(username?: string) {
    return (await this.#read(skillsMask, current, username)).currentCourse;
  }

  currencies() {
    return this.#read(
      'gems,lingots',
      z.object({ gems: count, lingots: count }),
    );
  }

  async xpSummaries(startDate: string) {
    const window = historyWindow(startDate);
    const data = await this.#fetch(
      `https://www.duolingo.cn/2023-05-23/users/${this.#id}/xp_summaries?startDate=${window.start_date}`,
      64 * 1024,
    );
    if (data === null || typeof data !== 'object' || Array.isArray(data))
      throw new DuolingoClientError(
        'Invalid CN XP response body.',
        'INVALID_BODY',
      );
    return parseHistory(data, this.#id, finishHistoryWindow(window));
  }

  async coursePath(query: PathQuery = {}) {
    const selection = validatePathQuery(query);
    return selectPath(await this.#read(pathMask, pathSchema), selection);
  }

  async settings(query: Record<string, never> = {}) {
    validate(z.strictObject({}), query);
    return {
      ...(await this.#read(settingsMask, settingsSchema)),
      coverage:
        'Six profile flags only. Missing or null unknown. Device permissions and legacy notifications unverified.',
    };
  }

  async streakGoal(query: Record<string, never> = {}) {
    validate(z.strictObject({}), query);
    return goalProjection(
      await this.#fetch(
        `https://www.duolingo.cn/users/${this.#id}/streak-goal-current`,
        65536,
      ),
      this.#id,
    );
  }

  async friends(query: Record<string, never> = {}) {
    validate(z.strictObject({}), query);
    return firstFollowing(
      await this.#fetch(
        `https://www.duolingo.cn/2017-06-30/friends/users/${this.#id}/following?pageSize=5&viewerId=${this.#id}`,
        256 * 1024,
      ),
    );
  }

  async shopItems(query: Page = {}) {
    const page = validate(pageSchema, query);
    return catalogue(
      await this.#fetch('https://www.duolingo.cn/2023-05-23/shop-items'),
      page,
    );
  }

  async languageDetails(name: string, username?: string) {
    validate(text, name);
    return details(await this.courses(username), name);
  }

  async topics(query: TopicQuery) {
    const {
      language_abbr,
      username,
      filter = 'known',
      ...page
    } = validate(topicQuery, query);
    return {
      filter,
      ...skillPage(
        await this.currentCourseSkills(username),
        page,
        language_abbr,
        filter,
      ),
    };
  }

  #vocab(): ChinaVocabClient {
    return {
      id: this.#id,
      currentCourseSkills: (username) => this.currentCourseSkills(username),
      get: (url, max) => this.#fetch(url, max),
      post: (url, body, max) => this.#fetch(url, max, body),
    };
  }

  learnedLexemeCount(query: VocabCountQuery) {
    return loadLearnedLexemeCount(this.#vocab(), query);
  }

  learnedLexemes(query: VocabQuery) {
    return loadLearnedLexemes(this.#vocab(), query);
  }

  async skillsPage(
    query: Page = {},
    username?: string,
    learnedLanguage?: string,
  ) {
    const page = validate(pageSchema, query);
    if (learnedLanguage !== undefined) checkLanguage(learnedLanguage);
    return skillPage(
      await this.currentCourseSkills(username),
      page,
      learnedLanguage,
      learnedLanguage === undefined ? undefined : 'known',
    );
  }

  async languageProgress(language: string, query?: Page) {
    checkLanguage(language);
    const page = query === undefined ? undefined : validate(pageSchema, query);
    const matches = languageCourses(await this.courses())
      .filter((c) => c.abbreviation === language)
      .map(({ course }) => {
        if (course.xp == null)
          throw new DuolingoClientError('Missing CN course XP.');
        return { ...course, xp: course.xp };
      });
    if (!matches.length)
      throw new DuolingoClientError('No matching CN language course.');
    if (!page) return matches;
    const info = pageInfo(matches.length, page);
    return {
      ...info,
      courses: matches.slice(info.offset, info.offset + info.limit),
      coverage:
        'Local page of matching enrollments. XP only, no mastery estimate.',
    };
  }

  dailyXp(username?: string) {
    return this.#read('xpGoal,xpGains', daily, username);
  }

  async health() {
    return (await this.#read('health', z.object({ health }))).health;
  }
}
