/**
 * Fill an existing estimate with legacy values without replacing anything the
 * student has already entered in LMS Core. Empty placeholder rows are common
 * when the estimator auto-creates an estimate before the first legacy claim.
 */
export function mergeLegacyEstimate(
  current: {
    combinationCode: string;
    marks: unknown;
    targets: unknown;
    goalTargets: unknown;
    overallTarget: string | null;
    usefulnessRating: number | null;
  },
  legacy: {
    combinationCode: string;
    marks: Record<string, string>;
    targets: Record<string, Record<string, Array<{ got: string; total: string }>>>;
    goalTargets: Record<string, string>;
    overallTarget: string | null;
    usefulnessRating: number | null;
  },
) {
  const marks = recordOf(current.marks);
  const goals = recordOf(current.goalTargets);
  const currentTargets = recordOf(current.targets);
  const nextTargets: Record<string, Record<string, Array<{ got: string; total: string }>>> = {};

  for (const subject of new Set([
    ...Object.keys(currentTargets),
    ...Object.keys(legacy.targets),
  ])) {
    const oldColumns = recordOf(currentTargets[subject]);
    const importedColumns = legacy.targets[subject] ?? {};
    const nextColumns: Record<string, Array<{ got: string; total: string }>> = {};
    for (const column of new Set([
      ...Object.keys(oldColumns),
      ...Object.keys(importedColumns),
    ])) {
      const oldCells = cellsOf(oldColumns[column]);
      const importedCells = importedColumns[column] ?? [];
      const count = Math.max(oldCells.length, importedCells.length);
      nextColumns[column] = Array.from({ length: count }, (_, index) => {
        const oldCell = oldCells[index] ?? { got: "", total: "" };
        const importedCell = importedCells[index] ?? { got: "", total: "" };
        return {
          got: oldCell.got || importedCell.got,
          total: oldCell.total || importedCell.total,
        };
      });
    }
    nextTargets[subject] = nextColumns;
  }

  return {
    combinationCode: current.combinationCode || legacy.combinationCode,
    marks: mergeStringMaps(marks, legacy.marks),
    targets: nextTargets,
    goalTargets: mergeStringMaps(goals, legacy.goalTargets),
    overallTarget: current.overallTarget || legacy.overallTarget,
    usefulnessRating: current.usefulnessRating ?? legacy.usefulnessRating,
  };
}

function recordOf(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function cellsOf(value: unknown): Array<{ got: string; total: string }> {
  if (!Array.isArray(value)) return [];
  return value.map((entry) => {
    const cell = recordOf(entry);
    return {
      got: typeof cell.got === "string" ? cell.got : "",
      total: typeof cell.total === "string" ? cell.total : "",
    };
  });
}

function mergeStringMaps(
  current: Record<string, unknown>,
  legacy: Record<string, string>,
): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(current)) {
    if (typeof value === "string" || typeof value === "number") {
      result[key] = String(value);
    }
  }
  for (const [key, value] of Object.entries(legacy)) {
    if (!result[key]) result[key] = value;
  }
  return result;
}
