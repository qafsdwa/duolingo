// Offline model of 32456. Inputs are resolved web selectors, never API fields.
// No transport, persisted state access or public SDK entry point.
import { z } from 'zod';
import { count, invalid, label, boundedRows } from './china-study.js';
import { validate } from './china-pagination.js';
import {
  progressedSkillsBody,
  vocabSort,
  wordsListSupported,
} from './china-vocab.js';

const unit = z.object({
  levels: boundedRows(
    z.object({
      type: label,
      state: label,
      finishedSessions: count,
      pathLevelClientData: z.object({ skillId: label.optional() }).optional(),
    }),
    0,
    256,
  ),
});

// 93540.HF has already applied gate, reward and skip transformations.
export function progressedSkills(resolvedPath: unknown) {
  const units = validate(boundedRows(unit, 1, 1024), resolvedPath);
  const activeIndex = units.findIndex((unit) =>
    unit.levels.some((level) => level.state === 'active'),
  );
  // 23275.S uses slice(0, -1) when no active level exists.
  const completed = units
    .slice(0, activeIndex === -1 ? -1 : activeIndex + 1)
    .flatMap((unit) => unit.levels)
    .filter(
      (level) =>
        level.type === 'skill' && ['passed', 'legendary'].includes(level.state),
    );
  const active = units[activeIndex]?.levels.find(
    (level) => level.state === 'active',
  );
  if (active?.type === 'skill') completed.push(active);
  // yK(true) and FG reverse twice. jj retains the first occurrence.
  const seen = new Set<string>();
  const rows = completed.flatMap((level) => {
    const id = level.pathLevelClientData?.skillId;
    if (!id) invalid('Missing CN path skill ID.');
    if (seen.has(id)) return [];
    seen.add(id);
    return [
      {
        finishedLevels: level.state === 'active' ? 0 : 1,
        finishedSessions: level.finishedSessions,
        skillId: { id },
      },
    ];
  });
  return validate(progressedSkillsBody, { progressedSkills: rows })
    .progressedSkills;
}

// 67280.p4 on resolved Redux discounts, without debug overrides. The page
// hook also needs 80164.tE and its own timer. This is only the pure selector.
export function hasNypOffer(discounts: unknown, now: number) {
  const rows = validate(
    boundedRows(
      z.object({
        discountType: label,
        isActivated: z.boolean(),
        expirationTime: count,
      }),
      0,
      256,
    ),
    discounts,
  );
  const timestamp = validate(count, now);
  return rows.some(
    (row) =>
      ['NEW_YEARS_2024_FAKE', 'NEW_YEARS_2027'].includes(row.discountType) &&
      (!row.isActivated || timestamp < row.expirationTime),
  );
}

interface PageState {
  learningLanguage: string;
  fromLanguage: string;
  catalogue: unknown;
  hasActiveNYPDiscount: boolean | undefined;
  resolvedPath: unknown;
  currentCount: number;
  lastCountOnWordsList: number;
}

// Only models the inner list component. This cannot authorize a request.
// Require resolved counts, even though the browser defaults missing state to 0.
export function wordsPage(state: PageState) {
  const { learningLanguage, fromLanguage, catalogue, hasActiveNYPDiscount } =
    state;
  if (
    hasActiveNYPDiscount !== false ||
    !wordsListSupported(catalogue, learningLanguage, fromLanguage)
  )
    invalid('CN words list eligibility unknown or denied.');
  const currentCount = validate(count, state.currentCount);
  const lastTotalLexemeCount = validate(count, state.lastCountOnWordsList);
  const skills = progressedSkills(state.resolvedPath);
  return (
    loaded: number,
    reset: boolean,
    sortBy: z.infer<typeof vocabSort> = 'LEARNED_DATE',
  ) => {
    // The equality guard precedes even a sort reset in 32456.K.
    if (validate(count, loaded) === currentCount) return null;
    return {
      fromLanguage,
      learningLanguage,
      lastTotalLexemeCount,
      progressedSkills: skills,
      limit: 50,
      sortBy: validate(vocabSort, sortBy),
      startIndex: reset ? 0 : loaded,
    };
  };
}
