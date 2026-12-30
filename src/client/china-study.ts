import { z } from 'zod';
import { DuolingoAuthError, DuolingoClientError } from './errors.js';

export const count = z.number().int().nonnegative();
// Prevent terminal sequences and direction-control spoofing in JSON/SDK
// as well as Markdown. Permit ordinary line breaks only in objectives.
const hasControls = (value: string) =>
  /[\p{Cc}\p{Bidi_Control}\u2028\u2029]/u.test(value);
export const label = z
  .string()
  .max(128)
  .regex(/^\S(?:.*\S)?$/)
  .refine((value) => !hasControls(value));
export const chinaLanguageCode = z
  .string()
  .max(32)
  .regex(/^[a-zA-Z]{2,8}(?:-[a-zA-Z0-9]{1,8})*$/);

export function invalid(message: string): never {
  throw new DuolingoClientError(message, 'INVALID_FIELDS');
}

export const pathMask =
  'currentCourse{learningLanguage,fromLanguage,pathSectioned{index,debugName,completedUnits,totalUnits,type,units{unitIndex,teachingObjective}}}';
// Reject oversized arrays before validating each nested object.
export function boundedRows<T extends z.ZodType>(
  item: T,
  min: number,
  max: number,
) {
  return z.array(z.unknown()).min(min).max(max).pipe(z.array(item));
}
const section = z.object({
  index: count,
  debugName: label,
  type: label,
  status: z.never().optional(),
  completedUnits: count,
  totalUnits: count,
  units: boundedRows(
    z.object({
      unitIndex: count,
      teachingObjective: z
        .string()
        .max(512)
        .refine((value) => !hasControls(value.replace(/[\t\r\n]/g, '')))
        .nullable(),
    }),
    0,
    1024,
  ),
});
export const pathSchema = z.object({
  currentCourse: z.object({
    learningLanguage: chinaLanguageCode,
    fromLanguage: chinaLanguageCode,
    pathSectioned: boundedRows(section, 1, 64),
  }),
});

export const pathFields = {
  section_index: count
    .optional()
    .describe('Exact reported section index. Omit for the section list.'),
  offset: count
    .optional()
    .describe('Zero-based position within the selected section, default 0.'),
  limit: count
    .min(1)
    .max(20)
    .optional()
    .describe('Units to show, default 10, maximum 20.'),
};
const pathQuery = z.strictObject(pathFields);
export type PathQuery = z.infer<typeof pathQuery>;
export function validatePathQuery(input: PathQuery) {
  const parsed = pathQuery.safeParse(input);
  if (!parsed.success)
    invalid(
      'Invalid CN path selection. Use nonnegative indices and offset, limit 1–20.',
    );
  const { section_index, offset, limit } = parsed.data;
  if (
    section_index === undefined &&
    (offset !== undefined || limit !== undefined)
  )
    invalid('Unit paging requires a section index.');
  return parsed.data;
}

export function selectPath(
  { currentCourse }: z.infer<typeof pathSchema>,
  query: PathQuery,
) {
  const { pathSectioned, ...pair } = currentCourse;
  const indices = new Set<number>();
  const unitsSeen = new Set<number>();
  const sections = pathSectioned.map(({ units, status: _status, ...info }) => {
    if (
      indices.has(info.index) ||
      info.totalUnits !== units.length ||
      info.completedUnits > info.totalUnits
    )
      invalid('Inconsistent CN section index or counts.');
    indices.add(info.index);
    for (const unit of units) {
      if (unitsSeen.has(unit.unitIndex)) invalid('Duplicate CN unit index.');
      unitsSeen.add(unit.unitIndex);
    }
    return info;
  });
  const base = {
    ...pair,
    status_reported: false,
    coverage:
      'Server order and counts only. Status not requested. Current unit and mastery unknown.',
  };
  const { section_index, offset = 0, limit = 10 } = query;
  if (section_index === undefined) return { ...base, sections };
  const selected = pathSectioned.find((s) => s.index === section_index);
  if (!selected) invalid('No matching CN section index.');
  const { units, status: _status, ...info } = selected;
  if (offset > 0 && offset >= units.length)
    invalid('Unit offset outside the selected section.');
  return {
    ...base,
    section: info,
    offset,
    next_offset: offset + limit < units.length ? offset + limit : null,
    units: units.slice(offset, offset + limit),
  };
}

const xpRow = z.object({
  userId: count.positive(),
  date: count.max(9_999_999_999),
  gainedXp: count.nullable(),
  dailyGoalXp: count.nullable(),
  numSessions: count.nullable(),
  totalSessionTime: count.nullable(),
  frozen: z.boolean().optional(),
  streakExtended: z.boolean().optional(),
  repaired: z.boolean().optional(),
  shielded: z.boolean().optional(),
  streakProtected: z.boolean().optional(),
});
const xpResponse = z.object({ summaries: boundedRows(xpRow, 0, 32) });
export const startDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .describe(
    'Inclusive YYYY-MM-DD within the last 31 UTC dates, including today.',
  );
function utcDay(seconds: number) {
  return new Date(seconds * 1000).toISOString().slice(0, 10);
}
export function historyWindow(start: string) {
  const now = Math.floor(Date.now() / 1000);
  const end = utcDay(now);
  if (
    !startDateSchema.safeParse(start).success ||
    start < utcDay(now - 30 * 86400) ||
    start > end ||
    !Number.isFinite(Date.parse(start)) ||
    utcDay(Date.parse(start) / 1000) !== start
  )
    invalid('Use a valid YYYY-MM-DD within the last 31 UTC dates.');
  return { start_date: start, end_date: end, as_of_unix_seconds: now };
}

// Evaluate the UTC date bounds at response time; raw timestamps are date keys, not event instants.
export function finishHistoryWindow(window: ReturnType<typeof historyWindow>) {
  const now = Math.max(
    window.as_of_unix_seconds,
    Math.floor(Date.now() / 1000),
  );
  return { ...window, end_date: utcDay(now), as_of_unix_seconds: now };
}

export function parseHistory(
  body: unknown,
  id: number,
  window: ReturnType<typeof historyWindow>,
) {
  const parsed = xpResponse.safeParse(body);
  if (!parsed.success) invalid('Missing or invalid CN XP summaries.');
  const dates = new Set<string>();
  const summaries = parsed.data.summaries
    .map(({ userId, ...row }) => {
      if (userId !== id)
        throw new DuolingoAuthError('CN XP identity mismatch.', 'IDENTITY');
      const day = utcDay(row.date);
      if (day < window.start_date || day > window.end_date || dates.has(day))
        invalid('Duplicate or out-of-range CN XP date.');
      dates.add(day);
      return { ...row, utc_date: day };
    })
    .sort((a, b) => b.date - a.date);
  return {
    ...window,
    coverage:
      'Returned account summaries only. UTC date keys, Unix seconds. Missing days and nulls unknown. Retention, day boundaries and totalSessionTime unit unverified.',
    row_identity_verified: summaries.length > 0,
    summaries,
  };
}
