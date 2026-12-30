import {
  chinaLanguageCode,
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
import { AsyncLocalStorage } from 'node:async_hooks';
import { isAxiosError, type AxiosInstance } from 'axios';
import { z } from 'zod';
import {
  DuolingoAuthError,
  DuolingoCaptchaError,
  hasBlockScript,
  DuolingoClientError,
  toRequestError,
} from './errors.js';
import { withRetries } from './retry.js';

const count = z.number().int().nonnegative();
const text = z
  .string()
  .min(1)
  .regex(/^\S(?:.*\S)?$/);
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
const course = z.object({
  id: text,
  subject: text.optional(),
  title: text.optional(),
  learningLanguage: text.optional(),
  fromLanguage: text.optional(),
  topic: text.optional(),
  xp: count.optional(),
});
const enrollment = z.object({
  courses: z.array(course),
  currentCourseId: text.optional(),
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
const skill = z.object({
  id: text,
  name: text,
  finishedLevels: count.nullable(),
  finishedLessons: count.nullable(),
  levels: count,
});
const current = z.object({
  currentCourse: z.object({
    learningLanguage: chinaLanguageCode,
    fromLanguage: text,
    skills: z.array(z.array(skill)),
  }),
});
const skillsMask =
  'currentCourse{learningLanguage,fromLanguage,skills{id,name,finishedLevels,finishedLessons,levels}}';
const daily = z.object({
  xpGoal: count,
  xpGains: z.array(z.object({ time: count.max(9_999_999_999), xp: count })),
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
  if (!envelope.safeParse(data).success) {
    throw new DuolingoClientError(
      'CN returned an error or challenge.',
      'CHALLENGE',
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

  constructor(http: AxiosInstance, username: string, jwt: string) {
    this.#id = subject(jwt);
    this.#username = username.toLowerCase();
    this.#http = http;
  }

  // A cancelled request may settle after a new request for the same URL starts.
  #remove(url: string, pending: PendingRead) {
    if (this.#pending.get(url) === pending) this.#pending.delete(url);
  }

  #start(url: string, maxContentLength?: number): PendingRead {
    const controller = new AbortController();
    const { signal } = controller;
    const request = withRetries(
      () =>
        this.#http
          .get<unknown>(url, {
            maxContentLength,
            signal: AbortSignal.any([signal, AbortSignal.timeout(10_000)]),
          })
          .catch((error: unknown) => {
            // Axios reports a response limit without an HTTP status. Do not retry it as a reset.
            if (
              maxContentLength &&
              isAxiosError(error) &&
              !error.response &&
              error.code === 'ERR_BAD_RESPONSE'
            )
              throw new DuolingoClientError(
                'Invalid or oversized CN response.',
                'INVALID_BODY',
              );
            throw error;
          }),
      signal,
    )
      .then((response) => response.data)
      .catch((err: unknown) => {
        throw toRequestError(err);
      })
      .finally(() => {
        this.#remove(url, pending);
      });
    const pending: PendingRead = { controller, request, subscribers: 0 };
    this.#pending.set(url, pending);
    return pending;
  }

  #fetch(url: string, maxContentLength?: number) {
    const caller = chinaCaller.getStore();
    caller?.throwIfAborted();
    const pending =
      this.#pending.get(url) ?? this.#start(url, maxContentLength);
    pending.subscribers++;
    if (!caller) return pending.request;
    return new Promise<unknown>((resolve, reject) => {
      const cancel = () => {
        reject(new DuolingoClientError('CN request cancelled.'));
        if (--pending.subscribers === 0) {
          this.#remove(url, pending);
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
    if (username !== undefined && username.toLowerCase() !== this.#username) {
      throw new DuolingoClientError('CN only supports the authenticated user.');
    }
    const version = fields === skillsMask ? '2017-06-30' : '2023-05-23';
    const data = await this.#fetch(
      `https://www.duolingo.cn/${version}/users/${this.#id}?fields=id,username,${fields}`,
      fields === pathMask ? 2 * 1024 * 1024 : undefined,
    );
    checkBody(data);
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
    checkEnvelope(data);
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
    return this.#read('streak', z.object({ streak: count }), username);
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
    checkBody(data);
    if (data === null || typeof data !== 'object' || Array.isArray(data))
      throw new DuolingoClientError(
        'Invalid CN XP response body.',
        'INVALID_BODY',
      );
    checkEnvelope(data);
    return parseHistory(data, this.#id, finishHistoryWindow(window));
  }

  async coursePath(query: PathQuery = {}) {
    const selection = validatePathQuery(query);
    return selectPath(await this.#read(pathMask, pathSchema), selection);
  }

  dailyXp(username?: string) {
    return this.#read('xpGoal,xpGains', daily, username);
  }

  async health() {
    return (await this.#read('health', z.object({ health }))).health;
  }
}
