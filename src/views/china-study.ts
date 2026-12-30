import { getClient } from '../client/duolingo.js';
import { DuolingoClientError } from '../client/errors.js';
import type { PathQuery } from '../client/china-study.js';
import { literal as plainText } from './china-format.js';
import { nonEmpty, type View } from './view.js';

function profile() {
  const cn = getClient().cn;
  if (!cn)
    throw new DuolingoClientError('Study history and course path require CN.');
  return cn;
}

export async function xpSummariesView(start: string): Promise<View> {
  const data = await profile().xpSummaries(start);
  return {
    data,
    markdown: () =>
      [
        `# XP summaries · ${data.start_date} through ${data.end_date} (UTC, as of ${data.as_of_unix_seconds})`,
        data.coverage,
        ...(data.summaries.length === 0
          ? [
              '- No summaries returned; missing days unknown, no row ID to verify.',
            ]
          : []),
        ...data.summaries.map(
          ({ utc_date, ...row }) =>
            `- ${utc_date} — ${Object.entries(row)
              .map(([key, value]) => `${key}=${value ?? 'unknown'}`)
              .join(', ')}`,
        ),
      ].join('\n'),
  };
}

export async function coursePathView(query: PathQuery): Promise<View> {
  const data = await profile().coursePath(query);
  const sections = 'sections' in data ? data.sections : [data.section];
  return {
    data,
    markdown: () =>
      [
        `# Current course · ${data.fromLanguage} → ${data.learningLanguage}`,
        data.coverage,
        ...sections.map(
          (s) =>
            `- Section ${s.index} · ${plainText(s.debugName)} (${plainText(s.type)}) — ${s.completedUnits}/${s.totalUnits} units completed`,
        ),
        ...('units' in data
          ? [
              `Offset ${data.offset}, next offset ${data.next_offset ?? 'none'}`,
              ...data.units.map(
                (u) =>
                  `- Unit ${u.unitIndex} — ${nonEmpty(plainText(u.teachingObjective ?? '').trim()) ?? 'unknown objective'}`,
              ),
            ]
          : []),
      ].join('\n'),
  };
}
