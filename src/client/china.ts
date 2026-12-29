import type { AxiosInstance } from 'axios';
import { z } from 'zod';
import {
  DuolingoAuthError,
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
  blockScript: z.never().optional(),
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
  finishedLevels: count,
  finishedLessons: count,
  levels: count,
});
const current = z.object({
  currentCourse: z.object({
    learningLanguage: text,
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

/** Only authenticated profile reads. No arbitrary fields, IDs or origin. */
export class ChinaProfile {
  readonly #id: number;
  readonly #username: string;
  readonly #pending = new Map<string, Promise<unknown>>();
  readonly #http: AxiosInstance;

  constructor(http: AxiosInstance, username: string, jwt: string) {
    this.#id = subject(jwt);
    this.#username = username.toLowerCase();
    this.#http = http;
  }

  #fetch(url: string) {
    const pending = this.#pending.get(url);
    if (pending) return pending;
    const request = withRetries(() =>
      this.#http.get<unknown>(url, { signal: AbortSignal.timeout(10_000) }),
    )
      .then((response) => response.data)
      .catch((err: unknown) => {
        throw toRequestError(err);
      })
      .finally(() => this.#pending.delete(url));
    this.#pending.set(url, request);
    return request;
  }

  async #read<T>(fields: string, schema: z.ZodType<T>, username?: string) {
    if (username !== undefined && username.toLowerCase() !== this.#username) {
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
      throw new DuolingoAuthError('CN profile identity missing or mismatched.');
    }
    if (!envelope.safeParse(data).success) {
      throw new DuolingoClientError('CN returned an error or challenge.');
    }
    const result = schema.safeParse(data);
    if (!result.success) {
      throw new DuolingoClientError(`Missing or invalid CN fields: ${fields}.`);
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

  dailyXp(username?: string) {
    return this.#read('xpGoal,xpGains', daily, username);
  }

  async health() {
    return (await this.#read('health', z.object({ health }))).health;
  }
}
