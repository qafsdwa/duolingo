import { z } from 'zod';
import { count, invalid } from './china-study.js';

export const pageFields = {
  offset: count.optional().describe('Zero-based local offset in result order.'),
  limit: count
    .min(1)
    .max(20)
    .optional()
    .describe('Local page size, 1–20 (default 10).'),
};
export const pageSchema = z.strictObject(pageFields);
export type Page = z.infer<typeof pageSchema>;
export function validate<T>(schema: z.ZodType<T>, input: unknown) {
  const result = schema.safeParse(input);
  if (!result.success) {
    const issue = result.error.issues[0];
    if (issue?.path[0] === 'limit') invalid('Use limit 1–20.');
    if (issue?.path[0] === 'offset')
      invalid('Use a nonnegative integer offset.');
    invalid('Missing or invalid CN fields or selection.');
  }
  return result.data;
}
export function pageInfo(total: number, { offset = 0, limit = 10 }: Page) {
  if (offset > 0 && offset >= total)
    invalid('CN offset outside the selected rows.');
  return {
    total,
    offset,
    limit,
    next_offset: offset + limit < total ? offset + limit : null,
  };
}
export function unique<T>(seen: Set<T>, value: T) {
  if (seen.has(value)) invalid('Duplicate CN identifier or index.');
  seen.add(value);
}
