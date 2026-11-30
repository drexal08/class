/**
 * Grade category presets taken from the CLA Bridge subject scheme.
 *
 * The bridge already has a settled scheme: a combination sits four core
 * subjects, a set of subsidiaries, and the languages, and every one of them
 * carries lesson credits (a core is 7, a subsidiary 3, sport 1). A teacher
 * who wants that scheme in the gradebook should not have to type eleven rows
 * and work out the percentages, so the scheme is offered as a preset.
 *
 * The weights are the credits turned into percentages. They add up to
 * exactly 100, because the bridge's own weighting is a ratio and the
 * gradebook's is a share of a whole.
 *
 * Pure functions only: no Prisma, no React, no `server-only`.
 */

import { LEVELS, LEVEL_KEYS, subjectsFor, type Level } from "@/lib/bridge/combinations";

/** One subject as a gradebook category: its name and its lesson credits. */
export type PresetSubject = {
  name: string;
  credits: number;
};

/** A whole scheme: a level and a combination, with its subjects. */
export type CategoryPreset = {
  id: string;
  label: string;
  subjects: PresetSubject[];
};

/** One category row, ready to drop into the weights form. */
export type PresetRow = {
  name: string;
  weight: number;
  credits: number;
};

/**
 * Every scheme the bridge knows, newest level first.
 *
 * The list is built from the bridge's own matrix, so a change there reaches
 * the gradebook without a second edit here.
 */
export function categoryPresets(): CategoryPreset[] {
  const presets: CategoryPreset[] = [];

  for (const level of [...LEVEL_KEYS].reverse()) {
    const combos = LEVELS[level].combos;
    for (const combo of combos) {
      presets.push({
        id: `${level}-${combo.code}`,
        label: `${LEVELS[level].label} · ${combo.code}`,
        subjects: subjectsFor(level as Level, combo).map((subject) => ({
          name: subject.name,
          credits: subject.weight,
        })),
      });
    }
  }

  return presets;
}

/**
 * The scheme as gradebook rows.
 *
 * The percentages are the credits as a share of the whole, rounded so they
 * still add up to 100. The rounding remainder goes to the subjects with the
 * largest credits, so the biggest subjects keep the biggest share.
 */
export function presetRows(preset: CategoryPreset): PresetRow[] {
  const total = preset.subjects.reduce((sum, subject) => sum + subject.credits, 0);
  if (total <= 0) return [];

  const shares = preset.subjects.map((subject, index) => {
    const exact = (subject.credits / total) * 100;
    const floor = Math.floor(exact);
    return {
      index,
      name: subject.name,
      credits: subject.credits,
      weight: floor,
      remainder: exact - floor,
    };
  });

  let left = 100 - shares.reduce((sum, share) => sum + share.weight, 0);
  const byRemainder = [...shares].sort(
    (left, right) => right.remainder - left.remainder || left.index - right.index,
  );
  for (const share of byRemainder) {
    if (left <= 0) break;
    share.weight += 1;
    left -= 1;
  }

  return shares.map((share) => ({
    name: share.name,
    weight: share.weight,
    credits: share.credits,
  }));
}
