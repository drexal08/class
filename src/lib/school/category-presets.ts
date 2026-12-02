/** Assessment weights that match the marks printed on the Cornerstone report card. */
export type PresetRow = { name: string; weight: number };
export type CategoryPreset = {
  id: string;
  label: string;
  categories: PresetRow[];
};

const assessmentScheme: CategoryPreset = {
  id: "cornerstone-assessments",
  label: "Report card assessment scheme",
  categories: [
    { name: "CAT", weight: 10 },
    { name: "EUA", weight: 12.5 },
    { name: "GW", weight: 2.5 },
    { name: "MID", weight: 25 },
    { name: "BOT", weight: 25 },
    { name: "EOT", weight: 25 },
  ],
};

export function categoryPresets(): CategoryPreset[] {
  return [{ ...assessmentScheme, categories: assessmentScheme.categories.map((row) => ({ ...row })) }];
}

export function presetRows(preset: CategoryPreset): PresetRow[] {
  return preset.categories.map((row) => ({ ...row }));
}
